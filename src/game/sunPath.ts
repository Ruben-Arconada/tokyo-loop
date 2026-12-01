/**
 * Where the sun's LIGHT comes from, kept apart from the clock.
 *
 * Until 0.2.3 one formula did two jobs: `sin((t − 6)/12·π) × 90` was both
 * the clock's elevation (which drives `nightFactor`, and through it the
 * windows, the neon, the passengers, the cab lamps…) and the direction the
 * directional light shone from. As a light it was wrong in the way that
 * matters most: the sun climbed past 60° at 8:47, crossed the zenith at noon
 * and stayed above 60° until 15:13, while the azimuth crept from 112° to 136°
 * all day. Shadows fell straight under their casters for six hours and every
 * façade saw the same sky from 10:30 to 16:00 — the hour could not be read.
 *
 * So the two are split:
 *
 * · `clockElevationDeg` / `nightFactorAt` — the 0.2.3 formulas, verbatim.
 *   Ten modules key their dusk on `nightFactor`; it must not move by a hair
 *   (test/sunPath.test.ts pins it at all 24 hours).
 * · `lightElevationDeg` / `lightAzimuthDeg` — a sun path of a mid-latitude
 *   Japan (~35°N): it culminates at 55° at the equinoxes, 72° in summer and
 *   33° in winter, and it sweeps 15° of azimuth per hour, so shadows turn
 *   through the day and grow long in winter.
 *
 * The elevation curve is `maxEl · (1 − (1 − |s|)^(90/maxEl))` with the clock's
 * own `s = sin((t − 6)/12·π)`. Its slope at the horizon is exactly the clock's
 * (90° per unit of s, ≈23.6°/h), so sunrise, sunset and the whole twilight
 * band — the shadow fade, the flare window, the sprite fades — happen at the
 * same moments as before; only the middle of the day flattens out under the
 * season's culmination.
 *
 * Pure on purpose (no three, no DOM): the native test runner checks exactly
 * what DayNightCycle calls.
 */

export type SunSeason = 'spring' | 'summer' | 'autumn' | 'winter'

// ── Calibration ─────────────────────────────────────────────────────────────

/**
 * Highest elevation the light reaches at noon, per season (degrees). Taken
 * from the acta (Haruto: 35°N): 90 − 35 ± 23.4 gives 55 / 78.4 / 31.6. Spring,
 * autumn and winter are those, rounded; summer is 72 ON PURPOSE — a reading
 * decision, not a latitude: at 78° shadows collapse under their objects again,
 * which is the fault this path exists to fix. (The sunset azimuth is also the
 * same all year: a declared simplification.) Lower = longer shadows and warmer, more raking light on the
 * façades; the winter value is what makes a 7-unit pole throw ≥ 10 units.
 */
export const SUN_CULMINATION_DEG: Readonly<Record<SunSeason, number>> = Object.freeze({
  spring: 55,
  summer: 72,
  autumn: 55,
  winter: 33,
})

/**
 * Azimuth of the light at 18:00 (degrees, in DayNightCycle's convention:
 * x = cos, z = sin). 136 is where 0.2.3 already set the sun — next to Fuji,
 * which sits at 144.5 — so the famous sunset keeps its bearing.
 */
export const SUN_AZIMUTH_AT_SUNSET_DEG = 136
/** Degrees of azimuth per hour: one full turn a day, so the path is continuous through midnight. */
export const SUN_AZIMUTH_DEG_PER_HOUR = 15

// ── The clock (0.2.3, untouched) ────────────────────────────────────────────

/** The clock's sun elevation — the 0.2.3 formula. Drives nightFactor, the castShadow cut and the sprite fades. */
export function clockElevationDeg(hour: number): number {
  return Math.sin(((hour - 6) / 12) * Math.PI) * 90
}

/** 0 = broad daylight, 1 = full night — the 0.2.3 formula on the clock's elevation. */
export function nightFactorAt(hour: number): number {
  const elevation = clockElevationDeg(hour)
  return Math.min(1, Math.max(0, 1 - (elevation + 6) / 16))
}

/**
 * Hours the LAMPS run ahead of the clock in the evening. nightFactor is
 * symmetric around noon: lamps off at 6:25, on again at 17:35, so a 7:30
 * and a 17:30 frame were lit identically and the blind hour test read one
 * for the other. Real cities switch on before sunset and off soon after
 * sunrise, so the evening alone moves forward: at 17:30 the first windows
 * and lamps are on, at 7:30 every one is off.
 */
export const LAMP_EVENING_LEAD_H = 0.3

/**
 * 0 = every lamp, window and kit glow off, 1 = all on. nightFactor in the
 * morning; in the afternoon, nightFactor LAMP_EVENING_LEAD_H later. Both
 * halves are 0 at noon and 1 at midnight, so the curve has no step. Only the
 * lights read this — sky, stars, passengers and the cab keep nightFactor.
 */
export function lampFactorAt(hour: number): number {
  // Normalised only when out of range: the round trip costs an ulp, and in the
  // morning this must be nightFactorAt(hour) to the bit.
  const h = hour >= 0 && hour < 24 ? hour : ((hour % 24) + 24) % 24
  return h >= 12 ? nightFactorAt(h + LAMP_EVENING_LEAD_H) : nightFactorAt(h)
}

// ── The light ───────────────────────────────────────────────────────────────

/**
 * Elevation of the LIGHT (degrees) at `hour` under a culmination of `maxEl`.
 * Same sign as the clock's elevation at every hour, same zero crossings at
 * 6:00 and 18:00, same slope there; ±maxEl at noon and midnight.
 */
export function lightElevationDeg(hour: number, maxEl: number): number {
  const s = Math.sin(((hour - 6) / 12) * Math.PI)
  const m = Math.min(90, Math.max(1, maxEl))
  const k = 90 / m
  const mag = m * (1 - Math.pow(1 - Math.min(1, Math.abs(s)), k))
  return s < 0 ? -mag : mag
}

/** Azimuth of the light (degrees, 0..360) at `hour`. */
export function lightAzimuthDeg(hour: number): number {
  const a = SUN_AZIMUTH_AT_SUNSET_DEG + (hour - 18) * SUN_AZIMUTH_DEG_PER_HOUR
  return ((a % 360) + 360) % 360
}

export interface Vec3Out {
  x: number
  y: number
  z: number
}

/** Unit vector pointing TOWARD the sun, written into `out` (no allocation). */
export function lightDirection(hour: number, maxEl: number, out: Vec3Out): Vec3Out {
  const el = (lightElevationDeg(hour, maxEl) * Math.PI) / 180
  const az = (lightAzimuthDeg(hour) * Math.PI) / 180
  out.x = Math.cos(el) * Math.cos(az)
  out.y = Math.sin(el)
  out.z = Math.cos(el) * Math.sin(az)
  return out
}

/** The 0.2.3 light direction (clock elevation, azimuth 100 + 2t) — `?light=legacy`. */
export function legacyLightDirection(hour: number, out: Vec3Out): Vec3Out {
  const el = (clockElevationDeg(hour) * Math.PI) / 180
  const az = ((100 + hour * 2) * Math.PI) / 180
  out.x = Math.cos(el) * Math.cos(az)
  out.y = Math.sin(el)
  out.z = Math.cos(el) * Math.sin(az)
  return out
}

/** Length of the shadow a vertical pole of `height` throws on flat ground; Infinity with the light at or under the horizon. */
export function shadowLength(height: number, elevationDeg: number): number {
  if (elevationDeg <= 0) return Infinity
  return height / Math.tan((elevationDeg * Math.PI) / 180)
}

// ── The single directional: sun → moon relay ────────────────────────────────

/**
 * Light elevations (degrees) over which the sun hands the one directional
 * light over to the moon. The sun fades out between the upper pair as it
 * sinks; the moon fades in between the lower pair. Between −4° and −8° the
 * light is at intensity 0, which is where its direction flips — so the flip
 * can never be seen. Dawn runs the same band backwards.
 */
export const SUN_RELAY_DEG = { sunOff: -4, sunFull: 1, moonOff: -8, moonFull: -16 } as const

function smooth(x: number, lo: number, hi: number): number {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)))
  return t * t * (3 - 2 * t)
}

/** Weight of the SUN in the shared directional at this light elevation (0..1). */
export function sunWeight(lightElevationDegrees: number): number {
  return smooth(lightElevationDegrees, SUN_RELAY_DEG.sunOff, SUN_RELAY_DEG.sunFull)
}

/** Weight of the MOON in the shared directional at this light elevation (0..1). Never overlaps the sun's. */
export function moonWeight(lightElevationDegrees: number): number {
  // moonOff > moonFull (both negative): rising weight as the sun sinks.
  return 1 - smooth(lightElevationDegrees, SUN_RELAY_DEG.moonFull, SUN_RELAY_DEG.moonOff)
}
