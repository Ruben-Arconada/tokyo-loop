import type { ZoneTier } from '../data/stations'

/**
 * The house wall block: a unit box with its four VERTICAL edges chamfered,
 * a lid, and no floor. 22 triangles.
 *
 * It replaces `RoundedBoxGeometry(1, 1, 1, 1, 0.05)`, which the comment next
 * to it priced at 44 triangles and which really emits 108 — a one-segment
 * rounded box is a 3×3 grid on each of six faces. With 536 wall blocks drawn
 * once in the colour pass and once more in the sun's shadow pass, that was
 * 115,776 triangles a frame for a silhouette that needs a fifth of them.
 *
 * What went, and why nobody can see it:
 * - the horizontal chamfers: the top one sits inside the roof prism (every
 *   roof drops 0.12 over its wall and overhangs it), the bottom one under
 *   the ground the block is sunk into;
 * - the floor: below grade, and the shadow pass draws back faces, so the far
 *   walls still close the shadow volume;
 * - the corner triangles and the second facet of each bevel.
 *
 * What stayed, to the number:
 * - the 0.05 chamfer on the vertical edges, shaded the way the rounded box
 *   shaded it: each end of the bevel carries the normal of the wall it meets,
 *   so the light rolls around the corner instead of cutting a hard facet;
 * - BoxGeometry-style UVs per wall, with the flat of the wall on the same
 *   0.04..0.96 span of the texture the rounded box gave it, so every window
 *   is exactly where it was.
 *
 * Pure arrays, no three: the test walks the triangles this file emits.
 */

/** Chamfer of the vertical edges, in units of the block (the block is scaled per house). */
export const HOUSE_WALL_CHAMFER = 0.05
/**
 * Texture span of the flat of each wall. The rest (0..FLAT_U0 and
 * FLAT_U1..1) is the plain margin of the window texture, which is what the
 * bevels sample: a corner continues the wall's horizontal bands and never
 * cuts through a window.
 */
export const HOUSE_WALL_FLAT_U0 = 0.04
export const HOUSE_WALL_FLAT_U1 = 0.96

/**
 * Per-instance wall style, by the zone tier the house stands in. Written once
 * at build time into the instanced attribute below; the wall material does
 * not read it yet — it is here so the façade pass can pick a wall variant
 * (timber and plaster in the quiet tier, smooth render and aluminium frames
 * in the mid tier) without moving a single matrix or drawing a single die.
 * Urban is listed for completeness: no house row is built there today.
 */
export const HOUSE_STYLE: Record<ZoneTier, number> = { quiet: 0, mid: 1, urban: 2 }
/** Name of the per-instance float attribute on the wall geometry. */
export const HOUSE_STYLE_ATTRIBUTE = 'aHouseStyle'
/**
 * Floats per wall in the mesh's `userData.seedTable`: the instance matrix
 * (16), the instance colour (3) and the style (1). The world fingerprint
 * digests a seed table INSTEAD of the instance buffers, so the table carries
 * everything those buffers did plus the one column they cannot.
 */
export const HOUSE_WALL_RECORD = 20

export interface HouseWallArrays {
  position: Float32Array
  normal: Float32Array
  uv: Float32Array
  index: Uint16Array
}

export function buildHouseWallArrays(): HouseWallArrays {
  const c = HOUSE_WALL_CHAMFER
  const a = 0.5 - c
  const position: number[] = []
  const normal: number[] = []
  const uv: number[] = []
  const index: number[] = []
  const vertex = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number) => {
    position.push(x, y, z)
    normal.push(nx, ny, nz)
    uv.push(u, v)
    return position.length / 3 - 1
  }
  // Corners in the order bottom-left, bottom-right, top-right, top-left AS
  // SEEN FROM OUTSIDE: counter-clockwise, so the face looks out.
  const quad = (bl: number, br: number, tr: number, tl: number) => index.push(bl, br, tr, bl, tr, tl)

  // The four walls, walked clockwise seen from above (+Z, +X, −Z, −X): each
  // wall's own "right", seen from outside, is the outward normal of the next.
  const sides: [number, number][] = [[0, 1], [1, 0], [0, -1], [-1, 0]]
  const lid: number[] = []
  for (const [nx, nz] of sides) {
    // right = up × normal
    const rx = nz
    const rz = -nx
    // Flat of the wall.
    const lx = nx * 0.5 - rx * a
    const lz = nz * 0.5 - rz * a
    const ex = nx * 0.5 + rx * a
    const ez = nz * 0.5 + rz * a
    quad(
      vertex(lx, -0.5, lz, nx, 0, nz, HOUSE_WALL_FLAT_U0, 0),
      vertex(ex, -0.5, ez, nx, 0, nz, HOUSE_WALL_FLAT_U1, 0),
      vertex(ex, 0.5, ez, nx, 0, nz, HOUSE_WALL_FLAT_U1, 1),
      vertex(lx, 0.5, lz, nx, 0, nz, HOUSE_WALL_FLAT_U0, 1),
    )
    // Bevel from this wall's right-hand edge to the next wall's left-hand
    // one. Each end keeps the normal of the wall it leaves (see header).
    const fx = nx * a + rx * 0.5
    const fz = nz * a + rz * 0.5
    quad(
      vertex(ex, -0.5, ez, nx, 0, nz, HOUSE_WALL_FLAT_U1, 0),
      vertex(fx, -0.5, fz, rx, 0, rz, 1, 0),
      vertex(fx, 0.5, fz, rx, 0, rz, 1, 1),
      vertex(ex, 0.5, ez, nx, 0, nz, HOUSE_WALL_FLAT_U1, 1),
    )
    // Lid outline, in the same clockwise-from-above walk (which is the
    // winding that faces up). Sampled from the plain corner of the texture:
    // the roof hides it, but if a roof ever stops covering a wall the lid
    // must read as wall, not as a window lying on its back.
    lid.push(vertex(lx, 0.5, lz, 0, 1, 0, 0.98, 0.98), vertex(ex, 0.5, ez, 0, 1, 0, 0.98, 0.98))
  }
  for (let i = 1; i < lid.length - 1; i++) index.push(lid[0], lid[i], lid[i + 1])

  return {
    position: new Float32Array(position),
    normal: new Float32Array(normal),
    uv: new Float32Array(uv),
    index: new Uint16Array(index),
  }
}
