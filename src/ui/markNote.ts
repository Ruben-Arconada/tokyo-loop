import { t } from '../i18n/index.ts'

// The 100 m plate is measured from the centre of the train. Its cab passes
// that post before it has 100 m left to run. Use that time to find the mark.
export type MarkNote = 'find' | number
export function markNote(metres: number): MarkNote {
  if (metres > 100) return 'find'
  return roundedMetres(metres)
}

// Facing back at the train hides the line's distance boards. Relay only
// their distance in the last approach, without reopening the lesson.
export function outsideMetres(metres: number): number | null {
  return metres >= -100 && metres <= 250 ? roundedMetres(metres) : null
}

function roundedMetres(metres: number) {
  const step = Math.abs(metres) > 30 ? 5 : Math.abs(metres) > 10 ? 2 : 1
  return Math.round(metres / step) * step + 0
}

// Original pen strokes in a 12 × 18 cell. Keep a single strip on the paper,
// without a timer, flashing or a layout change on each new digit.
const strokes = [
  'M8 2C2 1 -1 16 4 16 C10 17 13 1 7 2',
  'M2 7L8 2L5 16',
  'M1 6Q4 0 9 3C13 7 4 12 1 16L10 15',
  'M2 4Q6 1 10 3L5 9C14 6 9 20 1 15',
  'M8 2L1 11L11 10M9 6L7 16',
  'M10 2L4 3L2 9C12 4 12 18 2 16',
  'M10 2C3 4 -2 17 5 16C11 15 11 5 3 10',
  'M2 3L11 2L3 16M3 9L9 8',
  'M5 9C-1 5 8 -1 10 4C11 8 -2 11 2 15C7 20 14 12 5 9',
  'M10 5C9 -1 2 2 2 8C3 13 10 8 10 4L6 16',
]

export const markStrip = `<span class="mark-strip" hidden>
  <span class="mark-caption"></span>
  <svg viewBox="0 0 69 22" aria-hidden="true" fill="none" stroke="currentColor"
       stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
    <g class="pen-distance">
      <path d="M1 11Q3 8 6 10T11 9" stroke-width="1.5"/>
      <path transform="translate(14 0)"/><path transform="translate(26 0)"/><path transform="translate(38 0)"/>
      <path d="M53 9L51 16Q58 4 57 11L56 16Q64 4 62 12Q60 18 66 14"/>
    </g>
    <path class="pen-arrow" d="M5 5Q24 19 61 6M51 4L62 5L56 14"/>
    <path d="M12 21Q39 18 63 20L47 20" stroke="#ad4930" stroke-width="1.3"/>
  </svg>
</span>`

export function writeMark(strip: HTMLElement, note: MarkNote, side: 'left' | 'right'): string {
  const find = note === 'find'
  const caption = find ? t('hud.findMark') : note < 0 ? t('hud.beyondMark') : t('hud.toMark')
  strip.firstElementChild!.textContent = caption
  strip.classList.toggle('find-mark', find)
  if (find) return t(side === 'left' ? 'hud.findLeft' : 'hud.findRight')
  const digits = String(Math.abs(note)).padStart(3, ' ')
  const paths = strip.querySelectorAll('.pen-distance path[transform]')
  paths.forEach((path, i) => path.setAttribute('d', digits[i] === ' ' ? '' : strokes[Number(digits[i])]))
  return t(note < 0 ? 'hud.beyondMarkLabel' : 'hud.toMarkLabel', { n: Math.abs(note) })
}
