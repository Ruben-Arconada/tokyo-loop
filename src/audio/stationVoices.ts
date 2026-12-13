import type { StationDef } from '../data/stations.ts'
import type { Locale } from '../i18n/index.ts'
import { readEnumPref, writePref } from '../storage.ts'
import { takes } from './announcements/takes.ts'

export const VOICE_MODES = ['auto', 'ja', 'es', 'en', 'off'] as const
export type VoiceMode = typeof VOICE_MODES[number]
type Language = Exclude<VoiceMode, 'auto'>
type Station = Pick<StationDef, 'placeId' | 'doorSide'>
type Pack = keyof typeof takes
type Take = readonly [number, number]
export interface Line {
  pack: Pack
  take: Take
  pause: number
}

const PREF = 'yamanote-announcements'
let mode = readEnumPref(PREF, VOICE_MODES, 'auto')
export function getVoiceMode() { return mode }
export function setVoiceMode(next: VoiceMode) {
  if (!VOICE_MODES.includes(next)) return
  mode = next
  writePref(PREF, mode)
}
export function voiceLanguage(choice: VoiceMode, locale: Locale): Language {
  return choice === 'auto' ? locale : choice
}

// Site IDs are tied to the geometry. Only placeId follows the name currently
// printed on the platform. The opening side always belongs to the site.
export function linesFor(kind: string, stop: Station, language: Language): Line[] {
  if (language === 'off') return []
  const pack = stop.placeId
  const names = takes[pack]
  const common = takes.common
  const lines: Line[] = []
  const add = (pack: Pack, take: Take, pause = 0) => lines.push({ pack, take, pause })
  if (kind === 'depart') {
    add(pack, names.jaNext)
    if (language !== 'ja') add(pack, names[`${language}Next`], 0.32)
  } else if (kind === 'arriving') {
    const side = stop.doorSide === 'left' ? 'Left' : 'Right'
    add(pack, names.jaArrive)
    add('common', common[`ja${side}`], 0.16)
    if (language !== 'ja') add('common', common[`${language}${side}`], 0.32)
  } else if (kind === 'manualClose') {
    // At the button the leaves are already moving. The 1.28 s call fits
    // their 1.4 s travel even when a bilingual PA is selected.
    add('common', common.jaManual)
  } else if (kind === 'closing') {
    add('common', common.jaClosing)
    if (language !== 'ja') add('common', common[`${language}Closing`], 0.24)
  }
  return lines
}

// Lazy JS modules keep recorded audio outside the entry chunk, but inside
// both offline copies, without an extra fetch scheme in the iOS web view.
const assets = import.meta.env?.MODE
  ? import.meta.glob<string>('./announcements/*.mp3', { query: '?inline', import: 'default' })
  : {}

async function loadPack(ctx: AudioContext, name: Pack): Promise<AudioBuffer> {
  const data = await assets['./announcements/' + name + '.mp3']()
  const binary = atob(data.slice(data.indexOf(',') + 1))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i)
  return ctx.decodeAudioData(bytes.buffer)
}

export class StationVoices {
  private buffers = new Map<Pack, AudioBuffer>()
  private pending = new Set<Pack>()
  private wanted = new Set<Pack>()
  private sources = new Set<AudioBufferSourceNode>()
  private language: Language = 'off'
  private readonly load: typeof loadPack

  constructor(loader = loadPack) { this.load = loader }

  /** At most two destinations and the shared door announcements stay in PCM. */
  prepare(ctx: AudioContext, choice: Language, current: Station, next: Station) {
    if (this.language !== choice) this.stop()
    this.language = choice
    this.wanted.clear()
    if (choice !== 'off') {
      this.wanted.add(current.placeId)
      this.wanted.add('common')
      this.wanted.add(next.placeId)
    }
    for (const name of this.buffers.keys()) if (!this.wanted.has(name)) this.buffers.delete(name)
    for (const name of this.wanted) {
      if (this.pending.has(name) || this.buffers.has(name)) continue
      this.pending.add(name)
      void this.load(ctx, name).then(buffer => {
        if (this.wanted.has(name)) this.buffers.set(name, buffer)
      }).catch(() => {
        // Keep the chimes. A failed download or decode is retried at the next stop.
      }).finally(() => this.pending.delete(name))
    }
  }

  stop() {
    for (const source of this.sources) {
      source.onended = null
      try { source.stop() } catch { /* a source may already have ended */ }
      source.disconnect()
    }
    this.sources.clear()
  }

  /** If the station has not decoded in time, keep the chime instead of
   * playing a late name or giving the driver only half a message. */
  play(ctx: AudioContext, output: AudioNode, kind: string, stop: Station, when: number): number {
    const lines = linesFor(kind, stop, this.language)
    if (!lines.length || lines.some(l => !this.buffers.has(l.pack))) return 0
    const level = ctx.createGain()
    // The warning is sent to the more distant platform speaker.
    level.gain.value = kind === 'closing' || kind === 'manualClose' ? 0.89 : 0.60
    level.connect(output)
    let t = when
    try {
      for (const { pack, take: [offset, length], pause } of lines) {
        const source = ctx.createBufferSource()
        source.buffer = this.buffers.get(pack)!
        source.connect(level)
        this.sources.add(source)
        source.onended = () => { this.sources.delete(source); source.disconnect() }
        t += pause
        source.start(t, offset / 24000, length / 24000)
        t += length / 24000
      }
    } catch {
      this.stop()
      return 0
    }
    return t - when
  }
}
