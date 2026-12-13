import * as THREE from 'three'
import { TRAIN_CAPACITY } from './PassengerFlow.ts'

// On a three-car 301, seven pairs of windows per car. Walk the middle
// benches first, then the end bays. The two sides show the same people.
const ORDER = [4, 1, 6, 0, 3, 5, 2]
const COMPONENTS = 3 // one component of windowOrder per car
const BAYS = ORDER.length * COMPONENTS
const ROWS = 3
const COLS = 4
const TILE_W = 64
const TILE_H = 42
const HEIGHT = 128

/** One static row per density. In each column the first sitter stays put
 * when a new passenger arrives. Draw in the lower sash's own coordinates,
 * so the rings and oblique sky reflection remain in FRONT of the people. */
function makeRiders() {
  const canvas = document.createElement('canvas')
  canvas.width = TILE_W * COLS
  canvas.height = HEIGHT
  const c = canvas.getContext('2d')!
  const oval = (fill: string, x: number, y: number, rx: number, ry: number) => {
    c.fillStyle = fill
    c.beginPath()
    c.ellipse(x,y,rx,ry,0,0,2*Math.PI)
    c.fill()
  }
  const shape = (fill: string, ...xy: number[]) => {
    c.fillStyle = fill
    c.beginPath()
    c.moveTo(xy[0],xy[1])
    for (let i=2;i<xy.length;i+=2) c.lineTo(xy[i],xy[i+1])
    c.closePath()
    c.fill()
  }
  const coats = ['#253745','#654b50','#636f71','#31434d','#735040','#34435b','#6d6960','#283643']
  // Profile, three-quarter view and back of the head. Colours already
  // include the cool tint of the near window and the saloon's shadow.
  function rider(x: number, y: number, style: number, facing: number, lean: number) {
    c.save()
    c.translate(x,y)
    c.scale(facing,1)
    const coat = coats[style], hair = style === 6 ? '#474c4e' : '#10212c'
    const bob = style === 1 || style === 4
    shape('#192c38', -30,89,-27,30,-21,23,-7,17,7,17,21,24,26,34,29,89)
    shape(coat, -22,84,-20,32,-14,23,-6,18,9,18,20,25,24,37,22,84)
    if (style%3 === 0) {
      shape('#909994', -8,18,7,18,13,22,7,45)
      shape('#5f403e', 6,25,10,26,8,36)
    } else {
      shape('#354650', -19,27,-10,17,10,17,19,23,9,31)
      shape('#1d3039', -19,29,-15,28,12,65,8,68)
    }
    shape('#755e51', -6,9,7,8,7,21,3,25,-7,20)
    c.rotate(lean)
    oval(hair,-1,0,14,16)
    if (style === 4) oval(hair,-13,-10,7,7)
    if (style !== 7) {
      shape('#91755f', -3,-2,7,-10,12,-4,12,1,15,5,12,6,10,13,5,15,-3,11)
      shape('#5a4944', -5,-3,1,-1,2,9,6,15,-4,11)
      oval('#786358',-2,4,3,4)
    }
    if (bob) shape(hair, -15,14,-14,-4,0,-6,1,7,5,16,-7,19,-15,18)
    else if (style === 5) shape('#233e40', -15,-4,-11,-15,2,-18,11,-11,19,-7,19,-5)
    else shape(hair, -13,7,-15,-6,-10,-14,4,-17,13,-12,14,-6,6,-9,-3,1)
    c.restore()
  }

  for (let row=0; row<ROWS; row++) for (let col=0; col<COLS; col++) {
    c.save()
    // Leave a two-pixel gutter on all sides for bilinear filtering.
    c.translate(col*TILE_W+2,row*TILE_H+2)
    c.scale((TILE_W-4)/158,(TILE_H-4)/90)
    c.translate(-14,-57)
    c.beginPath()
    c.rect(14,57,158,90)
    c.clip()
    if (row === 2) rider([103,103,71,104][col],[79,80,81,83][col], [5,3,7,2][col],col%2 ? 1 : -1,0.12)
    if (row >= 1) rider([143,53,112,48][col],[113,88,115,106][col], [4,0,1,6][col],col%2 ? 1 : -1,-0.05)
    rider([51,144,39,143][col],[111,119,107,110][col], [0,1,6,7][col],col%2 ? -1 : 1,0.24)
    // The three handles are symmetrical about the sash centre. Their
    // alpha cuts remain aligned when seen from the other platform.
    c.globalCompositeOperation = 'destination-out'
    for (const x of [39,93,147]) {
      c.fillStyle = c.strokeStyle = '#000'
      c.fillRect(x-2,56,4,15)
      c.lineWidth = 4
      c.beginPath()
      c.arc(x,78,8,0,Math.PI*2)
      c.stroke()
    }
    c.restore()
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.name = 'JL 301 • saloon riders'
  return tex
}

export class OccupiedWindows {
  private readonly sheet = new THREE.Uniform(makeRiders())
  private readonly load = new THREE.Uniform(0)
  private lastCount = 0

  update(onboard: number) {
    if (onboard === this.lastCount) return
    this.lastCount = onboard
    // A visible head represents several riders when the aisle fills up,
    // but never put more people at the windows than are actually aboard.
    const count = Number.isFinite(onboard) ? THREE.MathUtils.clamp(Math.floor(onboard),0,TRAIN_CAPACITY) : 0
    this.load.value = Math.min(count,Math.ceil(BAYS * ROWS * Math.sqrt(count / TRAIN_CAPACITY)))
  }

  /** The three components belong to the three instances. A negative rank
   * mirrors the artwork. Zero reserves trims and the entire sliding leaf. */
  tag(geometry: THREE.BufferGeometry, side = 0, bay = 0) {
    const normal = geometry.getAttribute('normal')
    const order = new Int8Array(normal.count*COMPONENTS)
    if (side) {
      for (let car=0; car<COMPONENTS; car++) {
        const seat = ORDER[(bay+car*2)%ORDER.length]
        const rank = (seat*COMPONENTS + car + 1) * side * (seat < 3 ? 1 : -1)
        for (let i=0; i<normal.count; i++) if (side*normal.getX(i) > 0.99) order[i*COMPONENTS+car] = rank
      }
    }
    geometry.setAttribute('windowOrder',new THREE.BufferAttribute(order,COMPONENTS))
  }

  patch(shader: THREE.WebGLProgramParametersWithUniforms, size: number, top: number) {
    shader.uniforms.saloonRiders = this.sheet
    shader.uniforms.saloonLoad = this.load
    shader.vertexShader = `
      attribute vec3 windowOrder;
      uniform float saloonLoad;
      varying vec4 vRiders;
    ` + shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      vRiders = vec4(-1.);
      #ifdef USE_INSTANCING
        if (gl_InstanceID < ${COMPONENTS}) {
          float rank = windowOrder[gl_InstanceID];
          if (rank != 0. && abs(rank) <= saloonLoad) {
            vec2 pane = (vec2(vMapUv.x, 1.-vMapUv.y) * ${size}. - vec2(14.,${top+57}.)) / vec2(158.,90.);
            vRiders.zw = pane;
            if (rank < 0.) pane.x = 1.-pane.x;
            vec2 cell = vec2(mod(abs(rank)-1.,${COLS}.), floor((saloonLoad-abs(rank))/${BAYS}.));
            vec2 at = cell * vec2(${TILE_W}.,${TILE_H}.) + 2. + pane*vec2(${TILE_W-4}.,${TILE_H-4}.);
            vRiders.xy = vec2(at.x/${TILE_W*COLS}.,1.-at.y/${HEIGHT}.);
          }
        }
      #endif
    `)
    shader.fragmentShader = `
      uniform sampler2D saloonRiders;
      varying vec4 vRiders;
    ` + shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      if (min(vRiders.z,vRiders.w) > 0. && max(vRiders.z,vRiders.w) < 1.) {
        vec4 riders = texture2D(saloonRiders, vRiders.xy);
        // The glint painted from (12,104) to (180,32) stays on the pane,
        // even on the opposite flank where the seat artwork is mirrored.
        float shade = mix(0.61,0.82,smoothstep(0.49,0.54,vRiders.w+0.75*vRiders.z));
        diffuseColor.rgb = mix(diffuseColor.rgb, riders.rgb, riders.a * shade);
      }
    `)
  }
}
