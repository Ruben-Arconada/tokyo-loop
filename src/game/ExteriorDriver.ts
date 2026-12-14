import * as THREE from 'three'
import type { CabDriver } from './CabDriver.ts'
import type { CabInterior } from './CabInterior.ts'
import { SEATED, type SeatedDriver } from './SeatedDriver.ts'
import { CAB_FIT, DRIVER_SEAT } from './cabDimensions.ts'
import { CAB_OFFSET, CAR_OFFSETS } from './TrainConsist.ts'

// In the first-person rig forward is -Z and right is +X. Use the leading
// car's *drawn* frame, including suspension and curve, not the cab camera
// (which can turn, lean and move independently of the car).
const eye = new THREE.Matrix4().makeRotationY(Math.PI)
  .setPosition(0, CAB_FIT.eyeHeight, CAB_OFFSET - CAR_OFFSETS[0])
const identity = new THREE.Matrix4()
// Fit the seated silhouette between the backrest and the underside of
// the desk. Anchor shoes at the floor and rotate the coat from the hips.
const hip = new THREE.Vector3(0, SEATED.hipY - DRIVER_SEAT.drop, SEATED.hipZ - DRIVER_SEAT.advance)
const legScale = (hip.y - SEATED.floor) / (SEATED.hipY - SEATED.floor)
const legs = new THREE.Matrix4().makeScale(1.07, legScale, .83)
  .setPosition(0, SEATED.floor * (1 - legScale), -DRIVER_SEAT.advance)
const tailoring = new THREE.Vector3(1.14, 1.19, 1.22)
const headSize = new THREE.Vector3(1.28, 1.28, 1.28)
const across = new THREE.Vector3(1, 0, 0)

interface Piece {
  source: { geometry: THREE.BufferGeometry }
  pose: THREE.Matrix4
  first: number
  end: number
  offset: number
  lastPose: THREE.Matrix4
  lastGeometry?: THREE.BufferGeometry
  lastPosition: number
  lastColor: number
}

// Small parts on the back of the desk. The two caps sit on the very
// contacts used to solve the fingertips, including their spring travel.
function cylinder(radius: number, height: number, color: number, cap = false) {
  const geometry = new THREE.CylinderGeometry(radius, radius, height, cap ? 10 : 8).translate(0, -height / 2, 0)
  if (cap) geometry.rotateX(Math.PI / 2 - CAB_FIT.consoleTilt)
  const { normal } = geometry.attributes
  const c = new THREE.Color(color)
  const tint = new THREE.BufferAttribute(new Float32Array(normal.count * 3), 3)
  for (let i = 0; i < tint.count; i++) {
    const light = .65 + .35 * normal.getY(i) + .18 * normal.getZ(i)
    tint.setXYZ(i, c.r * light, c.g * light, c.b * light)
  }
  geometry.setAttribute('color', tint)
  return { geometry }
}

/**
 * One depth-tested draw through the leading windows. Reuses the seated
 * driver's geometry, including the live cotton and sleeve buffers. The cab
 * remains the only owner of the gesture clock and the inverse kinematics.
 * The carriage already has the seat. Copy just the seated legs in front.
 */
export class ExteriorDriver {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly parts: Piece[] = []
  private readonly positions: THREE.BufferAttribute
  private readonly colors: THREE.BufferAttribute
  private readonly chest = new THREE.Matrix4()
  private readonly rotation = new THREE.Quaternion()
  private readonly lean = new THREE.Quaternion()
  private readonly head = new THREE.Matrix4()
  private readonly turn = new THREE.Euler()
  private readonly pivot = new THREE.Matrix4().makeTranslation(0, -.92, -.035)
  private readonly door = new THREE.Matrix4()
  private readonly emergency = new THREE.Matrix4()
  private readonly point = new THREE.Vector3()
  private readonly seat: SeatedDriver
  private readonly hands: CabDriver
  private readonly cab: CabInterior

  constructor(seat: SeatedDriver, hands: CabDriver, cab: CabInterior) {
    this.seat = seat
    this.hands = hands
    this.cab = cab
    let count = 0
    const indices: number[] = []
    const add = (source: Piece['source'], pose: THREE.Matrix4, first = 0, end = source.geometry.attributes.position.count) => {
      const offset = count - first
      this.parts.push({ source, pose, first, end, offset, lastPose: new THREE.Matrix4(), lastPosition: -1, lastColor: -1 })
      const index = source.geometry.index
      if (index) {
        for (const v of index.array) if (v >= first && v < end) indices.push(v + offset)
      } else {
        for (let v = first; v < end; v++) indices.push(v + offset)
      }
      count += end - first
    }
    add(seat.lowerBody, legs, 0, seat.seatStart)
    add(seat.jacket, this.chest)
    add(seat.portrait, this.chest, 0, seat.faceStart)
    add(seat.portrait, this.head, seat.faceStart)
    add(hands.arms!.mesh, identity)
    add(hands.left, hands.left.matrix)
    add(hands.right, hands.right.matrix)
    const base = cylinder(.135, .068, 0x536166)
    for (const grip of [cab.masterGrip, cab.brakeGrip]) add(base, grip.pivot.matrix)
    add(cab.powerMesh, cab.masterGrip.pivot.matrix)
    add(cab.brakeMesh, cab.brakeGrip.pivot.matrix)
    add(cylinder(.055, .048, 0x36b78d, true), this.door)
    add(cylinder(.048, .048, 0xe63a1e, true), this.emergency)
    const geometry = new THREE.BufferGeometry()
    this.positions = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage)
    this.colors = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('position', this.positions)
    geometry.setAttribute('color', this.colors)
    geometry.setIndex(indices)
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -.5, -.8), 1.65)
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }))
    this.mesh.name = 'JL 301 · driver at the controls'
    this.mesh.userData.dynamic = true
    this.mesh.matrixAutoUpdate = false
    this.mesh.visible = false
  }

  update(car: THREE.Matrix4, side: 'left' | 'right', motion: boolean, dusk: number) {
    const { mesh, hands, seat, cab } = this
    mesh.matrix.multiplyMatrices(car, eye)
    mesh.matrixWorldNeedsUpdate = true
    mesh.visible = true
    mesh.material.color.setRGB(1 - .12 * dusk, 1 - .32 * dusk, 1 - .50 * dusk)
    const gestures = hands.gestures
    const cue = gestures.lessonTarget
    const indicate = cue ? gestures.lessonReach : 0
    // Glance at the platform while operating its doors and at the dial
    // when teaching. Rotate about the neck, never about the hip.
    const yaw = (side === 'left' ? 1 : -1) * .68 * gestures.doorReach +
      (cue === 'left' ? .44 : cue === 'right' ? -.44 : .15) * indicate
    const nod = .055 * hands.checkLift - .17 * gestures.emergencyReach - (cue === 'speed' ? .25 : 0) * indicate
    this.turn.set((motion ? nod : 0) - .045, motion ? yaw : 0, 0, 'YXZ')
    // The driver leans from the hips to press either button, keeping
    // the gaze level and both wrists locked to the actual grip positions.
    const reach = motion ? Math.max(gestures.doorReach, gestures.emergencyReach, .4 * indicate) : 0
    this.lean.setFromAxisAngle(across, -.235 - .14 * reach)
    this.rotation.copy(seat.torso.quaternion).multiply(this.lean)
    this.chest.compose(hip, this.rotation, tailoring)
    hands.arms!.fit(this.chest)
    this.point.set(0, .882, .027).applyMatrix4(this.chest)
    this.rotation.copy(seat.torso.quaternion).multiply(this.lean.setFromEuler(this.turn))
    this.head.compose(this.point, this.rotation, headSize).multiply(this.pivot)
    hands.left.updateMatrix()
    hands.right.updateMatrix()
    cab.masterGrip.pivot.updateMatrix()
    cab.brakeGrip.pivot.updateMatrix()
    this.door.setPosition(cab.doorControl.contact)
    this.emergency.setPosition(cab.emergencyControl.contact)
    this.sync()
  }

  private sync() {
    // Independent updates for the damped handles, arm solver and finger
    // curls. When stopped, only the car's rigid transform need change.
    let moved = false, tinted = false
    for (const p of this.parts) {
      const g = p.source.geometry
      const pos = g.attributes.position as THREE.BufferAttribute
      const rgb = g.attributes.color as THREE.BufferAttribute
      if (p.lastGeometry !== g || pos.version !== p.lastPosition || !p.lastPose.equals(p.pose)) {
        for (let i = p.first; i < p.end; i++) {
          const v = this.point.fromBufferAttribute(pos, i).applyMatrix4(p.pose)
          this.positions.setXYZ(i + p.offset, v.x, v.y, v.z)
        }
        p.lastPose.copy(p.pose)
        p.lastPosition = pos.version
        moved = true
      }
      if (p.lastGeometry !== g || rgb.version !== p.lastColor) {
        const colors = p.first === 0 && p.end === rgb.count ? rgb.array : rgb.array.subarray(3 * p.first, 3 * p.end)
        this.colors.array.set(colors, 3 * (p.first + p.offset))
        p.lastColor = rgb.version
        tinted = true
      }
      p.lastGeometry = g
    }
    if (moved) this.positions.needsUpdate = true
    if (tinted) this.colors.needsUpdate = true
  }
}
