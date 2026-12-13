// ————————————————————————————————————————————————————————————————
// How long the expensive one-off builders took on THIS device, in every
// build (production included): the cab's window bake, the urban fabric, the
// groves, the far range and — since the fourth train — the lineside strip and
// the parcels' occupancy pass, the two new builders that overran their own
// budgets on the desktop (73 ms against 40, ~290 ms inside the warm-up).
// `facStatic` (fifth train) is the facade's per-building answer, computed once
// per pool — some of it after the first frame — and added up (addBuildMs);
// `street` is the same train's pass over the built world for the 袖看板 and
// the people of the pavements (Game.buildStreetNight: the fronts read back,
// the obstacle grid, the signs, the spots) — null with both fuses off.
// The acceptance panel's second batch found that
// only the cab bake was timed, and only in DEV (`data-cab0212`), so the
// iPhone probe would come back without the one number that says whether
// the release candidate costs a phone more at start-up.
//
// Each builder is timed ONCE, around its own call, with performance.now();
// nothing here runs per frame. PerfLog copies the snapshot into the header
// of every log it exports (`buildMs`).
// ————————————————————————————————————————————————————————————————

/** The builders the header reports, in this order. */
export const BUILD_KEYS = ['cabBake', 'fabric', 'groves', 'ridge', 'nearRow', 'parcels', 'facStatic', 'street'] as const
export type BuildKey = (typeof BUILD_KEYS)[number]

/** Milliseconds per builder; null = not built in this page (yet). */
export type BuildTimes = Record<BuildKey, number | null>

const times: BuildTimes = { cabBake: null, fabric: null, groves: null, ridge: null, nearRow: null, parcels: null, facStatic: null, street: null }

const round = (ms: number) => Math.round(ms * 100) / 100

/** Records a builder's time (ms). Each builder runs once per page; a second record replaces the first (the latest build is the one on screen). */
export function recordBuildMs(key: BuildKey, ms: number) {
  times[key] = round(ms)
}

/** Adds to a builder's time: for one that runs in several parts (the parcels' occupancy, once per terrain material). */
export function addBuildMs(key: BuildKey, ms: number) {
  times[key] = round((times[key] ?? 0) + ms)
}

/** Runs `fn` and records how long it took under `key`. */
export function timeBuild<T>(key: BuildKey, fn: () => T): T {
  const t0 = performance.now()
  try {
    return fn()
  } finally {
    recordBuildMs(key, performance.now() - t0)
  }
}

/** A copy of what was recorded, for the PerfLog header. */
export function buildTimes(): BuildTimes {
  return { ...times }
}

/** Tests only: forget everything recorded. */
export function resetBuildTimes() {
  for (const k of BUILD_KEYS) times[k] = null
}
