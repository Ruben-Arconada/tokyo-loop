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

// Condensed punches for longer names. GINZAN ONSEN uses all 59 columns.
// Keep one empty column between letters and three between words. The lens
// spacing belongs to the panel, so a change of destination cannot move it.
const NARROW: Record<string, readonly [width: number, rows: readonly number[]]> = {
  A: [4, [6,9,9,15,9,9,9]], F: [4, [15,8,8,14,8,8,8]],
  H: [4, [9,9,9,15,9,9,9]], I: [3, [7,2,2,2,2,2,7]],
  K: [4, [9,9,10,12,10,9,9]], O: [4, [6,9,9,9,9,9,6]],
  R: [4, [14,9,9,14,12,10,9]], S: [4, [7,8,8,6,1,1,14]],
  U: [4, [9,9,9,9,9,9,6]], '-': [3, [0,0,0,7,0,0,0]],
  E: [4, [15,8,8,14,8,8,15]], G: [4, [6,9,8,11,9,9,7]],
  Z: [4, [15,1,2,2,4,8,15]],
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
function lenses(ctx: CanvasRenderingContext2D, columns: Uint8Array, midY: number, lit: boolean, radius = 2.95) {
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
  ctx.save()
  function wash(x: number, y: number, dx: number, dy: number, stops: [number,string][]) {
    const g = ctx.createLinearGradient(x,y,x+dx,y+dy)
    for (const [t,c] of stops) g.addColorStop(t,c)
    return g
  }

  // A blackened nickel bezel and the inner edge of the smoked cover.
  ctx.fillStyle = '#101110'
  ctx.fillRect(1, 0, 510, 128)
  ctx.fillStyle = wash(0,0,0,128,[
    [0,'#1c201c'], [.1,'#080b0c'], [.25,'#2d2721'], [.67,'#130f0c'],
    [.88,'#482b16'], [.91,'#141716'], [.97,'#716953'], [1,'#10100e'],
  ])
  ctx.fillRect(7, 0, 498, 128)
  ctx.fillStyle = wash(0,0,0,118,[
    [0,'#040506'], [.12,'#201e1c'], [.40,'#1c1410'], [1,'#100905'],
  ])
  ctx.fillRect(7,5,498,113)
  ctx.fillStyle = '#100604'
  ctx.fillRect(12,midY-32,488,65)

  // Dark apertures remain visible in the unexcited rows. Diffusion in
  // the glass spreads further than the orange sheath around each cell.
  lenses(ctx, columns, midY, false, 2.75)
  ctx.fillStyle = '#352015'
  ctx.fill()
  lenses(ctx, columns, midY, true, 2.95)
  ctx.shadowColor = '#ff4a00'
  ctx.shadowBlur = 21
  ctx.fillStyle = '#ff5a08'
  ctx.fill()
  ctx.shadowColor = '#ff7200'
  ctx.shadowBlur = 7
  ctx.fillStyle = '#ff8b23'
  ctx.fill()
  ctx.shadowBlur = 0

  ctx.fillStyle = '#ffefad'
  ctx.fill()
  ctx.lineWidth=.85
  ctx.strokeStyle='#ff8e27'
  ctx.stroke()

  if (nextLabel) {
    // The title is backlit through a brass stencil above the tube.
    ctx.fillStyle = wash(24,0,464,0,[
      [0,'#6d4119'], [.28,'#ebac5d'], [.72,'#ebac5d'], [1,'#6d4119'],
    ])
    for (const side of [-1,1]) {
      const x = side < 0 ? 27 : 360
      ctx.fillRect(x,25,125,2.5)
      ctx.fillRect(side < 0 ? 157 : 349,22,6,8)
    }
    ctx.shadowColor = '#f0740080'
    ctx.shadowBlur = 5
    ctx.fillStyle = '#ffbf67'
    ctx.font = `700 30px ${jaFont}`
    ctx.textAlign = 'right'
    ctx.fillText('次は', 246, 26)
    ctx.font = '700 28px Arial, sans-serif'
    ctx.textAlign = 'left'
    ctx.fillText('NEXT', 266, 27)
    ctx.shadowBlur = 0
  }

  // A high window returns a cool wash over the upper part of the glass.
  ctx.fillStyle = wash(0,0,15,115,[
    [0,'#b3d5de00'], [.22,'#bbdde52e'], [.54,'#b5dae614'],
    [.55,'#acccdb00'], [.91,'#acccdb00'], [1,'#b6ac8b12'],
  ])
  ctx.fillRect(0,0,512,128)
  ctx.save()
  ctx.translate(256,64)
  ctx.scale(4.6,1)
  const smoke = ctx.createRadialGradient(0,0,28,0,0,78)
  smoke.addColorStop(0,'#08040300')
  smoke.addColorStop(.49,'#08040300')
  smoke.addColorStop(.70,'#07030017')
  smoke.addColorStop(1,'#030201ed')
  ctx.fillStyle = smoke
  ctx.fillRect(-60,-65,120,130)
  ctx.restore()
  ctx.fillStyle = wash(5,0,502,0,[
    [0,'#030100f5'], [.034,'#04020100'], [.967,'#04020100'], [1,'#030100f5'],
  ])
  ctx.fillRect(0,0,512,128)
  ctx.restore()
  return true
}
