// Alternate input for the unchanged houseArt suite. Its unshaded reference
// must stay the original reference. Both shaded calls use the mobile payload.
import { bakeHouses } from '../../scripts/bakeHouses.ts'
import { decodeHouses } from '../../src/game/bakedHouses.ts'
import { paintHouseArt as original } from '../../src/game/houseArt.ts'

export * from '../../src/game/houseArt.ts'

export let bakedReads = 0

export function paintHouseArt(shade = true) {
  if (!shade) return original(false)
  bakedReads++
  return decodeHouses(bakeHouses().toString('base64'))
}
