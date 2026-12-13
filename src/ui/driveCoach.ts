import { DriveGuide, type Cue } from '../game/driveGuide.ts'
import { notchLabel, type Train } from '../game/Train.ts'
import type { Track } from '../game/Track.ts'
import { t, onLocaleChange } from '../i18n/index.ts'
import { readFlagPref, writePref } from '../storage.ts'
import type { DoorPhase } from './doorButton.ts'

const SEEN = 'yamanote-drive-coach'

/** One live line, independent of the three simultaneous score notifications. */
export class DriveCoach {
  private guide: DriveGuide | null = null
  private cue: Cue = null
  private readonly line: HTMLDivElement
  private readonly track: Track
  private readonly dt: number

  constructor(mount: HTMLElement, track: Track, dt: number, canonical: boolean) {
    this.track = track
    this.dt = dt
    this.line = document.createElement('div')
    this.line.className = 'drive-coach'
    this.line.setAttribute('role', 'status')
    this.line.setAttribute('aria-atomic', 'true')
    this.line.hidden = true
    mount.appendChild(this.line)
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
    if (!this.guide) return
    this.guide = null
    this.cue = null
    this.paint()
    if (remember) writePref(SEEN, '1')
  }

  update(train: Readonly<Train>, phase: DoorPhase) {
    if (!this.guide) return
    const cue = this.guide.cue(train, phase)
    if (cue === this.cue) return
    this.cue = cue
    this.paint()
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
