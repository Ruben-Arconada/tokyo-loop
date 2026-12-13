import * as THREE from 'three'
import type { DoorCommand } from './driverGestures.ts'

// A momentary door switch between the two dials. All parts go into the
// existing accent draw. Only the cap, including its pictogram, travels.
const TRAVEL = 0.014
const HEIGHT = 0.048
const BEZEL = 0x9ca9a5
const ENAMEL = new THREE.Color(0x23575a)
const OPEN = new THREE.Color(0x48cb9a)
const CLOSE = new THREE.Color(0xf7b668)
const IVORY = 0xe9f0e2

export class CabDoorControl {
  /** Actual point of contact, in the same rig coordinates as the handles. */
  readonly contact = new THREE.Vector3()
  private readonly axis = new THREE.Vector3()
  private readonly home = new THREE.Vector3()
  private start = 0
  private cap = 0
  private icon = 0
  private position!: THREE.BufferAttribute
  private color!: THREE.BufferAttribute
  private raised!: Float32Array
  private capShade?: Float32Array
  private readonly tint = new THREE.Color()
  private depth = -0.5
  private command: DoorCommand = 'open'

  /** Appended last to the indexed accent mesh. Mount is the panel surface. */
  append(parts: THREE.BufferGeometry[], mount: THREE.Vector3, tilt: number) {
    this.axis.set(0, Math.sin(tilt), Math.cos(tilt))
    this.home.copy(mount).addScaledVector(this.axis, HEIGHT)
    this.contact.copy(this.home)
    const lathe = (profile: [number, number][]) => {
      const piece = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 12)
      piece.rotateX(Math.PI / 2 - tilt).translate(mount.x, mount.y, mount.z)
      parts.push(piece)
      return piece.getAttribute('position').count
    }
    // Recessed alloy lip with a dark return around the enamel plunger.
    this.start = parts.reduce((n, p) => n + p.getAttribute('position').count, 0)
    this.cap = this.start + lathe([[0.075, -0.003], [0.069, 0.025], [0.058, 0.025], [0.055, 0.006]])
    this.icon = this.cap + lathe([[0.055, 0.001], [0.055, 0.041], [0.049, HEIGHT], [0, HEIGHT]])
    // Paired sliding leaves and two dark windows remain readable at phone
    // scale. Nested planes sit at different depths, never coplanar.
    for (const glazing of [false, true]) {
      for (const side of [-1, 1]) {
        const face = new THREE.PlaneGeometry(glazing ? 0.013 : 0.024, glazing ? 0.018 : 0.057)
        face.translate(side * 0.016, glazing ? 0.012 : 0, HEIGHT + (glazing ? 0.001 : 0.0005))
        face.rotateX(-tilt).translate(mount.x, mount.y, mount.z)
        parts.push(face)
      }
    }
  }

  bind(geometry: THREE.BufferGeometry, crafted = false): void {
    this.position = geometry.getAttribute('position') as THREE.BufferAttribute
    this.color = geometry.getAttribute('color') as THREE.BufferAttribute
    const normal = geometry.getAttribute('normal')
    const metal = new THREE.Color(BEZEL)
    for (let i = this.start; i < this.cap; i++) {
      const incidence = Math.max(0, -0.43 * normal.getX(i) + 0.77 * normal.getY(i) + 0.46 * normal.getZ(i))
      const k = crafted ? 0.055 + incidence ** 3 + 1.55 * incidence ** 9 : 0.13 + 0.86 * incidence
      this.color.setXYZ(i, metal.r * k, metal.g * k, metal.b * k)
    }
    if (crafted) {
      // Keep the bevel's glint when the cap changes colour under the glove.
      this.capShade = new Float32Array(this.icon - this.cap)
      for (let i = this.cap; i < this.icon; i++) {
        const x = this.position.getX(i) - this.home.x
        const y = this.position.getY(i) - this.home.y
        const facing = normal.getY(i) * this.axis.y + normal.getZ(i) * this.axis.z
        this.capShade[i - this.cap] = Math.max(.18, .24 + .83 * facing + 8 * y - 4 * x)
      }
    }
    for (let i = this.icon; i < this.color.count; i++) {
      metal.setHex(i < this.icon + 8 ? IVORY : 0x13292d)
      this.color.setXYZ(i, metal.r, metal.g, metal.b)
    }
    this.raised = new Float32Array(this.position.array.subarray(this.cap * 3))
    this.update(0, 'open')
  }

  update(depth: number, command: DoorCommand): void {
    if (!this.raised || (this.depth === depth && (depth === 0 || this.command === command))) return
    this.depth = depth
    this.command = command
    const stroke = -TRAVEL * depth
    this.contact.copy(this.home).addScaledVector(this.axis, stroke)
    this.tint.copy(ENAMEL).lerp(command === 'open' ? OPEN : CLOSE, depth)
    for (let i = this.cap, j = 0; i < this.position.count; i++, j += 3) {
      this.position.setXYZ(i, this.raised[j], this.raised[j + 1] + stroke * this.axis.y, this.raised[j + 2] + stroke * this.axis.z)
      if (i < this.icon) {
        const k = this.capShade?.[i - this.cap] ?? 1
        this.color.setXYZ(i, this.tint.r * k, this.tint.g * k, this.tint.b * k)
      }
    }
    // If the player switched camera mid-stroke, the next upload still
    // covers the same whole cap. No backlog of ranges while offscreen.
    for (const attr of [this.position, this.color]) {
      attr.clearUpdateRanges()
      attr.addUpdateRange(this.cap * 3, (attr.count - this.cap) * 3)
      attr.needsUpdate = true
    }
  }
}
