import { MAX_NOTCH, MIN_NOTCH, notchLabel } from '../game/Train'
import { leverGrabOffset, notchAtFraction, notchFraction, railFractionAt } from './leverScale'
import { LookDrag } from './lookDrag'
import { t, onLocaleChange } from '../i18n'

export interface ControlsCallbacks {
  onNotchChange: (notch: number) => void
  onLook?: (dx: number, dy: number) => void
}

/**
 * How far past the handle's own edge a press still counts as picking it up
 * rather than as "send the lever here". A thumb lands a few pixels off.
 */
const GRAB_SLOP_PX = 8

/**
 * Pointer capture keeps a drag alive after the finger leaves the element, but
 * it is a convenience, not the gesture: a synthetic event (automation) or a
 * pointer the browser already released has nothing to capture and throws.
 * That must not abort a press that has already been accepted.
 */
function capturePointer(el: Element, pointerId: number) {
  try {
    el.setPointerCapture(pointerId)
  } catch {
    // No active pointer with that id — the drag simply ends at the edge.
  }
}

/**
 * Builds the on-screen "wan-handle" master controller (the single lever real
 * Japanese EMUs use for both power and brake) plus keyboard bindings, and a
 * drag-to-look zone over the main viewport.
 */
export class Controls {
  private notch = 0
  private root: HTMLDivElement
  private handle: HTMLDivElement
  private track: HTMLDivElement
  private labelEl: HTMLDivElement
  private cb: ControlsCallbacks

  constructor(mount: HTMLElement, cb: ControlsCallbacks) {
    this.cb = cb
    // A neutral full-viewport layer (same pattern as UI's .hud) so the lever
    // group and the E-brake button can each be positioned independently
    // against opposite screen edges instead of sharing one flex group.
    this.root = document.createElement('div')
    this.root.className = 'controls-layer'
    this.root.innerHTML = `
      <div class="controller">
        <div class="controller-notches"></div>
        <div class="controller-track">
          <div class="controller-handle"><span class="controller-handle-label">N</span></div>
        </div>
      </div>
      <button class="controller-eb">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 2 L22 20 L2 20 Z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="16" x2="12" y2="16.01" />
        </svg>
      </button>
    `
    mount.appendChild(this.root)

    this.track = this.root.querySelector('.controller-track')!
    this.handle = this.root.querySelector('.controller-handle')!
    this.labelEl = this.handle.querySelector('.controller-handle-label')!
    // The E-brake is an icon, so its spoken name is all the text it has — and
    // it follows the interface language like the rest of the screen. (The
    // notch codes on the scale do not: N, P1–P5, B1–B7 and EB are what is
    // printed on the handle of a real train, in any country.)
    const ebrake = this.root.querySelector('.controller-eb')!
    const nameEbrake = () => ebrake.setAttribute('aria-label', t('hud.ebrake'))
    nameEbrake()
    onLocaleChange(nameEbrake)

    // The printed scale. Each tick is pinned by the SAME fraction the handle
    // uses (see leverScale.ts), so a label cannot sit anywhere but beside its
    // notch. It used to be a flex column in `column-reverse`, which read EB at
    // the top while the handle put P5 there.
    const notchesEl = this.root.querySelector('.controller-notches')!
    for (let n = MAX_NOTCH; n >= MIN_NOTCH; n--) {
      const tick = document.createElement('div')
      // The three anchors of the scale survive on a rail too short for all 14.
      const major = n === 0 || n === MIN_NOTCH || n === MAX_NOTCH
      tick.className = 'controller-tick' + (n === 0 ? ' controller-tick-zero' : '') + (major ? ' controller-tick-major' : '')
      tick.textContent = notchLabel(n)
      tick.style.setProperty('--lever-f', String(notchFraction(n, MIN_NOTCH, MAX_NOTCH)))
      notchesEl.appendChild(tick)
    }

    this.bindPointer()
    this.bindKeyboard()
    this.bindEmergency()
    this.bindLook(mount)
    // Paint only: the lever is born in N and nothing has moved yet, so there
    // is no change to report (and no detent to click) at construction.
    this.paint()
  }

  private bindPointer() {
    // One pointer drives the lever from its press to its own release. The
    // rail's box is measured once per gesture, not once per move.
    let pointerId: number | null = null
    let grabOffset = 0
    let railTop = 0
    let railHeight = 0
    let pad = 0
    const notchAt = (clientY: number) =>
      notchAtFraction(railFractionAt(clientY - grabOffset, railTop, railHeight, pad), MIN_NOTCH, MAX_NOTCH)

    // Everything listens on the RAIL. The handle is its child, so a press on
    // either arrives here; with the listeners on the handle alone, a press on
    // the bare rail moved the lever once and then went deaf — the pointer was
    // (implicitly) captured by the rail, whose moves never reach a child.
    this.track.addEventListener('pointerdown', (e) => {
      if (pointerId !== null) return
      if (e.pointerType === 'mouse' && e.button !== 0) return
      const grip = this.handle.getBoundingClientRect()
      // The box the stylesheet's percentages resolve against: the rail INSIDE
      // its border.
      const top = this.track.getBoundingClientRect().top + this.track.clientTop
      const height = this.track.clientHeight
      // The end pad is the stylesheet's (`--lever-pad`: half the handle, a CSS
      // size). The rail carries it as its block padding precisely so it can be
      // read here: a computed padding is always plain pixels, whatever the
      // variable behind it is made of.
      pad = parseFloat(getComputedStyle(this.track).paddingBottom) || 0
      if (height - 2 * pad <= 0) return // not laid out — nothing to map against
      railTop = top
      railHeight = height
      pointerId = e.pointerId
      const offset = leverGrabOffset(e.clientY, grip.top + grip.height / 2, grip.height / 2, GRAB_SLOP_PX)
      grabOffset = offset ?? 0
      this.handle.classList.add('dragging')
      // The printed scale is only up while a hand is on the lever in the
      // landscape HUD (style.css): the handle's own label carries the notch.
      this.root.classList.add('lever-held')
      capturePointer(this.track, e.pointerId)
      // Taking hold of the handle moves nothing; pressing the bare rail sends
      // the lever to the finger and keeps following it.
      if (offset === null) this.setNotch(notchAt(e.clientY))
    })
    this.track.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pointerId) return
      this.setNotch(notchAt(e.clientY))
    })
    const release = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return
      pointerId = null
      this.handle.classList.remove('dragging')
      this.root.classList.remove('lever-held')
    }
    this.track.addEventListener('pointerup', release)
    this.track.addEventListener('pointercancel', release)
    this.track.addEventListener('lostpointercapture', release)
  }

  private bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      // A browser shortcut is not a lever move: Cmd+S must not brake. (Dialogs
      // and the start screen are fenced off upstream, in UI's capture-phase
      // listener, which is where the open dialogs are known.)
      if (e.ctrlKey || e.metaKey || e.altKey) return
      switch (e.code) {
        case 'ArrowUp':
        case 'KeyW':
          e.preventDefault()
          this.setNotch(this.notch + 1)
          break
        case 'ArrowDown':
        case 'KeyS':
          e.preventDefault()
          this.setNotch(this.notch - 1)
          break
        case 'Space':
          e.preventDefault()
          this.setNotch(MIN_NOTCH)
          break
        case 'KeyN':
          this.setNotch(0)
          break
      }
    })
  }

  private bindEmergency() {
    const btn = this.root.querySelector('.controller-eb')!
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      this.setNotch(MIN_NOTCH)
    })
  }

  private bindLook(mount: HTMLElement) {
    // The drag belongs to ONE pointer id (see lookDrag.ts). These listeners
    // sit on the mount, where every pointer on the page bubbles through —
    // including the one driving the lever.
    const drag = new LookDrag()
    mount.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      const target = e.target as Element
      // .controls-layer covers both the lever group and the E-brake button
      // (now independent siblings, not nested) — excluding the wrapper
      // keeps a tap on either from also starting a look-drag. A hint card is
      // dismissed by tapping it, which must not swing the camera either.
      if (target.closest('.controls-layer, .hud, .overlay, .hint-card')) return
      if (!drag.begin(e.pointerId, e.clientX, e.clientY)) return
      // So a mouse drag that leaves the window still gets its release.
      capturePointer(target, e.pointerId)
    })
    mount.addEventListener('pointermove', (e) => {
      if (drag.move(e.pointerId, e.clientX, e.clientY)) this.cb.onLook?.(drag.dx, drag.dy)
    })
    // Only the looking pointer's own release ends the look. iOS cancels a
    // gesture for the home bar or a notification; that clears it too, so the
    // view never stays glued to a finger that is gone.
    const end = (e: PointerEvent) => drag.end(e.pointerId)
    mount.addEventListener('pointerup', end)
    mount.addEventListener('pointercancel', end)
    mount.addEventListener('pointerleave', end)
  }

  private setNotch(n: number) {
    const clamped = Math.min(MAX_NOTCH, Math.max(MIN_NOTCH, n))
    // A lever reports a move when it lands in a DIFFERENT detent, and only
    // then. This runs on every pointermove and every key auto-repeat; telling
    // the game each time meant a detent click (five to ten audio nodes) per
    // event — a buzz instead of one click per notch, at the exact moment the
    // driver is braking for a platform.
    if (clamped === this.notch) return
    this.notch = clamped
    this.paint()
    if (this.notch === MIN_NOTCH) navigator.vibrate?.([0, 25, 15, 25])
    else navigator.vibrate?.(8)
    this.cb.onNotchChange(this.notch)
  }

  /** Puts the handle on its detent. The position is a fraction; the stylesheet turns it into pixels. */
  private paint() {
    this.handle.style.setProperty('--lever-f', String(notchFraction(this.notch, MIN_NOTCH, MAX_NOTCH)))
    this.labelEl.textContent = notchLabel(this.notch)
    this.handle.classList.toggle('controller-handle-brake', this.notch < 0)
    this.handle.classList.toggle('controller-handle-power', this.notch > 0)
    this.handle.classList.toggle('controller-handle-eb', this.notch === MIN_NOTCH)
  }

  /** External sync, e.g. after the physics layer clamps notch to 0 for doors. */
  syncNotch(n: number) {
    if (n !== this.notch) this.setNotch(n)
  }
}
