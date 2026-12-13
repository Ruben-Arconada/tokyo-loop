import { readEnumPref, writePref } from '../storage.ts'

export const CINEMA_MODES = ['auto', 'manual', 'off'] as const
export type CinemaMode = (typeof CINEMA_MODES)[number]

const KEY = 'yamanote-cinema'
// The choice still lasts for this trip if the WebView blocks storage.
let current = readEnumPref<CinemaMode>(KEY, CINEMA_MODES, 'auto')

export function getCinemaMode(): CinemaMode {
  return current
}

export function setCinemaMode(mode: CinemaMode): void {
  if (!CINEMA_MODES.includes(mode)) return
  current = mode
  writePref(KEY, mode)
}
