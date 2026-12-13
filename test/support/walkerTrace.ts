import * as THREE from 'three'

// ————————————————————————————————————————————————————————————————
// A trace of the platform's walkers — the riders getting off
// (beginAlighting) and the files walking to the doors (releaseQueue) — stop
// after stop at every station, with the real Passengers class and seeded
// dice. Per stop: a hash of the instance buffers (aOffset, aData, aMisc)
// chained over every frame, how many dice were rolled, and who boarded.
//
// It imports nothing of the code under test: the caller hands it a built
// Passengers. So the SAME file, copied into an export of the published tree,
// writes the fixture (test/fixtures/walkers-ef4ec89.ts) that
// test/walkAroundFuse.test.ts holds today's tree to with `?walkaround=off`.
// ————————————————————————————————————————————————————————————————

/** What the trace reads off the class (private fields, read where the code reads them). */
export interface TraceInside {
  slots: { state: string; station: number }[]
  aData: THREE.InstancedBufferAttribute
  aOffset: THREE.InstancedBufferAttribute
  aMisc: THREE.InstancedBufferAttribute
  frames: { side: number; matrix: THREE.Matrix4 }[]
}

export interface TracePassengers {
  update(dt: number, nightFactor: number, ctx: Record<string, unknown>): void
  beginAlighting(station: number, alighting?: number): void
  releaseQueue(station: number, seconds: number): void
  endBoarding(): void
  setWaitingCounts(counts: Float64Array): void
}

export interface StopTrace {
  station: number
  stop: number
  /** FNV-1a over the three buffers' bytes, chained frame after frame. */
  hash: string
  /** Math.random calls during the stop. */
  dice: number
  /** The station's places (0…17) boarded at the end of the stop. */
  boarded: number[]
}

/** The doors' seconds per stop, in turn: short enough that only part of the file makes the line, and a whole stop. */
export const TRACE_SECONDS = [0.7, 0.8, 2, 16] as const
export const TRACE_STOPS = TRACE_SECONDS.length

function mulberry(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function fnv(h: number, bytes: Uint8Array): number {
  for (let k = 0; k < bytes.length; k++) h = Math.imul(h ^ bytes[k], 16777619) >>> 0
  return h
}

/**
 * Builds a Passengers with `make` (seeded: the places' jitter is dice too)
 * and walks TRACE_STOPS stops at each of `stations`. `camera` is aimed at the
 * platform as the CCTV would be; `stations` count is the caller's.
 */
export function traceWalkers(
  seed: number,
  stations: readonly number[],
  camera: THREE.PerspectiveCamera,
  make: () => { p: TracePassengers; inside: TraceInside },
  ctxFor: (s: number, over: Record<string, unknown>) => Record<string, unknown>,
  stationCount: number,
  platformTop: number,
): StopTrace[] {
  const random = Math.random
  const rng = mulberry(seed)
  let dice = 0
  Math.random = () => {
    dice++
    return rng()
  }
  try {
    const { p, inside } = make()
    const out: StopTrace[] = []
    const views = [inside.aOffset, inside.aData, inside.aMisc].map((a) => {
      const arr = a.array as Float32Array
      return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength)
    })
    for (const s of stations) {
      const fr = inside.frames[s]
      camera.position.copy(new THREE.Vector3(0, platformTop + 2.4, -45).applyMatrix4(fr.matrix))
      camera.lookAt(new THREE.Vector3(fr.side * 4, platformTop + 1, 0).applyMatrix4(fr.matrix))
      camera.updateMatrixWorld()
      for (const [stop, seconds] of TRACE_SECONDS.entries()) {
        const d0 = dice
        let h = 2166136261
        // Away (the train two stations on) long enough for the boarded places to restock, then at the stop.
        for (let f = 0; f < 20; f++) p.update(0.1, 0, ctxFor((s + 2) % stationCount, {}))
        for (const v of views) h = fnv(h, v)
        p.setWaitingCounts(new Float64Array(stationCount).fill(200))
        const frame = (doorsOpen: number) => {
          p.update(0.1, 0, ctxFor(s, { distanceToTarget: 0, stopped: true, speed01: 0, doorsOpen }))
          for (const v of views) h = fnv(h, v)
        }
        for (let f = 0; f < 20; f++) frame(0)
        p.beginAlighting(s, 3 + ((s + stop) % 8))
        for (let f = 0; f < 25; f++) frame(1)
        p.releaseQueue(s, seconds)
        for (let f = 0; f < Math.round(seconds * 10); f++) frame(1)
        p.endBoarding()
        for (let f = 0; f < 10; f++) frame(0)
        const boarded: number[] = []
        for (const [i, sl] of inside.slots.entries()) if (sl.state === 'boarded' && sl.station === s) boarded.push(i - s * 18)
        out.push({ station: s, stop, hash: h.toString(16).padStart(8, '0'), dice: dice - d0, boarded })
      }
    }
    return out
  } finally {
    Math.random = random
  }
}
