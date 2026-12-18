/** Coarse terrain vertices can lift the plain through an otherwise level railway.
 * Leave a whole triangle and half a track sample beyond the outer skirt clear.
 * At any point of the ribbon ALL three vertices of the plain are then level. */
export function reliefWeight(distance: number, gridPitch: number, samplePitch: number, reach: number) {
  const clear = reach + gridPitch * Math.SQRT2 + samplePitch / 2
  const t = Math.max(0, Math.min(1, (distance - clear) / gridPitch))
  return t * t * (3 - 2 * t)
}

export interface Garden {
  t: number
  side: number
  near: number
  far: number
  alongBack: number
  alongAhead: number
}

// One box per four metres per side. The two sides never share a texel.
// RG = lateral limits, BA = along limits relative to the bin centre, in
// quarter metres. Empty bins have zero width. No geometry or blended decals.
export function gardenStrip(gardens: readonly Garden[], length: number) {
  const count = Math.ceil(length / 4)
  const width = 256
  const rows = Math.ceil(count / width)
  const step = length / count
  const data = new Uint8Array(width * rows * 2 * 4)
  for (const g of gardens) {
    const at = (g.t % 1) * length
    const a = at - g.alongBack
    const b = at + g.alongAhead
    const side = g.side < 0 ? width * rows : 0
    // Include the feather on both sides, even across a texture row or lap.
    for (let k = Math.floor((a - 1) / step); k <= Math.floor((b + 1) / step); k++) {
      const centre = (k + .5) * step
      const i = 4 * (side + ((k % count) + count) % count)
      const lo = Math.round(g.near * 4), hi = Math.round(g.far * 4)
      const back = 128 + Math.round((a - centre) * 4), front = 128 + Math.round((b - centre) * 4)
      if (data[i + 1] && Math.abs(data[i + 2] + data[i + 3] - 256) < Math.abs(back + front - 256)) continue
      data[i] = lo
      data[i + 1] = hi
      data[i + 2] = back
      data[i + 3] = front
    }
  }
  return { data, width, rows, step, count }
}

export function gardenGlsl(strip: ReturnType<typeof gardenStrip>) {
  return `
// Keep the original seasonal grass, before drawing any furrows or water.
if (pK > 0.0 && abs(vTerrLat) < 48.0 && pDist < 180.0) {
  float s = vTerrS / ${strip.step.toFixed(9)};
  int k = min(int(s), ${strip.count - 1});
  vec4 garden = texelFetch(uTerrGarden, ivec2(k & 255, (k >> 8) + (vTerrLat < 0.0 ? ${strip.rows} : 0)), 0) * 63.75;
  float along = (s - float(k) - 0.5) * ${strip.step.toFixed(9)} + 32.0;
  float edge = min(min(abs(vTerrLat) - garden.r, garden.g - abs(vTerrLat)), min(along - garden.b, garden.a - along));
  pK *= 1.0 - smoothstep(-0.9, 0.0, edge) * (1.0 - smoothstep(125.0, 180.0, pDist));
}`
}
