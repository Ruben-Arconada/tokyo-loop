import { STATION_SEALS } from '../data/stationSeals'
import { LEGACY_STAMPS, STATIONS, type StationDef } from '../data/stations'
import { MILESTONES, passport, type Medal } from '../game/passport'
import { gameCenterBridge, gameCenterResults, perfectStops, precisionService } from '../game/gameCenter'
import { getLocale, t, type Locale } from '../i18n'
import './passport.css'

type BookText = Record<Medal | 'label' | 'title' | 'stamps' | 'hint' | 'blank' | 'service' | 'route' | 'done' | 'next' | 'streak' | 'five' | 'ten' | 'full' | 'temporary'
  | 'cover' | 'latest' | 'best' | 'unknown' | 'short' | 'past' | 'session', string>

const origin = STATIONS[0]
const COPY: Record<Locale, BookText> = {
  es: {
    label: 'Pasaporte', title: 'Pasaporte de estaciones', stamps: 'Sellos',
    hint: 'Cada parada te da un sello. Toca un sello para ver tu mejor resultado.',
    cover: 'Portada', latest: 'Último sello', best: 'Mejor marca', unknown: 'Sin distancia registrada', session: 'Solo en esta partida',
    short: ' antes', past: ' de más',
    blank: 'Sin sello', ok: 'Correcta', good: 'Buena', perfect: 'Perfecta',
    service: `Tres paradas desde ${origin.nameEn}`, route: 'Para en estas tres estaciones seguidas. Las demás rutas también dan sellos.',
    next: 'Próximo servicio', streak: `Desde ${origin.nameEn} sin saltarte ninguna parada.`,
    five: '¡5 paradas seguidas!', ten: '¡10 paradas seguidas!',
    done: `¡Tres paradas desde ${origin.nameEn}!`, full: '¡Colección completa!',
    temporary: 'El dispositivo no ha podido guardar los últimos sellos. Los verás durante esta partida.',
  },
  en: {
    label: 'Passport', title: 'Station passport', stamps: 'Stamps',
    hint: 'Earn a stamp at each stop. Tap a stamp to see your best result.',
    cover: 'Cover', latest: 'Latest stamp', best: 'Best stop', unknown: 'No distance recorded', session: 'This session only',
    short: ' short', past: ' past',
    blank: 'No stamp', ok: 'Decent', good: 'Good', perfect: 'Perfect',
    service: `Three stops from ${origin.nameEn}`, route: 'Make these three stops in a row. Other routes earn stamps too.',
    next: 'Next service', streak: `Stop at every station from ${origin.nameEn}.`,
    five: '5 stops in a row!', ten: '10 stops in a row!',
    done: `Three stops from ${origin.nameEn} complete!`, full: 'All stamps collected!',
    temporary: 'Your device could not save the latest stamps. They will stay here for this session.',
  },
  ja: {
    label: '駅スタンプ帳', title: '駅スタンプ帳', stamps: '集めたスタンプ',
    hint: '駅に停まるとスタンプがもらえます。スタンプをタップすると自己ベストを確認できます。',
    cover: '表紙', latest: '最新のスタンプ', best: '自己ベスト', unknown: '距離の記録なし', session: '今回のみ',
    short: '手前', past: '超過',
    blank: '未取得', ok: 'まずまず', good: '上手', perfect: 'ぴったり',
    service: `${origin.nameJa}発・3駅連続停車`, route: '次の3駅に続けて停まりましょう。他のルートでもスタンプは集められます。',
    next: '次の乗務', streak: `${origin.nameJa}から各駅に停まりましょう。`,
    five: '5駅連続停車達成！', ten: '10駅連続停車達成！',
    done: `${origin.nameJa}発・3駅連続停車達成！`, full: '全駅のスタンプがそろいました！',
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

function seal(station: StationDef | typeof LEGACY_STAMPS[number], index: number, copy: BookText): string {
  const { ink, path } = STATION_SEALS[station.placeId]
  const grade = passport.best(station.placeId)
  const stars = grade === 'perfect' ? '★★★' : grade === 'good' ? '★★' : grade === 'ok' ? '★' : ''
  const code = `JL${String(index + 1).padStart(2, '0')}`
  const face = `
    <span class="pp-seal" style="--stamp-ink: ${ink}">
      <svg viewBox="0 0 72 40" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${path}"/></svg>
      <span class="pp-kanji" lang="ja">${station.nameJa}</span>
      <span class="pp-code">${code}</span>
    </span>
    <strong class="pp-place" lang="en">${station.nameEn}</strong>
    ${'prefecture' in station ? `<span class="pp-prefecture">${getLocale() === 'ja' ? station.prefectureJa : station.prefecture}</span>` : ''}
    <span class="pp-grade"><span aria-hidden="true">${stars}</span>${copy[grade ?? 'blank']}</span>`
  if (!grade) return `<li class="pp-entry">${face}</li>`
  return `<li class="pp-entry pp-earned">
    <button type="button" class="pp-stamp" data-place="${station.placeId}" aria-controls="pp-record">${face}</button>
  </li>`
}

function stampDetail(el: HTMLElement, copy: BookText) {
  const page = el.querySelector<HTMLElement>('.pp-page')!
  const receipt = el.querySelector<HTMLElement>('.pp-receipt')!
  const record = receipt.querySelector<HTMLElement>('#pp-record')!
  const cover = receipt.querySelector('button')!
  let selected: HTMLButtonElement | undefined
  let latest: HTMLButtonElement | undefined
  const select = (button: HTMLButtonElement) => {
    selected?.removeAttribute('aria-current')
    selected = button
    button.setAttribute('aria-current', 'true')
    const id = button.dataset.place!
    const name = button.querySelector(getLocale() === 'ja' ? '.pp-kanji' : '.pp-place')!.textContent
    const code = button.querySelector('.pp-code')!.textContent
    const stars = button.querySelector('.pp-grade span')!.textContent
    const offset = passport.bestOffset(id)
    let result = copy.unknown
    if (offset !== undefined) {
      const cm = Math.round(Math.abs(offset) * 100)
      const direction = cm === 0 ? '' : offset < 0 ? copy.short : copy.past
      result = `${copy.best} · ${cm} cm${direction}`
    }
    receipt.hidden = false
    record.querySelector('strong')!.textContent = `${code} · ${name} ${stars}`
    record.querySelector('span')!.textContent = result
    // Scroll the paper only. The heading and close button stay put, even
    // in the short landscape layout with the receipt open.
    button.scrollIntoView({ block: 'center', inline: 'nearest' })
  }
  for (const button of page.querySelectorAll<HTMLButtonElement>('.pp-stamp')) {
    button.addEventListener('click', () => select(button))
    if (button.dataset.place === passport.latestStamp) {
      latest = button
      const marker = document.createElement('span')
      marker.className = 'pp-latest'
      marker.textContent = copy.latest
      button.appendChild(marker)
    }
  }
  cover.addEventListener('click', () => {
    selected?.removeAttribute('aria-current')
    receipt.hidden = true
    page.scrollTop = 0
    page.focus({ preventScroll: true })
  })
  // UI mounts the dialog and registers its focus trap synchronously.
  if (latest) queueMicrotask(() => {
    if (!latest?.isConnected) return
    select(latest)
    latest.focus({ preventScroll: true })
  })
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

const PRECISION = {
  es: {
    title: 'Precisión de frenada', perfect: 'Paradas perfectas', best: 'Récord local',
    rule: 'Sal de Nagoya hacia Nishiki con vía seca y horario normal. Llega puntual a las tres paradas. Se suman los centímetros que te falten o te pases de cada marca. Cuanto menos, mejor.',
  },
  en: {
    title: 'Stopping accuracy', perfect: 'Perfect stops', best: 'Local best',
    rule: 'Start in Nagoya and reach Nishiki on dry rails with a normal timetable. Make all three stops on time. Every centimetre short or past each mark adds to your total. Lower is better.',
  },
  ja: {
    title: '停車精度', perfect: 'ぴったり停車', best: '端末の自己ベスト',
    rule: '名古屋から錦まで、標準ダイヤで乾いた線路を走り、3駅連続で定時に停車。停止位置の手前でも超えても、ずれた距離を合計します。短いほど好成績です。',
  },
}

function precisionCard(): string {
  const copy = PRECISION[getLocale()]
  const best = precisionService.bestCm
  return `<section class="pp-precision">
    <div><strong>${copy.title}</strong><span>${copy.best} · ${best === undefined ? '—' : best + ' cm'}</span></div>
    <p>${copy.rule}</p>
  </section>`
}

/** Sharing stays absent in Pages, simulators and builds without the native capability. */
function addGameCenter(el: HTMLElement) {
  const bridge = gameCenterBridge()
  if (!bridge) return
  const copy = {
    es: {
      awards: 'Logros', share: 'Compartir resultados',
      wait: 'Conectando…', done: 'Resultados enviados.', error: 'Game Center no está disponible. Puedes volver a intentarlo.',
    },
    en: {
      awards: 'Achievements', share: 'Share results',
      wait: 'Connecting…', done: 'Results sent.', error: 'Game Center is unavailable. You can try again later.',
    },
    ja: {
      awards: '達成項目', share: '結果を共有',
      wait: '接続中…', done: '結果を送信しました。', error: 'Game Centerに接続できません。あとでもう一度お試しください。',
    },
  }[getLocale()]
  const results = gameCenterResults(passport, precisionService)
  const canShare = results.awards.length > 0 || results.cm !== undefined
  const panel = document.createElement('section')
  panel.className = 'pp-game-center'
  panel.innerHTML = `<div><strong>${copy.awards} · ${results.awards.length}/5</strong></div>
    <button type="button" data-action="open">Game Center</button>
    ${canShare ? `<button type="button" data-action="share">${copy.share}</button>` : ''}
    <div role="status"></div>`
  const status = panel.querySelector<HTMLElement>('[role="status"]')!
  const buttons = panel.querySelectorAll('button')
  buttons.forEach(button => button.addEventListener('click', async () => {
    buttons.forEach(b => { b.disabled = true })
    status.textContent = copy.wait
    try {
      const state = await bridge.postMessage(button.dataset.action === 'share' ? { action: 'share', ...results } : { action: 'open' })
      status.textContent = state === 'shared' ? copy.done : ''
    } catch {
      status.textContent = copy.error
    } finally {
      buttons.forEach(b => { b.disabled = false })
    }
  }))
  el.querySelector('.pp-precision')!.after(panel)
}

/** Mounted and stacked by UI exactly like About. No independent pause or key handlers. */
export function createPassport(close: () => void): HTMLDivElement {
  const copy = COPY[getLocale()]
  const el = document.createElement('div')
  const archive = passport.archive
  const souvenir = { es: 'Recuerdos de la primera línea', en: 'Memories of the original line', ja: '旧路線の思い出' }[getLocale()]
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
        <p class="pp-hint">${passport.count === STATIONS.length
          ? `${copy.full} <strong>${PRECISION[getLocale()].perfect} · ${perfectStops(passport)}/${STATIONS.length}</strong>`
          : copy.hint}</p>
        ${passport.sessionOnly ? `<p class="pp-warning">${copy.temporary}</p>` : ''}
        ${service(copy)}
        ${precisionCard()}
        <ol class="pp-stamps" role="list">${STATIONS.map((st, i) => seal(st, i, copy)).join('')}</ol>
        ${archive.length ? `<details class="pp-archive"><summary>${souvenir} · ${archive.length}</summary>
          <ol class="pp-stamps" role="list">${archive.map(st => seal(st, st.index, copy)).join('')}</ol></details>` : ''}
      </div>
      <footer class="pp-receipt" hidden>
        <div id="pp-record" role="status" aria-atomic="true">
          <strong></strong><span></span>${passport.sessionOnly ? ` · ${copy.session}` : ''}
        </div>
        <button type="button">↑ ${copy.cover}<small>${passport.count}/${STATIONS.length}</small></button>
      </footer>
    </div>`
  el.querySelector('.pp-close')!.addEventListener('click', close)
  if (import.meta.env.VITE_STORE_BUILD === '1') addGameCenter(el)
  stampDetail(el, copy)
  return el
}
