// One soft sag, never a sequence of flashes. The lamp can only lose light.
export const LAMP_ATTACK = 0.085
const RECOVERY = 0.32

export class ReadingLamp {
  private wait = 12
  private age = 0
  private strength = 0
  dip = 0

  settle() {
    this.dip = this.strength = 0
  }

  /** Count driving time, then wait for a real leading-axle contact. Returns
   * the level for the audio one-shot only on the frame that owns the clack. */
  step(dt: number, enabled: boolean, speedKmh: number, leading: number, joint: number): number {
    if (!enabled) {
      this.settle()
      return 0
    }
    if (dt <= 0) return 0
    if (this.strength > 0) {
      this.age += dt
      const u = this.age < LAMP_ATTACK
        ? this.age / LAMP_ATTACK
        : 1 - (this.age - LAMP_ATTACK) / RECOVERY
      if (u <= 0) this.settle()
      else this.dip = this.strength * u * u * (3 - 2 * u)
    }
    if (speedKmh < 18) return 0
    this.wait -= dt
    if (this.wait > 0 || leading < 0.85) return 0
    // Vary the gap with the track, without consuming the scenery's RNG.
    this.wait = 28 + (Math.imul(joint, 0x45d9f3b) & 255) * (22 / 255)
    this.age = 0
    this.strength = leading
    return leading
  }
}
