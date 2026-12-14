import { Vector3, type PerspectiveCamera } from 'three'
import { t, onLocaleChange } from '../i18n/index.ts'
import { APPROACH_BOARD_UNITS, FINAL_BOARD_UNITS, finalBoardKmh } from '../game/approachCard.ts'
import { finalBoard, stopSight } from '../game/stopDiamond.ts'
import { MIN_NOTCH, type Train } from '../game/Train.ts'
import type { LessonTarget } from '../game/driverGestures.ts'
import type { Scenery } from '../game/Scenery.ts'
import type { Track } from '../game/Track.ts'
import type { CabInterior } from '../game/CabInterior.ts'
import type { WindscreenClip } from '../game/windscreenClip.ts'

type Cue = 'speed' | 'far' | 'prepare' | 'target' | 'hundred' | 'thirty' | 'align' | 'beyond'
type Board = { centre: Vector3; at: number }
type Signs = { far?: Board; prepare?: Board; hundred?: Board }

/** All distances are measured from the scored stopping position. Do not
 * assume that every line has a full set of approach boards. */
export function lessonCue(d: number, speed: number, signs: Signs, departing: boolean): Cue | null {
  if (speed <= 0) return null
  if (d < -1) return 'beyond'
  if (d <= FINAL_BOARD_UNITS) return 'align'
  if (d <= 100) return 'thirty'
  if (d <= APPROACH_BOARD_UNITS) return null // printed arrow and side of the stop
  const to100 = d - (signs.hundred?.at ?? APPROACH_BOARD_UNITS)
  // Several platforms start within sight of the next board. Give the
  // driver a moment to move off before suggesting they prepare to brake.
  if (departing && speed < 20 && to100 > 32) return speed >= 10 ? 'speed' : null
  if (to100 <= 106) return signs.hundred && to100 > 0 ? 'hundred' : 'target'
  if (to100 < 150) return 'target'
  if (signs.prepare && d > signs.prepare.at && d <= signs.prepare.at + 128) return 'prepare'
  if (signs.far && d > signs.far.at && d <= signs.far.at + 112) return 'far'
  return null
}

function landmarks(track: Track, scenery: Scenery, station: number) {
  const marker = track.markerFor(station).tFraction
  const board = (distance: 100 | 250 | 500) => {
    const b = scenery.approachBoard(station, distance)
    if (!b) return
    const at = (marker - b.t) * track.getLength() + (APPROACH_BOARD_UNITS - 100)
    return { centre: new Vector3(b.x, b.y, b.z), at }
  }
  return {
    far: board(500), prepare: board(250), hundred: board(100),
    thirty: finalBoard(track, station), mark: stopSight(track, station),
  }
}

// Grease-pencil loop and index, left open to avoid covering the post or
// dividing the two halves. Project this frame's geometry, never a fixed reticle.
const loop = 'M39 7C21 2 3 12 4 25C5 43 40 47 44 27C47 13 32 4 17 9'
const index = 'M1 1L11 7L1 13L3 7Z'

export class CabLesson {
  private readonly root: HTMLDivElement
  private readonly caption: HTMLDivElement
  private readonly ring: SVGSVGElement
  private readonly pointer: SVGSVGElement
  private readonly a = new Vector3()
  private readonly b = new Vector3()
  private readonly track: Track
  private readonly scenery: Scenery
  private readonly cab: CabInterior
  private station = -1
  private rail = ''
  private signs!: ReturnType<typeof landmarks>
  private dial!: ReturnType<CabInterior['speedReference']>
  private speed = 0
  private finalSpeed = 0
  private outsideSpeed: number | null = null

  /** The 30 m enamel is facing away from an outside observer. Reuse its
   * lesson on the destination card only for the duration of this cue. */
  get outsideReference(): number | null { return this.outsideSpeed }
  private cue: Cue | null = null
  private departing = false
  private desk = true

  constructor(mount: HTMLElement, track: Track, scenery: Scenery, cab: CabInterior) {
    this.track = track
    this.scenery = scenery
    this.cab = cab
    this.root = document.createElement('div')
    this.root.className = 'cab-lesson'
    this.root.hidden = true
    this.root.innerHTML = '<div role="status" aria-atomic="true"></div>' +
      '<svg class="lesson-loop" aria-hidden="true" viewBox="0 0 48 48" fill="none" stroke-linecap="round">' +
      '<path stroke="#fff5ce" stroke-width="4" d="' + loop + '"/><path stroke="#bc3d1c" stroke-width="2.1" d="' + loop + '"/></svg>' +
      '<svg class="lesson-index" aria-hidden="true" viewBox="0 0 14 14"><path fill="#ffc149" stroke="#382416" stroke-width="1.5" d="' + index + '"/></svg>'
    this.caption = this.root.querySelector('div')!
    this.ring = this.root.querySelector('.lesson-loop')!
    this.pointer = this.root.querySelector('.lesson-index')!
    mount.appendChild(this.root)
    onLocaleChange(() => this.paint())
  }

  private paint() {
    const cue = this.cue
    this.root.hidden = cue === null
    if (!cue) {
      this.caption.textContent = ''
      return
    }
    this.root.dataset.lesson = cue
    this.caption.textContent = t(cue === 'thirty' && !this.desk ? 'lesson.thirtyFull' : `lesson.${cue}`, { kmh: this.speed })
  }

  /** Pointer touches the OUTSIDE of the bevel and points towards the
   * suggested graduation. It never follows or replaces the actual needle. */
  private indicateSpeed(camera: PerspectiveCamera) {
    const { centre, rim } = this.dial
    const matrix = this.cab.group.matrixWorld
    const c = this.a.copy(centre).applyMatrix4(matrix).project(camera)
    const p = this.b.copy(rim).applyMatrix4(matrix).project(camera)
    const angle = Math.atan2(p.y - c.y, (c.x - p.x) * camera.aspect)
    this.pointer.style.left = (p.x + 1) * 50 + '%'
    this.pointer.style.top = (1 - p.y) * 50 + '%'
    this.pointer.style.transform = 'translate(-50%, -50%) rotate(' + angle + 'rad) translateX(-6px)'
    this.pointer.style.display = Math.abs(p.x) < .96 && Math.abs(p.y) < .96 && p.z < 1 ? '' : 'none'
  }

  private circle(camera: PerspectiveCamera, glass: WindscreenClip, cue: Cue) {
    const { mark } = this.signs
    const spot = cue === 'align' ? mark.near.centre :
      cue === 'hundred' || cue === 'far' || cue === 'prepare' || cue === 'thirty' ? this.signs[cue]?.centre : null
    if (!spot) return false
    const p = this.a.copy(spot).project(camera)
    const metres = camera.position.distanceTo(spot)
    const size = cue === 'thirty' ? .8 : cue === 'align' ? 1 : 1.7
    let span = size / metres * camera.projectionMatrix.elements[5]
    if (cue === 'align') {
      const q = this.b.copy(mark.far.centre).project(camera)
      span += Math.hypot((q.x - p.x) * camera.aspect, q.y - p.y)
      p.lerp(q, .5)
    }
    if (metres < 6 || p.z >= 1 || p.z < -1 || p.x < glass.x0 + .045 || p.x > glass.x1 - .045 ||
      p.y < glass.y0 + .05 || p.y > glass.y1 - .05 || span > .38) return false
    this.ring.style.left = (p.x + 1) * 50 + '%'
    this.ring.style.top = (1 - p.y) * 50 + '%'
    this.ring.style.width = 'clamp(30px, calc(' + span * 70 + 'vh + 14px), 96px)'
    return true
  }

  update(train: Readonly<Train>, camera: PerspectiveCamera, glass: WindscreenClip, suggested: number | null,
    inside = true, desk = true): LessonTarget | null {
    this.outsideSpeed = null
    if (suggested === null || train.notch === MIN_NOTCH || train.speedKmh <= 0) {
      if (this.cue) {
        this.cue = null
        this.paint()
      }
      return null
    }
    const changed = this.station !== train.targetStationIndex
    if (changed) {
      this.station = train.targetStationIndex
      this.signs = landmarks(this.track, this.scenery, this.station)
      this.departing = train.speedKmh < 10
    }
    if (changed || this.rail !== train.railCondition) {
      this.rail = train.railCondition
      this.finalSpeed = finalBoardKmh(this.track, this.station, train.railCondition)
    }
    if (train.speedKmh >= 20 || train.notch < 0) this.departing = false
    const cue = lessonCue(train.signedDistanceToMark, train.speedKmh, this.signs, this.departing)
    const speed = cue === 'thirty' ? this.finalSpeed : suggested
    if (!inside && cue === 'thirty') this.outsideSpeed = speed
    // The instructor still points when seen from the platform. Only draw
    // grease-pencil marks through the driver's own windscreen.
    const caption = inside ? cue : null
    if (caption !== this.cue || speed !== this.speed || desk !== this.desk) {
      this.desk = desk
      this.cue = caption
      this.speed = speed
      if (caption) this.dial = this.cab.speedReference(speed)
      this.paint()
    }
    if (!cue) return null
    if (inside) {
      const speedCue = cue === 'target' || cue === 'speed' || cue === 'hundred' || cue === 'thirty'
      if (speedCue) this.indicateSpeed(camera)
      else this.pointer.style.display = 'none'
      const ring = this.circle(camera, glass, cue)
      this.ring.style.display = ring ? '' : 'none'
      if (!ring && cue !== 'speed' && cue !== 'target') return null
    }
    if (cue === 'speed' || cue === 'target') return 'speed'
    if (cue === 'beyond') return null
    if (cue === 'align') return this.signs.mark.side < 0 ? 'left' : 'right'
    if (cue === 'thirty') return this.signs.thirty.lateral < 0 ? 'left' : 'right'
    return 'left'
  }
}
