import * as THREE from 'three'
import type { ShellClearance } from './stationShells'

// ————————————————————————————————————————————————————————————————
// The load-time check that the built world keeps clear of the station
// shells — the `data-poles-*` reports' sibling for everything else.
//
// The scatter builders ask ShellClearance before planting (stationShells.ts)
// and the node test proves the pure decisions. This walks what actually got
// BUILT: every static instance (and every landmark prop) whose own box
// interpenetrates a shell box, by semantic group. It catches the builder
// that forgot to ask — the way the pine in Kawasaki's pipe rack was caught,
// by somebody looking — without anybody having to look.
//
// Dev only, once, after the static world is built; the report lands in
// `data-shell-clearance` and a non-zero total is a contract failure (dev
// throws, production reports and keeps going, like every other contract).
// ————————————————————————————————————————————————————————————————

/**
 * Groups that are the station itself, or the track the shell is built
 * around, and so overlap a shell by design: the 0.2.3 platform pools the
 * shell sits on, the authored ArtPass stations under their substrates, the
 * passengers on the slab, the shells themselves, the rails and their bed.
 * Everything else that stands in a shell is a fault.
 */
const OWNED = /^(platform-|stationkit-|station-|art021|art023|artpass|passenger|hybrid|rails|sleepers|ballast|track|catenary-wire|glow-|halo)/

/** Geometries that are round in plan: audited as the disc inscribed in their bounding square. */
const ROUND = /^(Icosahedron|Sphere|Cylinder|Cone|Octahedron|Dodecahedron)Geometry$/

/** Interpenetration below this is touching, not standing inside (a fence post grazing a vignette's ground slab). */
export const SHELL_AUDIT_TOLERANCE = 0.1

export interface ShellAuditReport {
  /** Instances (or landmark meshes) inside a shell box, by semantic group. Only groups with hits are listed. */
  groups: Record<string, number>
  /** The first few, for a human: group, station. */
  samples: string[]
  total: number
  /** Station shells and their boxes, the size of what was checked against. */
  stations: number
  boxes: number
}

export function auditShellClearance(scene: THREE.Scene, shells: ShellClearance): ShellAuditReport {
  const groups: Record<string, number> = {}
  const samples: string[] = []
  let total = 0
  const inst = new THREE.Matrix4()
  const m = new THREE.Matrix4()
  const corner = new THREE.Vector3()
  scene.updateMatrixWorld(true)

  const check = (group: string, geo: THREE.BufferGeometry, world: THREE.Matrix4) => {
    if (!geo.boundingBox) geo.computeBoundingBox()
    const bb = geo.boundingBox!
    if (bb.isEmpty()) return
    // World corners → each nearby shell's frame; a local AABB against each box.
    let yMin = Infinity
    let yMax = -Infinity
    let cx = 0
    let cz = 0
    const pts: number[] = []
    for (let k = 0; k < 8; k++) {
      corner.set(k & 1 ? bb.max.x : bb.min.x, k & 2 ? bb.max.y : bb.min.y, k & 4 ? bb.max.z : bb.min.z).applyMatrix4(world)
      yMin = Math.min(yMin, corner.y)
      yMax = Math.max(yMax, corner.y)
      cx += corner.x / 8
      cz += corner.z / 8
      pts.push(corner.x, corner.z)
    }
    for (const s of shells.shells) {
      const dx = cx - s.ox
      const dz = cz - s.oz
      if (dx * dx + dz * dz > (s.reach + 200) * (s.reach + 200)) continue
      let u0 = Infinity
      let u1 = -Infinity
      let v0 = Infinity
      let v1 = -Infinity
      for (let k = 0; k < 16; k += 2) {
        const l = shells.toLocal(s, pts[k], pts[k + 1])
        u0 = Math.min(u0, l.u)
        u1 = Math.max(u1, l.u)
        v0 = Math.min(v0, l.v)
        v1 = Math.max(v1, l.v)
      }
      const tol = SHELL_AUDIT_TOLERANCE
      // A thing that is round in plan (a crown, a trunk, a pole) is a disc,
      // not its bounding square: the builders ask the shells with a disc, so
      // a crown planted exactly clear of a building's corner still has the
      // corner of its bounding box inside it. Measured as a square it was a
      // fault nobody could see; measured as what it is, it is clear.
      const round = ROUND.test(geo.type)
      const ru = (u1 - u0) / 2
      const rv = (v1 - v0) / 2
      const cu = (u0 + u1) / 2
      const cv = (v0 + v1) / 2
      const rr = Math.max(0, Math.min(ru, rv) - tol)
      for (const b of s.boxes) {
        if (u1 - tol <= b.x0 || u0 + tol >= b.x1 || v1 - tol <= b.z0 || v0 + tol >= b.z1) continue
        if (yMax - tol <= s.oy + b.y0 || yMin + tol >= s.oy + b.y1) continue
        if (round) {
          const du = cu - Math.min(b.x1, Math.max(b.x0, cu))
          const dv = cv - Math.min(b.z1, Math.max(b.z0, cv))
          if (du * du + dv * dv >= rr * rr) continue
        }
        groups[group] = (groups[group] ?? 0) + 1
        total++
        if (samples.length < 24) {
          const f = (n: number) => n.toFixed(1)
          samples.push(`${group}@${s.id} u${f(u0)}…${f(u1)} v${f(v0)}…${f(v1)} y${f(yMin - s.oy)}…${f(yMax - s.oy)} in box u${f(b.x0)}…${f(b.x1)} v${f(b.z0)}…${f(b.z1)} y${f(b.y0)}…${f(b.y1)}`)
        }
        return
      }
    }
  }

  scene.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh || o.userData?.dynamic) return
    let group: unknown
    let landmark = false
    for (let p: THREE.Object3D | null = o; p; p = p.parent) {
      if (p.name === 'landmark-props') landmark = true
      if (group === undefined) group = p.userData?.semanticGroup
    }
    if (typeof group !== 'string') return
    const mesh = o as THREE.InstancedMesh
    if (landmark) {
      check('landmark-props', mesh.geometry, mesh.matrixWorld)
      return
    }
    if (OWNED.test(group) || !mesh.isInstancedMesh) return
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, inst)
      m.multiplyMatrices(mesh.matrixWorld, inst)
      check(group, mesh.geometry, m)
    }
  })
  let boxes = 0
  for (const s of shells.shells) boxes += s.boxes.length
  return { groups, samples, total, stations: shells.shells.length, boxes }
}

export function enforceShellClearance(report: ShellAuditReport, crashOnViolation: boolean, reportViolation: (message: string) => void = console.error): boolean {
  if (report.total === 0) return true
  const message = `shellAudit: ${report.total} piezas del mundo dentro de la carcasa de una estación: ${JSON.stringify(report.groups)} (${report.samples.join(', ')})`
  if (crashOnViolation) throw new Error(message)
  reportViolation(message)
  return false
}
