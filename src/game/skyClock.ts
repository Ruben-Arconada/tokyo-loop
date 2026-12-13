import { readPref, writePref } from '../storage.ts'

// One game day lasts 26m40s at the journey pace, 8m at the original pace
// or 2m at the accelerated pace. The train and its timetable use real dt.
export type SkyPace = 0.3 | 1 | 4
export const SKY_CLOCK_KEY = 'yamanote-sky-clock'
export const JOURNEY_PACE = 0.3
export const isSkyPace = (value: unknown): value is SkyPace => value === 0.3 || value === 1 || value === 4

export function advanceSky(hour: number, dt: number, rate: number): number {
  return (hour + (dt * rate * 24) / 480) % 24
}

export function readSkyClock(canonical: boolean): { pace: SkyPace; fixed: number | null } {
  if (canonical) return { pace: 1, fixed: null }
  let saved: { pace?: unknown; fixed?: unknown } | null = null
  try { saved = JSON.parse(readPref(SKY_CLOCK_KEY, 'null')) } catch { /* use defaults */ }
  const fixed = saved?.fixed
  return {
    pace: isSkyPace(saved?.pace) ? saved.pace : JOURNEY_PACE,
    fixed: typeof fixed === 'number' && fixed >= 0 && fixed < 24 ? fixed : null,
  }
}

export function saveSkyClock(pace: SkyPace, fixed: number | null): void {
  writePref(SKY_CLOCK_KEY, JSON.stringify({ pace, fixed }))
}
