import * as THREE from 'three'

/** One cut list drives both the enamel skin and the sash in front of it. */
export interface Opening { z: number; width: number }
export const SASH = { y: 2.86, height: 1.45, lip: .112 }
export const DOOR_LIGHT = { y: 2.92, height: 1.07, lip: .082 }

/** Extrude a sheet pierced by a row of windows. Only the jambs at the
 * doors and the four reveals at each opening need edge faces. Continue
 * the enamel UVs across the cuts, including the sliding leaf's kickplate. */
export function piercedSheet(
  x: number, thickness: number, lo: number, hi: number, from: number, to: number,
  sash: typeof SASH, openings: readonly Opening[],
) {
  const pos: number[] = [], uv: number[] = []
  const a = x - thickness / 2, b = x + thickness / 2
  const bottom = sash.y - sash.height / 2 + sash.lip
  const top = sash.y + sash.height / 2 - sash.lip
  type Point = [number, number, number]
  function quad(p: Point, q: Point, r: Point, s: Point) {
    for (const point of [p, q, r, p, r, s]) {
      pos.push(...point)
      uv.push((point[2] - from) / (to - from), (point[1] - lo) / (hi - lo))
    }
  }
  function skin(y0: number, y1: number, z0: number, z1: number) {
    quad([a,y0,z0],[a,y0,z1],[a,y1,z1],[a,y1,z0])
    quad([b,y0,z1],[b,y0,z0],[b,y1,z0],[b,y1,z1])
  }
  const jamb = (u: number, v: number, z: number, y0: number, y1: number) =>
    quad([u,y0,z],[v,y0,z],[v,y1,z],[u,y1,z])
  jamb(b,a,from,lo,hi)
  jamb(a,b,to,lo,hi)
  skin(lo,bottom,from,to)
  skin(top,hi,from,to)
  let prev = from
  for (const {z, width} of openings) {
    const z0 = z - width / 2 + sash.lip, z1 = z + width / 2 - sash.lip
    skin(bottom,top,prev,z0)
    jamb(a,b,z0,bottom,top)
    jamb(b,a,z1,bottom,top)
    quad([a,bottom,z0],[a,bottom,z1],[b,bottom,z1],[b,bottom,z0])
    quad([a,top,z0],[b,top,z0],[b,top,z1],[a,top,z1])
    prev = z1
  }
  skin(bottom,top,prev,to)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  g.computeVertexNormals()
  return g
}

/** One sided, so we never composite the reflection of the far window
 * over the near one. Only the reveal gets a coating. The opaque interior,
 * passenger cut-outs and the street across the aisle have already drawn. */
export function sashReflection(night: THREE.Uniform<number>, windscreenWidth: number) {
  const film = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })
  film.customProgramCacheKey = () => 'jl-sash'
  film.onBeforeCompile = shader => {
    shader.uniforms.uDusk = night
    shader.vertexShader = 'varying vec4 vSash;\n' + shader.vertexShader.replace('#include <project_vertex>', `
      #include <project_vertex>
      vec3 eye = normalize(cameraPosition - (modelMatrix * instanceMatrix * vec4(position,1.)).xyz);
      vec3 n = normalize(mat3(modelMatrix * instanceMatrix) * normal);
      vec3 across = mat3(modelMatrix * instanceMatrix)[0];
      float sweep = length(across) > ${windscreenWidth - .01}
        ? uv.x - .21 * (uv.y - .5) + .18 * dot(eye, normalize(across)) : -1.;
      vSash = vec4(uv.y, eye.y, 1. - max(0., dot(n,eye)), sweep);
    `)
    shader.fragmentShader = 'varying vec4 vSash; uniform float uDusk;\n' + shader.fragmentShader.replace('#include <opaque_fragment>', `
      float sky = smoothstep(.3, 1.1, vSash.x - vSash.y);
      outgoingLight = mix(vec3(.009,.051,.067), vec3(.24,.44,.51), sky) * (1. - .94 * uDusk);
      diffuseColor.a = .21 + .21 * sky + .32 * vSash.z * vSash.z;
      // Shade the window with the lens hood at close range. Reciprocal
      // depth is already available here, with no second glass pass.
      diffuseColor.a *= 1. - .76 * smoothstep(.65, 1.55, gl_FragCoord.w);
      if (vSash.w > -.8) {
        float glint = smoothstep(.18,.19,vSash.w) - smoothstep(.20,.35,vSash.w);
        glint += .48 * (smoothstep(.77,.78,vSash.w) - smoothstep(.79,.84,vSash.w));
        outgoingLight += vec3(.12,.19,.23) * glint * (1. - .94 * uDusk);
        diffuseColor.a += .08 * glint;
      }
      #include <opaque_fragment>
    `)
  }
  return film
}
