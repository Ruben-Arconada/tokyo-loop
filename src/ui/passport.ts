import { STATIONS, type StationDef } from '../data/stations'
import { MILESTONES, passport, type Medal } from '../game/passport'
import { getLocale, t, type Locale } from '../i18n'
import './passport.css'

type BookText = Record<Medal | 'label' | 'title' | 'stamps' | 'hint' | 'blank' | 'service' | 'route' | 'done' | 'next' | 'streak' | 'five' | 'ten' | 'full' | 'temporary', string>

const origin = STATIONS[0]
const COPY: Record<Locale, BookText> = {
  es: {
    label: 'Pasaporte', title: 'Pasaporte de estaciones', stamps: 'Sellos',
    hint: 'Cada parada te da un sello. El pasaporte guarda tu mejor resultado en cada estación.',
    blank: 'Sin sello', ok: 'Correcta', good: 'Buena', perfect: 'Perfecta',
    service: 'Primer servicio', route: `Sal de ${origin.nameEn} y haz estas tres paradas seguidas.`,
    next: 'Próximo servicio', streak: `Desde ${origin.nameEn} sin saltarte ninguna parada.`,
    five: '¡5 paradas seguidas!', ten: '¡10 paradas seguidas!',
    done: '¡Primer servicio completado!', full: '¡Colección completa!',
    temporary: 'El dispositivo no ha podido guardar los últimos sellos. Los verás durante esta partida.',
  },
  en: {
    label: 'Passport', title: 'Station passport', stamps: 'Stamps',
    hint: 'Stop at each station to earn its stamp. Your best stop stays in the book.',
    blank: 'No stamp', ok: 'Decent', good: 'Good', perfect: 'Perfect',
    service: 'First service', route: `Leave ${origin.nameEn} and make these three stops in a row.`,
    next: 'Next service', streak: `Stop at every station from ${origin.nameEn}.`,
    five: '5 stops in a row!', ten: '10 stops in a row!',
    done: 'First service complete!', full: 'All stamps collected!',
    temporary: 'Your device could not save the latest stamps. They will stay here for this session.',
  },
  ja: {
    label: '駅スタンプ帳', title: '駅スタンプ帳', stamps: '集めたスタンプ',
    hint: '駅に停まるとスタンプがもらえます。各駅の一番よい停車記録が残ります。',
    blank: '未取得', ok: 'まずまず', good: '上手', perfect: 'ぴったり',
    service: '初めての乗務', route: `${origin.nameJa}を出発し、次の3駅に続けて停まりましょう。`,
    next: '次の乗務', streak: `${origin.nameJa}から各駅に停まりましょう。`,
    five: '5駅連続停車達成！', ten: '10駅連続停車達成！',
    done: '初めての乗務を達成！', full: '全駅のスタンプがそろいました！',
    temporary: '最新のスタンプを保存できませんでした。今回のプレイ中は表示されます。',
  },
}

export function passportLabel(): string {
  return `${COPY[getLocale()].label} · ${passport.count}/${STATIONS.length}`
}

export function milestoneMessage(): string {
  const copy = COPY[getLocale()]
  return passport.latestMilestone === 10 ? copy.ten : passport.latestMilestone === 5 ? copy.five : copy.done
}

// A two-ink illustration on the flyleaf. All shapes use local coordinates,
// without external assets, filters or animations that run behind the menu.
const FRONTISPIECE = `
<svg class="pp-print" viewBox="0 0 220 86" fill="none" aria-hidden="true">
  <circle cx="158" cy="31" r="26" fill="#c94a31"/>
  <path d="M37 59 Q74 49 98 18 H113 Q132 44 175 59" fill="#376369"/>
  <path d="M78 40 L98 18 H113 L132 39 L112 28 L114 36 L103 26 L88 41 L94 29 Z" fill="#fcf5e1"/>
  <path d="M54 23H89 M68 18H83 M137 26H171 M153 30H202 M179 35H194" stroke="#fcf5e1" stroke-width="2.5"/>
  <path d="M12 61L46 48L78 61L108 55L133 60L189 43L220 56V73H12Z" fill="#7d9185"/>
  <g stroke="currentColor" stroke-width="1.5">
    <path d="M27 72V31M19 36H42M38 36V40M197 72V29M184 34H209M187 34V38M6 39Q105 52 219 37"/>
    <path d="M0 74H220 M10 79H220 M135 83H172 M180 83H205"/>
  </g>
  <g fill="currentColor">
    <rect x="51" y="51" width="70" height="22" rx="4"/>
    <rect x="123" y="51" width="62" height="22" rx="4"/>
    <path d="M143 50L152 44L162 50M80 50L90 44L99 50" fill="none" stroke="currentColor" stroke-width="2"/>
  </g>
  <path d="M55 59H117 M127 59H182" stroke="#fcf5e1" stroke-width="7" stroke-dasharray="10 3 6 3"/>
  <path d="M52 67H120 M124 67H184" stroke="#e76a40" stroke-width="3"/>
</svg>`

// Railway stamps use the local skyline, not a generic medal icon. Each
// vignette sits over the station's own place name, which forms its seal.
const VIEWS = {
  skyline: 'M2 19H54 M6 18V11H14V18 M17 18V5H26V18 M20 9H23 M20 13H23 M31 18V9H38V18 M41 18V3H49V18 M45 3V1 M44 7H46 M44 11H46',
  market: 'M3 19H53 M9 18V10H47V18 M5 10L13 5H43L51 10 M14 6V3H42V6 M16 11V18 M24 11V18 M32 11V18 M40 11V18',
  peaks: 'M3 19H53 M6 17L17 8L24 13 M16 18L29 3H34L49 18 M24 10L30 8L32 11L35 8L39 10',
  water: 'M3 17Q9 13 16 17T29 17T42 17T55 17 M11 11H43L39 14H15Z M24 10V1L37 9H24 M20 4L14 9H20Z',
  beach: 'M3 11H53 M9 11L17 4L26 11 M33 11A6 6 0 0 1 45 11 M3 16Q9 12 16 16T29 16T42 16T55 16 M12 20H25 M34 20H44',
  port: 'M3 18Q9 14 16 18T29 18T42 18T55 18 M21 15Q29 9 23 3H33Q27 9 35 15 M20 3H36 M22 1H34 M25 10H31 M3 13H14V9H18V13 M39 13H44V7H50V13H53',
  gate: 'M3 19H53 M6 2Q28 6 50 2 M10 6H46 M12 11H44 M19 6L17 19 M37 6L39 19 M28 7V11',
  tower: 'M4 19H52 M8 18V12H15V18 M40 18V10H47V18 M18 19Q26 12 28 1Q30 12 38 19 M21 12H35 M24 7H32 M22 18L28 14L34 18',
  grove: 'M4 19H52 M16 18V12 M28 18V8 M40 18V12 M10 14L16 5L22 14Z M21 12L28 1L35 12Z M34 14L40 5L46 14Z',
} as const

function vignette(station: StationDef): string {
  switch (station.placeId) {
    case 'tokyo': return VIEWS.skyline
    case 'kamakura': return VIEWS.beach
    case 'kobe': return VIEWS.port
    case 'fushimi-inari': return VIEWS.gate
    case 'shizuoka': case 'shirakawa-go': case 'koyasan': return VIEWS.peaks
    case 'yokohama': case 'otaru': case 'enoshima': return VIEWS.water
    case 'shinsekai': case 'nagoya': return VIEWS.tower
  }
  switch (station.theme.district) {
    case 'green': return VIEWS.grove
    case 'shitamachi': return VIEWS.market
    case 'bay': return VIEWS.water
    default: return VIEWS.skyline
  }
}

function seal(station: StationDef, index: number, copy: BookText): string {
  const grade = passport.best(station.placeId)
  const stars = grade === 'perfect' ? '★★★' : grade === 'good' ? '★★' : grade === 'ok' ? '★' : ''
  const code = `JL${String(index + 1).padStart(2, '0')}`
  return `<li class="pp-entry${grade ? ' pp-earned' : ''}">
    <div class="pp-seal">
      <svg viewBox="0 0 56 21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${vignette(station)}"/></svg>
      <span class="pp-kanji" lang="ja">${station.nameJa}</span>
      <span class="pp-code">${code}</span>
    </div>
    <strong class="pp-place" lang="en">${station.nameEn}</strong>
    <span class="pp-grade"><span aria-hidden="true">${stars}</span>${copy[grade ?? 'blank']}</span>
  </li>`
}

function service(copy: BookText): string {
  const target = passport.nextTarget
  const name = (i: number) => getLocale() === 'ja' ? STATIONS[i].nameJa : STATIONS[i].nameEn
  const stops = passport.firstService ? MILESTONES : [1, 2, 3]
  const reached = passport.firstService ? passport.bestMilestone : passport.progress
  const route = stops.map(i => `<span class="${i <= reached ? 'pp-reached' : ''}">${name(i)}</span>`).join('')
  const title = !target ? copy.ten : target === 3 ? copy.service : `${copy.next} · ${name(target)}`
  return `<section class="pp-service">
      <h3>${title}<span>${passport.progress}/${target ?? 10}</span></h3>
      ${target ? `<p>${target === 3 ? copy.route : copy.streak}</p>` : ''}
      <div class="pp-route">${route}</div>
    </section>`
}

/** Mounted and stacked by UI exactly like About. No independent pause or key handlers. */
export function createPassport(close: () => void): HTMLDivElement {
  const copy = COPY[getLocale()]
  const el = document.createElement('div')
  el.className = 'overlay passport-overlay'
  el.innerHTML = `
    <div class="pp-book" role="dialog" aria-modal="true" aria-labelledby="pp-title">
      <header class="pp-heading">
        <div>
          <div class="pp-imprint" aria-hidden="true">JAPAN LOOP <span lang="ja">乗車記念</span></div>
          <h2 id="pp-title">${copy.title}</h2>
        </div>
        <button type="button" class="pp-close" aria-label="${t('menu.close')}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 5L19 19M5 19L19 5"/></svg>
        </button>
      </header>
      <div class="pp-page" role="region" aria-label="${copy.stamps}" tabindex="0">
        <div class="pp-cover">
          <div><strong>${passport.count}<span> / ${STATIONS.length}</span></strong><div>${copy.stamps}</div></div>
          ${FRONTISPIECE}
        </div>
        <p class="pp-hint">${passport.count === STATIONS.length ? copy.full : copy.hint}</p>
        ${passport.sessionOnly ? `<p class="pp-warning">${copy.temporary}</p>` : ''}
        ${service(copy)}
        <ol class="pp-stamps" role="list">${STATIONS.map((st, i) => seal(st, i, copy)).join('')}</ol>
      </div>
    </div>`
  el.querySelector('button')!.addEventListener('click', close)
  return el
}
