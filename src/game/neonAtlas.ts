// Explicit `.ts` imports: test/neonAtlas.test.ts runs this under node's own
// runner, which will not guess an extension — and Scenery cannot load there.
import * as THREE from 'three'
import { STATIONS, type ZoneTier } from '../data/stations.ts'
import { groundHeightAt, type Track } from './Track.ts'
import { PLATFORM_GEOM } from './platformGeom.ts'
import { insidePlatformKeepOut } from './tracksideClearance.ts'
import { ART021_STATIONS } from './art021Contract.ts'
import { ART023_STATIONS } from './art023Contract.ts'
import { FLOOR_H, KANBAN_APPROACH_BOX, KANBAN_BOARD_WEDGE, kanbanNightMultiplier } from './facadeLayout.ts'
import type { FabricLot } from './cityFabricTypes.ts'
import type { FabricBalcony } from './cityFabricLayout.ts'
import { UTILITY_POLES, poleFootXZ, utilityPoles, type PolePlacement } from './poleLayout.ts'

// ————————————————————————————————————————————————————————————————
// The station neon in ONE draw (D2-3, first commit).
//
// Six banner designs used to be six InstancedMeshes, and every one of them
// spans the ring — a downtown at each end of it — so frustum culling never
// had anything to bite on: six draws in every pose of the game, by day and
// by night, for what is a single material that differs only by its picture.
// Now the six pictures sit side by side in one atlas and the banners are one
// plain Mesh whose vertices were baked from the SAME matrices.
//
// What must not move, and how it is held:
//   · the dice: the placement below is the loop Scenery always ran, lifted
//     out whole so the node test can count every call to the signage stream;
//     both paths (atlas and `?neonatlas=off`) eat this one function's output;
//   · the picture: the atlas is drawn from the canvases `makeNeonSignTexture`
//     already paints (signage.ts untouched), with each cell's own background
//     run out into its gutter — sampling across a cell edge reads what a
//     clamped texture would have read, never the next design;
//   · the mip chain stops where a gutter would stop protecting it (below).
// ————————————————————————————————————————————————————————————————

/** How many banner designs there are (Scenery's NEON_SIGNS). The atlas is laid out for exactly this many. */
export const NEON_DESIGNS = 6

/** Atlas geometry, in pixels of level 0. */
export const NEON_ATLAS = Object.freeze({
  /** The canvas makeNeonSignTexture paints. */
  cellW: 96,
  cellH: 512,
  /**
   * Gutter on each side of a cell, filled with that cell's background (the
   * outer 3.5 px of every banner are bare background, so this is exactly what
   * ClampToEdge used to return). Two gutters stand between neighbours.
   */
  pad: 16,
  /**
   * Mip levels uploaded: 0…4. A gutter of 16 px is 16 / 2^k texels at level
   * k; bilinear filtering reaches half a texel past a cell's edge, so the
   * gutter protects every level where it is still ≥ 1 texel — level 4 — and
   * nothing deeper. Level 5 would put the next design half a texel away.
   */
  levels: 5,
})

/** Level-0 x of cell `i`'s first content pixel. Cells sit at multiples of 128, so every level up to 4 lands on whole texels. */
export function neonCellX(i: number): number {
  return i * (NEON_ATLAS.cellW + 2 * NEON_ATLAS.pad)
}

/** Atlas size at level 0: no outer gutter — the texture's own clamp is the gutter at both ends. */
export const NEON_ATLAS_W = neonCellX(NEON_DESIGNS - 1) + NEON_ATLAS.cellW
export const NEON_ATLAS_H = NEON_ATLAS.cellH

/** U range of a design's cell (v spans the full height: one row of cells, clamped top and bottom). */
export function neonCellU(i: number): { u0: number; u1: number } {
  const x0 = neonCellX(i)
  return { u0: x0 / NEON_ATLAS_W, u1: (x0 + NEON_ATLAS.cellW) / NEON_ATLAS_W }
}

/** Bytes the atlas occupies on the GPU with its five levels (RGBA8). */
export function neonAtlasBytes(): number {
  let bytes = 0
  for (let k = 0; k < NEON_ATLAS.levels; k++) bytes += (NEON_ATLAS_W >> k) * (NEON_ATLAS_H >> k) * 4
  return bytes
}

/** What the six separate textures cost (96×512, full mip chain, as three uploads a CanvasTexture). */
export function neonLegacyBytes(): number {
  let per = 0
  let w: number = NEON_ATLAS.cellW
  let h: number = NEON_ATLAS.cellH
  for (;;) {
    per += w * h * 4
    if (w === 1 && h === 1) break
    w = Math.max(1, w >> 1)
    h = Math.max(1, h >> 1)
  }
  return per * NEON_DESIGNS
}

// ——— Placement ———————————————————————————————————————————————————————

/** The plan-view predicate the builder asks (ShellClearance.propBlocked). */
export interface NeonShells {
  propBlocked(x: number, z: number, radius: number): boolean
}

export interface NeonPlacement {
  /** Per design, the banner matrices in the order they were written: front/back pairs (flip 0, then π). */
  banners: THREE.Matrix4[][]
  /** One pole per planted pair. */
  poles: THREE.Matrix4[]
  /** Pylons rolled and turned away by a station shell (the dev report Scenery keeps). */
  shellRefusals: number
}

/** Per design, how many banner instances each pool may hold (front + back count separately). */
export const NEON_PER_DESIGN = 60
/** Keep even the longest street inside the station window (−60 … +130). */
export const NEON_SPAN = 184

/** Neon density is the loudest zone-contrast signal: none in quiet stretches, a shopfront or two in mid ones, a wall of them downtown. */
const NEON_PER_TIER: Record<ZoneTier, number> = { quiet: 0, mid: 2, urban: 10 }

/**
 * Where every banner and pylon goes. This is Scenery.buildNeonSigns' loop
 * moved here verbatim — the same seven dice per sign in the same order, the
 * same early exits after the same rolls — so `rng` (the 'signage' stream) is
 * consumed exactly as before whichever way the result is then drawn.
 */
export function placeNeonSigns(track: Track, shells: NeonShells, rng: () => number, designs = NEON_DESIGNS): NeonPlacement {
  const dummy = new THREE.Object3D()
  const banners: THREE.Matrix4[][] = Array.from({ length: designs }, () => [])
  const poles: THREE.Matrix4[] = []
  // Instances ROLLED per design, as opposed to placed: the pool-full check
  // below must keep reading what it always read, or a sign that is rolled
  // and then turned away (see the platform keep-out) would let a later
  // one through that used to stop after a single die — and from there on
  // every signage roll would land on a different sign.
  const rolled = new Array<number>(designs).fill(0)
  let shellRefusals = 0
  const trackLen = track.getLength()
  for (let s = 0; s < STATIONS.length; s++) {
    const station = STATIONS[s]
    const base = NEON_PER_TIER[station.theme.tier]
    if (base <= 0) continue
    const marker = track.markerFor(s)
    const signsHere = station.landmark ? Math.round(base * 1.4) : base
    // `normal` below is the driver's right, so a left-hand platform is -1.
    const platformSide = station.doorSide === 'left' ? -1 : 1
    const authoredStation = (ART021_STATIONS as readonly number[]).includes(s) || (ART023_STATIONS as readonly number[]).includes(s)
    for (let k = 0; k < signsHere; k++) {
      const design = Math.floor(rng() * designs)
      if (rolled[design] + 2 > NEON_PER_DESIGN) continue
      const t = marker.tFraction + (rng() - 0.3) * NEON_SPAN / trackLen
      // A sign floating over the trench hole would hang in mid-air.
      if (track.trenchDepthAt(t) > 0.25) continue
      const p = track.pointAt(t)
      const tangent = track.tangentAt(t)
      const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize()
      const side = rng() < 0.5 ? 1 : -1
      const off = 13 + rng() * 24
      const pos = p.clone().addScaledVector(normal, side * off)
      const yaw = Math.atan2(normal.x, normal.z) + (side < 0 ? Math.PI : 0) + (rng() - 0.5) * 0.5
      const scale = 0.85 + rng() * 0.6
      // Same die the old absolute height burned, re-read as ground
      // clearance — the draw COUNT must not change or every signage roll
      // after this one reshuffles.
      const clearance = 0.6 + rng() * 2.2
      rolled[design] += 2
      // Nothing stopped a pylon from landing ON the platform (3…14 out,
      // canopy to 15.5). Turned away here, with all seven of its dice already
      // rolled, so every sign after it is the sign it was.
      if (insidePlatformKeepOut((t - marker.tFraction) * trackLen, side === platformSide, off, PLATFORM_GEOM, authoredStation)) continue
      // …nor in a station shell. The banner is 1.1 wide on a centred pole:
      // its half-width is the plan radius.
      if (shells.propBlocked(pos.x, pos.z, 0.55 * scale)) {
        shellRefusals++
        continue
      }
      const groundY = groundHeightAt(p.y, off)
      const half = 2.9 * scale
      const y = groundY + clearance + half
      // Face roughly across the track so the driver reads them straight on.
      for (const flip of [0, Math.PI]) {
        dummy.position.set(pos.x, y, pos.z)
        dummy.rotation.set(0, yaw + flip, 0)
        dummy.scale.setScalar(scale)
        dummy.updateMatrix()
        banners[design].push(dummy.matrix.clone())
      }
      // One pole per banner pair, buried 0.4 into the ground and reaching
      // just past the sign's top rail.
      const poleTop = y + half + 0.12
      const poleBase = groundY - 0.4
      dummy.position.set(pos.x, (poleBase + poleTop) / 2, pos.z)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(1, poleTop - poleBase, 1)
      dummy.updateMatrix()
      poles.push(dummy.matrix.clone())
    }
  }
  return { banners, poles, shellRefusals }
}

// ——— The fused banner geometry ————————————————————————————————————————

/** The banner plane every design shares (Scenery used PlaneGeometry(1.1, 5.8) for all six). */
export const NEON_BANNER_W = 1.1
export const NEON_BANNER_H = 5.8

/**
 * Per-instance record carried by the fused mesh, in design order and pair
 * order: [design, m0…m15]. It is what the world fingerprint digests (a plain
 * Mesh would otherwise contribute only its identity transform) and what the
 * night halos read back (glowCards.ts).
 */
export const NEON_RECORD = 17

export function neonRecords(banners: readonly (readonly THREE.Matrix4[])[]): Float32Array {
  const total = banners.reduce((a, b) => a + b.length, 0)
  const out = new Float32Array(total * NEON_RECORD)
  let o = 0
  banners.forEach((list, design) => {
    for (const m of list) {
      out[o] = design
      for (let k = 0; k < 16; k++) out[o + 1 + k] = m.elements[k]
      o += NEON_RECORD
    }
  })
  return out
}

/**
 * Every banner of every design as one indexed BufferGeometry in world space:
 * the plane's four corners through each instance's matrix, normals through
 * its rotation, and U squeezed into that design's atlas cell. Two triangles
 * per banner — the same count the six pools drew.
 */
export function fuseNeonBanners(banners: readonly (readonly THREE.Matrix4[])[]): THREE.BufferGeometry {
  const plane = new THREE.PlaneGeometry(NEON_BANNER_W, NEON_BANNER_H)
  const pPos = plane.getAttribute('position') as THREE.BufferAttribute
  const pUv = plane.getAttribute('uv') as THREE.BufferAttribute
  const pIdx = plane.getIndex()!
  const vPer = pPos.count
  const iPer = pIdx.count
  const total = banners.reduce((a, b) => a + b.length, 0)
  const pos = new Float32Array(total * vPer * 3)
  const nor = new Float32Array(total * vPer * 3)
  const uv = new Float32Array(total * vPer * 2)
  const index = new Uint16Array(total * iPer)
  const v = new THREE.Vector3()
  const n = new THREE.Vector3()
  const normalMatrix = new THREE.Matrix3()
  let inst = 0
  banners.forEach((list, design) => {
    const { u0, u1 } = neonCellU(design)
    for (const m of list) {
      normalMatrix.getNormalMatrix(m)
      n.set(0, 0, 1).applyMatrix3(normalMatrix).normalize()
      for (let k = 0; k < vPer; k++) {
        const o = inst * vPer + k
        v.fromBufferAttribute(pPos, k).applyMatrix4(m)
        pos[o * 3] = v.x
        pos[o * 3 + 1] = v.y
        pos[o * 3 + 2] = v.z
        nor[o * 3] = n.x
        nor[o * 3 + 1] = n.y
        nor[o * 3 + 2] = n.z
        uv[o * 2] = u0 + pUv.getX(k) * (u1 - u0)
        uv[o * 2 + 1] = pUv.getY(k)
      }
      for (let k = 0; k < iPer; k++) index[inst * iPer + k] = inst * vPer + pIdx.getX(k)
      inst++
    }
  })
  plane.dispose()
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geo.setIndex(new THREE.BufferAttribute(index, 1))
  geo.computeBoundingSphere()
  return geo
}

// ——— The atlas pixels (needs a canvas: browser only) —————————————————————

/** Smallest structural type of a 2D canvas this needs, so node can type-check callers without the DOM. */
export interface CanvasLike {
  width: number
  height: number
  getContext(kind: '2d'): CanvasRenderingContext2D | null
}

/**
 * The five atlas levels. Each level is built from the level above it, cell
 * by cell — a cell is halved on its own and its gutter refilled with its own
 * background — so no level ever averages two designs together, which a
 * generateMipmap over the whole sheet would do from level 1 on.
 *
 * @param cells the six canvases makeNeonSignTexture painted, in design order
 * @param backgrounds each design's background colour (its gutter)
 */
export function paintNeonAtlasLevels(cells: readonly CanvasLike[], backgrounds: readonly string[], make: (w: number, h: number) => CanvasLike): CanvasLike[] {
  const levels: CanvasLike[] = []
  for (let k = 0; k < NEON_ATLAS.levels; k++) {
    const w = NEON_ATLAS_W >> k
    const h = NEON_ATLAS_H >> k
    const c = make(w, h)
    const ctx = c.getContext('2d')!
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    const pad = NEON_ATLAS.pad >> k
    const cw = NEON_ATLAS.cellW >> k
    for (let i = 0; i < cells.length; i++) {
      const x0 = neonCellX(i) >> k
      ctx.fillStyle = backgrounds[i]
      ctx.fillRect(Math.max(0, x0 - pad), 0, cw + 2 * pad, h)
      if (k === 0) ctx.drawImage(cells[i] as unknown as CanvasImageSource, x0, 0, cw, h)
      else {
        // Halve the cell from the level above: its content only, never the gutter.
        const above = levels[k - 1]
        const ax0 = neonCellX(i) >> (k - 1)
        ctx.drawImage(above as unknown as CanvasImageSource, ax0, 0, NEON_ATLAS.cellW >> (k - 1), NEON_ATLAS_H >> (k - 1), x0, 0, cw, h)
      }
    }
    levels.push(c)
  }
  return levels
}

// ——— 袖看板: the projecting signs of the loud streets (D5-4, `?sode=off`) ———
//
// The judges' words for Dōtonbori at night: «el neón son rectángulos planos
// sin letras, sin halo y sin reflejo». A 袖看板 is the sign that sticks OUT
// of a shop's facade into the street, at right angles to it — so, on a
// street that runs along the line, it is the one sign that faces the driver
// head on. These hang on the faces toward the track of the street front's
// loud lots (row 1, whose material or zone is youth or downtown), 3 to 9 m up,
// with the letters of the reviewed banner designs.
//
// They are not a new draw: Game fuses them into the 'neon-signs' mesh Scenery
// already built (same material, same program, same atlas) and appends their
// records to its seedTable — so the fingerprint sees them in 'neon-signs'
// alone, and the night halos (glowCards.ts) find them where they find every
// banner. Their dice are the 'neon-sode' stream; the signage loop above is
// not touched.

/**
 * The designs a 袖看板 may wear: カラオケ and パチンコ. They are the two of the
 * six whose ground, tube colour, halo and pool keep ΔE2000 ≥ 15 from every
 * signal colour at every intensity they are shown at, also under deutan and
 * protan simulation (test/neonAtlasSode.test.ts). The red, orange and amber
 * banners fail lit; 寿司's mint passes lit and fails as a half-bright pool
 * (ΔE 5 from the signal green, protan) — and a light hanging over the street
 * the driver reads must not look like one.
 */
export const SODE_DESIGNS: readonly number[] = Object.freeze([1, 3])

export const SODE = Object.freeze({
  /**
   * Ring cap: 4 triangles each (two faces), two for its halo, two for its pool.
   * With the street's 105 slots (4 each) that is the acta's +1.000 at night.
   */
  max: 72,
  /**
   * No sign within this of a station's marker, either side of the line and
   * either way along it: the platform, its ends and the cameras round it, as
   * for the street's people (what stands behind the 駅名標 further on, as the
   * driver reads them, is inStopSightline's).
   */
  stationClear: PLATFORM_GEOM.len / 2 + 14,
  /** …and no zone takes more than this of it (Susukino's edge alone has two dozen fronts; 14 left the approaches without their own). */
  perZone: 22,
  /** The sign's band above its ground (acta: 3–9 m). Never lifted: a sign the cab cannot see at 3–9 m is served last. */
  bottom: 3.0,
  top: 9.0,
  /** Scale of the banner plane (1 = 1.1 × 5.8), before the facade's own height clips it. */
  scale: [0.9, 1.03] as const,
  /** Smallest scale worth hanging (a 2-storey podium leaves 3.5 u: 0.6). */
  minScale: 0.58,
  /** Air between the facade and the sign's inner edge (acta: ≤ 0.6). */
  wallGap: 0.15,
  /**
   * …and when the sign rises past the wall of a street front, the air
   * under its eave: the strip's roofs fly 0.45 toward the line from the
   * wall's top (nearRowLayout's `eave`), so a sign hung 0.15 off the wall
   * cut through its own house's roof. 0.45 + 0.05, still within the acta's 0.6.
   */
  eaveGap: 0.5,
  /** Air kept between a sign and a balcony of its lot along the frontage (cityFabricLayout.fabricBalconies). */
  balconyAir: 0.3,
  /** Distance between the two faces (acta: ≥ 0.02): a thin box, two pictures, never one mirrored. */
  thickness: 0.06,
  /** Nothing closer than this to the lot's corners along its frontage. */
  edgeMargin: 1.6,
  /** Share of the loud lots that hang one; a lot this wide may hang a second. */
  share: 0.9,
  secondFrom: 20,
  thirdFrom: 28,
  /**
   * The street fronts the cab actually sees (D5-4 revision): the houses of the
   * lineside strip and the authored edges, read from the built world. A front
   * this wide hangs one sign, this wide a second; over a two-storey front the
   * sign may rise this far above the eaves (a shop's 袖看板 does), never above
   * the band's 9 m.
   */
  frontMin: 3.5,
  frontSecond: 6,
  /** Every shop of a loud street front the cab sees hangs one (the dice are still rolled). */
  frontShare: 1,
  frontEdge: 0.7,
  aboveEave: 2.2,
  /** The strip's fronts: walls this far out from the centreline, reaching from the ground to at least this high. */
  frontInner: 8.2,
  frontOuter: 16.5,
  frontTall: 4.2,
  /** A lot's face further out than this, with a front of the strip or an edge before it, is hidden from the cab: served last. */
  hiddenFrom: 16,
  /**
   * Halo card half-size per unit of scale (the pylons' is 7.2): these hang
   * over a street, a few metres from the eye. At 6.0 the package's own light
   * covered 11.5 % of dotonbori-cab-night (acta: ≤ 8 %); at 4.0 the halo
   * stays a glow round the sign, brighter (glowCards.SODE_HALO_GAIN).
   */
  halo: 4.0,
  /** The pool of light under each, per unit of scale, and the line it may not cross toward the rails (behind the corridor fence at 7.0 / −6.6). */
  pool: 3.6,
  poolInner: 7.4,
  poolMin: 0.9,
  /** …and only under a sign on a face this near the line (further back, the strip and the forecourt hide the street under it). */
  poolFaceMax: 24,
})

/** One planted 袖看板. */
export interface SodeSign {
  design: number
  /** What it hangs on: a fabric lot, or a front of the built street (the strip, an authored edge). */
  kind: 'lot' | 'facade'
  /** Track fraction abreast of it, and which side (frameAt's convention). */
  t: number
  side: -1 | 1
  /** Centre of the sign (between its two faces). */
  x: number
  y: number
  z: number
  /** Front normal: toward the oncoming driver (−tangent, give or take the lot's yaw). */
  nx: number
  nz: number
  /** Width (out from the wall) and height of the plane. */
  w: number
  h: number
  scale: number
  /** Lateral distance of the sign's centre from the centreline, and of the facade it hangs on. */
  lateral: number
  face: number
  /** Ground the band is measured from. */
  groundY: number
  /** Seen from the cab (no strip between it and the line). */
  hidden: boolean
  /** Its pool of light: centre and radius (radius 0: none). */
  poolX: number
  poolZ: number
  poolY: number
  poolR: number
}

export type SodeRefusal = 'share' | 'height' | 'station' | 'wedge' | 'sight' | 'board' | 'trench' | 'wire' | 'balcony' | 'cap'

/** facadeShader's uniforms as they are held: stops (x, z of the stopped eye; zw = travel direction × 1 for a board on the left, × 2 on the right) and boards (x, z, tx, tz). */
export interface Vec4Like {
  x: number
  y: number
  z: number
  w: number
}

export interface SodeWorld {
  /** Reserved footprints where a road has replaced the facade. */
  roadLots?: ReadonlySet<FabricLot>
  /** FACADE_STOPS_UNIFORM's values: the stopped drivers' 駅名標 (KANBAN_BOARD_WEDGE). */
  stops: readonly Vec4Like[]
  /** Every approach board as placed: the track point abreast of it and the direction of travel. */
  boards: readonly Vec4Like[]
  /**
   * Does anything standing (a house, a wall, a podium) take the disc of
   * radius r on the ground y at (x, z)? The street's ObstacleGrid in Game:
   * a pool of light never lies through a wall. Omitted: nothing does.
   */
  solid?(x: number, z: number, y: number, r: number): boolean
  /**
   * The street utility line as it is laid (poleLayout.utilityPoles, with the
   * platform and shell clearance Scenery uses): its wires and poles cross
   * the band of the signs on the driver's left. Omitted: the line as
   * utilityPoles lays it with nothing to clear (−9 all round, −32 by the cut).
   */
  poles?: readonly PolePlacement[]
  /**
   * The fabric's balconies (cityFabricLayout.fabricBalconies, as cityFabric
   * built them): a lot's sign never hangs inside one. Omitted: none.
   */
  balconies?: readonly FabricBalcony[]
}

/** Is a disc of radius r at (x, z) inside a stopped driver's 駅名標 wedge? Twin of facadeShader's vertex test. */
export function inBoardWedge(stops: readonly Vec4Like[], x: number, z: number, r: number): boolean {
  for (const st of stops) {
    const fl = Math.hypot(st.z, st.w)
    if (fl < 1e-6) continue
    const fx = st.z / fl
    const fz = st.w / fl
    const g = fl < 1.5 ? 1 : -1
    const gx = g * fz
    const gz = g * -fx
    const dx = x - st.x
    const dz = z - st.y
    const a = dx * fx + dz * fz
    const l = dx * gx + dz * gz
    if (a + r > 0 && a - r < KANBAN_BOARD_WEDGE.len && l + r > 0 && l - r < KANBAN_BOARD_WEDGE.tan * (a + r)) return true
  }
  return false
}

/**
 * The stopped driver's 駅名標 as the cab closes on it (from 25 u short to the
 * stop, out to 320 u past it): its rectangle grown by its own size lies about 1.8–6.6 u to the
 * board's side, 8 u past the stopped eye (KANBAN_BOARD_WEDGE's 14°–41°);
 * the platform's own 駅名標 stands as near on the other side (to 90 u: it
 * fills half the frame there, and a halo anywhere in it cost it 0.3).
 * Is a disc of radius r at (x, z), past the board, inside that sightline from
 * any of those eyes, at any distance? The wedge stops at 165 u; on a curve of
 * the ring the street 200–500 u on can stand right behind the board (the
 * tableros measure found Kobe's lose 0.8 of contrast to such halos).
 */
export const STOP_SIGHT = Object.freeze({ along: 8, inner: 1.8, outer: 6.6, eyes: [0, 10, 25] as readonly number[], len: 320, lenOther: 90 })
export function inStopSightline(stops: readonly Vec4Like[], x: number, z: number, r: number): boolean {
  const S = STOP_SIGHT
  for (const st of stops) {
    const fl = Math.hypot(st.z, st.w)
    if (fl < 1e-6) continue
    const fx = st.z / fl
    const fz = st.w / fl
    const g = fl < 1.5 ? 1 : -1
    const gx = g * fz
    const gz = g * -fx
    const dx = x - st.x
    const dz = z - st.y
    const a0 = dx * fx + dz * fz
    // The driver's board on its side; the platform's own 駅名標, as near on the other side, over a shorter reach.
    const ls = dx * gx + dz * gz
    const l = Math.abs(ls)
    const len = ls > 0 ? S.len : S.lenOther
    for (const b of S.eyes) {
      const a = a0 + b
      const ab = S.along + b
      if (a <= ab || dx * dx + dz * dz > len * len) continue
      // The board's band seen from this eye, carried out to the disc's distance.
      if (l + r > (S.inner * a) / ab && l - r < (S.outer * a) / ab) return true
    }
  }
  return false
}

/** Is a disc of radius r at (x, z) inside an approach board's box? Twin of facadeShader's vertex test. */
export function inBoardBox(boards: readonly Vec4Like[], x: number, z: number, r: number): boolean {
  const B = KANBAN_APPROACH_BOX
  for (const bd of boards) {
    const dx = x - bd.x
    const dz = z - bd.y
    const a = dx * bd.z + dz * bd.w
    const l = dx * bd.w - dz * bd.z
    if (a + r > -B.back && a - r < B.ahead && l + r > B.inner && l - r < B.outer) return true
  }
  return false
}

/**
 * The streets the acta names for them (Dōtonbori by both sides, Shinsekai and
 * Susukino) and Nagoya's: they hang 袖看板 whatever their district, and when
 * the ring cap bites they are served first.
 */
export const SODE_ZONES: readonly string[] = Object.freeze(['dotonbori', 'shinsekai', 'susukino', 'nagoya'])

/** A zone whose street fronts hang signs: a named street, or a loud district (facadeLayout.KANBAN_NIGHT_BOOST). The lot's own material does not make a green zone loud. */
export function sodeZone(zone: number): boolean {
  const st = STATIONS[zone]
  if (!st) return false
  return SODE_ZONES.includes(st.id) || kanbanNightMultiplier(st.theme.district, true) > 1
}

/** How far short of a named station its approach counts as its street (the pose «dotonbori-cab-night» stands 300 u short, in Fushimi Inari's zone). */
export const SODE_APPROACH = 500

/**
 * Is track fraction t on a SODE_ZONES street — in its zone, or on the
 * approach to its station? Those are served first under the cap, nearest
 * their station first: the distance to it (u), or −1 when t is not on one.
 */
export function sodeNamedAt(track: { getLength(): number; markerFor(s: number): { tFraction: number } }, t: number): number {
  const L = track.getLength()
  let ahead = -1
  let aheadD = Infinity
  let nearest = 0
  let nearestD = Infinity
  for (let s = 0; s < STATIONS.length; s++) {
    const m = track.markerFor(s).tFraction
    const d = ((((m - t) % 1) + 1) % 1) * L
    if (d < aheadD) {
      aheadD = d
      ahead = s
    }
    const n = Math.min(d, L - d)
    if (n < nearestD) {
      nearestD = n
      nearest = s
    }
  }
  if (SODE_ZONES.includes(STATIONS[nearest].id)) return nearestD
  return aheadD <= SODE_APPROACH && SODE_ZONES.includes(STATIONS[ahead].id) ? aheadD : -1
}

/** A lot hangs signs if it fronts the street (row 1) in a sodeZone. */
export function sodeLot(lot: FabricLot): boolean {
  return lot.row === 1 && sodeZone(lot.zone)
}

/** What the halo and the pool of a sign reach, as a disc round its centre — what the wedge and the box are asked about. */
export function sodeReach(scale: number): number {
  // The halo's texture has faded to 6 % at 70 % of its half-size: that is where its light ends.
  return Math.max(SODE.halo * 0.7, SODE.pool) * Math.max(0.6, scale)
}

/** A wall a 袖看板 can hang from: a lot's face toward the rails, or a front of the built street. */
export interface SodeFront {
  kind: 'lot' | 'facade'
  zone: number
  /** Track fraction abreast of the face's centre, its side, and the face's lateral distance from the centreline. */
  t: number
  side: -1 | 1
  face: number
  /** Centre of the face on its plane (ground level), the unit from it toward the rails, and along its frontage. */
  x: number
  z: number
  ax: number
  az: number
  fx: number
  fz: number
  width: number
  groundY: number
  /** Highest the sign's top may reach (absolute y), and the lowest its bottom may start above the ground. */
  top: number
  minBottom: number
  /** Top of the front's vertical wall (absolute y): a sign that rises past it hangs SODE.eaveGap off it, under the eave. */
  wallTop: number
  /** The fabric lot a 'lot' front is (its balcony, if it has one). */
  lot?: FabricLot
  /** Margin from the face's ends along the frontage. */
  edge: number
  /** A strip or an edge front stands between this face and the line: the cab never sees it. */
  hidden: boolean
}

/** The groups whose walls are street fronts a 袖看板 may hang from: the lineside strip's houses and the authored edges. */
export const SODE_FRONT_GROUPS = /^(near-row-houses|art021-[a-z-]+-edge-opaque)$/

/** Index of the station whose marker is nearest to track fraction t (the zone it lies in). */
function nearestZone(markers: readonly number[], t: number): number {
  let best = 0
  let bestD = Infinity
  for (let s = 0; s < markers.length; s++) {
    let d = Math.abs(t - markers[s])
    d = Math.min(d, 1 - d)
    if (d < bestD) {
      bestD = d
      best = s
    }
  }
  return best
}

/** The fabric's lots as fronts (row 1 of a sodeZone), with their podiums' rule. */
export function lotFronts(lots: readonly FabricLot[]): SodeFront[] {
  const out: SodeFront[] = []
  for (const lot of lots) {
    if (!sodeLot(lot)) continue
    const ax = lot.side * Math.cos(lot.yaw)
    const az = lot.side * -Math.sin(lot.yaw)
    let faceDist: number = lot.depth / 2
    let faceTop: number = lot.height
    let minBottom: number = SODE.bottom
    if (lot.podium) {
      const ph = lot.podium.floors * FLOOR_H
      if (ph >= SODE.bottom + SODE.minScale * NEON_BANNER_H + 0.3) {
        // A two-storey podium: on its own face, under its roof.
        faceDist = lot.offset - lot.podium.front
        faceTop = ph
      } else {
        // A one-storey shopfront: on the tower behind it, clear of the podium's roof.
        minBottom = Math.max(minBottom, ph + 0.4)
      }
    }
    out.push({
      kind: 'lot',
      zone: lot.zone,
      t: lot.t,
      side: lot.side,
      face: lot.offset - faceDist,
      x: lot.x + ax * faceDist,
      z: lot.z + az * faceDist,
      ax,
      az,
      fx: Math.sin(lot.yaw),
      fz: Math.cos(lot.yaw),
      width: lot.width,
      groundY: lot.groundY,
      top: lot.groundY + faceTop - 0.3,
      minBottom,
      // A block of the fabric has a flat roof and no eave: its sign never rises past it (top is under the roof).
      wallTop: lot.groundY + faceTop,
      lot,
      edge: SODE.edgeMargin,
      hidden: false,
    })
  }
  return out
}

/**
 * The street fronts the cab sees, read back from the built world: every wall
 * of `meshes` (the strip's houses, the authored edges) that stands in a
 * sodeZone, faces the rails from SODE.frontInner–frontOuter out, and reaches
 * from the ground to two storeys. Triangles of one plane that touch along
 * the line are one front. Read-only: nothing of those meshes changes.
 */
export function sodeFacadeFronts(meshes: readonly THREE.Mesh[], track: Track): SodeFront[] {
  const L = track.getLength()
  const markers = STATIONS.map((_, s) => track.markerFor(s).tFraction)
  // The line, sampled every 2 u into a coarse hash: the nearest sample of a point is its frame.
  const STEP = 2
  const CELL = 24
  const n = Math.ceil(L / STEP)
  const PX = new Float64Array(n), PY = new Float64Array(n), PZ = new Float64Array(n), TX = new Float64Array(n), TZ = new Float64Array(n)
  const hash = new Map<number, number[]>()
  const key = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768)
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  const zoneOk = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n
    track.pointAt(t, p)
    track.tangentAt(t, tg)
    tg.y = 0
    tg.normalize()
    PX[i] = p.x
    PY[i] = p.y
    PZ[i] = p.z
    TX[i] = tg.x
    TZ[i] = tg.z
    zoneOk[i] = sodeZone(nearestZone(markers, t)) ? 1 : 0
    if (!zoneOk[i]) continue
    const k = key(Math.floor(p.x / CELL), Math.floor(p.z / CELL))
    let list = hash.get(k)
    if (!list) hash.set(k, (list = []))
    list.push(i)
  }
  const nearest = (x: number, z: number): number => {
    const cx = Math.floor(x / CELL)
    const cz = Math.floor(z / CELL)
    let best = -1
    let bd = Infinity
    for (let i = cx - 1; i <= cx + 1; i++) {
      for (let j = cz - 1; j <= cz + 1; j++) {
        const list = hash.get(key(i, j))
        if (!list) continue
        for (const s of list) {
          const d = (PX[s] - x) ** 2 + (PZ[s] - z) ** 2
          if (d < bd) {
            bd = d
            best = s
          }
        }
      }
    }
    return best
  }
  // Wall pieces: side, lateral, along range (s), height range.
  const pieces: number[][] = []
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const e1 = new THREE.Vector3()
  const e2 = new THREE.Vector3()
  const im = new THREE.Matrix4()
  const m = new THREE.Matrix4()
  for (const mesh of meshes) {
    mesh.updateWorldMatrix(true, false)
    const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined
    if (!pos) continue
    const idx = mesh.geometry.getIndex()
    const tri = idx ? idx.count / 3 : pos.count / 3
    // A fused mesh is one instance at its own matrix; an instanced pool (the strip's houses are boxes) one per instance.
    const inst = (mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh) : null
    for (let i = 0, count = inst ? inst.count : 1; i < count; i++) {
      if (inst) {
        inst.getMatrixAt(i, im)
        m.multiplyMatrices(mesh.matrixWorld, im)
      } else m.copy(mesh.matrixWorld)
      for (let f = 0; f < tri; f++) {
        for (let c = 0; c < 3; c++) v[c].fromBufferAttribute(pos, idx ? idx.getX(f * 3 + c) : f * 3 + c).applyMatrix4(m)
        e1.subVectors(v[1], v[0])
        e2.subVectors(v[2], v[0])
        const nx = e1.y * e2.z - e1.z * e2.y
        const ny = e1.z * e2.x - e1.x * e2.z
        const nz = e1.x * e2.y - e1.y * e2.x
        const len = Math.hypot(nx, ny, nz)
        if (len < 0.4 || Math.abs(ny) / len > 0.2) continue
        const cx = (v[0].x + v[1].x + v[2].x) / 3
        const cz = (v[0].z + v[1].z + v[2].z) / 3
        const s = nearest(cx, cz)
        if (s < 0) continue
        const lat = (cx - PX[s]) * -TZ[s] + (cz - PZ[s]) * TX[s]
        const al = Math.abs(lat)
        if (al < SODE.frontInner || al > SODE.frontOuter) continue
        const side = lat > 0 ? 1 : -1
        // Facing the rails: −side × the frame's normal (−tz, tx).
        if ((nx * side * TZ[s] - nz * side * TX[s]) / len < 0.92) continue
        const a0 = (v[0].x - PX[s]) * TX[s] + (v[0].z - PZ[s]) * TZ[s]
        const a1 = (v[1].x - PX[s]) * TX[s] + (v[1].z - PZ[s]) * TZ[s]
        const a2 = (v[2].x - PX[s]) * TX[s] + (v[2].z - PZ[s]) * TZ[s]
        const s0 = Math.min(a0, a1, a2) + ((s + 0.5) / n) * L
        const s1 = Math.max(a0, a1, a2) + ((s + 0.5) / n) * L
        pieces.push([side, al, s0, s1, Math.min(v[0].y, v[1].y, v[2].y), Math.max(v[0].y, v[1].y, v[2].y)])
      }
    }
  }
  pieces.sort((a, b) => a[0] - b[0] || a[2] - b[2])
  // One plane that runs on along the line is one front.
  const merged: number[][] = []
  for (const q of pieces) {
    let joined = false
    for (let k = merged.length - 1; k >= 0 && k >= merged.length - 6; k--) {
      const c = merged[k]
      if (c[0] !== q[0] || Math.abs(c[1] - q[1]) > 0.45 || q[2] > c[3] + 0.05) continue
      c[1] = (c[1] * (c[3] - c[2]) + q[1] * (q[3] - q[2])) / Math.max(1e-6, c[3] - c[2] + q[3] - q[2])
      c[3] = Math.max(c[3], q[3])
      c[4] = Math.min(c[4], q[4])
      c[5] = Math.max(c[5], q[5])
      joined = true
      break
    }
    if (!joined) merged.push(q.slice())
  }
  const out: SodeFront[] = []
  for (const [side, face, s0, s1, y0, y1] of merged) {
    const width = s1 - s0
    if (width < SODE.frontMin) continue
    const t = ((((s0 + s1) / 2) / L) % 1 + 1) % 1
    track.pointAt(t, p)
    track.tangentAt(t, tg)
    tg.y = 0
    tg.normalize()
    const ground = groundHeightAt(p.y, face)
    // From the ground up two storeys: a house front, not a fence, a lintel or a roof's edge.
    if (y0 > ground + 0.8 || y1 < ground + SODE.frontTall) continue
    const sd = side as -1 | 1
    const zone = nearestZone(markers, t)
    if (!sodeZone(zone)) continue
    out.push({
      kind: 'facade',
      zone,
      t,
      side: sd,
      face,
      x: p.x - tg.z * sd * face,
      z: p.z + tg.x * sd * face,
      ax: sd * tg.z,
      az: -sd * tg.x,
      fx: tg.x,
      fz: tg.z,
      width,
      groundY: ground,
      top: Math.min(ground + SODE.top, y1 + SODE.aboveEave),
      minBottom: SODE.bottom,
      wallTop: y1,
      edge: SODE.frontEdge,
      hidden: false,
    })
  }
  return out
}

/** The utility line as the signs see it: each pole's t and its foot, in t order. */
interface SodeWireLine {
  t: Float64Array
  x: Float64Array
  z: Float64Array
}

function sodeWireLine(track: Track, poles: readonly PolePlacement[]): SodeWireLine {
  const order = poles.map((_, i) => i).sort((a, b) => poles[a].t - poles[b].t)
  const n = order.length
  const line: SodeWireLine = { t: new Float64Array(n), x: new Float64Array(n), z: new Float64Array(n) }
  order.forEach((i, k) => {
    const f = poleFootXZ(track, poles[i])
    line.t[k] = poles[i].t
    line.x[k] = f.x
    line.z[k] = f.z
  })
  return line
}

/**
 * Where the utility line runs abreast of track fraction t, on `side` of the
 * line: its lateral distance from the centreline there (the straight span
 * between the two poles round t — the wires hang top to top — measured
 * across the frame at t), and how far along the line the nearest of those
 * two poles stands from t (signed, u). Null when the line is on the other
 * side there, or there is no line.
 */
export function sodeWireAt(line: { t: ArrayLike<number>; x: ArrayLike<number>; z: ArrayLike<number> }, t: number, side: -1 | 1, p: { x: number; z: number }, tg: { x: number; z: number }): { lateral: number; along: number } | null {
  const n = line.t.length
  if (n < 2) return null
  // The span holding t (the ring closes: the last pole's span runs to the first).
  let hi = 0
  while (hi < n && line.t[hi] <= t) hi++
  const a = (hi - 1 + n) % n
  const b = hi % n
  const ta = line.t[a]
  let tb = line.t[b]
  let tt = t
  if (tb <= ta) tb += 1
  if (tt < ta) tt += 1
  const f = tb > ta ? (tt - ta) / (tb - ta) : 0
  const cx = line.x[a] + (line.x[b] - line.x[a]) * f
  const cz = line.z[a] + (line.z[b] - line.z[a]) * f
  // frameAt's convention: +1 is the normal (−tz, tx), the driver's right.
  const lat = (cx - p.x) * -tg.z + (cz - p.z) * tg.x
  if (Math.sign(lat) !== side) return null
  const alongA = (line.x[a] - p.x) * tg.x + (line.z[a] - p.z) * tg.z
  const alongB = (line.x[b] - p.x) * tg.x + (line.z[b] - p.z) * tg.z
  return { lateral: Math.abs(lat), along: Math.abs(alongA) < Math.abs(alongB) ? alongA : alongB }
}

/**
 * Where the 袖看板 hang. `rng` is the 'neon-sode' stream, rolled four times
 * per try (one try per loud lot, two on a wide one; then one or two per
 * street front) BEFORE any refusal, so the world refusing one never moves
 * the next. `facades` are sodeFacadeFronts' (none under node's own tests of
 * the fabric alone).
 */
export function placeSodeSigns(
  track: Track,
  lots: readonly FabricLot[],
  rng: () => number,
  world: SodeWorld,
  facades: readonly SodeFront[] = [],
): { signs: SodeSign[]; refused: Record<SodeRefusal, number> } {
  const found: SodeSign[] = []
  const prio: number[] = []
  const rank: number[] = []
  const zoneOf: number[] = []
  const refused: Record<SodeRefusal, number> = { share: 0, height: 0, station: 0, wedge: 0, sight: 0, board: 0, trench: 0, wire: 0, balcony: 0, cap: 0 }
  const L = track.getLength()
  const line = sodeWireLine(track, world.poles ?? utilityPoles(track))
  const balconyOf = new Map<FabricLot, FabricBalcony>()
  for (const b of world.balconies ?? []) balconyOf.set(b.lot, b)
  const tg = new THREE.Vector3()
  const p = new THREE.Vector3()
  const markers = STATIONS.map((_, s) => track.markerFor(s).tFraction)
  const fronts = lotFronts(lots)
  // A lot behind the strip or an edge: the cab sees its 3–9 m only through a gap.
  for (const lf of fronts) {
    if (lf.face <= SODE.hiddenFrom) continue
    const s = lf.t * L
    lf.hidden = facades.some((ff) => {
      if (ff.side !== lf.side || ff.face >= lf.face) return false
      let d = ff.t * L - s
      d -= Math.round(d / L) * L
      return Math.abs(d) < (lf.width + ff.width) / 2
    })
  }
  for (const front of [...fronts, ...facades]) {
    const tries = front.kind === 'lot'
      ? 1 + (front.width >= SODE.secondFrom ? 1 : 0) + (front.width >= SODE.thirdFrom ? 1 : 0)
      : 1 + (front.width >= SODE.frontSecond ? 1 : 0)
    const namedD = sodeNamedAt(track, front.t)
    const named = namedD >= 0 ? 1 : 0
    for (let k = 0; k < tries; k++) {
      const take = rng()
      const designRoll = rng()
      const along = rng()
      const scaleRoll = rng()
      if (front.lot && world.roadLots?.has(front.lot)) continue
      if (take >= (front.kind === 'facade' ? SODE.frontShare : SODE.share)) {
        refused.share++
        continue
      }
      const half = Math.max(0, front.width / 2 - front.edge - 0.1)
      // Evenly down the front, each jittered within its own share of it.
      const u = (((k + 0.5) / tries) * 2 - 1) * half + (along - 0.5) * (half / tries)
      // Track fraction abreast: the front's own, moved by u along the line.
      const t = (((front.t + u / L) % 1) + 1) % 1
      if (track.trenchDepthAt(t) > 0.25) {
        refused.trench++
        continue
      }
      track.pointAt(t, p)
      track.tangentAt(t, tg)
      tg.y = 0
      tg.normalize()
      const face = front.face
      // The band is measured from the ground under the sign or the front's,
      // whichever is higher (never buried), and the sign hangs from the top of it.
      const wMax = NEON_BANNER_W * SODE.scale[1]
      const base = Math.max(groundHeightAt(p.y, face - SODE.wallGap - wMax), front.groundY)
      const bottom = base + front.minBottom
      const top = Math.min(base + SODE.top, front.top)
      let h = Math.min(NEON_BANNER_H * (SODE.scale[0] + scaleRoll * (SODE.scale[1] - SODE.scale[0])), top - bottom)
      let scale = h / NEON_BANNER_H
      if (scale < SODE.minScale) {
        refused.height++
        continue
      }
      // A balcony of its own lot (D5-2, from the first storey on a quiet pool, on every pool under ?facadefam=off):
      // a sign whose band meets it along the frontage would hang inside the box. No room under it (the band starts
      // at 3 m, the balcony at 3.4) nor over it (it reaches the roof): that try hangs nothing.
      const balcony = front.lot ? balconyOf.get(front.lot) : undefined
      if (balcony && bottom < balcony.y0 + balcony.height && bottom + h > balcony.y0 && Math.abs(u) < balcony.width / 2 + SODE.balconyAir) {
        refused.balcony++
        continue
      }
      // Past the wall's top, under the eave: hung the eave's flight off the wall, not through its roof.
      let gap = front.kind === 'facade' && bottom + h > front.wallTop + 1e-6 ? SODE.eaveGap : SODE.wallGap
      let w = NEON_BANNER_W * scale
      // The utility line on its side (the driver's left): where the sign's width crosses the wires' line, its top
      // stays under the lowest wire, or it hangs nothing; and never round a pole's shaft.
      const wire = sodeWireAt(line, t, front.side, p, tg)
      if (wire) {
        const lo = face - gap - w
        const hi = face - gap
        const nearPole = Math.abs(wire.along) < UTILITY_POLES.shaftReach + SODE.thickness / 2
        if (nearPole && lo < wire.lateral + UTILITY_POLES.shaftReach && hi > wire.lateral - UTILITY_POLES.shaftReach) {
          refused.wire++
          continue
        }
        // …nor through a pole's crossarms (at 7.2 and 7.9, ±1.1 across the line): beside a pole whose head reaches
        // over the sign's width, its top stays under the lower arm (revision: a face at 10.6–11.4 u crossed them).
        if (nearPole && lo < wire.lateral + UTILITY_POLES.armReach && hi > wire.lateral - UTILITY_POLES.armReach && bottom + h > p.y + UTILITY_POLES.armLow) {
          h = Math.min(h, p.y + UTILITY_POLES.armLow - bottom)
          scale = h / NEON_BANNER_H
          if (scale < SODE.minScale) {
            refused.wire++
            continue
          }
          w = NEON_BANNER_W * scale
          gap = front.kind === 'facade' && bottom + h > front.wallTop + 1e-6 ? SODE.eaveGap : SODE.wallGap
        }
        const wireBottom = p.y + UTILITY_POLES.wireLow
        if (lo < wire.lateral + UTILITY_POLES.wireReach && hi > wire.lateral - UTILITY_POLES.wireReach && bottom + h > wireBottom) {
          h = Math.min(h, wireBottom - bottom)
          scale = h / NEON_BANNER_H
          if (scale < SODE.minScale) {
            refused.wire++
            continue
          }
          w = NEON_BANNER_W * scale
          gap = front.kind === 'facade' && bottom + h > front.wallTop + 1e-6 ? SODE.eaveGap : SODE.wallGap
        }
      }
      const out = gap + w / 2
      const x = front.x + front.ax * out + front.fx * u
      const z = front.z + front.az * out + front.fz * u
      const y = bottom + h / 2
      const lateral = face - out
      // A station's platform, its canopy and its fascia (and the authored halls behind three of them).
      let nearest = 0
      let best = Infinity
      for (let s = 0; s < markers.length; s++) {
        let d = t - markers[s]
        d -= Math.round(d)
        if (Math.abs(d) < Math.abs(best)) {
          best = d
          nearest = s
        }
      }
      const platformSide = STATIONS[nearest].doorSide === 'left' ? -1 : 1
      const authored = (ART021_STATIONS as readonly number[]).includes(nearest) || (ART023_STATIONS as readonly number[]).includes(nearest)
      const reach = sodeReach(scale)
      // Both sides of the line: the station's volume is the platform, its canopy and the cameras round it — and the
      // stretch the 駅名標 are read across, from the last approach to the stop (a halo behind a 駅名標 at 25 u cost
      // it up to 0.4 of contrast in the tableros measure).
      if (Math.abs(best * L) < SODE.stationClear || insidePlatformKeepOut(best * L, true, lateral - w / 2 - reach, PLATFORM_GEOM, authored || front.side !== platformSide)) {
        refused.station++
        continue
      }
      // Nothing of it — sign, halo or pool — behind a 駅名標 or an approach board.
      if (inBoardWedge(world.stops, x, z, reach)) {
        refused.wedge++
        continue
      }
      if (inStopSightline(world.stops, x, z, reach)) {
        refused.sight++
        continue
      }
      if (inBoardBox(world.boards, x, z, reach)) {
        refused.board++
        continue
      }
      // Faces the oncoming driver: the frontage axis, turned against the direction of travel.
      const dot = front.fx * tg.x + front.fz * tg.z
      const nx = dot > 0 ? -front.fx : front.fx
      const nz = dot > 0 ? -front.fz : front.fz
      // The pool: on the street in front of the shop, between the corridor fence and the wall, never past the fence toward
      // the rails, and never through anything standing there (the house before the sign, a wall): from under the sign
      // toward the fence, the first place its disc lies on open ground, a smaller disc if none.
      let poolR = 0
      let poolLat = 0
      if (!front.hidden && face <= SODE.poolFaceMax) {
        for (const k of [1, 0.7]) {
          const r = Math.min(SODE.pool * scale, (face - SODE.poolInner) / 2) * k
          if (r < SODE.poolMin) break
          // Every half unit from under the sign to the fence's line, the fence's own place included.
          const from = face - r * 0.6
          const to = SODE.poolInner + r
          for (let i = 0, n = Math.max(0, Math.ceil((from - to) / 0.5)); i <= n && poolR === 0; i++) {
            const lat = Math.max(to, from - i * 0.5)
            const qx = p.x - tg.z * front.side * lat
            const qz = p.z + tg.x * front.side * lat
            if (!world.solid || !world.solid(qx, qz, groundHeightAt(p.y, lat), r * 0.8)) {
              poolR = r
              poolLat = lat
            }
          }
          if (poolR > 0) break
        }
      }
      const pool = poolR > 0
      found.push({
        design: SODE_DESIGNS[Math.min(SODE_DESIGNS.length - 1, Math.floor(designRoll * SODE_DESIGNS.length))],
        kind: front.kind,
        t,
        side: front.side,
        x,
        y,
        z,
        nx,
        nz,
        w,
        h,
        scale,
        lateral,
        face,
        groundY: base,
        hidden: front.hidden,
        poolX: pool ? p.x - tg.z * front.side * poolLat : 0,
        poolZ: pool ? p.z + tg.x * front.side * poolLat : 0,
        poolY: pool ? groundHeightAt(p.y, poolLat) + 0.05 : 0,
        poolR: pool ? poolR : 0,
      })
      // The street the cab sees first (the strip's and the edges' fronts, then a lot on the street), a lot set back behind them last.
      const seen = front.hidden ? 0 : front.kind === 'facade' ? 3 : face <= SODE.hiddenFrom ? 2 : 1
      prio.push(seen * 2 + named)
      rank.push(named ? namedD : Infinity)
      zoneOf.push(nearest)
    }
  }
  // The ring cap: what the cab sees first (the named streets before the rest, nearest their station first), then what it does not, in plan order;
  // no zone more than its share, so one long authored edge cannot take the ring's signs from the others.
  const order = found.map((_, i) => i).sort((a, b) => prio[b] - prio[a] || rank[a] - rank[b] || a - b)
  const perZone = new Map<number, number>()
  const keep: number[] = []
  for (const i of order) {
    if (keep.length >= SODE.max) break
    const z = zoneOf[i]
    const n = perZone.get(z) ?? 0
    if (n >= SODE.perZone) continue
    perZone.set(z, n + 1)
    keep.push(i)
  }
  keep.sort((a, b) => a - b)
  refused.cap = found.length - keep.length
  return { signs: keep.map((i) => found[i]), refused }
}

/**
 * The records of the 袖看板 in the neon mesh's table, front and back face of
 * each (the banners' own convention: pairs at flip 0 and π) — [design,
 * matrix…], the matrix carrying the face's centre, its turn and the scale.
 */
export function sodeRecords(signs: readonly SodeSign[]): Float32Array {
  const out = new Float32Array(signs.length * 2 * NEON_RECORD)
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const pos = new THREE.Vector3()
  const scl = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)
  let o = 0
  for (const s of signs) {
    for (const face of [1, -1]) {
      q.setFromAxisAngle(up, Math.atan2(s.nx * face, s.nz * face))
      pos.set(s.x + s.nx * face * (SODE.thickness / 2), s.y, s.z + s.nz * face * (SODE.thickness / 2))
      scl.setScalar(s.scale)
      m.compose(pos, q, scl)
      out[o] = s.design
      for (let k = 0; k < 16; k++) out[o + 1 + k] = m.elements[k]
      o += NEON_RECORD
    }
  }
  return out
}

/**
 * The 袖看板 appended to the fused banner geometry: two quads per sign, back
 * to back SODE.thickness apart, each with its own U running left to right
 * as seen from its own normal (right = up × normal), so neither face is a
 * mirror. Same attributes, same atlas cells: the same draw.
 */
export function appendSodeGeometry(base: THREE.BufferGeometry, signs: readonly SodeSign[]): THREE.BufferGeometry {
  const bPos = base.getAttribute('position') as THREE.BufferAttribute
  const bNor = base.getAttribute('normal') as THREE.BufferAttribute
  const bUv = base.getAttribute('uv') as THREE.BufferAttribute
  const bIdx = base.getIndex()!
  const v0 = bPos.count
  const total = v0 + signs.length * 8
  const pos = new Float32Array(total * 3)
  const nor = new Float32Array(total * 3)
  const uv = new Float32Array(total * 2)
  pos.set(bPos.array as Float32Array)
  nor.set(bNor.array as Float32Array)
  uv.set(bUv.array as Float32Array)
  const iCount = bIdx.count + signs.length * 12
  const index = total > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount)
  for (let k = 0; k < bIdx.count; k++) index[k] = bIdx.getX(k)
  let v = v0
  let ii = bIdx.count
  // PlaneGeometry's corner order, as (u, v).
  const corners: readonly (readonly [number, number])[] = [[0, 1], [1, 1], [0, 0], [1, 0]]
  for (const s of signs) {
    const { u0, u1 } = neonCellU(s.design)
    for (const face of [1, -1]) {
      const nx = s.nx * face
      const nz = s.nz * face
      // right = up × normal
      const rx = nz
      const rz = -nx
      const cx = s.x + nx * (SODE.thickness / 2)
      const cz = s.z + nz * (SODE.thickness / 2)
      for (const [cu, cv] of corners) {
        pos[v * 3] = cx + rx * (cu - 0.5) * s.w
        pos[v * 3 + 1] = s.y + (cv - 0.5) * s.h
        pos[v * 3 + 2] = cz + rz * (cu - 0.5) * s.w
        nor[v * 3] = nx
        nor[v * 3 + 1] = 0
        nor[v * 3 + 2] = nz
        uv[v * 2] = u0 + cu * (u1 - u0)
        uv[v * 2 + 1] = cv
        v++
      }
      const a = v - 4
      // PlaneGeometry's winding: (0, 2, 1), (2, 3, 1).
      index[ii++] = a
      index[ii++] = a + 2
      index[ii++] = a + 1
      index[ii++] = a + 2
      index[ii++] = a + 3
      index[ii++] = a + 1
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geo.setIndex(new THREE.BufferAttribute(index, 1))
  geo.computeBoundingSphere()
  return geo
}

/** The pools of light as the halos read them: [x, y, z, radius, design] per sign that has one. */
export const SODE_POOL_RECORD = 5
export function sodePools(signs: readonly SodeSign[]): Float32Array {
  const withPool = signs.filter((s) => s.poolR > 0)
  const out = new Float32Array(withPool.length * SODE_POOL_RECORD)
  withPool.forEach((s, i) => out.set([s.poolX, s.poolY, s.poolZ, s.poolR, s.design], i * SODE_POOL_RECORD))
  return out
}

/** What Game's post-pass left on the neon mesh (and the dev report). */
export interface SodeReport {
  signs: number
  /** Of them, on a front of the built street (the strip, an authored edge), and hidden from the cab behind one. */
  onFronts: number
  hidden: number
  /** Street fronts read back from the built world. */
  fronts: number
  pools: number
  triangles: number
  refused: Record<SodeRefusal, number>
}

/**
 * The post-pass (Game, after every builder and BEFORE the halos): hangs the
 * 袖看板 and fuses them into the 'neon-signs' mesh. Under `?neonatlas=off`
 * there is no single neon mesh to fuse into (six pools): nothing is hung,
 * rather than paying a draw.
 */
export function hangSodeSigns(scene: THREE.Object3D, track: Track, lots: readonly FabricLot[], rng: () => number, world: SodeWorld, facades: readonly SodeFront[] = []): SodeReport | null {
  let neon: THREE.Mesh | null = null
  scene.traverse((o) => {
    if (!neon && (o as THREE.Mesh).isMesh && o.userData.semanticGroup === 'neon-signs' && o.userData.seedTable) neon = o as THREE.Mesh
  })
  const mesh = neon as THREE.Mesh | null
  if (!mesh) return null
  const { signs, refused } = placeSodeSigns(track, lots, rng, world, facades)
  const old = mesh.geometry
  mesh.geometry = appendSodeGeometry(old, signs)
  old.dispose()
  const table = mesh.userData.seedTable as Float32Array
  const rec = sodeRecords(signs)
  const joined = new Float32Array(table.length + rec.length)
  joined.set(table)
  joined.set(rec, table.length)
  mesh.userData.seedTable = joined
  // Where the 袖看板 start in the table (in records), and their pools: glowCards reads both.
  mesh.userData.sodeFrom = table.length / NEON_RECORD
  mesh.userData.sodePools = sodePools(signs)
  return {
    signs: signs.length,
    onFronts: signs.filter((s) => s.kind === 'facade').length,
    hidden: signs.filter((s) => s.hidden).length,
    fronts: facades.length,
    pools: (mesh.userData.sodePools as Float32Array).length / SODE_POOL_RECORD,
    triangles: signs.length * 4,
    refused,
  }
}
