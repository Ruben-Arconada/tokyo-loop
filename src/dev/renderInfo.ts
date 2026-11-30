import type { WebGLRenderer } from 'three'

// ————————————————————————————————————————————————————————————————
// `data-render-info`: the last frame's renderer counters, readable from the
// DOM.
//
// Browser automation often runs in an isolated JS world where `window.__game`
// is not reachable, so auditors read the frame's real cost from an attribute.
// It lives in one function because TWO things write it now: the game's own
// loop (twice a second, in dev) and the capture harness, which stops that
// loop and draws frames by hand — without a shared writer a harness frame
// would leave the attribute describing whatever the loop last drew.
//
// Only ever called behind `import.meta.env.DEV`, so the production bundle
// carries neither the call nor this module.
// ————————————————————————————————————————————————————————————————

export interface RenderInfoState {
  station: number
  camera: string
  /** Whether the sun was actually casting for this frame — the same meaning PerfSample.shadowPass has. */
  shadowPass: boolean
}

export interface RenderInfoSnapshot extends RenderInfoState {
  draws: number
  triangles: number
  lines: number
  points: number
  /**
   * Cumulative, not per frame: shader programs linked so far, and the
   * geometries and textures the renderer currently holds. The per-frame
   * counters above say what a frame cost; these say what it took to be ABLE
   * to draw it — a pose that links six new programs paid for them once, in a
   * stall no draw count shows.
   */
  programs: number
  geometries: number
  textures: number
}

/** Counters for the frame `renderer` drew LAST: `info.render` resets at the start of every render call. */
export function renderInfoSnapshot(renderer: WebGLRenderer, state: RenderInfoState): RenderInfoSnapshot {
  const frame = renderer.info.render
  return {
    station: state.station,
    camera: state.camera,
    draws: frame.calls,
    triangles: frame.triangles,
    lines: frame.lines,
    points: frame.points,
    shadowPass: state.shadowPass,
    programs: renderer.info.programs?.length ?? 0,
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
  }
}

export function writeRenderInfo(renderer: WebGLRenderer, state: RenderInfoState): RenderInfoSnapshot {
  const snapshot = renderInfoSnapshot(renderer, state)
  document.documentElement.dataset.renderInfo = JSON.stringify(snapshot)
  return snapshot
}
