import type * as THREE from 'three'
import { CUT, EXPRESS_PATH, FLYOVER } from './junctionLayout.ts'
import { WINDOW_DUSK_UNIFORM } from './signage.ts'

// Three pictures in the unused corner of the 512 × 256 direction sign.
// Each channel stores a different quantity, decoded to linear by the
// existing sRGB sampler. R = ambient visibility, G = sodium, B = cool spill.
// Texel centres, with gutters for the mip chain.
const street = { x: 353, y: 170, w: 80, h: 76 }
const deck = { x: 441, y: 170, w: 26, h: 76 }
const pier = { x: 475, y: 170, w: 14, h: 76 }
type Tile = typeof street
// The corner apron reaches (55, 97). The remote access strips beyond
// it are entirely in the unlit gutter. Clipping a corner of the apron
// would stretch the shop light down the whole block during interpolation.
const spanX = 55
const spanZ = 97
const clamp = (x: number) => Math.max(0, Math.min(1, x))
const pool = (x: number, y: number) => clamp(1 - x * x - y * y) ** 2

// One sample per texel at construction. The layout is symmetric across
// both roads. Lamp positions follow the spans, shop bays and portals.
export function pavementLight(x: number, z: number) {
  x = Math.abs(x)
  z = Math.abs(z)
  const avenue = z < CUT.halfLength
  const shade = avenue ? .67 * pool(x / 12, 0) : .6 * pool((x - 6) / 5, 0)
  const atShop = (z - 19.6) / 8
  const bay = atShop - Math.round(atShop)
  const arcade = pool((x - 16.8) / 7.8, bay * 1.65) * clamp((z - 13) / 3) * clamp((65 - z) / 3)
  const neutral = .22 + .59 * (Math.round(atShop) & 1)
  const amber = pool((x - 6.82) / 8.5, (z - 7.56) / 6.2) + pool((x - 29.8) / 8.4, (z - 8.2) / 5.2)
  return [1 - shade, amber + arcade * neutral, arcade * (1 - neutral)]
}

export function paintJunctionLight(c: CanvasRenderingContext2D) {
  function tile(area: Tile, sample: (u: number, v: number) => number[]) {
    const { x, y, w, h } = area
    const pad = 4
    const im = c.createImageData(w + pad * 2, h + pad * 2)
    let k = 0
    for (let j = -pad; j < h + pad; j++) for (let i = -pad; i < w + pad; i++) {
      const channels = sample(clamp(i / (w - 1)), clamp(j / (h - 1)))
      for (let a = 0; a < 3; a++) im.data[k++] = 255 * clamp(channels[a]) ** (1 / 2.2)
      im.data[k++] = 255
    }
    c.putImageData(im, x - pad, y - pad)
  }
  tile(street, (u, v) => pavementLight((u * 2 - 1) * spanX, (v * 2 - 1) * spanZ))
  tile(deck, (u, v) => {
    const offset = (u * 2 - 1) * FLYOVER.half
    const index = v * (EXPRESS_PATH.length - 1)
    // The lamps alternate left and right every eight samples of the road.
    const n = Math.round((index - 9) / 8)
    const lamp = 9 + n * 8
    const spill = lamp > 4 && lamp < EXPRESS_PATH.length - 5
      ? pool((offset - (n % 2 ? 3.99 : -3.99)) / 9.5, (index - lamp) / 3.8) : 0
    return [1 - .51 * (2 * u - 1) ** 4, spill, 0]
  })
  tile(pier, (_, v) => [
    .98 - .63 * v ** 5 - .55 * (1 - v) ** 5,
    .29 * pool((v - .91) / .39, 0),
    .14 * pool((v - .24) / .35, 0),
  ])
}

// The sign bit labels lit surfaces. All vertices of a triangle agree, so
// the derivative used for mip selection never crosses between atlas tiles.
function junctionUv(coords: Float32Array, i: number, area: Tile, u: number, v: number) {
  coords[2 * i] = -(area.x + .5 + clamp(u) * (area.w - 1)) / 512
  coords[2 * i + 1] = 1 - (area.y + .5 + clamp(v) * (area.h - 1)) / 256
}
export function streetUv(coords: Float32Array, i: number, x: number, z: number) {
  junctionUv(coords, i, street, .5 + x / (2 * spanX), .5 + z / (2 * spanZ))
}
export function deckUv(coords: Float32Array, first: number) {
  for (let i = 0; i < EXPRESS_PATH.length; i++) {
    for (let side = 0; side < 2; side++) junctionUv(coords, first + i * 2 + side, deck, side, i / (EXPRESS_PATH.length - 1))
  }
}
export function pierUv(coords: Float32Array, i: number, heightFraction: number) {
  junctionUv(coords, i, pier, .5, heightFraction)
}

// Restrict this variant to the junction, keeping the other kits on their
// existing programs. Reuse the sign map and its
// texture fetch, with no second pass, second UV channel or point light.
export function lightJunction(material: THREE.MeshStandardMaterial) {
  const kit = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.customProgramCacheKey = () => key + '-junction-light'
  material.onBeforeCompile = function (shader, renderer) {
    kit.call(this, shader, renderer)
    shader.uniforms.uJunctionDusk = WINDOW_DUSK_UNIFORM
    shader.fragmentShader = 'uniform float uJunctionDusk;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      vec3 enamel = texture2D(map, abs(vMapUv)).rgb;
      if (vMapUv.x < 0.0) {
        diffuseColor.rgb *= enamel.r * mix(vec3(1.0), vec3(0.39, 0.48, 0.72), uJunctionDusk);
        vec3 spill = enamel.g * vec3(1.0, 0.46, 0.11) + enamel.b * vec3(0.23, 0.63, 1.0);
        totalEmissiveRadiance += spill * uJunctionDusk * (0.12 + 0.46 * vColor.rgb);
      } else {
        diffuseColor.rgb *= enamel;
      }
    `)
  }
}
