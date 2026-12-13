// ————————————————————————————————————————————————————————————————
// Colour arithmetic for the D5-4 accessibility tests (test/glowCards*.test.ts,
// test/neonAtlasSode.test.ts): CIEDE2000 and the Machado CVD matrices, the
// same formulas test/facadeKanban.test.ts and test/nearRow.test.ts hold the
// signs and the strip to. Copied rather than imported: those are test files,
// and a test that imports another runs its cases twice.
// ————————————————————————————————————————————————————————————————

/** sRGB hex → CIELAB (D65). */
function lab(hex: number): [number, number, number] {
  const lin = (c: number) => {
    const v = c / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  const r = lin((hex >> 16) & 255)
  const g = lin((hex >> 8) & 255)
  const b = lin(hex & 255)
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116)
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))]
}

/** CIEDE2000 (Sharma, Wu & Dalal 2005). */
export function deltaE2000(h1: number, h2: number): number {
  const [L1, a1, b1] = lab(h1)
  const [L2, a2, b2] = lab(h2)
  const rad = Math.PI / 180
  const C1 = Math.hypot(a1, b1)
  const C2 = Math.hypot(a2, b2)
  const Cm = (C1 + C2) / 2
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)))
  const a1p = (1 + G) * a1
  const a2p = (1 + G) * a2
  const C1p = Math.hypot(a1p, b1)
  const C2p = Math.hypot(a2p, b2)
  const hp = (a: number, b: number) => (a === 0 && b === 0 ? 0 : (Math.atan2(b, a) / rad + 360) % 360)
  const h1p = hp(a1p, b1)
  const h2p = hp(a2p, b2)
  const dLp = L2 - L1
  const dCp = C2p - C1p
  let dhp = 0
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p
    if (dhp > 180) dhp -= 360
    else if (dhp < -180) dhp += 360
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * rad)
  const Lm = (L1 + L2) / 2
  const Cmp = (C1p + C2p) / 2
  let hm = h1p + h2p
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) > 180) hm = h1p + h2p < 360 ? (h1p + h2p + 360) / 2 : (h1p + h2p - 360) / 2
    else hm = (h1p + h2p) / 2
  }
  const T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad)
  const dTheta = 30 * Math.exp(-(((hm - 275) / 25) ** 2))
  const Rc = 2 * Math.sqrt(Cmp ** 7 / (Cmp ** 7 + 25 ** 7))
  const Sl = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2)
  const Sc = 1 + 0.045 * Cmp
  const Sh = 1 + 0.015 * Cmp * T
  const Rt = -Math.sin(2 * dTheta * rad) * Rc
  return Math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh))
}

const toLinear = (c: number) => {
  const v = c / 255
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}
const toSrgb8 = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)))
export const linOf = (hex: number) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map(toLinear)
export const hexOf = (l: number[]) => l.map(toSrgb8).reduce((a, c) => (a << 8) | c, 0)
/** A colour times `k` in linear light, clipped: what an emissive surface at intensity k shows. */
export const scaleLinear = (hex: number, k: number) => hexOf(linOf(hex).map((v) => v * k))

/** Machado, Oliveira & Fernandes 2009, severity 1, in linear RGB (plus the identity, for normal vision). */
export const VISION: Record<'normal' | 'protan' | 'deutan', number[][]> = {
  normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
}
export const simulate = (hex: number, m: number[][]) => {
  const l = linOf(hex)
  return hexOf(m.map((r) => Math.max(0, Math.min(1, r[0] * l[0] + r[1] * l[1] + r[2] * l[2]))))
}

/** The least ΔE2000 from `hex` to any of `signals`, over normal, protan and deutan vision, and which one it was. */
export function worstSignalDelta(hex: number, signals: readonly number[]): { de: number; vision: string; signal: number } {
  let worst = { de: Infinity, vision: '', signal: 0 }
  for (const [vision, m] of Object.entries(VISION)) {
    for (const s of signals) {
      const de = deltaE2000(simulate(hex, m), simulate(s, m))
      if (de < worst.de) worst = { de, vision, signal: s }
    }
  }
  return worst
}
