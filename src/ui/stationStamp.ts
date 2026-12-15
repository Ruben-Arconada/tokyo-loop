import { STATION_SEALS } from '../data/stationSeals'
import { STATIONS } from '../data/stations'
import { passport } from '../game/passport'
import { getLocale, t } from '../i18n'
import { passportLabel } from './passport'
import './stationStamp.css'

// Seen over the page. The centre of the rubber foot (48, 70) meets the
// centre of the printed seal, even when the whole book scales down.
const press = `<svg class="stamp-press" viewBox="0 0 266 126" aria-hidden="true"
    stroke="#202d34" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">
  <circle cx="48" cy="70" r="41" fill="#332835"/>
  <rect x="4" y="24" width="88" height="82" rx="10" fill="#865233"/>
  <rect x="4" y="19" width="88" height="79" rx="10" fill="#ddaa62"/>
  <rect x="8" y="23" width="80" height="71" rx="7" stroke="#fff0b2" fill="none"/>
  <path d="M12 73q12-4 19 1m34-1q11 3 19-1M12 79l12-1m49 2 9-1M14 101h67" stroke="#af7540" fill="none"/>
  <ellipse cx="48" cy="60" rx="25" ry="14" fill="#b78144"/>
  <path d="M28 61q9-6 7-25h26q-2 17 8 25c-3 15-38 15-41 0Z" fill="#11413c"/>
  <path d="M35 61q3-4 4-12M32 65q13 8 29 1" stroke="#d6b273" fill="none"/>
  <rect x="29" y="75" width="38" height="16" rx="2" fill="#15433c"/>
  <path d="M39 79h8m-4 0v5a3 3 0 0 1-6 0m14-5h5m-2 0v8m-3 0h9v-3" stroke="#fff0bc" fill="none" stroke-width="2.4"/>

  <g class="stamp-grip">
  <path fill="#fffdf3" d="M117 36c-12 0-23-15-34-21L62 5Q53 1 43 4L29 9
    c-8 3-11 9-9 16-5 5-6 13-2 18-3 9 2 17 10 18l8 1 23-5 13 12
    q10 6 22 6l18 5Z"/>
  <path fill="#c6cfd0" stroke="none" d="M19 48q8 11 19 5l8-21 13 7 28 19q8 7 23 8l-1 12
    -15-5c-17 1-24-9-34-18l-30 4q-9-1-11-11"/>
  <path fill="none" d="M20 25q7-7 15-7M18 43q7-7 15-6M25 51q1-3 6-4"/>
  <ellipse cx="48" cy="31" rx="22" ry="19" fill="#112d2b"/>
  <ellipse cx="47" cy="26" rx="21" ry="17" fill="#216053"/>
  <path d="M30 27q1-10 14-13m5 0 3 1" fill="none" stroke="#a9d2b4" stroke-width="3"/>
  <path fill="#fffdf3" d="M89 69c-12 3-21-5-29-12l-18-8C26 42 32 29 43 30
    q10 1 21 5l-7-10c-4-7 2-15 11-11l15 8"/>
  <path fill="#d2d8d6" stroke="none" d="M35 39q6 7 22 10c13 3 20 17 38 18-16 5-22 0-34-12L42 47q-5-3-7-8"/>
  <path d="M64 35q8 2 13 9M49 34l-2 6m5-4-1 3M68 20l5 4" fill="none" stroke-width="1.3"/>
  <path d="M81 28l21 13m-23-7 23 13M84 44l17 9" fill="none" stroke="#99a9b0"/>
  <path fill="#e1e4dc" d="M111 30l15 4-14 54-15-6q1-29 14-52Z"/>
  <path fill="#213855" d="M122 28q-16 28-14 62l158 33V52Z"/>
  <path fill="#365576" stroke="none" d="M123 30l143 24v10L118 39Z"/>
  <path fill="#152b44" stroke="none" d="M110 78l156 31v12L110 89Z"/>
  <path fill="#eeb762" d="M133 30q-16 31-14 63l8 2q-1-34 14-64Z"/>
  <path d="M151 49l115 21" stroke="#102737"/>
  <circle cx="160" cy="51" r="5" fill="#e4a95c"/>
  <path d="M158 50l2-1" stroke="#fff1bc"/>
  </g>
</svg>`

export class StationStamp {
  private readonly root: HTMLDivElement
  private timer = 0

  constructor(mount: HTMLElement) {
    this.root = document.createElement('div')
    this.root.className = 'station-stamp'
    this.root.setAttribute('role', 'status')
    this.root.setAttribute('aria-atomic', 'true')
    mount.appendChild(this.root)
  }

  show(stationIndex: number, motion: boolean): void {
    this.clear()
    const station = STATIONS[stationIndex]
    if (!station) return
    this.root.dataset.platform = station.doorSide
    const { ink, path } = STATION_SEALS[station.placeId]
    const grade = passport.best(station.placeId)
    const stars = grade === 'perfect' ? '★★★' : grade === 'good' ? '★★' : grade === 'ok' ? '★' : ''
    const name = getLocale() === 'ja' ? station.nameJa : station.nameEn
    const code = 'JL' + String(stationIndex + 1).padStart(2, '0')
    this.root.innerHTML = `
      <div class="stamp-page${motion ? ' stamp-moving' : ''}" style="--stamp-ink: ${ink}">
        <div class="stamp-circle" aria-hidden="true">
          <div class="stamp-print">
            <svg viewBox="0 0 72 40" fill="none" stroke="currentColor" stroke-width="2.1"
                 stroke-linejoin="round" stroke-linecap="round"><path d="${path}"/></svg>
            <span lang="ja">${station.nameJa}</span>
            <small>${code}</small>
          </div>
          ${motion ? press : ''}
        </div>
        <div class="stamp-caption">
          <span>${passportLabel()}</span>
          <strong>${name}</strong>
          <span class="stamp-stars" role="img" aria-label="${grade ? t(`stop.${grade}`) : ''}">${stars}</span>
        </div>
      </div>`
    this.timer = window.setTimeout(() => this.clear(), 2900)
  }

  clear(): void {
    window.clearTimeout(this.timer)
    this.root.replaceChildren()
  }
}
