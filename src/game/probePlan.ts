/**
 * The A/B probe's driving schedule: which station and which world (ring whole
 * or sectorised) each leg gets.
 *
 * This is a pure function in its own module because the first real run on the
 * phone (2026-07-30) was worthless as an A/B: legs picked BOTH the station and
 * the condition from `leg % 2`, so every sectors:off leg climbed to Kiyomizu
 * (~34 s, 485k triangles in view) and every sectors:on leg ran to Fushimi
 * Inari (~17 s, 178k). The two rows of the log compared two different rides,
 * not two worlds — the confound was invisible in the code and obvious in the
 * data.
 *
 * The cure is counterbalancing. Stations still alternate every leg (the old
 * protocol's rule: the destination roll must rebuild each jump). The condition
 * runs ABBA — off, on, on, off — so that over any four legs each station is
 * driven under each condition exactly once, and a linear drift (this phone
 * throttles as it heats) folds equally into both conditions.
 */
export interface ProbeLeg {
  /** Index into the probe's station list. */
  stationSlot: number
  sectorsOn: boolean
}

export function probeLegPlan(leg: number, stationCount: number): ProbeLeg {
  return {
    stationSlot: leg % stationCount,
    // 0,1,1,0 repeating: the (leg+1)>>1 pairs legs as (0), (1,2), (3,4), …
    // and alternating the PAIRS gives ABBA.
    sectorsOn: ((leg + 1) >> 1) % 2 === 1,
  }
}

export type GraphicsProbeSegment =
  | 'control:nishiki:first-half'
  | 'green:nara:first-half'
  | 'control:nishiki:second-half'
  | 'green:nara:second-half'

/**
 * Splits the long cabin run into two equal thermal windows. The names describe
 * time order only: whether the second half is actually hotter is what the
 * physical phone test must establish.
 */
export function graphicsProbeSegment(leg: number, totalLegs: number, stationSlot: number): GraphicsProbeSegment {
  const place = stationSlot === 0 ? 'control:nishiki' : 'green:nara'
  const thermalWindow = leg < totalLegs / 2 ? 'first-half' : 'second-half'
  return `${place}:${thermalWindow}`
}

// ————————————————————————————————————————————————————————————————
// The noon probe (WP-02 of the 0.2.4 release candidate).
//
// Both existing probes run under a closed sky, so neither has ever paid for
// the sun's shadow pass on a phone. The case the graphics pass makes worse —
// clear spring noon, the pass on every frame — has only ever been measured on
// a desktop. This schedule drives it in the cab with the clock stopped,
// through three kinds of place, and keeps them apart in the log.
// ————————————————————————————————————————————————————————————————

/**
 * The fixed world the noon run is driven under. Spring because it is the
 * canonical season (the hash and every baseline pose use it); 13:00 because
 * that is the hour of the acta's midday poses, with the sun high enough to
 * cast on every frame. The clock is stopped for the whole run (see
 * Game.startProbe): the day lasts eight minutes, longer than the run.
 */
export const NOON_PROBE_SCENE = Object.freeze({
  hour: 13,
  season: 'spring',
  weather: 'clear',
} as const)

export type NoonProbePlace = 'tunnel' | 'urban' | 'quiet'

/**
 * Which station each place drives TOWARDS. `tunnel` is the Dōtonbori→Otaru
 * stretch: the line dives under the city between those two stations (see
 * Track.ts), and the leg lands behind the entry portal so it drives in,
 * through and out. `urban` is the Nagoya tower approach, the heaviest daytime
 * scene of the base table; `quiet` is Takayama, a low-roofed mountain town —
 * the control that tells a cost of the city apart from a cost of the sun.
 */
export const NOON_PROBE_ROUTE: Readonly<Record<NoonProbePlace, string>> = Object.freeze({
  tunnel: 'otaru',
  urban: 'nagoya',
  quiet: 'takayama',
})

/** Slot order of `noonProbeLeg().slot`. */
export const NOON_PROBE_PLACES: readonly NoonProbePlace[] = Object.freeze(['tunnel', 'urban', 'quiet'] as const)

/**
 * Units before Otaru where a tunnel leg lands. The ordinary landing (Otaru's
 * announcement threshold + 40 = 490) is already INSIDE the tunnel, whose
 * cover runs from ~550 to ~140 units before Otaru, and the leg ends 5 s after
 * the announcement — so it would never see either portal, and the run would
 * never cross the light change it exists to measure. 600 is ~50 units of open
 * trench before the entry portal and ~90 past Dōtonbori's marker; the test
 * builds the real Track and checks both portals fall on this leg.
 */
export const NOON_TUNNEL_LANDING_UNITS = 600

/**
 * Seconds a tunnel leg keeps driving after it leaves the exit portal: the
 * frames where the open sky, the fog and the shadow pass come back are what
 * this leg is for, so they must be inside it and not in a teleport's seam.
 */
export const NOON_PORTAL_LINGER_SECONDS = 2

/**
 * 24 legs = 8 per place, 4 per place in each thermal half (the acta asks for
 * at least four through the tunnel). Same length as the 0.2.3 graphics probe,
 * so both runs cross the six-minute point where the reference iPhone used to
 * throttle.
 */
export const NOON_PROBE_LEGS = 24

export interface NoonProbeLeg {
  /** Index into NOON_PROBE_PLACES. */
  slot: number
  place: NoonProbePlace
}

/**
 * A Latin-square rotation over the three places — ABC, BCA, CAB, ABC… —
 * instead of plain ABC. Plain rotation puts the tunnel first in every triple,
 * so over a half it would run on average two legs earlier (cooler) than the
 * quiet town; shifting the starting place every triple brings the three mean
 * positions within half a leg of each other. Every transition still changes
 * station, so the destination roll rebuilds on every jump (the rule of the
 * original probe).
 */
export function noonProbeLeg(leg: number): NoonProbeLeg {
  const slot = (leg + Math.floor(leg / 3)) % 3
  return { slot, place: NOON_PROBE_PLACES[slot] }
}

export type NoonProbeSegment = `${NoonProbePlace}:${string}:${'first-half' | 'second-half'}`

/** Six rows, place × thermal half, named like the 0.2.3 probe's four. */
export function noonProbeSegment(leg: number, totalLegs: number, place: NoonProbePlace): NoonProbeSegment {
  const where = place === 'tunnel' ? 'dotonbori-otaru' : NOON_PROBE_ROUTE[place]
  const thermalWindow = leg < totalLegs / 2 ? 'first-half' : 'second-half'
  return `${place}:${where}:${thermalWindow}`
}
