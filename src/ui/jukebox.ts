// ————————————————————————————————————————————————————————————————
// The listening screen: all thirty station jingles on one sheet, one tap each.
//
// A jingle is only heard in the game with the doors open at its own platform,
// and a lap is thirty stations: nobody can judge the set that way. Here the
// author sits with the phone and goes down the list — each one once, the next
// tap cutting the last — and «Before» plays what the published game draws for
// the same station, so the two can be compared ear to ear.
//
// A TESTER tool. Its caller builds it only behind `VITE_STORE_BUILD !== '1'`
// and tester mode, so a store bundle carries neither this module nor the
// tester catalogue it speaks through (i18n/tester.ts). It owns no sound: it
// asks through `play` and `stop`, and the engine decides whether anything can
// be heard right now.
// ————————————————————————————————————————————————————————————————

import { STATIONS, type StationDef } from '../data/stations'
import { getStationMelody } from '../data/melodies'
import { leadOf, stationJingle } from '../data/jingles'
import { tt } from '../i18n/tester'

export type JukeboxSource = 'new' | 'legacy'

export interface JukeboxDeps {
  /** Plays one pass and returns how many seconds until its last written note is over — 0 if nothing could sound. */
  play: (stationId: string, source: JukeboxSource) => number
  /** Cuts whatever is playing. */
  stop: () => void
  /** What the station is called in the interface language. */
  stationName: (station: StationDef) => string
  /** Whether the player has the game muted — the one reason for silence the screen can name. */
  muted: () => boolean
}

export interface Jukebox {
  el: HTMLDivElement
  /** Cuts the sound and forgets the queue. The caller runs it when the sheet closes. */
  halt: () => void
}

/**
 * The breath between two jingles of «all in a row». Longer than the gap of the
 * doors-open loop on purpose: the next one CUTS the last, and a struck voice
 * (the temple bell, the bowl) is still ringing well after its written end.
 */
const BETWEEN_S = 1.3

/**
 * «biwa · E yo» over «80 bpm · 4/4» — the score's own words, not interface
 * text. The instrument first: it is what the ear checks first. Two lines
 * (the style keeps the break), so nothing is cut on a narrow phone.
 */
function describe(stationId: string): string {
  const jingle = stationJingle(stationId)
  if (!jingle) return ''
  const { tonic, mode, bpm, meter } = jingle.def
  return `${leadOf(jingle).voice} · ${tonic} ${mode}\n${bpm} bpm · ${meter}`
}

/** The published generator hands eleven stations a melody with no pitch in it; the engine skips every note. */
function legacyIsSilent(stationId: string): boolean {
  return !getStationMelody(stationId).some((n) => n.freq)
}

export function buildJukebox(deps: JukeboxDeps): Jukebox {
  const el = document.createElement('div')
  el.className = 'overlay jukebox-overlay'
  el.innerHTML = `
    <div class="overlay-card jukebox-card" role="dialog" aria-modal="true">
      <h2 class="jukebox-title"></h2>
      <p class="atmo-hint jukebox-hint"></p>
      <div class="jukebox-bar">
        <button class="jukebox-all"></button>
        <button class="jukebox-stop"></button>
        <button class="btn-close"></button>
      </div>
      <p class="jukebox-status" role="status" aria-live="polite"></p>
      <ol class="jukebox-list">
        ${STATIONS.map(
          (_, i) => `
        <li class="jukebox-row" data-row="${i}">
          <span class="tl-badge">JL${String(i + 1).padStart(2, '0')}</span>
          <span class="jukebox-what"><span class="jukebox-name"></span><span class="jukebox-meta"></span></span>
          <button class="jukebox-play" data-play="${i}">▶</button>
          <button class="jukebox-legacy" data-legacy="${i}"></button>
        </li>`,
        ).join('')}
      </ol>
    </div>
  `
  // Close sits in the top bar, not under the list: with the phone held sideways the card is shorter than
  // its contents, and a Close at the bottom was clipped out of it — the only way out was a tap beside the card.

  // Everything a person reads goes in as text, never as markup.
  const rows = [...el.querySelectorAll<HTMLLIElement>('.jukebox-row')]
  const status = el.querySelector<HTMLParagraphElement>('.jukebox-status')!
  el.querySelector('.jukebox-card')!.setAttribute('aria-label', tt('jukebox.title'))
  el.querySelector('.jukebox-title')!.textContent = tt('jukebox.title')
  el.querySelector('.jukebox-hint')!.textContent = tt('jukebox.hint')
  el.querySelector('.jukebox-all')!.textContent = tt('jukebox.playAll')
  el.querySelector('.jukebox-stop')!.textContent = tt('jukebox.stop')
  el.querySelector('.btn-close')!.textContent = tt('jukebox.close')
  status.textContent = tt('jukebox.idle')
  STATIONS.forEach((station, i) => {
    const row = rows[i]
    const name = deps.stationName(station)
    row.querySelector('.jukebox-name')!.textContent = name
    row.querySelector('.jukebox-meta')!.textContent = describe(station.id)
    row.querySelector('.jukebox-play')!.setAttribute('aria-label', tt('jukebox.play', { station: name }))
    const legacy = row.querySelector<HTMLButtonElement>('.jukebox-legacy')!
    const silent = legacyIsSilent(station.id)
    legacy.textContent = tt(silent ? 'jukebox.legacySilent' : 'jukebox.legacy')
    // Left in the row and switched off, not removed: that eleven of them say «silent» IS the finding.
    legacy.disabled = silent
  })

  let timer: number | null = null
  let lit: HTMLElement | null = null

  const clear = () => {
    if (timer !== null) {
      window.clearTimeout(timer)
      timer = null
    }
    lit?.classList.remove('playing')
    lit = null
  }

  const halt = () => {
    clear()
    deps.stop()
    status.textContent = tt('jukebox.idle')
  }

  /**
   * Plays one, lights its row for as long as it sounds, and — in a run —
   * books the next. A pass that could not sound ends the run with the reason
   * on screen: counting down thirty silences would look like a broken screen.
   */
  const start = (index: number, source: JukeboxSource, run: boolean) => {
    clear()
    const station = STATIONS[index]
    const seconds = deps.play(station.id, source)
    if (seconds <= 0) {
      // Muted is one reason; a phone call, Siri or a trip to the background suspends the sound too, and
      // telling the tester to unmute a game that is not muted sends them looking for the wrong switch.
      status.textContent = tt(deps.muted() ? 'jukebox.muted' : 'jukebox.unavailable')
      return
    }
    lit = rows[index]
    lit.classList.add('playing')
    if (run) lit.scrollIntoView({ block: 'nearest' })
    const name = deps.stationName(station)
    status.textContent = source === 'legacy' ? tt('jukebox.playingLegacy', { station: name }) : tt('jukebox.playing', { station: name, n: index + 1, total: STATIONS.length })
    const last = index === STATIONS.length - 1
    timer = window.setTimeout(
      () => {
        timer = null
        if (run && !last) start(index + 1, source, true)
        else {
          clear()
          status.textContent = tt('jukebox.idle')
        }
      },
      (seconds + (run ? BETWEEN_S : 0.4)) * 1000,
    )
  }

  el.querySelector('.jukebox-all')!.addEventListener('click', () => start(0, 'new', true))
  el.querySelector('.jukebox-stop')!.addEventListener('click', halt)
  el.querySelectorAll<HTMLButtonElement>('[data-play]').forEach((btn) => {
    btn.addEventListener('click', () => start(Number(btn.dataset.play), 'new', false))
  })
  el.querySelectorAll<HTMLButtonElement>('[data-legacy]').forEach((btn) => {
    btn.addEventListener('click', () => start(Number(btn.dataset.legacy), 'legacy', false))
  })

  return { el, halt }
}
