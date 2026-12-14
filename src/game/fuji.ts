import * as THREE from 'three'
import { FUJI, fujiRadiusAt } from './ridgeLayout.ts'
import { tagGroup } from './worldHash.ts'

const SIDES = 48
const WINTER_LINE = 0.28
const REGULAR_LINE = 0.55

// One profile for both seasons. The two possible snowlines are rings of
// vertices on the slope, so the outline stays put when the season changes.
function bands(low: number, high: number, count: number) {
  return Array.from({ length: count }, (_, i) => low + (high - low) * i / count)
}
const foot = bands(0, WINTER_LINE, 7)
const middle = bands(WINTER_LINE, REGULAR_LINE, 7)
const heights = [...foot, ...middle, ...bands(REGULAR_LINE, 1, 12), 1]

function slope(rows: number[]) {
  const geo = new THREE.LatheGeometry(rows.map(h => new THREE.Vector2(fujiRadiusAt(h), h * FUJI.h)), SIDES)
  const pos = geo.attributes.position
  for (let side = 0; side <= SIDES; side++) {
    // Close the last meridian exactly. The angular variation hangs fingers
    // of snow down the face, tapering out on BOTH sides of the joint.
    const phi = (side % SIDES) * 2 * Math.PI / SIDES
    const a = Math.PI / 2 - phi
    const drop = (Math.sin(7 * a) * 0.6 + Math.sin(13 * a + 1.7) * 0.4 - 0.55) * 0.05
    for (let j = 0; j < rows.length; j++) {
      const t = rows[j]
      const distance = Math.min(Math.abs(t - WINTER_LINE), Math.abs(t - REGULAR_LINE))
      const h = t + drop * Math.max(0, 1 - distance / 0.12)
      const r = fujiRadiusAt(h)
      pos.setXYZ(side * rows.length + j, Math.sin(phi) * r, h * FUJI.h, Math.cos(phi) * r)
    }
  }
  geo.computeVertexNormals()
  return geo
}

/**
 * At 5,000 units a depth step can be wider than five world units. Even a
 * snow shell inflated by 4% fought the rock at the summit. Split the same
 * surface at a shared rim instead. Only the two adjoining halves ever draw.
 */
export function makeFuji(rock: THREE.Material, snow: THREE.Material) {
  function split(row: number) {
    return { rock: slope(heights.slice(0, row + 1)), snow: slope(heights.slice(row)) }
  }
  const regular = split(foot.length + middle.length)
  const winter = split(foot.length)
  const body = tagGroup(new THREE.Mesh(regular.rock, rock), 'fuji-body')
  const cap = tagGroup(new THREE.Mesh(regular.snow, snow), 'fuji-snow')
  const winterCap = tagGroup(new THREE.Mesh(winter.snow, snow), 'fuji-snow')
  for (const mesh of [body, cap, winterCap]) mesh.position.set(FUJI.x, FUJI.baseY, FUJI.z)
  winterCap.visible = false
  return {
    body, cap, winterCap,
    setWinter(on: boolean) {
      body.geometry = on ? winter.rock : regular.rock
      cap.visible = !on
      winterCap.visible = on
    },
  }
}
