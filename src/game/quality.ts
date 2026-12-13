/**
 * Render quality: two STATIC levels, chosen by hand.
 *
 * Why this is a module that is read once and never again: the things a quality
 * level decides are the things that can only be decided when the WebGL context
 * is created. MSAA is a property of the drawing buffer, the shadow pass changes
 * which shader variants exist, and a lite terrain or sky is a different program
 * — so the level is resolved here, at import time, BEFORE `Game` builds its
 * renderer, and a change of preference takes effect on the next load.
 *
 * What it deliberately is not:
 *
 * · Not automatic. There is no device sniffing and no benchmark: everybody
 *   starts in 'high', which is the only level that has been through the
 *   physical-device probes. 'low' is a hand brake for a phone nobody measured,
 *   and it is labelled as uncertified wherever it is offered.
 * · Not adaptive. The pixel ratio is a fixed cap for the whole session. A
 *   resolution that follows the frame time reallocates the MSAA buffer when it
 *   acts, can oscillate, and hides a real regression from the probes — the
 *   team vetoed it, and two PerfLog laps are only comparable at one ratio.
 * · Not a look. 'low' drops resolution, MSAA, the sun's shadow pass and takes
 *   the lite shader variants; it must never retune value or hue. If a low
 *   frame reads darker or warmer than a high one, that is a bug in the variant.
 *
 * The other graphics packages read `QUALITY` for their own switches
 * (`QUALITY.terrainLite`, `QUALITY.skyLite`, `QUALITY.shadows`) and OR it with
 * their URL flag, so `?terrain=lite` still isolates one variant for an A/B
 * while `?quality=low` takes all of them at once.
 */

export type QualityLevel = 'high' | 'low'

export interface QualityProfile {
  readonly level: QualityLevel
  /** Ceiling on the renderer's device pixel ratio. Fixed for the session. */
  readonly dprCap: number
  /** MSAA on the drawing buffer — only settable when the GL context is created. */
  readonly antialias: boolean
  /** Whether the sun's shadow pass exists at all (shadow map + the light's castShadow). */
  readonly shadows: boolean
  /** Terrain shader's lite variant — the same switch as `?terrain=lite`. */
  readonly terrainLite: boolean
  /** Flat clouds — the same switch as `?sky=lite`. */
  readonly skyLite: boolean
  /** Only a level that passed the physical-device probes may say so; the menu labels the rest. */
  readonly certified: boolean
}

/** Stored preference. Shared-origin storage, hence the project prefix. */
export const QUALITY_KEY = 'yamanote-quality'

// ── Calibration ─────────────────────────────────────────────────────────────
/**
 * 'high' is 0.2.3 exactly: 2 is the cap every certified lap was measured at.
 */
const HIGH_DPR_CAP = 2
/**
 * 'low' pixel-ratio cap. Pixels go with the square: on a 3× phone 2 → 1.5 is
 * 44 % fewer fragments, and with MSAA gone as well that is the bulk of what a
 * fill-bound GPU was paying. Not lower without looking: the small text in the
 * frame (the cab's 時刻表, the station boards) is the first thing a lower
 * ratio costs, and the point of 'low' is a playable train, not an unreadable
 * one. NOT MEASURED on any device — 'low' is uncertified, and this number is
 * the one to tune when somebody has the phone that needs it. Change it here
 * only: the renderer takes it through `renderPixelRatio()`, and nothing that
 * is sized ON SCREEN may follow it (see `onScreenPixelScale`).
 */
const LOW_DPR_CAP = 1.5

const PROFILES: Readonly<Record<QualityLevel, QualityProfile>> = Object.freeze({
  high: Object.freeze({
    level: 'high',
    dprCap: HIGH_DPR_CAP,
    antialias: true,
    shadows: true,
    terrainLite: false,
    skyLite: false,
    certified: true,
  }),
  low: Object.freeze({
    level: 'low',
    dprCap: LOW_DPR_CAP,
    antialias: false,
    shadows: false,
    terrainLite: true,
    skyLite: true,
    certified: false,
  }),
})

/** A level name from the outside world (URL, storage), or null if it is not one. */
export function parseQuality(value: string | null | undefined): QualityLevel | null {
  const v = value?.trim().toLowerCase()
  return v === 'high' || v === 'low' ? v : null
}

/**
 * Which level this load runs at. `?quality=` wins over the stored preference
 * and is NOT written back: a capture or a tester link must leave the browser's
 * own choice as it found it (the same rule `?canon` follows for the season).
 * Anything unrecognised falls through, so a typo cannot land a player in an
 * uncertified mode — or strand them outside the certified one.
 *
 * `?canon` ignores the stored preference, exactly as it ignores the stored
 * season and weather: it is the URL every capture, every cost table and the
 * world check are taken with, and a browser somebody once left in 'low' would
 * hand back frames with no shadow pass and a lower pixel ratio — numbers that
 * pass the cost gates for the wrong reason, with nothing on screen to say so.
 * A measurement of 'low' asks for it by name: `?canon&quality=low`.
 */
export function resolveQuality(search: string, stored: string | null): QualityLevel {
  const params = new URLSearchParams(search)
  const asked = parseQuality(params.get('quality'))
  if (asked) return asked
  if (params.has('canon')) return 'high'
  return parseQuality(stored) ?? 'high'
}

export function qualityProfile(level: QualityLevel): QualityProfile {
  return PROFILES[level]
}

/** The renderer's pixel ratio under a profile: the device's own, capped. */
export function cappedPixelRatio(devicePixelRatio: number, profile: QualityProfile): number {
  // A missing or zero ratio (some embedded WebViews) must not reach
  // setPixelRatio as NaN — that sizes the drawing buffer to nothing.
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1
  return Math.min(dpr, profile.dprCap)
}

/** Storage that may throw (private mode, blocked site data) must not stop the game from starting. */
function readStored(): string | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(QUALITY_KEY)
  } catch {
    return null
  }
}

function currentSearch(): string {
  return typeof window !== 'undefined' && import.meta.env?.DEV ? window.location.search : ''
}

/**
 * The level this session was built with. Frozen: nothing may flip a field at
 * runtime, because half of what it describes is baked into the GL context.
 */
export const QUALITY: QualityProfile = PROFILES[resolveQuality(currentSearch(), readStored())]

/** The level in force right now (what the renderer was created with). */
export function getQuality(): QualityLevel {
  return QUALITY.level
}

/** The stored choice — what the NEXT load will use, absent a `?quality=` override. */
export function getQualityPreference(): QualityLevel {
  return parseQuality(readStored()) ?? 'high'
}

/**
 * Stores the player's choice. It does not — cannot — apply it: the caller
 * reloads the page. Returns true when the stored level differs from the one
 * in force, i.e. when a reload is what stands between the player and it.
 */
export function setQualityPreference(level: QualityLevel): boolean {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(QUALITY_KEY, level)
  } catch {
    // Nowhere to keep it. The session goes on at the level it has.
  }
  return level !== QUALITY.level
}

/**
 * The ONE pixel ratio of this session's drawing buffer. Only the renderer
 * takes it. It says how many buffer pixels a CSS pixel is made of — a matter
 * of resolution, and therefore of quality.
 */
export function renderPixelRatio(): number {
  return cappedPixelRatio(typeof window === 'undefined' ? 1 : window.devicePixelRatio, QUALITY)
}

/**
 * The multiplier for things whose size is art direction and is authored in
 * SCREEN (CSS) pixels — today, the star points.
 *
 * It is the device ratio under the CERTIFIED cap, at every quality level, and
 * that is the whole point of it being a separate function. three already
 * multiplies a `PointsMaterial.size` by the renderer's own pixel ratio
 * (WebGLMaterials.refreshUniformsPoints), so whatever is passed as `size` is a
 * size ON SCREEN. The stars were tuned as `size × min(dpr, 2)` — larger on a
 * dense phone screen, where a 1.5 px point all but vanished — and that product
 * is part of the picture, not of the resolution. Feeding it the session's
 * render ratio instead would shrink every star by a quarter in 'low' (1.5/2):
 * a different sky, which is exactly what a quality level must not be.
 */
export function onScreenPixelScale(devicePixelRatio: number): number {
  return cappedPixelRatio(devicePixelRatio, PROFILES.high)
}

/** `onScreenPixelScale` for the device this session runs on. */
export function screenPixelScale(): number {
  return onScreenPixelScale(typeof window === 'undefined' ? 1 : window.devicePixelRatio)
}
