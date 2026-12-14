import { CHECK_ROUTE, type CheckViewer, type RideReport } from '../game/rideCheck'
import { STATIONS } from '../data/stations'
import { getLocale, t, type Locale } from '../i18n'
import { getQuality } from '../game/quality'
import { getRideHaptics, getRideMotion } from '../game/rideSettings'
import { getCabView } from '../game/cabView'
import { getVoiceMode } from '../audio/stationVoices'
import './rideCheck.css'

type Text = Record<'title' | 'intro' | 'start' | 'cancel' | 'back' | 'retry' | 'copy' | 'copied' | 'manual' | 'tunnel' | 'scene' | 'total' | 'note', string>
const COPY: Record<Locale, Text> = {
  es: {
    title: 'Prueba de fluidez',
    intro: 'Seis tramos automáticos en primavera con cielo despejado. Deja el móvil en horizontal unos 75 segundos. No cambia tus ajustes, récords ni sellos. El resultado se queda aquí hasta que salgas.',
    start: 'Empezar prueba', cancel: 'Cancelar', back: 'Volver al inicio',
    retry: 'Prueba interrumpida. Mantén el juego visible y no gires el dispositivo durante el recorrido.',
    copy: 'Copiar cifras', copied: 'Copiado', manual: 'Selecciona y copia el texto',
    tunnel: 'Túnel', scene: 'Tramo', total: 'Total',
    note: 'El 95 % de los fotogramas tardó como máximo el tiempo P95. La última columna cuenta los que superaron 50 ms.',
  },
  en: {
    title: 'Frame rate check',
    intro: 'Six automatic runs on a clear spring day. Keep the screen in landscape for about 75 seconds. Settings, stamps and scores stay unchanged. Results stay here until you exit.',
    start: 'Start check', cancel: 'Cancel', back: 'Back to title',
    retry: 'Check interrupted. Keep the game visible and do not rotate your device during the ride.',
    copy: 'Copy results', copied: 'Copied', manual: 'Select and copy the text',
    tunnel: 'Tunnel', scene: 'Section', total: 'Total',
    note: '95% of frames took at most the P95 time. The last column counts frames longer than 50 ms.',
  },
  ja: {
    title: '動作チェック',
    intro: '晴れた春の昼に6区間を自動で走行します。約75秒、画面を横向きに保ってください。設定・スタンプ・スコアは変わりません。結果は画面を閉じると消えます。',
    start: '測定開始', cancel: '中止', back: 'タイトルへ',
    retry: '測定を中断しました。走行中は画面を切り替えたり回転させたりしないでください。',
    copy: '結果をコピー', copied: 'コピーしました', manual: 'テキストを選んでコピーしてください',
    tunnel: 'トンネル', scene: '区間', total: '全体',
    note: '95％のフレームがP95の時間以内に描画されました。右端の列は50ミリ秒を超えたフレームの数です。',
  },
}

export function checkTitle() { return COPY[getLocale()].title }

function scene(i: number) {
  const { station, exterior } = CHECK_ROUTE[i]
  const stop = STATIONS[station]
  if (stop.placeId === 'shinsekai') return COPY[getLocale()].tunnel + ' · ' + t(exterior ? 'camera.exterior' : 'camera.cab')
  return getLocale() === 'ja' ? stop.nameJa : stop.nameEn
}

function showReport(card: HTMLElement, report: RideReport, close: () => void) {
  const copy = COPY[getLocale()]
  const kind = import.meta.env.VITE_STORE_BUILD === '1' ? 'iOS' : matchMedia('(display-mode: standalone)').matches ? 'PWA' : 'Web'
  const stamp = 'JL ' + __APP_VERSION__ + ' · ' + __APP_COMMIT__ + ' · ' + kind
  const screen = report.width + '×' + report.height + ' · ' + t(getQuality() === 'low' ? 'menu.quality.low' : 'menu.quality.high')
  const rows = [...report.legs, report.total].map((s, i) => [
    i < CHECK_ROUTE.length ? scene(i) : copy.total, s.fps.toFixed(1), s.p95.toFixed(1), String(s.over50),
  ])
  const text = [
    stamp, screen, [getCabView(), 'motion=' + getRideMotion(), 'haptic=' + Number(getRideHaptics()), report.muted ? 'mute' : getVoiceMode()].join(' · '),
    'FPS / P95 ms / >50 ms / max ms / n',
    ...rows.map((row, i) => {
      const s = report.legs[i] ?? report.total
      return [...row, s.worst.toFixed(1), s.frames].join(' / ')
    }),
  ].join('\n')
  card.innerHTML = `
    <div class="rc-meta"><span></span><span></span></div>
    <table><thead><tr><th>${copy.scene}</th><th>FPS</th><th>P95 ms</th><th>&gt;50 ms</th></tr></thead>
    <tbody>${rows.map(([name, fps, p95, n]) => `<tr><th scope="row">${name}</th><td>${fps}</td><td>${p95}</td><td>${n}</td></tr>`).join('')}</tbody></table>
    <p class="rc-note">${copy.note}</p>
    <footer><button>${copy.copy}</button><button>${copy.back}</button></footer>`
  card.querySelector('.rc-meta span')!.textContent = stamp
  card.querySelector('.rc-meta span:last-child')!.textContent = screen
  const [send, back] = card.querySelectorAll('button')
  back.onclick = close
  send.onclick = async () => {
    try {
      await navigator.clipboard.writeText(text)
      send.textContent = copy.copied
    } catch {
      // A local WKWebView may not offer the Clipboard API. Give iOS a
      // selectable field instead. Nothing is written to disk or sent.
      let box = card.querySelector('textarea')
      if (!box) {
        box = document.createElement('textarea')
        box.readOnly = true
        box.value = text
        box.setAttribute('aria-label', copy.manual)
        card.appendChild(box)
      }
      send.textContent = copy.manual
      box.focus()
      box.select()
      box.setSelectionRange(0, text.length)
      box.scrollIntoView({ block: 'nearest' })
    }
  }
  send.focus({ preventScroll: true })
}

export function rideCheckDialog(start: (view: CheckViewer) => void, cancel: () => void, dismiss: () => void) {
  const copy = COPY[getLocale()]
  const el = document.createElement('div')
  el.className = 'overlay ride-check'
  el.setAttribute('role', 'dialog')
  el.setAttribute('aria-modal', 'true')
  el.setAttribute('aria-label', copy.title)
  const card = document.createElement('div')
  card.className = 'overlay-card rc-card'
  el.appendChild(card)
  let state: 'ready' | 'running' | 'done' = 'ready'
  const close = () => {
    if (state === 'ready') dismiss()
    else if (state === 'running') cancel()
    else location.reload()
  }
  card.innerHTML = `<h2>${copy.title}</h2><p>${copy.intro}</p><footer><button>${copy.start}</button><button>${t('about.back')}</button></footer>`
  const [begin, back] = card.querySelectorAll('button')
  back.onclick = close
  begin.onclick = () => {
    state = 'running'
    el.classList.add('rc-active')
    card.innerHTML = `<span role="status"></span><button>${copy.cancel}</button>`
    const stop = card.querySelector('button')!
    stop.onclick = close
    stop.focus({ preventScroll: true })
    start({
      progress: index => { card.querySelector('span')!.textContent = (index + 1) + '/' + CHECK_ROUTE.length + ' · ' + scene(index) },
      done: report => {
        state = 'done'
        el.classList.remove('rc-active')
        if (report) showReport(card, report, close)
        else {
          card.innerHTML = `<h2>${copy.title}</h2><p>${copy.retry}</p><button>${copy.back}</button>`
          const home = card.querySelector('button')!
          home.onclick = close
          home.focus({ preventScroll: true })
        }
      },
    })
  }
  return { el, close }
}
