/**
 * Which finger is looking around.
 *
 * The look-drag used to remember only a last position, with no idea whose it
 * was. Every pointer on the page bubbles through the same listeners, so a
 * second finger on the lever was read as the looking finger teleporting across
 * the screen (the camera snapped to its limit), and lifting ANY finger ended
 * the drag for the one still down. Looking at the platform with one thumb
 * while braking with the other is exactly how the game is held.
 *
 * One pointer id owns the drag from its press to its own release; everything
 * else is ignored. The deltas live on the instance rather than in a returned
 * object, because `move` runs once per pointer event.
 *
 * No DOM types on purpose: the test runner imports this file directly.
 */
export class LookDrag {
  /** Movement since the owning pointer's previous sample. Valid right after `move` returned true. */
  dx = 0
  dy = 0
  private id: number | null = null
  private x = 0
  private y = 0
  private originX = 0
  private originY = 0
  private dragged = false

  get active(): boolean {
    return this.id !== null
  }

  /** A press on the viewport. False when another pointer already owns the drag. */
  begin(id: number, x: number, y: number): boolean {
    if (this.id !== null) return false
    this.id = id
    this.x = this.originX = x
    this.y = this.originY = y
    this.dragged = false
    return true
  }

  /** True (with `dx`/`dy` filled in) only for the pointer that started the drag. */
  move(id: number, x: number, y: number): boolean {
    if (id !== this.id) return false
    if (!this.isTap(id, x, y)) this.dragged = true
    this.dx = x - this.x
    this.dy = y - this.y
    this.x = x
    this.y = y
    return true
  }

  /** Moving away and back to the switch is still a look, never a press. */
  isTap(id: number, x: number, y: number): boolean {
    return id === this.id && !this.dragged && (x - this.originX) ** 2 + (y - this.originY) ** 2 <= 7 ** 2
  }

  /** A release or cancel. Only the owner's ends the drag. */
  end(id: number): boolean {
    if (id !== this.id) return false
    this.id = null
    return true
  }
}

/** Counts only taps on the free view. A switch, drag or camera change
 * breaks the pair. No delay is introduced for a single door press. */
export class ViewDoubleTap {
  private last = -Infinity
  private x = 0
  private y = 0

  reset() {
    this.last = -Infinity
  }

  tap(x: number, y: number, now: number): boolean {
    const pair = now - this.last <= 320 && (x - this.x) ** 2 + (y - this.y) ** 2 <= 28 ** 2
    this.last = pair ? -Infinity : now
    this.x = x
    this.y = y
    return pair
  }
}
