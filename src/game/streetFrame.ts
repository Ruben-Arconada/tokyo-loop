// Explicit `.ts` imports: test/doubleFields.test.ts loads this under node's own runner (a child with V8's natives).
import type * as THREE from 'three'
import type { StreetFrame } from './streetLife.ts'
import { doubleFields } from './doubleFields.ts'

/**
 * The street frame's numbers (Passengers.streetFrame): doubles from birth (doubleFields). The bustle, the urbanity
 * and the night stay whole for whole drives and turn fractional mid-drive, which would rewrite the frame's map then
 * (the Nagoya 8:00 storm, doubleFields.ts). test/doubleFields.test.ts writes a fraction into each of these.
 */
export const STREET_FRAME_NUMBERS = ['dt', 'eyeT', 'urbanity', 'rightX', 'rightZ', 'fwdX', 'fwdZ', 'night', 'hour', 'bustle'] as const

/**
 * Passengers' one street frame, made once and mutated every frame (0 allocations per frame). `bustle` is born here
 * (0) for the same reason as the doubles: updateStreet writes it every frame before the street reads it.
 */
export function newStreetFrame(eye: THREE.Vector3, frustum: THREE.Frustum | null): StreetFrame {
  return doubleFields<StreetFrame>(
    { dt: 0, eye, eyeT: 0, urbanity: 0, frustum, rightX: 1, rightZ: 0, fwdX: 0, fwdZ: 1, night: 0, hour: 12, bustle: 0 },
    STREET_FRAME_NUMBERS,
  )
}
