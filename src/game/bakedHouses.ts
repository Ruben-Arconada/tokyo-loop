import type { HouseArt } from './houseArt.ts'

export function decodeHouses(encoded: string): HouseArt {
  const binary = atob(encoded)
  const n = 128 * 128 * 4
  if (binary.length !== 3 * n) throw Error('Atlas de fachadas incompleto')
  const rgba = new Uint8ClampedArray(binary.length)
  for (let i=0; i<rgba.length; i++) rgba[i] = binary.charCodeAt(i)
  return { size: 128, quiet: rgba.subarray(0,n), mid: rgba.subarray(n,2*n), glow: rgba.subarray(2*n) }
}
