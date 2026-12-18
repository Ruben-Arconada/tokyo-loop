import * as THREE from 'three'
import {
  HOUSE_WALL_EMISSIVE_FRAGMENT,
  HOUSE_WALL_FRAGMENT_DECL,
  HOUSE_WALL_MAP_FRAGMENT,
  HOUSE_WALL_VERTEX,
  HOUSE_WALL_VERTEX_DECL,
  paintHouseArt,
} from './houseArt'
import { WINDOW_DUSK_UNIFORM } from './signage'
import { GFX } from './gfxFlags'
import { decodeHouses } from './bakedHouses.ts'

declare const __JL_BAKED_HOUSES__: string

export { HOUSE_SPREAD_ATTRIBUTE } from './houseArt'

const texture = (pixels: Uint8ClampedArray, size: number, colorSpace: THREE.ColorSpace) => {
  const tex = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat)
  tex.colorSpace = colorSpace
  // DataTexture defaults to nearest and no mips; this is artwork seen at 20–400 m.
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

/**
 * The 0.2.4 house wall (EDI-03): one material for every wall block, both
 * variants, chosen per instance by `aHouseStyle`. Three 128² textures (quiet
 * albedo as `map`, mid albedo as an extra sampler, the glow masks as
 * `emissiveMap`) where 0.2.3 had two 64² ones, and one program of its own.
 * The window layout and the per-window dusk thresholds live in the shader —
 * see houseArt.ts.
 */
export function makeHouseWallMaterial(): THREE.MeshStandardMaterial {
  const art = GFX.facadeShade && typeof __JL_BAKED_HOUSES__ !== 'undefined' && __JL_BAKED_HOUSES__
    ? decodeHouses(__JL_BAKED_HOUSES__)
    : paintHouseArt(GFX.facadeShade)
  const quiet = texture(art.quiet, art.size, THREE.SRGBColorSpace)
  const mid = texture(art.mid, art.size, THREE.SRGBColorSpace)
  // Masks, not colour: the glow tint is applied in the shader, in linear.
  const glow = texture(art.glow, art.size, THREE.NoColorSpace)
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: quiet,
    emissive: 0xffffff,
    emissiveMap: glow,
    emissiveIntensity: 1.1,
    roughness: 0.9,
  })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.houseMidMap = { value: mid }
    shader.uniforms.uWindowDusk = WINDOW_DUSK_UNIFORM
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${HOUSE_WALL_VERTEX_DECL}\nvoid main() {`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${HOUSE_WALL_VERTEX}`)
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${HOUSE_WALL_FRAGMENT_DECL}\nvoid main() {`)
      .replace('#include <map_fragment>', HOUSE_WALL_MAP_FRAGMENT)
      .replace('#include <emissivemap_fragment>', HOUSE_WALL_EMISSIVE_FRAGMENT)
  }
  mat.customProgramCacheKey = () => 'house-walls-0.2.4'
  return mat
}
