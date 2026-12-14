import { MAX_NOTCH, MIN_NOTCH, notchLabel } from '../game/Train'
import { controlHaptic } from '../game/rideHaptics'
import { leverGrabOffset, notchAtFraction, notchFraction, railFractionAt } from './leverScale'
import { LookDrag } from './lookDrag'
import { isNonPointerClick } from './ebrakeActivation'
import { t, onLocaleChange } from '../i18n'

export interface ControlsCallbacks {
  onNotchChange: (notch: number) => void
  onLook?: (dx: number, dy: number, tapping: boolean) => void
  onViewTap?: (x: number, y: number) => void
  onViewTapCancel?: () => void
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
  private ebrake: HTMLButtonElement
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
        <div class="controller-notches" aria-hidden="true"></div>
        <div class="controller-track" role="slider" aria-orientation="vertical" tabindex="0" aria-valuemin="${MIN_NOTCH}" aria-valuemax="${MAX_NOTCH}">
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
    this.ebrake = this.root.querySelector('.controller-eb')!
    const nameControls = () => {
      this.ebrake.setAttribute('aria-label', t('hud.ebrake'))
      this.track.setAttribute('aria-label', t('hud.lever'))
      this.paint()
    }
    nameControls()
    onLocaleChange(nameControls)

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
      // These short engraved marks follow the same scale as the hit test.
      // They're still visible when there isn't space to print 14 labels.
      const mark = document.createElement('i')
      mark.className = 'lever-mark' + (major ? ' lever-anchor' : '')
      mark.setAttribute('aria-hidden', 'true')
      mark.style.setProperty('--level', String(notchFraction(n, MIN_NOTCH, MAX_NOTCH)))
      mark.style.setProperty('--ink', n === MIN_NOTCH ? '#ffae65' : n < 0 ? '#e38a73' : n === 0 ? '#eff7ff' : '#a9df75')
      this.track.appendChild(mark)
    }

    this.bindPointer()
    this.bindKeyboard()
    this.bindEmergency()
    this.bindLook(mount)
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
      if (e.target === this.track) {
        const to = { ArrowRight: this.notch + 1, ArrowLeft: this.notch - 1, Home: MIN_NOTCH, End: MAX_NOTCH }
        if (Object.hasOwn(to, e.code)) {
          e.preventDefault()
          this.setNotch(to[e.code as keyof typeof to])
          return
        }
      }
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

  /** Tap on the physical key in the 3D cab. */
  pressEmergency() {
    this.setNotch(MIN_NOTCH)
  }

  private bindEmergency() {
    const btn = this.ebrake
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      this.setNotch(MIN_NOTCH)
    })
    // Enter on the focused button, or an assistive technology's bare click.
    // Not the click that ends a touch: see ebrakeActivation.ts.
    btn.addEventListener('click', (e) => {
      if (isNonPointerClick(e as MouseEvent)) this.setNotch(MIN_NOTCH)
    })
  }

  private bindLook(mount: HTMLElement) {
    // The drag belongs to ONE pointer id (see lookDrag.ts). These listeners
    // sit on the mount, where every pointer on the page bubbles through —
    // including the one driving the lever.
    const drag = new LookDrag()
    let pressedAt = 0
    mount.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      const target = e.target as Element
      // .controls-layer covers both the lever group and the E-brake button
      // (now independent siblings, not nested) — excluding the wrapper
      // keeps a tap on either from also starting a look-drag. A hint card is
      // dismissed by tapping it, which must not swing the camera either.
      if (target.closest('.controls-layer, .hud, .overlay, .hint-card')) {
        this.cb.onViewTapCancel?.()
        return
      }
      if (!drag.begin(e.pointerId, e.clientX, e.clientY)) return
      pressedAt = e.timeStamp
      // So a mouse drag that leaves the window still gets its release.
      capturePointer(target, e.pointerId)
    })
    mount.addEventListener('pointermove', (e) => {
      if (drag.move(e.pointerId, e.clientX, e.clientY)) {
        this.cb.onLook?.(drag.dx, drag.dy, drag.isTap(e.pointerId, e.clientX, e.clientY))
      }
    })
    // Only the looking pointer's own release ends the look. iOS cancels a
    // gesture for the home bar or a notification; that clears it too, so the
    // view never stays glued to a finger that is gone.
    const end = (e: PointerEvent) => {
      if (drag.end(e.pointerId)) this.cb.onViewTapCancel?.()
    }
    mount.addEventListener('pointerup', e => {
      const tap = e.timeStamp - pressedAt < 600 && drag.isTap(e.pointerId, e.clientX, e.clientY)
      if (!tap) return end(e)
      drag.end(e.pointerId)
      this.cb.onViewTap?.(e.clientX, e.clientY)
    })
    mount.addEventListener('pointercancel', end)
    mount.addEventListener('pointerleave', end)
  }

  private setNotch(n: number, byHand = true) {
    const clamped = Math.min(MAX_NOTCH, Math.max(MIN_NOTCH, n))
    // A lever reports a move when it lands in a DIFFERENT detent, and only
    // then. This runs on every pointermove and every key auto-repeat; telling
    // the game each time meant a detent click (five to ten audio nodes) per
    // event — a buzz instead of one click per notch, at the exact moment the
    // driver is braking for a platform.
    if (clamped === this.notch) return
    this.notch = clamped
    this.paint()
    if (byHand) controlHaptic(this.notch === MIN_NOTCH ? 'emergency' : 'notch')
    this.cb.onNotchChange(this.notch)
  }

  /** Puts the handle on its detent. The position is a fraction; the stylesheet turns it into pixels. */
  private paint() {
    this.handle.style.setProperty('--lever-f', String(notchFraction(this.notch, MIN_NOTCH, MAX_NOTCH)))
    const label = notchLabel(this.notch)
    this.labelEl.textContent = label
    this.track.setAttribute('aria-valuenow', String(this.notch))
    this.track.setAttribute('aria-valuetext', this.notch === MIN_NOTCH ? t('hud.ebrake')
      : this.notch === 0 ? t('hud.neutral') : t(this.notch > 0 ? 'hud.power' : 'hud.brake', { label }))
    this.handle.classList.toggle('controller-handle-brake', this.notch < 0)
    this.handle.classList.toggle('controller-handle-power', this.notch > 0)
    this.handle.classList.toggle('controller-handle-eb', this.notch === MIN_NOTCH)
    this.ebrake.setAttribute('aria-pressed', String(this.notch === MIN_NOTCH))
  }

  /** External sync, e.g. after the physics layer clamps notch to 0 for doors. */
  syncNotch(n: number) {
    if (n !== this.notch) this.setNotch(n, false)
  }
}
