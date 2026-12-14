import { Box3, BufferAttribute, DynamicDrawUsage, Frustum, Matrix4, Vector3, type BufferGeometry, type Camera } from 'three'

/**
 * The rails, wire, bed and front gardens used to cost a full lap in every
 * camera. Partition their triangles once into map cells. A bend or an orbit
 * can put several disconnected stretches in view at once. Test the actual
 * bounds of every cell, never an assumed interval around the driver.
 *
 * Only the index prefix changes, and only on a visibility change. The buffers
 * used by seasons, occupancy and materials keep their original order. One
 * submission per surface even at the seam. For static, opaque, world-space
 * meshes without a shadow pass only.
 */
interface Cell<T = Uint16Array | Uint32Array> {
  box: Box3
  ids: T
  shown: boolean
}

export class RouteVisibility {
  private readonly surfaces: { geometry: BufferGeometry; cells: Cell[]; index: BufferAttribute }[] = []
  private readonly frustum = new Frustum()
  private readonly vp = new Matrix4()

  add(geometry: BufferGeometry) {
    const pos = geometry.getAttribute('position')
    const original = geometry.index
    const n = original?.count ?? pos.count
    const grid = new Map<string, Cell<number[]>>()
    const v = new Vector3()
    for (let t = 0; t < n; t += 3) {
      const a = original ? original.getX(t) : t
      const b = original ? original.getX(t + 1) : t + 1
      const c = original ? original.getX(t + 2) : t + 2
      v.fromBufferAttribute(pos, a)
      const key = Math.floor(v.x / 280) + ',' + Math.floor(v.z / 280)
      let cell = grid.get(key)
      if (!cell) {
        cell = { box: new Box3(), ids: [], shown: true }
        grid.set(key, cell)
      }
      cell.ids.push(a, b, c)
      cell.box.expandByPoint(v)
      cell.box.expandByPoint(v.fromBufferAttribute(pos, b))
      cell.box.expandByPoint(v.fromBufferAttribute(pos, c))
    }
    const index = original ?? new BufferAttribute(new (pos.count < 65535 ? Uint16Array : Uint32Array)(n), 1)
    if (!original) {
      for (let i = 0; i < n; i++) index.setX(i, i)
      geometry.setIndex(index)
    }
    index.setUsage(DynamicDrawUsage)
    const Ids = pos.count < 65535 ? Uint16Array : Uint32Array
    const cells = Array.from(grid.values(), ({ box, ids, shown }) => ({ box, ids: new Ids(ids), shown }))
    this.surfaces.push({ geometry, index, cells })
  }

  beforeRender(camera: Camera, fogFar: number) {
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.vp)
    // Depth is measured along the view axis. Never cut the visible corners of
    // a wide windscreen or a sideways view by using a radial distance.
    if (Number.isFinite(fogFar) && fogFar > 0) {
      const plane = this.frustum.planes[4]
      const view = camera.matrixWorldInverse.elements
      plane.normal.set(view[2], view[6], view[10])
      plane.constant = fogFar * 1.08 + view[14]
    }
    for (const { geometry, cells, index } of this.surfaces) {
      let changed = false
      for (const cell of cells) {
        const shown = this.frustum.intersectsBox(cell.box)
        if (shown !== cell.shown) {
          changed = true
          cell.shown = shown
        }
      }
      if (!changed) continue
      let length = 0
      for (const cell of cells) if (cell.shown) {
        index.array.set(cell.ids, length)
        length += cell.ids.length
      }
      geometry.setDrawRange(0, length)
      index.clearUpdateRanges()
      if (length) {
        index.addUpdateRange(0, length)
        index.needsUpdate = true
      }
    }
  }
}
