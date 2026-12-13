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

/** 0.3.0 comparison. Static 512x128 destination texture. The name spans 63 texels even for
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

// Condensed punches for the two names which need more than 59 columns.
// Keep one empty column between letters and three between words. The lens
// spacing belongs to the panel, so a change of destination cannot move it.
const NARROW: Record<string, readonly [width: number, rows: readonly number[]]> = {
  A: [4, [6,9,9,15,9,9,9]], F: [4, [15,8,8,14,8,8,8]],
  H: [4, [9,9,9,15,9,9,9]], I: [3, [7,2,2,2,2,2,7]],
  K: [4, [9,9,10,12,10,9,9]], O: [4, [6,9,9,9,9,9,6]],
  R: [4, [14,9,9,14,12,10,9]], S: [4, [7,8,8,6,1,1,14]],
  U: [4, [9,9,9,9,9,9,6]], '-': [3, [0,0,0,7,0,0,0]],
  ' ': [1, GLYPHS[' ']],
}
const COLS = 59
const PITCH = 8

/** Seven rows under a common smoke filter. One byte per column, top bit
 * first. Unknown or overlong names take signage's fitted text fallback. */
function matrixColumns(name: string): Uint8Array | null {
  if (!name || name.length > COLS) return null
  const condensed = name.length * 6 - 1 > COLS
  const letters: number[] = []
  for (const ch of name) {
    if (!GLYPHS[ch]) return null
    if (letters.length) letters.push(0)
    const [width, rows] = (condensed && NARROW[ch]) || [5, GLYPHS[ch]]
    if (letters.length + width > COLS) return null
    for (let x = width - 1; x >= 0; x--) {
      let bits = 0
      for (const row of rows) bits = (bits << 1) | ((row >> x) & 1)
      letters.push(bits)
    }
  }
  const columns = new Uint8Array(COLS)
  columns.set(letters, Math.floor((COLS - letters.length) / 2))
  return columns
}

/** One path for all the unlit lenses, another for every lit one. Eight
 * texels per cell put four device pixels between centres at 932×430 @2,
 * with enough dark gap for mip-filtering as the cab rocks. */
function lenses(ctx: CanvasRenderingContext2D, columns: Uint8Array, midY: number, lit: boolean) {
  const radius = 2.95
  ctx.beginPath()
  for (let col = 0; col < COLS; col++) {
    for (let row = 0; row < 7; row++) {
      if (!!(columns[col] & (64 >> row)) !== lit) continue
      const x = 256 + (col - (COLS - 1) / 2) * PITCH
      const y = midY + (row - 3) * PITCH
      ctx.moveTo(x + radius, y)
      ctx.arc(x, y, radius, 0, 2 * Math.PI)
    }
  }
}

export function paintAmberDisplay(ctx: CanvasRenderingContext2D, name: string, nextLabel: boolean, jaFont: string): boolean {
  const columns = matrixColumns(name)
  if (!columns) return false
  // Keep the bottom row in view even with the legacy HUD framing.
  const midY = nextLabel ? 78 : 64
  // The deep, black rubber seat shades the upper edge. Its lower lip
  // catches a sliver of light from the windshield.
  const seat = ctx.createLinearGradient(0, 0, 0, 128)
  seat.addColorStop(0, '#020304')
  seat.addColorStop(0.13, '#182023')
  seat.addColorStop((midY - 34) / 128, '#101314')
  seat.addColorStop((midY - 32) / 128, '#070808')
  seat.addColorStop((midY + 32) / 128, '#0f0d0a')
  seat.addColorStop((midY + 36) / 128, '#38352b')
  seat.addColorStop((midY + 38) / 128, '#0c1112')
  seat.addColorStop(0.95, '#0b0e0e')
  seat.addColorStop(0.97, '#62685b')
  seat.addColorStop(1, '#171917')
  ctx.fillStyle = seat
  ctx.fillRect(4, 0, 504, 128)
  ctx.fillStyle = '#090603'
  ctx.fillRect(12, midY - 32, 488, 64)
  lenses(ctx, columns, midY, false)
  ctx.fillStyle = '#35251a'
  ctx.fill()
  lenses(ctx, columns, midY, true)
  ctx.shadowColor = '#ff6200cc'
  ctx.shadowBlur = 5
  ctx.fillStyle = '#fff49a'
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.lineWidth = 0.75
  ctx.strokeStyle = '#ff9c20'
  ctx.stroke()

  if (nextLabel) {
    ctx.fillStyle = '#a86c24'
    ctx.fillRect(28, 25, 128, 3)
    ctx.fillRect(356, 25, 128, 3)
    ctx.fillStyle = '#ffb74a'
    ctx.font = `700 30px ${jaFont}`
    ctx.textAlign = 'right'
    ctx.fillText('次は', 246, 26)
    ctx.font = '700 28px Arial, sans-serif'
    ctx.textAlign = 'left'
    ctx.fillText('NEXT', 266, 27)
  }

  // The pane shares the driver's fixed eye. Catch the window above the
  // letters, then dim it where it disappears under the raised frame.
  const glass = ctx.createLinearGradient(0, 0, 14, 118)
  glass.addColorStop(0, '#bddae300')
  glass.addColorStop(0.20, '#bddae333')
  glass.addColorStop(0.52, '#bddae316')
  glass.addColorStop(0.53, '#bddae300')
  glass.addColorStop(0.9, '#bddae300')
  glass.addColorStop(1, '#bddae316')
  ctx.fillStyle = glass
  ctx.fillRect(6, 4, 500, 116)
  const shade = ctx.createLinearGradient(4, 0, 508, 0)
  shade.addColorStop(0, '#000000ed')
  shade.addColorStop(0.036, '#00000000')
  shade.addColorStop(0.96, '#00000000')
  shade.addColorStop(1, '#000000d6')
  ctx.fillStyle = shade
  ctx.fillRect(4, 0, 504, 123)
  return true
}
