import { MathUtils, Vector3, type Layers, type Scene } from 'three'
import { trenchPortalOffset, type Track } from './Track.ts'
import { CAB_OFFSET, CONSIST_LEN } from './TrainConsist.ts'

const portal = trenchPortalOffset()
const lead = CONSIST_LEN / 2 + 11
const margin = lead + 7

/** A normal 36-unit orbit sees the *roof* of the tunnel. Ease into a
 * narrower tracking shot before either end of the orbit can enter it.
 * Do not change the player's yaw, pitch or camera mode. */
export function boreBlend(track: Track, t: number) {
  const outside = (Math.abs(t - track.trenchCenterFraction) - portal) * track.getLength()
  return 1 - MathUtils.smoothstep(outside, margin, margin + 66)
}

/** Only the fully constrained orbit can reach a portal. Until then both
 * the lens and the player are in open air. */
export function orbitProgress(track: Track, t: number, yaw: number) {
  return t + Math.sin(yaw) * lead / track.getLength()
}

// Keep the skyline, road, rail furniture and the blocks framing the far
// mouth. They are visible against the sky well before the driver emerges.
const OUTDOORS = /^(house-|platform-|woodland-|scrub|pine-|petal-|sakura-|canopy-|stationkit-)/

/** Sector and station LOD own .visible. Suppress only the default render
 * layer of outdoor batches that are completely hidden behind the lining.
 * The view comes back well before the first sight of Shinsekai's platform. */
export class TunnelCull {
  private readonly outdoor: Layers[] = []
  private closed = false

  constructor(scene: Scene) {
    scene.traverse(o => {
      if (o.layers.mask === 1 && OUTDOORS.test(o.userData.semanticGroup)) this.outdoor.push(o.layers)
    })
  }

  beforeRender(track: Track, cab: boolean, t: number) {
    const fromMiddle = (t - track.trenchCenterFraction) * track.getLength() + CAB_OFFSET
    const half = portal * track.getLength()
    const closed = cab && fromMiddle > 65 - half && fromMiddle < half - 150
    if (closed === this.closed) return
    this.closed = closed
    for (const layer of this.outdoor) {
      if (closed) layer.disable(0)
      else layer.enable(0)
    }
  }
}

/** The ends of this elongated orbit sit ahead of the cab / behind the
 * tail. At its waist the lens runs down the inspection walk. Sample the
 * track again at the actual lens, since a tangent chord can cross the roof
 * at the bottom of the dip. The look target is always on the consist. */
export class TunnelCamera {
  private readonly point = new Vector3()
  private readonly normal = new Vector3()

  blend(track: Track, t: number, yaw: number, pitch: number, eye: Vector3, aim: Vector3) {
    const mix = boreBlend(track, t)
    if (mix === 0) return
    const along = Math.sin(yaw) * lead
    const at = orbitProgress(track, t, yaw)
    const n = track.tangentAt(at, this.normal)
    n.set(n.z, 0, -n.x).normalize()
    const across = MathUtils.clamp(13 * Math.cos(yaw), -4.12, 4.12)
    track.pointAt(at, this.point).addScaledVector(n, across)
    this.point.y += 3.08 + 1.65 * pitch
    eye.lerp(this.point, mix)
    // Keep an oblique angle as the driver drags past the broadside.
    const target = MathUtils.clamp(along * .9 - 6, -CAB_OFFSET, CAB_OFFSET)
    track.pointAt(t + target / track.getLength(), this.point)
    this.point.y += 2.67
    aim.lerp(this.point, mix)
  }
}
