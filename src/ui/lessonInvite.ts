import { paintApproachPlate } from '../game/approachPlate'
import { t } from '../i18n'
import { railIcon } from './railIcon'
import { printedDiamond } from './workingCard'
import './lessonInvite.css'

// The uniform cuff and pointing glove belong to the print. The two signs
// are the very same artwork the driver will see on the working card.
const illustration = `<div class="lesson-print" aria-hidden="true">
  <svg viewBox="0 0 240 140" fill="none" stroke="currentColor" stroke-width="2"
       stroke-linecap="round" stroke-linejoin="round">
    <path d="M92 124h92m7 0h25M113 115h82m9 0h31M95 133h48m13 0h12" stroke-width="1.5"/>
    <path d="M155 51h6v64h-6zM215 66h4v37h-4z" fill="#d5d3b9"/>
    <path d="M155 61h6v10h-6zM215 71h4v6h-4z" fill="currentColor"/>
    <path d="M125 94h59l6-5h40m-41 14h41M129 103h44" stroke-width="1.5"/>
    <path d="M101 26l-4-10m14 7 3-13m-1 48 7 7" stroke="#b04027" stroke-width="3"/>
    <g transform="rotate(-28 60 88)" stroke-width="2.6">
      <path fill="#fffdf0" d="M16 62l11 1c10-1 17-11 34-10 8 0 14 2 21 5l43 1
        c12 0 13 14 0 15l-37 2q6 5 1 13 3 6-4 12 0 8-7 11c-8 3-18 2-26 0l-27-7-10 1z"/>
      <path fill="#e1dfc9" stroke="none" d="M20 96c26-3 40 19 63 4v3q-3 14-32 6l-24-6-7 1z"/>
      <path d="M88 76H77c-12 0-12 13-1 13h13m-17-1c-10 3-8 13 1 13h12m-16 0q-6 7 3 12"/>
      <path fill="#fffdf0" d="M40 77c5-4 13-5 20-5l11 6c9 5 17-5 8-12l-12-9-6-1"/>
      <path d="M42 84q11-1 16-6M94 61l-1 5m5-5v3m14-2v4M56 61l-7 2m25 17 2 4m-5 10 2 3"
            stroke-width="1.5"/>
      <path fill="#fffdf0" d="M10 58h14l2 50H10z"/>
      <path fill="#233d47" d="M-40 54h57v58h-57z"/>
      <path fill="#ebbd63" d="M3 54h7v58H3z" stroke-width="1.5"/>
    </g>
  </svg>
  <canvas width="128" height="96"></canvas>
  ${printedDiamond}
</div>`

export function lessonInvite(review = false): HTMLDivElement {
  const el = document.createElement('div')
  el.className = 'overlay lesson-invite'
  el.setAttribute('role', 'dialog')
  el.setAttribute('aria-modal', 'true')
  el.setAttribute('aria-labelledby', 'lesson-heading lesson-ask')
  el.setAttribute('aria-describedby', 'lesson-promise lesson-remember')
  el.innerHTML = `
    <div class="lesson-card">
      <header>
        ${railIcon('cab')}
        <span id="lesson-heading">${t('lesson.heading')}</span>
        <span class="lesson-seal" lang="ja" aria-hidden="true">運転<br>教習</span>
      </header>
      ${illustration}
      <div class="lesson-copy">
        <h2 id="lesson-ask">${t(review ? 'lesson.again' : 'lesson.ask')}</h2>
        <p id="lesson-promise">${t(review ? 'lesson.progress' : 'lesson.promise')}</p>
        <p id="lesson-remember">${t(review ? 'lesson.resume' : 'lesson.remember')}</p>
      </div>
      <footer>
        <button type="button" class="lesson-yes">${t(review ? 'lesson.more' : 'lesson.yes')}</button>
        <button type="button" class="lesson-no">${t(review ? 'lesson.solo' : 'lesson.no')}</button>
      </footer>
    </div>`
  const plate = el.querySelector('canvas')!.getContext('2d')
  if (plate) paintApproachPlate(plate, 100)
  return el
}
