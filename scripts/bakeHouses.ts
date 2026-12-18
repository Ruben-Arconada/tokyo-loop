import { HOUSE_ART_SIZE, MID_TILE, paintHouseArt, type HouseArt } from '../src/game/houseArt.ts'
import { reliefRuns } from './houseReliefData.ts'

let cached: Uint8Array | undefined

/** Four 128² height fields baked on the board. No QNN runtime or neural
 * weights in the player. A sample of 128 is neutral. */
export function reliefMaps() {
  if (cached) return cached
  const bytes = atob(reliefRuns)
  const out = new Uint8Array(4 * 128 * 128)
  let k = 0
  for (let i = 0; i < bytes.length; i += 2) {
    const next = k + bytes.charCodeAt(i)
    out.fill(bytes.charCodeAt(i + 1), k, next)
    k = next
  }
  if (k !== out.length) throw Error('Relieve incompleto')
  return cached = out
}

/** The measured wall has a downpipe and an extra transom. Neither is in
 * the game's geometry. Use relief only on the existing joinery, preserving
 * the plain returns sampled by blind bays, both glow channels and the
 * glass behind the sash. Limit highlights where the sill is near white. */
function touchPlaster(art: HouseArt) {
  const size = HOUSE_ART_SIZE
  if (size !== 128 || art.size !== size) throw Error('El relieve requiere teselas de 128 × 128')
  const m = reliefMaps()
  const { sill, window } = MID_TILE
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size
      if (u < sill.u0 || u >= sill.u1) continue
      const j = y * size + x
      const pos = 4 * j
      // The middle wall only has relief on the sill, its contact shadow
      // (three texels below it) and the existing aluminium frame.
      const sillEdge = v >= sill.v0 - 3 / size && v < sill.v1
      const sash = v >= window.v0 && v < window.v1 && u >= window.u0 && u < window.u1 && art.glow[pos + 1] === 0
      const relief = (sillEdge || sash) ? Math.min(20, Math.max(-20, (m[j] - 128) * 0.85)) : 0
      // Backlit shoji, including slats, retain their authored day colour.
      const timber = art.glow[pos] ? 0 : (m[size * size + j] - 128) * 0.62
      for (let k = 0; k < 3; k++) {
        art.mid[pos + k] += relief
        art.quiet[pos + k] += timber
      }
    }
  }
}

export function bakeHouses() {
  const art = paintHouseArt(true)
  touchPlaster(art)
  return Buffer.concat([art.quiet, art.mid, art.glow].map(pixels => Buffer.from(pixels)))
}
