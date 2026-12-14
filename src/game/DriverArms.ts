import * as THREE from 'three'
import { DRIVER_SHOULDER } from './SeatedDriver.ts'

// The wrist shares its exact ten-edge border with the glove. The rest of
// the jacket follows two bones and a rounded bend on either side of the rig.
const SIDES = 10
const ROWS = 14
const STRIDE = ROWS * SIDES + 1
const X = Array.from({length: SIDES}, (_, j) => Math.cos(j * 2 * Math.PI / SIDES))
const Y = Array.from({length: SIDES}, (_, j) => Math.sin(j * 2 * Math.PI / SIDES))
const WOOL = [
  0x243b55,0x1b2c44,0x2a425f,0x263e59,0x2b4461,0x293e5a,0x213650,
  0x2b435e,0x263c55,0x2d4560,0x293f5a,0x314866,0x293f5a,0x14293e,
]

/** The lever and the shoulder both have hard anchors. Solve the elbow
 * between them, favouring the outside and down even when pointing. */
class Sleeve {
  private hand: THREE.Mesh
  private side: number
  private first: number
  private position: THREE.BufferAttribute
  private shoulder = new THREE.Vector3()
  private wrist = new THREE.Vector3()
  private elbow = new THREE.Vector3()
  private axis = new THREE.Vector3()
  private upper = new THREE.Vector3()
  private fore = new THREE.Vector3()
  private bend = new THREE.Vector3()
  private centre = new THREE.Vector3()
  private tangent = new THREE.Vector3()
  private previous = new THREE.Vector3()
  private across = new THREE.Vector3()
  private up = new THREE.Vector3()
  private turn = new THREE.Quaternion()
  private lastShoulder = new THREE.Vector3(Infinity,0,0)
  private lastHand = new THREE.Vector3()
  private lastRotation = new THREE.Quaternion()

  constructor(hand: THREE.Mesh, side: number, position: THREE.BufferAttribute, colour: THREE.BufferAttribute, indices: number[]) {
    this.hand = hand
    this.side = side
    this.position = position
    this.first = side < 0 ? 0 : STRIDE
    const dye = new THREE.Color()
    const cuff = hand.geometry.getAttribute('color')
    const face = (a: number,b: number,c: number) => {
      if (side > 0) indices.push(a,b,c)
      else indices.push(a,c,b)
    }
    for (let i=0; i<ROWS; i++) {
      const row = this.first+i*SIDES
      for (let j=0; j<SIDES; j++) {
        const p = row+j, q = row+(j+1)%SIDES
        if (i > 0) {
          face(p,p-SIDES,q-SIDES)
          face(p,q-SIDES,q)
        }
        // Keep the cuff seam continuous, the lining in shadow and the
        // outside of the sleeve picked up by the same light as the lapel.
        if (i === 0) dye.setRGB(cuff.getX(j),cuff.getY(j),cuff.getZ(j))
        else dye.setHex(WOOL[i]).multiplyScalar(0.55 + 0.46*Y[j] + 0.075*X[j])
        colour.setXYZ(p,dye.r,dye.g,dye.b)
        if (i === ROWS-1) face(q,this.first+STRIDE-1,p)
      }
    }
    colour.setXYZ(this.first+STRIDE-1,0.008,0.016,0.032)
  }

  // Parallel transport from cuff to shoulder avoids twisting the seam
  // or flipping a ring when the bent forearm crosses a reference axis.
  private ring(i: number, radius: number, height: number, fold = 0) {
    this.turn.setFromUnitVectors(this.previous,this.tangent)
    this.across.applyQuaternion(this.turn)
    this.up.applyQuaternion(this.turn)
    this.previous.copy(this.tangent)
    const a = this.across, b = this.up, p = this.centre, t = this.tangent
    for (let j=0; j<SIDES; j++) {
      const x = radius * X[j], y = height * Y[j], z = fold * X[j]
      this.position.setXYZ(this.first+i*SIDES+j,
        p.x + a.x*x + b.x*y + t.x*z, p.y + a.y*x + b.y*y + t.y*z, p.z + a.z*x + b.z*y + t.z*z)
    }
  }

  update(torso?: THREE.Object3D | THREE.Matrix4): boolean {
    const { hand, side, shoulder, wrist, elbow, axis, upper, fore, bend, centre, tangent } = this
    shoulder.set(side*DRIVER_SHOULDER.x,DRIVER_SHOULDER.y,DRIVER_SHOULDER.z)
    const exterior = torso instanceof THREE.Matrix4
    if (exterior) shoulder.applyMatrix4(torso)
    else if (torso) shoulder.applyQuaternion(torso.quaternion).add(torso.position)
    else shoulder.setY(shoulder.y-1.10).setZ(0.04)
    if (this.lastHand.equals(hand.position) && this.lastRotation.equals(hand.quaternion) && this.lastShoulder.equals(shoulder)) return false
    this.lastHand.copy(hand.position)
    this.lastRotation.copy(hand.quaternion)
    this.lastShoulder.copy(shoulder)

    // Both meshes are children of the rig. Copy the very same cuff
    // vertices instead of fitting a second, almost coincident cylinder.
    const cuff = hand.geometry.getAttribute('position')
    wrist.set(0,0,0)
    for (let j=0; j<SIDES; j++) {
      centre.fromBufferAttribute(cuff,j).multiply(hand.scale).applyQuaternion(hand.quaternion).add(hand.position)
      this.position.setXYZ(this.first+j,centre.x,centre.y,centre.z)
      wrist.add(centre)
    }
    wrist.multiplyScalar(1/SIDES)
    this.across.fromBufferAttribute(this.position,this.first).sub(wrist).normalize()
    this.up.fromBufferAttribute(this.position,this.first+2).sub(wrist)
    this.previous.crossVectors(this.up,this.across).normalize().multiplyScalar(side)
    this.up.crossVectors(this.across,this.previous).multiplyScalar(side)

    // The full-size desk has wider lever centres than the compact desk.
    // Keep a little elbow flex at the furthest detent and take up the
    // shorter reach with a deeper bend, never by displacing the glove.
    const distance = axis.subVectors(wrist,shoulder).length()
    axis.multiplyScalar(1/distance)
    // The foreshortened first-person sleeves would put the elbow well
    // behind a seated figure. Use the coat's actual shoulder in profile.
    const reach = exterior ? Math.max(1.125,distance+.014) : Math.max(1.54,distance+0.045)
    const humerus = reach*0.55
    const along = (distance*distance+0.10*reach*reach)/(2*distance)
    const drop = Math.sqrt(Math.max(0,humerus*humerus-along*along))
    // At the narrow desk the grips sit above the knees. Let the elbows
    // open out as the hands come together, keeping the forearms clear.
    const spread = THREE.MathUtils.smoothstep(side*wrist.x,0.28,0.65)
    bend.set(side*(1.24-0.62*spread),-1,0)
    bend.addScaledVector(axis,-bend.dot(axis)).normalize()
    elbow.copy(shoulder).addScaledVector(axis,along).addScaledVector(bend,drop)
    upper.subVectors(elbow,shoulder).normalize()
    fore.subVectors(wrist,elbow).normalize()

    // A circular fillet keeps the inside of the elbow from folding over
    // itself between raising the hand, pointing and returning to the brake.
    const angle = Math.acos(THREE.MathUtils.clamp(upper.dot(fore),-1,1))
    const radius = exterior ? Math.min(.164, .34 / Math.tan(angle/2)) : 0.19
    const trim = radius*Math.tan(angle/2)
    bend.copy(upper).addScaledVector(fore,-upper.dot(fore)).normalize()
    const run = wrist.distanceTo(elbow)-trim
    centre.copy(wrist).addScaledVector(fore,-run*0.22)
    tangent.lerpVectors(this.previous,fore,0.62).normalize()
    this.ring(1,0.096,0.086)
    tangent.copy(fore)
    centre.copy(wrist).addScaledVector(fore,-run*0.35)
    this.ring(2,0.108,0.098)
    centre.copy(wrist).addScaledVector(fore,-run*0.72)
    this.ring(3,0.118,0.108)
    for (let j=0; j<=4; j++) {
      const c = Math.cos(angle*j/4), s = Math.sin(angle*j/4)
      centre.copy(elbow).addScaledVector(fore,trim-radius*s).addScaledVector(bend,radius*(c-1))
      tangent.copy(fore).multiplyScalar(c).addScaledVector(bend,s)
      // The seam pulls diagonally across the crook and eases as the
      // driver straightens an arm. Keep both ends of the arc level.
      const fold = 2 - Math.abs(2-j)
      const width = j === 2 ? 0.124 : 0.129
      this.ring(4+j,width,width-0.008,fold*angle*0.008)
    }
    tangent.copy(upper)
    centre.copy(elbow).addScaledVector(upper,-trim).lerp(shoulder,0.25)
    this.ring(9,0.126,0.122)
    centre.lerp(shoulder,0.47)
    this.ring(10,0.134,0.13)
    centre.copy(shoulder).addScaledVector(upper,0.09)
    this.ring(11,0.137,0.135)
    centre.copy(shoulder)
    this.ring(12,0.135,0.135)
    centre.addScaledVector(upper,-0.09)
    this.ring(13,0.099,0.101)
    centre.addScaledVector(upper,-0.045)
    this.position.setXYZ(this.first+STRIDE-1,centre.x,centre.y,centre.z)
    return true
  }
}

/** A single unlit mesh for the two jacket sleeves. The index and colour
 * buffers never change. An idle cab uploads no sleeve data. */
export class DriverArms {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry,THREE.MeshBasicMaterial>
  private readonly left: Sleeve
  private readonly right: Sleeve
  private readonly position = new THREE.BufferAttribute(new Float32Array(2*STRIDE*3),3).setUsage(THREE.DynamicDrawUsage)

  constructor(left: THREE.Mesh,right: THREE.Mesh) {
    const colours = new THREE.BufferAttribute(new Float32Array(2*STRIDE*3),3)
    const indices: number[] = []
    this.left = new Sleeve(left,-1,this.position,colours,indices)
    this.right = new Sleeve(right,1,this.position,colours,indices)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position',this.position)
    geometry.setAttribute('color',colours)
    geometry.setIndex(indices)
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0,-0.65,-0.78),2.1)
    this.mesh = new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false,fog:false}))
    this.mesh.name = 'Driver sleeves'
    this.mesh.renderOrder = left.renderOrder
  }

  update(torso: THREE.Object3D | undefined, light: THREE.Color) {
    this.mesh.material.color.copy(light)
    this.fit(torso)
  }

  // The cameras are mutually exclusive. Solve once into the same buffer.
  fit(torso?: THREE.Object3D | THREE.Matrix4) {
    const movedLeft = this.left.update(torso)
    const movedRight = this.right.update(torso)
    if (movedLeft || movedRight) this.position.needsUpdate = true
  }

  dispose() {
    this.mesh.material.dispose()
    this.mesh.geometry.dispose()
  }
}
