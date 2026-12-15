import * as THREE from 'three'
import { makeSunTexture, makeMoonTexture } from './signage'
import { worldStream } from './Rng'
import { doubleFields } from './doubleFields'
import { tagGroup } from './worldHash'
import { GFX, OPAQUE_ORDER } from './gfxFlags'
import { filmFragment, installFilmLook } from './filmLook'
import { gradeBand, skyGrade, skyGradeWeight } from './seasonLook'
import { QUALITY, screenPixelScale } from './quality'
import { ATMO_UNIFORMS, GLASS_SKY, HORIZON_BAND, SUN_HAZE_POWER, morningMist, patchFogChunks } from './atmosphere'
import type { CameraMode } from './cameraModes'
import {
  SHADOW_BIAS,
  SHADOW_CAB_LEAD,
  SHADOW_DEPTH_HALF,
  SHADOW_LEGACY,
  SHADOW_MAP_SIZE,
  SHADOW_NORMAL_BIAS,
  installShadowEdgeFade,
  makeShadowCadence,
  shadowAxes,
  shadowBoxHalf,
  shadowIntensityFor,
  shadowRadiusFor,
  shadowRefreshDue,
  shadowSnapStep,
  snapShadowCenter,
  type ShadowView,
} from './shadowRig'
import {
  SUN_CULMINATION_DEG,
  clockElevationDeg,
  legacyLightDirection,
  lightDirection,
  lampFactorAt,
  lightElevationDeg,
  moonWeight,
  nightFactorAt,
  sunWeight,
  type SunSeason,
} from './sunPath'

import { advanceSky } from './skyClock.ts'

// The star field is world layout, so it comes from the seed. The lightning
// timers further down deliberately do NOT: a storm should surprise you.
const skyRnd = worldStream('sky')

/** The named stretches of the day, in the order the clock meets them. */
export type DayPhase =
  | 'smallHours'
  | 'firstLight'
  | 'sunrise'
  | 'morning'
  | 'midMorning'
  | 'midday'
  | 'afternoon'
  | 'sunset'
  | 'twilight'
  | 'night'
  | 'deepNight'

interface Keyframe {
  hour: number
  skyTop: THREE.Color
  /** Mid-altitude band — gives the gradient a third stop so dawn/dusk get their color banding. */
  skyMid: THREE.Color
  skyBottom: THREE.Color
  sunColor: THREE.Color
  sunIntensity: number
  ambientIntensity: number
  /**
   * The hemisphere's SKY colour. 0.2.3 copied `skyTop` here, and at noon that
   * is a nearly pure blue (linear 0.03/0.17/0.79): every face in shadow was
   * lit navy and read as a dark blue box. A real overcast-free sky lights a
   * shadowed wall with the whole dome, horizon included, so this is roughly
   * the mean of zenith and horizon, a quarter desaturated. Absent in the
   * legacy table, where it falls back to skyTop.
   */
  hemiSky?: THREE.Color
  fogColor: THREE.Color
  fogNear: number
  fogFar: number
  /** Which part of the day this is — an id, not a caption: the HUD clock looks its name up as `phase.<id>` in the active language. */
  phase: DayPhase
}

const C = (hex: number) => new THREE.Color(hex)
/** Sheet-lightning white — very slightly blue, the way a discharge reads through cloud. */
const FLASH_COLOR = new THREE.Color(0xdfe8ff)
const SUN_DIR_SCRATCH = new THREE.Vector3()
const MOON_DIR_SCRATCH = new THREE.Vector3()
const SHADOW_FOCUS_SCRATCH = new THREE.Vector3()
const SHADOW_RIGHT_SCRATCH = new THREE.Vector3()
const SHADOW_UP_SCRATCH = new THREE.Vector3()

/** The 0.2.3 table, verbatim — `?light=legacy`. */
const LEGACY_KEYFRAMES: Keyframe[] = [
  { hour: 0, skyTop: C(0x03040d), skyMid: C(0x070a18), skyBottom: C(0x0c1226), sunColor: C(0x33447a), sunIntensity: 0.05, ambientIntensity: 0.16, fogColor: C(0x05060f), fogNear: 70, fogFar: 1500, phase: 'smallHours' },
  { hour: 3.5, skyTop: C(0x050714), skyMid: C(0x0b1024), skyBottom: C(0x121a35), sunColor: C(0x33447a), sunIntensity: 0.05, ambientIntensity: 0.17, fogColor: C(0x070a18), fogNear: 70, fogFar: 1500, phase: 'smallHours' },
  { hour: 5, skyTop: C(0x142042), skyMid: C(0x2b2a58), skyBottom: C(0x3a3560), sunColor: C(0x8a7bb8), sunIntensity: 0.25, ambientIntensity: 0.28, fogColor: C(0x241f3d), fogNear: 90, fogFar: 1450, phase: 'firstLight' },
  { hour: 6, skyTop: C(0x2c3a6b), skyMid: C(0x8a5e78), skyBottom: C(0xe08a5c), sunColor: C(0xffab6b), sunIntensity: 0.9, ambientIntensity: 0.42, fogColor: C(0xe08a5c), fogNear: 110, fogFar: 1400, phase: 'sunrise' },
  { hour: 7.5, skyTop: C(0x5f8ad0), skyMid: C(0xa9b6da), skyBottom: C(0xffd9a0), sunColor: C(0xffdcb0), sunIntensity: 1.4, ambientIntensity: 0.55, fogColor: C(0xe8d0b8), fogNear: 150, fogFar: 1300, phase: 'morning' },
  { hour: 10, skyTop: C(0x3f7fe0), skyMid: C(0x7fb2ef), skyBottom: C(0xbfe3ff), sunColor: C(0xfff3da), sunIntensity: 1.7, ambientIntensity: 0.65, fogColor: C(0xcfe8ff), fogNear: 200, fogFar: 1500, phase: 'midMorning' },
  { hour: 13, skyTop: C(0x2f74e6), skyMid: C(0x78b0f4), skyBottom: C(0xcdeaff), sunColor: C(0xffffff), sunIntensity: 1.85, ambientIntensity: 0.7, fogColor: C(0xd8edff), fogNear: 220, fogFar: 1600, phase: 'midday' },
  { hour: 16, skyTop: C(0x3d78d8), skyMid: C(0x90b5e8), skyBottom: C(0xdcecf7), sunColor: C(0xfff0d8), sunIntensity: 1.6, ambientIntensity: 0.6, fogColor: C(0xdde8f2), fogNear: 180, fogFar: 1400, phase: 'afternoon' },
  { hour: 17.5, skyTop: C(0x3a5aa8), skyMid: C(0xa07890), skyBottom: C(0xf0955c), sunColor: C(0xffa860), sunIntensity: 1.2, ambientIntensity: 0.5, fogColor: C(0xf0955c), fogNear: 130, fogFar: 1200, phase: 'sunset' },
  { hour: 18.5, skyTop: C(0x2a2f5c), skyMid: C(0x8f4260), skyBottom: C(0xe0603f), sunColor: C(0xff7a4a), sunIntensity: 0.7, ambientIntensity: 0.38, fogColor: C(0x8a3f45), fogNear: 90, fogFar: 1000, phase: 'twilight' },
  { hour: 19.5, skyTop: C(0x141235), skyMid: C(0x35264e), skyBottom: C(0x5a3a5e), sunColor: C(0x9a5aa0), sunIntensity: 0.3, ambientIntensity: 0.28, fogColor: C(0x281f3d), fogNear: 80, fogFar: 1450, phase: 'night' },
  { hour: 21, skyTop: C(0x05071a), skyMid: C(0x0d112a), skyBottom: C(0x161c3a), sunColor: C(0x33447a), sunIntensity: 0.08, ambientIntensity: 0.2, fogColor: C(0x0a0d1e), fogNear: 70, fogFar: 1500, phase: 'deepNight' },
  { hour: 24, skyTop: C(0x03040d), skyMid: C(0x070a18), skyBottom: C(0x0c1226), sunColor: C(0x33447a), sunIntensity: 0.05, ambientIntensity: 0.16, fogColor: C(0x05060f), fogNear: 70, fogFar: 1500, phase: 'smallHours' },
]

// ── LUZ-1 calibration (the 0.2.4 release candidate's day) ──────────────────
// Kept verbatim for `?hours=legacy`; what ships is KEYFRAMES below.
// Re-keyed in physical units (three ≥ 0.155: a lit face returns
// albedo × I × cos / π). The sky, mid and fog stops are 0.2.3's — the air is
// LUZ-3's job — except at dusk, where the blue hour now exists. Nights (0,
// 3.5, 21, 24) are untouched: their hemiSky IS their skyTop, so a night frame
// is lit exactly as before. What changed by day, and why:
//   · sunIntensity ≈ ×1.4: the light now hits façades at 35–55° instead of
//     grazing them from the zenith, and it has to out-shine the fill below.
//   · ambientIntensity ≈ ×1.8 with a pale hemiSky: the shadowed face is lit
//     by the dome, not by a navy zenith — "fría pero legible".
//   · Bounce (BOUNCE_* below) is now a real fraction of the sun on the ground.
// Every value is a starting point tuned in the browser against the gates of
// lectura 3 (acta §2.2); retune here, not in the shader.
const RC1_KEYFRAMES: Keyframe[] = [
  { hour: 0, skyTop: C(0x03040d), skyMid: C(0x070a18), skyBottom: C(0x0c1226), sunColor: C(0x33447a), sunIntensity: 0.05, ambientIntensity: 0.16, hemiSky: C(0x03040d), fogColor: C(0x05060f), fogNear: 70, fogFar: 1500, phase: 'smallHours' },
  { hour: 3.5, skyTop: C(0x050714), skyMid: C(0x0b1024), skyBottom: C(0x121a35), sunColor: C(0x33447a), sunIntensity: 0.05, ambientIntensity: 0.17, hemiSky: C(0x050714), fogColor: C(0x070a18), fogNear: 70, fogFar: 1500, phase: 'smallHours' },
  { hour: 5, skyTop: C(0x142042), skyMid: C(0x2b2a58), skyBottom: C(0x3a3560), sunColor: C(0x8a7bb8), sunIntensity: 0.25, ambientIntensity: 0.3, hemiSky: C(0x2d2d4c), fogColor: C(0x241f3d), fogNear: 90, fogFar: 1450, phase: 'firstLight' },
  { hour: 6, skyTop: C(0x2c3a6b), skyMid: C(0x8a5e78), skyBottom: C(0xe08a5c), sunColor: C(0xffab6b), sunIntensity: 1.3, ambientIntensity: 0.75, hemiSky: C(0x9d6f6a), fogColor: C(0xe08a5c), fogNear: 110, fogFar: 1400, phase: 'sunrise' },
  { hour: 7.5, skyTop: C(0x5f8ad0), skyMid: C(0xa9b6da), skyBottom: C(0xffd9a0), sunColor: C(0xffd4a0), sunIntensity: 2.0, ambientIntensity: 1.1, hemiSky: C(0xa9b4c8), fogColor: C(0xe8d0b8), fogNear: 150, fogFar: 1300, phase: 'morning' },
  { hour: 10, skyTop: C(0x3f7fe0), skyMid: C(0x7fb2ef), skyBottom: C(0xbfe3ff), sunColor: C(0xfff0d4), sunIntensity: 2.6, ambientIntensity: 1.0, hemiSky: C(0x9cb9e4), fogColor: C(0xcfe8ff), fogNear: 200, fogFar: 1500, phase: 'midMorning' },
  { hour: 13, skyTop: C(0x2f74e6), skyMid: C(0x78b0f4), skyBottom: C(0xcdeaff), sunColor: C(0xfffaf0), sunIntensity: 2.75, ambientIntensity: 1.05, hemiSky: C(0xa2bbe6), fogColor: C(0xd8edff), fogNear: 220, fogFar: 1600, phase: 'midday' },
  { hour: 16, skyTop: C(0x3d78d8), skyMid: C(0x90b5e8), skyBottom: C(0xdcecf7), sunColor: C(0xffe6c4), sunIntensity: 2.55, ambientIntensity: 0.98, hemiSky: C(0xacbdde), fogColor: C(0xdde8f2), fogNear: 180, fogFar: 1400, phase: 'afternoon' },
  { hour: 17.5, skyTop: C(0x3a5aa8), skyMid: C(0x6a7cc0), skyBottom: C(0xf0955c), sunColor: C(0xffa25a), sunIntensity: 2.2, ambientIntensity: 1.15, hemiSky: C(0x7090dc), fogColor: C(0xf0955c), fogNear: 130, fogFar: 1200, phase: 'sunset' },
  { hour: 18.3, skyTop: C(0x2a2f5c), skyMid: C(0x8f4260), skyBottom: C(0xe0603f), sunColor: C(0xff7a4a), sunIntensity: 0.9, ambientIntensity: 0.75, hemiSky: C(0x7a6f9a), fogColor: C(0x8a3f45), fogNear: 90, fogFar: 1000, phase: 'twilight' },
  // Blue hour, held from 18:45 to 19:06: the sun is well under, the whole
  // dome goes cobalt while the windows and the neon come on (nightFactor is
  // already 1 here). 0.2.3 went orange → maroon → black and never had one.
  { hour: 18.75, skyTop: C(0x0f1f5c), skyMid: C(0x2b4a9e), skyBottom: C(0x6d7fc2), sunColor: C(0x6d7fc2), sunIntensity: 0.1, ambientIntensity: 0.5, hemiSky: C(0x5a74c8), fogColor: C(0x3a4f8a), fogNear: 85, fogFar: 1200, phase: 'twilight' },
  { hour: 19.1, skyTop: C(0x0c1850), skyMid: C(0x243f8c), skyBottom: C(0x5a6cb0), sunColor: C(0x6d7fc2), sunIntensity: 0.1, ambientIntensity: 0.45, hemiSky: C(0x4f68b8), fogColor: C(0x33467c), fogNear: 85, fogFar: 1250, phase: 'twilight' },
  { hour: 19.6, skyTop: C(0x141235), skyMid: C(0x35264e), skyBottom: C(0x5a3a5e), sunColor: C(0x9a5aa0), sunIntensity: 0.3, ambientIntensity: 0.28, hemiSky: C(0x1e1d48), fogColor: C(0x281f3d), fogNear: 80, fogFar: 1450, phase: 'night' },
  { hour: 21, skyTop: C(0x05071a), skyMid: C(0x0d112a), skyBottom: C(0x161c3a), sunColor: C(0x33447a), sunIntensity: 0.08, ambientIntensity: 0.2, hemiSky: C(0x05071a), fogColor: C(0x0a0d1e), fogNear: 70, fogFar: 1500, phase: 'deepNight' },
  { hour: 24, skyTop: C(0x03040d), skyMid: C(0x070a18), skyBottom: C(0x0c1226), sunColor: C(0x33447a), sunIntensity: 0.05, ambientIntensity: 0.16, hemiSky: C(0x03040d), fogColor: C(0x05060f), fogNear: 70, fogFar: 1500, phase: 'smallHours' },
]

// ── The hours that order themselves (blind test, reading 3) ────────────────
// LUZ-1's intensities, its blue hour and its nights, recoloured so that the
// TEMPERATURE of the light and of the air runs one way through the day. The
// RC table above failed the blind order test (2 of 7 and 0 of 7 judges): its
// 7:30 was warm gold (sun 0xffd4a0 over a 0xffd9a0 horizon) and read as late
// afternoon, its 17:30 a pastel pink and read as sunrise, and its 10:00 sun
// was WARMER than its 13:00 one, so most judges put noon before 10:30. Since
// the dome shows its keyframes as written (colour-space fix), its dusk stops
// were also a pale veil where 0.2.3 had shown a saturated orange by accident.
// The rule now, in display colour (R − B of sun, horizon and fog):
//   · 7:30  cool and pale, low misty air (atmosphere.morningMist), no lamps;
//   · 10:30 clean, faintly cool; 13:00 neutral white under the deepest blue.
//     The cab sees the LOW sky (mid and bottom stops), not the zenith: with
//     only skyTop deeper, 10:30 and 13:00 were still one frame through the
//     windscreen (review re-shoot), so noon's mid, bottom and fog are bluer
//     too. The approved 10:30 poses take a sixth of that, and nothing lit
//     reads these stops (they colour the dome, the fog and the clouds);
//   · 16:00 warm cream; 17:30 saturated orange with a violet zenith and the
//     first lamps on (sunPath.lampFactorAt);
//   · 18:45 the blue hour, every lamp on (unchanged); then the night.
// Intensities and the noon hemisphere are LUZ-1's, so the lit/shade ratio and
// the burn gates are where LUZ-1 left them; from the blue hour on, the rows
// are LUZ-1's verbatim (a trimmed night ambient moved the night windscreen by
// less than 0.1 of luma: the night is lit by its windows and lamps).
const KEYFRAMES: Keyframe[] = [
  { hour: 0, skyTop: C(0x03040d), skyMid: C(0x070a18), skyBottom: C(0x0c1226), sunColor: C(0x33447a), sunIntensity: 0.05, ambientIntensity: 0.16, hemiSky: C(0x03040d), fogColor: C(0x05060f), fogNear: 70, fogFar: 1500, phase: 'smallHours' },
  { hour: 3.5, skyTop: C(0x050714), skyMid: C(0x0b1024), skyBottom: C(0x121a35), sunColor: C(0x33447a), sunIntensity: 0.05, ambientIntensity: 0.17, hemiSky: C(0x050714), fogColor: C(0x070a18), fogNear: 70, fogFar: 1500, phase: 'smallHours' },
  { hour: 5, skyTop: C(0x142042), skyMid: C(0x2b2a58), skyBottom: C(0x3a3560), sunColor: C(0x8a7bb8), sunIntensity: 0.25, ambientIntensity: 0.3, hemiSky: C(0x2d2d4c), fogColor: C(0x241f3d), fogNear: 90, fogFar: 1450, phase: 'firstLight' },
  // Sunrise is rose and lilac, never the orange of the evening: the colour of
  // the two ends of the day is what tells them apart without a compass.
  { hour: 6, skyTop: C(0x34467a), skyMid: C(0x8c88aa), skyBottom: C(0xe4b4a4), sunColor: C(0xffc4a0), sunIntensity: 1.3, ambientIntensity: 0.75, hemiSky: C(0x9a94aa), fogColor: C(0xc8b8be), fogNear: 70, fogFar: 1000, phase: 'sunrise' },
  // 7:30 is the game's FIRST frame, and this row is the release candidate's own
  // again — on evidence. In the first blind session seven of seven judges read
  // the gravel and the sun's side from it and six counted the floors. Three
  // retunes then tried to make the morning sort before noon by being cooler:
  // misty (an overcast day: sun side 0 of 7), cool and sunny (noon: 1 of 7),
  // pink and blue (flat and milky: 2 of 7). A warm low sun is what tells a
  // player where the light comes from in the first three seconds, and that
  // matters more than a morning that can be mistaken for an afternoon in an
  // ordering test. The rest of the day keeps its new, one-way warmth.
  { hour: 7.5, skyTop: C(0x5f8ad0), skyMid: C(0xa9b6da), skyBottom: C(0xffd9a0), sunColor: C(0xffd4a0), sunIntensity: 2.0, ambientIntensity: 1.1, hemiSky: C(0xa9b4c8), fogColor: C(0xe8d0b8), fogNear: 150, fogFar: 1300, phase: 'morning' },
  { hour: 10, skyTop: C(0x4482dc), skyMid: C(0x88b8ee), skyBottom: C(0xc6e0f6), sunColor: C(0xf6f7ff), sunIntensity: 2.6, ambientIntensity: 1.0, hemiSky: C(0x9cb9e4), fogColor: C(0xc8def6), fogNear: 200, fogFar: 1500, phase: 'midMorning' },
  { hour: 13, skyTop: C(0x1d5cd6), skyMid: C(0x4890ec), skyBottom: C(0x9cc8f6), sunColor: C(0xfffcf6), sunIntensity: 2.75, ambientIntensity: 1.05, hemiSky: C(0xa2bbe6), fogColor: C(0xc4dcf6), fogNear: 220, fogFar: 1600, phase: 'midday' },
  { hour: 16, skyTop: C(0x4a7cc8), skyMid: C(0xa0b6d6), skyBottom: C(0xecd8bc), sunColor: C(0xffd4a0), sunIntensity: 2.45, ambientIntensity: 0.98, hemiSky: C(0xb0b8cc), fogColor: C(0xe4d6c4), fogNear: 170, fogFar: 1350, phase: 'afternoon' },
  { hour: 17.5, skyTop: C(0x2c3484), skyMid: C(0x6a64b0), skyBottom: C(0xff6c1c), sunColor: C(0xff7a2c), sunIntensity: 2.2, ambientIntensity: 1.2, hemiSky: C(0x7090e4), fogColor: C(0xf07c34), fogNear: 110, fogFar: 1100, phase: 'sunset' },
  { hour: 18.3, skyTop: C(0x1e2458), skyMid: C(0x7a3058), skyBottom: C(0xd8401c), sunColor: C(0xff5a2a), sunIntensity: 0.9, ambientIntensity: 0.72, hemiSky: C(0x6a5c94), fogColor: C(0x8a3038), fogNear: 90, fogFar: 1000, phase: 'twilight' },
  { hour: 18.75, skyTop: C(0x0f1f5c), skyMid: C(0x2b4a9e), skyBottom: C(0x6d7fc2), sunColor: C(0x6d7fc2), sunIntensity: 0.1, ambientIntensity: 0.5, hemiSky: C(0x5a74c8), fogColor: C(0x3a4f8a), fogNear: 85, fogFar: 1200, phase: 'twilight' },
  { hour: 19.1, skyTop: C(0x0c1850), skyMid: C(0x243f8c), skyBottom: C(0x5a6cb0), sunColor: C(0x6d7fc2), sunIntensity: 0.1, ambientIntensity: 0.45, hemiSky: C(0x4f68b8), fogColor: C(0x33467c), fogNear: 85, fogFar: 1250, phase: 'twilight' },
  { hour: 19.6, skyTop: C(0x141235), skyMid: C(0x35264e), skyBottom: C(0x5a3a5e), sunColor: C(0x9a5aa0), sunIntensity: 0.3, ambientIntensity: 0.28, hemiSky: C(0x1e1d48), fogColor: C(0x281f3d), fogNear: 80, fogFar: 1450, phase: 'night' },
  { hour: 21, skyTop: C(0x05071a), skyMid: C(0x0d112a), skyBottom: C(0x161c3a), sunColor: C(0x33447a), sunIntensity: 0.08, ambientIntensity: 0.2, hemiSky: C(0x05071a), fogColor: C(0x0a0d1e), fogNear: 70, fogFar: 1500, phase: 'deepNight' },
  { hour: 24, skyTop: C(0x03040d), skyMid: C(0x070a18), skyBottom: C(0x0c1226), sunColor: C(0x33447a), sunIntensity: 0.05, ambientIntensity: 0.16, hemiSky: C(0x03040d), fogColor: C(0x05060f), fogNear: 70, fogFar: 1500, phase: 'smallHours' },
]

/** Clock hours over which the sunset takes the air from the districts' tints (see `sunsetAir`). */
const SUNSET_AIR_HOURS: readonly [number, number, number, number] = [16.6, 17.4, 18.6, 19]

/** Noon sun of each table — what "full daylight" means to the overcast lid and the sky halo, which keep 0.2.3's look. */
const SUN_NOON_LEGACY = 1.85
const SUN_NOON = GFX.lightLegacy ? SUN_NOON_LEGACY : 2.75
/** `?hours=legacy` — or the whole 0.2.3 light, which has no hours of its own to order. Read once. */
const HOURS_LEGACY = GFX.lightLegacy || GFX.hours === 'legacy'
/** `?seasons=legacy`: the sky of the 0.2.4 release candidate, the same in every season. */
const SEASONS_LEGACY = GFX.seasons === 'legacy'
/** The table this session runs on. Read once, like every GFX flag. */
const ACTIVE_KEYFRAMES = GFX.lightLegacy ? LEGACY_KEYFRAMES : GFX.hours === 'legacy' ? RC1_KEYFRAMES : KEYFRAMES

/**
 * Ground bounce: what the hemisphere's lower half sends back up. albedo of
 * the ground × the sun's colour × its irradiance on flat ground × this
 * fraction. 0.2.3 used a constant 0x352f28 (≈3 %): eaves, canopies and the
 * undersides of everything were black at noon.
 */
const BOUNCE_ALBEDO = new THREE.Color(0x9a8f78)
/** Snow bounces almost everything: the albedo leans here with `snowAlbedo`. */
const BOUNCE_ALBEDO_SNOW = new THREE.Color(0xe6ecf5)
const BOUNCE_K = 0.4
/** What the bounce never drops under — 0.2.3's night value, so the dark hours are lit exactly as before. */
const BOUNCE_FLOOR = new THREE.Color(0x352f28).multiplyScalar(0.25)
/**
 * scene.environmentIntensity by day and by night. The room environment is a
 * flat, neutral fill that lands on every lit face whatever the sun does —
 * measured on a 0.45-grey cube at a spring noon it was HALF the light of the
 * face in shadow, which is why a sunlit and a shaded wall read alike. By day
 * the hemisphere (a sky-coloured fill that knows where up is) takes that
 * share over; by night the constant stays exactly 0.2.3's 0.15, so the dark
 * hours, and the metals under the lamps, are untouched. A uniform: changing
 * it never recompiles anything.
 */
const ENV_DAY = 0.06
const ENV_NIGHT = 0.15
/** What the environment fill settles to where the sky cannot reach — the night value; the tunnel override pulls toward it. */
export const ENVIRONMENT_ENCLOSED = ENV_NIGHT
/**
 * Light elevations (degrees) over which the fill goes from ENV_NIGHT to
 * ENV_DAY. Only a HIGH sun out-shines the room fill: at golden hour the
 * sun grazes the ground (cos 81° at 17:36) and the old fill is what keeps
 * Kiyomizu's lawns from going black, so the hand-over waits for the sun.
 */
const ENV_DAY_FROM_DEG: readonly [number, number] = [8, 40]
/** The moon's light, as in 0.2.3: blue-white, a quarter of a unit at full night. */
const MOON_COLOR = new THREE.Color(0x8fa0ff)
const MOON_INTENSITY = 0.25
/**
 * How far the unlit cards (sakura crowns, passenger sprites) lean toward the
 * colour of the light. 0 = 0.2.3's neutral; 1 = the full hue of sun + sky.
 * Hue only: the tint is normalised to the luminance of noon, so it can warm
 * or cool a card but never brighten or darken it — uNight still owns that.
 */
const DAY_TINT_STRENGTH = 0.5

/**
 * Shared by every UNLIT material that should follow the colour of the light
 * (SakuraCanopy cards, Passengers sprites): (1,1,1) at a clear noon, warm at
 * golden hour, cobalt in the blue hour. Written once per frame by update().
 */
export const DAY_TINT_UNIFORM = { value: new THREE.Color(1, 1, 1) }

/** The light's hue at a clear spring noon, luminance 1 — what DAY_TINT_UNIFORM is relative to. */
/**
 * What lights an upright unlit card (a sprite, a crown card), as an RGB
 * triple: half the sun's horizontal share (a camera-facing card meets the
 * sun from the side — cos of its elevation, and only half the cards face it)
 * plus half the dome. Written into `out`; no allocation.
 */
function cardLight(sunColor: THREE.Color, sunI: number, sunY: number, sky: THREE.Color, ambI: number, out: { r: number; g: number; b: number }) {
  const s = sunI * 0.5 * Math.sqrt(Math.max(0, 1 - sunY * sunY)) * (sunY > 0 ? 1 : 0)
  const a = ambI * 0.5
  out.r = sunColor.r * s + sky.r * a
  out.g = sunColor.g * s + sky.g * a
  out.b = sunColor.b * s + sky.b * a
  return out
}

const DAY_TINT_NOON = (() => {
  // The noon of the table that runs (the legacy one has no hemiSky and never tints).
  const noon = (GFX.hours === 'legacy' ? RC1_KEYFRAMES : KEYFRAMES).find((k) => k.hour === 13)!
  const sunY = Math.sin((lightElevationDeg(13, SUN_CULMINATION_DEG.spring) * Math.PI) / 180)
  const c = cardLight(noon.sunColor, noon.sunIntensity, sunY, noon.hemiSky!, noon.ambientIntensity, { r: 0, g: 0, b: 0 })
  const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
  return { r: c.r / lum, g: c.g / lum, b: c.b / lum }
})()
const DAY_TINT_SCRATCH = { r: 0, g: 0, b: 0 }
/**
 * Dome luminance (hemiSky × intensity) over which the tint fades in. Deep
 * night is lit by the platform lamps, not by the navy sky, so a card under a
 * lamp must not turn blue; the blue hour (≈0.09) is already past the top.
 */
const DAY_TINT_FADE: readonly [number, number] = [0.004, 0.04]


// Written into per call rather than allocated: lerpKeyframes runs every
// frame, and the fresh object + five Color.clone()s it used to make were
// the render loop's biggest steady garbage source.
const KF_SCRATCH: Keyframe = {
  hour: 0,
  skyTop: new THREE.Color(),
  skyMid: new THREE.Color(),
  skyBottom: new THREE.Color(),
  sunColor: new THREE.Color(),
  sunIntensity: 1,
  ambientIntensity: 0.5,
  hemiSky: new THREE.Color(),
  fogColor: new THREE.Color(),
  fogNear: 200,
  fogFar: 1500,
  phase: 'morning',
}

function lerpKeyframes(hour: number, table: Keyframe[] = ACTIVE_KEYFRAMES): Keyframe {
  let a = table[0]
  let b = table[table.length - 1]
  for (let i = 0; i < table.length - 1; i++) {
    if (hour >= table[i].hour && hour <= table[i + 1].hour) {
      a = table[i]
      b = table[i + 1]
      break
    }
  }
  const span = b.hour - a.hour || 1
  const f = (hour - a.hour) / span
  const out = KF_SCRATCH
  out.hour = hour
  out.skyTop.copy(a.skyTop).lerp(b.skyTop, f)
  out.skyMid.copy(a.skyMid).lerp(b.skyMid, f)
  out.skyBottom.copy(a.skyBottom).lerp(b.skyBottom, f)
  out.sunColor.copy(a.sunColor).lerp(b.sunColor, f)
  out.sunIntensity = THREE.MathUtils.lerp(a.sunIntensity, b.sunIntensity, f)
  out.ambientIntensity = THREE.MathUtils.lerp(a.ambientIntensity, b.ambientIntensity, f)
  // The legacy table has no hemiSky: it lit the dome with skyTop.
  if (a.hemiSky && b.hemiSky) out.hemiSky!.copy(a.hemiSky).lerp(b.hemiSky, f)
  else out.hemiSky!.copy(out.skyTop)
  out.fogColor.copy(a.fogColor).lerp(b.fogColor, f)
  out.fogNear = THREE.MathUtils.lerp(a.fogNear, b.fogNear, f)
  out.fogFar = THREE.MathUtils.lerp(a.fogFar, b.fogFar, f)
  out.phase = f < 0.5 ? a.phase : b.phase
  return out
}

// The sprites and points are nearer to the camera than distant scenery.
// Keep their exact screen coordinates, but depth-test against the far sky
// so stars, sun and moon cannot shine through Fuji. Already clipped points
// stay clipped when a tunnel pulls the far plane in.
function behindMountains(material: THREE.Material) {
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <logdepthbuf_vertex>',
      'gl_Position.z = max(gl_Position.z, gl_Position.w);\n#include <logdepthbuf_vertex>',
    )
  }
  material.customProgramCacheKey = () => 'celestial-depth'
}

const SKY_VERTEX = /* glsl */ `
varying vec3 vWorldPosition;
void main() {
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  vWorldPosition = worldPosition.xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  // Pin the dome to the far plane whatever camera.far is: the tunnel pulls
  // far in to 900 for culling, and a 4000-radius dome would clip out —
  // the sky went BLACK inside and popped back when far was restored.
  // With depth forced to just-inside-far it always draws and everything
  // else still occludes it (the classic skybox depth trick).
  gl_Position.z = gl_Position.w * 0.99999;
}
`
const FILM = filmFragment(GFX.film)
const SKY_FRAGMENT = /* glsl */ `
uniform vec3 topColor;
uniform vec3 midColor;
uniform vec3 bottomColor;
uniform vec3 sunDir;
uniform vec3 glowColor;
uniform float glowStrength;
// LUZ-3 (atmosphere.ts): the haze the fog paints, so the lowest band of the
// dome is the very colour a fully fogged hill in front of it comes out as.
uniform vec4 uAtmo;
uniform vec3 uAtmoSunDir;
uniform vec3 uAtmoSunTint;
uniform vec3 uAtmoHorizon;
uniform float uHorizonBand;
varying vec3 vWorldPosition;
void main() {
  // Sky dome follows the camera, so the view direction is just the vector
  // from the camera to this fragment.
  vec3 dir = normalize(vWorldPosition - cameraPosition);
  float h = dir.y;
  // Three-stop gradient: horizon band -> mid band -> zenith.
  vec3 col = mix(bottomColor, midColor, smoothstep(0.0, 0.22, h));
  col = mix(col, topColor, smoothstep(0.18, 0.62, h));
  // Warm halo around the sun, hugging the horizon — the "HDR sky" feel.
  float sunAmt = pow(max(dot(dir, sunDir), 0.0), 9.0);
  float horizonBoost = 1.0 - smoothstep(0.0, 0.38, abs(h));
  vec3 halo = glowColor * sunAmt * glowStrength * (0.3 + 0.7 * horizonBoost);
  // Converted like every other material. Until 0.2.3 the dome wrote its
  // LINEAR numbers straight to the screen as if they were sRGB — a darker,
  // more saturated sky than the keyframe hex — while the fog showed the hex,
  // so everything fully fogged stood out paler than the sky behind it.
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
  // The band: below the horizon and just above it the dome IS the haze, in
  // the fog's own space (output, after the conversion, as three mixes fog)
  // and with the same glow toward a low sun, so the silhouette of whatever
  // stands there dissolves instead of being cut out.
  float band = (1.0 - smoothstep(${HORIZON_BAND[0].toFixed(3)}, ${HORIZON_BAND[1].toFixed(3)}, h)) * uHorizonBand;
  float atmoSun = pow(max(dot(dir, uAtmoSunDir), 0.0), ${SUN_HAZE_POWER.toFixed(1)}) * uAtmo.z;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(uAtmoHorizon, uAtmoSunTint, atmoSun), band);
  // The halo stays on top: it is the sun's own glare, brighter than the air.
  // Added AFTER the conversion and unconverted, exactly the amount 0.2.3 put
  // on screen — converting it would have tripled a glow tuned by eye.
  ${GFX.polish ? `
  // A low sun colours a much narrower band than the broad daylight
  // halo. Keep the horizon itself and the sky under cloud untouched.
  float gilding = uAtmo.z * smoothstep(0.02, 0.13, h);
  float core = sunAmt * sunAmt;
  vec3 air = gl_FragColor.rgb;
  vec3 apricot = vec3(1.0, 0.67, 0.35);
  air = mix(air, apricot, gilding * core * (0.36 + 0.64 * horizonBoost));
  gl_FragColor.rgb = air + halo * (1.0 - gilding * 1.15);
  gl_FragColor.rgb += vec3(0.36, 0.51, 0.26) * core * core * core * gilding;
  ` : 'gl_FragColor.rgb += halo;'}
  ${FILM}
}
`

/**
 * Blends a sky/fog color toward overcast gray, in place. `grayLevel` is the
 * luminance the overcast should sit at — a real closed sky is a FLAT BRIGHT
 * gray by day (deep blue skies have low luma, so collapsing toward their own
 * luminance wrongly turned noon into dusk) and near-black at night.
 */
function overcastTint(c: THREE.Color, o: number, grayLevel: number) {
  c.r = THREE.MathUtils.lerp(c.r, grayLevel * 0.96, 0.8 * o)
  c.g = THREE.MathUtils.lerp(c.g, grayLevel * 0.98, 0.8 * o)
  c.b = THREE.MathUtils.lerp(c.b, grayLevel * 1.0, 0.8 * o)
}

export class DayNightCycle {
  timeOfDay = 7.5 // start at a pleasant morning
  /** Where the weather wants the sky: 0 = clear, 1 = fully overcast. The cycle eases toward it. */
  overcastGoal = 0
  /** Current eased overcast amount — Scenery reads this to darken the clouds. */
  overcast = 0
  /** Storms throw lightning on their own schedule while this is set. */
  stormy = false
  /**
   * 1 when the world is snow-covered (winter). Snow bounces most of the
   * light back up, so an overcast winter noon is BRIGHTER than an overcast
   * summer one — without this, the winter whites sat in murk the moment a
   * cloud lid closed (the "invierno apagado bajo nublado" bug).
   */
  snowAlbedo = 0
  /** 0..1 sky flash for the current frame — sheet lightning, not a bolt sprite: the whole overcast lid lights up, which is what a storm looks like from inside a train. */
  flash = 0
  /** Fired at each strike with (secondsUntilThunder, strength) — sound travels, so a distant flash gets its clap seconds later. */
  onLightning: ((delay: number, strength: number) => void) | null = null
  private strikeTimer = 6
  /** Second (and third) flicker of the same strike — real lightning almost never flashes once. */
  private reflashIn = -1
  private reflashAmount = 0
  /**
   * THE directional light. Since LUZ-1 it is the sun by day and the moon by
   * night — one light, so every lit fragment evaluates one directional
   * instead of two (0.2.3 kept a second one at intensity 0 all day long).
   */
  readonly sunLight: THREE.DirectionalLight
  /**
   * Alias of `sunLight` (the same object) — kept so callers that dim "the
   * moon" too keep working. Only under `?light=legacy` is it the separate
   * 0.2.3 light; test `moonLight !== sunLight` before scaling it twice.
   */
  readonly moonLight: THREE.DirectionalLight
  /** Season the light path follows (culmination, see sunPath.ts). Set by Game.applyAtmosphere. */
  season: SunSeason = 'spring'
  readonly ambient: THREE.HemisphereLight
  readonly skyMesh: THREE.Mesh
  readonly sunSprite: THREE.Sprite
  readonly moonSprite: THREE.Sprite
  readonly stars: THREE.Points
  private starsMaterial: THREE.PointsMaterial
  private starsBright!: THREE.Points
  private starsBrightMaterial!: THREE.PointsMaterial
  private scene: THREE.Scene
  private sunDistance = 2000
  /** Where the shadow box is centred: always a point of the texel lattice, and the anchor the next frame snaps from. */
  private readonly shadowCenter = new THREE.Vector3()
  /** Which box the shadow camera is currently fitted for; null until the first update. */
  private shadowView: ShadowView | null = null
  private readonly shadowCadence = makeShadowCadence()
  /**
   * True when the frame being prepared redraws the sun's shadow map. Equal to
   * `sunLight.castShadow` unless `?shadowStride` is on — and with a stride
   * THIS, not castShadow, is what "the shadow pass ran" means for a perf log.
   */
  shadowPassThisFrame = true
  /** Elevation (deg) of the LIGHT's path this frame — the haze glows toward a low sun (atmosphere.ts). */
  lightElevationDeg = 0
  /** Unit world direction toward the sun this frame (sunPath.ts), whatever light is on duty. Do not mutate. */
  readonly sunDirection = new THREE.Vector3(0, 1, 0)
  /** Keyframe blend for the current frame — computed once per update() so per-frame getters allocate nothing. */
  private currentKf: Keyframe = lerpKeyframes(7.5)
  paused = false

  constructor(scene: THREE.Scene) {
    this.scene = scene
    // The haze (LUZ-3) rewrites three's fog chunks, so it has to land before
    // ANY program is linked — nothing renders before the sky is built.
    // Under ?air=legacy the chunks stay 0.2.3's, so the A/B measures the
    // cost of the patch too, not only its look.
    if (GFX.air !== 'legacy' && !patchFogChunks(THREE.ShaderChunk, GFX.polish) && import.meta.env?.DEV) {
      console.warn('[atmosphere] three cambió los chunks de niebla: la bruma por altura y hacia el sol no se ha instalado (niebla plana de 0.2.3).')
    }
    installFilmLook(THREE.ShaderChunk, FILM)

    this.sunLight = new THREE.DirectionalLight(0xffffff, 1)
    // Not `true`: in 'low' quality the sun never casts, and that has to hold
    // from the first compile on, not from the first update(). A casting light
    // is counted by every lit program (NUM_DIR_LIGHT_SHADOWS) even when the
    // shadow map itself is disabled, so one frame — or one warm-up compile —
    // with this left on would link a whole set of variants and throw them away.
    this.sunLight.castShadow = QUALITY.shadows
    const shadow = this.sunLight.shadow
    // A double from birth (doubleFields.ts): 1 all day, its first fraction at dusk (aimShadowRig) rewrote the shadow's
    // map, and three's shadow pass lost its optimized code with it.
    doubleFields(shadow, ['intensity'])
    shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE)
    if (GFX.shadowLegacy) {
      // The 0.2.3 rig, untouched, for A/B: a ±300 box that follows the
      // camera texel-blind, and a bias worth 4.5 world units.
      shadow.camera.left = -SHADOW_LEGACY.box
      shadow.camera.right = SHADOW_LEGACY.box
      shadow.camera.top = SHADOW_LEGACY.box
      shadow.camera.bottom = -SHADOW_LEGACY.box
      shadow.camera.far = SHADOW_LEGACY.far
      shadow.bias = SHADOW_LEGACY.bias
    } else {
      // Depth range hugged around the box instead of 0.5..3000: the bias is
      // a fraction of this range, so a tight range IS a small bias. The box
      // itself is fitted per camera in aimShadowRig(). All in shadowRig.ts.
      shadow.camera.near = this.sunDistance - SHADOW_DEPTH_HALF
      shadow.camera.far = this.sunDistance + SHADOW_DEPTH_HALF
      shadow.bias = SHADOW_BIAS
      shadow.normalBias = SHADOW_NORMAL_BIAS
      // Before any shadow-receiving program exists: this light is the first
      // thing in the scene that could make three compile one.
      if (!installShadowEdgeFade(THREE.ShaderChunk) && import.meta.env?.DEV) {
        console.warn('[shadowRig] three cambió shadowmap_pars_fragment: el fundido de borde no se ha instalado (la caja de sombra acaba en un corte duro).')
      }
    }
    if (GFX.shadowStride > 1) {
      // Opt-in cadence: the map is only redrawn when update() asks for it.
      // Primed so the very first render — which happens before any update —
      // still builds a map instead of sampling a missing one.
      shadow.autoUpdate = false
      shadow.needsUpdate = true
    }
    scene.add(this.sunLight)
    scene.add(this.sunLight.target)

    if (GFX.lightLegacy) {
      this.moonLight = new THREE.DirectionalLight(0x8fa0ff, 0)
      scene.add(this.moonLight)
      scene.add(this.moonLight.target)
    } else {
      // One directional for the whole day, fixed from the constructor on:
      // the light census (NUM_DIR_LIGHTS) is part of every lit program's key,
      // so it must never change at run time — the warm-up links exactly this.
      this.moonLight = this.sunLight
    }

    this.ambient = new THREE.HemisphereLight(0x88aaff, 0x201510, 0.5)
    scene.add(this.ambient)

    const skyGeo = new THREE.SphereGeometry(4000, 32, 24)
    const skyMat = new THREE.ShaderMaterial({
      uniforms: {
        topColor: { value: new THREE.Color(0x3f7fe0) },
        midColor: { value: new THREE.Color(0x7fb2ef) },
        bottomColor: { value: new THREE.Color(0xbfe3ff) },
        sunDir: { value: new THREE.Vector3(0, 1, 0) },
        glowColor: { value: new THREE.Color(0xfff3da) },
        glowStrength: { value: 0 },
        // Shared with every fogged material (atmosphere.ts): written once per frame by Game.
        uAtmo: ATMO_UNIFORMS.uAtmo,
        uAtmoSunDir: ATMO_UNIFORMS.uAtmoSunDir,
        uAtmoSunTint: ATMO_UNIFORMS.uAtmoSunTint,
        uAtmoHorizon: ATMO_UNIFORMS.uAtmoHorizon,
        // 0 under ?air=legacy: the band keeps its own keyframe colour (the
        // colour-space fix above stays either way).
        uHorizonBand: { value: GFX.air === 'legacy' ? 0 : 1 },
      },
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    })
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat)
    // The depth trick above keeps the FRAGMENTS inside the far plane, but
    // three would still frustum-cull the whole mesh by its bounding sphere
    // before the shader ever runs — opt it out.
    this.skyMesh.frustumCulled = false
    // Follows the camera every frame, so its world matrix is not world data.
    this.skyMesh.userData.dynamic = true
    // LAST of the opaques (see OPAQUE_ORDER). It writes no depth and sits at
    // the far plane, so after everything else it only shades the pixels that
    // nothing claimed — ordered by material id it was drawn before the ground
    // and the track, i.e. full-screen, and then mostly painted over.
    this.skyMesh.renderOrder = OPAQUE_ORDER.sky
    scene.add(this.skyMesh)

    this.sunSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: makeSunTexture(), color: 0xffffff, transparent: true, depthWrite: false, fog: false }),
    )
    behindMountains(this.sunSprite.material)
    this.sunSprite.scale.setScalar(260)
    // Sun and moon are repositioned every frame from the clock, so they are
    // not world layout. The fingerprint's traversal skips Sprites anyway;
    // marking them says so ON PURPOSE, instead of leaving them excluded by
    // an accident of which classes the walk happens to recognise.
    this.sunSprite.userData.dynamic = true
    scene.add(this.sunSprite)

    this.moonSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: makeMoonTexture(), color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, fog: false }),
    )
    behindMountains(this.moonSprite.material)
    this.moonSprite.scale.setScalar(110)
    this.moonSprite.userData.dynamic = true
    scene.add(this.moonSprite)

    // Two layers: a dense field of fine stars plus a sparse handful of
    // brighter ones — reads as a real night sky instead of oversized dots.
    const makeStarLayer = (count: number, size: number) => {
      const geo = new THREE.BufferGeometry()
      const positions = new Float32Array(count * 3)
      for (let i = 0; i < count; i++) {
        const r = 1800 + skyRnd() * 1500
        const theta = skyRnd() * Math.PI * 2
        const phi = Math.acos(THREE.MathUtils.lerp(0.05, 0.95, skyRnd()))
        positions[i * 3] = r * Math.sin(phi) * Math.cos(theta)
        positions[i * 3 + 1] = Math.abs(r * Math.cos(phi)) + 100
        positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta)
      }
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      const mat = new THREE.PointsMaterial({
        color: 0xffffff,
        // Larger on a dense screen, or fine stars vanish on a phone. This is
        // an ON-SCREEN size: three multiplies it by the renderer's own pixel
        // ratio on top, so it takes the certified scale and deliberately NOT
        // the session's render ratio — following that would shrink the whole
        // night sky by a quarter in 'low' quality (see screenPixelScale).
        size: size * screenPixelScale(),
        sizeAttenuation: false,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false,
      })
      behindMountains(mat)
      return new THREE.Points(geo, mat)
    }
    this.stars = makeStarLayer(2600, 1.5)
    this.starsMaterial = this.stars.material as THREE.PointsMaterial
    this.starsBright = makeStarLayer(420, 2.4)
    this.starsBrightMaterial = this.starsBright.material as THREE.PointsMaterial
    // Named apart: both layers are plain BufferGeometry point clouds, so the
    // geometry-derived fallback would fold the two into one bucket and hide
    // which of them moved.
    scene.add(tagGroup(this.stars, 'stars-faint'), tagGroup(this.starsBright, 'stars-bright'))

    scene.fog = new THREE.Fog(0xcfe8ff, 200, 1500)
  }

  /**
   * 0..1 — how far on the lamps, the windows and the kit glow are. Ahead of
   * nightFactor in the evening only (sunPath.lampFactorAt), so a sunset
   * frame shows the first lights and a morning one none. Equal to
   * nightFactor under ?hours=legacy and ?light=legacy.
   */
  get lampFactor(): number {
    return HOURS_LEGACY ? nightFactorAt(this.timeOfDay) : lampFactorAt(this.timeOfDay)
  }

  /** 0..1 — morning ground mist at this hour (atmosphere.morningMist); 0 under ?hours=legacy and ?light=legacy. */
  get morningMist(): number {
    return HOURS_LEGACY ? 0 : morningMist(this.timeOfDay)
  }

  /**
   * 0..1 — how much the sunset owns the colour of the air: in from 16:36,
   * whole from 17:24 to 18:36, out by 19:00 as the blue hour takes over.
   * Game lets the districts' daytime fog and sun tints give way to it.
   * 0 under ?hours=legacy and ?light=legacy.
   */
  get sunsetAir(): number {
    if (HOURS_LEGACY) return 0
    const h = this.timeOfDay
    return THREE.MathUtils.smoothstep(h, SUNSET_AIR_HOURS[0], SUNSET_AIR_HOURS[1]) * (1 - THREE.MathUtils.smoothstep(h, SUNSET_AIR_HOURS[2], SUNSET_AIR_HOURS[3]))
  }

  get nightFactor(): number {
    // 0 = broad daylight, 1 = full night. Derived from the CLOCK's sun
    // elevation for a smooth twilight band — the 0.2.3 formula, now living in
    // sunPath.ts where test/sunPath.test.ts pins it hour by hour. The light's
    // own path (lower, turning) never feeds this.
    return nightFactorAt(this.timeOfDay)
  }

  /** Current sky color at the horizon — lets scenery (Fuji, clouds) tint itself to sit naturally against the sky. Do not mutate. */
  get horizonColor(): THREE.Color {
    return this.currentKf.skyBottom
  }

  /** The sun's colour from the keyframes (and the weather) this frame, before any district tint. Do not mutate. */
  get sunColor(): THREE.Color {
    return this.currentKf.sunColor
  }

  get phase(): DayPhase {
    return this.currentKf.phase
  }

  private sunElevationDeg(): number {
    return clockElevationDeg(this.timeOfDay)
  }

  /**
   * Lightning bookkeeping: decay the current flash, run the countdown to the
   * next strike, and fire the thunder callback with the delay its distance
   * implies. Strength doubles as distance — a weak flash is a far one, so it
   * gets a late, long rumble; a strong one cracks almost immediately.
   */
  private updateLightning(dt: number) {
    this.flash = Math.max(0, this.flash - dt * (5 + this.flash * 6))
    if (this.reflashIn > 0) {
      this.reflashIn -= dt
      if (this.reflashIn <= 0) {
        this.flash = Math.max(this.flash, this.reflashAmount)
        this.reflashIn = -1
      }
    }
    if (!this.stormy) {
      this.strikeTimer = 4 + Math.random() * 6
      return
    }
    this.strikeTimer -= dt
    if (this.strikeTimer > 0) return
    this.strikeTimer = 5 + Math.random() * 12
    const strength = 0.3 + Math.random() * 0.7
    this.flash = strength
    this.reflashIn = 0.09 + Math.random() * 0.13
    this.reflashAmount = strength * (0.45 + Math.random() * 0.4)
    this.onLightning?.(0.4 + (1 - strength) * 6, strength)
  }

  /**
   * `cameraMode` and `forward` only steer the SHADOW box (which camera it is
   * fitted for, and which way is "ahead" from the cab); everything else that
   * follows the viewer keeps following `focusPoint` itself.
   */
  update(dt: number, focusPoint = new THREE.Vector3(), cameraMode: CameraMode = 'exterior', forward: THREE.Vector3 | null = null, skyRate = 1) {
    // Cloud cover and lightning use elapsed play time, even at a fixed hour.
    if (!this.paused) {
      this.timeOfDay = advanceSky(this.timeOfDay, dt, skyRate)
    }
    // Blend once per frame; getters (horizonColor, phase) serve from this cache.
    const kf = lerpKeyframes(this.timeOfDay)
    this.currentKf = kf

    // The season's sky (seasonLook.ts): spring's haze, summer's deeper blue.
    // On top of the blend, never in the table — the rows are the hours', and
    // kf is a fresh per-frame blend, so grading it corrupts nothing. Weighted
    // by daylight so dawn, dusk and night are the keyframes' own. The horizon
    // band and the fog take the same grade: the dome's low band IS the fog.
    const seasonSky = skyGrade(this.season, SEASONS_LEGACY)
    const skyW = skyGradeWeight(this.sunElevationDeg())
    if (skyW > 0) {
      gradeBand(kf.skyTop, seasonSky.top, skyW)
      gradeBand(kf.skyMid, seasonSky.mid, skyW)
      gradeBand(kf.skyBottom, seasonSky.low, skyW)
      gradeBand(kf.fogColor, seasonSky.low, skyW)
    }

    // Weather sits on top of the hour: overcast eases in/out over a couple
    // of seconds and flattens light, sky and fog toward gray. kf is a fresh
    // per-frame blend, so mutating it here never corrupts the keyframes.
    this.overcast += (this.overcastGoal - this.overcast) * Math.min(1, dt * 0.9)
    const o = this.overcast
    if (o > 0.001) {
      // How bright the flat gray lid should be right now, from the sun's
      // unmodified strength: luminous pearl at noon, charcoal at night.
      // Snow on the ground bounces light back INTO the cloud lid — a snowy
      // overcast day is famously bright — so the albedo lifts the gray a
      // step and keeps winter from reading as dusk under cloud.
      const dayLevel = (THREE.MathUtils.clamp(kf.sunIntensity / SUN_NOON, 0, 1) * 0.72 + 0.05) * (1 + 0.16 * this.snowAlbedo)
      overcastTint(kf.skyTop, o, dayLevel * 0.82)
      // The dome that lights the shadows closes to the same pearl.
      overcastTint(kf.hemiSky!, o, dayLevel * 0.9)
      overcastTint(kf.skyMid, o, dayLevel * 0.94)
      overcastTint(kf.skyBottom, o, dayLevel)
      overcastTint(kf.fogColor, o, dayLevel * 0.96)
      overcastTint(kf.sunColor, o * 0.7, dayLevel)
      kf.sunIntensity *= 1 - 0.62 * o
      // Diffuse skylight actually RISES a touch under cloud relative to the
      // lost direct sun — this is what keeps an overcast noon bright. Snow
      // multiplies the effect: ground and lid bounce the light between them.
      kf.ambientIntensity *= 1 + (0.22 + 0.34 * this.snowAlbedo) * o * THREE.MathUtils.clamp(kf.sunIntensity, 0, 1)
      kf.fogNear *= 1 - 0.52 * o
      kf.fogFar *= 1 - 0.38 * o
    }

    // Lightning rides on top of everything: the cloud lid itself becomes the
    // light source for a few frames, so sky, fog and ambient all jump
    // together (a directional flash would cast impossible hard shadows).
    if (dt > 0) this.updateLightning(dt)
    if (this.flash > 0.001) {
      const f = Math.min(1, this.flash)
      kf.skyTop.lerp(FLASH_COLOR, f * 0.5)
      // The flash IS ambient light: the lid lights every face at once.
      kf.hemiSky!.lerp(FLASH_COLOR, f * 0.5)
      kf.skyMid.lerp(FLASH_COLOR, f * 0.62)
      kf.skyBottom.lerp(FLASH_COLOR, f * 0.7)
      kf.fogColor.lerp(FLASH_COLOR, f * 0.55)
      kf.ambientIntensity += f * 1.5
    }

    // The CLOCK's elevation: nightFactor, the castShadow cut and the sprite
    // fades keep reading it, exactly as in 0.2.3.
    const elevationDeg = this.sunElevationDeg()
    // A storm asks for MORE than a full lid (see overcastTarget), so the
    // complement is clamped before anything multiplies by it — a negative
    // opacity paints stars back in.
    const clearAmount = Math.max(0, 1 - o)
    // The LIGHT's direction (sunPath.ts): a real 35°N path, apart from the clock.
    const legacy = GFX.lightLegacy
    const maxEl = SUN_CULMINATION_DEG[this.season] ?? SUN_CULMINATION_DEG.spring
    const sunDir = SUN_DIR_SCRATCH
    if (legacy) legacyLightDirection(this.timeOfDay, sunDir)
    else lightDirection(this.timeOfDay, maxEl, sunDir)
    const lightEl = legacy ? elevationDeg : lightElevationDeg(this.timeOfDay, maxEl)
    this.lightElevationDeg = lightEl
    this.sunDirection.copy(sunDir)
    const moonDir = MOON_DIR_SCRATCH.copy(sunDir).negate()

    // One directional, sun by day and moon by night. The hand-over passes
    // through intensity 0 (sunPath.SUN_RELAY_DEG), and that is where the
    // direction flips, so the swap itself is never on screen.
    const sunW = legacy ? 1 : sunWeight(lightEl)
    const moonW = legacy ? 0 : moonWeight(lightEl)
    const keyDir = moonW > 0 ? moonDir : sunDir
    if (GFX.shadowLegacy) {
      this.shadowCenter.copy(focusPoint)
    } else {
      this.aimShadowRig(keyDir, focusPoint, cameraMode === 'cab' ? 'cab' : 'wide', forward, elevationDeg, o)
    }
    this.sunLight.target.position.copy(this.shadowCenter)
    this.sunLight.position.copy(this.shadowCenter).addScaledVector(keyDir, this.sunDistance)
    this.sunLight.target.updateMatrixWorld()
    if (moonW > 0) {
      this.sunLight.color.copy(MOON_COLOR)
      this.sunLight.intensity = this.nightFactor * MOON_INTENSITY * moonW
    } else {
      this.sunLight.color.copy(kf.sunColor)
      this.sunLight.intensity = kf.sunIntensity * sunW
    }
    // Hard shadows die under a closed sky — everything goes soft-lit.
    // And in 'low' quality they never exist: gated HERE, on the light, so no
    // shadow variant of any program is ever linked and `shadowPass` in the
    // PerfLog keeps meaning "a shadow pass was rendered".
    this.sunLight.castShadow = QUALITY.shadows && elevationDeg > -2 && o < 0.55
    this.shadowPassThisFrame = this.sunLight.castShadow
    if (GFX.shadowStride > 1) {
      this.shadowPassThisFrame = shadowRefreshDue(
        this.shadowCadence,
        GFX.shadowStride,
        cameraMode === 'cab' ? 'cab' : 'wide',
        this.sunLight.castShadow,
        this.shadowCenter,
      )
      this.sunLight.shadow.needsUpdate = this.shadowPassThisFrame
    }

    if (legacy) {
      this.moonLight.target.position.copy(focusPoint)
      this.moonLight.position.copy(focusPoint).addScaledVector(moonDir, this.sunDistance)
      this.moonLight.target.updateMatrixWorld()
      this.moonLight.intensity = this.nightFactor * 0.25

      this.ambient.color.copy(kf.skyTop)
      // Ground bounce follows daylight so canopy/roof undersides aren't pure
      // black at noon but still go dark at night.
      this.ambient.groundColor.set(0x352f28).multiplyScalar(THREE.MathUtils.clamp(kf.sunIntensity, 0.25, 1))
      this.ambient.intensity = kf.ambientIntensity
      DAY_TINT_UNIFORM.value.setRGB(1, 1, 1)
    } else {
      this.ambient.color.copy(kf.hemiSky!)
      this.ambient.intensity = kf.ambientIntensity
      // Bounce: a share of what the sun puts on flat ground, coloured by the
      // ground (snow sends back nearly white). Divided by the hemisphere's
      // own intensity because three multiplies groundColor by it.
      const onGround = kf.sunIntensity * sunW * Math.max(0, sunDir.y) * BOUNCE_K / Math.max(0.05, kf.ambientIntensity)
      this.ambient.groundColor
        .copy(BOUNCE_ALBEDO)
        .lerp(BOUNCE_ALBEDO_SNOW, this.snowAlbedo)
        .multiply(kf.sunColor)
        .multiplyScalar(onGround)
        .add(BOUNCE_FLOOR)
      this.writeDayTint(kf, sunW, sunDir.y)
      this.scene.environmentIntensity = THREE.MathUtils.lerp(ENV_NIGHT, ENV_DAY, THREE.MathUtils.smoothstep(lightEl, ENV_DAY_FROM_DEG[0], ENV_DAY_FROM_DEG[1]))
    }

    const mat = this.skyMesh.material as THREE.ShaderMaterial
    mat.uniforms.topColor.value.copy(kf.skyTop)
    mat.uniforms.midColor.value.copy(kf.skyMid)
    if (GFX.polish) kf.skyMid.getRGB(GLASS_SKY.value)
    mat.uniforms.bottomColor.value.copy(kf.skyBottom)
    mat.uniforms.sunDir.value.copy(sunDir)
    mat.uniforms.glowColor.value.copy(kf.sunColor)
    // Halo strongest when the sun rides low with real intensity behind it —
    // sunrise/sunset blaze, gentle by day, none at night.
    const lowSun = 1 - THREE.MathUtils.clamp(Math.abs(elevationDeg) / 28, 0, 1)
    // On 0.2.3's scale whatever the table: the halo is the sky's (LUZ-3/4), not the light's.
    const haloSun = kf.sunIntensity * (SUN_NOON_LEGACY / SUN_NOON)
    mat.uniforms.glowStrength.value = THREE.MathUtils.clamp(haloSun, 0, 1.6) * (0.22 + lowSun * 0.55) * (1 - 0.85 * o)

    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.copy(kf.fogColor)
      this.scene.fog.near = kf.fogNear
      this.scene.fog.far = kf.fogFar
    }

    this.sunSprite.position.copy(focusPoint).addScaledVector(sunDir, 1900)
    this.sunSprite.visible = elevationDeg > -8
    const sunMat = this.sunSprite.material as THREE.SpriteMaterial
    sunMat.opacity = THREE.MathUtils.clamp((elevationDeg + 8) / 14, 0, 1) * clearAmount

    this.moonSprite.position.copy(focusPoint).addScaledVector(moonDir, 1900)
    this.moonSprite.visible = elevationDeg < 8
    const moonMat = this.moonSprite.material as THREE.SpriteMaterial
    moonMat.opacity = THREE.MathUtils.clamp((-elevationDeg + 8) / 14, 0, 1) * 0.9 * clearAmount

    // A closed sky hides the stars long before it hides the city glow.
    // Stars come out with the dark, not with the clock. nightFactor is
    // already 1 a quarter of an hour after sunset, so tied to it alone the
    // whole field burned at full strength through the blue hour — three
    // thousand white dots on a bright blue sky read as snowfall. They follow
    // the sky's own darkness instead (linear luma of the mid band): the
    // handful of bright ones lead, the fine field waits for a sky that can
    // carry it. At deep night the fine field sits a little under the bright
    // handful (0.55 against 0.95): at one strength they were a second snowfall.
    const sky = this.currentKf.skyMid
    const skyLuma = 0.2126 * sky.r + 0.7152 * sky.g + 0.0722 * sky.b
    const nf = this.nightFactor
    this.starsMaterial.opacity = nf * (1 - THREE.MathUtils.smoothstep(skyLuma, 0.012, 0.06)) * 0.55 * clearAmount
    this.starsBrightMaterial.opacity = nf * (1 - THREE.MathUtils.smoothstep(skyLuma, 0.03, 0.1)) * 0.95 * clearAmount
    // By day they are drawn at zero opacity — 3,020 points and two draws for
    // nothing. Toggling `visible` re-keys no program (and warmup.ts compiles
    // hidden objects anyway); the world hash walks the graph, not `.visible`.
    this.stars.visible = this.starsMaterial.opacity > 0.01
    this.starsBright.visible = this.starsBrightMaterial.opacity > 0.01
    this.stars.position.copy(focusPoint)
    this.starsBright.position.copy(focusPoint)
    // Sky dome follows the cab so its gradient (and margins against distant
    // landmarks) stay consistent all around the enlarged loop.
    this.skyMesh.position.copy(focusPoint)
  }

  /**
   * Hue of what lights an unlit card right now (sun on its upward face +
   * the dome), relative to a clear spring noon, leaned DAY_TINT_STRENGTH of
   * the way. Luminance is normalised out: brightness stays uNight's job.
   */
  private writeDayTint(kf: Keyframe, sunW: number, sunY: number) {
    const sky = kf.hemiSky!
    const c = cardLight(kf.sunColor, kf.sunIntensity * sunW, sunY, sky, kf.ambientIntensity, DAY_TINT_SCRATCH)
    const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
    const out = DAY_TINT_UNIFORM.value
    const domeLum = (0.2126 * sky.r + 0.7152 * sky.g + 0.0722 * sky.b) * kf.ambientIntensity
    const k = DAY_TINT_STRENGTH * THREE.MathUtils.smoothstep(domeLum, DAY_TINT_FADE[0], DAY_TINT_FADE[1])
    if (!(lum > 1e-5) || k <= 0) {
      out.setRGB(1, 1, 1)
      return
    }
    out.setRGB(
      THREE.MathUtils.clamp(1 + (c.r / lum / DAY_TINT_NOON.r - 1) * k, 0.6, 1.4),
      THREE.MathUtils.clamp(1 + (c.g / lum / DAY_TINT_NOON.g - 1) * k, 0.6, 1.4),
      THREE.MathUtils.clamp(1 + (c.b / lum / DAY_TINT_NOON.b - 1) * k, 0.6, 1.4),
    )
  }


  /**
   * Fits and places the shadow box for this frame (see shadowRig.ts for the
   * why of every number). Leaves the box centre in `shadowCenter`; the caller
   * hangs the light and its target off it, so the light's DIRECTION — what
   * the materials shade with — is exactly `sunDir` whatever the snap did.
   *
   * `elevationDeg` is the clock's elevation, the one the castShadow cut reads;
   * the softness reads the light's own direction instead, so the two stay
   * right when the light's path is decoupled from the clock.
   */
  private aimShadowRig(sunDir: THREE.Vector3, focusPoint: THREE.Vector3, view: ShadowView, forward: THREE.Vector3 | null, elevationDeg: number, overcast: number) {
    const shadow = this.sunLight.shadow
    if (view !== this.shadowView) {
      // Camera change: refit the box. Projection only — uniforms, no program.
      this.shadowView = view
      const half = shadowBoxHalf(view)
      shadow.camera.left = -half
      shadow.camera.right = half
      shadow.camera.top = half
      shadow.camera.bottom = -half
      shadow.camera.updateProjectionMatrix()
    }
    const focus = SHADOW_FOCUS_SCRATCH.copy(focusPoint)
    // From the cab everything on screen is ahead of the eye.
    if (view === 'cab' && forward) focus.addScaledVector(forward, SHADOW_CAB_LEAD)
    shadowAxes(sunDir, SHADOW_RIGHT_SCRATCH, SHADOW_UP_SCRATCH)
    // shadowCenter is both the anchor (last frame's centre) and the result.
    snapShadowCenter(focus, this.shadowCenter, SHADOW_RIGHT_SCRATCH, SHADOW_UP_SCRATCH, shadowSnapStep(view), this.shadowCenter)
    // three re-derives the shadow camera's basis with lookAt() on every
    // redraw; handing it OUR up makes its right/up the axes we just snapped
    // along, including at the zenith where world-up would be degenerate.
    shadow.camera.up.copy(SHADOW_UP_SCRATCH)
    shadow.intensity = shadowIntensityFor(elevationDeg, overcast)
    shadow.radius = shadowRadiusFor(THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(sunDir.y, -1, 1))))
  }
}
