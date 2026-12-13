import * as THREE from 'three'
import { RAIL_OFFSET, SLEEPER_BOARD } from './trackBed.ts'

/** +Y gets the ironwork. The other five faces sample an unpainted corner. */
export function makeSleeperGeometry(plates: boolean): THREE.BoxGeometry {
  const { length, height, width } = SLEEPER_BOARD
  const board = new THREE.BoxGeometry(length, height, width)
  if (!plates) return board
  const { uv, normal } = board.attributes
  for (let i = 0; i < uv.count; i++) {
    if (normal.getY(i) < 1) uv.setXY(i, 0, 0)
  }
  return board
}

// Linear multipliers on the instanced timber colour. White preserves the
// original wood (including the honey stop zone) and the existing rain tint.
function platePixels(width: number, height: number) {
  const data = new Uint8Array(width * height * 4).fill(255)
  const edge = (d: number) => 1 - THREE.MathUtils.smoothstep(d, -0.02, 0.02)
  for (let y = 0; y < height; y++) {
    const z = Math.abs(((y + 0.5) / height - 0.5) * SLEEPER_BOARD.width)
    for (let x = 0; x < width; x++) {
      const across = Math.abs(((x + 0.5) / width - 0.5) * SLEEPER_BOARD.length)
      const d = Math.abs(across - RAIL_OFFSET)
      // Chamfered baseplate, two broad clips and a bolt head on each side.
      // The seat accommodates the slight scale and position jitter of a board.
      const plate = edge(Math.max(d - 0.36, z - 0.225, d + z - 0.54))
      if (!plate) continue
      const clip = edge(Math.max(Math.abs(d - 0.195) - 0.115, z - 0.114))
      const bolt = Math.hypot(d - 0.222, z)
      const iron = 0.39 + 0.32 * clip - 0.43 * edge(bolt - 0.08) + 0.62 * edge(bolt - 0.05)
      const i = (y * width + x) * 4
      data[i] = Math.round(255 * (1 - plate + plate * iron * 0.73))
      data[i + 1] = Math.round(255 * (1 - plate + plate * iron * 0.88))
      data[i + 2] = Math.round(255 * (1 - plate + plate * iron))
    }
  }
  return data
}

/** One texture shared by all 48 arcs. Blend back to bare wood as soon as
 * the clips become subpixel, before the boards give way to the ballast LOD. */
export function makeSleeperTexture(): THREE.DataTexture {
  let width = 128
  let height = 32
  let data = platePixels(width, height)
  const tex = new THREE.DataTexture(data, width, height)
  const levels = [{ width, height, data }]
  while (width > 1 || height > 1) {
    const prev = levels[levels.length - 1]
    width = Math.max(1, width / 2)
    height = Math.max(1, height / 2)
    data = new Uint8Array(width * height * 4).fill(255)
    if (height > 2) {
      const contrast = height === 4 ? 0.55 : 1
      const stride = prev.width * 4
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          for (let c = 0; c < 3; c++) {
            const i = (y * prev.width + x) * 8 + c
            const p = prev.data
            const mean = (p[i] + p[i + 4] + p[i + stride] + p[i + stride + 4]) / 4
            data[(y * width + x) * 4 + c] = Math.round(255 - (255 - mean) * contrast)
          }
        }
      }
    }
    levels.push({ width, height, data })
  }
  tex.mipmaps = levels
  tex.generateMipmaps = false
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}
