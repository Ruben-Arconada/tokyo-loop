/** Five columns by seven rows, drawn for the small roll in the 301.
 * Each row is a five-bit mask. Never ask a device font to fit romaji. */
const GLYPHS: Record<string, readonly number[]> = {
  A: [14,17,17,31,17,17,17], B: [30,17,17,30,17,17,30],
  C: [14,17,16,16,16,17,14], D: [30,17,17,17,17,17,30],
  E: [31,16,16,30,16,16,31], F: [31,16,16,30,16,16,16],
  G: [14,17,16,23,17,17,15], H: [17,17,17,31,17,17,17],
  I: [14,4,4,4,4,4,14], J: [7,2,2,2,2,18,12],
  K: [17,18,20,24,20,18,17], L: [16,16,16,16,16,16,31],
  M: [17,27,21,21,17,17,17], N: [17,25,25,21,19,19,17],
  O: [14,17,17,17,17,17,14], P: [30,17,17,30,16,16,16],
  Q: [14,17,17,17,21,18,13], R: [30,17,17,30,20,18,17],
  S: [15,16,16,14,1,1,30], T: [31,4,4,4,4,4,4],
  U: [17,17,17,17,17,17,14], V: [17,17,17,17,17,10,4],
  W: [17,17,17,21,21,21,10], X: [17,17,10,4,10,17,17],
  Y: [17,17,10,4,4,4,4], Z: [31,1,2,4,8,16,31],
  '-': [0,0,0,31,0,0,0], ' ': [0,0,0,0,0,0,0],
}

/** Static 512x128 destination texture. The name spans 63 texels even for
 * long stops. A faint unlit matrix and a warm core survive mip reduction. */
export function paintAmberName(ctx: CanvasRenderingContext2D, name: string, midY: number): boolean {
  if (!name.length || [...name].some(ch => !GLYPHS[ch])) return false
  const cells = name.length * 6 - 1
  const dx = Math.min(8.5, 476 / cells)
  const dy = 9
  const grid = Math.floor((480 / dx - cells) / 2)
  const left = 256 - cells * dx / 2
  ctx.shadowBlur = 0
  ctx.fillStyle = '#291d12'
  for (let col = -grid; col < cells + grid; col++) {
    for (let row = 0; row < 7; row++) {
      ctx.fillRect(left + (col + 0.1) * dx, midY + (row - 3.4) * dy, dx * 0.8, dy * 0.8)
    }
  }
  ctx.beginPath()
  for (let i = 0; i < name.length; i++) {
    const glyph = GLYPHS[name[i]]
    for (let row = 0; row < glyph.length; row++) {
      for (let col = 0; col < 5; col++) {
        if (glyph[row] & (16 >> col)) {
          ctx.rect(left + (i * 6 + col + 0.065) * dx, midY + (row - 3.435) * dy, dx * 0.87, dy * 0.87)
        }
      }
    }
  }
  ctx.shadowColor = '#ff7900'
  ctx.shadowBlur = 6
  ctx.fillStyle = '#ffda7c'
  ctx.fill()
  ctx.shadowBlur = 0
  return true
}
