import { t } from '../i18n/index.ts'
import type { DoorPhase } from './doorButton.ts'

// Three dies on the same key. The existing door phase selects the one that
// lights up. No font glyphs, animation loop or extra touch target.
export const doorSign = `<svg class="door-sign" viewBox="0 0 24 24" width="22" height="22"
    aria-hidden="true" focusable="false" fill="currentColor">
  <path class="door-out" d="M1 12 7 6v4h3v4H7v4ZM23 12l-6-6v4h-3v4h3v4ZM11 3h2v18h-2Z"/>
  <g class="door-hourglass">
    <path d="M4 3h16M4 21h16M6 4v3q0 2 5 5-5 3-5 5v3M18 4v3q0 2-5 5 5 3 5 5v3"
      stroke="currentColor" stroke-width="2.3" stroke-linecap="round" fill="none"/>
    <path d="M7 7h10l-5 4ZM7 20l5-5 5 5Z"/>
  </g>
  <path class="door-in" d="M1 6l6 6-6 6ZM23 6l-6 6 6 6ZM8 3h3v18H8ZM13 3h3v18h-3Z"/>
</svg>`

const legacyArrow = { idle: '', 'can-open': '▶ ', boarding: '◀ ', 'can-close': '◀ ', closing: '' }

/** Name the action even during boarding. Both closing options accept a press,
 * but only one can cut the exchange short. Announce that consequence too. */
export function doorLegend(phase: DoorPhase, polish: boolean) {
  const action = t(`door.${phase}`)
  if (polish && (phase === 'boarding' || phase === 'can-close')) {
    return { label: action, spoken: t(`door.spoken.${phase}`) }
  }
  const name = t('door.idle').toLowerCase()
  const spoken = phase === 'idle' ? name : `${name}: ${action.replace('…', '').toLowerCase()}`
  return { label: polish ? action : legacyArrow[phase] + action, spoken }
}
