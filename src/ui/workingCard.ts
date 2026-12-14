import { STATIONS } from '../data/stations.ts'
import { t } from '../i18n/index.ts'

/** The lesson follows the chosen origin, even across the end of the loop.
 * The three-stop precision challenge in the passport has its own fixed route. */
export function lessonRoute(origin: number, name: (s: typeof STATIONS[number]) => string) {
  const at = (n: number) => name(STATIONS[(origin + n) % STATIONS.length])
  return t('start.route', { origin: at(0), first: at(1), second: at(2), third: at(3) })
}

export function boardingEntry(boarded: number, alighted: number) {
  return [
    boarded > 0 ? t('hud.gotOn', { n: boarded }) : '',
    alighted > 0 ? t('hud.gotOff', { n: alighted }) : '',
  ].filter(Boolean).join(' · ') || t('transfer.none')
}

// The completed alignment, at rest. The two halves in the world are at
// different depths. This little printed diagram never tracks the train.
export const printedDiamond = `<svg class="print-diamond" aria-hidden="true" viewBox="0 0 100 100">
  <path d="M50 2 98 50 50 98 2 50Z" fill="#fff3cf" stroke="#262921" stroke-width="4"/>
  <path d="M50 11 89 50 50 89 11 50Z" fill="#24271f"/>
  <path d="M50 19V81" stroke="#ed6138" stroke-width="10"/>
  <path d="M9 50H91" stroke="#fff3cf" stroke-width="3"/>
</svg>`
