import { markNote, type MarkNote } from './markNote.ts'
import { DriveGuide, type Cue } from '../game/driveGuide.ts'
import { approachCardKmh } from '../game/approachCard.ts'
import { notchLabel, type Train } from '../game/Train.ts'
import type { Track } from '../game/Track.ts'
import { t, onLocaleChange } from '../i18n/index.ts'
import { readFlagPref, writePref } from '../storage.ts'
import type { DoorPhase } from './doorButton.ts'

type ShowCard = (kmh: number | null, note?: MarkNote | null) => void

const SEEN = 'yamanote-drive-coach'
const CARD_SEEN = 'yamanote-mark-lesson-v1'

/** One live line, independent of the three simultaneous score notifications. */
export class DriveCoach {
  private guide: DriveGuide | null = null
  private cue: Cue = null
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
    this.introduceCard = !canonical && !readFlagPref(CARD_SEEN, false)
    if (!canonical && !readFlagPref(SEEN, false)) this.replay()
    onLocaleChange(() => this.paint())
  }

  get active() {
    return this.guide !== null
  }

  replay() {
    this.guide = new DriveGuide(this.track, this.dt)
  }

  finish(remember = true) {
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

  update(train: Readonly<Train>, phase: DoorPhase, analog = false) {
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
    const cue = this.guide.cue(train, phase, analog)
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
