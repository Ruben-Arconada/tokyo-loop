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
const TILE_H = 96
const HEIGHT = ROWS * TILE_H

/** Two seated rows, then standing passengers. Each sprite is positioned
 * in the carriage, independent of the window, divider and hand straps. */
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
  const coats = ['#253745','#a14848','#879797','#31434d','#985c44','#3a587c','#827565','#283643']
  // Spread suits, scarves and caps across each bench rather than repeating
  // the same dark suit on every other seat in the window.
  const styles = [[0, 4, 6, 1], [5, 2, 3, 7], [1, 6, 0, 4]]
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
    } else if (bob) {
      shape('#dd9a53', -15,17,1,22,12,16,16,23,3,33,-13,28)
      shape('#c17942', 1,29,8,26,12,51,6,54)
    } else {
      shape('#354650', -19,27,-10,17,10,17,19,23,9,31)
      shape('#1d3039', -19,29,-15,28,12,65,8,68)
    }
    shape('#755e51', -6,9,7,8,7,21,3,25,-7,20)
    c.rotate(lean)
    oval(hair,-1,0,14,16)
    if (style === 4) oval(hair,-13,-10,7,7)
    if (style !== 7) {
      shape('#c29876', -3,-2,7,-10,12,-4,12,1,15,5,12,6,10,13,5,15,-3,11)
      shape('#80604e', -5,-3,1,-1,2,9,6,15,-4,11)
      oval('#a27a61',-2,4,3,4)
      oval('#322831',8.5,2,1.3,1.8)
      oval('#88503d',10,9,2,.75)
      if (style === 6) shape('#302a29',-1,0,13,0,12,4,10,4,10,2,0,2)
    }
    if (bob) shape(hair, -15,14,-14,-4,0,-6,1,7,5,16,-7,19,-15,18)
    else if (style === 5) shape('#b68138', -15,-4,-11,-15,2,-18,11,-11,19,-7,19,-5)
    else shape(hair, -13,7,-15,-6,-10,-14,4,-17,13,-12,14,-6,6,-9,-3,1)
    c.restore()
  }

  for (let row=0; row<ROWS; row++) for (let col=0; col<COLS; col++) {
    c.save()
    const standing = row === 2
    c.translate(col * TILE_W + TILE_W / 2, row * TILE_H + 2)
    c.scale((TILE_W - 6) / 73, (TILE_H - 4) / (standing ? 185 : 109))
    c.translate(0, 20)
    if (standing) {
      shape('#29333b', -20,74,20,74,17,163,3,163,0,98,-4,163,-18,163)
      shape('#111a26', 1,159,22,157,25,164,1,164,-1,164,-24,164,-19,158)
    }
    rider(0, 0, styles[row][col], col % 2 ? 1 : -1, .07 * (col - 2))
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
  tag(geometry: THREE.BufferGeometry, side = 0, bay = 0, row = 0) {
    const count = geometry.getAttribute('position').count
    const order = new Int8Array(count * COMPONENTS)
    if (side) {
      for (let car = 0; car < COMPONENTS; car++) {
        const seat = ORDER[(bay + car * 2) % ORDER.length]
        const rank = (row * BAYS + seat * COMPONENTS + car + 1) * side * (seat < 3 ? 1 : -1)
        for (let i = 0; i < count; i++) order[i * COMPONENTS + car] = rank
      }
    }
    geometry.setAttribute('windowOrder', new THREE.BufferAttribute(order, COMPONENTS))
  }

  patch(shader: THREE.WebGLProgramParametersWithUniforms, size: number, tile: readonly number[]) {
    shader.uniforms.saloonRiders = this.sheet
    shader.uniforms.saloonLoad = this.load
    shader.vertexShader = `
      attribute vec3 windowOrder;
      uniform float saloonLoad;
      varying vec2 vRiders;
    ` + shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      vRiders = vec2(-1.);
      #ifdef USE_INSTANCING
        if (gl_InstanceID < ${COMPONENTS}) {
          float rank = windowOrder[gl_InstanceID];
          if (rank != 0.) {
            vRiders = vec2(-2.);
            if (abs(rank) <= saloonLoad) {
              vec2 pane = (vec2(vMapUv.x, 1.-vMapUv.y) * ${size}. - vec2(${tile[0]+2}.,${tile[1]+2}.)) /
                           vec2(${tile[2]-4}.,${tile[3]-4}.);
              if (rank < 0.) pane.x = 1.-pane.x;
              vec2 cell = vec2(mod(abs(rank)-1.,${COLS}.), floor((abs(rank)-1.)/${BAYS}.));
              vec2 at = cell * vec2(${TILE_W}.,${TILE_H}.) + 2. + pane*vec2(${TILE_W-4}.,${TILE_H-4}.);
              vRiders = vec2(at.x/${TILE_W*COLS}.,1.-at.y/${HEIGHT}.);
            }
          }
        }
      #endif
    `)
    shader.fragmentShader = `
      uniform sampler2D saloonRiders;
      varying vec2 vRiders;
    ` + shader.fragmentShader.replace('#include <map_fragment>', `
      if (vRiders.x < -1.5) discard;
      if (vRiders.x >= 0.) {
        diffuseColor *= texture2D(saloonRiders, vRiders);
      } else {
        #include <map_fragment>
      }
    `)
  }
}
