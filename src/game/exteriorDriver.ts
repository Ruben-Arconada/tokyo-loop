import * as THREE from 'three'
import { ROLL_UV } from './showaExterior.ts'
import { STOPPED_EYE } from './stationKitRecipe.ts'

// A seated counterpart to the platform attendant. The train's exterior
// shell and glass are solid. Put this single frame on the inside of the
// existing pane in its shader, so it travels and tilts with the car, with
// no second surface, transparent ordering, draw or per-frame texture upload.
const SIZE = 128
const EYES = 36

function driverPortrait(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const c = canvas.getContext('2d')!
  const navy = '#1e2a44', shadow = '#111d34', lapel = '#425a79'
  const brass = '#e3b956', skin = '#f0c8a8', white = '#f7f7f2'
  function oval(fill: string, x: number, y: number, w: number, h: number) {
    c.fillStyle = fill
    c.beginPath()
    c.ellipse(x, y, w, h, 0, 0, 2 * Math.PI)
    c.fill()
  }
  function shape(fill: string, ...xy: number[]) {
    c.fillStyle = fill
    c.beginPath()
    c.moveTo(xy[0], xy[1])
    for (let i = 2; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1])
    c.closePath()
    c.fill()
  }

  // Seat, shoulders, white shirt, burgundy tie and folded jacket lapels.
  oval('#273a4a', 64, 86, 38, 51)
  shape(navy, 24, 127, 28, 72, 34, 60, 53, 53, 75, 53, 94, 60, 100, 72, 104, 127)
  shape('#cb9376', 56, 45, 72, 45, 74, 57, 64, 64, 54, 57)
  shape(white, 52, 53, 64, 60, 76, 53, 64, 86)
  shape('#a13537', 59, 60, 69, 60, 66, 65, 68, 80, 64, 86, 60, 80, 62, 65)
  for (const sign of [-1, 1]) {
    c.save()
    c.translate(64, 0)
    c.scale(sign, 1)
    shape(lapel, 11, 51, 22, 59, 17, 62, 21, 65, 0, 89)
    shape(shadow, 29, 59, 36, 64, 42, 89, 36, 98, 21, 94, 22, 83)
    shape(brass, 22, 82, 40, 85, 40, 88, 22, 85)
    c.restore()
  }
  shape(brass, 76, 71, 87, 71, 87, 75, 76, 75)

  // A small expression readable beneath the peaked cap at orbit distance.
  oval(shadow, 64, 32, 19, 20)
  for (const x of [47, 81]) oval('#da9d7c', x, 38, 3, 5)
  oval(skin, 64, 35, 16, 18)
  shape('#d79d79', 48, 29, 80, 28, 80, 34, 48, 32)
  for (const x of [57, 71]) oval('#352a29', x, EYES, 1.8, 2.8)
  shape('#98594c', 60, 45, 68, 45, 66, 47, 62, 47)
  shape(navy, 41, 12, 46, 6, 64, 3, 82, 6, 87, 12, 82, 25, 46, 25)
  shape(lapel, 42, 12, 47, 7, 64, 4, 81, 7, 86, 12, 64, 8)
  shape(brass, 44, 18, 64, 16, 84, 18, 83, 21, 64, 19, 45, 21)
  oval(brass, 64, 14, 4, 5)
  oval(shadow, 64, 14, 2, 2)
  shape('#101829', 45, 23, 83, 23, 86, 27, 74, 30, 54, 30, 42, 27)

  // Hands at the controls behind the sill. One hand rests a little higher.
  shape('#172430', 7, 98, 120, 98, 124, 128, 4, 128)
  shape('#506477', 7, 97, 121, 97, 121, 101, 7, 101)
  for (const [x, y] of [[37, 89], [91, 94]]) {
    c.fillStyle = '#0c1826'
    c.fillRect(x - 4, y, 8, 13)
    oval(white, x, y, 10, 7)
    oval(white, x + (x < 64 ? 7 : -7), y - 4, 5, 4)
    oval('#c0d0dc', x, y + 4, 8, 2)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.name = 'Exterior driver'
  return texture
}

export function exteriorDriverGlass(base: THREE.MeshStandardMaterial, height: number, eyeToPane: number, night?: THREE.Uniform<number>) {
  const glass = base.clone()
  const portrait = driverPortrait()
  // The orbit is above the roof even at its lowest stop. Showing the full
  // seat depth here would hide the face behind the roof in every front view.
  // Compress only the apparent depth, keeping the actual eye height and
  // centreline. Project in car space so the cap slips behind the top frame.
  const layout = new THREE.Vector4(STOPPED_EYE.y, height, eyeToPane * 0.1, 1 - EYES / SIZE)
  glass.customProgramCacheKey = () => night ? 'leading-driver-v2' : 'leading-driver-v1'
  glass.onBeforeCompile = (shader) => {
    shader.uniforms.driverLayout = { value: layout }
    shader.uniforms.driverPortrait = { value: portrait }
    shader.vertexShader = `
      attribute float driverPane;
      uniform vec4 driverLayout;
      varying vec3 vDriver;
      ${night ? 'varying float vSweep;' : ''}
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vDriver = vec3(0.);
      ${night ? 'vSweep = 0.;' : ''}
      #ifdef USE_INSTANCING
        if (gl_InstanceID == 0 && driverPane > 0.5) {
          mat4 car = modelMatrix * instanceMatrix;
          vec3 toEye = (cameraPosition - (car * vec4(position, 1.)).xyz) * mat3(car);
          vec2 slope = toEye.xy / max(toEye.z, 0.01);
          vec2 seat = position.xy - vec2(0., driverLayout.x) - slope * driverLayout.z;
          ${night ? 'vSweep = position.x - position.y * .48 + 1.5 + .54 * normalize(toEye).x;' : ''}
          vDriver.xy = seat / driverLayout.y + vec2(0.5, driverLayout.w);
          vDriver.z = smoothstep(0.12, 0.36, normalize(toEye).z);
        }
      #endif
    `)
    // The portrait sits behind a blue-grey reflection shared with the
    // backdrop. The blind above the cab is lit separately from the saloon.
    if (night) {
      shader.uniforms.cabNight = night
      shader.uniforms.rollBounds = { value: ROLL_UV }
    }
    const glazing = night ? `
      if (vDriver.z > 0.) {
        vec4 driver = texture2D(driverPortrait, vDriver.xy);
        vec3 cab = mix(diffuseColor.rgb * 0.72, driver.rgb * vec3(0.66, 0.72, 0.76), driver.a * vDriver.z);
        float sky = smoothstep(0.68, 0.99, vMapUv.y);
        float sweep = smoothstep(.49, .52, vSweep) - smoothstep(.54, 1.29, vSweep);
        sweep += .5 * (smoothstep(-1.32,-1.31,vSweep) - smoothstep(-1.18,-.9,vSweep));
        vec3 reflection = (vec3(.039,.088,.115) * sky + vec3(.064,.094,.089) * sweep) * (1. - .89 * cabNight);
        vec3 light = mix(vec3(1.), vec3(0.46, 0.34, 0.26), cabNight);
        outgoingLight = cab * light + reflection + min(totalSpecular * 0.3, vec3(0.085));
      } else if (all(greaterThan(vMapUv, rollBounds.xy)) && all(lessThan(vMapUv, rollBounds.zw))) {
        outgoingLight = diffuseColor.rgb * mix(vec3(0.94), vec3(1.0, 0.83, 0.59), cabNight);
      }
    ` : `
      if (vDriver.z > 0.) {
        vec4 driver = texture2D(driverPortrait, vDriver.xy);
        vec3 behindGlass = driver.rgb * vec3(0.80, 0.84, 0.88) + min(totalSpecular * 0.22, vec3(0.09));
        outgoingLight = mix(outgoingLight, behindGlass, driver.a * vDriver.z);
      }
    `
    shader.fragmentShader = `
      uniform sampler2D driverPortrait;
      ${night ? 'uniform float cabNight; uniform vec4 rollBounds;' : ''}
      varying vec3 vDriver;
      ${night ? 'varying float vSweep;' : ''}
    ` + shader.fragmentShader.replace('#include <opaque_fragment>', `
      ${glazing}
      #include <opaque_fragment>
    `)
  }
  return glass
}
