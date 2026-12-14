import * as THREE from 'three'
import type { Track } from './Track'
import { STATIONS, prevStationIndex } from '../data/stations'
import { PLATFORM_GEOM } from './City'
import { STAFF_POSE, STAFF_STAND, departedSituation, staffFrame, targetSituation, type StaffSituation } from './staffRitual.ts'
import { DOOR_ZS, TREAD_INSET, TREAD_OVERLAP } from './TrainConsist'
import { stopPassages, type DoorPassage, type StoppedTrain } from './thresholdWalk.ts'
import { JunctionCrowd } from './JunctionCrowd.ts'
import { HybridPassengers021, type HybridPassengerReport } from './HybridPassengers021'
import { PASSENGER_UMBRELLAS } from './passengerWardrobe'
import { RestockLedger } from './platformRestock'
import { DAY_TINT_UNIFORM } from './DayNightCycle'
import { GFX } from './gfxFlags'
import { ART021_STATIONS } from './art021Contract'
import { isPaint, pieceAabb, type Aabb, type KitPiece } from './stationKitContract'
import { WALK_AROUND, walkGraph, walkLeg, walkLegMeets, walkLength, walkPointOut, walkStepOut, walkUnreverse, type WalkGraph } from './walkAround'
import { newStreetFrame } from './streetFrame'
import { BACK, CHAT, PROFILE, REST, TRAVELLER_SHEET, facingColumn, queuePose, quietQueueRow, stridePose, travellerRow } from './travellerPoses.ts'
import { paintTravellers } from './travellerSheet.ts'
import { CLOTH_INK, travellerFabric } from './travellerArt.ts'
import { SCHOOL, STREET_LIFE, StreetLife, emptyStreetCensus, quietStreetZone, schoolHour, schoolLate, streetCapacity, type StreetCensus, type StreetFrame, type StreetOccluder, type StreetSpots, type StreetWrites } from './streetLife'

// ————————————————————————————————————————————————————————————————
// Sprite passengers: little hand-drawn commuters generated entirely in
// code (a canvas sprite sheet, no external assets), rendered as one
// instanced billboard draw call for every platform on the loop. They idle
// on the platforms, and when the player opens the doors at a station they
// actually walk to the train and board — the first brick of the long-term
// "walkable world" dream (see memory: characters need real ground rules).
// ————————————————————————————————————————————————————————————————

const SPRITE_COLS = 6 // frames per row: 2 idle + 4 walk (staff row: fixed poses)
/** 8 commuter archetypes + the station attendant; with GFX.schoolKids the sheet grows by the children's rows (sheetRows). */
const BASE_ROWS = 9
/** The schoolchildren's rows (boy, girl), after the attendant's: the published sheet's nine rows stay where they were. */
const KID_ROWS = [9, 10] as const
const CELL_W = 128
const CELL_H = 192
/** World height of a standing sprite (before per-instance stature jitter). */
const SPRITE_H = 1.72
const SPRITE_W = SPRITE_H * (CELL_W / CELL_H)

/**
 * Sprites reserved per platform. They are a VIEW of PassengerFlow's numbers,
 * not the numbers themselves: a rush-hour platform holds hundreds, and what
 * these do is show the queue getting deeper as it fills.
 */
const WAITING_PER_STATION = 18
const ALIGHT_POOL = 10
const N = STATIONS.length
/** One attendant per station, standing where the cab comes to rest. */
const STAFF_BASE = N * WAITING_PER_STATION + ALIGHT_POOL
const TOTAL = STAFF_BASE + N
/** Sprite-sheet row holding the attendant's poses. */
const STAFF_ROW = 8
/**
 * The parked bicycles of the street (D5-4) live in the two cells of the
 * attendant's row his poses never use (STAFF_POSE: 0, 2, 3, 4): no new row,
 * no new byte of texture. Drawn only with `?street` on, so the sheet of
 * `?street=off` is today's to the pixel.
 */
const BIKE_FRAMES = [1, 5] as const
/** Fixed frames within that row (staffRitual.ts owns the numbers; the sheet below draws them). */
const POSE_STAND = STAFF_POSE.stand
const POSE_POINT = STAFF_POSE.point
const POSE_BOW = STAFF_POSE.bow
const POSE_POINT_UP = STAFF_POSE.pointUp

// The queue: two files flanking each doorway, growing away from the edge —
// the shape any Japanese platform takes without anyone being told.
const QUEUE_FILES = [-1, 1]
const QUEUE_ROWS = 3
/** Lateral gap from the platform edge to the head of a queue. */
const QUEUE_X0 = 1.75
const QUEUE_X_STEP = 0.78
/** How far each file stands to the side of its doorway's centre line. */
const QUEUE_Z_SPREAD = 1.15

/** Ambient visibility only re-rolls this often — cheap, and pops hide inside the crowd churn. */
const DENSITY_REFRESH_SECONDS = 1.6
const WALK_SPEED = 1.5
/**
 * A walker going round a piece hurries at most this much towards the
 * published arrival (walkRoute) — and never past WALK_SPEED_MAX: the sprite's
 * stride is a fixed cadence (uTime · 7.5), so a quicker walker's feet slide
 * (review of 7f35f75: ×1.5 gave 2.56 m/s against 1.78 published).
 */
const WALK_PACE_MAX = 1.2
/** The fastest anyone walked as published: a late boarder (1.12 × 1.45 × WALK_SPEED). */
const WALK_SPEED_MAX = WALK_SPEED * 1.12 * 1.45
// Leave space for the width of a walking figure, including its stride.
const CROSSING_OPEN = .75
const CROSSING_SPACE = .9
const RIDERS_PER_WALKER = 8

/** Once off the sill the exit must miss the two lines of people who
 * queued for the stop mark. The boarding files flank this same lane. */
function exitLane(doorZ: number) {
  for (const z of DOOR_ZS) {
    const shift = doorZ - z
    if (Math.abs(Math.abs(shift) - QUEUE_Z_SPREAD) < .82) {
      return Math.abs(shift) <= QUEUE_Z_SPREAD ? z : z + Math.sign(shift) * (QUEUE_Z_SPREAD + .86)
    }
  }
  return doorZ
}

// aData.y modes, mirrored in the vertex shader.
const MODE_IDLE = 0
const MODE_WALK = 1
const MODE_HIDDEN = 2
/** Holds a single fixed frame (aData.z picks it) — how the attendant poses. */
const MODE_POSE = 3

type SlotState = 'ambient' | 'boarding' | 'boarded'

interface WaitingSlot {
  station: number
  /**
   * Where this person stands in the queue: x lateral (side-signed), y
   * along-platform Z. NEVER mutated — a walker gets its own copy to move.
   * Handing walkers this very vector meant walking to the door rewrote the
   * slot's place in the queue, so a platform that did restock stood its
   * eighteen people on six spots, three deep on each door's threshold.
   */
  home: THREE.Vector2
  roll: number
  state: SlotState
  /** Which doorway this person is queuing for. */
  doorIdx: number
  /** Position within that queue — decides who steps aboard first. */
  order: number
}

interface Walker {
  passage?: DoorPassage
  /** Has this walker been admitted to the narrow approach to the sill? */
  crossing?: boolean
  /** Count the group once, as its feet cross the physical sill. */
  crossed?: boolean
  /** After the hand-off to the counters, finish a step or retrace the route. */
  finishing?: 'clear' | 'return'
  index: number
  station: number
  local: THREE.Vector2
  waypoints: THREE.Vector2[]
  wp: number
  delay: number
  speed: number
  /** Waiting slot being consumed — set for boarders, undefined for alighters. */
  slot?: WaitingSlot
  /**
   * Platform-only rehearsal without a train or physical sill. A boarder
   * whose walk goes round a piece (walkRoute): the PUBLISHED walker
   * on its first leg — from its place to the doorway's centre line, with the
   * published speed and the published arithmetic, frame by frame. endBoarding
   * counts the boarder aboard once this has reached the line: the published
   * rule to the frame, so who boards is the published whatever the detour
   * (review of 7f35f75: counting by the detour's own waypoints boarded fewer
   * with 1–4 s of doors). Undefined on a published walk (wp ≥ 1 says it).
   */
  line?: { at: THREE.Vector2; to: THREE.Vector2; speed: number; reached: boolean }
  /**
   * An alighter whose way round the pieces is still to plan (GFX.walkAround):
   * planned in the frame it sets off, not in the frame the doors open — the
   * alighters set off one by one, so the cost is spread (review of 7f35f75).
   */
  plan?: { landing: THREE.Vector2; points: THREE.Vector2[]; speed: number }
}

/** A detour's geometry (planWalk): u, z pairs in the unsigned frame, its length and the published walk's. */
interface RoutePlan {
  pts: number[]
  length: number
  published: number
}

/** A boarder turns the corner at the doorway's line unless that walk is this much longer than the published one (then: straight to the door, if shorter). */
const WALK_DETOUR_SLACK = 1.15

/** A planned walk (walkRoute): its waypoints, the hurry and whether it is the published one. */
interface WalkPlan {
  waypoints: THREE.Vector2[]
  pace: number
  detour: boolean
}

/** What the platform needs to know about the train to stage its people. */
export interface PassengerContext {
  targetStation: number
  /** World units to the station being approached. */
  distanceToTarget: number
  /** World units since leaving the previous one. */
  distanceBehind: number
  stopped: boolean
  doorsOpen: number
  /** The doors are on their way shut: the attendant's all-clear starts here, while he can still be seen. */
  doorsClosing: boolean
  speed01: number
  /** Track fraction of the EYE (Game's viewT) — where the street's people gather (D5-4). */
  eyeT?: number
  /** The district's urbanity at the eye (AmbienceTrack.sample(viewT), Game.zoneUrbanity): how busy the street is. */
  urbanity?: number
  /** The game's clock in hours (DayNightCycle.timeOfDay): when the schoolchildren are out (streetLife.SCHOOL). Omitted: noon. */
  hour?: number
  /** How busy the eye's district is (streetLife.STREET_BUSTLE of the zone at eyeT): the street's life with GFX.npcLife. */
  bustle?: number
}

/**
 * The dev report (`data-npc`, Game, ≤ 1 Hz): what the characters are doing,
 * measured rather than judged. Platform figures are the waiting queues of
 * the two stations with life (the one ahead and the one just left) that the
 * camera sees within the sprite cut.
 */
export interface PassengerReport {
  modelos3d: number
  enAnden: {
    visibles: number
    /** Of those, only swaying: the shader's idle (MODE_IDLE, as 0.2.4), no gesture in the last PLATFORM_LIFE.gestureWindow s. */
    balanceo: number
    /** …doing more than sway: a gesture started in the window (look, glance, step, stroll, half step) or under way. */
    vida: number
    /** …whose frame, way or place the CPU changed in the last 4 s (the shader's idle swaps NOT counted), or walking to board. */
    moviendose: number
    /** …turned (profile or mirrored) in the last 4 s. */
    girados: number
    /** …away from their place in the queue right now. */
    fueraDeSitio: number
    paseando: number
    ninos: number
  }
  /**
   * Every shown waiting figure of the two living platforms, in view or not (a bigger sample than enAnden).
   * cambiosPorMinuto: CPU frame changes per figure and minute since the last report; cambiosSombreadorPorMinuto:
   * the idle swaps the shader is making per figure and minute right now (1.7 Hz × the share swaying).
   */
  andenesTodos: { mostrados: number; balanceo: number; vida: number; moviendose: number; girados: number; fueraDeSitio: number; cambiosPorMinuto: number; cambiosSombreadorPorMinuto: number }
  /** enEncuadre: in the frustum within the sprite cut; aLaVista: of those, actually seen (report: `seen`). The rest count the seen ones. */
  calle: { vivos: number; enEncuadre: number; aLaVista: number; andando: number; parados: number; velocidadMedia: number; velocidadMediaAdultos: number; ninos: number; ninosVivos: number; filasNinos: number; filasMismoSentido: number }
  urbanidad: number
  bullicio: number
  hora: number
}

interface StationFrame {
  matrix: THREE.Matrix4
  origin: THREE.Vector3
  xAxis: THREE.Vector3
  zAxis: THREE.Vector3
  side: number
}

// ————— Sprite sheet drawing —————

interface Variant {
  skin: string
  hair: string
  hairStyle: 'short' | 'bob' | 'bun' | 'cap' | 'gray' | 'ponytail'
  capColor?: string
  top: string
  topShade: string
  /** 0 = jacket to the hip, 1 = long coat over the thigh. */
  longCoat?: boolean
  collar?: string
  bottom: string
  bottomStyle: 'pants' | 'skirt'
  /** Leg color under a skirt (tights/socks). */
  legWear?: string
  bag: 'briefcase' | 'satchel' | 'backpack' | 'tote' | 'none'
  bagColor?: string
  build: number
  stature: number
  /** Elderly forward lean, radians-ish factor for the side pose. */
  hunch?: number
  /**
   * Canopy color of the FURLED umbrella this commuter carries on wet days.
   * Furled on purpose: the platform has a roof, and nobody in Japan opens
   * an umbrella under the canopy — you carry it rolled until the street.
   * Absent = this archetype just gets wet (the backpack kids always do).
   */
  umbrella?: string
}

const VARIANTS: Variant[] = [
  // salaryman — navy suit, briefcase
  { skin: '#f0c8a8', hair: '#26221f', hairStyle: 'short', top: '#2c3444', topShade: '#232a38', collar: '#f2f2ec', bottom: '#2c3444', bottomStyle: 'pants', bag: 'briefcase', bagColor: '#4a3527', build: 1.0, stature: 1.0, umbrella: PASSENGER_UMBRELLAS[0] },
  // office worker — gray blazer, tote
  { skin: '#f2cbab', hair: '#3b2d24', hairStyle: 'bob', top: '#6b7280', topShade: '#59616e', collar: '#e8e6df', bottom: '#4b5563', bottomStyle: 'skirt', legWear: '#3a3a42', bag: 'tote', bagColor: '#8a4a4a', build: 0.9, stature: 0.94, umbrella: PASSENGER_UMBRELLAS[1] },
  // high-school girl — sailor uniform, satchel
  { skin: '#f2cbab', hair: '#2a2018', hairStyle: 'ponytail', top: '#f5f5f0', topShade: '#e2e2da', collar: '#27324a', bottom: '#27324a', bottomStyle: 'skirt', legWear: '#2b2b33', bag: 'satchel', bagColor: '#6d4a2f', build: 0.85, stature: 0.88, umbrella: PASSENGER_UMBRELLAS[2] },
  // high-school boy — white shirt, backpack
  { skin: '#edc4a0', hair: '#1e1a16', hairStyle: 'short', top: '#f2f2ec', topShade: '#dddbd2', bottom: '#2b2f3a', bottomStyle: 'pants', bag: 'backpack', bagColor: '#3f5a63', build: 0.9, stature: 0.9 },
  // elderly man — earth-tone vest, gentle stoop
  { skin: '#e8bc9a', hair: '#b9b4ac', hairStyle: 'gray', top: '#5d4f3f', topShade: '#4c4034', collar: '#cfc8b8', bottom: '#57544c', bottomStyle: 'pants', bag: 'none', build: 0.95, stature: 0.9, hunch: 1, umbrella: PASSENGER_UMBRELLAS[4] },
  // youth — warm hoodie
  { skin: '#edc4a0', hair: '#3a2b20', hairStyle: 'short', top: '#b3432e', topShade: '#93392a', bottom: '#33383f', bottomStyle: 'pants', bag: 'none', build: 1.0, stature: 0.97 },
  // woman in a long coat — bun, tote
  { skin: '#f2cbab', hair: '#443128', hairStyle: 'bun', top: '#7d5a68', topShade: '#6b4c59', longCoat: true, bottom: '#3f3a44', bottomStyle: 'pants', bag: 'tote', bagColor: '#8a6a42', build: 0.92, stature: 0.96, umbrella: PASSENGER_UMBRELLAS[6] },
  // traveler — cap and backpack
  { skin: '#eec6a6', hair: '#57422e', hairStyle: 'cap', capColor: '#3c6e51', top: '#d9d3c6', topShade: '#c7c1b3', bottom: '#56606a', bottomStyle: 'pants', bag: 'backpack', bagColor: '#a34d3f', build: 1.05, stature: 1.0, umbrella: PASSENGER_UMBRELLAS[7] },
]

const SHOE = '#1c1a18'

/**
 * A furled umbrella hanging from a hand at (hx, hy): shaft, wrapped canopy
 * tapering to the ferrule, and a little J-handle above the grip. Small
 * enough to read at sprite scale, colored enough to read as "rainy day".
 */
function drawFurledUmbrella(ctx: CanvasRenderingContext2D, color: string, hx: number, hy: number) {
  ctx.strokeStyle = '#2a2c30'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(hx, hy - 7)
  ctx.lineTo(hx, hy + 34)
  ctx.stroke()
  // J-handle above the grip.
  ctx.beginPath()
  ctx.arc(hx - 3, hy - 7, 3, 0, Math.PI, true)
  ctx.stroke()
  // Wrapped canopy: a slim teardrop down the shaft.
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(hx - 3.2, hy + 4)
  ctx.quadraticCurveTo(hx - 2.2, hy + 22, hx, hy + 30)
  ctx.quadraticCurveTo(hx + 2.2, hy + 22, hx + 3.2, hy + 4)
  ctx.quadraticCurveTo(hx, hy + 1, hx - 3.2, hy + 4)
  ctx.fill()
  // Ferrule tip.
  ctx.fillStyle = '#8f9399'
  ctx.fillRect(hx - 1, hy + 30, 2, 4)
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
  ctx.fill()
}

/** Head + hair, shared by both poses. `dir` 0 = facing viewer, 1 = profile facing +x. */
function drawHead(ctx: CanvasRenderingContext2D, v: Variant, cx: number, cy: number, r: number, dir: number) {
  ctx.fillStyle = v.skin
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = v.hairStyle === 'cap' ? v.capColor! : v.hair
  const capBrim = v.hairStyle === 'cap'
  ctx.beginPath()
  if (dir === 0) {
    // Cap of the skull plus temples, tighter for a cap.
    ctx.arc(cx, cy - (capBrim ? 1 : 0), r + 1.5, Math.PI * (capBrim ? 1.05 : 0.95), Math.PI * (capBrim ? 1.95 : 2.05))
    ctx.lineTo(cx + r * 0.95, cy + (capBrim ? -r * 0.35 : r * 0.15))
    ctx.lineTo(cx - r * 0.95, cy + (capBrim ? -r * 0.35 : r * 0.15))
  } else {
    // Profile: hair hugs the back of the skull.
    ctx.arc(cx - 1, cy - 1, r + 1.5, Math.PI * 0.75, Math.PI * 1.9)
    ctx.lineTo(cx + r * 0.55, cy - r * 0.55)
    ctx.lineTo(cx - r * 0.9, cy + r * 0.35)
  }
  ctx.closePath()
  ctx.fill()
  if (capBrim) {
    ctx.fillStyle = v.capColor!
    if (dir === 0) rr(ctx, cx - r - 2, cy - r * 0.5, (r + 2) * 2, 4, 2)
    else rr(ctx, cx, cy - r * 0.55, r + 8, 4, 2)
  }
  if (v.hairStyle === 'bob') {
    ctx.fillStyle = v.hair
    if (dir === 0) {
      rr(ctx, cx - r - 2.5, cy - r * 0.6, 5, r * 1.35, 2.5)
      rr(ctx, cx + r - 2.5, cy - r * 0.6, 5, r * 1.35, 2.5)
    } else {
      rr(ctx, cx - r - 2.5, cy - r * 0.6, 7, r * 1.45, 3)
    }
  }
  if (v.hairStyle === 'bun') {
    ctx.fillStyle = v.hair
    ctx.beginPath()
    ctx.arc(dir === 0 ? cx : cx - r * 0.9, cy - r * 0.9, 4.5, 0, Math.PI * 2)
    ctx.fill()
  }
  if (v.hairStyle === 'ponytail') {
    ctx.fillStyle = v.hair
    if (dir === 0) rr(ctx, cx - 3, cy - r - 4, 6, 5, 2.5)
    else rr(ctx, cx - r - 6, cy - r * 0.4, 6, r * 1.6, 3)
  }
}

/** Front-facing standing pose. `alt` adds a lazy weight shift so a crowd never stands in lockstep. */
function drawFront(ctx: CanvasRenderingContext2D, v: Variant, alt: number, wet = false) {
  const feet = 182
  const H = 156 * v.stature
  const headR = 16
  const headCy = feet - H + headR
  const sway = alt ? 2 : 0
  const cx = 64 + sway
  const shoulderY = headCy + headR + 4
  const torsoW = 40 * v.build
  const hipY = feet - H * 0.4
  const coatHem = v.longCoat ? hipY + H * 0.14 : hipY + 2

  // Legs (behind the torso hem).
  const legW = 12 * v.build
  const legGap = 5
  const drawLeg = (lx: number, lift: number) => {
    ctx.fillStyle = v.bottomStyle === 'pants' ? v.bottom : v.legWear ?? v.skin
    rr(ctx, lx, hipY, legW, feet - hipY - 4 - lift, legW * 0.35)
    ctx.fillStyle = SHOE
    rr(ctx, lx - 1, feet - 7 - lift, legW + 2, 7, 3)
  }
  drawLeg(cx - legW - legGap / 2, 0)
  drawLeg(cx + legGap / 2, alt ? 1.5 : 0)

  // Skirt over the legs.
  if (v.bottomStyle === 'skirt') {
    ctx.fillStyle = v.bottom
    ctx.beginPath()
    ctx.moveTo(cx - torsoW / 2, hipY - 4)
    ctx.lineTo(cx + torsoW / 2, hipY - 4)
    ctx.lineTo(cx + torsoW * 0.68, hipY + H * 0.12)
    ctx.lineTo(cx - torsoW * 0.68, hipY + H * 0.12)
    ctx.closePath()
    ctx.fill()
  }

  // Arms behind the torso silhouette edge (sleeves).
  const armW = 9 * v.build
  const armLen = hipY - shoulderY - 4
  ctx.fillStyle = v.topShade
  rr(ctx, cx - torsoW / 2 - armW + 2, shoulderY + 3, armW, armLen, armW / 2)
  rr(ctx, cx + torsoW / 2 - 2, shoulderY + 3, armW, armLen, armW / 2)
  // Hands.
  ctx.fillStyle = v.skin
  ctx.beginPath()
  ctx.arc(cx - torsoW / 2 - armW / 2 + 2, shoulderY + armLen + 5, 3.6, 0, Math.PI * 2)
  ctx.arc(cx + torsoW / 2 + armW / 2 - 2, shoulderY + armLen + 5, 3.6, 0, Math.PI * 2)
  ctx.fill()

  // Torso.
  ctx.fillStyle = v.top
  rr(ctx, cx - torsoW / 2, shoulderY, torsoW, coatHem - shoulderY, 7)
  // Collar / sailor kerchief.
  if (v.collar) {
    ctx.fillStyle = v.collar
    ctx.beginPath()
    ctx.moveTo(cx - torsoW * 0.28, shoulderY)
    ctx.lineTo(cx + torsoW * 0.28, shoulderY)
    ctx.lineTo(cx, shoulderY + 10)
    ctx.closePath()
    ctx.fill()
  }

  // Bags.
  if (v.bag === 'briefcase') {
    ctx.fillStyle = v.bagColor!
    rr(ctx, cx + torsoW / 2 + armW - 6, shoulderY + armLen + 6, 17, 13, 2.5)
  } else if (v.bag === 'tote') {
    ctx.fillStyle = v.bagColor!
    rr(ctx, cx - torsoW / 2 - armW - 6, shoulderY + armLen - 4, 15, 16, 3)
  } else if (v.bag === 'satchel') {
    ctx.strokeStyle = v.bagColor!
    ctx.lineWidth = 3.5
    ctx.beginPath()
    ctx.moveTo(cx - torsoW * 0.3, shoulderY + 1)
    ctx.lineTo(cx + torsoW / 2 + 2, hipY - 8)
    ctx.stroke()
    ctx.fillStyle = v.bagColor!
    rr(ctx, cx + torsoW / 2 - 4, hipY - 10, 15, 12, 2.5)
  } else if (v.bag === 'backpack') {
    // Straps only — the pack itself is behind the body.
    ctx.strokeStyle = v.bagColor!
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(cx - torsoW * 0.28, shoulderY + 1)
    ctx.lineTo(cx - torsoW * 0.28, hipY - 8)
    ctx.moveTo(cx + torsoW * 0.28, shoulderY + 1)
    ctx.lineTo(cx + torsoW * 0.28, hipY - 8)
    ctx.stroke()
  }

  // Rainy days put a furled umbrella in the free hand (bags keep their side).
  if (wet && v.umbrella) {
    const freeSide = v.bag === 'briefcase' || v.bag === 'satchel' ? -1 : 1
    drawFurledUmbrella(ctx, v.umbrella, cx + freeSide * (torsoW / 2 + armW / 2 + 1), shoulderY + armLen + 5)
  }

  drawHead(ctx, v, cx, headCy, headR, 0)
}

/** Profile walking pose facing +x. `wf` 0..3 = contact, pass, contact (other leg), pass. */
function drawSide(ctx: CanvasRenderingContext2D, v: Variant, wf: number, wet = false) {
  const feet = 182
  const H = 156 * v.stature
  const headR = 16
  const bob = wf % 2 === 1 ? 3 : 0
  const hipY = feet - H * 0.4 - bob
  const headCy = feet - H + headR - bob
  const cx = 64
  const hunch = v.hunch ? 1 : 0
  const torsoW = 27 * v.build
  const shoulderY = headCy + headR + 4
  const coatHem = v.longCoat ? hipY + H * 0.14 : hipY + 2
  const legW = 12 * v.build
  const legLen = feet - hipY
  // Swing pairs per frame: [front leg, back leg, near arm, far arm] in radians.
  const POSES = [
    [0.42, -0.38, -0.34, 0.3],
    [0.1, -0.06, -0.08, 0.05],
    [-0.38, 0.42, 0.3, -0.34],
    [-0.06, 0.1, 0.05, -0.08],
  ][wf]
  const [legA, legB, armNear, armFar] = POSES

  const limb = (angle: number, w: number, len: number, color: string, isLeg: boolean, shoe: boolean) => {
    ctx.save()
    ctx.translate(cx, isLeg ? hipY : shoulderY + 4)
    ctx.rotate(angle)
    ctx.fillStyle = color
    rr(ctx, -w / 2, 0, w, len, w * 0.4)
    if (shoe) {
      ctx.fillStyle = SHOE
      rr(ctx, -w / 2 - 1, len - 7, w + 5, 7, 3)
    } else if (!isLeg) {
      ctx.fillStyle = v.skin
      ctx.beginPath()
      ctx.arc(0, len + 2, 3.6, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  const legColor = v.bottomStyle === 'pants' ? v.bottom : v.legWear ?? v.skin
  const shade = (c: string) => {
    // Push the far limb a step darker so the two legs never fuse.
    const n = parseInt(c.slice(1), 16)
    const dim = (x: number) => Math.max(0, Math.round(x * 0.72))
    return `rgb(${dim(n >> 16)},${dim((n >> 8) & 255)},${dim(n & 255)})`
  }

  // Far side first: far arm, far (back) leg.
  limb(armFar, 8 * v.build, hipY - shoulderY - 8, shade(v.topShade), false, false)
  limb(legB, legW, legLen - 3, shade(legColor), true, true)
  // Backpack rides the back (-x when facing +x).
  if (v.bag === 'backpack') {
    ctx.fillStyle = v.bagColor!
    rr(ctx, cx - torsoW / 2 - 13, shoulderY + 6, 14, (hipY - shoulderY) * 0.62, 5)
  }
  // Near (front) leg.
  limb(legA, legW, legLen - 3, legColor, true, true)
  // Skirt sits over the hips after the legs.
  if (v.bottomStyle === 'skirt') {
    ctx.fillStyle = v.bottom
    ctx.beginPath()
    ctx.moveTo(cx - torsoW * 0.62, hipY - 6)
    ctx.lineTo(cx + torsoW * 0.62, hipY - 6)
    ctx.lineTo(cx + torsoW * 0.85, hipY + H * 0.1)
    ctx.lineTo(cx - torsoW * 0.85, hipY + H * 0.1)
    ctx.closePath()
    ctx.fill()
  }
  // Torso with a touch of forward lean (more if hunched).
  ctx.save()
  ctx.translate(cx, hipY)
  ctx.rotate(0.05 + hunch * 0.12)
  ctx.fillStyle = v.top
  rr(ctx, -torsoW / 2, -(hipY - shoulderY), torsoW, coatHem - shoulderY, 7)
  ctx.restore()
  // Near arm over the torso.
  limb(armNear, 8 * v.build, hipY - shoulderY - 8, v.topShade, false, false)
  // Hand luggage swings with the near arm.
  if (v.bag === 'briefcase' || v.bag === 'tote') {
    const armLen = hipY - shoulderY - 8
    const hx = cx + Math.sin(armNear) * armLen
    const hy = shoulderY + 4 + Math.cos(armNear) * armLen
    ctx.fillStyle = v.bagColor!
    rr(ctx, hx - 8, hy + 2, v.bag === 'briefcase' ? 17 : 15, v.bag === 'briefcase' ? 13 : 16, 2.5)
  } else if (v.bag === 'satchel') {
    ctx.fillStyle = v.bagColor!
    rr(ctx, cx - torsoW / 2 - 4, hipY - 12, 14, 12, 2.5)
  }
  // The umbrella swings with the near arm, tip trailing.
  if (wet && v.umbrella) {
    const armLen2 = hipY - shoulderY - 8
    drawFurledUmbrella(ctx, v.umbrella, cx + Math.sin(armNear) * armLen2 + 5, shoulderY + 4 + Math.cos(armNear) * armLen2)
  }
  drawHead(ctx, v, cx + 2 + hunch * 4, headCy + hunch * 3, headR, 1)
}

/**
 * The station attendant. Not another commuter with a different shirt: the
 * poses ARE the character — pointing at the arriving train and bowing are the
 * two gestures you actually see on a Japanese platform, so they get their own
 * frames instead of an idle cycle.
 */
function drawAttendant(ctx: CanvasRenderingContext2D, pose: number) {
  const feet = 182
  const H = 156
  const headR = 15.5
  const NAVY = '#1e2a44'
  const NAVY_DARK = '#172034'
  const SKIN = '#f0c8a8'
  const GLOVE = '#f7f7f2'
  const bow = pose === POSE_BOW
  const lean = bow ? 0.62 : 0
  const cx = 64
  const hipY = feet - H * 0.4
  const shoulderY = feet - H + headR * 2 + 4
  const torsoW = 26

  // Legs first — they stay put through every pose.
  ctx.fillStyle = NAVY
  rr(ctx, cx - 12, hipY, 11, feet - hipY - 4, 4)
  rr(ctx, cx + 1, hipY, 11, feet - hipY - 4, 4)
  ctx.fillStyle = SHOE
  rr(ctx, cx - 13, feet - 7, 13, 7, 3)
  rr(ctx, cx, feet - 7, 13, 7, 3)

  // Torso pivots at the hip so a bow is a real bow, not a slouch.
  ctx.save()
  ctx.translate(cx, hipY)
  ctx.rotate(lean)
  ctx.fillStyle = NAVY
  rr(ctx, -torsoW / 2, -(hipY - shoulderY), torsoW, hipY - shoulderY + 4, 6)
  // White shirt and dark tie in the jacket's gap.
  ctx.fillStyle = '#eef0ee'
  rr(ctx, -5, -(hipY - shoulderY) + 4, 10, 22, 2)
  ctx.fillStyle = '#8d2f2f'
  rr(ctx, -2, -(hipY - shoulderY) + 8, 4, 16, 1.5)

  const armLen = hipY - shoulderY - 6
  const arm = (angle: number) => {
    ctx.save()
    ctx.translate(0, -(hipY - shoulderY) + 6)
    ctx.rotate(angle)
    ctx.fillStyle = NAVY_DARK
    rr(ctx, -3.5, 0, 7, armLen, 3)
    // White glove — the thing that makes the gesture read at a distance.
    ctx.fillStyle = GLOVE
    ctx.beginPath()
    ctx.arc(0, armLen + 3, 4.2, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
  if (pose === POSE_POINT) {
    arm(-Math.PI / 2 + 0.12) // straight ahead, the classic point-and-call
    arm(0.12)
  } else if (pose === POSE_POINT_UP) {
    arm(-Math.PI / 2 - 0.55) // raised, signalling the all-clear
    arm(0.1)
  } else if (bow) {
    arm(-0.12)
    arm(0.12)
  } else {
    arm(0.06)
    arm(-0.06)
  }
  ctx.restore()

  // Head rides the lean, cap on top.
  const hx = cx + Math.sin(lean) * (hipY - (feet - H + headR))
  const hy = feet - H + headR + (1 - Math.cos(lean)) * (hipY - (feet - H + headR))
  ctx.fillStyle = SKIN
  ctx.beginPath()
  ctx.arc(hx, hy, headR, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = NAVY
  ctx.beginPath()
  ctx.arc(hx, hy - 2, headR + 1.5, Math.PI * 1.02, Math.PI * 1.98)
  ctx.closePath()
  ctx.fill()
  rr(ctx, hx - headR - 3, hy - headR * 0.55, (headR + 3) * 2, 4.5, 2)
  // Cap badge.
  ctx.fillStyle = '#d8b34a'
  rr(ctx, hx - 2.5, hy - headR * 0.95, 5, 3.5, 1)
}

/**
 * A parked bicycle, side on, filling a cell's width (the sprite is scaled
 * ×1.35 for it: about 1.5 u long and 0.85 u tall). Frame colours are the
 * street's own — navy, silver, a cream mamachari — never a signal's.
 */
function drawBike(ctx: CanvasRenderingContext2D, variant: number) {
  const frame = variant === 0 ? '#2c3a52' : '#c9c4b4'
  const ground = 186
  const r = 25
  const rear = { x: 30, y: ground - r }
  const front = { x: 98, y: ground - r }
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  // Tyres and rims.
  for (const w of [rear, front]) {
    ctx.strokeStyle = '#1b1c1f'
    ctx.lineWidth = 5
    ctx.beginPath()
    ctx.arc(w.x, w.y, r, 0, Math.PI * 2)
    ctx.stroke()
    ctx.strokeStyle = '#8d9096'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(w.x, w.y, r - 6, 0, Math.PI * 2)
    ctx.stroke()
  }
  const crank = { x: 58, y: ground - r + 2 }
  const seat = { x: 48, y: ground - 62 }
  const head = { x: 90, y: ground - 66 }
  ctx.strokeStyle = frame
  ctx.lineWidth = 4.5
  ctx.beginPath()
  // Step-through frame: down tube low, seat tube up, chain stays back, fork forward.
  ctx.moveTo(head.x, head.y)
  ctx.lineTo(crank.x, crank.y)
  ctx.lineTo(seat.x, seat.y)
  ctx.moveTo(crank.x, crank.y)
  ctx.lineTo(rear.x, rear.y)
  ctx.lineTo(seat.x + 2, seat.y + 6)
  ctx.moveTo(head.x, head.y)
  ctx.lineTo(front.x, front.y)
  ctx.stroke()
  // Saddle, handlebar, basket on the cream one.
  ctx.fillStyle = '#1e1d1c'
  rr(ctx, seat.x - 9, seat.y - 5, 18, 5, 2)
  ctx.strokeStyle = '#3a3c40'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(head.x, head.y)
  ctx.lineTo(head.x - 4, head.y - 12)
  ctx.lineTo(head.x - 14, head.y - 13)
  ctx.stroke()
  if (variant === 1) {
    ctx.fillStyle = '#5a5d62'
    rr(ctx, head.x + 1, head.y - 14, 22, 15, 2)
  }
  // Kickstand.
  ctx.strokeStyle = '#3a3c40'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(crank.x - 4, crank.y)
  ctx.lineTo(crank.x - 12, ground)
  ctx.stroke()
}

// ————— The schoolchildren (GFX.schoolKids) —————
//
// 小学生 on their way to school: the yellow 通学帽 (a soft yellow hat with a
// brim all round), the ランドセル on the back — black and red, the two
// classics — a light shirt, dark shorts or skirt, white socks. Drawn at the
// cell's full height with a child's proportions (a big head, short legs) and
// shown at ≈ 0.72 of an adult's scale (streetLife.SCHOOL), so the texels a
// child gets are an adult's. The hat and the pack are drawn flat and
// saturated: from the cab at 15–40 u a child is 20–50 px tall, and those two
// are what has to read.

interface Kid {
  skin: string
  hair: string
  /** Hair below the hat: short sides, or a bob to the chin. */
  bob: boolean
  shirt: string
  shirtShade: string
  bottom: string
  bottomStyle: 'shorts' | 'skirt'
  pack: string
  packShade: string
}

const KID_HAT = '#f6c818'
const KID_HAT_SHADE = '#d9a70b'
const KID_SOCK = '#f7f7f2'
/** The yellow umbrella a child carries on a wet day (furled under the canopy, like everyone). */
const KID_UMBRELLA = '#f2c21a'

const KIDS: Kid[] = [
  // boy — white shirt, navy shorts, black randoseru
  { skin: '#f0c8a8', hair: '#221c18', bob: false, shirt: '#f6f6f0', shirtShade: '#dcdcd2', bottom: '#283453', bottomStyle: 'shorts', pack: '#17171c', packShade: '#3a3a44' },
  // girl — white blouse, navy skirt, red randoseru
  { skin: '#f2cbab', hair: '#2a2018', bob: true, shirt: '#f6f6f0', shirtShade: '#dcdcd2', bottom: '#2b3352', bottomStyle: 'skirt', pack: '#c8242b', packShade: '#8f171c' },
]

/**
 * The yellow school hat (黄色い通学帽): a soft, low crown and a wide brim
 * all round that dips at its edge — a cloth hat, not a helmet (the moving
 * look: «se lee más como un casco»). `dir` 0 front, 1 profile facing +x.
 */
function drawKidHat(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, dir: number) {
  const x = cx + (dir ? 1 : 0)
  const brimY = cy - r * 0.36
  const brimRx = dir === 0 ? r * 1.42 : r * 1.3
  // The brim: a flat ellipse, its underside in shade, its top in the hat's yellow.
  ctx.fillStyle = KID_HAT_SHADE
  ctx.beginPath()
  ctx.ellipse(x, brimY + 1.5, brimRx, r * 0.26, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = KID_HAT
  ctx.beginPath()
  ctx.ellipse(x, brimY, brimRx * 0.98, r * 0.2, 0, Math.PI, Math.PI * 2)
  ctx.closePath()
  ctx.fill()
  // The crown: low and rounded, a little narrower than the head.
  ctx.beginPath()
  ctx.ellipse(x, brimY, r * 0.96, r * 0.68, 0, Math.PI, Math.PI * 2)
  ctx.closePath()
  ctx.fill()
  // Its band, a touch darker, where crown meets brim.
  ctx.fillStyle = KID_HAT_SHADE
  rr(ctx, x - r * 0.94, brimY - 3.5, r * 1.88, 3, 1.5)
}

/** A child standing, facing the viewer. `alt` shifts the weight (the second idle frame). */
function drawKidFront(ctx: CanvasRenderingContext2D, k: Kid, alt: number, wet = false) {
  const feet = 182
  const H = 150
  const headR = 22
  const sway = alt ? 2 : 0
  const cx = 64 + sway
  const headCy = feet - H + headR + 9
  const shoulderY = headCy + headR + 1
  const hipY = feet - H * 0.4
  const torsoW = 38
  // The ランドセル behind the body: wider than a child's back, its top over the shoulders — the read from the front.
  ctx.fillStyle = k.pack
  rr(ctx, cx - torsoW / 2 - 8, shoulderY - 9, torsoW + 16, hipY - shoulderY + 2, 6)
  ctx.fillStyle = k.packShade
  rr(ctx, cx - torsoW / 2 - 8, shoulderY - 9, torsoW + 16, 4, 2)
  // Legs: skin, white socks, shoes.
  const legW = 11
  const drawLeg = (lx: number, lift: number) => {
    ctx.fillStyle = k.skin
    rr(ctx, lx, hipY, legW, feet - hipY - 4 - lift, 4)
    ctx.fillStyle = KID_SOCK
    rr(ctx, lx - 0.5, feet - 20 - lift, legW + 1, 14, 3)
    ctx.fillStyle = SHOE
    rr(ctx, lx - 1, feet - 8 - lift, legW + 2, 8, 3)
  }
  drawLeg(cx - legW - 2, 0)
  drawLeg(cx + 2, alt ? 1.5 : 0)
  // Shorts or the skirt over the top of the legs.
  ctx.fillStyle = k.bottom
  if (k.bottomStyle === 'shorts') {
    rr(ctx, cx - torsoW / 2 + 2, hipY - 6, torsoW - 4, 22, 4)
  } else {
    ctx.beginPath()
    ctx.moveTo(cx - torsoW / 2 + 1, hipY - 6)
    ctx.lineTo(cx + torsoW / 2 - 1, hipY - 6)
    ctx.lineTo(cx + torsoW * 0.66, hipY + 22)
    ctx.lineTo(cx - torsoW * 0.66, hipY + 22)
    ctx.closePath()
    ctx.fill()
  }
  // Arms: a short sleeve, then the bare arm and the hand.
  const armW = 9
  const armLen = hipY - shoulderY - 2
  for (const s of [-1, 1]) {
    const ax = s < 0 ? cx - torsoW / 2 - armW + 3 : cx + torsoW / 2 - 3
    ctx.fillStyle = k.skin
    rr(ctx, ax, shoulderY + 3, armW, armLen, armW / 2)
    ctx.fillStyle = k.shirtShade
    rr(ctx, ax - 0.5, shoulderY + 2, armW + 1, 13, 4)
    ctx.fillStyle = k.skin
    ctx.beginPath()
    ctx.arc(ax + armW / 2, shoulderY + armLen + 5, 3.8, 0, Math.PI * 2)
    ctx.fill()
  }
  // Shirt, the pack's straps over it.
  ctx.fillStyle = k.shirt
  rr(ctx, cx - torsoW / 2, shoulderY, torsoW, hipY - shoulderY, 7)
  ctx.fillStyle = k.shirtShade
  ctx.beginPath()
  ctx.moveTo(cx - 7, shoulderY)
  ctx.lineTo(cx + 7, shoulderY)
  ctx.lineTo(cx, shoulderY + 8)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = k.pack
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.moveTo(cx - torsoW * 0.3, shoulderY)
  ctx.lineTo(cx - torsoW * 0.3, hipY - 10)
  ctx.moveTo(cx + torsoW * 0.3, shoulderY)
  ctx.lineTo(cx + torsoW * 0.3, hipY - 10)
  ctx.stroke()
  if (wet) drawFurledUmbrella(ctx, KID_UMBRELLA, cx + torsoW / 2 + armW / 2 - 1, shoulderY + armLen + 5)
  // Head, the hair under the hat, the hat.
  ctx.fillStyle = k.skin
  ctx.beginPath()
  ctx.arc(cx, headCy, headR, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = k.hair
  if (k.bob) {
    rr(ctx, cx - headR - 2, headCy - headR * 0.4, 7, headR * 1.25, 3)
    rr(ctx, cx + headR - 5, headCy - headR * 0.4, 7, headR * 1.25, 3)
  } else {
    rr(ctx, cx - headR, headCy - headR * 0.4, 5, headR * 0.6, 2)
    rr(ctx, cx + headR - 5, headCy - headR * 0.4, 5, headR * 0.6, 2)
  }
  drawKidHat(ctx, cx, headCy, headR, 0)
}

/** A child walking in profile, facing +x. `wf` 0..3 as drawSide's cycle. */
function drawKidSide(ctx: CanvasRenderingContext2D, k: Kid, wf: number, wet = false) {
  const feet = 182
  const H = 150
  const headR = 22
  const bob = wf % 2 === 1 ? 3 : 0
  const hipY = feet - H * 0.4 - bob
  const headCy = feet - H + headR + 9 - bob
  const shoulderY = headCy + headR + 1
  const cx = 62
  const torsoW = 26
  const legW = 11
  const legLen = feet - hipY
  const POSES = [
    [0.44, -0.4, -0.38, 0.34],
    [0.1, -0.06, -0.08, 0.05],
    [-0.4, 0.44, 0.34, -0.38],
    [-0.06, 0.1, 0.05, -0.08],
  ][wf]
  const [legA, legB, armNear, armFar] = POSES
  const dim = (c: string) => {
    const n = parseInt(c.slice(1), 16)
    const d = (x: number) => Math.max(0, Math.round(x * 0.72))
    return `rgb(${d(n >> 16)},${d((n >> 8) & 255)},${d(n & 255)})`
  }
  const leg = (angle: number, far: boolean) => {
    ctx.save()
    ctx.translate(cx, hipY)
    ctx.rotate(angle)
    ctx.fillStyle = far ? dim(k.skin) : k.skin
    rr(ctx, -legW / 2, 0, legW, legLen - 3, 4)
    ctx.fillStyle = far ? '#c9c9c4' : KID_SOCK
    rr(ctx, -legW / 2 - 0.5, legLen - 19, legW + 1, 13, 3)
    ctx.fillStyle = SHOE
    rr(ctx, -legW / 2 - 1, legLen - 10, legW + 6, 8, 3)
    ctx.restore()
  }
  const arm = (angle: number, far: boolean) => {
    const len = hipY - shoulderY - 4
    ctx.save()
    ctx.translate(cx, shoulderY + 4)
    ctx.rotate(angle)
    ctx.fillStyle = far ? dim(k.skin) : k.skin
    rr(ctx, -4, 0, 8, len, 4)
    ctx.fillStyle = far ? dim(k.shirtShade) : k.shirtShade
    rr(ctx, -4.5, -2, 9, 13, 4)
    ctx.fillStyle = far ? dim(k.skin) : k.skin
    ctx.beginPath()
    ctx.arc(0, len + 2, 3.8, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
  arm(armFar, true)
  leg(legB, true)
  leg(legA, false)
  // Shorts or skirt over the hips.
  ctx.fillStyle = k.bottom
  if (k.bottomStyle === 'shorts') rr(ctx, cx - torsoW / 2 - 1, hipY - 7, torsoW + 2, 20, 4)
  else {
    ctx.beginPath()
    ctx.moveTo(cx - torsoW * 0.6, hipY - 7)
    ctx.lineTo(cx + torsoW * 0.6, hipY - 7)
    ctx.lineTo(cx + torsoW * 0.9, hipY + 20)
    ctx.lineTo(cx - torsoW * 0.9, hipY + 20)
    ctx.closePath()
    ctx.fill()
  }
  // Shirt.
  ctx.fillStyle = k.shirt
  rr(ctx, cx - torsoW / 2, shoulderY, torsoW, hipY - shoulderY + 1, 7)
  // The ランドセル on the back: a big rounded box, its flap a shade darker, the strap over the shoulder.
  ctx.fillStyle = k.pack
  rr(ctx, cx - torsoW / 2 - 19, shoulderY - 6, 22, (hipY - shoulderY) * 0.92, 5)
  ctx.fillStyle = k.packShade
  rr(ctx, cx - torsoW / 2 - 19, shoulderY - 6, 22, 9, 4)
  ctx.fillStyle = '#d9c58a'
  rr(ctx, cx - torsoW / 2 - 6, shoulderY + 8, 3, 4, 1)
  ctx.strokeStyle = k.pack
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.moveTo(cx - torsoW / 2 + 2, shoulderY + 1)
  ctx.lineTo(cx + 3, shoulderY + 4)
  ctx.lineTo(cx - 2, hipY - 12)
  ctx.stroke()
  arm(armNear, false)
  if (wet) {
    const len = hipY - shoulderY - 4
    drawFurledUmbrella(ctx, KID_UMBRELLA, cx + Math.sin(armNear) * len + 4, shoulderY + 4 + Math.cos(armNear) * len)
  }
  // Head, hair at the nape, the hat with its brim forward.
  ctx.fillStyle = k.skin
  ctx.beginPath()
  ctx.arc(cx + 3, headCy, headR, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = k.hair
  rr(ctx, cx + 3 - headR - 1, headCy - headR * 0.4, k.bob ? 12 : 9, k.bob ? headR * 1.25 : headR * 0.7, 3)
  drawKidHat(ctx, cx + 3, headCy, headR, 1)
}

/** Rows of the sheet: the commuters and the attendant, and the children's two after them (GFX.schoolKids). */
function sheetRows(kids: boolean): number {
  return BASE_ROWS + (kids ? KID_ROWS.length : 0)
}

function makePassengerSheet(wet = false, bikes = false, kids = false, illustrated = false): THREE.CanvasTexture {
  const rows = sheetRows(kids)
  const canvas = document.createElement('canvas')
  canvas.width = illustrated ? TRAVELLER_SHEET.cols * TRAVELLER_SHEET.width : SPRITE_COLS * CELL_W
  canvas.height = illustrated ? TRAVELLER_SHEET.rows * TRAVELLER_SHEET.height : rows * CELL_H
  const ctx = canvas.getContext('2d')!
  if (illustrated) paintTravellers(ctx, wet, kids, bikes ? drawBike : null)
  else for (let row = 0; row < rows; row++) {
    for (let col = 0; col < SPRITE_COLS; col++) {
      ctx.save()
      ctx.translate(col * CELL_W, row * CELL_H)
      if (row >= BASE_ROWS) {
        const k = KIDS[row - BASE_ROWS]
        if (col < 2) drawKidFront(ctx, k, col, wet)
        else drawKidSide(ctx, k, col - 2, wet)
      } else if (row === STAFF_ROW && bikes && (BIKE_FRAMES as readonly number[]).includes(col)) {
        drawBike(ctx, BIKE_FRAMES.indexOf(col as 1 | 5))
      } else if (row === STAFF_ROW) {
        drawAttendant(ctx, col)
      } else {
        const v = VARIANTS[row]
        if (col < 2) drawFront(ctx, v, col, wet)
        else drawSide(ctx, v, col - 2, wet)
      }
      ctx.restore()
    }
  }
  if (import.meta.env?.DEV) (window as any)[wet ? '__passengerSheetWet' : '__passengerSheet'] = canvas
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/** Linear RGB, like the sampled sRGB canvas. One small vertex uniform table
 * shared by the dry and wet outfits, with zero deltas for rows 8–10. */
function fabricDeltas() {
  const ink = new THREE.Color(CLOTH_INK)
  const scale = 1 / (ink.g - Math.max(ink.r, ink.b))
  const data = new Float32Array(TRAVELLER_SHEET.rows * 4 * 3)
  const dye = new THREE.Color()
  for (let k = 0; k < data.length / 3; k++) {
    // Signed channel differences: THREE.Color.sub clamps negative values,
    // which would leave the green key in every jacket darker than the ink.
    dye.set(travellerFabric(k >> 2, k & 3))
    data[k * 3] = (dye.r - ink.r) * scale
    data[k * 3 + 1] = (dye.g - ink.g) * scale
    data[k * 3 + 2] = (dye.b - ink.b) * scale
  }
  return data
}

// ————— The waiting crowd, alive (GFX.npcLife) —————
//
// A queue on a Japanese platform is not a row of statues: people shift their
// weight, turn to look down the line for the train, take a step out and back,
// stroll a few metres behind the queue and come back. None of it touches the
// game: who waits, how many, who boards by which door and when is decided by
// Game (setWaitingCounts / beginAlighting / releaseQueue / endBoarding), and
// every one of them is back on their place in the queue — facing the edge —
// before the doors open (CALM: from PLATFORM_LIFE.calmUnits out, everyone
// heads home; at a stand nobody leaves it). Only the two platforms in reach
// of the eye live (the one ahead, the one just left): ≤ 36 figures a frame.

/** Rises in this file: 2 units over the platform's walking surface is a person, not a lane of the track. */
const LIFE_STAND = 0
const LIFE_LOOK = 1
const LIFE_OUT = 2
const LIFE_AWAY = 3
const LIFE_BACK = 4

interface LifeCadence {
  /** Seconds between two decisions (look, step, stroll, turn). */
  decide: readonly number[]
  look: number
  step: number
  stroll: number
  lookFor: readonly number[]
  awayFor: readonly number[]
  strollFor: readonly number[]
  strollLen: readonly number[]
  strollSpeed: readonly number[]
  /** Share of the decisions that are a glance (a short look along the platform) — the rest keep swaying (the shader's idle). */
  glance: number
  glanceFor: readonly number[]
  /** With the train coming in (doors still shut, not yet at a stand): share of the decisions that are a half step inside the place. */
  halfStep: number
}

export const PLATFORM_LIFE = Object.freeze({
  /** downtown, youth, business: restless, a few strolling. */
  urban: { decide: [3, 7], look: 0.34, step: 0.15, stroll: 0.05, lookFor: [1.2, 3], awayFor: [1, 2.5], strollFor: [0.6, 2], strollLen: [2.5, 6], strollSpeed: [1.15, 1.45], glance: 0.24, glanceFor: [0.7, 1.5], halfStep: 0.2 } as LifeCadence,
  /** green, shitamachi, bay: slower gestures, almost nobody strolling. */
  quiet: { decide: [7, 15], look: 0.35, step: 0.08, stroll: 0.02, lookFor: [2.5, 6], awayFor: [2, 5], strollFor: [2, 4], strollLen: [2, 5], strollSpeed: [0.85, 1.05], glance: 0.2, glanceFor: [1.2, 2.5], halfStep: 0.12 } as LifeCadence,
  stepSpeed: [0.7, 0.9] as readonly number[],
  stepLen: [0.45, 0.9] as readonly number[],
  /** A step may go this far back from the edge (never toward it). */
  stepOut: 0.35,
  /** The train this close to the platform it is heading for: everyone goes back to their place. */
  calmUnits: 150,
  /** …and from this far, people turn to look for it. */
  lookUnits: 320,
  /** The pace of someone hurrying back to the queue. */
  returnSpeed: 1.4,
  /**
   * A half step inside the place while the train comes in: at most this far
   * from it (never toward the edge), slowly, and home again before the train
   * is at a stand — so before any door can open.
   */
  halfStep: 0.25,
  halfStepSpeed: 0.45,
  /**
   * A platform lives only while the eye can see it: its centre within this of
   * the eye and its sphere (reachRadius) in the frustum. 160 = the sprite cut
   * (108, beyond which a figure is under ~13 px in the cab's 68° lens and the
   * dev report stops counting it) + half a platform (35) + a stroll's margin.
   * Beyond it the platform settles once and nothing of it is written again
   * until it comes back in reach (review: two platforms 2 km away, out of
   * view, sent the whole aOffset up every frame of the urban run).
   */
  reach: 160,
  reachRadius: 40,
  /** The report's window for «doing something more than swaying». */
  gestureWindow: 10,
  /** Along the platform: inside its ends, short of the attendant (STAFF_STAND.z 34.1) and his cone. */
  zMin: -31,
  zMax: 29.5,
  /** Out of the file sideways (away from the doorway's centre) before walking back from the edge. */
  sideStep: 1.0,
  /**
   * The strolling lane: just behind the queue's last row (its jitter and a
   * body clear of it), short of the canopy columns' rows of every family
   * (terminal 8.4, youth 8.5, bay and market 8.6 — a column 0.42 wide and a
   * body leave 7.8). What a route still meets — an inner column row (urban
   * 5.1, green 4.3), a bench, a post — the kit's own pieces refuse, and
   * at Susukino, Nishiki and Nara the authored passes' (artStations.ts:
   * their columns' feet, Nara's pavilion and bench) — setPlatformObstacles,
   * routeClear.
   */
  backLane: PLATFORM_GEOM.inner + QUEUE_X0 + QUEUE_X_STEP * (QUEUE_ROWS - 1) + 0.08 + 0.6,
  backLaneSpread: 0.5,
  /** A body's half-width against a kit piece: nobody walks through a column, a bench or a post. */
  clearance: 0.45,
  /**
   * Room between two people of one platform: a step, a half step or a stroll
   * never ends, nor passes, nearer than this to anyone else shown — where
   * they stand, their place, or the rest of the walk they have under way
   * (review: two strollers on one lane walked through each other). Just over
   * the closest two places of a queue can be (0.63).
   */
  room: 0.65,
  /** …and a half step, which stays inside its place, keeps a body's width from the others. */
  halfStepRoom: 0.45,
  /** A route is tested every this many units along it. */
  routeSample: 0.35,
  /** Pieces that stand in a body's way: above the ankle, below the head, over the slab. */
  bodyLow: 0.3,
  bodyHigh: 1.9,
})

/** The districts whose platforms are restless (PLATFORM_LIFE.urban). */
const URBAN_DISTRICTS: readonly string[] = ['downtown', 'youth', 'business']
const URBAN_STATION: readonly boolean[] = STATIONS.map((st) => URBAN_DISTRICTS.includes(st.theme.district))

/**
 * Does a piece (unsigned station frame) stand in a waiting body's way: some
 * of it between the ankle and the head over the slab (PLATFORM_LIFE.bodyLow /
 * bodyHigh above PLATFORM_GEOM.top), over the platform's width and length?
 * One criterion for the kit's pieces and the authored passes' alike.
 */
function bodyObstacle(b: Aabb): boolean {
  const top = PLATFORM_GEOM.top
  if (b.max[1] < top + PLATFORM_LIFE.bodyLow || b.min[1] > top + PLATFORM_LIFE.bodyHigh) return false
  if (b.max[0] < PLATFORM_GEOM.inner || b.min[0] > PLATFORM_GEOM.outer) return false
  if (b.max[2] < -PLATFORM_GEOM.len / 2 - 2 || b.min[2] > PLATFORM_GEOM.len / 2 + 2) return false
  return true
}

/**
 * Back-edge stalls replace part of the strip alighters head for. Only if
 * the second leg reaches one, keep the same random inset from its counter
 * instead of from the far edge. The first leg between the files never moves.
 * The stall on the end of the slab faces along z, across the exit lane.
 */
function clearExit(boxes: readonly Aabb[], side: number, from: THREE.Vector2, exit: THREE.Vector2) {
  const u = side * from.x
  const inset = PLATFORM_GEOM.outer - side * exit.x
  const c = PLATFORM_LIFE.clearance
  for (const { min, max } of boxes) {
    const to = side * exit.x
    if (to < min[0] - c || u > max[0] + c) continue
    // The part of the outgoing segment level with the stall, in station z.
    const dz = exit.y - from.y
    const slope = to > u ? dz / (to - u) : 0
    const start = from.y + Math.max(0, min[0] - c - u) * slope
    const end = exit.y - Math.max(0, to - max[0] - c) * slope
    if (Math.max(start, end) < min[2] - c || Math.min(start, end) > max[2] + c) continue
    if (min[0] - c > u) exit.x = side * Math.max(u, min[0] - inset)
    else exit.y = dz > 0 ? min[2] - c : max[2] + c
  }
}

/** A roll in [a, b). */
function roll(range: readonly number[]): number {
  return range[0] + (range[1] - range[0]) * Math.random()
}

/** Squared distance from (px, pz) to the segment (ax, az)–(bx, bz) (a point when they coincide). */
function segDist2(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const ux = bx - ax
  const uz = bz - az
  const l2 = ux * ux + uz * uz
  const f = l2 > 1e-12 ? Math.min(1, Math.max(0, ((px - ax) * ux + (pz - az) * uz) / l2)) : 0
  const dx = px - (ax + ux * f)
  const dz = pz - (az + uz * f)
  return dx * dx + dz * dz
}

const SLOTS = N * WAITING_PER_STATION

/**
 * Children waiting at school time (GFX.schoolKids): which queue places wear
 * them, at which stations. The two heads of one door's files — a pair going
 * to school together — at two stations in three; they REPLACE the archetype
 * of a place that exists (no extra passenger), and only out of sight.
 */
const KID_PLATFORM_PLACES = [0, 6] as const
/**
 * «Out of sight» for that change of clothes: in the frustum and nearer than
 * this, a place keeps what it wears. It was the sprite cut (108 + 2.5) and a
 * child turned into a commuter in front of an approaching cab when the clock
 * crossed 9:15 with the figure 112–118 u ahead (seen by ray, ~6 px tall: the
 * yellow cap goes and the figure grows by a third). 220 is past the reach a
 * platform lives in (160 + half a platform) and far enough that the swap is
 * a couple of pixels of a figure nobody can tell from the next.
 */
const KID_DRESS_SIGHT = 220
function kidStation(s: number): boolean {
  return s % 3 !== 2
}

// ————— What goes up to the GPU —————
//
// The platforms' people and the street's share three instanced attributes
// (aOffset, aData, aMisc: 700 instances, 8.4 + 8.4 + 5.6 KB). A write marks
// the block it falls in — a station's 18 queue places, the alighters' pool,
// one attendant, the street's block — and three uploads only those ranges
// (WebGLAttributes.updateBuffer sorts and merges them, then empties the
// list). The review measured the alternative: one platform figure taking a
// step called needsUpdate on the whole attribute, and the whole of aOffset
// went up in every frame of the urban run, for platforms 2 km away.
//
// The range objects come from a pool made once (addUpdateRange would make
// one a call). They stay in the attribute's list until three uploads it —
// onUpload says when — so steps without a draw (the capture harness settles
// a pose so) GROW the ranges they share instead of losing them. A pool
// exhausted, or a write nobody can place, owes one whole upload (`whole`),
// which is what a cut or a reseed is anyway.

/** Ranges a frame may hold per attribute before it is cheaper to send the whole of it. */
const UPLOAD_POOL = 12

class UploadRanges {
  /** A whole upload is owed (the first one, a cut, a full pool): ranges are not kept until it has gone up. */
  full = true
  private readonly pool: { start: number; count: number }[] = []
  private used = 0
  private readonly attr: THREE.BufferAttribute

  constructor(attr: THREE.BufferAttribute) {
    this.attr = attr
    for (let k = 0; k < UPLOAD_POOL; k++) this.pool.push({ start: 0, count: 0 })
    // Called by three after every upload of this attribute, whole or ranged, and after its creation — a
    // buffer made again whole after a lost WebGL context too, where three leaves the list as it was: emptied
    // here, or the next frame would send the stale ranges again and push the pool's first one in twice.
    attr.onUpload(() => {
      attr.clearUpdateRanges()
      this.used = 0
      this.full = false
    })
  }

  /** Everything goes up next time. */
  whole() {
    this.attr.clearUpdateRanges()
    this.used = 0
    this.full = true
    this.attr.needsUpdate = true
  }

  /** Instances [from, from + count) were written. */
  mark(from: number, count: number) {
    this.attr.needsUpdate = true
    if (this.full) return
    const size = this.attr.itemSize
    const a = from * size
    const b = a + count * size
    for (let k = 0; k < this.used; k++) {
      const r = this.pool[k]
      if (a <= r.start + r.count && b >= r.start) {
        const start = Math.min(r.start, a)
        r.count = Math.max(r.start + r.count, b) - start
        r.start = start
        return
      }
    }
    if (this.used === this.pool.length) {
      this.whole()
      return
    }
    const r = this.pool[this.used++]
    r.start = a
    r.count = b - a
    this.attr.updateRanges.push(r)
  }

  /** The block instance `i` of the platforms' part belongs to: its station's queue, the alighters, one attendant. */
  place(i: number) {
    if (i < SLOTS) this.mark(i - (i % WAITING_PER_STATION), WAITING_PER_STATION)
    else if (i < STAFF_BASE) this.mark(SLOTS, ALIGHT_POOL)
    else this.mark(i, 1)
  }
}

// ————— The instanced billboard system —————

/** A resident at a fixed world-space foot anchor. Row is the final portrait
 * on the illustrated sheet. A talking profile faces screen-left when flipped. */
export interface Neighbour {
  x: number
  y: number
  z: number
  row: number
  scale: number
  pose: 'talk' | 'rest' | 'back'
  flip: boolean
}

export class Passengers {
  private camera: THREE.Camera
  private uniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uMap: { value: null as THREE.Texture | null },
  }
  private shadowUniforms = { uNight: { value: 0 } }
  private aOffset!: THREE.InstancedBufferAttribute
  private aData!: THREE.InstancedBufferAttribute
  private aMisc!: THREE.InstancedBufferAttribute
  private aModel!: THREE.InstancedBufferAttribute
  // Two signed bytes per traveller. Keep the published dice, the station
  // counts and the six-frame walk simulation independent of its artwork.
  private readonly illustrated = GFX.travellerArt && !GFX.npc3d
  private readonly drawing?: THREE.InstancedBufferAttribute
  private readonly drawingUp?: UploadRanges
  private readonly crossingStep = new Float32Array(SLOTS + ALIGHT_POOL)
  private readonly streetTrail?: Float32Array
  /** The 0.2.1 figures, only with `?npc3d=on` (GFX.npc3d): neither built nor drawn otherwise. */
  private hybrid: HybridPassengers021 | null = null
  private readonly npc3d: boolean
  /** GFX.npcLife: the waiting crowd lives (PLATFORM_LIFE) and the street follows its district (streetLife). */
  private readonly lifeOn: boolean
  /** GFX.schoolKids: the sheet's children rows, on the street at school hours and at a few platform places. */
  private readonly kidsOn: boolean
  /** Rows of the sprite sheet (sheetRows). */
  private readonly rows: number
  private slots: WaitingSlot[] = []
  private staffPose: number[] = []
  private staffTimer: number[] = []
  private staffSituation: (StaffSituation | null)[] = new Array(N).fill(null)
  /** The station the train was last released towards, and whether it has moved since (staffRitual.departedSituation). */
  private staffReleasedTo = -1
  private staffMoved = false
  /** Visible queue length per station, driven by PassengerFlow's real counts. */
  private visibleWaiting = new Int32Array(N)
  private frames: StationFrame[] = []
  private walkers: Walker[] = []
  private boardingStation = -1
  private passages?: DoorPassage[]
  private openDoors?: DoorPassage[]
  private exits = { total: 0, crossed: 0 }
  private entries = { total: 0, crossed: 0 }

  /** Shared with the train's footboards, including when the cab hides them. */
  platformMatrix(station: number) {
    return this.frames[station].matrix
  }

  /** A figure stands for a group. Divide the stop's plan among the figures
   * actually dispatched, leaving the remainder to the last crossing. */
  throughDoors(phase: 'alighting' | 'boarding', planned: number) {
    const groups = phase === 'alighting' ? this.exits : this.entries
    return groups.total ? Math.floor(planned * groups.crossed / groups.total) : 0
  }

  /** After the count changes, allow the last stride onto the vestibule
   * floor or platform before giving the all-clear to the driver. */
  clearingDoors() {
    return this.walkers.some(w => w.passage && !w.finishing && (w.slot || w.wp === 0))
  }

  /** Guards releaseQueue against being run twice for the same stop. */
  private queueReleased = -1
  /** Platforms whose boarded slots are waiting to go out of sight before they refill. */
  private restock = new RestockLedger(N)
  private densityAccum = DENSITY_REFRESH_SECONDS // primed: first update() paints the crowd
  private readonly tmpV3 = new THREE.Vector3()
  private readonly tmpDir = new THREE.Vector3()
  /** Dry sheet built at startup; the rainy-day one (furled umbrellas) bakes lazily on the first wet frame. */
  private sheetDry: THREE.CanvasTexture
  private sheetWet: THREE.CanvasTexture | null = null
  private wet = false
  /** Instances drawn: the platforms' TOTAL, plus the street's block when `?street` is on (D5-4). */
  private readonly total: number
  private readonly peopleGeometry: THREE.InstancedBufferGeometry
  private readonly shadowsGeometry: THREE.InstancedBufferGeometry
  private neighbourCount = 0
  private readonly streetOn: boolean
  private street: StreetLife | null = null
  private readonly junctionCrowd?: JunctionCrowd
  /** What of aOffset, aData and aMisc goes up next (UploadRanges): the blocks written since the last upload. */
  private offsetUp!: UploadRanges
  private dataUp!: UploadRanges
  private miscUp!: UploadRanges
  /** aOffset owes a whole upload (its first, or a full pool): the street's range waits for it to have gone up. */
  private get offsetFull(): boolean {
    return this.offsetUp.full
  }
  private readonly frustum = new THREE.Frustum()
  private readonly projScreen = new THREE.Matrix4()
  private readonly eye = new THREE.Vector3()
  /** The street's per-frame inputs and its one update range, made once (0 allocations per frame). */
  // Its numbers are doubles from birth (streetFrame.ts, doubleFields): a fraction mid-drive does not rewrite its map.
  private readonly streetFrame: StreetFrame = newStreetFrame(this.eye, this.frustum)
  private readonly streetRange = { start: 0, count: 0 }
  // ——— The waiting crowd's life (GFX.npcLife), per queue place ———
  /** What each place wears as dealt (row, scale) and its idle phase: what a settled platform shows again. */
  private readonly baseRow = new Float32Array(SLOTS)
  private readonly baseScale = new Float32Array(SLOTS)
  private readonly idlePhase = new Float32Array(SLOTS)
  private readonly lifeState = new Int8Array(SLOTS)
  private readonly lifeT = new Float32Array(SLOTS)
  /** 1 once the life has taken the place on (its first decision timed); 0 just shown, or settled. */
  private readonly awake = new Uint8Array(SLOTS)
  /** 1 while the excursion is a half step inside the place (PLATFORM_LIFE.halfStep): allowed while the train comes in. */
  private readonly small = new Uint8Array(SLOTS)
  /** For the dev report: when the place last started a gesture (a look, a glance, a step, a stroll, a half step). */
  private readonly lastGesture = new Float32Array(SLOTS).fill(-1e9)
  /** 1: the platform is at rest — everyone on their place in the published idle — and nothing of it is written. */
  private readonly settled = new Uint8Array(N).fill(1)
  /** The platform's bounding sphere, for "can the eye see it at all" (PLATFORM_LIFE.reach). */
  private readonly platSphere = new THREE.Sphere(new THREE.Vector3(), PLATFORM_LIFE.reachRadius)
  private readonly lifeX = new Float32Array(SLOTS)
  private readonly lifeZ = new Float32Array(SLOTS)
  /** Up to three waypoints (x, z) of a step or a stroll; the way back is the same, reversed, ending at the place. */
  private readonly route = new Float32Array(SLOTS * 6)
  private readonly routeN = new Int8Array(SLOTS)
  /** The waypoint headed for: out, counting up; back, counting down to −1 (the place in the queue). */
  private readonly routeI = new Int8Array(SLOTS)
  private readonly lifeSpeed = new Float32Array(SLOTS)
  private readonly lifeCyc = new Float32Array(SLOTS)
  /** The way along the platform a looking figure faces (−1: toward the arriving train). */
  private readonly lookZ = new Int8Array(SLOTS)
  /** For the dev report: when a place last changed frame, way or position, and last turned. */
  private readonly lastChange = new Float32Array(SLOTS).fill(-1e9)
  private readonly lastTurn = new Float32Array(SLOTS).fill(-1e9)
  /** 1 while the place wears a child (GFX.schoolKids). */
  private readonly kidSlot = new Uint8Array(SLOTS)
  /** The two platforms that live: the one ahead and the one just left (−1: none). */
  private readonly lifeStations = Int32Array.of(-1, -1)
  private lifeClock = 0
  /** Visible changes (frame, way, place) the living platforms made since the last report, and when that was. */
  private lifeChanges = 0
  private lifeReportAt = 0
  private readonly lastEye = new THREE.Vector3(Infinity, 0, 0)
  /** The eye did not move this frame (under SCHOOL.stillEye a second): a child in sight changes at night only so. */
  private eyeStill = false
  private hour = 12
  private readonly census: StreetCensus = emptyStreetCensus()
  /**
   * Per station, what of its StationKit stands in a body's way on the slab
   * (columns, benches, posts, walls), as kit-frame boxes u0, u1, z0, z1 (u
   * unsigned towards the platform: side × the local x). Null: no kit there,
   * or none handed (setPlatformObstacles).
   */
  private readonly platformBoxes: (Float32Array | null)[] = new Array(N).fill(null)
  /** Temporary stalls which also displace alighters' exits with walkAround off. */
  private readonly exitObstacles = new Map<number, Aabb[]>()
  /** Footprints of actual canopies, in the same unsigned frame as platformBoxes. */
  private readonly canopies: Aabb[][] = Array.from({ length: N }, () => [])
  /** PLATFORM_LIFE.clearance, held per instance so a test can build the «clearance 0» mutant. */
  private readonly lifeClearance: number = PLATFORM_LIFE.clearance
  /** Alighters and boarders go round the platform's pieces (walkAround.ts): GFX.walkAround, `?walkaround=`. */
  private readonly walkAroundOn: boolean = GFX.walkAround
  /** Each waiting place's walk to its door, planned once per obstacle list (walkRoute); null: the published. */
  private readonly boardPlans = new Map<number, RoutePlan | null>()
  /** Per station, its corners and which see each other (walkGraph), for the walks round its pieces. */
  private readonly walkGraphs: (WalkGraph | null)[] = new Array(N).fill(null)
  /** What hides a street figure from the eye (enableStreet): the dev report's line of sight, never the frame. */
  private occluder: StreetOccluder | null = null
  private readonly sightSphere = new THREE.Sphere(new THREE.Vector3(), 1.2)
  private readonly sightV = new THREE.Vector3()

  constructor(scene: THREE.Scene, track: Track, camera: THREE.Camera, street = GFX.streetLife, neighbourCapacity = 0) {
    this.camera = camera
    this.streetOn = street
    this.npc3d = GFX.npc3d
    this.lifeOn = GFX.npcLife
    this.kidsOn = GFX.schoolKids
    this.rows = sheetRows(this.kidsOn)
    this.total = TOTAL + (street ? streetCapacity(this.lifeOn, this.kidsOn) : 0)
    // The static tail is outside the simulated slots. No extra entry in the
    // street's pool, trail, upload range or random sequence.
    const capacity = this.total + (this.illustrated ? THREE.MathUtils.clamp(Math.trunc(neighbourCapacity), 0, 8) : 0)
    if (this.illustrated) {
      this.drawing = new THREE.InstancedBufferAttribute(new Int8Array(capacity * 2), 2)
      this.drawing.setUsage(THREE.DynamicDrawUsage)
      this.drawingUp = new UploadRanges(this.drawing)
      if (street) this.streetTrail = new Float32Array((this.total - TOTAL) * 3).fill(NaN)
    }
    this.sheetDry = makePassengerSheet(false, street, this.kidsOn, this.illustrated)
    this.uniforms.uMap.value = this.sheetDry

    for (let s = 0; s < N; s++) {
      const marker = track.markerFor(s)
      const point = track.pointAt(marker.tFraction)
      const tangent = track.tangentAt(marker.tFraction)
      const obj = new THREE.Object3D()
      obj.position.copy(point)
      obj.lookAt(point.clone().add(tangent))
      obj.updateMatrixWorld(true)
      const xAxis = new THREE.Vector3().setFromMatrixColumn(obj.matrixWorld, 0)
      const zAxis = new THREE.Vector3().setFromMatrixColumn(obj.matrixWorld, 2)
      this.frames.push({
        matrix: obj.matrixWorld.clone(),
        origin: point.clone(),
        xAxis,
        zAxis,
        side: STATIONS[s].doorSide === 'left' ? 1 : -1,
      })
    }

    const offsets = new Float32Array(capacity * 3)
    const data = new Float32Array(capacity * 3)
    const misc = new Float32Array(capacity * 2)
    this.aOffset = new THREE.InstancedBufferAttribute(offsets, 3)
    this.aData = new THREE.InstancedBufferAttribute(data, 3)
    this.aMisc = new THREE.InstancedBufferAttribute(misc, 2)
    this.offsetUp = new UploadRanges(this.aOffset)
    this.dataUp = new UploadRanges(this.aData)
    this.miscUp = new UploadRanges(this.aMisc)

    // Queue slots, door-major: filling them in order grows every door's pair
    // of files at the same rate, which is what a platform actually looks like.
    for (let s = 0; s < N; s++) {
      const side = this.frames[s].side
      for (let p = 0; p < WAITING_PER_STATION; p++) {
        const i = s * WAITING_PER_STATION + p
        const doorIdx = p % DOOR_ZS.length
        const file = QUEUE_FILES[Math.floor(p / DOOR_ZS.length) % QUEUE_FILES.length]
        const row = Math.floor(p / (DOOR_ZS.length * QUEUE_FILES.length)) % QUEUE_ROWS
        const local = new THREE.Vector2(
          side * (PLATFORM_GEOM.inner + QUEUE_X0 + row * QUEUE_X_STEP + (Math.random() - 0.5) * 0.16),
          DOOR_ZS[doorIdx] + file * QUEUE_Z_SPREAD + (Math.random() - 0.5) * 0.3,
        )
        this.slots.push({ station: s, home: local, roll: p / WAITING_PER_STATION, state: 'ambient', doorIdx, order: row * 2 + (file > 0 ? 1 : 0) })
        data[i * 3 + 0] = Math.floor(Math.random() * STAFF_ROW)
        data[i * 3 + 1] = MODE_HIDDEN
        data[i * 3 + 2] = Math.random() * 8
        misc[i * 2 + 0] = 0.92 + Math.random() * 0.14
        misc[i * 2 + 1] = 1
        this.baseRow[i] = data[i * 3]
        this.idlePhase[i] = data[i * 3 + 2]
        this.baseScale[i] = misc[i * 2]
        this.lifeX[i] = local.x
        this.lifeZ[i] = local.y
        this.writeLocal(i, s, local.x, local.y)
      }
    }

    // One attendant per platform, at its departure end, inside the
    // windscreen's cone of a train stopped on its mark (staffRitual.ts): two
    // units ahead of the cab he was 67° off the driver's axis, and nobody at
    // the controls ever saw him.
    for (let s = 0; s < N; s++) {
      const i = STAFF_BASE + s
      const side = this.frames[s].side
      data[i * 3 + 0] = STAFF_ROW
      data[i * 3 + 1] = MODE_POSE
      data[i * 3 + 2] = POSE_STAND
      misc[i * 2 + 0] = 1.0
      misc[i * 2 + 1] = 1
      this.writeLocal(i, s, side * STAFF_STAND.x, STAFF_STAND.z)
      this.staffPose.push(POSE_STAND)
      this.staffTimer.push(0)
    }
    for (let a = 0; a < ALIGHT_POOL; a++) {
      const i = N * WAITING_PER_STATION + a
      data[i * 3 + 1] = MODE_HIDDEN
      misc[i * 2 + 0] = 0.94 + Math.random() * 0.1
      misc[i * 2 + 1] = 1
    }
    // The street's block (D5-4): hidden until the world is built and
    // enableStreet() hands it its spots.
    for (let i = TOTAL; i < this.total; i++) {
      data[i * 3 + 1] = MODE_HIDDEN
      misc[i * 2 + 0] = 1
      misc[i * 2 + 1] = 1
    }

    // The 0.2.1 figures (Susukino, Nishiki) exist only with `?npc3d=on`: by
    // default every character is a sprite (Rubén: «todos los npc y personajes
    // en 2D, no con los 3D que metimos de prueba, porque aparecen ambos»).
    // No mesh, no material, no draw; aModel stays in the program, all zeros
    // (taking it out would compile a new program for the default position).
    // The street's slots are in `representation` too (it is the aModel
    // attribute, one entry per instance) but never one of the hybrid's
    // figures: their entry stays 0 for ever, so no pedestrian of the street
    // is ever promoted to the 3D kit (acta D5-4, Sam).
    if (this.npc3d) {
      this.hybrid = new HybridPassengers021(
        scene,
        camera,
        this.total,
        WAITING_PER_STATION,
        STAFF_BASE,
        this.aOffset,
        this.aData,
        this.aMisc,
        this.frames,
      )
      this.aModel = new THREE.InstancedBufferAttribute(this.hybrid.representation, 1)
    } else {
      this.aModel = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1)
    }

    const makeInstancedGeo = (base: THREE.BufferGeometry) => {
      const geo = new THREE.InstancedBufferGeometry()
      geo.index = base.index
      geo.attributes.position = base.attributes.position
      geo.attributes.uv = base.attributes.uv
      geo.setAttribute('aOffset', this.aOffset)
      geo.setAttribute('aData', this.aData)
      geo.setAttribute('aMisc', this.aMisc)
      geo.setAttribute('aModel', this.aModel)
      geo.instanceCount = this.total
      return geo
    }

    const plane = new THREE.PlaneGeometry(SPRITE_W, SPRITE_H)
    plane.translate(0, SPRITE_H / 2, 0) // pivot at the feet
    // Keep the 0.3.2 atlas for the legacy and 3D comparisons.
    const rows = this.rows
    const spriteMat = new THREE.ShaderMaterial({
      uniforms: { ...this.uniforms, uDayTint: DAY_TINT_UNIFORM, ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        ...(this.illustrated ? { uFabric: { value: fabricDeltas() } } : {}) },
      vertexShader: /* glsl */ `
        attribute vec3 aOffset;
        attribute vec3 aData; // row, mode, phase
        attribute vec2 aMisc; // scale, flip
        attribute float aModel; // 1 = represented by the close-range 3D kit
        ${this.illustrated ? `
        attribute vec2 aDrawing;
        uniform vec3 uFabric[${TRAVELLER_SHEET.rows * 4}];
        varying vec3 vFabric;
        ` : ''}
        uniform float uTime;
        varying vec2 vUv;
        #include <fog_pars_vertex>
        void main() {
          float mode = aData.y;
          // Mode 2 is "not here"; mode 3 (posed) is visible like the rest.
          float scale = aMisc.x * (abs(mode - 2.0) < 0.5 ? 0.0 : 1.0) * (1.0 - aModel);
          // Idle shuffles between 2 frames; walking runs the 4-frame cycle.
          // Idle shuffles 2 frames, walking runs the 4-frame cycle, and a
          // posed sprite (the attendant) holds whatever frame aData.z names.
          float frame = mode > 2.5
            ? aData.z
            : (mode < 0.5
              ? mod(floor(uTime * 1.7 + aData.z), 2.0)
              : 2.0 + mod(floor(uTime * 7.5 + aData.z * 7.0), 4.0));
          float u = uv.x;
          if (mode >= 0.5 && aMisc.y < 0.0) u = 1.0 - u;
          vec3 local = position;
          ${this.illustrated ? `
          float row = aData.x;
          float col = abs(aDrawing.x);
          if (row != 8.0) {
            // Hold the same portrait even for an idle/stride frame selected
            // by the original simulation (column zero).
            row = aDrawing.y;
            // The plane follows the cropped cell. Put the painted sole
            // exactly on the foot anchor, not ten canvas pixels above it.
            local.x *= ${TRAVELLER_SHEET.span / CELL_W};
            if (col > .5) {
              u = aDrawing.x < 0.0 ? 1.0 - uv.x : uv.x;
              float own = fract(aMisc.x * 91.3 + row * .413);
              float moment = mod(uTime + own * 17.0, 11.0 + own * 6.0);
              if (col == ${REST}.0 || col == ${CHAT}.0) {
                bool talking = col == ${CHAT}.0;
                bool gesturing = talking ? mod(moment,4.6) < 1.95 : moment < 2.45;
                float second = mod(floor(uTime * 1.7 + own * 17.0),2.0);
                frame = gesturing ? 14.0 + second : (talking ? 16.0 : second);
                // Profiles face right. Mirror left-facing three-quarter art
                // when a conversation changes from profile to a gesture.
                if (talking && gesturing && (row == 1.0 || row == 3.0 || row == 7.0 ||
                  row == 12.0 || row == 14.0 || row == 16.0 || row == 18.0)) u = 1.0 - u;
              } else {
                frame = mod(col,32.0) - 1.0;
                if (col > 32.0) {
                  local.x += sign(aDrawing.x) * step(frame,5.0) * uv.y * .13;
                  local.y += mod(frame,2.0) * .046;
                }
              }
            }
          }
          // Shift each file by a colour so consecutive places and the two
          // people sharing a door get different fabrics for the same cut.
          int colour = (gl_InstanceID + gl_InstanceID / ${DOOR_ZS.length}) & 3;
          vFabric = uFabric[int(row) * 4 + colour];
          local.y -= ${SPRITE_H * (CELL_H - TRAVELLER_SHEET.feet) / CELL_H};
          vUv = vec2((frame + u) / ${TRAVELLER_SHEET.cols}.0, (${TRAVELLER_SHEET.rows-1}.0 - row + uv.y) / ${TRAVELLER_SHEET.rows}.0);
          ` : `vUv = vec2((frame + u) / ${SPRITE_COLS}.0, (${rows - 1}.0 - aData.x + uv.y) / ${rows}.0);`}
          // Cylindrical billboard: face the camera plane around Y only, so
          // people stay planted upright on the platform. Built from
          // viewMatrix (its rotation rows are the camera axes) rather than
          // cameraPosition, which is not refreshed reliably for custom
          // ShaderMaterials — sprites built on it simply never appeared.
          vec3 camRight = vec3(viewMatrix[0].x, viewMatrix[1].x, viewMatrix[2].x);
          vec2 right = normalize(vec2(camRight.x, camRight.z));
          vec3 world = vec3(
            aOffset.x + right.x * local.x * scale,
            aOffset.y + local.y * scale,
            aOffset.z + right.y * local.x * scale
          );
          vec4 mvPosition = viewMatrix * vec4(world, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform float uNight;
        uniform vec3 uDayTint; // colour of the light (DayNightCycle) — unlit sprites follow its hue
        varying vec2 vUv;
        ${this.illustrated ? 'varying vec3 vFabric;' : ''}
        #include <fog_pars_fragment>
        void main() {
          vec4 c = texture2D(uMap, vUv);
          if (c.a < ${this.illustrated ? '0.41' : '0.55'}) discard;
          ${this.illustrated ? 'c.rgb += vFabric * max(c.g - max(c.r, c.b), 0.0);' : ''}
          // Hand-dimmed at night (unlit material) — platform lamps keep them readable.
          gl_FragColor = vec4(c.rgb * uDayTint * mix(1.0, 0.42, uNight), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
      fog: true,
    })
    const sprites = new THREE.Mesh(makeInstancedGeo(plane), spriteMat)
    this.peopleGeometry = sprites.geometry
    if (this.drawing) sprites.geometry.setAttribute('aDrawing', this.drawing)
    sprites.frustumCulled = false // instances span the whole loop
    // Dynamic: passengers are placed by live flow, not by the world seed —
    // tagged so the determinism fingerprint reports them apart (see worldHash).
    sprites.userData.dynamic = true
    scene.add(sprites)

    // Contact-shadow blobs: billboards cast no real shadows, and without a
    // dark anchor at the feet everyone looks pasted on. Same trick as the
    // sleeper AO pads.
    const shadowPlane = new THREE.PlaneGeometry(0.78, 0.42)
    shadowPlane.rotateX(-Math.PI / 2)
    const shadowMat = new THREE.ShaderMaterial({
      uniforms: { ...this.shadowUniforms, ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) },
      vertexShader: /* glsl */ `
        attribute vec3 aOffset;
        attribute vec3 aData;
        attribute vec2 aMisc;
        varying vec2 vUv;
        varying float vFogDepth;
        void main() {
          float scale = aMisc.x * (abs(aData.y - 2.0) < 0.5 ? 0.0 : 1.0);
          vUv = uv;
          vec3 world = aOffset + position * scale + vec3(0.0, 0.015, 0.0);
          vec4 mvPosition = viewMatrix * vec4(world, 1.0);
          vFogDepth = -mvPosition.z;
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uNight;
        uniform float fogNear;
        uniform float fogFar;
        varying vec2 vUv;
        varying float vFogDepth;
        void main() {
          float d = length((vUv - 0.5) * 2.0);
          float a = (1.0 - smoothstep(0.2, 1.0, d)) * 0.34;
          // Softer at night (no hard sun), and gone into the fog — a fogged
          // dark blob would read as a stain on the platform.
          a *= mix(1.0, 0.45, uNight);
          a *= 1.0 - smoothstep(fogNear, fogFar * 0.5, vFogDepth);
          gl_FragColor = vec4(0.0, 0.0, 0.0, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      // Not for fog COLOR (the blob fades out instead) but so the renderer
      // keeps this material's fogNear/fogFar uniforms fresh each frame.
      fog: true,
    })
    const shadows = new THREE.Mesh(makeInstancedGeo(shadowPlane), shadowMat)
    this.shadowsGeometry = shadows.geometry
    shadows.frustumCulled = false
    shadows.userData.dynamic = true
    scene.add(shadows)

    if (street && GFX.streetLife && GFX.npcLife && GFX.junction) {
      this.junctionCrowd = new JunctionCrowd(track, sprites, MODE_WALK)
      sprites.add(this.junctionCrowd.mesh)
    }

    this.refreshAmbient()
  }

  /** Fill once, after the anchors exist. Weather and gestures use the same
   * uniforms as the queues, without updating these slots every frame. */
  setNeighbours(neighbours: readonly Neighbour[]) {
    if (!this.drawing) return
    const visible = this.peopleGeometry.instanceCount > this.total
    const count = Math.min(neighbours.length, this.drawing.count - this.total)
    this.neighbourCount = count
    for (let k = 0; k < count; k++) {
      const { x, y, z, row, scale, pose, flip } = neighbours[k]
      const i = this.total + k
      this.aOffset.setXYZ(i, x, y, z)
      this.aData.setXYZ(i, row, MODE_IDLE, 0)
      this.aMisc.setXY(i, scale, 1)
      const column = pose === 'talk' ? CHAT : pose === 'back' ? BACK : REST
      this.drawing.setXY(i, flip ? -column : column, row)
    }
    if (count > 0) {
      this.offsetUp.mark(this.total, count)
      this.dataUp.mark(this.total, count)
      this.miscUp.mark(this.total, count)
      this.drawingUp!.mark(this.total, count)
    }
    this.setNeighboursVisible(visible)
  }

  setNeighboursVisible(visible: boolean) {
    const count = this.total + (visible ? this.neighbourCount : 0)
    this.peopleGeometry.instanceCount = this.shadowsGeometry.instanceCount = count
  }

  /**
   * The street's people (D5-4, `?street`): called once the world is built,
   * with the spots streetLife.planStreetSpots found in it. A no-op under
   * `?street=off`, where the street's block does not exist.
   */
  enableStreet(spots: StreetSpots, rng: () => number = Math.random, occluder: StreetOccluder | null = null): StreetLife | null {
    if (!this.streetOn) return null
    // Only the dev report asks it (report: who is actually seen); the frame never does.
    this.occluder = occluder
    this.street = new StreetLife(
      spots,
      {
        offsets: this.aOffset.array as Float32Array,
        data: this.aData.array as Float32Array,
        misc: this.aMisc.array as Float32Array,
        base: TOTAL,
        peopleRows: STAFF_ROW,
        bikeRow: STAFF_ROW,
        bikeFrames: BIKE_FRAMES,
        kidRows: this.kidsOn ? KID_ROWS : [],
      },
      rng,
      { life: this.lifeOn, kids: this.kidsOn },
    )
    return this.street
  }

  /** The street's last frame, for the dev report and the tests. */
  get streetLife(): StreetLife | null {
    return this.street
  }

  private platformPortrait(i: number) {
    // Alighters can still be walking after their station has been released.
    if (i >= SLOTS) return this.drawing!.getY(i)
    const station = this.slots[i].station
    const row = this.aData.getX(i)
    return quietStreetZone(station)
      ? quietQueueRow(row, i, station, i - station * WAITING_PER_STATION, DOOR_ZS.length)
      : travellerRow(row, i)
  }

  private setDrawing(i: number, pose: number, row = this.platformPortrait(i)) {
    const drawing = this.drawing!
    if (drawing.getX(i) === pose && drawing.getY(i) === row) return
    drawing.setXY(i, pose, row)
    if (i < TOTAL) this.drawingUp!.place(i)
    else this.drawingUp!.mark(TOTAL, this.total - TOTAL)
  }

  /** Walks on and off the train follow their actual speed, including the
   * faster late arrivals. No per-frame writes while holding a drawing. */
  private faceWalk(i: number, dx: number, dz: number, speed: number, dt: number) {
    if (!this.drawing) return
    const axis = this.walkColumn(i, dx, dz)
    const phase = this.crossingStep[i] += dt * speed * STREET_LIFE.framesPerUnit / this.aMisc.getX(i)
    const pose = stridePose(axis, phase)
    // Signed columns 33..46 carry the same gait with a hurried lean.
    this.setDrawing(i, speed > 1.94 ? pose + Math.sign(pose) * 32 : pose)
  }

  private walkColumn(i: number, dx: number, dz: number) {
    const last = this.drawing!.getX(i) % 32
    return facingColumn(dx, dz, this.eye.x - this.aOffset.getX(i), this.eye.z - this.aOffset.getZ(i), last)
  }

  private dressStreet(street: StreetLife) {
    const trail = this.streetTrail!
    for (let i = TOTAL; i < this.total; i++) {
      const k = i - TOTAL
      const t = k * 3
      const kind = street.kindOf(k)
      if (!kind || kind === 'bike') {
        trail[t] = trail[t + 2] = NaN
        continue
      }
      const x = this.aOffset.getX(i), z = this.aOffset.getZ(i)
      const dx = x - trail[t], dz = z - trail[t + 1]
      trail[t] = x
      trail[t + 1] = z
      const chat = street.chatting(k)
      // Some friends waiting together are schoolmates. Keep their clothes
      // through the whole conversation, including their turns and pauses.
      const students = chat && street.groupOf(k) % 3 === 1
      // Pace can rise to make way for children. Cast just once for this
      // identity, even when crossing into another zone or stopping to look.
      const base = this.aData.getX(i)
      const identity = Math.fround(base + this.aMisc.getX(i))
      let row = this.drawing!.getY(i)
      if (street.writes.reseeded || trail[t + 2] !== identity) {
        trail[t + 2] = identity
        row = travellerRow(base, i, street.worldSpeedOf(k), students ? street.wayOf(k) : 0,
          !street.isTeacher(k) && street.quietOriginOf(k))
      }
      const flip = this.aMisc.getY(i)
      const step = street.frameOf(k)
      let pose = REST
      if (chat) pose = street.looking(k) ? flip * (students ? CHAT : PROFILE) : REST
      else if (street.looking(k)) pose = flip * PROFILE
      else if (step >= 2 && this.aData.getY(i) === MODE_POSE) {
        // Deltas come from the final ground position, even on a crossing,
        // on a bend or sidestepping a parked car. Ignore reseeds and cuts.
        const dist2 = dx * dx + dz * dz
        if (dist2 > 1e-10 && dist2 < 1) pose = stridePose(this.walkColumn(i, dx, dz), step - 2)
        else if (dist2 === 0 && !street.pausedOf(k)) pose = this.drawing!.getX(i) || REST
        else pose = flip * PROFILE
      } else if (this.aData.getY(i) === MODE_WALK) pose = 0
      this.setDrawing(i, pose, row)
    }
  }

  private updateStreet(dt: number, night: number, ctx: PassengerContext) {
    const street = this.street
    if (!street) return
    const cam = this.camera as THREE.PerspectiveCamera
    // (The frustum and the eye were set at the top of update(), this frame.)
    this.tmpDir.setFromMatrixColumn(cam.matrixWorld, 0)
    this.sightV.setFromMatrixColumn(cam.matrixWorld, 2)
    // One frame object and one range object, mutated: nothing is allocated per frame.
    const f = this.streetFrame
    f.dt = dt
    f.eyeT = ctx.eyeT ?? 0
    f.urbanity = ctx.urbanity ?? 0
    f.night = night
    f.hour = ctx.hour ?? 12
    f.bustle = ctx.bustle
    f.rightX = this.tmpDir.x
    f.rightZ = this.tmpDir.z
    // The camera looks down its −Z: where the street's newcomers are wanted (STREET_LIFE.ahead*).
    f.fwdX = -this.sightV.x
    f.fwdZ = -this.sightV.z
    const w: StreetWrites = street.update(f)
    if (this.streetTrail) this.dressStreet(street)
    if (w.offsetCount > 0) {
      // Only the live walkers' positions go up, unless something else wrote
      // the attribute since the last upload (then the whole of it does).
      // three empties updateRanges after each upload; ours is the only range
      // the street ever adds, so the same object goes back in. Still in the
      // list, it has not gone up yet (a step without a draw: the capture
      // harness settles a pose so): it GROWS to cover this step's writes too,
      // or a reseed's positions never reach the GPU (revision: three people
      // on the wall at Kiyomizu, in memory and not drawn).
      // The platforms' blocks (UploadRanges) sit in the same list, below TOTAL: three sorts and merges them.
      if (!this.offsetFull) {
        const ranges = this.aOffset.updateRanges
        const from = (TOTAL + w.offsetFrom) * 3
        const to = from + w.offsetCount * 3
        if (ranges.indexOf(this.streetRange) < 0) {
          ranges.push(this.streetRange)
          this.streetRange.start = from
          this.streetRange.count = to - from
        } else {
          const start = Math.min(this.streetRange.start, from)
          this.streetRange.count = Math.max(this.streetRange.start + this.streetRange.count, to) - start
          this.streetRange.start = start
        }
      }
      this.aOffset.needsUpdate = true
    }
    // The street writes its frames and scales only in its own block [TOTAL, total): that block, not the attribute.
    if (w.dataDirty) this.dataUp.mark(TOTAL, this.total - TOTAL)
    if (w.miscDirty) this.miscUp.mark(TOTAL, this.total - TOTAL)
  }

  /** The 0.2.1 figures' budget report — null when they do not exist (GFX.npc3d off, the default). */
  get hybridReport(): HybridPassengerReport | null {
    return this.hybrid ? this.hybrid.report : null
  }

  private updateHybrid(dt: number) {
    const hybrid = this.hybrid
    if (!hybrid) return
    hybrid.update(dt)
    if (hybrid.consumeRepresentationDirty()) this.aModel.needsUpdate = true
  }

  /**
   * Weather wardrobe: on wet days most commuters carry a furled umbrella.
   * One texture swap for every platform on the loop — the wet sheet is baked
   * once on first use and cached, so flipping weather costs nothing after.
   */
  setWet(wet: boolean) {
    if (wet === this.wet) return
    this.wet = wet
    this.hybrid?.setWet(wet)
    if (wet && !this.sheetWet) this.sheetWet = makePassengerSheet(true, this.streetOn, this.kidsOn, this.illustrated)
    this.uniforms.uMap.value = wet ? this.sheetWet! : this.sheetDry
  }

  /**
   * Bakes the wet sheet ahead of time and hands it back, so the caller can
   * push it to the GPU as well (Game.start does, with renderer.initTexture):
   * a baked canvas is still not an uploaded texture, and a mid-drive weather
   * front should pay for neither.
   */
  prebakeWet(): THREE.CanvasTexture {
    if (!this.sheetWet) this.sheetWet = makePassengerSheet(true, this.streetOn, this.kidsOn, this.illustrated)
    return this.sheetWet
  }

  /**
   * The fair-weather sheet, for the same ahead-of-time upload. Baked in the
   * constructor, but a session that OPENS under rain has never drawn it, and
   * an undrawn texture is not on the GPU.
   */
  get drySheet(): THREE.CanvasTexture {
    return this.sheetDry
  }

  /** Writes a slot's local-platform position into the world-space offset attribute. */
  private writeLocal(index: number, station: number, lx: number, lz: number) {
    this.tmpV3.set(lx, PLATFORM_GEOM.top + 0.02, lz).applyMatrix4(this.frames[station].matrix)
    this.aOffset.setXYZ(index, this.tmpV3.x, this.tmpV3.y, this.tmpV3.z)
    // Its block goes up (its station's 18 places, the alighters, or one attendant), beside the street's range (D5-4).
    this.offsetUp.place(index)
  }

  /** A place's mode, written (and its block marked) only when it changes. */
  private setMode(index: number, mode: number) {
    if (this.aData.getY(index) === mode) return
    if (this.drawing && mode !== MODE_WALK) {
      this.crossingStep[index] = 0
      this.setDrawing(index, 0)
    }
    this.aData.setY(index, mode)
    this.dataUp.place(index)
  }

  /**
   * How long each queue looks. `counts` are PassengerFlow's real numbers, so a
   * hub in the rush shows every door with a full pair of files while a quiet
   * platform at midnight shows one person — and skipping a station visibly
   * lengthens the queue you will find next lap.
   */
  setWaitingCounts(counts: Float64Array) {
    for (let s = 0; s < N; s++) {
      // ~8 real people per sprite: the platform reads as busy long before the
      // 420-person cap, and the queue still visibly deepens all the way up.
      this.visibleWaiting[s] = counts[s] < 1 ? 0
        : Math.min(WAITING_PER_STATION, Math.max(1, Math.round(counts[s] / RIDERS_PER_WALKER)))
    }
    this.refreshAmbient()
  }

  /**
   * Applies the visible-queue length to the slots. Only a change of
   * visibility is written: a shown figure keeps whatever the platform's life
   * gave it (a frame, a turn, a step away), and appears on its place.
   */
  private refreshAmbient() {
    const d = this.aData.array as Float32Array
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i]
      if (slot.state !== 'ambient' || slot.station === this.boardingStation) continue
      const rank = i - slot.station * WAITING_PER_STATION
      const shown = rank < this.visibleWaiting[slot.station]
      const hidden = d[i * 3 + 1] === MODE_HIDDEN
      if (shown && hidden) this.setMode(i, MODE_IDLE)
      else if (!shown && !hidden) this.setMode(i, MODE_HIDDEN)
    }
  }

  /**
   * Doors open: the riders getting off step out, straight down the middle of
   * the doorway. The two waiting files stand aside precisely so this lane
   * stays clear — nobody boards until releaseQueue() says the door is free.
   */
  beginAlighting(station: number, alighting = 4, train?: StoppedTrain) {
    this.endBoarding(true)
    // Everyone waiting here is on their place, facing the edge, as published (the life is calm by now; a teleport is not).
    if (this.lifeOn) this.settleStation(station)
    this.boardingStation = station
    const frame = this.frames[station]
    const access = train ? stopPassages(train, frame.matrix, frame.side, GFX.thresholdWalk) : undefined
    this.passages = access?.passages
    this.openDoors = access?.doors
    // An empty list means no service. Never fall back to the painted
    // queue marks, which are only used by the platform-only rehearsal.
    if (access && !access.doorMask) return 0
    const doorX = frame.side * (PLATFORM_GEOM.inner + 0.55)
    const exits = this.exitObstacles.get(station)
    const shown = Math.min(ALIGHT_POOL, Math.max(0, alighting))
    this.exits.total = shown
    // Alighters start in the vestibules, not at the waiting files. In a
    // short stop several files may serve one door, leaving another free.
    const doorPick: (DoorPassage | number)[] = [...(this.openDoors ?? DOOR_ZS)].sort(() => Math.random() - 0.5)
    for (let a = 0; a < shown; a++) {
      const i = N * WAITING_PER_STATION + a
      const door = doorPick[a % doorPick.length]
      const passage = typeof door === 'number' ? undefined : door
      const doorZ = typeof door === 'number' ? door : exitLane(door.edge.y)
      const landing = new THREE.Vector2(doorX, doorZ)
      const local = passage ? passage.inside.clone() : landing
      // Straight out of the door first (the gap between the files), and only
      // then off along the platform — never diagonally through the queue.
      const clear = new THREE.Vector2(frame.side * (PLATFORM_GEOM.inner + QUEUE_X0 + QUEUE_X_STEP * QUEUE_ROWS + 0.6), doorZ)
      const exit = new THREE.Vector2(
        frame.side * (PLATFORM_GEOM.outer - 1.3 - Math.random() * 2),
        THREE.MathUtils.clamp(doorZ + (Math.random() - 0.5) * 16, -PLATFORM_GEOM.len / 2 + 3, PLATFORM_GEOM.len / 2 - 3),
      )
      if (exits) clearExit(exits, frame.side, clear, exit)
      this.aData.setX(i, Math.floor(Math.random() * STAFF_ROW))
      if (this.drawing) this.setDrawing(i, 0, travellerRow(this.aData.getX(i), i, 0, 0, quietStreetZone(station)))
      this.dataUp.place(i)
      this.writeLocal(i, station, local.x, local.y)
      let delay = 0.25 + a * 0.16 + Math.random() * 0.3
      if (passage) {
        // A short platform at a very early/late stop can funnel several
        // alighters through one opening. Leave a stride between them.
        for (const prior of this.walkers) {
          if (prior.passage === passage) delay = Math.max(delay, prior.delay + 0.62)
        }
      }
      const speed = WALK_SPEED * (0.95 + Math.random() * 0.3)
      const points = [clear, exit]
      this.walkers.push({
        index: i,
        station,
        local,
        waypoints: points,
        wp: 0,
        delay,
        speed,
        passage,
        plan: passage || (this.walkAroundOn && this.platformBoxes[station]) ? { landing, points, speed } : undefined,
      })
    }
    return access?.doorMask ?? -1
  }

  /** Files normally stay together. If a displaced stop leaves a much
   * closer opening on one side of the file, take it instead. */
  private boardingPassage(slot: WaitingSlot) {
    let passage = this.passages?.[slot.doorIdx]
    if (passage && this.openDoors) {
      for (const d of this.openDoors) {
        if (Math.abs(d.edge.y - slot.home.y) + .5 < Math.abs(passage.edge.y - slot.home.y)) passage = d
      }
    }
    return passage
  }

  /**
   * The doorway is clear: the files may step in, head of the queue first and
   * one at a time per door. Called by the transfer once the alighters are out,
   * so the visible order always matches the counters.
   *
   * `seconds` is the boarding time LEFT, not the stop's whole allowance: the
   * alighters have already spent part of it, and the stragglers' hurry is
   * judged against what remains.
   */
  releaseQueue(station: number, seconds: number, toBoard = Infinity) {
    if (station !== this.boardingStation || this.queueReleased === station) return
    this.queueReleased = station
    if (this.openDoors?.length === 0 || toBoard <= 0) return
    const remaining = Math.ceil(toBoard / RIDERS_PER_WALKER)
    const frame = this.frames[station]
    const doorX = frame.side * (PLATFORM_GEOM.inner + 0.55)
    const clearAt = 0.15
    const files: { i: number; slot: WaitingSlot; passage?: DoorPassage }[] = []
    const first = station * WAITING_PER_STATION
    for (let i = first; i < first + WAITING_PER_STATION; i++) {
      const slot = this.slots[i]
      if (slot.state !== 'ambient') continue
      if (this.aData.getY(i) !== MODE_IDLE) continue // not shown → nobody there
      files.push({ i, slot, passage: this.boardingPassage(slot) })
    }
    if (this.openDoors && remaining < files.length) {
      // When places are scarce, let a file facing an open door board
      // before someone stranded at the far end of an overhanging car.
      files.sort((a, b) => a.slot.home.distanceTo(a.passage!.edge) - b.slot.home.distanceTo(b.passage!.edge))
      files.length = remaining
    }
    this.entries.total = files.length
    for (const { i, slot, passage } of files) {
      slot.state = 'boarding'
      const doorZ = DOOR_ZS[slot.doorIdx]
      const speed = WALK_SPEED * (0.92 + Math.random() * 0.2)
      // Stagger the files, then use the actual opening to manage merges.
      const delay = clearAt + slot.order * 0.62 + Math.random() * 0.12
      const late = delay + 1.4 > seconds
      // Anyone who would otherwise miss the doors hurries — the shuffle-run
      // of someone who can see the train they are about to lose.
      const walkSpeed = late ? speed * 1.45 : speed
      const line = new THREE.Vector2(slot.home.x, doorZ)
      // Walk parallel to the train on the slab, safely behind the
      // platform edge. Only the last leg is allowed to enter the car.
      // A cached route to a painted mark is stale on a displaced stop.
      const approach: THREE.Vector2[] = []
      if (passage) {
        const lane = frame.side * (PLATFORM_GEOM.inner + 1)
        const centre = exitLane(passage.edge.y)
        const shift = centre - slot.home.y
        // Keep the landing itself empty while alighters use it. On a
        // displaced stop, walk along the free strip ahead of the files.
        const file = Math.sign(-shift) || 1
        if (Math.abs(shift) > 2) approach.push(new THREE.Vector2(lane, slot.home.y - file * .6))
        approach.push(new THREE.Vector2(lane, centre + file * .78))
      } else approach.push(line, new THREE.Vector2(doorX, doorZ))
      const route = this.walkRoute(station, slot.home, approach, walkSpeed, true, passage ? -1 : i)
      // Stay outside the train until aligned, then walk squarely through the
      // aperture. Only the sill decides who boarded on an early close.
      const start = Math.min(delay, Math.max(0.2, seconds - 1.2))
      let pace = walkSpeed * route.pace
      if (passage) {
        route.waypoints.push(passage.edge, passage.inside)
        // The real doorway can be several metres along the platform. Budget
        // the rendered walk once, including a frame per turn.
        let length = 0
        let from = slot.home
        for (const to of route.waypoints) {
          length += from.distanceTo(to)
          from = to
        }
        const left = Math.max(0.1, seconds - start - 0.05 * (route.waypoints.length + 1))
        pace = Math.min(WALK_SPEED_MAX, Math.max(pace, length / left))
      }
      this.walkers.push({
        index: i,
        station,
        local: slot.home.clone(),
        waypoints: route.waypoints,
        wp: 0,
        delay: start,
        speed: pace,
        slot,
        passage,
        line: route.detour && !passage ? { at: slot.home.clone(), to: line, speed: walkSpeed, reached: false } : undefined,
      })
    }
  }

  /**
   * Doors closing. Anyone who reached the doorway is aboard; anyone still in
   * the queue goes back to standing there, because they did not make it and
   * the counters have not counted them.
   */
  endBoarding(reset = false) {
    let active = 0
    for (const w of this.walkers) {
      const reachedDoor = w.passage ? w.crossed : w.line ? w.line.reached : w.wp >= w.waypoints.length - 1
      if (!reset && !w.finishing && w.passage && this.aData.getY(w.index) === MODE_WALK) {
        // A step already on the sill has time to finish. Someone still
        // approaching it turns back on their own side of the closing door.
        w.finishing = 'clear'
        if (w.slot) {
          if (reachedDoor) {
            w.slot.state = 'boarded'
            this.restock.mark(w.station)
          } else {
            w.finishing = 'return'
            w.waypoints.length = w.wp
            w.waypoints.reverse().push(w.slot.home)
            w.wp = 0
            w.speed = WALK_SPEED
          }
        } else if (!reachedDoor) {
          w.finishing = 'return'
          w.waypoints = [w.passage.inside]
        }
        this.walkers[active++] = w
        continue
      }
      if (w.slot && reachedDoor) {
        this.setMode(w.index, MODE_HIDDEN)
        w.slot.state = 'boarded'
        this.restock.mark(w.station)
      } else if (w.slot) {
        // Back to the platform: still waiting, still counted as waiting —
        // and back in their place in the file, not frozen mid-stride.
        w.slot.state = 'ambient'
        this.writeLocal(w.index, w.station, w.slot.home.x, w.slot.home.y)
        this.lifeX[w.index] = w.slot.home.x
        this.lifeZ[w.index] = w.slot.home.y
        this.lifeState[w.index] = LIFE_STAND
        this.setMode(w.index, MODE_IDLE)
      } else {
        this.setMode(w.index, MODE_HIDDEN)
      }
    }
    this.walkers.length = active
    this.entries.total = this.entries.crossed = 0
    this.exits.total = this.exits.crossed = 0
    this.passages = undefined
    this.openDoors = undefined
    this.boardingStation = -1
    this.queueReleased = -1
  }

  /**
   * Refills one platform's boarded slots. Each sprite was left where it
   * stepped aboard — on the door threshold — so it goes back to its place in
   * the queue before it is allowed to show again.
   */
  private readonly restockStation = (station: number) => {
    const base = station * WAITING_PER_STATION
    for (let p = 0; p < WAITING_PER_STATION; p++) {
      const slot = this.slots[base + p]
      if (slot.state !== 'boarded') continue
      slot.state = 'ambient'
      slot.roll = Math.random()
      this.writeLocal(base + p, station, slot.home.x, slot.home.y)
      this.lifeX[base + p] = slot.home.x
      this.lifeZ[base + p] = slot.home.y
      this.lifeState[base + p] = LIFE_STAND
    }
  }

  /**
   * The attendant's shift (staffRitual.ts). Pointing at the incoming train
   * (指差喚呼 — point and call) is a real safety procedure, not decoration:
   * the arm goes out as the train appears and the bow greets the driver at a
   * stand. The departure half happens BEFORE the train moves — the raised arm
   * of the all-clear as the doors close, then the salute — because once the
   * cab has moved a unit he is out of the glass; a second bow sees it off.
   */
  /** Platform s's attendant is in `situation` this frame: its timer runs on, or restarts on a change; its pose written when it moves. */
  private setStaff(s: number, situation: StaffSituation, dt: number) {
    const i = STAFF_BASE + s
    if (this.staffSituation[s] !== situation) {
      this.staffSituation[s] = situation
      this.staffTimer[s] = 0
    } else {
      this.staffTimer[s] += dt
    }
    const frame = staffFrame(situation, this.staffTimer[s])
    if (this.staffPose[s] !== frame) {
      this.staffPose[s] = frame
      this.aData.setZ(i, frame)
      this.dataUp.place(i)
    }
  }

  private updateStaff(dt: number, ctx: PassengerContext) {
    const t = ctx.targetStation
    this.setStaff(t, targetSituation(ctx), dt)

    // The platform just left: the all-clear holds until the train moves, and
    // "moved" is a wheel turning, not a distance from the marker (which reads
    // a whole lap when the stop fell short of it).
    const p = prevStationIndex(t)
    if (p !== t) {
      if (this.staffReleasedTo !== t) {
        this.staffReleasedTo = t
        this.staffMoved = false
      }
      if (ctx.speed01 > 0.02) this.staffMoved = true
      this.setStaff(p, departedSituation(this.staffMoved), dt)
    }
  }

  // ——— The waiting crowd's life (GFX.npcLife) ———
  //
  // Standing is the published idle: MODE_IDLE, the shader swapping the two
  // front frames at 1.7 Hz on the place's own phase (0.2.4's queue). The life
  // is laid ON it, never instead of it (review: the queues, held on one
  // CPU-chosen frame, changed frame 8 times less often than published —
  // Rubén's «están estáticos»): a look holds a profile that still sways
  // (frames 3 and 5, the two passing frames, on the same cadence), a step
  // walks, and back on the place the shader's sway takes over again.

  /** A place shows `frame` (MODE_POSE) facing `flip`: written only when it changes; the report notes when. */
  private pose(i: number, frame: number, flip: number) {
    // A front frame is never mirrored: the same figure with its bag in the other hand is a jump, not a turn.
    if (frame < 2) flip = 1
    const d = this.aData.array as Float32Array
    const o = i * 3
    if (d[o + 1] !== MODE_POSE || d[o + 2] !== frame) {
      // Into or out of a profile is a turn (from the idle's front frames too).
      if ((d[o + 1] === MODE_POSE && d[o + 2] >= 2) !== frame >= 2) this.lastTurn[i] = this.lifeClock
      d[o + 1] = MODE_POSE
      d[o + 2] = frame
      this.dataUp.place(i)
      this.lastChange[i] = this.lifeClock
      this.lifeChanges++
    }
    const m = this.aMisc.array as Float32Array
    if (m[i * 2 + 1] !== flip) {
      m[i * 2 + 1] = flip
      this.miscUp.place(i)
      this.lastChange[i] = this.lifeClock
      this.lastTurn[i] = this.lifeClock
    }
  }

  /** Back to the published idle on the spot it stands: MODE_IDLE, its own phase, facing the edge. */
  private idle(i: number) {
    const d = this.aData.array as Float32Array
    const o = i * 3
    if (d[o + 1] !== MODE_IDLE || d[o + 2] !== this.idlePhase[i]) {
      if (d[o + 1] === MODE_POSE && d[o + 2] >= 2) this.lastTurn[i] = this.lifeClock
      if (d[o + 1] !== MODE_IDLE) this.lifeChanges++
      d[o + 1] = MODE_IDLE
      d[o + 2] = this.idlePhase[i]
      this.dataUp.place(i)
      this.lastChange[i] = this.lifeClock
    }
    const m = this.aMisc.array as Float32Array
    if (m[i * 2 + 1] !== 1) {
      m[i * 2 + 1] = 1
      this.miscUp.place(i)
      this.lastChange[i] = this.lifeClock
    }
  }

  /** A profile standing still sways like the idle: the two passing frames (3, 5) on the idle's cadence and the place's phase. */
  private profileFrame(i: number): number {
    return (Math.floor(this.uniforms.uTime.value * 1.7 + this.idlePhase[i]) & 1) === 0 ? 3 : 5
  }

  /** The way a profile faces, as the camera sees a direction (dx, dz) of the platform's frame; `keep` with no clear reading. */
  private flipFor(s: number, dx: number, dz: number, camRX: number, camRZ: number, keep: number): number {
    const fr = this.frames[s]
    const wdx = fr.xAxis.x * dx + fr.zAxis.x * dz
    const wdz = fr.xAxis.z * dx + fr.zAxis.z * dz
    const len = Math.hypot(wdx, wdz) || 1
    const dot = (camRX * wdx + camRZ * wdz) / len
    return Math.abs(dot) > 0.25 ? (dot >= 0 ? 1 : -1) : keep
  }

  /** A place back on its spot in the queue, standing (out of sight, or a platform leaving the eye's reach). */
  private home(i: number) {
    const slot = this.slots[i]
    // lifeX/lifeZ are float32: compared with the place rounded the same way (a double never equals them, and every
    // hidden place was written — and the whole offset buffer uploaded — every frame).
    if (this.lifeX[i] !== Math.fround(slot.home.x) || this.lifeZ[i] !== Math.fround(slot.home.y)) {
      this.lifeX[i] = slot.home.x
      this.lifeZ[i] = slot.home.y
      this.writeLocal(i, slot.station, slot.home.x, slot.home.y)
    }
    this.lifeState[i] = LIFE_STAND
  }

  /**
   * A platform leaving the eye's reach, or about to open its doors: every
   * waiting place back on its spot, in the published idle (MODE_IDLE, its
   * own phase, facing the edge). Writes only what differs from that.
   */
  private settleStation(s: number) {
    const d = this.aData.array as Float32Array
    const m = this.aMisc.array as Float32Array
    for (let q = 0; q < WAITING_PER_STATION; q++) {
      const i = s * WAITING_PER_STATION + q
      if (this.slots[i].state !== 'ambient') continue
      this.home(i)
      this.awake[i] = 0
      this.small[i] = 0
      if (d[i * 3 + 1] !== MODE_HIDDEN && (d[i * 3 + 1] !== MODE_IDLE || d[i * 3 + 2] !== this.idlePhase[i])) {
        d[i * 3 + 1] = MODE_IDLE
        d[i * 3 + 2] = this.idlePhase[i]
        this.dataUp.place(i)
      }
      if (m[i * 2 + 1] !== 1) {
        m[i * 2 + 1] = 1
        this.miscUp.place(i)
      }
    }
    this.settled[s] = 1
  }

  /**
   * The StationKit pieces of every kit station (Game hands the records it
   * fused, once, at load): what stands on the slab between a walker's ankle
   * and head — a canopy column, a bench, a post, a wall — becomes a box the
   * platform's life routes round (routeClear). Paint and what hangs above the
   * head (a roof, a sign) are not in the way.
   */
  setPlatformObstacles(
    stations: readonly { index: number; pieces: readonly KitPiece[] }[],
    /**
     * …and what the authored passes plant on their platforms (Susukino,
     * Nishiki, Nara: artStations.artPlatformObstacles, recorded from the very
     * recipes ArtPass021/023 draw), as unsigned boxes — the kit lays only
     * the substrate there, and their columns, benches and pavilion were
     * invisible to the crowd (verification: a step ended inside a column's
     * foot at Susukino). The same band and footprint as the kit's pieces.
     */
    authored: readonly { index: number; boxes: readonly Aabb[]; avoidOnExit?: boolean }[] = [],
  ) {
    const lists = new Map<number, number[]>()
    this.exitObstacles.clear()
    for (const roofs of this.canopies) roofs.length = 0
    const take = (index: number, b: Aabb, avoidOnExit = false) => {
      if (index < 0 || index >= N) return
      let list = lists.get(index)
      if (!list) lists.set(index, (list = []))
      if (!bodyObstacle(b)) return
      list.push(b.min[0], b.max[0], b.min[2], b.max[2])
      if (avoidOnExit) {
        let exits = this.exitObstacles.get(index)
        if (!exits) this.exitObstacles.set(index, (exits = []))
        exits.push(b)
      }
    }
    for (const st of stations) {
      if (st.index >= 0 && st.index < N && !lists.has(st.index)) lists.set(st.index, [])
      for (const p of st.pieces) if (!isPaint(p)) {
        const box = pieceAabb(p)
        if (p.role === 'roof' && box.max[0] - box.min[0] > .8) this.canopies[st.index]?.push(box)
        take(st.index, box)
      }
    }
    for (const st of authored) for (const b of st.boxes) {
      // The authored stations have no role tags. Only broad overhead slabs
      // count, excluding signs, beams and the roofs of the shops at the back.
      if (b.min[1] > PLATFORM_GEOM.top + 2.4 && b.min[0] < 8 && b.max[0] - b.min[0] > 3 && b.max[2] - b.min[2] > 3) {
        this.canopies[st.index]?.push(b)
      }
      take(st.index, b, st.avoidOnExit)
    }
    for (const [index, list] of lists) this.platformBoxes[index] = list.length > 0 ? Float32Array.from(list) : null
    // The waiting places' walks to their doors, planned now (at load) and not in the frame the doors open.
    this.boardPlans.clear()
    this.walkGraphs.fill(null)
    if (!this.walkAroundOn) return
    for (let s = 0; s < N; s++) {
      const boxes = this.platformBoxes[s]
      if (boxes) this.walkGraphs[s] = walkGraph(boxes)
    }
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i]
      const boxes = this.platformBoxes[slot.station]
      if (!boxes) continue
      const doorZ = DOOR_ZS[slot.doorIdx]
      const doorX = this.frames[slot.station].side * (PLATFORM_GEOM.inner + 0.55)
      this.boardPlans.set(i, this.planWalk(slot.station, boxes, slot.home, [new THREE.Vector2(slot.home.x, doorZ), new THREE.Vector2(doorX, doorZ)], true))
    }
  }

  /**
   * The walk of an alighter or a boarder (GFX.walkAround): the published
   * points from `from`, going round what stands on the platform
   * (walkAround.ts). Where the published walk meets nothing it is returned
   * as it is — same points, same speed. Otherwise:
   *   · a place standing inside a piece steps out of it first;
   *   · a boarder walks by the doorway's line (moved off a piece if it falls
   *     on one) unless that is over WALK_DETOUR_SLACK × the published walk:
   *     then the shortest way to the door, if shorter (going round to the
   *     line and back was Nara's 9.76 m walk);
   *   · no waypoint is left that the walk reaches and leaves the way it came
   *     (walkUnreverse);
   *   · `pace` (1…WALK_PACE_MAX, and never past WALK_SPEED_MAX) hurries the
   *     walker towards arriving when the published walk did, over the WHOLE
   *     walk — an alighter's detour is mostly on its way off.
   * Who boards does not hang on any of it (Walker.line). No dice. A boarder's
   * walk depends only on its place, so it is planned once per obstacle list
   * (`slot`, the cache filled by setPlatformObstacles).
   */
  private walkRoute(s: number, from: THREE.Vector2, points: THREE.Vector2[], speed: number, boarder: boolean, slot = -1): WalkPlan {
    const boxes = this.walkAroundOn ? this.platformBoxes[s] : null
    if (!boxes) return { waypoints: points, pace: 1, detour: false }
    let plan = slot >= 0 ? this.boardPlans.get(slot) : undefined
    if (plan === undefined) {
      plan = this.planWalk(s, boxes, from, points, boarder)
      if (slot >= 0) this.boardPlans.set(slot, plan)
    }
    if (!plan) return { waypoints: points, pace: 1, detour: false }
    const side = this.frames[s].side
    const waypoints: THREE.Vector2[] = []
    for (let k = 0; k < plan.pts.length; k += 2) waypoints.push(new THREE.Vector2(side * plan.pts[k], plan.pts[k + 1]))
    const pace = plan.length > plan.published ? Math.min(WALK_PACE_MAX, plan.length / plan.published, Math.max(1, WALK_SPEED_MAX / speed)) : 1
    return { waypoints, pace, detour: true }
  }

  /** The geometry of walkRoute, in the unsigned frame: null when the published walk meets nothing. */
  private planWalk(s: number, boxes: Float32Array, from: THREE.Vector2, points: readonly THREE.Vector2[], boarder: boolean): RoutePlan | null {
    const side = this.frames[s].side
    const graph = this.walkGraphs[s] ?? undefined
    const au = side * from.x
    const az = from.y
    const pub: number[] = []
    for (const p of points) pub.push(side * p.x, p.y)
    let meets = false
    for (let k = 0, u = au, z = az; k < pub.length && !meets; k += 2) {
      const [mu, mz] = walkPointOut(boxes, pub[k], pub[k + 1])
      meets = mu !== pub[k] || mz !== pub[k + 1] || walkLegMeets(boxes, u, z, pub[k], pub[k + 1])
      u = pub[k]
      z = pub[k + 1]
    }
    if (!meets) return null
    // A place inside a piece steps out of it first, the shortest way (walkStepOut).
    const outOf = walkStepOut(boxes, au, az)
    const via = (): number[] => {
      const out: number[] = outOf ? [outOf[0], outOf[1]] : []
      let u = outOf ? outOf[0] : au
      let z = outOf ? outOf[1] : az
      for (let k = 0; k < pub.length; k += 2) {
        const [bu, bz] = walkPointOut(boxes, pub[k], pub[k + 1])
        walkLeg(boxes, u, z, bu, bz, out, graph)
        u = bu
        z = bz
      }
      walkUnreverse(boxes, au, az, out)
      // An alighter's way off ends anywhere: not with a step back from the last corner to a point moved off a piece.
      const n = out.length
      if (!boarder && n >= 4) {
        const pu = n >= 6 ? out[n - 6] : au
        const pz = n >= 6 ? out[n - 5] : az
        const iu = out[n - 4] - pu
        const iz = out[n - 3] - pz
        const ou = out[n - 2] - out[n - 4]
        const oz = out[n - 1] - out[n - 3]
        const lo = Math.hypot(ou, oz)
        if (lo < 0.5 && iu * ou + iz * oz < Math.cos((WALK_AROUND.backTurn * Math.PI) / 180) * Math.hypot(iu, iz) * lo) out.length = n - 2
      }
      return out
    }
    let pts = via()
    const published = Math.max(1e-3, walkLength(au, az, pub))
    if (boarder && walkLength(au, az, pts) > WALK_DETOUR_SLACK * published) {
      // The file turns the corner at the line when it can; not when going round to it is the long way.
      const n = pub.length
      const direct: number[] = outOf ? [outOf[0], outOf[1]] : []
      const [du, dz] = walkPointOut(boxes, pub[n - 2], pub[n - 1])
      walkLeg(boxes, outOf ? outOf[0] : au, outOf ? outOf[1] : az, du, dz, direct, graph)
      walkUnreverse(boxes, au, az, direct)
      if (walkLength(au, az, direct) < walkLength(au, az, pts)) pts = direct
    }
    return { pts, length: walkLength(au, az, pts), published }
  }

  /** Is the point (local x, z) of station s clear of its kit's pieces by a body? */
  private placeClear(s: number, x: number, z: number): boolean {
    const boxes = this.platformBoxes[s]
    if (!boxes) return true
    const u = this.frames[s].side * x
    const c = this.lifeClearance
    for (let k = 0; k < boxes.length; k += 4) {
      if (u + c > boxes[k] && u - c < boxes[k + 1] && z + c > boxes[k + 2] && z - c < boxes[k + 3]) return false
    }
    return true
  }

  /** Is the straight walk (ax, az) → (bx, bz) on station s clear of its kit's pieces, every routeSample? */
  private routeClear(s: number, ax: number, az: number, bx: number, bz: number): boolean {
    if (!this.platformBoxes[s]) return true
    const len = Math.hypot(bx - ax, bz - az)
    const n = Math.max(1, Math.ceil(len / PLATFORM_LIFE.routeSample))
    for (let k = 1; k <= n; k++) {
      const f = k / n
      if (!this.placeClear(s, ax + (bx - ax) * f, az + (bz - az) * f)) return false
    }
    return true
  }

  /**
   * Is the point (local x, z) of platform s PLATFORM_LIFE.room from every
   * other shown person of it but i: where each stands, its place, and — out,
   * away or on the way back — every leg of its walk (it will come back along
   * them)? A walk is a reservation: whoever decides later goes round it.
   */
  private roomFor(i: number, s: number, x: number, z: number, room: number = PLATFORM_LIFE.room): boolean {
    const r2 = room * room
    const d = this.aData.array as Float32Array
    for (let q = 0; q < WAITING_PER_STATION; q++) {
      const j = s * WAITING_PER_STATION + q
      if (j === i || this.slots[j].state !== 'ambient' || d[j * 3 + 1] === MODE_HIDDEN) continue
      const home = this.slots[j].home
      if (segDist2(x, z, this.lifeX[j], this.lifeZ[j], this.lifeX[j], this.lifeZ[j]) < r2) return false
      if (segDist2(x, z, home.x, home.y, home.x, home.y) < r2) return false
      const st = this.lifeState[j]
      if (st !== LIFE_OUT && st !== LIFE_AWAY && st !== LIFE_BACK) continue
      let ax = home.x
      let az = home.y
      for (let k = 0; k < this.routeN[j]; k++) {
        const bx = this.route[j * 6 + k * 2]
        const bz = this.route[j * 6 + k * 2 + 1]
        if (segDist2(x, z, ax, az, bx, bz) < r2) return false
        ax = bx
        az = bz
      }
    }
    return true
  }

  /** Does the straight walk (ax, az) → (bx, bz) of person i keep its room from everyone else on platform s, every routeSample? */
  private routeRoom(i: number, s: number, ax: number, az: number, bx: number, bz: number, room: number): boolean {
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / PLATFORM_LIFE.routeSample))
    for (let k = 1; k <= n; k++) {
      const f = k / n
      if (!this.roomFor(i, s, ax + (bx - ax) * f, az + (bz - az) * f, room)) return false
    }
    return true
  }

  /** A leg of person i's walk: clear of the kit's pieces and of everyone else. */
  private legFree(i: number, s: number, ax: number, az: number, bx: number, bz: number, room: number = PLATFORM_LIFE.room): boolean {
    return this.routeClear(s, ax, az, bx, bz) && this.routeRoom(i, s, ax, az, bx, bz, room)
  }

  /**
   * The two platforms in reach live: the one the train heads for and the
   * one it left — and only while the eye can see them (PLATFORM_LIFE.reach:
   * the centre near enough, the platform in the frustum). Out of the frustum
   * a platform settles at once (nobody sees the people go home); out of reach
   * but still framed (an exterior view looking back as the train pulls out),
   * nobody starts anything and those away walk home, then it settles. A
   * settled platform is not touched again: no write, no upload. Bounded: 2 ×
   * WAITING_PER_STATION places, no allocation.
   */
  private dressQueue(s: number) {
    const fr = this.frames[s]
    if (fr.origin.distanceToSquared(this.eye) > PLATFORM_LIFE.reach ** 2) return
    const first = s * WAITING_PER_STATION
    for (let i = first; i < first + WAITING_PER_STATION; i++) {
      const mode = this.aData.getY(i)
      if (mode === MODE_HIDDEN || mode === MODE_WALK) continue
      const ex = this.eye.x - this.aOffset.getX(i), ez = this.eye.z - this.aOffset.getZ(i)
      if (mode === MODE_IDLE) {
        this.setDrawing(i, queuePose(-fr.side * fr.xAxis.x, -fr.side * fr.xAxis.z, ex, ez))
      } else if (this.lifeState[i] === LIFE_LOOK) {
        const way = this.lookZ[i]
        const face = facingColumn(fr.zAxis.x * way, fr.zAxis.z * way, ex, ez, 0)
        this.setDrawing(i, face === 11 ? BACK : face === 7 ? REST : Math.sign(face) * PROFILE)
      }
    }
  }

  private updatePlatformLife(dt: number, ctx: PassengerContext) {
    this.lifeClock += dt
    const t = ctx.targetStation
    const p = prevStationIndex(t)
    const b = p !== t ? p : -1
    for (let k = 0; k < 2; k++) {
      const s = this.lifeStations[k]
      if (s >= 0 && s !== t && s !== b && !this.settled[s]) this.settleStation(s)
    }
    this.lifeStations[0] = t
    this.lifeStations[1] = b
    this.tmpDir.setFromMatrixColumn((this.camera as THREE.PerspectiveCamera).matrixWorld, 0)
    const camRX = this.tmpDir.x
    const camRZ = this.tmpDir.z
    const reach2 = PLATFORM_LIFE.reach * PLATFORM_LIFE.reach
    for (let k = 0; k < 2; k++) {
      const s = this.lifeStations[k]
      if (s < 0 || s === this.boardingStation) continue
      // With `?npc3d=on` (the A/B against 0.2.1) the two 3D stations keep the published idle: the 3D kit has no
      // stepping or strolling figure (it swings its legs only in the shader's walk mode), so it would slide.
      if (this.npc3d && (ART021_STATIONS as readonly number[]).includes(s)) continue
      const origin = this.frames[s].origin
      this.platSphere.center.copy(origin)
      const framed = this.frustum.intersectsSphere(this.platSphere)
      const near = origin.distanceToSquared(this.eye) < reach2
      if (!framed || (!near && this.atRest(s))) {
        if (!this.settled[s]) this.settleStation(s)
        continue
      }
      this.settled[s] = 0
      const wind = !near
      const ahead = s === t
      const stopped = ahead && (ctx.stopped || ctx.doorsOpen > 0.01)
      const calm = ahead && (stopped || ctx.distanceToTarget < PLATFORM_LIFE.calmUnits)
      const coming = ahead && !stopped && ctx.distanceToTarget < PLATFORM_LIFE.lookUnits
      const P = URBAN_STATION[s] ? PLATFORM_LIFE.urban : PLATFORM_LIFE.quiet
      for (let q = 0; q < WAITING_PER_STATION; q++) this.live(s * WAITING_PER_STATION + q, s, P, dt, calm, coming, stopped, wind, camRX, camRZ)
    }
  }

  /** Everyone of platform s on their place, standing (nobody looking, out, away or on the way back). */
  private atRest(s: number): boolean {
    for (let q = 0; q < WAITING_PER_STATION; q++) {
      const i = s * WAITING_PER_STATION + q
      if (this.slots[i].state === 'ambient' && this.lifeState[i] !== LIFE_STAND) return false
    }
    return true
  }

  /**
   * Must an excursion end now? Winding down (out of reach), at a stand (a
   * door may open any moment), or calm for anything but a half step.
   */
  private mustReturn(i: number, calm: boolean, stopped: boolean, wind: boolean): boolean {
    return wind || stopped || (calm && this.small[i] === 0)
  }

  /** One waiting place, one frame of its life. */
  private live(i: number, s: number, P: LifeCadence, dt: number, calm: boolean, coming: boolean, stopped: boolean, wind: boolean, camRX: number, camRZ: number) {
    const slot = this.slots[i]
    if (slot.state !== 'ambient') return
    const d = this.aData.array as Float32Array
    const mode = d[i * 3 + 1]
    if (mode === MODE_HIDDEN) {
      if (this.lifeState[i] !== LIFE_STAND || this.lifeX[i] !== Math.fround(slot.home.x) || this.lifeZ[i] !== Math.fround(slot.home.y)) this.home(i)
      this.awake[i] = 0
      return
    }
    const m = this.aMisc.array as Float32Array
    if (this.awake[i] === 0) {
      // Just shown (or settled, or back from a boarding): the published idle on its place, each on a cadence of its own.
      this.awake[i] = 1
      this.small[i] = 0
      this.home(i)
      this.idle(i)
      this.lifeT[i] = roll(P.decide) * Math.random()
      // A newcomer to the queue, on a place a neighbour had stepped across: the neighbour heads back to its own.
      this.makeWay(i, s)
      return
    }
    const flip = m[i * 2 + 1]
    const st = this.lifeState[i]
    if (st === LIFE_STAND || st === LIFE_AWAY) {
      // Standing sways in the shader (MODE_IDLE): nothing to write.
      this.lifeT[i] -= dt
      if (st === LIFE_AWAY) {
        if (this.lifeT[i] <= 0 && this.wet && this.illustrated && !this.small[i] && this.underRoof(s, this.lifeX[i], this.lifeZ[i])) this.lifeT[i] = 2
        if (this.lifeT[i] <= 0 || this.mustReturn(i, calm, stopped, wind)) this.turnBack(i)
      } else if (this.lifeT[i] <= 0 && !wind) this.decide(i, s, P, calm, coming, stopped, camRX, camRZ)
      return
    }
    if (st === LIFE_LOOK) {
      this.pose(i, this.profileFrame(i), this.flipFor(s, 0, this.lookZ[i], camRX, camRZ, flip))
      this.lifeT[i] -= dt
      if (this.lifeT[i] <= 0 || wind) {
        this.lifeState[i] = LIFE_STAND
        this.lifeT[i] = roll(P.decide)
        this.idle(i)
      }
      return
    }
    // Walking out or back.
    const hurry = this.mustReturn(i, calm, stopped, wind)
    if (st === LIFE_OUT && hurry) this.turnBack(i)
    const back = this.lifeState[i] === LIFE_BACK
    const ri = this.routeI[i]
    const tx = ri >= 0 ? this.route[i * 6 + ri * 2] : slot.home.x
    const tz = ri >= 0 ? this.route[i * 6 + ri * 2 + 1] : slot.home.y
    const dx = tx - this.lifeX[i]
    const dz = tz - this.lifeZ[i]
    const dist = Math.hypot(dx, dz)
    const speed = back && hurry ? Math.max(this.lifeSpeed[i], PLATFORM_LIFE.returnSpeed) : this.lifeSpeed[i]
    const step = speed * dt
    let moved = step
    if (dist <= step) {
      moved = dist
      this.lifeX[i] = tx
      this.lifeZ[i] = tz
      if (back) {
        this.routeI[i] = ri - 1
        if (ri < 0) {
          // Home: back on the place, facing the edge, swaying.
          this.lifeState[i] = LIFE_STAND
          this.small[i] = 0
          this.lifeT[i] = roll(P.decide)
          this.writeLocal(i, s, tx, tz)
          this.idle(i)
          return
        }
      } else {
        this.routeI[i] = ri + 1
        if (ri + 1 >= this.routeN[i]) {
          // There: a moment away from the queue (a stroll's end, a step aside), swaying where it stands.
          this.lifeState[i] = LIFE_AWAY
          this.lifeT[i] = this.routeN[i] > 1 ? roll(P.strollFor) : roll(P.awayFor)
          this.writeLocal(i, s, tx, tz)
          this.idle(i)
          return
        }
      }
    } else {
      this.lifeX[i] += (dx / dist) * step
      this.lifeZ[i] += (dz / dist) * step
    }
    this.writeLocal(i, s, this.lifeX[i], this.lifeZ[i])
    // The walk cycle by the ground covered (the drawn stride at this figure's scale: no sliding feet).
    this.lifeCyc[i] += moved * (STREET_LIFE.framesPerUnit / this.aMisc.getX(i))
    if (this.lifeCyc[i] > 4096) this.lifeCyc[i] -= 4096
    this.pose(i, 2 + (Math.floor(this.lifeCyc[i]) & 3), dist > 1e-6 ? this.flipFor(s, dx, dz, camRX, camRZ, flip) : flip)
    if (this.drawing && dist > 1e-6) {
      const fr = this.frames[s]
      const axis = this.walkColumn(i, fr.xAxis.x * dx + fr.zAxis.x * dz, fr.xAxis.z * dx + fr.zAxis.z * dz)
      this.setDrawing(i, stridePose(axis, this.lifeCyc[i]))
    }
  }

  /** Anyone of platform s out or away within PLATFORM_LIFE.room of i's place turns back to their own. */
  private makeWay(i: number, s: number) {
    const home = this.slots[i].home
    const r2 = PLATFORM_LIFE.room * PLATFORM_LIFE.room
    for (let q = 0; q < WAITING_PER_STATION; q++) {
      const j = s * WAITING_PER_STATION + q
      const st = this.lifeState[j]
      if (j === i || (st !== LIFE_OUT && st !== LIFE_AWAY)) continue
      const dx = this.lifeX[j] - home.x
      const dz = this.lifeZ[j] - home.y
      if (dx * dx + dz * dz < r2) this.turnBack(j)
    }
  }

  /** From wherever it is on its way out (or at its end), the figure heads back the way it came. */
  private turnBack(i: number) {
    const st = this.lifeState[i]
    this.lifeState[i] = LIFE_BACK
    // Out, heading for waypoint j: back to j − 1 (−1 the place). Away, at the last: to the one before it.
    this.routeI[i] = st === LIFE_AWAY ? this.routeN[i] - 2 : this.routeI[i] - 1
  }

  /**
   * A standing figure's next gesture, by its platform's cadence and what the
   * train is doing. At a stand (doors still shut, or shut again) nobody
   * leaves their place, but heads still turn — down the line, along the
   * train. Coming in, heads turn to it and some take a half step inside
   * their place (back home before the stand). Everyone keeps swaying
   * between gestures: that is the shader's idle. A front-facing figure never
   * turns by mirroring (its bag would jump to the other hand): a turn is a
   * profile, a look.
   */
  private decide(i: number, s: number, P: LifeCadence, calm: boolean, coming: boolean, stopped: boolean, camRX: number, camRZ: number) {
    const slot = this.slots[i]
    this.lifeT[i] = roll(P.decide)
    const r = Math.random()
    if (stopped) {
      // On the spot: a look along the platform either way, now and then.
      if (r < P.look + P.glance) this.look(i, s, P, Math.random() < 0.5 ? -1 : 1, camRX, camRZ, r >= P.look)
      return
    }
    if (this.wet && this.illustrated && this.canopies[s].length) {
      // Avoid casual strolls out from under the eaves. As the train
      // approaches, passengers still watch it and keep the doorway clear.
      if (!calm && this.seekCover(i, s)) return
      if (r < (coming ? .55 : P.look + P.glance)) this.look(i, s, P, coming || r < P.look / 2 ? -1 : 1, camRX, camRZ, !coming)
      return
    }
    if (coming || calm) {
      // The train is coming: heads turn down the line to it (the arrival is at −z of the platform)…
      const toTrain = coming ? 0.55 : 0.3
      if (r < toTrain) this.look(i, s, P, -1, camRX, camRZ, false)
      // …and someone shifts inside their place: half a step back or along, and home again.
      else if (r < toTrain + P.halfStep) this.halfStep(i, s)
      return
    }
    if (r < P.look) {
      this.look(i, s, P, Math.random() < 0.5 ? -1 : 1, camRX, camRZ, false)
    } else if (r < P.look + P.step) {
      // A step or two: along the platform, never toward its edge, never into a column or a bench.
      // Blocked that way (a piece of the kit, or someone's room): the other way; blocked both, a glance that way.
      const side = this.frames[s].side
      const len = roll(PLATFORM_LIFE.stepLen)
      const first = Math.random() < 0.5 ? -1 : 1
      const x1 = slot.home.x + side * Math.random() * PLATFORM_LIFE.stepOut
      for (let w = 0; w < 2; w++) {
        const way = w === 0 ? first : -first
        const z1 = Math.min(PLATFORM_LIFE.zMax, Math.max(PLATFORM_LIFE.zMin, slot.home.y + way * len))
        if (!this.legFree(i, s, slot.home.x, slot.home.y, x1, z1)) continue
        this.route[i * 6] = x1
        this.route[i * 6 + 1] = z1
        this.go(i, 1, roll(PLATFORM_LIFE.stepSpeed))
        return
      }
      this.look(i, s, P, first, camRX, camRZ, true)
    } else if (r < P.look + P.step + P.stroll) {
      // A stroll: out of the file sideways (away from the doorway), back from the edge to the lane behind
      // the queue, along it a few metres — and, later, the same way home. Each leg is checked against the
      // kit's pieces; a stroll that would meet a column stops short of it, or is not taken.
      const side = this.frames[s].side
      const doorZ = DOOR_ZS[slot.doorIdx]
      const away = slot.home.y >= doorZ ? 1 : -1
      const z1 = Math.min(PLATFORM_LIFE.zMax, Math.max(PLATFORM_LIFE.zMin, slot.home.y + away * PLATFORM_LIFE.sideStep))
      const x2 = side * (PLATFORM_LIFE.backLane + Math.random() * PLATFORM_LIFE.backLaneSpread)
      const way = Math.random() < 0.5 ? -1 : 1
      let z2 = Math.min(PLATFORM_LIFE.zMax, Math.max(PLATFORM_LIFE.zMin, z1 + way * roll(P.strollLen)))
      if (!this.legFree(i, s, slot.home.x, slot.home.y, slot.home.x, z1)) {
        this.look(i, s, P, way, camRX, camRZ, true)
        return
      }
      const toLane = this.legFree(i, s, slot.home.x, z1, x2, z1)
      // Along the lane: as far as it is clear of the kit and of everyone else's room (a stroller already on
      // it, or coming back along it), in steps of routeSample.
      const dz = z2 - z1
      const n = Math.max(1, Math.ceil(Math.abs(dz) / PLATFORM_LIFE.routeSample))
      let last = z1
      for (let k = 1; toLane && k <= n; k++) {
        const z = z1 + (dz * k) / n
        if (!this.placeClear(s, x2, z) || !this.roomFor(i, s, x2, z)) break
        last = z
      }
      z2 = last
      if (Math.abs(z2 - z1) < 1) {
        // Nowhere to go along the lane (or no way to it): a step out of the file and back is a step, not a stroll.
        this.route[i * 6] = slot.home.x
        this.route[i * 6 + 1] = z1
        this.go(i, 1, roll(PLATFORM_LIFE.stepSpeed))
        return
      }
      this.route[i * 6] = slot.home.x
      this.route[i * 6 + 1] = z1
      this.route[i * 6 + 2] = x2
      this.route[i * 6 + 3] = z1
      this.route[i * 6 + 4] = x2
      this.route[i * 6 + 5] = z2
      this.go(i, 3, roll(P.strollSpeed))
    } else if (r < P.look + P.step + P.stroll + P.glance) {
      // A glance along the platform: a short look, then back to the edge.
      this.look(i, s, P, Math.random() < 0.5 ? -1 : 1, camRX, camRZ, true)
    }
    // Otherwise: on swaying where it stands (the shader's idle) until the next decision.
  }

  private underRoof(s: number, x: number, z: number): boolean {
    const u = Math.abs(x)
    const roofs = this.canopies[s]
    for (let k = 0; k < roofs.length; k++) {
      const { min, max } = roofs[k]
      if (u >= min[0] && u <= max[0] && z >= min[2] && z <= max[2]) return true
    }
    return false
  }

  /** A short, unobstructed walk into cover without moving closer to the rail.
   * During the final approach mustReturn brings everyone back to the queue. */
  private seekCover(i: number, s: number): boolean {
    const home = this.slots[i].home
    if (this.underRoof(s, home.x, home.y)) return false
    const side = this.frames[s].side
    const u = side * home.x
    let best = 2.6 ** 2
    let x = home.x, z = home.y
    for (const roof of this.canopies[s]) {
      const { min, max } = roof
      const back = Math.max(u, min[0] + .32)
      const along = Math.max(min[2] + .32, Math.min(home.y, max[2] - .32))
      if (back > max[0] || back > PLATFORM_LIFE.backLane || along < PLATFORM_LIFE.zMin || along > PLATFORM_LIFE.zMax || along > max[2]) continue
      const d2 = (back - u) ** 2 + (along - home.y) ** 2
      if (d2 >= best || !this.legFree(i, s, home.x, home.y, side * back, along)) continue
      best = d2
      x = side * back
      z = along
    }
    if (x === home.x && z === home.y) return false
    this.route[i * 6] = x
    this.route[i * 6 + 1] = z
    this.go(i, 1, .95)
    return true
  }

  /**
   * Half a step inside the place (PLATFORM_LIFE.halfStep): along the
   * platform, a touch back from the edge, never toward it, never into a
   * piece of the kit. Allowed while the train comes in (mustReturn).
   */
  private halfStep(i: number, s: number) {
    const slot = this.slots[i]
    const side = this.frames[s].side
    const len = PLATFORM_LIFE.halfStep * (0.5 + 0.35 * Math.random())
    const first = Math.random() < 0.5 ? -1 : 1
    const x1 = slot.home.x + side * Math.random() * PLATFORM_LIFE.halfStep * 0.4
    for (let w = 0; w < 2; w++) {
      const z1 = Math.min(PLATFORM_LIFE.zMax, Math.max(PLATFORM_LIFE.zMin, slot.home.y + (w === 0 ? first : -first) * len))
      // Inside its own place: the room it keeps is a body's (halfStepRoom), not a stroller's.
      if (!this.legFree(i, s, slot.home.x, slot.home.y, x1, z1, PLATFORM_LIFE.halfStepRoom)) continue
      this.route[i * 6] = x1
      this.route[i * 6 + 1] = z1
      this.go(i, 1, PLATFORM_LIFE.halfStepSpeed)
      this.small[i] = 1
      return
    }
  }

  private look(i: number, s: number, P: LifeCadence, way: number, camRX: number, camRZ: number, glance: boolean) {
    this.lifeState[i] = LIFE_LOOK
    this.lookZ[i] = way
    this.lifeT[i] = glance ? roll(P.glanceFor) : roll(P.lookFor)
    this.lastGesture[i] = this.lifeClock
    this.pose(i, this.profileFrame(i), this.flipFor(s, 0, way, camRX, camRZ, 1))
  }

  private go(i: number, n: number, speed: number) {
    this.lifeState[i] = LIFE_OUT
    this.routeN[i] = n
    this.routeI[i] = 0
    // Keep the published cadence. The rural recast is visual only, so it
    // must not change the length of a reservation or the next random draw.
    const row = this.illustrated ? travellerRow(this.aData.getX(i), i) : -1
    this.lifeSpeed[i] = row === 4 || row === 13 ? speed * .82 : speed
    this.lifeCyc[i] = Math.random() * 4
    this.small[i] = 0
    this.lastGesture[i] = this.lifeClock
  }

  /**
   * Children at school time (GFX.schoolKids): KID_PLATFORM_PLACES of some
   * platforms wear the children's rows, a child's scale — never while the
   * figure is in sight (the camera's frustum within the sprite cut), unless
   * the view was cut; out of the windows they are commuters again, as soon as
   * nobody sees them. Past the street's backstop (schoolLate, SCHOOL.leaveBy)
   * a child still in sight changes too, but only with the eye still: nobody
   * is a child on a platform at 21:30, even a driver who parked there from
   * 16:30 (the street's own, streetLife.step: schoolLate && eyeStill) — and
   * at 19:10 one still stays one, as on the street (revision: the platform
   * swapped at schoolNight, an hour before the street); a train arriving
   * keeps its child in sight until it is out of sight. With
   * `?npc3d=on` the two 3D stations keep theirs (the 3D kit has no child).
   */
  private dressPlatformKids(cut: boolean) {
    if (!this.kidsOn) return
    const want = schoolHour(this.hour)
    const late = schoolLate(this.hour)
    const d = this.aData.array as Float32Array
    const m = this.aMisc.array as Float32Array
    const o = this.aOffset.array as Float32Array
    const reach = KID_DRESS_SIGHT
    for (let s = 0; s < N; s++) {
      if (!kidStation(s) || (this.npc3d && (ART021_STATIONS as readonly number[]).includes(s))) continue
      for (let k = 0; k < KID_PLATFORM_PLACES.length; k++) {
        const i = s * WAITING_PER_STATION + KID_PLATFORM_PLACES[k]
        if (this.kidSlot[i] === (want ? 1 : 0) || this.slots[i].state !== 'ambient') continue
        if (!cut && !(late && this.eyeStill) && d[i * 3 + 1] !== MODE_HIDDEN) {
          this.sightSphere.center.set(o[i * 3], o[i * 3 + 1] + 0.8, o[i * 3 + 2])
          if (this.sightSphere.center.distanceToSquared(this.eye) < reach * reach && this.frustum.intersectsSphere(this.sightSphere)) continue
        }
        this.kidSlot[i] = want ? 1 : 0
        d[i * 3] = want ? KID_ROWS[(s + k) % KID_ROWS.length] : this.baseRow[i]
        if (this.drawing) this.setDrawing(i, this.drawing.getX(i))
        const kidScale = SCHOOL.scaleMin + ((this.baseScale[i] - 0.92) / 0.14) * (SCHOOL.scaleMax - SCHOOL.scaleMin)
        m[i * 2] = want ? kidScale : this.baseScale[i]
        this.dataUp.place(i)
        this.miscUp.place(i)
      }
    }
  }

  /**
   * What the characters are doing (`data-npc`, Game, DEV, ≤ 1 Hz): counted in
   * the camera's frustum within the sprite cut, as the street counts.
   */
  report(ctx: PassengerContext, clip: { x0: number; y0: number; x1: number; y1: number } | null = null): PassengerReport {
    const cam = this.camera as THREE.PerspectiveCamera
    cam.updateMatrixWorld()
    const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse))
    const eye = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld)
    const sphere = new THREE.Sphere(new THREE.Vector3(), 1.2)
    // Seen, not only framed: the head (1.5 over the feet) inside the windscreen when the cab is the view (`clip`, NDC),
    // and nothing of the street's obstacle grid between it and the eye (the moving look found 41 «in view» where the
    // frames showed nobody: they were behind the houses and the cab's own body).
    const ndc = new THREE.Vector3()
    const seen = (x: number, y: number, z: number): boolean => {
      if (clip) {
        ndc.set(x, y + 1.5, z).project(cam)
        if (ndc.x < clip.x0 || ndc.x > clip.x1 || ndc.y < clip.y0 || ndc.y > clip.y1) return false
      }
      return !this.occluder || !this.occluder.sightBlocked(eye.x, eye.y, eye.z, x, y + 1.5, z)
    }
    const d = this.aData.array as Float32Array
    const o = this.aOffset.array as Float32Array
    const plat = { visibles: 0, balanceo: 0, vida: 0, moviendose: 0, girados: 0, fueraDeSitio: 0, paseando: 0, ninos: 0 }
    const all = { mostrados: 0, balanceo: 0, vida: 0, moviendose: 0, girados: 0, fueraDeSitio: 0, cambiosPorMinuto: 0, cambiosSombreadorPorMinuto: 0 }
    const since = this.lifeClock - 4
    const gestured = this.lifeClock - PLATFORM_LIFE.gestureWindow
    for (let k = 0; k < 2; k++) {
      // With life off nothing lives: the platform the train heads for and the one it left, read the same.
      const s = this.lifeOn ? this.lifeStations[k] : k === 0 ? ctx.targetStation : prevStationIndex(ctx.targetStation)
      if (s < 0) continue
      for (let q = 0; q < WAITING_PER_STATION; q++) {
        const i = s * WAITING_PER_STATION + q
        const mode = d[i * 3 + 1]
        if (mode === MODE_HIDDEN) continue
        const st = this.lifeState[i]
        // The shader's sway (MODE_IDLE: two front frames at 1.7 Hz) is counted apart from the life: it is what 0.2.4
        // already did. Life is a gesture started in the window (a look, a glance, a step, a stroll, a half step) or
        // one under way; «moviéndose» is a change the CPU made (frame, way, place) in the last 4 s, or a boarding walk.
        const life = this.lifeOn && (this.lastGesture[i] >= gestured || st !== LIFE_STAND)
        const moving = this.lastChange[i] >= since || mode === MODE_WALK
        all.mostrados++
        if (life) all.vida++
        else if (mode === MODE_IDLE) all.balanceo++
        if (moving) all.moviendose++
        if (this.lastTurn[i] >= since) all.girados++
        if (this.lifeOn && (st === LIFE_OUT || st === LIFE_AWAY || st === LIFE_BACK)) all.fueraDeSitio++
        if (mode === MODE_IDLE) all.cambiosSombreadorPorMinuto++
        sphere.center.set(o[i * 3], o[i * 3 + 1] + 0.8, o[i * 3 + 2])
        if (sphere.center.distanceTo(eye) > 108 || !frustum.intersectsSphere(sphere)) continue
        // (The platform's own canopy is not in the street's grid near the eye: the clip is what hides a queue from the cab.)
        if (clip && !seen(o[i * 3], o[i * 3 + 1], o[i * 3 + 2])) continue
        plat.visibles++
        if (this.kidSlot[i]) plat.ninos++
        if (life) plat.vida++
        else if (mode === MODE_IDLE) plat.balanceo++
        if (moving) plat.moviendose++
        if (this.lastTurn[i] >= since) plat.girados++
        if (this.lifeOn && (st === LIFE_OUT || st === LIFE_AWAY || st === LIFE_BACK)) {
          plat.fueraDeSitio++
          if (this.routeN[i] > 1) plat.paseando++
        }
      }
    }
    // Per shown figure and minute: the frames the life chose on the CPU since the last report, and the shader's idle
    // swaps of those swaying right now (1.7 a second each).
    const span = this.lifeClock - this.lifeReportAt
    if (span > 0 && all.mostrados > 0) all.cambiosPorMinuto = Math.round(((this.lifeChanges / all.mostrados) * 60 * 10) / span) / 10
    all.cambiosSombreadorPorMinuto = all.mostrados > 0 ? Math.round((all.cambiosSombreadorPorMinuto / all.mostrados) * 1.7 * 60 * 10) / 10 : 0
    this.lifeChanges = 0
    this.lifeReportAt = this.lifeClock
    let calle = { vivos: 0, enEncuadre: 0, aLaVista: 0, andando: 0, parados: 0, velocidadMedia: 0, velocidadMediaAdultos: 0, ninos: 0, ninosVivos: 0, filasNinos: 0, filasMismoSentido: 0 }
    if (this.street) {
      const c = this.street.census(this.streetFrame, this.census, seen)
      calle = {
        vivos: c.alive,
        enEncuadre: c.inFrame,
        aLaVista: c.inView,
        andando: c.walking,
        parados: c.standing,
        velocidadMedia: c.walking > 0 ? Math.round((c.speedSum / c.walking) * 100) / 100 : 0,
        velocidadMediaAdultos: c.adultWalking > 0 ? Math.round((c.adultSpeedSum / c.adultWalking) * 100) / 100 : 0,
        ninos: c.kids,
        ninosVivos: c.kidsAlive,
        filasNinos: c.kidFiles,
        filasMismoSentido: c.kidFilesOneWay,
      }
    }
    return {
      modelos3d: this.hybrid ? this.hybrid.drawn : 0,
      enAnden: plat,
      andenesTodos: all,
      calle,
      urbanidad: Math.round((ctx.urbanity ?? 0) * 100) / 100,
      bullicio: Math.round((ctx.bustle ?? ctx.urbanity ?? 0) * 100) / 100,
      hora: Math.round((ctx.hour ?? 12) * 100) / 100,
    }
  }

  /** Check only the walkers at this stop, only as a file reaches a
   * doorway. Alighters own the landing first, even if the transfer
   * counters have already released the queue. */
  private doorBusy(w: Walker, passage: DoorPassage) {
    for (const other of this.walkers) {
      if (other === w || other.passage !== passage) continue
      if (!other.slot) {
        if (other.wp < 2 || Math.abs(other.local.x) < PLATFORM_GEOM.inner + 1.4) return true
      } else if (other.crossing) {
        const advance = (passage.edge.x - other.local.x) * Math.sign(passage.edge.x)
        if (advance < CROSSING_SPACE) return true
      }
    }
    return false
  }

  /** Files from an overhanging car can merge into one line. The person
   * closer to the landing goes first. A walker already turning into the
   * doorway keeps priority until the next in line has room to advance. */
  private fileBlocked(w: Walker, passage: DoorPassage) {
    const landing = w.waypoints[w.waypoints.length - 3]
    for (const other of this.walkers) {
      if (other === w || !other.slot || other.passage !== passage || other.delay > 0) continue
      if (w.local.distanceToSquared(other.local) >= .74 ** 2) continue
      if (other.crossing) return true
      const d = w.local.distanceToSquared(landing)
      const ahead = other.local.distanceToSquared(landing)
      if (ahead < d || (ahead === d && other.index < w.index)) return true
    }
    return false
  }

  update(dt: number, nightFactor: number, ctx: PassengerContext) {
    const targetStationIndex = ctx.targetStation
    this.hour = ctx.hour ?? 12
    this.updateStaff(dt, ctx)
    this.uniforms.uTime.value += dt
    this.uniforms.uNight.value = nightFactor
    this.shadowUniforms.uNight.value = nightFactor

    // The camera's frustum, once a frame, for the street and the children's places.
    const cam = this.camera as THREE.PerspectiveCamera
    cam.updateMatrixWorld()
    this.projScreen.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.projScreen)
    // A cut (a teleport, a change of view): the children's places may change clothes at once, in view or not.
    this.eye.setFromMatrixPosition(cam.matrixWorld)
    const moved2 = this.lastEye.distanceToSquared(this.eye)
    const cut = moved2 > 900
    // (Still as the street's eye is still: under SCHOOL.stillEye a second.)
    this.eyeStill = !cut && moved2 < SCHOOL.stillEye * SCHOOL.stillEye * dt * dt
    this.lastEye.copy(this.eye)
    if (cut) this.dressPlatformKids(true)

    this.densityAccum += dt
    if (this.densityAccum >= DENSITY_REFRESH_SECONDS) {
      this.densityAccum = 0
      // Boarded slots stay empty while their platform is still in sight;
      // once the train is past the NEXT station they quietly restock. Before
      // the repaint, so a refilled queue shows in this same pass.
      this.restock.settle(targetStationIndex, this.restockStation)
      this.dressPlatformKids(false)
      this.refreshAmbient()
    }

    if (this.lifeOn) this.updatePlatformLife(dt, ctx)
    if (this.drawing) {
      this.dressQueue(targetStationIndex)
      this.dressQueue(prevStationIndex(targetStationIndex))
    }

    this.updateStreet(dt, nightFactor, ctx)
    this.junctionCrowd?.update(this.uniforms.uTime.value, this.hour, this.eye, this.frustum)

    if (this.walkers.length === 0) {
      this.updateHybrid(dt)
      return
    }

    // Camera right (XZ), for choosing which way profile sprites face.
    this.tmpDir.setFromMatrixColumn((this.camera as THREE.PerspectiveCamera).matrixWorld, 0)
    const camRX = this.tmpDir.x
    const camRZ = this.tmpDir.z

    const frame = this.frames[this.boardingStation >= 0 ? this.boardingStation : this.walkers[0].station]
    // At low frame rates a delay, a turn or a queue yielding the doorway
    // could each cost a quarter second. Match the train's 60 Hz steps for
    // the crossing only, keeping the rest of the crowd at render cadence.
    const steps = this.walkers[0].passage ? Math.max(1, Math.ceil(dt * 60)) : 1
    for (let i = 0; i < steps; i++) this.stepWalkers(dt / steps, ctx, frame, camRX, camRZ)
    this.updateHybrid(dt)
  }

  private stepWalkers(dt: number, ctx: PassengerContext, frame: StationFrame, camRX: number, camRZ: number) {
    for (let wi = this.walkers.length - 1; wi >= 0; wi--) {
      const w = this.walkers[wi]
      const passage = w.passage
      // The first alighter's stagger starts once the leaves have parted.
      if (passage && !w.slot && !w.finishing && (ctx.doorsOpen < CROSSING_OPEN || ctx.doorsClosing)) continue
      if (w.delay > 0) {
        w.delay -= dt
        continue
      }
      if (w.plan) {
        // Only the route beyond the landing can detour around obstacles.
        const route = this.walkRoute(w.station, w.plan.landing, w.plan.points, w.plan.speed, false)
        w.waypoints = route.waypoints
        w.speed = w.plan.speed * route.pace
        if (passage) {
          // Cross the sill squarely before turning towards the exit lane.
          w.waypoints.unshift(passage.edge, w.plan.landing)
        }
        w.plan = undefined
      }
      const line = w.line
      if (line && !line.reached && !w.finishing) {
        // The published walker's first leg, exactly as the lines below walk it.
        const gx = line.to.x - line.at.x
        const gz = line.to.y - line.at.y
        const gd = Math.hypot(gx, gz)
        const gs = line.speed * dt
        if (gd <= gs) {
          line.at.copy(line.to)
          line.reached = true
        } else {
          line.at.x += (gx / gd) * gs
          line.at.y += (gz / gd) * gs
        }
      }
      const target = w.waypoints[w.wp]
      const dx = target.x - w.local.x
      const dz = target.y - w.local.y
      const dist = Math.hypot(dx, dz)
      const crossing = passage && (w.finishing === 'return' ? target === passage.edge || target === passage.inside
        : w.slot ? w.wp >= w.waypoints.length - 2 : w.wp < 2)
      if (passage && w.slot && !w.finishing && !crossing && this.fileBlocked(w, passage)) continue
      if (crossing && w.slot && !w.finishing) {
        if (ctx.doorsOpen < CROSSING_OPEN || ctx.doorsClosing) continue
        if (!w.crossing && this.doorBusy(w, passage)) continue
        w.crossing = true
      }
      const clearing = w.finishing === 'clear' && (w.slot || w.wp === 0)
      const speed = crossing ? Math.max(w.speed, clearing ? 2.2 : w.slot ? 1.7 : 1.95) : w.speed
      const step = speed * dt
      if (dist <= step) {
        w.local.copy(target)
        w.wp++
        if (w.wp >= w.waypoints.length && w.finishing === 'return' && w.slot) {
          w.slot.state = 'ambient'
          this.writeLocal(w.index, w.station, w.local.x, w.local.y)
          this.setMode(w.index, MODE_IDLE)
          this.walkers.splice(wi, 1)
          continue
        }
        if (w.wp >= w.waypoints.length && w.line && !w.line.reached && !w.finishing) {
          // At the door before the published walker reached the line: it waits on the threshold, so who is aboard
          // when the doors shut stays the published. A guard: any walk to the door is at least as long as the
          // published walk to the line, and the pace never brings it under the published time.
          w.wp = w.waypoints.length - 1
          this.setMode(w.index, MODE_IDLE)
          continue
        }
        if (w.wp >= w.waypoints.length) {
          this.setMode(w.index, MODE_HIDDEN)
          if (w.slot) {
            w.slot.state = 'boarded'
            this.restock.mark(w.station)
          }
          this.walkers.splice(wi, 1)
          continue
        }
      } else {
        w.local.x += (dx / dist) * step
        w.local.y += (dz / dist) * step
        this.setMode(w.index, MODE_WALK)
        // World-space walk direction → mirror the profile when heading
        // against camera-right. Hysteresis: only flip on a clear reading.
        const wdx = frame.xAxis.x * dx + frame.zAxis.x * dz
        const wdz = frame.xAxis.z * dx + frame.zAxis.z * dz
        this.faceWalk(w.index, wdx, wdz, speed, dt)
        const dot = (camRX * wdx + camRZ * wdz) / (dist || 1)
        if (Math.abs(dot) > 0.25) {
          const flip = dot >= 0 ? 1 : -1
          if (this.aMisc.getY(w.index) !== flip) {
            this.aMisc.setY(w.index, flip)
            this.miscUp.place(w.index)
          }
        }
      }
      if (crossing) {
        const advance = Math.max(0, (passage.edge.x - w.local.x) * frame.side)
        if (!w.finishing && !w.crossed && (w.slot ? advance >= passage.run : advance <= passage.run)) {
          w.crossed = true
          const groups = w.slot ? this.entries : this.exits
          groups.crossed++
        }
        // Feet change elevation over the tread itself. The approach is
        // level all the way to the platform lip, even on a steep grade.
        const flat = Math.abs(passage.edge.x) - PLATFORM_GEOM.inner - TREAD_OVERLAP
        const rise = passage.rise * THREE.MathUtils.clamp((advance - flat) / (passage.run + TREAD_INSET - flat), 0, 1)
        this.tmpV3.set(w.local.x, PLATFORM_GEOM.top + 0.02 + rise, w.local.y).applyMatrix4(frame.matrix)
        this.aOffset.setXYZ(w.index, this.tmpV3.x, this.tmpV3.y, this.tmpV3.z)
        this.offsetUp.place(w.index)
      } else {
        this.writeLocal(w.index, w.station, w.local.x, w.local.y)
      }
    }
  }
}
