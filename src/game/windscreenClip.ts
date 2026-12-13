import { Matrix4, Vector4, type Camera } from 'three'
import type { CabRoom } from './cabBake.ts'

// Clip against the near plane and viewport BEFORE dividing by w. Looking
// sideways puts two corners behind the eye. Projecting those as ordinary
// points wraps the opposite jamb across the instruments.
const planes = [
  new Vector4(0, 0, 1, 1),
  new Vector4(1, 0, 0, 1), new Vector4(-1, 0, 0, 1),
  new Vector4(0, 1, 0, 1), new Vector4(0, -1, 0, 1),
]
// Clipping a convex quad can add at most one vertex per plane.
const polygon = () => Array.from({ length: 4 + planes.length }, () => new Vector4())

/** Reused by the cab camera. Bounds are for clearing and spawning only. */
export class WindscreenClip {
  x0 = Infinity
  x1 = -Infinity
  y0 = Infinity
  y1 = -Infinity
  count = 0
  points = polygon()
  private scratch = polygon()
  private readonly matrix = new Matrix4()
  /** View to cab coordinates, with the two side walls at ±1 and the nose at +1. */
  readonly cabFromView = new Matrix4()

  project(camera: Camera, rig: Matrix4, room: CabRoom, pane: CabRoom['windscreen']) {
    const m = this.matrix.multiplyMatrices(camera.matrixWorldInverse, rig)
    this.cabFromView.copy(m).invert()
    const e = this.cabFromView.elements
    for (let i = 0; i < 16; i += 4) {
      e[i] /= room.halfW
      e[i + 2] /= room.screenZ
    }
    m.premultiply(camera.projectionMatrix)
    const { halfW, bottom, top, z } = pane
    this.points[0].set(-halfW, bottom, z, 1).applyMatrix4(m)
    this.points[1].set(halfW, bottom, z, 1).applyMatrix4(m)
    this.points[2].set(halfW, top, z, 1).applyMatrix4(m)
    this.points[3].set(-halfW, top, z, 1).applyMatrix4(m)
    this.count = 4
    for (let i = 0; i < planes.length && this.count; i++) this.clip(planes[i])
    if (this.count < 3) {
      this.count = 0
      this.x0 = this.y0 = this.x1 = this.y1 = 0
      return
    }
    this.x0 = this.y0 = Infinity
    this.x1 = this.y1 = -Infinity
    for (let i = 0; i < this.count; i++) {
      const p = this.points[i]
      p.divideScalar(p.w)
      this.x0 = Math.min(this.x0, p.x)
      this.y0 = Math.min(this.y0, p.y)
      this.x1 = Math.max(this.x1, p.x)
      this.y1 = Math.max(this.y1, p.y)
    }
  }

  private clip(plane: Vector4) {
    const src = this.points
    const dest = this.scratch
    let a = src[this.count - 1]
    let da = a.dot(plane)
    let n = 0
    for (let i = 0; i < this.count; i++) {
      const b = src[i]
      const db = b.dot(plane)
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) dest[n++].lerpVectors(a, b, da / (da - db))
      if (db >= 0) dest[n++].copy(b)
      a = b
      da = db
    }
    this.count = n
    this.points = dest
    this.scratch = src
  }

  /** Both the flare and the full footprint of every drop use this same path. */
  clipCanvas(ctx: CanvasRenderingContext2D, width: number, height: number) {
    ctx.beginPath()
    for (let i = 0; i < this.count; i++) {
      const p = this.points[i]
      const x = (1 + p.x) * width * 0.5
      const y = (1 - p.y) * height * 0.5
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.closePath()
    ctx.clip()
  }
}
