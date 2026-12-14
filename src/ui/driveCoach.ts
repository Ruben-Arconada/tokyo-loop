import { markNote, type MarkNote } from './markNote.ts'
import { DriveGuide, type Cue } from '../game/driveGuide.ts'
import { approachCardKmh } from '../game/approachCard.ts'
import { notchLabel, type Train } from '../game/Train.ts'
import type { Track } from '../game/Track.ts'
import { t, onLocaleChange } from '../i18n/index.ts'
import { readFlagPref, readEnumPref, writePref } from '../storage.ts'
import type { DoorPhase } from './doorButton.ts'

type ShowCard = (kmh: number | null, note?: MarkNote | null) => void

const SEEN = 'yamanote-drive-coach'
const CARD_SEEN = 'yamanote-mark-lesson-v1'
const INSTRUCTOR = 'yamanote-instructor-v1'
const GUIDED_STOPS = 'yamanote-instructor-stops-v1'

export interface LessonTransfer {
  phase: 'waiting' | 'alighting' | 'boarding' | 'done'
  alightLeft: number
  boardLeft: number
  alighted: number
  boarded: number
}

/** Match updateTransfer's actual doorway, including a stop with nobody
 * waiting. The boarding timer can still be running after the last rider. */
export function passengerCue(tr: LessonTransfer, opening: number) {
  if (opening < .6 || tr.phase === 'waiting') return 'opening'
  if (tr.phase === 'alighting' && tr.alightLeft > 0) return 'alighting'
  if (tr.phase === 'boarding' && tr.boardLeft > 0) return 'boarding'
  return 'clear'
}

/** One live line, independent of the three simultaneous score notifications. */
export class DriveCoach {
  private guide: DriveGuide | null = null
  private cue: Cue | ReturnType<typeof passengerCue> = null
  private guidedStops: number
  private off = -1
  private on = -1
  private readonly line: HTMLDivElement
  private readonly track: Track
  private readonly dt: number

  private readonly showCard?: ShowCard
  private introduceCard: boolean
  private cardShown = false
  private cardSpeed = 0
  private note: MarkNote | null = null
  private cardStation = -1
  private cardRail = ''
  private choice: 'ask' | '1' | '0' = 'ask'
  private analog = true

  constructor(mount: HTMLElement, track: Track, dt: number, canonical: boolean, showCard?: ShowCard) {
    this.showCard = showCard
    this.track = track
    this.dt = dt
    this.line = document.createElement('div')
    this.line.className = 'drive-coach'
    this.line.setAttribute('role', 'status')
    this.line.setAttribute('aria-atomic', 'true')
    this.line.hidden = true
    mount.appendChild(this.line)
    // Returning drivers get one paper lesson without repeating the
    // introductory controls or changing their saved instrument choice.
    this.choice = canonical ? '0' : readEnumPref(INSTRUCTOR, ['1', '0', 'ask'], 'ask')
    this.guidedStops = this.instructor ? Number(readEnumPref(GUIDED_STOPS, ['0', '1', '2'], '0')) : 0
    this.introduceCard = this.choice === 'ask' && !readFlagPref(CARD_SEEN, false)
    if (this.choice === '1' || (this.choice === 'ask' && !readFlagPref(SEEN, false))) this.replay()
    onLocaleChange(() => this.paint())
  }

  get active() {
    return this.guide !== null
  }

  get instructor() { return this.choice === '1' }
  get shouldAsk() { return this.choice === 'ask' }
  get referenceKmh() { return this.cardStation >= 0 ? this.cardSpeed : null }

  chooseInstructor(enabled: boolean) {
    this.choice = enabled ? '1' : '0'
    writePref(INSTRUCTOR, this.choice)
    this.guidedStops = 0
    writePref(GUIDED_STOPS, '0')
    this.finish(false)
    if (enabled) this.replay()
  }

  /** Called once after both leaves shut at a served station. Keep the
   * previous two credits until the driver actually answers the question. */
  completedStop() {
    if (!this.analog || !this.instructor || !this.active) return false
    if (this.guidedStops === 2) return true
    writePref(GUIDED_STOPS, String(++this.guidedStops))
    return false
  }

  replay() {
    this.guide = new DriveGuide(this.track, this.dt)
  }

  finish(remember = true) {
    // Closing the doors ends the original one-shot guide. A driver who
    // asked for an instructor keeps the lesson across station changes.
    if (remember && this.analog && this.instructor) {
      this.clearCard()
      return
    }
    if (!this.guide && !this.introduceCard) return
    if (remember && this.cardShown && this.introduceCard) writePref(CARD_SEEN, '1')
    this.introduceCard = false
    this.cardShown = false
    this.clearCard()
    if (!this.guide) return
    this.guide = null
    this.cue = null
    this.paint()
    if (remember) writePref(SEEN, '1')
  }

  update(train: Readonly<Train>, phase: DoorPhase, analog = false, transfer: LessonTransfer | null = null) {
    // The full instrument panel has its own one-shot guide. Changing
    // panels must neither enable it nor overwrite the instructor choice.
    if (analog !== this.analog) {
      this.analog = analog
      if (!this.shouldAsk) {
        this.finish(false)
        if (analog && this.instructor) this.replay()
      }
    }
    if (!this.guide && !this.introduceCard) return
    if (analog && phase === 'idle' && this.showCard) {
      const changed = this.cardStation !== train.targetStationIndex || this.cardRail !== train.railCondition
      if (changed) {
        this.cardStation = train.targetStationIndex
        this.cardRail = train.railCondition
        this.cardSpeed = approachCardKmh(this.track, this.cardStation, train.railCondition)
      }
      const note = train.boardPass ? markNote(train.signedDistanceToMark) : null
      if (changed || note !== this.note) {
        this.cardShown = true
        this.note = note
        this.showCard(this.cardSpeed, note)
      }
    } else this.clearCard()
    if (!this.guide) return
    const showFlow = analog && this.instructor && transfer && (phase === 'boarding' || phase === 'can-close')
    if (showFlow && (this.off !== transfer.alighted || this.on !== transfer.boarded)) {
      this.off = transfer.alighted
      this.on = transfer.boarded
      // Only announce a change of phase. Numbers on the paper tick quietly.
      this.line.dataset.flow = '↓ ' + this.off + '   ↑ ' + this.on
    } else if (!showFlow && this.off >= 0) {
      this.off = this.on = -1
      delete this.line.dataset.flow
    }
    const cue = showFlow && phase === 'boarding'
      ? passengerCue(transfer, train.doorsOpenAmount)
      : this.guide.cue(train, phase, analog)
    if (cue === this.cue) return
    this.cue = cue
    this.paint()
  }

  private clearCard() {
    if (this.cardStation < 0) return
    this.cardStation = -1
    this.note = null
    this.showCard?.(null)
  }

  private paint() {
    const cue = this.cue
    this.line.hidden = cue === null
    if (cue === null) {
      this.line.textContent = ''
      return
    }
    this.line.dataset.cue = typeof cue === 'number' ? 'brake' : cue
    this.line.textContent = typeof cue === 'number'
      ? t('coach.brake', { notch: notchLabel(cue) })
      : t(`coach.${cue}`)
  }
}
