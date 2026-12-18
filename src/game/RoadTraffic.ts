import * as THREE from 'three'
import { mountainLanes, applyMountainSeat } from './mountainSurface.ts'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { ART_KIT_UNIFORMS, artSeedTable } from './ArtKit'
import { groundHeightAt, mountainRoadPath, terrainRelief, type Track } from './Track'
import { type CarType, makeCar } from './showaCars'
import { GFX } from './gfxFlags'
import { junctionTraffic } from './junctionLayout'
import { showaRoads } from './showaRoads'
import { GATE_X, type Fumikiri } from './fumikiri'
import { crossingModel, roadHeight, HINGE_Y, HINGE_Z } from './crossingModel'
import { tagGroup } from './worldHash'
import { registerWarmupObject } from './warmup'

type Fleet = readonly [CarType, number][]
// Four cars per pass. The geometry is shared across districts, while the
// arc, timing, order seen and headways depend on the street.
const fleets: Fleet[] = [
  [
    ['taxi', 0xe8a130],
    ['van', 0xe6e1d3],
    ['sedan', 0x973242],
    ['pickup', 0x91bfc2],
  ],
  [
    ['kei', 0xbd4033],
    ['taxi', 0x207869],
    ['van', 0xe8d8ba],
    ['sedan', 0x415e7e],
  ],
  [
    ['hatch', 0xf3e7d4],
    ['sedan', 0x32605b],
    ['kei', 0x86b5c8],
    ['pickup', 0xf5ebd4],
  ],
  [
    ['pickup', 0xe3e6da],
    ['hatch', 0xd16c33],
    ['taxi', 0x963c37],
    ['kei', 0xf6d589],
  ],
  [
    ['van', 0x416b91],
    ['sedan', 0xbfb8ab],
    ['hatch', 0xab2b36],
    ['taxi', 0xf6ddb0],
  ],
  [
    ['sedan', 0x303a4b],
    ['kei', 0xc7d7a2],
    ['pickup', 0xe8c054],
    ['hatch', 0xf8e8cb],
  ],
]

function pack(fleet: Fleet) {
  return mergeGeometries(
    fleet.map(([kind, paint], i) => {
      const g = makeCar(kind, paint)
      g.setAttribute(
        'joint',
        new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(i + 1), 1),
      )
      return g
    }),
  )
}

// Transform the cars and moving booms on the GPU. Shared shader, no new
// textures, shadow casters, geometry uploads or per-vehicle light sources.
class TrafficPaint {
  readonly joint = Array.from({ length: 5 }, () => new THREE.Matrix4())
  readonly brake = new Float32Array(5)
  travel?: Float32Array
  readonly signal = { value: 0 }
  readonly material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false })
  constructor() {
    this.material.customProgramCacheKey = () => this.travel ? 'jl-traffic-mountain' : 'jl-traffic-1'
    this.material.onBeforeCompile = (shader) => {
      shader.uniforms.uMoving = { value: this.joint }
      if (this.travel) shader.uniforms.uTravel = { value: this.travel }
      shader.uniforms.uBrake = { value: this.brake }
      shader.uniforms.uSignal = this.signal
      shader.uniforms.uDusk = ART_KIT_UNIFORMS.uKitGlow
      shader.uniforms.uSnow = ART_KIT_UNIFORMS.uKitSnow
      shader.vertexShader =
        (this.travel ? 'attribute float wheelDiagonal; uniform float uTravel[5];\n' : '') +
        'attribute float joint, lamp; uniform mat4 uMoving[5]; uniform float uBrake[5], uDusk, uSnow, uSignal;\n' +
        shader.vertexShader
          .replace('#include <begin_vertex>', 'vec3 transformed = (uMoving[int(joint)]*vec4(position,1.)).xyz;' +
            (this.travel ? 'transformed.y += wheelDiagonal * uTravel[int(joint)];' : ''))
          .replace(
            '#include <color_vertex>',
            `#include <color_vertex>
          float night = smoothstep(.12,1.,uDusk);
          vec3 base = vColor.rgb;
          if (joint < .5 && lamp < .5) base = mix(base,vec3(.75,.79,.87),uSnow*.16);
          vColor.rgb = base * mix(vec3(1.),vec3(.23,.24,.31),night);
          if(lamp==1.) vColor.rgb += night*vec3(1.7,1.22,.62);
          if(lamp==2. || lamp==3.) vColor.rgb.r += night*.52 + uBrake[int(joint)]*.96;
          if(lamp==4.) vColor.rgb += base*night*.92;
          if((lamp==5. && uSignal>0.) || (lamp==6. && uSignal<0.) || (lamp==7. && uSignal!=0.))
            vColor.rgb=vec3(2.,.05,.014);
        `,
          )
    }
  }
}

function surface(g: THREE.BufferGeometry, paint: TrafficPaint, name: string) {
  if (!g.getAttribute('joint'))
    g.setAttribute('joint', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count), 1))
  const mesh = tagGroup(new THREE.Mesh(g, paint.material), name)
  mesh.userData.seedTable = artSeedTable(g)
  mesh.visible = false
  registerWarmupObject(mesh)
  return mesh
}

// Right-hand drive, left-hand traffic. Sample tyre height and yaw at the
// actual arc position on the same path as the road. No per-frame splines.
const forward = new THREE.Vector3(),
  left = new THREE.Vector3(),
  up = new THREE.Vector3(),
  point = new THREE.Vector3()
class Stream {
  readonly paint = new TrafficPaint()
  readonly cars: THREE.Mesh
  readonly bounds: THREE.Sphere
  private readonly headway: number
  private readonly length: number
  private readonly lane: number
  private readonly path: THREE.Vector3[]
  private readonly headings: THREE.Vector3[]
  private readonly seed: number
  private readonly road: THREE.Mesh | null
  private readonly speed: number
  private readonly bank?: ReturnType<typeof mountainLanes>
  constructor(
    root: THREE.Group,
    road: THREE.Mesh | null,
    path: THREE.Vector3[],
    lane: number,
    seed: number,
    cars: THREE.BufferGeometry,
    schedule?: { speed: number; phase: number },
    asphalt?: THREE.Mesh,
  ) {
    this.path = path
    this.headings = path.map((_, i) =>
      new THREE.Vector3().subVectors(path[Math.min(i + 1, path.length - 1)], path[Math.max(0, i - 1)]).normalize(),
    )
    if (asphalt) {
      this.bank = mountainLanes(asphalt, path, this.headings, lane, cars)
      this.paint.travel = new Float32Array(5)
    }
    this.lane = lane
    this.road = road
    this.seed = schedule?.phase ?? (seed * 0.2371) % 1
    this.headway = schedule ? .5 : 0.37 + 0.22 * ((seed * 0.642) % 1)
    this.speed = schedule?.speed ?? 6.4 + ((seed * 1.35) % 3.6)
    let length = 0
    for (let i = 1; i < path.length; i++) length += path[i].distanceTo(path[i - 1])
    this.length = length
    this.bounds = new THREE.Sphere().setFromPoints(path)
    this.bounds.radius += 6
    this.cars = surface(cars, this.paint, 'street-traffic')
    // The local body bounds have no relation to the translated shader positions.
    this.cars.userData.dynamic = true
    this.cars.frustumCulled = false
    if (road) root.add(road)
    root.add(this.cars)
  }

  update(eye: THREE.Vector3, frustum: THREE.Frustum, t: number) {
    const b = this.bounds
    const visible = b.center.distanceToSquared(eye) < (b.radius + 325) ** 2 && frustum.intersectsSphere(b)
    if (this.road) this.road.visible = visible
    this.cars.visible = visible && b.center.distanceToSquared(eye) < (b.radius + 212) ** 2
    if (!this.cars.visible) return
    const n = this.path.length - 1,
      run = this.length - 4.7
    let any = false
    for (let k = 0; k < 4; k++) {
      const side = k < 2 ? 1 : -1
      const phase =
        (this.seed + (k % 2) * this.headway + (side < 0 ? 0.29 : 0) + (t * (this.speed + side * 0.85)) / run) % 1
      const u = ((2.35 + run * (side === 1 ? phase : 1 - phase)) * n) / this.length
      const j = Math.floor(u),
        p = this.path[j],
        q = this.path[j + 1]
      point.lerpVectors(p, q, u - j)
      forward
        .lerpVectors(this.headings[j], this.headings[j + 1], u - j)
        .normalize()
        .multiplyScalar(side)
      left.set(forward.z, 0, -forward.x).normalize()
      point.addScaledVector(left, this.lane)
      if (this.bank) this.paint.travel![k + 1] = applyMountainSeat(this.bank[k], u, point, forward, left, up)
      else up.crossVectors(forward, left)
      this.paint.joint[k + 1].makeBasis(left, up, forward).setPosition(point)
      if (point.distanceToSquared(eye) < 212 * 212) any = true
    }
    this.cars.visible = any
  }
}

export class RoadTraffic {
  private readonly streams: Stream[] = []
  private readonly crossing: Fumikiri
  private readonly hardware = new TrafficPaint()
  private readonly drivers = new TrafficPaint()
  private readonly yard = new THREE.Group()
  readonly crossingT: number
  /** Local coordinates shared by the booms, traffic and roadside camera. */
  get crossingFrame() { return this.yard.matrix }
  private readonly rotation = new THREE.Matrix4()
  private readonly frustum = new THREE.Frustum()
  private readonly product = new THREE.Matrix4()
  constructor(root: THREE.Group, scene: THREE.Scene, track: Track, t: number, crossing: Fumikiri, mountain?: THREE.Mesh) {
    this.crossing = crossing
    this.crossingT = t
    const batches = fleets.map(pack),
      streetPaint = new TrafficPaint()
    const streets = showaRoads(track, scene)
    streets.forEach(({ id, geometry, path, lane }, i) => {
      const road = surface(geometry, streetPaint, 'street-' + id)
      this.streams.push(new Stream(root, road, path, lane, i + 1, batches[1 + (i % (batches.length - 1))]))
    })
    if (GFX.junction) {
      junctionTraffic(track).forEach((lane, i) => {
        this.streams.push(new Stream(root, null, lane.path, lane.lane, i, batches[i % batches.length], lane))
      })
    }
    // The existing mountain road starts at zero width. Leave the taper
    // empty. The forest hides the far bend from the railway.
    const pts = mountainRoadPath(track)
      .slice(11, 134)
      .map((s) => new THREE.Vector3(s.x, groundHeightAt(s.trackY, s.off) + terrainRelief(s.x, s.z, s.off) + 0.1, s.z))
    const path = new THREE.CatmullRomCurve3(pts).getSpacedPoints(mountain ? 330 : 165)
    this.streams.push(new Stream(root, null, path, 1.31, 23, batches[2], undefined, mountain))

    const p = track.pointAt(t),
      dir = track.tangentAt(t)
    const x = new THREE.Vector3(dir.z, 0, -dir.x).normalize()
    // Preserve the vertical of the posts even on this steep stretch.
    dir.multiplyScalar(1 / Math.hypot(dir.x, dir.z))
    this.yard.matrixAutoUpdate = false
    this.yard.matrix.makeBasis(x, new THREE.Vector3(0, 1, 0), dir).setPosition(p)
    this.yard.position.copy(p)
    const deck = surface(crossingModel(), this.hardware, 'uji-crossing')
    const cars = surface(batches[0], this.drivers, 'uji-traffic')
    cars.frustumCulled = false
    cars.userData.dynamic = true
    deck.visible = cars.visible = true
    this.yard.add(deck, cars)
    root.add(this.yard)
  }

  beforeRender(camera: THREE.Camera, t: number) {
    const view = this.eye.setFromMatrixPosition(camera.matrixWorld)
    this.frustum.setFromProjectionMatrix(
      this.product.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    for (const stream of this.streams) stream.update(view, this.frustum, t)
    const gate = this.crossing
    this.yard.visible =
      (gate.alarm || view.distanceToSquared(this.yard.position) < 370 * 370) &&
      this.frustum.intersectsSphere(this.crossingBounds.set(this.yard.position, 27))
    if (!this.yard.visible) return
    this.hardware.signal.value = gate.alarm ? (gate.blink ? 1 : -1) : 0
    for (let k = 0; k < 2; k++) {
      const s = k === 0 ? 1 : -1
      this.hardware.joint[k + 1]
        .makeRotationY(-0.158)
        .multiply(this.rotation.makeRotationX(s * (1 - gate.closed) * 1.48))
        .setPosition(s * GATE_X, HINGE_Y, s * HINGE_Z)
    }
    for (let k = 0; k < 4; k++) {
      const a = gate.cars[k],
        dir = k < 2 ? 1 : -1
      const y0 = roadHeight(a.s - 1.22),
        y1 = roadHeight(a.s + 1.22)
      this.drivers.joint[k + 1]
        .makeRotationY(dir * Math.PI * 0.5)
        .multiply(this.rotation.makeRotationX(-Math.atan2(y1 - y0, 2.44)))
        .setPosition(dir * a.s, (y1 + y0) * 0.5, -dir * 1.59)
      this.drivers.brake[k + 1] = a.braking ? 1 : 0
    }
  }
  private readonly eye = new THREE.Vector3()
  private readonly crossingBounds = new THREE.Sphere()
}
