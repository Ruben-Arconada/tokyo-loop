/** Angles clockwise from twelve o'clock. Only the hands move after mounting. */
export function watchAngles(minute: number) {
  return { hour: (minute % 720) / 2, minute: (minute % 60) * 6 }
}

export function speedAngle(kmh: number) {
  return -135 + (270 / 120) * Math.max(0, Math.min(120, kmh))
}

function tick(angle: number, major: boolean) {
  return `<path transform="rotate(${angle} 50 50)" stroke="currentColor" stroke-width="${major ? 3 : 1.15}" d="M50 6v${major ? 8 : 4}"/>`
}

function numeral(angle: number, value: number, radius = 27) {
  const rad = angle * Math.PI / 180
  const x = (50 + radius * Math.sin(rad)).toFixed(1)
  const y = (50 - radius * Math.cos(rad)).toFixed(1)
  return `<text fill="currentColor" x="${x}" y="${y}" dy=".35em" text-anchor="middle">${value}</text>`
}

export function watchFace() {
  const scale = Array.from({ length: 60 }, (_, i) => tick(i * 6, i % 5 === 0)).join('')
  const numbers = [3, 6, 9, 12].map(i => numeral(i * 30, i)).join('')
  return `<svg class="instrument watch" aria-hidden="true" viewBox="0 0 100 100">
    ${scale}${numbers}
    <path class="watch-hour" fill="currentColor" d="M46 56V33L50 22L54 33V56Z"/>
    <path class="watch-minute" fill="currentColor" d="M47.5 58V22L50 7L52.5 22V58Z"/>
    <circle cx="50" cy="50" r="6" fill="#232624"/><circle cx="50" cy="50" r="3" fill="#ab4324"/>
  </svg>`
}

/** Repeater for views where the physical speedometer is out of sight. */
export function speedFace() {
  // The same layout as the enamel dial. The hand sweeps inside the numbers
  // so that it cannot hide the very speed it points to.
  const scale = Array.from({ length: 25 }, (_, i) => {
    const length = i % 4 === 0 ? 6 : i % 2 === 0 ? 4 : 2.5
    return `<path transform="rotate(${speedAngle(i * 5)} 50 50)" stroke="currentColor" stroke-width="${i % 4 === 0 ? 2.4 : 1.4}" d="M50 27v${length}"/>`
  }).join('')
  const numbers = [0, 20, 40, 60, 80].map(i => numeral(speedAngle(i), i, 34)).join('')
  const upper = [100, 120].map(i => numeral(speedAngle(i), i, 35)).join('')
  return `<svg class="instrument repeater" aria-hidden="true" viewBox="0 0 100 100">
    ${scale}<g font-size="14">${numbers}</g>${upper}
    <text fill="currentColor" x="50" y="89" text-anchor="middle">km/h</text>
    <path class="speed-reference" display="none" fill="#68f5b5" stroke="#122d25" stroke-width="1"
      stroke-linejoin="round" d="M44.5 24H55.5L50 31Z"/>
    <path class="speed-hand" fill="#ff9539" transform="rotate(-135 50 50)" d="M47 54L49 28H51L53 54Z"/>
    <circle cx="50" cy="50" r="5" fill="#282d2c" stroke="#b7985e" stroke-width="2"/>
  </svg>`
}
