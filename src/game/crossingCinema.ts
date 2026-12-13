import * as THREE from 'three'
import { SPEED_SCALE } from './Train.ts'
import { CLEAR_TAIL } from './fumikiri.ts'
import type { CinemaMode } from './cinemaSettings.ts'

const { smoothstep, clamp, degToRad, radToDeg } = THREE.MathUtils
export type CinemaState = 'idle' | 'offer' | 'playing'

/** A temporary lens. Keep enough horizontal angle for both the gate and
 * the first car when the phone is rotated during the pass. */
export function crossingFov(aspect: number) {
  return clamp(radToDeg(2 * Math.atan(Math.tan(degToRad(29)) / aspect)), 46, 105)
}

/**
 * One pass, two shots on the same side of the tracks. All cues are relative
 * to the centre of the moving consist, like Fumikiri. Only the small hold
 * after the arms lift and the slow-train timeout use elapsed simulation time.
 */
export class CrossingCinema {
  state: CinemaState = 'idle'
  private spent = false
  private elapsed = 0
  private clear = 0
  private remaining = Infinity
  private readonly aim = new THREE.Vector3()

  get playing() { return this.state === 'playing' }

  private play() {
    this.state = 'playing'
    this.spent = true
    this.elapsed = this.clear = 0
  }

  accept() {
    if (this.state === 'offer') this.play()
  }

  cancel() {
    this.state = 'idle'
  }

  step(dt: number, d: number, kmh: number, mode: CinemaMode, inCab: boolean, gate: number) {
    this.remaining = d
    if (d > 220 || d < -135) {
      this.spent = false
      this.state = 'idle'
      return
    }
    if (mode === 'off') return this.cancel()
    if (this.playing) {
      this.elapsed += dt
      if (d < -CLEAR_TAIL && gate === 0) this.clear += dt
      // Avoid holding the view on an empty road, a stopped train or a
      // slow crawl. Always restore the driving view well before JL10.
      if (this.clear > .22 || d < -90 || kmh < 4 || this.elapsed >= 12) this.cancel()
      return
    }
    this.state = 'idle'
    if (this.spent || !inCab || kmh < 8 || d < 12) return
    const speed = kmh * SPEED_SCALE
    if (mode === 'manual') {
      if (d <= clamp(speed * 7.7, 85, 180)) this.state = 'offer'
    } else if (d >= 38 && d <= clamp(speed * 4.8, 48, 142)) {
      this.play()
    }
  }

  /** A slight push towards the waiting drivers, then a reverse angle
   * timed to the nose entering the road. Use the actual sloping yard frame. */
  place(camera: THREE.PerspectiveCamera, frame: THREE.Matrix4, motion: number) {
    const d = this.remaining
    const narrow = 1 - smoothstep(camera.aspect, .55, 1.65)
    const push = motion * (1 - smoothstep(d, 40, 120))
    const follow = motion * (1 - smoothstep(d, -62, 34))
    const pass = 1 - smoothstep(Math.abs(d), 20, 42)
    const shake = .018 * motion * pass * (Math.sin(1.7 * d) + .5 * Math.sin(3.35 * d))
    if (d > 33) {
      camera.position.set(14.65 - push, 3.85 + 2.4 * narrow - .36 * push, 8.6 + narrow)
      this.aim.set(5.85 - .55 * push, 1.9, -1.65 + 1.25 * narrow)
    } else {
      camera.position.set(14.5 - .64 * follow, 4.65 + narrow * 3.1 - .35 * follow + shake, -10.77 + 1.15 * follow)
      this.aim.set(4.68 - .67 * follow, 1.85 + .22 * shake, -1.75 + 1.65 * follow - .5 * narrow)
    }
    camera.position.applyMatrix4(frame)
    camera.lookAt(this.aim.applyMatrix4(frame))
  }
}
