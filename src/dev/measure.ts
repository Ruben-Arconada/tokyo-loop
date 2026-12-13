import type * as THREE from 'three'
import { GpuTimer, type GpuTiming } from './gpuTimer'
import { collectTextures, summariseInventory, type TextureInventory, type TextureLike } from './textureInventory'

// ————————————————————————————————————————————————————————————————
// `__measure()`: what the frame on screen costs, by instruments that can
// tell the parts apart.
//
// The cost table of the release candidate has columns the game could not
// fill before this:
//
//  · the SHADOW pass, on its own. `renderer.info.render` adds the shadow
//    pass and the main pass into one pair of numbers, so "187k triangles of
//    shadow" was always an estimate read off the code. Here it is measured BY
//    DIFFERENCE: the same frame drawn with the sun forced to cast and forced
//    not to, and the two subtracted. Whatever is left is exactly the pass.
//  · textures in bytes rather than as a count (textureInventory.ts).
//  · GPU milliseconds, from a timer query, where the browser offers one
//    (gpuTimer.ts) — `null` where it does not.
//
// It measures the pose as it stands and puts everything back. It does not
// step the simulation: every render here is the same instant drawn again.
// ————————————————————————————————————————————————————————————————

export interface MeasureDeps {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.Camera
  /** The one light whose shadow pass exists — DayNightCycle's sun. */
  sunLight: THREE.DirectionalLight
  /** Whatever identifies the pose; copied into the report so a row of the table says what it is a row OF. */
  describe: () => Record<string, unknown>
}

export interface MeasureReport {
  context: Record<string, unknown>
  viewport: { cssWidth: number; cssHeight: number; pixelRatio: number; bufferWidth: number; bufferHeight: number }
  /** The frame as the game would draw it right now — shadow pass included if, and only if, the sun is casting. */
  draws: number
  triangles: number
  lines: number
  points: number
  shadow: {
    /** Whether the pass runs in this pose as shipped. At night or under a closed sky it does not, and the frame above pays nothing for it. */
    active: boolean
    /** `renderer.shadowMap.enabled` — when a quality tier turns the map off, forcing the light on draws nothing and the difference below is honestly 0. */
    mapEnabled: boolean
    /** What the pass costs HERE when it runs: forced on minus forced off. */
    draws: number
    triangles: number
    forcedOn: { draws: number; triangles: number }
    forcedOff: { draws: number; triangles: number }
  }
  /** Programs linked once this pose had been drawn as shipped, before this tool forced anything. */
  programs: number
  /**
   * Programs after the forced on/off pair. Toggling a shadow-casting light
   * changes the lighting signature, so three links the other variant of every
   * lit material — the difference from `programs` is this instrument's own
   * footprint, not the game's. Take `programs` for the table.
   */
  programsAfterForcing: number
  geometries: number
  textures: number
  textureInventory: Omit<TextureInventory, 'entries'> & { top: TextureInventory['entries'] }
  /**
   * GPU time of the frame as shipped: the FASTEST of the timed samples, for
   * the reasons set out in gpuTimer.ts. Null where
   * EXT_disjoint_timer_query_webgl2 is missing or gave nothing. Indicative —
   * compare two builds in the same sitting, not against a number from another day.
   */
  gpuMs: number | null
  gpu: GpuTiming | null
  gpuTimerAvailable: boolean
  /** Median CPU time blocked inside renderer.render() over the same frames — the number the PerfLog calls renderMs. */
  cpuRenderMs: number
}

export interface MeasureOptions {
  /** Timed GPU samples (see gpuTimer.ts). Default 15. */
  samples?: number
  /** How many of the largest textures to list. Default 12. */
  top?: number
}

interface FrameCost {
  draws: number
  triangles: number
  lines: number
  points: number
}

function drawOnce(deps: MeasureDeps): FrameCost {
  // A renderer that only refreshes its shadow map on demand must refresh it
  // for a measurement of the shadow map. Harmless while autoUpdate is on.
  deps.renderer.shadowMap.needsUpdate = true
  deps.renderer.render(deps.scene, deps.camera)
  const r = deps.renderer.info.render
  return { draws: r.calls, triangles: r.triangles, lines: r.lines, points: r.points }
}

const median = (values: number[]) => {
  const s = values.slice().sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

/** The scene's textures in bytes, with upload state read from three's own bookkeeping (the same test TextureUploadWatch uses). */
export function textureInventoryOf(renderer: THREE.WebGLRenderer, scene: THREE.Scene): TextureInventory {
  const props = (renderer as unknown as { properties?: { get(o: object): { __webglTexture?: unknown } } }).properties
  return summariseInventory(
    collectTextures(scene as unknown as Parameters<typeof collectTextures>[0], (tex: TextureLike) => !!props?.get(tex)?.__webglTexture),
  )
}

export async function measureFrame(deps: MeasureDeps, opts: MeasureOptions = {}): Promise<MeasureReport> {
  const { renderer, sunLight } = deps
  const gl = renderer.getContext()
  const samples = opts.samples ?? 15

  // 1 · As shipped. Drawn twice, and read after the second: the first draw of
  // a pose may link programs or upload textures, and three keys the shadow
  // pass's depth programs off the PREVIOUS frame's light state — so after a
  // change of lighting the program count only settles one frame later. The
  // draw and triangle counts are the same either way.
  drawOnce(deps)
  const shipped = drawOnce(deps)
  const programs = renderer.info.programs?.length ?? 0
  const active = renderer.shadowMap.enabled && sunLight.visible && sunLight.castShadow

  // 2 · The shadow pass, by difference. `castShadow` is the game's own switch
  // (DayNightCycle flips it at dusk and under cloud), so forcing it both ways
  // exercises two states the game really has.
  const wasCasting = sunLight.castShadow
  let forcedOn: FrameCost
  let forcedOff: FrameCost
  try {
    sunLight.castShadow = true
    drawOnce(deps)
    forcedOn = drawOnce(deps)
    sunLight.castShadow = false
    drawOnce(deps)
    forcedOff = drawOnce(deps)
  } finally {
    sunLight.castShadow = wasCasting
  }
  const programsAfterForcing = renderer.info.programs?.length ?? 0
  // Back to the pose as it was, so what is on the canvas — and what the timer
  // measures next — is the shipped frame and not the last experiment.
  drawOnce(deps)

  // 3 · Textures.
  const { entries, ...totals } = textureInventoryOf(renderer, deps.scene)

  // 4 · Time. CPU around the call, GPU around the same commands.
  const cpu: number[] = []
  const timed = () => {
    const t0 = performance.now()
    drawOnce(deps)
    cpu.push(performance.now() - t0)
  }
  const timer = GpuTimer.create(gl)
  let gpu: GpuTiming | null = null
  if (timer) gpu = await timer.measure(timed, { samples })
  else for (let i = 0; i < samples; i++) timed()

  const canvas = renderer.domElement
  const report: MeasureReport = {
    context: deps.describe(),
    viewport: {
      cssWidth: canvas.clientWidth,
      cssHeight: canvas.clientHeight,
      pixelRatio: renderer.getPixelRatio(),
      bufferWidth: gl.drawingBufferWidth,
      bufferHeight: gl.drawingBufferHeight,
    },
    draws: shipped.draws,
    triangles: shipped.triangles,
    lines: shipped.lines,
    points: shipped.points,
    shadow: {
      active,
      mapEnabled: renderer.shadowMap.enabled,
      draws: forcedOn.draws - forcedOff.draws,
      triangles: forcedOn.triangles - forcedOff.triangles,
      forcedOn: { draws: forcedOn.draws, triangles: forcedOn.triangles },
      forcedOff: { draws: forcedOff.draws, triangles: forcedOff.triangles },
    },
    programs,
    programsAfterForcing,
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
    textureInventory: { ...totals, top: entries.slice(0, opts.top ?? 12) },
    gpuMs: gpu ? gpu.ms : null,
    gpu,
    gpuTimerAvailable: !!timer,
    cpuRenderMs: Math.round(median(cpu) * 1000) / 1000,
  }
  // Same reason as data-render-info: an automation tab in an isolated world
  // cannot call this function's caller, but it can read an attribute.
  document.documentElement.dataset.measure = JSON.stringify(report)
  return report
}
