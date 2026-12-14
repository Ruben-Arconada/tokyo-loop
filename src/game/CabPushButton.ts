import * as THREE from 'three'
import type { DoorCommand } from './driverGestures.ts'

// Both switches share the desk's indexed accent mesh. Only the plungers
// and their enamel pictograms travel, each in its own range of vertices.
const TRAVEL = 0.014
const HEIGHT = 0.048
const BEZEL = 0x9ca9a5
const ENAMEL = new THREE.Color(0x23575a)
const OPEN = new THREE.Color(0x48cb9a)
const CLOSE = new THREE.Color(0xf7b668)
const RED = new THREE.Color(0xc73520)
const PRESSED = new THREE.Color(0x891c0d)
const IVORY = 0xe9f0e2

export class CabPushButton {
  private readonly emergency: boolean
  readonly radius: number

  constructor(kind: 'door' | 'emergency') {
    this.emergency = kind === 'emergency'
    this.radius = this.emergency ? .063 : .075
  }

  /** Actual point of contact, in the same rig coordinates as the handles. */
  readonly contact = new THREE.Vector3()
  private readonly axis = new THREE.Vector3()
  private readonly home = new THREE.Vector3()
  private start = 0
  private cap = 0
  private icon = 0
  private end = 0
  private position!: THREE.BufferAttribute
  private color!: THREE.BufferAttribute
  private raised!: Float32Array
  private capShade?: Float32Array
  private readonly tint = new THREE.Color()
  private depth = 0
  private command: DoorCommand = 'open'

  /** Mount is the panel surface. */
  append(parts: THREE.BufferGeometry[], mount: THREE.Vector3, tilt: number) {
    this.axis.set(0, Math.sin(tilt), Math.cos(tilt))
    this.home.copy(mount).addScaledVector(this.axis, HEIGHT)
    this.contact.copy(this.home)
    const add = (piece: THREE.BufferGeometry) => {
      piece.rotateX(-tilt).translate(mount.x, mount.y, mount.z)
      parts.push(piece)
      return piece.getAttribute('position').count
    }
    // Omit hidden inner walls and use a fan for the face. Both keys fit
    // within the original single-switch allowance of 160 triangles.
    const segments = 10
    const radius = this.emergency ? .048 : .055
    const lathe = (profile: [number, number][]) =>
      add(new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), segments).rotateX(Math.PI / 2))
    this.start = parts.reduce((n, p) => n + p.getAttribute('position').count, 0)
    this.cap = this.start + lathe([[this.radius, -.002], [radius, .022]])
    this.icon = this.cap + lathe([[radius, .010], [radius, .041], [radius - .006, HEIGHT]])
      + add(new THREE.CircleGeometry(radius - .006, segments, Math.PI / 2).translate(0, 0, HEIGHT))
    this.end = this.icon
    if (this.emergency) {
      // The same ivory warning triangle as the emergency key on screen.
      const stroke = (x: number, y: number, w: number, h: number, angle = 0) => {
        this.end += add(new THREE.PlaneGeometry(w, h).rotateZ(angle).translate(x, y, HEIGHT + .0005))
      }
      stroke(0, -.021, .059, .006)
      for (const side of [-1, 1]) stroke(side * .014, .004, .006, .060, side * .51)
      stroke(0, .003, .006, .016)
      stroke(0, -.012, .006, .006)
      return
    }
    // Paired sliding leaves and two dark windows remain readable at phone
    // scale. Nested planes sit at different depths, never coplanar.
    for (const glazing of [false, true]) {
      for (const side of [-1, 1]) {
        const face = new THREE.PlaneGeometry(glazing ? 0.013 : 0.024, glazing ? 0.018 : 0.057)
        face.translate(side * 0.016, glazing ? 0.012 : 0, HEIGHT + (glazing ? 0.001 : 0.0005))
        this.end += add(face)
      }
    }
  }

  bind(geometry: THREE.BufferGeometry, crafted = false): void {
    this.position = geometry.getAttribute('position') as THREE.BufferAttribute
    this.color = geometry.getAttribute('color') as THREE.BufferAttribute
    const normal = geometry.getAttribute('normal')
    const metal = new THREE.Color(this.emergency ? 0xf3bd4d : BEZEL)
    for (let i = this.start; i < this.cap; i++) {
      const incidence = Math.max(0, -0.43 * normal.getX(i) + 0.77 * normal.getY(i) + 0.46 * normal.getZ(i))
      const k = this.emergency ? .48 + .74 * incidence
        : crafted ? 0.055 + incidence ** 3 + 1.55 * incidence ** 9 : 0.13 + 0.86 * incidence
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
    for (let i = this.icon; i < this.end; i++) {
      metal.setHex(this.emergency || i < this.icon + 8 ? IVORY : 0x13292d)
      this.color.setXYZ(i, metal.r, metal.g, metal.b)
    }
    this.raised = new Float32Array(this.position.array.subarray(this.cap * 3, this.end * 3))
    this.paint(0, 'open')
  }

  update(depth: number, command: DoorCommand = 'open'): void {
    if (!this.raised || (this.depth === depth && (depth === 0 || this.command === command))) return
    this.paint(depth, command)
    // A frame may finish one stroke and begin the next while the shared
    // mesh is culled. Keep at most one pending range per cap.
    this.markChanged(this.position)
    this.markChanged(this.color)
  }

  private markChanged(attr: THREE.BufferAttribute): void {
    attr.needsUpdate = true
    const start = this.cap * 3
    for (const range of attr.updateRanges) {
      if (range.start === start) return
    }
    attr.addUpdateRange(start, (this.end - this.cap) * 3)
  }

  private paint(depth: number, command: DoorCommand): void {
    this.depth = depth
    this.command = command
    const stroke = -TRAVEL * depth
    this.contact.copy(this.home).addScaledVector(this.axis, stroke)
    if (this.emergency) this.tint.copy(RED).lerp(PRESSED, depth)
    else this.tint.copy(ENAMEL).lerp(command === 'open' ? OPEN : CLOSE, depth)
    for (let i = this.cap, j = 0; i < this.end; i++, j += 3) {
      this.position.setXYZ(i, this.raised[j], this.raised[j + 1] + stroke * this.axis.y, this.raised[j + 2] + stroke * this.axis.z)
      if (i < this.icon) {
        const k = this.capShade?.[i - this.cap] ?? 1
        this.color.setXYZ(i, this.tint.r * k, this.tint.g * k, this.tint.b * k)
      }
    }
  }
}
