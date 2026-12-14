import * as THREE from 'three'
import { STATIONS } from '../data/stations.ts'
// Explicit `.ts` on this one specifier, as worldHash.ts does: node's ESM
// resolver will not guess an extension, and test/signageArtwork.test.ts runs
// these makers for real (against a recording canvas) to pin their output.
import { hashString, mulberry32 } from './Rng.ts'
import { FORM_WIDTH, finishPaper, paintCharm, paintPencilRack, paintServicePanel, paintSwitchPlate } from './deskCraft.ts'
import { BALLAST_ATLAS, paintBallastAtlas } from './trackBed.ts'
import { paintAmberDisplay, paintAmberName } from './amberDisplay.ts'

// Everything in this file bakes ARTWORK — grime, window grids, tile noise —
// so it runs on fixed seeds rather than a world stream: the textures should
// look the same in every world, and identical between two loads so screenshot
// comparisons mean something.
//
// Every texture owns its seed. Up to 0.2.3 the whole module shared ONE
// sequence, so a texture's grain depended on how many numbers every maker
// called BEFORE it had drawn. Retiring the facade grids, or painting a
// texture on demand instead of at load, would have silently re-grained the
// ballast, the ground and the cab — invisible to the world hash (textures are
// not in it) and fatal to any before/after comparison.
//
// The seeds below are not fresh picks. Each one is the state that shared
// generator was in at the moment its maker used to be entered, in the game's
// real build order: City → Scenery → TrainConsist → the track bed → the cab.
// mulberry32's whole state is a single 32-bit counter, so a new generator
// seeded with that state RESUMES the old sequence: every texture is pixel for
// pixel what it was, and now stays that way whatever is built around it.
// The trailing number is the count of draws the old sequence had dealt by
// then (seed = 0x516ea6 + draws · 0x6d2b79f5, mod 2³²).
//
// Checked twice: test/signageArtwork.test.ts replays the old order and
// compares each maker's canvas calls against digests recorded at 5fd2cbf, and
// `__artworkHash()` (src/dev/artworkHash.ts) hashes the real pixels in the
// browser.
//
// A NEW texture takes a new literal of its own. Never reuse one of these, and
// never derive a seed from the order things happen to be built in.
export const ARTWORK_SEEDS = Object.freeze({
  windowsBusiness: 0x00516ea6, //      0 — City's six district facades…
  windowsDowntown: 0xe6bdcf50, //    450
  windowsShitamachi: 0xe11fb953, //  729
  windowsGreen: 0x7e7c086d, //       843
  windowsYouth: 0x50c00cd1, //       927
  windowsBay: 0x65cf9eef, //        1157
  platformTile: 0x79f7fb35, //      1523
  windowsSkyline: 0xc4d67875, //    1587 — …and Scenery's distant tower belt
  roofTile: 0xff1b7bbd, //          1883
  trainBodyPanel: 0xe3fa38b6, //    2000
  ballast: 0x72619a52, //           5500
  groundPlane: 0x5681f1aa, //      16500
  groundEmbankment: 0xb57ec87a, // 27140
  tracksideWear: 0x147b9f4a, //    37780
  cabWallPanel: 0x7784f60a, //     38740
  cabDarkPanel: 0x05ec57a6, //     42240
})

// Three makers are called more than once, and each call has to find ITS seed
// without knowing what was built before it. Two of them can tell from their
// own arguments which texture they are painting — the seven facade grids all
// differ in `cols×rows`, the three scuffed panels in their base colour — so
// those look themselves up, and the callers did not have to change. (The
// ground cannot: see `makeGroundTexture`.)
//
// A signature nobody has registered gets a seed hashed from that signature:
// still fixed, still independent of build order, just not one of the grains
// captured above. Mind the consequence — re-tinting a cab panel changes its
// key and so its scratches. Pass the old seed explicitly to keep them.
const WINDOW_GRID_SEEDS = new Map<string, number>([
  ['12x20', ARTWORK_SEEDS.windowsBusiness],
  ['9x15', ARTWORK_SEEDS.windowsDowntown],
  ['6x10', ARTWORK_SEEDS.windowsShitamachi],
  ['6x9', ARTWORK_SEEDS.windowsGreen],
  ['8x13', ARTWORK_SEEDS.windowsYouth],
  ['11x18', ARTWORK_SEEDS.windowsBay],
  ['10x16', ARTWORK_SEEDS.windowsSkyline],
])

const SCUFFED_PANEL_SEEDS = new Map<string, number>([
  ['#8fc31f', ARTWORK_SEEDS.trainBodyPanel],
  ['#3d4440', ARTWORK_SEEDS.cabWallPanel],
  ['#272c28', ARTWORK_SEEDS.cabDarkPanel],
])

/** The seed a facade grid of this shape paints with, unless its caller names another. */
export function windowGridSeed(cols: number, rows: number): number {
  const key = `${cols}x${rows}`
  return WINDOW_GRID_SEEDS.get(key) ?? hashString(`artwork:window-grid:${key}`)
}

/** The seed a scuffed panel of this base colour paints with, unless its caller names another. */
export function scuffedPanelSeed(base: string): number {
  const key = base.toLowerCase()
  return SCUFFED_PANEL_SEEDS.get(key) ?? hashString(`artwork:scuffed-panel:${key}`)
}

/** Worn metal/plastic panel texture for the cab console and pillars. */
export function makeScuffedPanelTexture(base = '#1c1f26', seed = scuffedPanelSeed(base)): THREE.CanvasTexture {
  const rnd = mulberry32(seed)
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = base
  ctx.fillRect(0, 0, size, size)
  for (let i = 0; i < 500; i++) {
    const x = rnd() * size
    const y = rnd() * size
    const len = 2 + rnd() * 10
    const angle = rnd() * Math.PI * 2
    const shade = rnd() < 0.5 ? 255 : 0
    ctx.strokeStyle = `rgba(${shade},${shade},${shade},${(0.08 + rnd() * 0.12).toFixed(3)})`
    ctx.lineWidth = 0.6 + rnd()
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len)
    ctx.stroke()
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * Japan Loop's signature green. A nod to the warbler-green tradition of
 * Tokyo's loop line — color alone is not protectable, and this is our own
 * palette pick, used consistently across signage, HUD and branding.
 */
export const LOOP_LINE_COLOR = 0x8fc31f

export interface StationSignOptions {
  nameEn: string
  nameJa: string
  nameKana: string
  /** e.g. "JL01" */
  code: string
  prevNameEn: string
  nextNameEn: string
}

function drawTracked(ctx: CanvasRenderingContext2D, text: string, cx: number, y: number, trackingPx: number) {
  const chars = [...text]
  const widths = chars.map((ch) => ctx.measureText(ch).width)
  const total = widths.reduce((a, b) => a + b, 0) + trackingPx * (chars.length - 1)
  let x = cx - total / 2
  const prevAlign = ctx.textAlign
  ctx.textAlign = 'left'
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], x, y)
    x += widths[i] + trackingPx
  }
  ctx.textAlign = prevAlign
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** Draws a stylized JR-style station sign (kanban) — original artwork, not a reproduction of real JR signage files. */
/**
 * The board's Japanese faces, most specific first. Han unification means the
 * same code point draws as a Chinese or a Japanese glyph depending on the font
 * and the LANGUAGE the text is shaped in — and the page is `lang="es"`, so a
 * phone without a Japanese UI fell through to its Chinese face (戸, 清 drawn
 * the wrong way). Android ships "Noto Sans CJK JP"; Apple "Hiragino"; Windows
 * "Yu Gothic". All local: no webfont, so nothing to wait for before painting.
 */
export const JA_FONT_STACK = '"Noto Sans CJK JP", "Noto Sans JP", "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif'

const SIGN_ENAMEL = '#174437'
const SIGN_IVORY = '#fff4d8'

export function makeStationSignTexture(opts: StationSignOptions, enamel = true): THREE.CanvasTexture {
  const W = 1024
  const H = 384
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  // Shaping language for the kanji (see JA_FONT_STACK): the element's own
  // `lang`, and the context's where the browser has it.
  canvas.lang = 'ja'
  const ctx = canvas.getContext('2d')!
  if ('lang' in ctx) (ctx as { lang: string }).lang = 'ja'
  const lineHex = '#' + LOOP_LINE_COLOR.toString(16).padStart(6, '0')

  ctx.fillStyle = '#f5f3ec'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = lineHex
  ctx.fillRect(0, 0, W, 44)
  if (enamel) {
    // Preserve the line colour along the crown. The station number and
    // direction arrows need darker enamel behind them under the night glow.
    ctx.fillStyle = SIGN_ENAMEL
    ctx.fillRect(0, 0, W, 9)
    ctx.fillRect(0, 40, W, 4)
    ctx.fillRect(0, 44, 8, H - 100)
    ctx.fillRect(W - 8, 44, 8, H - 100)
  }
  ctx.fillRect(0, H - 56, W, 56)

  const badgeX = 28
  const badgeY = 58
  const badgeW = 152
  const badgeH = 152
  if (enamel) {
    ctx.fillRect(badgeX, badgeY, badgeW, badgeH)
    ctx.fillStyle = SIGN_IVORY
    ctx.fillRect(badgeX + 5, badgeY + 5, badgeW - 10, badgeH - 10)
    ctx.fillStyle = SIGN_ENAMEL
    ctx.fillRect(badgeX + 9, badgeY + 9, badgeW - 18, badgeH - 18)
    ctx.fillStyle = SIGN_IVORY
    for (const x of [badgeX + 16, badgeX + badgeW - 16]) {
      for (const y of [badgeY + 16, badgeY + badgeH - 16]) {
        ctx.beginPath()
        ctx.arc(x, y, 3.5, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  } else {
    ctx.fillStyle = lineHex
    roundRect(ctx, badgeX, badgeY, badgeW, badgeH, 20)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
  }
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.font = enamel ? '700 36px Arial, sans-serif' : '700 30px Arial, sans-serif'
  ctx.fillText(opts.code.replace(/[0-9]/g, ''), badgeX + badgeW / 2, badgeY + 46)
  ctx.font = '800 78px Arial, sans-serif'
  ctx.fillText(opts.code.replace(/\D/g, ''), badgeX + badgeW / 2, badgeY + 132)

  const textCenterX = badgeX + badgeW + (W - (badgeX + badgeW)) / 2

  ctx.fillStyle = '#4a4a4a'
  ctx.font = `500 28px ${JA_FONT_STACK}`
  ctx.fillText(opts.nameKana, textCenterX, 84)

  ctx.fillStyle = '#161616'
  ctx.font = `700 98px ${JA_FONT_STACK}`
  ctx.fillText(opts.nameJa, textCenterX, 192)

  // The Latin name is what most players READ: at 42 px it was under five
  // pixels tall on the driver's board from a stopped cab — "the signs do not
  // say the stations' names" (Rubén). 58 px bold is still well under the
  // kanji's 98, as on a real board, and the longest name on the ring
  // (SHIRAKAWA-GO) fits the field beside the badge with room on both sides.
  ctx.fillStyle = '#222222'
  ctx.font = '700 58px "Frutiger LT Std", "Myriad Pro", "Segoe UI", Arial, sans-serif'
  drawTracked(ctx, opts.nameEn.toUpperCase(), textCenterX, 262, 3)

  ctx.fillStyle = enamel ? SIGN_IVORY : '#ffffff'
  ctx.font = '600 30px Arial, sans-serif'
  ctx.textAlign = 'left'
  ctx.fillText('◀ ' + opts.prevNameEn.toUpperCase(), 28, H - 20)
  ctx.textAlign = 'right'
  ctx.fillText(opts.nextNameEn.toUpperCase() + ' ▶', W - 28, H - 20)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 16
  return tex
}

/**
 * The stand-in every station board wears while its real texture is not
 * resident (signResidency.ts): the board's own colours at 64×24 — cream
 * field, the line-green bands at their real proportions, and a grey bar where
 * the name's ink averages out. Past ~150 units a board is under 26 px wide
 * and this is what it looked like anyway. Shared by all thirty; no dice.
 */
export function makeStationSignPlaceholderTexture(enamel = true): THREE.CanvasTexture {
  const W = 64
  const H = 24
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  const lineHex = '#' + LOOP_LINE_COLOR.toString(16).padStart(6, '0')
  ctx.fillStyle = '#f5f3ec'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = lineHex
  ctx.fillRect(0, 0, W, 3) // 44 / 384
  if (enamel) ctx.fillStyle = SIGN_ENAMEL
  ctx.fillRect(0, H - 4, W, 4) // 56 / 384
  ctx.fillRect(2, 4, 9, 9) // the station-number badge
  ctx.fillStyle = '#9a9894'
  ctx.fillRect(20, 8, 34, 7) // the kanji name, averaged
  ctx.fillStyle = '#c4c2bc'
  ctx.fillRect(24, 16, 26, 2) // the romaji line
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * LED-style destination roll sign, used on the cab dashboard's "next stop" readout.
 *
 * `nextLabel` adds the 次は / NEXT the real panels carry at their left edge.
 * Without it the very first frame of the game showed 東京 on the platform
 * board and YOKOHAMA on the desk, and five of seven blind judges read the
 * pair as an incoherence: nothing said the desk names the NEXT stop. Both
 * languages, like the panels on the line; baked signage is diegetic and is
 * not translated. Painted once per destination (CabInterior.setDestination),
 * never per frame.
 */
export function makeDestinationTexture(
  text: string, nextLabel = false, finished = false, matrix = false, diodes = true,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#080808'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  if (matrix && diodes && paintAmberDisplay(ctx, text, nextLabel, JA_FONT_STACK)) return tex
  if (finished) {
    // Smoked glass. Paint only when the destination changes, in the same map.
    const glass = ctx.createLinearGradient(0, 0, 12, 128)
    glass.addColorStop(0, '#101719')
    glass.addColorStop(0.13, '#243137')
    glass.addColorStop(0.37, '#131c1e')
    glass.addColorStop(0.38, '#0c1112')
    glass.addColorStop(1, '#070a0c')
    ctx.fillStyle = glass
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = '#86531a'
    if (nextLabel) {
      ctx.fillRect(27, 24, 126, 4)
      ctx.fillRect(359, 24, 126, 4)
    }
  }
  let nameY = canvas.height / 2 + 4
  let px = 56
  if (nextLabel) {
    // A small centred line over the name, in a dimmer amber so the eye lands
    // on the station. Centred, not at the panel's left edge as on the line's
    // own LEDs: from the driver's seat the brake handle covers the left
    // quarter of this panel, and a label there was half hidden.
    ctx.fillStyle = finished ? '#ffb444' : '#c98a10'
    ctx.font = `700 30px ${JA_FONT_STACK}`
    ctx.textAlign = 'right'
    ctx.fillText('次は', canvas.width / 2 - 10, 26)
    ctx.font = '700 26px Arial, sans-serif'
    ctx.textAlign = 'left'
    ctx.fillText('NEXT', canvas.width / 2 + 10, 27)
    ctx.textAlign = 'center'
    nameY = 84
    px = finished ? 63 : 52
  }
  if (finished) {
    ctx.shadowColor = '#f7790088'
    ctx.shadowBlur = 9
  }
  ctx.fillStyle = finished ? '#ffca55' : '#ffb703'
  // Shrink to fit: no name is wider than the panel today, but one must never be clipped.
  const room = canvas.width - 24
  ctx.font = `700 ${px}px Arial, sans-serif`
  const w = ctx.measureText(text).width
  if (w > room) {
    px = Math.max(30, Math.floor((px * room) / w))
    ctx.font = `700 ${px}px Arial, sans-serif`
  }
  // ?craft=off keeps 0.3.0's scalable square cells for comparison.
  const legacyMatrix = matrix && !diodes
  if (!legacyMatrix || !paintAmberName(ctx, text, nameY)) ctx.fillText(text, canvas.width / 2, nameY)
  return tex
}

/** Generates a tileable platform floor texture: light tile grid + subtle tonal variation. */
export function makePlatformTileTexture(): THREE.CanvasTexture {
  const rnd = mulberry32(ARTWORK_SEEDS.platformTile)
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#b9b3a4'
  ctx.fillRect(0, 0, size, size)
  const tile = 32
  for (let y = 0; y < size; y += tile) {
    for (let x = 0; x < size; x += tile) {
      const shade = 4 + Math.floor(rnd() * 10)
      ctx.fillStyle = `rgba(0,0,0,${(shade / 255).toFixed(3)})`
      ctx.fillRect(x + 1, y + 1, tile - 2, tile - 2)
    }
  }
  ctx.strokeStyle = 'rgba(60,55,45,0.35)'
  ctx.lineWidth = 1.5
  for (let i = 0; i <= size; i += tile) {
    ctx.beginPath()
    ctx.moveTo(i, 0)
    ctx.lineTo(i, size)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(0, i)
    ctx.lineTo(size, i)
    ctx.stroke()
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** Tileable ballast (crushed gravel) texture + matching roughness map for the track bed. */
export function makeBallastTexture(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const rnd = mulberry32(ARTWORK_SEEDS.ballast)
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const rCanvas = document.createElement('canvas')
  rCanvas.width = size
  rCanvas.height = size
  const rCtx = rCanvas.getContext('2d')!

  ctx.fillStyle = '#4a463f'
  ctx.fillRect(0, 0, size, size)
  rCtx.fillStyle = '#999999'
  rCtx.fillRect(0, 0, size, size)

  for (let i = 0; i < 2200; i++) {
    const x = rnd() * size
    const y = rnd() * size
    const r = 1 + rnd() * 2.2
    const shade = 40 + Math.floor(rnd() * 70)
    ctx.fillStyle = `rgb(${shade + 20},${shade + 14},${shade})`
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
    const rough = 140 + Math.floor(rnd() * 100)
    rCtx.fillStyle = `rgb(${rough},${rough},${rough})`
    rCtx.beginPath()
    rCtx.arc(x, y, r, 0, Math.PI * 2)
    rCtx.fill()
  }

  const map = new THREE.CanvasTexture(canvas)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.colorSpace = THREE.SRGBColorSpace
  const roughnessMap = new THREE.CanvasTexture(rCanvas)
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping
  return { map, roughnessMap }
}

/**
 * The ballast bed's artwork: the two-tile atlas (bare gravel | the same bed
 * under snow) painted by trackBed.ts, which owns the pixels, the palette and
 * its own fixed seed — nothing here touches this module's shared `rnd`.
 *
 * A DataTexture, not a canvas: the painter already produces raw sRGB bytes,
 * so there is no second copy in a canvas backing store. No roughness map —
 * gravel is simply rough.
 */
export function makeBallastBedTexture(): THREE.DataTexture {
  const tex = new THREE.DataTexture(paintBallastAtlas(), BALLAST_ATLAS.width, BALLAST_ATLAS.height)
  tex.colorSpace = THREE.SRGBColorSpace
  // u addresses one tile of the atlas and must never wrap into the other;
  // v runs along the track and repeats every five sleepers.
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.RepeatWrapping
  // Seen at grazing angles from 3 units up: mipmaps are what keep the gravel
  // from boiling, and the caller adds anisotropy so they do not blur it away.
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}

/** Raised-dot tactile paving strip texture (also used as a pseudo bump map). */
export function makeTactilePavingTexture(): THREE.CanvasTexture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#c9a227'
  ctx.fillRect(0, 0, size, size)
  ctx.fillStyle = '#8a6d15'
  const step = size / 4
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      ctx.beginPath()
      ctx.arc(x * step + step / 2, y * step + step / 2, step * 0.28, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export interface WindowGridOptions {
  /** Unlit window glass tint. */
  glass?: string
  /** Facade tone between windows (multiplied by the material color). */
  facade?: string
  /** Chance each window is lit at night. */
  litChance?: number
  /** Pool of lit-window colors — mostly warm whites, sometimes a colorful one. */
  litColors?: string[]
  /**
   * Which windows are lit, and when each switches on. Defaults to the seed
   * registered for this `cols×rows` (see `windowGridSeed`); name one to keep
   * a facade's pattern while changing its grid, or to give two grids of the
   * same shape different evenings.
   */
  seed?: number
}

/** Procedural window-lit texture for building facades: a grid of rectangles, some randomly "lit". */
export function makeWindowGridTexture(cols: number, rows: number, opts: WindowGridOptions = {}): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const { glass = '#3d4552', facade = '#2a2e36', litChance = 0.4, litColors = ['#fff6da', '#fff6da', '#fff6da', '#ffe9b0'] } = opts
  const rnd = mulberry32(opts.seed ?? windowGridSeed(cols, rows))
  // 256² is indistinguishable at the distances facades are ever seen from,
  // and a quarter of the VRAM of the old 512² canvases.
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const emCanvas = document.createElement('canvas')
  emCanvas.width = size
  emCanvas.height = size
  const emCtx = emCanvas.getContext('2d')!

  ctx.fillStyle = facade
  ctx.fillRect(0, 0, size, size)
  // The emissive canvas stays TRANSPARENT: each lit window is drawn with a
  // random alpha that acts as its personal "switch-on threshold" — the
  // progressive-windows shader lights a window once dusk passes its alpha.
  emCtx.clearRect(0, 0, size, size)

  const stepX = size / cols
  const stepY = size / rows
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * stepX + stepX * 0.18
      const y = r * stepY + stepY * 0.18
      const w = stepX * 0.64
      const h = stepY * 0.64
      ctx.fillStyle = glass
      ctx.fillRect(x, y, w, h)
      if (rnd() < litChance) {
        const hex = litColors[Math.floor(rnd() * litColors.length)]
        const rr = parseInt(hex.slice(1, 3), 16)
        const gg = parseInt(hex.slice(3, 5), 16)
        const bb = parseInt(hex.slice(5, 7), 16)
        const key = 0.08 + rnd() * 0.9
        emCtx.fillStyle = `rgba(${rr},${gg},${bb},${key.toFixed(3)})`
        emCtx.fillRect(x, y, w, h)
      }
    }
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  const emissiveMap = new THREE.CanvasTexture(emCanvas)
  emissiveMap.colorSpace = THREE.SRGBColorSpace
  // No mipmaps on the threshold-alpha map: averaging alpha against the
  // transparent background would make distant facades switch on in blocks
  // (and shift with LOD) instead of window by window.
  emissiveMap.generateMipmaps = false
  emissiveMap.minFilter = THREE.LinearFilter
  return { map, emissiveMap }
}

/**
 * Kawara roof-tile pattern: horizontal courses with staggered joints and
 * per-tile shade variation, drawn in neutral grays so each roof's instance
 * tint colors it. Mapped up the slope (v) and along the eave (u).
 */
export function makeRoofTileTexture(): THREE.CanvasTexture {
  const rnd = mulberry32(ARTWORK_SEEDS.roofTile)
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#8f8f92'
  ctx.fillRect(0, 0, size, size)
  const rows = 9
  const cols = 12
  const rowH = size / rows
  const colW = size / cols
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (colW / 2)
    for (let c = -1; c < cols; c++) {
      // Per-tile tonal wobble.
      const shade = 128 + Math.floor((rnd() - 0.5) * 34)
      ctx.fillStyle = `rgb(${shade},${shade},${Math.min(255, shade + 3)})`
      ctx.fillRect(c * colW + offset + 1, r * rowH + 1, colW - 2, rowH - 2)
      // Rounded tile-cap hint at the course edge.
      ctx.fillStyle = 'rgba(255,255,255,0.10)'
      ctx.fillRect(c * colW + offset + 1, r * rowH + 1, colW - 2, 3)
    }
    // Course shadow line — what makes the rows read as overlapping tiles.
    ctx.fillStyle = 'rgba(0,0,0,0.38)'
    ctx.fillRect(0, (r + 1) * rowH - 2.5, size, 2.5)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * Worn trackside ground band: oily gravel and dead grass tones near the
 * rails, alpha-fading to nothing at both edges so it melts into the ground
 * plane without a visible seam.
 */
export function makeTracksideWearTexture(): THREE.CanvasTexture {
  const rnd = mulberry32(ARTWORK_SEEDS.tracksideWear)
  const w = 256
  const h = 256
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, w, h)
  const tones = ['#3d3a32', '#46423a', '#38352c', '#4a443a', '#403c30', '#35322b']
  for (let i = 0; i < 240; i++) {
    const x = rnd() * w
    const y = rnd() * h
    const r = 10 + rnd() * 42
    // Fade strength by distance from horizontal center so blobs thin out
    // toward the edges before the hard alpha ramp even kicks in.
    const centerFade = 1 - Math.abs(x / w - 0.5) * 2
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    const tone = tones[Math.floor(rnd() * tones.length)]
    g.addColorStop(0, tone + Math.round(200 * centerFade).toString(16).padStart(2, '0'))
    g.addColorStop(1, tone + '00')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * Shared dusk progress for every window-lit material: 0 = broad daylight
 * (all windows dark), 1 = deep night (all lit). Driven once per frame from
 * the day/night cycle.
 */
export const WINDOW_DUSK_UNIFORM = { value: 0 }

/**
 * Patches a MeshStandardMaterial so each emissive-map window switches on
 * individually when dusk passes the window's baked alpha threshold —
 * instead of the whole facade fading in at once. One uniform shared by all
 * patched materials; zero extra draw calls.
 */
export function applyProgressiveWindows(mat: THREE.MeshStandardMaterial) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindowDusk = WINDOW_DUSK_UNIFORM
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float uWindowDusk;\nvoid main() {')
      .replace(
        '#include <emissivemap_fragment>',
        `#ifdef USE_EMISSIVEMAP
  vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );
  totalEmissiveRadiance *= emissiveColor.rgb * step( 1.0 - uWindowDusk, emissiveColor.a );
#endif`,
      )
  }
  mat.customProgramCacheKey = () => 'progressive-windows'
}

/** Soft radial glow disc for the sun — bright core fading out, so it reads as a glowing body instead of a hard square sprite. */
export function makeSunTexture(): THREE.CanvasTexture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.18, 'rgba(255,246,214,1)')
  g.addColorStop(0.34, 'rgba(255,230,160,0.55)')
  g.addColorStop(0.62, 'rgba(255,214,130,0.16)')
  g.addColorStop(1, 'rgba(255,200,110,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** Full moon with subtle maria blotches and a soft halo. */
export function makeMoonTexture(): THREE.CanvasTexture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const halo = ctx.createRadialGradient(size / 2, size / 2, size * 0.3, size / 2, size / 2, size / 2)
  halo.addColorStop(0, 'rgba(222,230,255,0.35)')
  halo.addColorStop(1, 'rgba(222,230,255,0)')
  ctx.fillStyle = halo
  ctx.fillRect(0, 0, size, size)
  ctx.fillStyle = '#e8edfa'
  ctx.beginPath()
  ctx.arc(size / 2, size / 2, size * 0.3, 0, Math.PI * 2)
  ctx.fill()
  // Maria: a few soft gray blotches, deterministic layout so every load matches.
  const blotches = [
    [0.42, 0.38, 0.10], [0.58, 0.45, 0.08], [0.5, 0.6, 0.12], [0.38, 0.55, 0.06], [0.62, 0.6, 0.05],
  ]
  ctx.fillStyle = 'rgba(150,160,190,0.4)'
  for (const [bx, by, br] of blotches) {
    ctx.beginPath()
    ctx.arc(size * bx, size * by, size * br, 0, Math.PI * 2)
    ctx.fill()
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * Soft cumulus blob — overlapping radial gradients on a transparent canvas.
 * Every gradient is sized to fade fully out INSIDE the canvas: puffs that
 * reached the edges used to get chopped into hard horizontal cuts on the
 * biggest clouds.
 */
// Raw pixels on purpose, NOT a 2D canvas: canvas backing stores are alpha-
// premultiplied, and un-premultiplying on texture upload divides each channel
// by a near-zero alpha along the puffs' soft edges. On iOS's GPU canvas the
// rounding error in that division exploded into saturated per-channel confetti
// speckles all over the cloud bodies. A DataTexture never premultiplies:
// RGB stays a constant 255 and only the analytic alpha varies.
export function makeCloudTexture(): THREE.DataTexture {
  const w = 512
  const h = 256
  // px, py, radius as fraction of height — chosen so px*w ± r and py*h ± r
  // always stay within the canvas.
  const puffs: [number, number, number][] = [
    [0.34, 0.56, 0.34], [0.5, 0.5, 0.4], [0.66, 0.56, 0.32], [0.42, 0.44, 0.28], [0.58, 0.42, 0.24], [0.26, 0.62, 0.2], [0.74, 0.62, 0.18],
  ]
  // Same ramp the old radial gradient described: 0.85 core → 0 at the rim.
  const profile = (t: number): number => {
    if (t >= 1) return 0
    if (t < 0.55) return 0.85 + (0.38 - 0.85) * (t / 0.55)
    if (t < 0.85) return 0.38 + (0.08 - 0.38) * ((t - 0.55) / 0.3)
    return 0.08 * (1 - (t - 0.85) / 0.15)
  }
  const radii = puffs.map(([px, py, pr]) =>
    Math.min(h * pr, w * px - 2, w * (1 - px) - 2, h * py - 2, h * (1 - py) - 2),
  )
  const data = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let a = 0
      for (let p = 0; p < puffs.length; p++) {
        const dx = x - w * puffs[p][0]
        const dy = y - h * puffs[p][1]
        const pa = profile(Math.hypot(dx, dy) / radii[p])
        a += pa * (1 - a) // source-over stacking, like the old painted circles
      }
      const i = (y * w + x) * 4
      data[i] = 255
      data[i + 1] = 255
      data[i + 2] = 255
      data[i + 3] = Math.round(Math.min(1, a) * 255)
    }
  }
  const tex = new THREE.DataTexture(data, w, h)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.flipY = true // match the CanvasTexture orientation this replaced
  // Clouds are always mid-size on screen; pinning mip level 0 avoids the
  // trilinear shimmer Apple GPUs make of low-alpha 8-bit mip chains.
  tex.generateMipmaps = false
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}

/** Fixed grain of the cumulus atlas — its own literal, like every new texture (see ARTWORK_SEEDS). */
const CUMULUS_SEED = 0x3c0a11d5

/** Layout of the cumulus atlas: a 2×2 grid of cloud variants. The cloud shader picks one per instance. */
export const CUMULUS_ATLAS = Object.freeze({ width: 512, height: 256, cols: 2, rows: 2 })

/**
 * The volume clouds' atlas (WP-31): four cumulus variants, each a union of
 * spheres seen from the side — big bodies along a flat base, smaller
 * cauliflower heads riding their upper rims. It is a NORMAL map with an
 * alpha, not a picture: the cloud shader lights it with the real sun, so the
 * top facing the light is bright, the belly is in shade, and a cloud at dusk
 * is lit from the side the sun is actually on.
 *
 *   R, G  the surface normal's screen x / y (0.5 = 0), from the winning sphere
 *   B     the coverage blurred into a soft blob: low near the outline, where
 *         a sun behind the cloud shines through the thin edge, and the
 *         rounded silhouette a storm lid melts the cauliflower back to
 *   A     coverage, its rim eroded by fixed-seed value noise so the edge is
 *         wispy rather than a row of perfect circles
 *
 * Same size and format as the flat blob it sits beside (512×256 RGBA, no
 * mips — 0.5 MiB), so the sky costs no more memory than it did. Linear data
 * on purpose (NoColorSpace): an sRGB decode would bend the normals. Raw bytes
 * for the reason makeCloudTexture gives: no canvas premultiplication.
 */
export function makeCumulusAtlas(): THREE.DataTexture {
  const { width: W, height: H, cols, rows } = CUMULUS_ATLAS
  const tw = W / cols
  const th = H / rows
  const rnd = mulberry32(CUMULUS_SEED)
  const data = new Uint8Array(W * H * 4)
  // Value noise on a coarse wrapping lattice, for the eroded rim. One
  // lattice for the whole atlas: neighbouring tiles never touch (their
  // margins are empty). `u`, `v` may run past 1 — the lattice wraps.
  const NG = 24
  const lattice = new Float32Array(NG * NG)
  for (let i = 0; i < lattice.length; i++) lattice[i] = rnd()
  const at = (x: number, y: number) => lattice[(((y % NG) + NG) % NG) * NG + (((x % NG) + NG) % NG)]
  const noise = (u: number, v: number): number => {
    const x = u * NG
    const y = v * NG
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    const fx = x - x0
    const fy = y - y0
    const sx = fx * fx * (3 - 2 * fx)
    const sy = fy * fy * (3 - 2 * fy)
    const a = at(x0, y0)
    const b = at(x0 + 1, y0)
    const c = at(x0, y0 + 1)
    const d = at(x0 + 1, y0 + 1)
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
  }
  const tileA = new Float32Array(tw * th)
  for (let v = 0; v < cols * rows; v++) {
    const ox = (v % cols) * tw
    const oy = Math.floor(v / cols) * th
    // Tile-local, y UP (the texture is uploaded without a flip, so row 0 is
    // the bottom of the tile). The flat base sits a fifth of the way up.
    const margin = 3
    const base = th * (0.2 + rnd() * 0.06)
    const puffs: [number, number, number][] = []
    // Bodies: a bell of sizes along the base, biggest near the middle — the
    // tower of a fair-weather cumulus. Variants differ in count and skew.
    const bodies = 4 + Math.floor(rnd() * 3)
    const skew = (rnd() - 0.5) * 0.25
    for (let i = 0; i < bodies; i++) {
      const f = (i + 0.5) / bodies
      const cx = tw * (0.16 + 0.68 * f + (rnd() - 0.5) * 0.06)
      const bell = Math.exp(-(((f - 0.5 - skew) / 0.3) ** 2))
      const r = th * (0.17 + 0.2 * bell + rnd() * 0.06)
      puffs.push([cx, base + r * (0.35 + rnd() * 0.25), r])
    }
    // Heads: smaller spheres on the upper rim of each body, then smaller
    // ones again on theirs — the heaped cauliflower of a growing cumulus.
    // Two generations are enough at the size a cloud is ever seen.
    let from = 0
    for (const [count, size] of [[3, 0.42], [2, 0.5]] as const) {
      const to = puffs.length
      for (let i = from; i < to; i++) {
        const [bx, by, br] = puffs[i]
        const heads = 1 + Math.floor(rnd() * count)
        for (let k = 0; k < heads; k++) {
          const ang = Math.PI * (0.12 + 0.76 * rnd())
          const rr = br * (size * 0.8 + rnd() * size * 0.5)
          const dist = br * (0.7 + rnd() * 0.18)
          puffs.push([bx + Math.cos(ang) * dist, by + Math.sin(ang) * dist, rr])
        }
      }
      from = to
    }
    // Every sphere is shrunk to stay inside its tile, so no texel of one
    // variant can bleed into a neighbour under linear filtering.
    // A head that had to shrink to almost nothing is dropped rather than
    // left as a lone speck above the cloud.
    for (const p of puffs) {
      const fit = Math.min(p[2], p[0] - margin, tw - margin - p[0], th - margin - p[1])
      p[2] = fit >= Math.max(4, p[2] * 0.5) ? fit : 0
    }
    for (let y = 0; y < th; y++) {
      for (let x = 0; x < tw; x++) {
        // A SOFT union of the spheres: each one's normal weighs in by how far
        // in front it stands, so the creases where two puffs meet are folds,
        // not the hard seams a plain "front-most wins" draws. `inside` is the
        // linear distance in from the nearest sphere's rim (0..1), for the edge.
        let wSum = 0
        let nx = 0
        let ny = 0
        let inside = 0
        let best = -Infinity
        for (let p = 0; p < puffs.length; p++) {
          const [cx, cy, r] = puffs[p]
          const dx = x + 0.5 - cx
          const dy = y + 0.5 - cy
          const q = r * r - dx * dx - dy * dy
          if (q <= 0) continue // also every dropped head (r = 0)
          const h = Math.sqrt(q)
          // Bodies sit deeper than heads: compare heights in a common frame
          // with the bigger sphere's centre a little further back.
          const front = h + r * 0.15
          if (front > best) best = front
          const k = Math.exp(front / 5)
          wSum += k
          nx += (k * dx) / r
          ny += (k * dy) / r
          inside = Math.max(inside, 1 - Math.sqrt(dx * dx + dy * dy) / r)
        }
        let alpha = 0
        if (wSum > 0) {
          nx /= wSum
          ny /= wSum
          const u = (ox + x) / W
          const w = (oy + y) / H
          // A flat base: below it the cloud thins out fast, and the normal
          // there turns to face down — the shaded belly.
          const underBase = Math.min(1, Math.max(0, (base - y) / (th * 0.08)))
          ny = ny * (1 - underBase) - underBase
          const n = noise(u * 2, w * 2) * 0.6 + noise(u * 6, w * 6) * 0.4
          const edge = inside - (n - 0.45) * 0.35
          alpha = Math.min(1, Math.max(0, edge / 0.22))
          alpha = alpha * alpha * (3 - 2 * alpha) * (1 - underBase * underBase)
        }
        const len = Math.hypot(nx, ny)
        if (len > 1) {
          nx /= len
          ny /= len
        }
        const i = ((oy + y) * W + ox + x) * 4
        data[i] = Math.round((nx * 0.5 + 0.5) * 255)
        data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255)
        data[i + 3] = Math.round(alpha * 255)
        tileA[y * tw + x] = alpha
      }
    }
    // B: the coverage blurred to a soft blob (three box passes ≈ a gaussian),
    // faded to nothing at the tile's own border so a blob can never be cut
    // by the quad's edge.
    blurTile(tileA, tw, th, 9)
    for (let y = 0; y < th; y++) {
      for (let x = 0; x < tw; x++) {
        const border = Math.min(x, tw - 1 - x, y, th - 1 - y)
        const win = Math.min(1, Math.max(0, (border - 2) / 12))
        data[((oy + y) * W + ox + x) * 4 + 2] = Math.round(Math.min(1, tileA[y * tw + x] * win) * 255)
      }
    }
  }
  const tex = new THREE.DataTexture(data, W, H)
  tex.colorSpace = THREE.NoColorSpace
  tex.flipY = false
  // No mips, as for the flat blobs: the clouds are always mid-size on screen.
  tex.generateMipmaps = false
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}

/** In-place separable box blur of a w×h scalar field, three passes (≈ gaussian), clamped at the edges. */
function blurTile(f: Float32Array, w: number, h: number, radius: number) {
  const tmp = new Float32Array(Math.max(w, h))
  const pass = (n: number, stride: number, lines: number, lineStride: number) => {
    for (let l = 0; l < lines; l++) {
      const o = l * lineStride
      let sum = 0
      for (let k = -radius; k <= radius; k++) sum += f[o + Math.min(n - 1, Math.max(0, k)) * stride]
      for (let i = 0; i < n; i++) {
        tmp[i] = sum / (2 * radius + 1)
        sum += f[o + Math.min(n - 1, i + radius + 1) * stride] - f[o + Math.max(0, i - radius) * stride]
      }
      for (let i = 0; i < n; i++) f[o + i * stride] = tmp[i]
    }
  }
  for (let p = 0; p < 3; p++) {
    pass(w, 1, h, w)
    pass(h, w, w, 1)
  }
}

/** One vertical neon sign: colored panel, vertical kanji column, thin border — Tokyo backstreet style. */
export function makeNeonSignTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
  const W = 96
  const H = 512
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  canvas.lang = 'ja'
  const ctx = canvas.getContext('2d')!
  if ('lang' in ctx) (ctx as { lang: string }).lang = 'ja'
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  ctx.strokeStyle = fg
  ctx.lineWidth = 5
  ctx.strokeRect(6, 6, W - 12, H - 12)
  ctx.fillStyle = fg
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const chars = [...text]
  const fontPx = Math.min(64, Math.floor((H - 60) / chars.length) - 8)
  // The station boards' own stack and shaping language (fifth meeting, Haruto): the old short list had no
  // Noto Sans CJK JP and no `lang`, so an Android without a Japanese interface could draw these kanji with
  // the Chinese face.
  ctx.font = `700 ${fontPx}px ${JA_FONT_STACK}`
  const totalH = chars.length * (fontPx + 8)
  let y = H / 2 - totalH / 2 + (fontPx + 8) / 2
  for (const ch of chars) {
    if (ch === 'ー') {
      // In vertical writing (tategaki) the long-vowel mark rotates 90° —
      // stacked unrotated it reads as the kanji 一.
      ctx.save()
      ctx.translate(W / 2, y)
      ctx.rotate(Math.PI / 2)
      ctx.fillText(ch, 0, 0)
      ctx.restore()
    } else {
      ctx.fillText(ch, W / 2, y)
    }
    y += fontPx + 8
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * RETIRED from the game in 0.2.4: the ground and the embankment are drawn by
 * the shared terrain shader (terrainMaterial.ts), whose albedo lives in the
 * vertex colours and whose detail is a neutral 256² noise. Two 1024² canvases
 * (~10.7 MiB with mips) no longer go up. Kept, unchanged, as the 0.2.3
 * reference its artwork digest test still pins — and its two seeds stay
 * reserved in ARTWORK_SEEDS: never hand them to a new texture.
 *
 * Soft, irregular urban mottling for the ground plane — overlapping tonal
 * blotches with no hard edges or straight lines, so no tiling grid ever
 * reads from the cab. (An earlier version drew a street grid; from eye
 * height it looked like graph paper, not a city.)
 *
 * Painted twice, and the two must NOT match: the ground plane and the
 * embankment ribbon lie side by side, and their own grain is what keeps the
 * seam from reading as one repeated stamp. Nothing in the arguments used to
 * tell the two calls apart — only which came first — so the caller now says
 * which one it wants.
 */
export function makeGroundTexture(variant: 'plane' | 'embankment' = 'plane'): THREE.CanvasTexture {
  const rnd = mulberry32(variant === 'embankment' ? ARTWORK_SEEDS.groundEmbankment : ARTWORK_SEEDS.groundPlane)
  const size = 1024
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  // ~0.42 luma base (was ~0.18): the old near-black felt meant every season
  // had to overdrive its vertex colors ×1.8–2.7 to read at all, crushing the
  // texture's own detail. A lighter base carries the detail through and the
  // seasonal gains come down to civilized values (see Seasons.ts 'terrain').
  ctx.fillStyle = '#6d7361'
  ctx.fillRect(0, 0, size, size)

  // Large soft blotches in near-identical tones — reads as patchy earth,
  // asphalt and scrub from a distance without any recognizable pattern.
  const tones = ['#71776a', '#666c5e', '#747a6c', '#6b7168', '#787e69', '#687062']
  for (let i = 0; i < 260; i++) {
    const x = rnd() * size
    const y = rnd() * size
    const r = 30 + rnd() * 110
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    const tone = tones[Math.floor(rnd() * tones.length)]
    g.addColorStop(0, tone + 'cc')
    g.addColorStop(1, tone + '00')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  // Fine speckle for a little texture up close.
  for (let i = 0; i < 1600; i++) {
    const shade = rnd() < 0.5 ? 0 : 255
    ctx.fillStyle = `rgba(${shade},${shade},${shade},${(0.02 + rnd() * 0.04).toFixed(3)})`
    ctx.fillRect(rnd() * size, rnd() * size, 2 + rnd() * 3, 2 + rnd() * 3)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

// ── Cab instruments ─────────────────────────────────────────────────────────
// Everything below draws a gauge face, and none of it draws a random number.
// That began as a defence — these run while the cab is built, and one extra
// draw from the sequence the module used to share would have re-grained every
// texture made after them. With a seed per texture it is no longer a hazard,
// only a choice: instruments are precise objects, and their wear comes from
// the scuffed panel they are mounted on, not from speckle of their own.

export interface GaugeFaceOptions {
  /** Top of the scale in the gauge's own units. */
  max: number
  /** Numerals are drawn every this many units; ticks at half of it. */
  majorEvery: number
  /** Small caption under the hub, e.g. "km/h" or "kPa". */
  unit: string
  /** Optional red band from this value to `max` — the limit you must not pass. */
  redFrom?: number
  /** Second scale drawn inside the first, for the twin-needle pressure gauge. */
  inner?: { max: number; majorEvery: number; color: string }
  face?: string
  ink?: string
}

/** Sweep of every dial in this cab: 7 o'clock round to 5 o'clock, the usual 270°. */
const GAUGE_START = Math.PI * 0.75
const GAUGE_SWEEP = Math.PI * 1.5

/** Fraction along the scale (0..1) to the angle its needle points at. */
export function gaugeAngle(fraction: number): number {
  return GAUGE_START + THREE.MathUtils.clamp(fraction, 0, 1) * GAUGE_SWEEP
}

/**
 * A round instrument face on a transparent background, drawn once at build
 * time. The needle is NOT part of this texture — it is a separate mesh that
 * rotates, because redrawing a canvas every frame is exactly the kind of cost
 * this project measures and refuses.
 */
export function makeGaugeFaceTexture(opts: GaugeFaceOptions, finished = false, crafted = true): THREE.CanvasTexture {
  // 256, not 512. The speedometer is 0.39 m across at 2.13 m from the eye:
  // about 12% of screen height, ~105 real pixels on the phone once pixelRatio
  // is capped. 512 was oversampled five times over, for 2.1 MB of VRAM.
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const c = size / 2
  const recessed = finished && crafted
  const speed = recessed && opts.unit === 'km/h'
  const face = opts.face ?? (speed ? '#050c10' : finished ? '#0a151a' : '#0d1016')
  const ink = opts.ink ?? (speed ? '#fffbe9' : finished ? '#fff6db' : '#e8ecf2')

  // Dial well, with a soft vignette so the face reads as recessed metal.
  // The upper lip shades the scale. Light returned by the desk reaches
  // the lower half of the enamel, not the top of the recess.
  const well = recessed
    ? ctx.createRadialGradient(c - 4, c + 34, 20, c + 1, c + 10, c - 6)
    : ctx.createRadialGradient(c, c * 0.82, size * 0.05, c, c, c)
  well.addColorStop(0, recessed ? '#243132' : finished ? '#34484b' : '#1b202a')
  well.addColorStop(0.72, face)
  well.addColorStop(1, recessed ? '#020608' : '#05070b')
  ctx.fillStyle = well
  ctx.beginPath()
  ctx.arc(c, c, c - 3, 0, Math.PI * 2)
  ctx.fill()

  const ring = (radius: number, width: number, style: string | CanvasGradient) => {
    ctx.strokeStyle = style
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.arc(c, c, radius, 0, Math.PI * 2)
    ctx.stroke()
  }
  if (recessed) {
    // Rolled metal catches the windscreen above and reflects the dark
    // binnacle across its middle. The INNER bevel catches light below.
    const rim = ctx.createLinearGradient(94, 1, 162, size)
    rim.addColorStop(0, '#d6d3bc')
    rim.addColorStop(0.27, '#879597')
    rim.addColorStop(0.46, '#414d50')
    rim.addColorStop(0.52, '#232a2c')
    rim.addColorStop(0.88, '#707875')
    rim.addColorStop(1, '#b8af98')
    const bevel = ctx.createLinearGradient(0, 0, 0, size)
    bevel.addColorStop(0, '#080d10')
    bevel.addColorStop(0.55, '#161e1e')
    bevel.addColorStop(1, '#71796e')
    ring(124, 8, '#090d0d')
    ring(120, 7, rim)
    ring(115, 4, bevel)
    // Recesses for two slotted screws. Keep them clear of the inner BC
    // graduation and outside the sweep of the long end of the pointers.
    for (const x of [c - 43, c + 43]) {
      ctx.save()
      ctx.translate(x, c + 85)
      ctx.rotate(x < c ? -0.5 : 0.28)
      ctx.fillStyle = '#070a0c'
      ctx.beginPath()
      ctx.arc(0, 0, 6, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#737975'
      ctx.beginPath()
      ctx.arc(0, -0.5, 4.3, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#1b2526'
      ctx.fillRect(-3.5, -1.5, 7, 2)
      ctx.restore()
    }
    // The real hub covers 14 texels of the speed dial, 19 on pressure.
    const hub = opts.inner ? 21 : 16
    ring(hub + 2, 5, '#060a0c')
    ring(hub, 3, '#bda367')
  } else if (finished) {
    // A lip inside the bezel, and one quiet reflection of the high window.
    // These are pixels of the dial, never a translucent plane over the needle.
    const reflection = ctx.createLinearGradient(0, 0, 24, size)
    reflection.addColorStop(0, 'rgba(190,227,242,0.22)')
    reflection.addColorStop(0.39, 'rgba(190,227,242,0.06)')
    reflection.addColorStop(0.40, 'rgba(190,227,242,0)')
    ctx.fillStyle = reflection
    ctx.beginPath()
    ctx.arc(c, c, c - 6, 0, Math.PI * 2)
    ctx.fill()
    ring(c - 10, 4, '#a3b6b0')
    ring(c - 15, 3, '#11191b')
    // A brass centre bush and screw slots recessed in the enamel.
    ring(15, 4, '#a89c70')
    ring(19, 3, '#071012')
    for (const x of [c - 40, c + 40]) {
      ctx.beginPath()
      ctx.arc(x, c + 34, 5, 0, Math.PI * 2)
      ctx.fillStyle = '#758482'
      ctx.fill()
      ctx.fillStyle = '#141d21'
      ctx.fillRect(x - 4, c + 33, 8, 2)
    }
  }
  if (!recessed) {
    ring(c - 4, 4.5, '#2f3540')
    ring(c - 7.5, 1, '#565e6b')
  }

  const polar = (angle: number, radius: number): [number, number] => [c + Math.cos(angle) * radius, c + Math.sin(angle) * radius]

  // The red band goes UNDER the ticks so the marks stay readable on top of it.
  if (opts.redFrom !== undefined) {
    ctx.strokeStyle = 'rgba(214,58,58,0.85)'
    ctx.lineWidth = speed ? 11 : finished ? 13 : 7.5
    ctx.beginPath()
    ctx.arc(c, c, speed ? 54 : c - (finished ? 21 : 15), gaugeAngle(opts.redFrom / opts.max), gaugeAngle(1))
    ctx.stroke()
  }

  const drawScale = (max: number, majorEvery: number, radius: number, color: string, numerals: boolean) => {
    const steps = Math.round(max / majorEvery)
    if (finished && numerals) {
      // Subdivisions are on the outer scale only. Keep the two pressure
      // ranges distinct where a phone resolves just a few pixels per mark.
      ctx.strokeStyle = '#cedbd8'
      ctx.lineWidth = speed ? 3.2 : recessed ? 2.65 : 2.2
      for (let i = 1; i < steps * 4; i += 2) {
        const a = gaugeAngle(i / (steps * 4))
        ctx.beginPath()
        ctx.moveTo(...polar(a, radius))
        ctx.lineTo(...polar(a, radius - (speed ? 6 : recessed ? 7 : 5)))
        ctx.stroke()
      }
    }
    for (let i = 0; i <= steps * 2; i++) {
      const value = (i * majorEvery) / 2
      if (value > max) break
      const major = i % 2 === 0
      // Both pressure pointers use the same calibration. The shorter
      // range ends at 400 kPa on the 1,000 kPa dial, not a second full turn.
      const a = gaugeAngle(value / (recessed ? opts.max : max))
      const outer = radius
      const inner = radius - (finished && numerals ? (major ? 16 : 9) : (major ? 13 : 6.5))
      const [x1, y1] = polar(a, outer)
      const [x2, y2] = polar(a, inner)
      ctx.strokeStyle = color
      ctx.lineWidth = speed ? (major ? 6 : 4) : finished ? (major ? 5.2 : 3.2) : (major ? 3 : 1.5)
      ctx.lineCap = recessed ? 'butt' : 'round'
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.lineTo(x2, y2)
      ctx.stroke()
      if (major && numerals) {
        ctx.fillStyle = color
        const label = String(Math.round(value))
        if (speed) ctx.font = label.length === 3 ? '700 36px Arial, sans-serif' : '700 39px Arial, sans-serif'
        else if (recessed) ctx.font = `700 ${opts.inner ? 28 : 34}px "Arial Narrow", Arial, sans-serif`
        else ctx.font = finished && !opts.inner ? '700 27px Arial, sans-serif' : '700 21px Arial, sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        if (speed) {
          // Upright figures outside the sweep. Condense the last two
          // groups to preserve a dark gap before the stainless rim.
          const [tx, ty] = polar(a, 86)
          ctx.fillText(label, tx, ty, label.length === 3 ? 42 : label.length * 18)
        } else if (recessed) {
          // Project the upright number's box onto its tick. Leave four
          // texels of dark enamel even at 100, 120 and 1000, without
          // squeezing the digits together on a small screen.
          const width = label.length * (opts.inner ? 13 : 15)
          const halfHeight = opts.inner ? 11 : 13
          const reach = Math.abs(Math.cos(a)) * width / 2 + Math.abs(Math.sin(a)) * halfHeight
          const [tx, ty] = polar(a, Math.min(70, inner - reach - 4))
          // Keep the zero beside the resting pointer.
          const inset = value === 0 ? 14 : 0
          ctx.fillText(label, tx + inset, ty + inset, width)
        } else {
          const [tx, ty] = polar(a, radius - (finished ? 32 : 27))
          if (finished && opts.inner) ctx.fillText(label, tx, ty, 45)
          else ctx.fillText(label, tx, ty)
        }
      }
    }
  }

  drawScale(opts.max, opts.majorEvery, speed ? 58 : c - (finished ? 17 : 11), ink, true)
  // The red scale sits just inside the 200 and 400 labels.
  if (opts.inner) drawScale(opts.inner.max, opts.inner.majorEvery, c - (recessed ? 82 : finished ? 80 : 59), opts.inner.color, false)

  ctx.fillStyle = recessed ? '#e7e2c9' : finished ? '#c4dfdb' : 'rgba(232,236,242,0.72)'
  ctx.font = recessed ? '700 24px Arial, sans-serif' : finished ? '700 22px Arial, sans-serif' : '600 17px Arial, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(opts.unit, c, c + (recessed ? 86 : finished ? 63 : 46))

  if (recessed) {
    // One subdued, curved reflection of the high window in the glass.
    // No extra transparent draw above the moving hands.
    const glass = ctx.createLinearGradient(88, 12, 118, 122)
    glass.addColorStop(0, 'rgba(189,220,224,0.23)')
    glass.addColorStop(0.63, 'rgba(188,220,228,0.10)')
    glass.addColorStop(1, 'rgba(180,206,214,0.02)')
    ctx.fillStyle = glass
    ctx.beginPath()
    const start = Math.PI * 1.08
    ctx.arc(c, c, 113, start, Math.PI * 1.81)
    ctx.quadraticCurveTo(c - 16, c + 8, ...polar(start, 113))
    ctx.fill()
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/** A removable mint index on the speedometer's own enamel. Keep the
 * pristine face for solo driving. Only a new target repaints the small
 * working canvas, reusing the GPU texture, material and draw. */
export function makeSpeedIndex(texture: THREE.CanvasTexture, innerScale: boolean) {
  const clean = texture.image as HTMLCanvasElement
  let marked: HTMLCanvasElement | undefined
  let current: number | null = null
  return (kmh: number | null) => {
    if (kmh === current) return
    current = kmh
    if (kmh === null) {
      texture.image = clean
    } else {
      if (!marked) {
        marked = document.createElement('canvas')
        marked.width = clean.width
        marked.height = clean.height
      }
      const ctx = marked.getContext('2d')!
      ctx.clearRect(0, 0, clean.width, clean.height)
      ctx.drawImage(clean, 0, 0)
      ctx.save()
      ctx.translate(clean.width / 2, clean.height / 2)
      ctx.rotate(gaugeAngle(kmh / 120))
      // The JL301 numerals occupy radii 61–112. Put the point on
      // the graduation and a matching enamel tab on the rolled rim.
      // Even when the amber needle meets the point, the tab stays in view.
      ctx.fillStyle = '#68f5b5'
      ctx.strokeStyle = '#082a24'
      ctx.lineWidth = 2
      ctx.lineJoin = 'round'
      const base = innerScale ? 56 : 119
      ctx.beginPath()
      ctx.moveTo(base, -16)
      ctx.lineTo(base, 16)
      ctx.lineTo(base - 18, 0)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      if (innerScale) {
        ctx.fillRect(114, -15, 10, 30)
        ctx.strokeRect(114, -15, 10, 30)
      }
      ctx.restore()
      texture.image = marked
    }
    texture.needsUpdate = true
  }
}

/**
 * The row of annunciators over the desk: doors, ATS, and the emergency lamp.
 * Drawn as one strip so the whole row is a single quad — the lit state is a
 * separate emissive plane per lamp, which is what actually changes.
 */
export function makeCabAnnunciatorTexture(labels: string[], finished = false, crafted = true): THREE.CanvasTexture {
  const w = 128 * labels.length
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#14171d'
  ctx.fillRect(0, 0, w, 128)
  // The additive panes project to 103 × 82 px in each 128² cell. Build
  // the trim OUTSIDE that footprint so it stays dark when the lamp lights.
  const recessed = finished && crafted
  const trim = recessed ? ctx.createLinearGradient(0, 10, 0, 118) : null
  trim?.addColorStop(0, '#808985')
  trim?.addColorStop(0.12, '#354143')
  trim?.addColorStop(0.85, '#11191a')
  trim?.addColorStop(1, '#69706a')
  labels.forEach((label, i) => {
    const x = i * 128
    if (trim) {
      ctx.fillStyle = trim
      ctx.fillRect(x + 4, 11, 120, 106)
      ctx.fillStyle = '#080b0c'
      ctx.fillRect(x + 9, 17, 110, 93)
      const lens = ctx.createRadialGradient(x + 64, 72, 10, x + 64, 61, 58)
      lens.addColorStop(0, '#343738')
      lens.addColorStop(0.7, '#1a2122')
      lens.addColorStop(1, '#0b1112')
      ctx.fillStyle = lens
      ctx.fillRect(x + 12, 23, 104, 82)
      ctx.fillStyle = 'rgba(199,226,228,0.16)'
      ctx.fillRect(x + 15, 25, 98, 11)
      ctx.fillStyle = '#616664'
      ctx.fillRect(x + 15, 104, 98, 2)
    } else {
      ctx.fillStyle = '#0a0c11'
      ctx.fillRect(x + 8, 18, 112, 92)
      ctx.strokeStyle = '#3b424f'
      ctx.lineWidth = 3
      ctx.strokeRect(x + 8, 18, 112, 92)
    }
    if (finished && !recessed) {
      // Recessed smoked lenses. The separate additive panes still own ALL
      // state changes, including closing the doors and releasing EB.
      const lens = ctx.createLinearGradient(0, 18, 0, 110)
      lens.addColorStop(0, '#43515a')
      lens.addColorStop(0.48, '#192329')
      lens.addColorStop(0.5, '#10171b')
      lens.addColorStop(1, '#1d262b')
      ctx.fillStyle = lens
      ctx.fillRect(x + 10, 20, 108, 88)
      ctx.fillStyle = '#b2bdbe'
      ctx.fillRect(x + 12, 109, 104, 3)
    }
    ctx.fillStyle = recessed ? '#fff6db' : finished ? '#f3f6eb' : '#9aa3b2'
    ctx.font = `700 ${recessed ? 47 : 44}px "Hiragino Sans", "Yu Gothic", Arial, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    if (recessed) ctx.fillText(label, x + 64, 66, 94)
    else ctx.fillText(label, x + 64, 66)
  })
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * The clipped paper timetable on the driver's desk.
 *
 * It is intentionally a single small texture instead of geometry per row:
 * the card needs to read as real operating paperwork, but no phone will ever
 * resolve raised letters at this size. The times are part of the cab artwork,
 * not the simulation clock.
 */
export function makeCabTimetableTexture(finished = false, crafted = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 384
  canvas.height = 512
  const ctx = canvas.getContext('2d')!

  if (finished && crafted) {
    ctx.save()
    ctx.scale(FORM_WIDTH / canvas.width, 1)
  }
  ctx.fillStyle = '#ddd8c7'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.strokeStyle = '#34352f'
  ctx.lineWidth = 7
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20)

  ctx.fillStyle = '#252720'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '700 28px "Hiragino Sans", "Yu Gothic", sans-serif'
  ctx.fillText('運転時刻表（下り）', canvas.width / 2, 43)

  const rows = [
    ['08:11', '08:11'],
    ['08:18', '08:19'],
    ['08:25', '08:26'],
    ['08:32', '08:33'],
    ['08:39', '08:40'],
    ['08:47', '08:48'],
    ['08:55', '08:56'],
    ['09:03', '09:04'],
  ] as const
  const x = [20, 176, 274, 364]
  const top = 68
  const rowH = finished ? 47 : 51
  if (finished) {
    ctx.fillStyle = '#243e41'
    ctx.fillRect(x[0], top, x[3] - x[0], rowH)
    ctx.fillStyle = '#f4f1de'
    for (let i = 0; i < rows.length; i += 2) ctx.fillRect(x[0], top + (i + 1) * rowH, x[3] - x[0], rowH)
    // The top clip bites only into the margin.
    const clip = ctx.createLinearGradient(0, 0, 0, 24)
    clip.addColorStop(0, '#283334')
    clip.addColorStop(0.5, '#a5b0aa')
    clip.addColorStop(1, '#243034')
    ctx.fillStyle = clip
    ctx.fillRect(130, 0, 124, 22)
    ctx.fillStyle = '#edf2da'
  }

  ctx.strokeStyle = '#55574e'
  ctx.lineWidth = 2
  for (const xx of x) {
    ctx.beginPath()
    ctx.moveTo(xx, top)
    ctx.lineTo(xx, top + rowH * (rows.length + 1))
    ctx.stroke()
  }
  for (let r = 0; r <= rows.length + 1; r++) {
    const yy = top + r * rowH
    ctx.beginPath()
    ctx.moveTo(x[0], yy)
    ctx.lineTo(x[x.length - 1], yy)
    ctx.stroke()
  }

  ctx.font = '700 20px "Hiragino Sans", "Yu Gothic", sans-serif'
  ctx.fillText('駅名', (x[0] + x[1]) / 2, top + rowH / 2)
  ctx.fillText('着', (x[1] + x[2]) / 2, top + rowH / 2)
  ctx.fillText('発', (x[2] + x[3]) / 2, top + rowH / 2)

  if (finished) ctx.fillStyle = '#14252a'
  ctx.font = '600 19px "Hiragino Sans", "Yu Gothic", sans-serif'
  rows.forEach((row, i) => {
    const cy = top + rowH * (i + 1.5)
    ctx.fillText(STATIONS[i].nameJa, (x[0] + x[1]) / 2, cy)
    ctx.fillText(row[0], (x[1] + x[2]) / 2, cy)
    ctx.fillText(row[1], (x[2] + x[3]) / 2, cy)
  })

  if (finished && crafted) {
    finishPaper(ctx)
    ctx.restore()
    paintPencilRack(ctx)
    paintCharm(ctx)
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/** Five labelled desk switches, baked into one face under five physical toggles. */
export function makeCabSwitchBankTexture(finished = false, crafted = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 192
  const ctx = canvas.getContext('2d')!

  ctx.fillStyle = finished ? '#273638' : '#343a35'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.strokeStyle = '#171a18'
  ctx.lineWidth = 8
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16)

  const labels = ['前照灯', '室内灯', '電笛', 'パンタ', '制御電源']
  const cell = canvas.width / labels.length
  labels.forEach((label, i) => {
    const cx = cell * (i + 0.5)
    if (finished) {
      ctx.fillStyle = '#0c181d'
      ctx.fillRect(cx - 60, 16, 120, 45)
      ctx.fillStyle = '#697976'
      ctx.fillRect(cx - 60, 59, 120, 3)
    }
    if (finished && crafted) paintSwitchPlate(ctx, cx)
    ctx.fillStyle = finished ? crafted ? '#17272b' : '#f3edda' : '#d7d0b8'
    ctx.font = '700 27px "Hiragino Sans", "Yu Gothic", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, cx, 40)
    if (!finished || !crafted) {
      ctx.fillStyle = '#151816'
      ctx.fillRect(cx - 27, 68, 54, 68)
      ctx.strokeStyle = '#73796f'
      ctx.lineWidth = 4
      ctx.strokeRect(cx - 27, 68, 54, 68)
    }
    ctx.fillStyle = '#aaa994'
    ctx.font = '600 19px "Hiragino Sans", "Yu Gothic", sans-serif'
    ctx.fillText(i < 3 ? '切　入' : '下　上', cx, 165)
  })

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/**
 * One service plate for the cab side wall: line-voltage dial, speaker grille
 * and safety labels. These fittings are read at a grazing angle, so one
 * authored plane communicates more than a handful of tiny 3D boxes would.
 */
export function makeCabEquipmentTexture(crafted = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 512
  const ctx = canvas.getContext('2d')!

  if (crafted) {
    paintServicePanel(ctx)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
  } else {
    ctx.fillStyle = '#323832'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.strokeStyle = '#111411'
    ctx.lineWidth = 8
    ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16)

    ctx.fillStyle = '#d8cfb1'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '700 24px "Hiragino Sans", "Yu Gothic", sans-serif'
    ctx.fillText('架線電圧', canvas.width / 2, 34)

    ctx.fillStyle = '#171a18'
    ctx.beginPath()
    ctx.arc(canvas.width / 2, 116, 70, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#8e9488'
    ctx.lineWidth = 6
    ctx.stroke()
    ctx.fillStyle = '#dcd8ca'
    ctx.font = '700 22px Arial, sans-serif'
    ctx.fillText('1.5', canvas.width / 2, 111)
    ctx.font = '600 15px Arial, sans-serif'
    ctx.fillText('kV', canvas.width / 2, 139)
    ctx.strokeStyle = '#f0ba54'
    ctx.lineWidth = 5
    ctx.beginPath()
    ctx.moveTo(canvas.width / 2, 116)
    ctx.lineTo(92, 151)
    ctx.stroke()

    ctx.fillStyle = '#181b19'
    ctx.fillRect(35, 206, 186, 112)
    ctx.fillStyle = '#6f756c'
    for (let y = 224; y < 306; y += 16) {
      for (let x = 55; x < 210; x += 18) {
        ctx.beginPath()
        ctx.arc(x, y, 4.2, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }

  const plates = [
    ['信号炎管', '#d6cbb0', '#292b26'],
    ['非常通報', '#b4483c', '#fff0db'],
  ] as const
  plates.forEach(([label, bg, fg], i) => {
    const y = 348 + i * 67
    if (crafted) {
      ctx.fillStyle = '#0c1411'
      ctx.fillRect(28, y - 2, 200, 55)
      ctx.fillStyle = '#909882'
      ctx.fillRect(30, y - 3, 196, 3)
    }
    ctx.fillStyle = bg
    ctx.fillRect(31, y, 194, 48)
    ctx.fillStyle = fg
    ctx.font = '700 24px "Hiragino Sans", "Yu Gothic", sans-serif'
    ctx.fillText(label, canvas.width / 2, y + 25)
  })

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}
