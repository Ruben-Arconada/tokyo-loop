// Explicit `.ts` imports: test/neonAtlas.test.ts runs this under node's own
// runner, which will not guess an extension — and Scenery cannot load there.
import * as THREE from 'three'
import { STATIONS, type ZoneTier } from '../data/stations.ts'
import { groundHeightAt, type Track } from './Track.ts'
import { PLATFORM_GEOM } from './platformGeom.ts'
import { insidePlatformKeepOut } from './tracksideClearance.ts'
import { ART021_STATIONS } from './art021Contract.ts'
import { ART023_STATIONS } from './art023Contract.ts'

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
      const t = marker.tFraction + (rng() - 0.3) * 0.014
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
