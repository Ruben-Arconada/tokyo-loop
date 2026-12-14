// Renders every station jingle in a MUTED headless Chrome and measures the buffer (dev only; nothing beyond the repo's own vite).
//
//   node scripts/audio/measure-jingles.mjs <chromePort> [--calibrate] [--write] [--out file.json] [--strict]
//
// Nobody who works on the jingles can hear them — silence is a house rule, and
// an agent has no ears anyway. So the synth that the game uses
// (src/audio/jingleSynth.ts, bundled here as it is) is played into an
// OfflineAudioContext, which makes no sound at all, and what comes out is
// measured: loudness (ITU-R BS.1770 K-weighting, gated), peak, where the
// energy sits, how long it rings, how long the pass takes to build.
//
//   (no flag)     measure with the levels in src/audio/jingleVoices.ts and print the table
//   --calibrate   work out the level of every instrument so that each jingle leaves as loud as the
//                 melody the published game plays (the bell at 0.4), and print the levels
//   --write       with --calibrate: write those levels into jingleVoices.ts
//   --out         also save the whole report as JSON (the evidence docs/JINGLES.md quotes)
//   --strict      exit 1 if a jingle is outside the loudness window or over the peak ceiling
//
// env  CHROME_BIN=/path/to/chrome
//
// What this does NOT tell you: whether a tune is any good, or what a phone
// speaker does to it. It tells you nothing clips, nothing is inaudible, and no
// station is louder than its neighbour.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const args = process.argv.slice(2)
const port = args.find((a) => /^\d+$/.test(a))
const flag = (name) => args.includes(name)
const outFile = args.includes('--out') ? args[args.indexOf('--out') + 1] : null
if (!port) {
  console.error('usage: node scripts/audio/measure-jingles.mjs <chromePort> [--calibrate] [--write] [--out file.json] [--strict]')
  process.exit(2)
}
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
// The published bell predates the new stations. Re-render those same thirty
// ids each time to calibrate the expanded line against the original baseline.
const legacyIds = JSON.parse(readFileSync(`${root}/docs/rc/rc-0.2.4/jingles-render.json`, 'utf8')).legacy.map(row => row.station)
const VOICES_FILE = `${root}/src/audio/jingleVoices.ts`

/** The level the game plays a jingle at (JINGLE_VOLUME) and the legacy bell melody at. */
const VOLUME = 0.4
/** How far from the reference a jingle may sit, in LU. One LU is about the smallest step a listener notices between two programmes. */
const WINDOW_LU = 1.5
/** The most a whole jingle may peak at before the master (0.85). The published bell melody peaks at 0.79. */
const PEAK_CEILING = 0.9
/** The most one instrument may peak at, alone, at the level of a lead. */
const SOLO_CEILING = 0.75

// ——— the synth, bundled exactly as the game ships it (through the repo's own vite, in memory) ———
const ENTRY = 'virtual:measure-entry'
const src = (file) => JSON.stringify(`${root}/src/${file}`)
const built = await build({
  root,
  configFile: false,
  publicDir: false,
  logLevel: 'silent',
  plugins: [
    {
      name: 'measure-entry',
      // Library mode hands the entry over already joined to `root` (`<root>/virtual:measure-entry`), so the bare name never arrives.
      resolveId: (id) => (id === ENTRY || id.endsWith(`/${ENTRY}`) ? `\0${ENTRY}` : null),
      load: (id) =>
        id === `\0${ENTRY}`
          ? `export { scheduleJingle } from ${src('audio/jingleSynth.ts')}
             export { JINGLE_VOICES, VOICE_IDS, describeVoice } from ${src('audio/jingleVoices.ts')}
             export { STATION_JINGLE_DEFS, stationJingle, leadOf } from ${src('data/jingles.ts')}
             export { getStationMelody } from ${src('data/melodies.ts')}`
          : null,
    },
  ],
  build: { write: false, minify: false, lib: { entry: ENTRY, name: 'JL', formats: ['iife'], fileName: () => 'jl.js' } },
})
const synthCode = (Array.isArray(built) ? built : [built]).flatMap((b) => b.output).find((file) => file.type === 'chunk').code

// ——— what the report is a measurement OF ———
// The fingerprint covers the scores (and how they compile: role defaults, swing,
// tuning), every recipe and level, the synth, and both copies of the reference
// bell — the engine's and the transcription below. test/jingleLevels.test.ts
// works out the same number from the same texts, so changing any of them without
// measuring again fails `npm test`. A comment counts too: cheap to re-measure, and
// never wrong.
//
// TEXTS, not what the browser compiled from them: a timeline's frequencies come
// out of `**`, and two JavaScript engines may round it one unit in the last place
// apart — the Chrome that measures and the node that tests disagreed on 158 notes.
// A hash of floats would fail on every machine but the one that rendered.
const region = (file, tag) => {
  const text = readFileSync(`${root}/${file}`, 'utf8')
  const parts = text.split(`// <${tag}>`)
  if (parts.length !== 2 || parts[1].split(`// </${tag}>`).length !== 2) throw new Error(`${file}: the <${tag}> markers must appear exactly once`)
  return parts[1].split(`// </${tag}>`)[0]
}
/** Read when the report is written, after any `--write`: the levels in the file are then the ones the table measured. */
const fingerprintText = () =>
  [
    readFileSync(`${root}/src/data/jingles.ts`, 'utf8'),
    readFileSync(`${root}/src/audio/jingleVoices.ts`, 'utf8'),
    readFileSync(`${root}/src/audio/jingleSynth.ts`, 'utf8'),
    region('src/audio/AudioEngine.ts', 'reference-bell'),
    region('scripts/audio/measure-jingles.mjs', 'reference-bell'),
  ].join('\n')
const fnv = (text) => {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}
// Fails before minutes of rendering, not after, if a marker has gone missing.
fingerprintText()

// ——— what runs in the page ———
async function measureInPage(opts) {
  const SR = 48000
  const LEAD = 0.05
  /** Room for the longest ring (the temple bell, five seconds) after the last written note. */
  const PAD = 6.5
  const { scheduleJingle, JINGLE_VOICES, VOICE_IDS, describeVoice, STATION_JINGLE_DEFS, stationJingle, leadOf, getStationMelody } = window.JL
  const stations = Object.keys(STATION_JINGLE_DEFS)
  const jingles = stations.map((id) => stationJingle(id))
  const round = (n, d = 2) => (Number.isFinite(n) ? Math.round(n * 10 ** d) / 10 ** d : null)
  // The very first pass a page builds pays for compiling the synth and making the noise: the number a
  // player's first stop sees. Timed before anything else has run, on the heaviest score.
  const heaviest = jingles.reduce((a, b) => (b.parts.reduce((n, p) => n + p.notes.length, 0) > a.parts.reduce((n, p) => n + p.notes.length, 0) ? b : a))
  const firstCtx = new OfflineAudioContext(2, SR, SR)
  const firstAt = performance.now()
  scheduleJingle(firstCtx, { dry: firstCtx.destination }, heaviest, LEAD, opts.volume)
  const firstCallMs = performance.now() - firstAt

  async function render(seconds, build) {
    const ctx = new OfflineAudioContext(2, Math.ceil(seconds * SR), SR)
    build(ctx)
    const buffer = await ctx.startRendering()
    return [buffer.getChannelData(0), buffer.getChannelData(1)]
  }
  const renderJingle = (jingle) => render(LEAD + jingle.duration + PAD, (ctx) => scheduleJingle(ctx, { dry: ctx.destination }, jingle, LEAD, opts.volume))
  /** One part alone, centred, at a level of its own choosing — how loud the INSTRUMENT is on the notes it actually plays. */
  const renderPart = (jingle, index, gain) =>
    render(LEAD + jingle.duration + PAD, (ctx) => scheduleJingle(ctx, { dry: ctx.destination }, { ...jingle, parts: [{ ...jingle.parts[index], gain, pan: 0 }] }, LEAD, opts.volume))

  // <reference-bell> The melody the published game plays: AudioEngine.pluck('bell'), transcribed. It is the
  // reference every level is set against, so it is rendered by the same means and not taken from a constant.
  // Its dry path only, as the jingles below are measured dry.
  function pluckBell(ctx, freq, startTime, duration, volume) {
    const attack = 0.008
    const release = Math.max(duration * 0.9, 0.15)
    const stopAt = startTime + attack + release + 0.1
    const envelope = (peak, rel) => {
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, startTime)
      g.gain.linearRampToValueAtTime(peak, startTime + attack)
      g.gain.exponentialRampToValueAtTime(0.0001, startTime + attack + rel)
      g.connect(ctx.destination)
      return g
    }
    const fundamental = envelope(volume, release)
    for (const detune of [-6, 6]) {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = freq
      osc.detune.value = detune
      const panner = ctx.createStereoPanner()
      panner.pan.value = detune > 0 ? 0.22 : -0.22
      osc.connect(panner)
      panner.connect(fundamental)
      osc.start(startTime)
      osc.stop(stopAt)
    }
    const partials = envelope(volume * 0.3, release * 0.55)
    for (const ratio of [2.76, 4.2]) {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = freq * ratio
      osc.connect(partials)
      osc.start(startTime)
      osc.stop(stopAt)
    }
  }
  // </reference-bell>
  const legacyLength = (notes) => notes.reduce((n, note) => n + note.duration, 0)
  const renderLegacy = (notes) =>
    render(LEAD + legacyLength(notes) + 3, (ctx) => {
      let t = LEAD
      for (const note of notes) {
        if (note.freq) pluckBell(ctx, note.freq, t, note.duration, opts.volume)
        t += note.duration
      }
    })

  // ——— ITU-R BS.1770: K-weighting at 48 kHz, 400 ms blocks every 100 ms, gated at −70 LUFS and at −10 LU ———
  function kWeighted(x) {
    const y = new Float64Array(x.length)
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0
    for (let i = 0; i < x.length; i++) {
      const v = 1.53512485958697 * x[i] - 2.69169618940638 * x1 + 1.19839281085285 * x2 + 1.69065929318241 * y1 - 0.73248077421585 * y2
      x2 = x1; x1 = x[i]; y2 = y1; y1 = v
      y[i] = v
    }
    x1 = 0; x2 = 0; y1 = 0; y2 = 0
    for (let i = 0; i < y.length; i++) {
      const xi = y[i]
      const v = xi - 2 * x1 + x2 + 1.99004745483398 * y1 - 0.99007225036621 * y2
      x2 = x1; x1 = xi; y2 = y1; y1 = v
      y[i] = v
    }
    return y
  }
  const lk = (power) => -0.691 + 10 * Math.log10(power)
  function loudness(channels, from = 0, to = Infinity) {
    const k = channels.map(kWeighted)
    const n = k[0].length
    const cum = new Float64Array(n + 1)
    for (let i = 0; i < n; i++) cum[i + 1] = cum[i] + k[0][i] * k[0][i] + k[1][i] * k[1][i]
    const block = Math.round(0.4 * SR)
    const hop = Math.round(0.1 * SR)
    const powers = []
    for (let s = 0; s + block <= n; s += hop) powers.push((cum[s + block] - cum[s]) / block)
    const mean = (a) => a.reduce((sum, v) => sum + v, 0) / a.length
    const audible = powers.filter((p) => p > 0 && lk(p) > -70)
    if (audible.length === 0) return { lufs: -Infinity, momentary: -Infinity, window: -Infinity }
    const gate = lk(mean(audible)) - 10
    const a = Math.max(0, Math.round(from * SR))
    const b = Math.min(n, Math.round(to * SR))
    return {
      lufs: lk(mean(audible.filter((p) => lk(p) > gate))),
      /** The loudest 400 ms: what a single stroke is judged by. */
      momentary: lk(Math.max(...powers)),
      /** Ungated, over [from, to): how much of the jingle has already been heard by then. */
      window: b > a ? lk((cum[b] - cum[a]) / (b - a)) : -Infinity,
    }
  }
  const peakOf = (channels) => {
    let peak = 0
    for (const ch of channels) for (let i = 0; i < ch.length; i++) if (Math.abs(ch[i]) > peak) peak = Math.abs(ch[i])
    return peak
  }

  // ——— where the energy sits, and how long the sound outlives the score ———
  function fft(re, im) {
    const n = re.length
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1
      for (; j & bit; bit >>= 1) j ^= bit
      j ^= bit
      if (i < j) {
        const tr = re[i]; re[i] = re[j]; re[j] = tr
        const ti = im[i]; im[i] = im[j]; im[j] = ti
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = (-2 * Math.PI) / len
      for (let i = 0; i < n; i += len) {
        for (let k = 0; k < len / 2; k++) {
          const wr = Math.cos(ang * k)
          const wi = Math.sin(ang * k)
          const a = i + k
          const b = a + len / 2
          const xr = re[b] * wr - im[b] * wi
          const xi = re[b] * wi + im[b] * wr
          re[b] = re[a] - xr; im[b] = im[a] - xi
          re[a] += xr; im[a] += xi
        }
      }
    }
  }
  function centroid(channels) {
    const N = 4096
    const spectrum = new Float64Array(N / 2)
    const re = new Float64Array(N)
    const im = new Float64Array(N)
    const n = channels[0].length
    for (let s = 0; s + N <= n; s += N / 2) {
      for (let i = 0; i < N; i++) {
        re[i] = ((channels[0][s + i] + channels[1][s + i]) / 2) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)))
        im[i] = 0
      }
      fft(re, im)
      for (let i = 1; i < N / 2; i++) spectrum[i] += re[i] * re[i] + im[i] * im[i]
    }
    let weight = 0
    let sum = 0
    for (let i = 1; i < N / 2; i++) {
      weight += spectrum[i]
      sum += spectrum[i] * ((i * SR) / N)
    }
    return weight > 0 ? sum / weight : 0
  }
  /** Seconds after `end` that the sound is still within 50 dB of its loudest 20 ms. */
  function ringPast(channels, end) {
    const win = Math.round(0.02 * SR)
    const n = channels[0].length
    const levels = []
    for (let s = 0; s + win <= n; s += win) {
      let e = 0
      for (let i = s; i < s + win; i++) e += channels[0][i] * channels[0][i] + channels[1][i] * channels[1][i]
      levels.push(e / win)
    }
    const floor = Math.max(...levels) * 1e-5
    let last = 0
    levels.forEach((e, i) => {
      if (e > floor) last = i
    })
    return Math.max(0, ((last + 1) * win) / SR - end)
  }

  const db = (ratio) => 20 * Math.log10(ratio)
  const gainFor = (lu) => 10 ** (lu / 20)

  // ——— the reference ———
  const legacy = []
  for (const id of opts.legacyIds) {
    const notes = getStationMelody(id)
    if (!notes.some((n) => n.freq)) {
      legacy.push({ station: id, silent: true })
      continue
    }
    const channels = await renderLegacy(notes)
    const l = loudness(channels)
    legacy.push({ station: id, silent: false, seconds: round(legacyLength(notes)), lufs: round(l.lufs), momentary: round(l.momentary), peak: round(peakOf(channels), 3) })
  }
  const sounding = legacy.filter((l) => !l.silent)
  const target = 10 * Math.log10(sounding.reduce((sum, l) => sum + 10 ** (l.lufs / 10), 0) / sounding.length)
  const targetMomentary = 10 * Math.log10(sounding.reduce((sum, l) => sum + 10 ** (l.momentary / 10), 0) / sounding.length)

  // ——— calibration ———
  const uses = Object.fromEntries(VOICE_IDS.map((v) => [v, []]))
  jingles.forEach((jingle) => jingle.parts.forEach((part, index) => uses[part.voice].push({ jingle, index })))
  const before = Object.fromEntries(VOICE_IDS.map((v) => [v, JINGLE_VOICES[v].level]))
  const log = []
  if (opts.calibrate) {
    // 1. Every instrument, alone on its own notes at the level of a lead: its loudest 400 ms is as loud as the
    //    bell's. After this a part's `gain` in a score means what it says — 0.5 is half as much of ANY voice.
    //    …unless that takes its stroke over the solo ceiling: a clack that is as loud as a bell over 400 ms is a
    //    spike several times the bell's height. Percussion sits by its peak, the way it does in any mix.
    for (let pass = 0; pass < 2; pass++) {
      for (const voice of VOICE_IDS) {
        if (uses[voice].length === 0) continue
        let energy = 0
        let peak = 0
        for (const use of uses[voice]) {
          const channels = await renderPart(use.jingle, use.index, 1)
          energy += 10 ** (loudness(channels).momentary / 10)
          peak = Math.max(peak, peakOf(channels))
        }
        const momentary = 10 * Math.log10(energy / uses[voice].length)
        const wanted = gainFor(targetMomentary - momentary)
        const allowed = opts.soloCeiling / peak
        if (pass === 1 && allowed < wanted) log.push(`${voice}: held ${db(wanted / allowed).toFixed(1)} dB under equal loudness by its peak`)
        JINGLE_VOICES[voice].level *= Math.min(wanted, allowed)
      }
    }
    // 2. Every jingle, whole: its integrated loudness is the bell melody's. Only the lead's instrument moves —
    //    it is the one voice that belongs to that station alone — and a voice that leads in one place and
    //    accompanies in another is what the passes are for.
    //    A lead never goes over the solo ceiling to get there either: such a jingle stays a little quiet, and
    //    the table says so.
    const leadPeak = async (jingle) => {
      const index = jingle.parts.indexOf(leadOf(jingle))
      return peakOf(await renderPart(jingle, index, 1))
    }
    for (let pass = 0; pass < 8; pass++) {
      let worst = 0
      for (const jingle of jingles) {
        const off = target - loudness(await renderJingle(jingle)).lufs
        const voice = JINGLE_VOICES[leadOf(jingle).voice]
        const wanted = gainFor(off * 0.85)
        const allowed = wanted > 1 ? Math.max(1, opts.soloCeiling / (await leadPeak(jingle))) : wanted
        if (allowed >= wanted) worst = Math.max(worst, Math.abs(off))
        voice.level *= Math.min(wanted, allowed)
      }
      log.push(`pass ${pass + 1}: worst ${worst.toFixed(2)} LU among the jingles free to move`)
      if (worst < 0.1) break
    }
    // 3. Nothing may clip: a jingle whose parts pile up over the ceiling brings its lead down, and says so.
    for (const jingle of jingles) {
      const peak = peakOf(await renderJingle(jingle))
      if (peak > opts.peakCeiling) {
        JINGLE_VOICES[leadOf(jingle).voice].level *= (opts.peakCeiling / peak) * 0.98
        log.push(`${jingle.station}: peak ${peak.toFixed(2)} over the ceiling — lead brought down ${db(peak / opts.peakCeiling).toFixed(1)} dB`)
      }
    }
    // What gets written is what gets measured: three significant figures.
    for (const voice of VOICE_IDS) JINGLE_VOICES[voice].level = Number(JINGLE_VOICES[voice].level.toPrecision(3))
  }

  // ——— the table ———
  const rows = []
  for (const jingle of jingles) {
    const channels = await renderJingle(jingle)
    const l = loudness(channels, LEAD, LEAD + 2)
    const lead = jingle.parts.indexOf(leadOf(jingle))
    const alone = loudness(await renderPart(jingle, lead, jingle.parts[lead].gain))
    // How long the pass takes to build, on this machine: the median of five, nothing rendered.
    const times = []
    for (let i = 0; i < 5; i++) {
      const ctx = new OfflineAudioContext(2, SR, SR)
      const t0 = performance.now()
      scheduleJingle(ctx, { dry: ctx.destination }, jingle, LEAD, opts.volume)
      times.push(performance.now() - t0)
    }
    times.sort((a, b) => a - b)
    rows.push({
      station: jingle.station,
      voice: leadOf(jingle).voice,
      seconds: round(jingle.duration),
      lufs: round(l.lufs),
      offLu: round(l.lufs - target),
      momentary: round(l.momentary),
      peak: round(peakOf(channels), 3),
      /** The first two seconds against the whole: a jingle that opens far below itself has not said who it is yet. */
      openingLu: round(l.window - l.lufs),
      /** How far the tune alone sits under the whole: 0 is a solo, −3 is a tune sharing the room equally. */
      leadLu: round(alone.lufs - l.lufs),
      centroidHz: Math.round(centroid(channels)),
      ringS: round(ringPast(channels, LEAD + jingle.duration)),
      buildMs: round(times[2], 2),
      /** The slowest of the five: one run is one frame's worth of main thread, and the median hides it. */
      buildMsWorst: round(times[4], 2),
    })
  }

  // ——— every instrument on one note of its own register: is the descriptor the tests compare a fair picture of the sound? ———
  const voices = []
  for (const voice of VOICE_IDS) {
    const played = uses[voice].flatMap((u) => u.jingle.parts[u.index].notes.map((n) => n.midi)).sort((a, b) => a - b)
    if (played.length === 0) continue
    const midi = played[Math.floor(played.length / 2)]
    const freq = 440 * 2 ** ((midi - 69) / 12)
    const note = { midi, freq, start: 0, duration: 0.6, velocity: 1, beat: 0, beats: 1 }
    const one = { station: voice, def: {}, duration: 0.6, beats: 1, parts: [{ voice, role: 'lead', gain: 1, pan: 0, notes: [note], bars: [1] }] }
    const channels = await render(LEAD + 0.6 + PAD, (ctx) => scheduleJingle(ctx, { dry: ctx.destination }, one, LEAD, opts.volume))
    const hz = centroid(channels)
    const d = describeVoice(voice)
    voices.push({
      voice,
      family: d.family,
      level: JINGLE_VOICES[voice].level,
      was: before[voice],
      midi,
      centroidHz: Math.round(hz),
      brightness: round(hz / freq),
      estimated: round(d.brightness),
      ringS: round(ringPast(channels, LEAD)),
      peak: round(peakOf(channels), 3),
      leads: uses[voice].filter((u) => u.jingle.parts[u.index].role === 'lead').map((u) => u.jingle.station),
      accompanies: uses[voice].filter((u) => u.jingle.parts[u.index].role !== 'lead').length,
    })
  }
  // Spearman: do the instruments the test calls bright come out bright?
  const rank = (values) => {
    const order = values.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0])
    const r = new Array(values.length)
    order.forEach(([, i], k) => (r[i] = k))
    return r
  }
  const ra = rank(voices.map((v) => v.brightness))
  const rb = rank(voices.map((v) => v.estimated))
  const n = voices.length
  const brightnessAgreement = 1 - (6 * ra.reduce((sum, r, i) => sum + (r - rb[i]) ** 2, 0)) / (n * (n * n - 1))

  // What exactly was measured is stamped by the script, from the files (see fingerprintText), not here.
  const offs = rows.map((r) => r.offLu)
  return {
    sampleRate: SR,
    volume: opts.volume,
    calibrated: !!opts.calibrate,
    reference: { what: 'the published bell melody at 0.4, mean of the stations it plays in', lufs: round(target), momentary: round(targetMomentary), peakMax: Math.max(...sounding.map((l) => l.peak)), stations: sounding.length, silent: legacy.filter((l) => l.silent).map((l) => l.station) },
    window: { lu: opts.windowLu, peakCeiling: opts.peakCeiling },
    summary: {
      loudest: round(Math.max(...offs)),
      quietest: round(Math.min(...offs)),
      outside: rows.filter((r) => Math.abs(r.offLu) > opts.windowLu).map((r) => r.station),
      overCeiling: rows.filter((r) => r.peak > opts.peakCeiling).map((r) => r.station),
      peakMax: Math.max(...rows.map((r) => r.peak)),
      buildMsMax: Math.max(...rows.map((r) => r.buildMs)),
      buildMsWorstRun: Math.max(...rows.map((r) => r.buildMsWorst)),
      buildMsFirstCall: round(firstCallMs, 2),
      buildFirstCallStation: heaviest.station,
      legacySpreadLu: round(Math.max(...sounding.map((l) => l.lufs)) - Math.min(...sounding.map((l) => l.lufs))),
      brightnessAgreement: round(brightnessAgreement),
    },
    log,
    jingles: rows,
    legacy,
    voices,
  }
}

// ——— a muted Chrome ———
const CANDIDATES = [
  process.env.CHROME_BIN,
  homedir() + '/Library/Caches/ms-playwright/chromium_headless_shell-1228/chrome-headless-shell-mac-arm64/chrome-headless-shell',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean)
const bin = CANDIDATES.find((p) => existsSync(p))
if (!bin) {
  console.error('no Chrome found: set CHROME_BIN')
  process.exit(2)
}
// Somebody else's browser may already be listening on that port — another session's, or a debugging Chrome
// with real tabs. Attaching to "the first page" there would run minutes of rendering inside whatever it shows.
const answers = async () => {
  try {
    await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1000) })
    return true
  } catch {
    return false
  }
}
if (await answers()) {
  console.error(`port ${port} is already taken by another browser: pick a free one`)
  process.exit(2)
}
const profile = `${tmpdir()}/japan-loop-measure-${port}`
rmSync(profile, { recursive: true, force: true })
// --mute-audio is belt and braces: an OfflineAudioContext has no output device at all.
const proc = spawn(bin, [...(/headless-shell/.test(bin) ? [] : ['--headless=new']), '--mute-audio', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' })
const done = (code) => {
  try {
    proc.kill()
  } catch {}
  process.exit(code)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ws
// Only while the browser this script started is alive: if it died, whatever answers now is not ours.
for (let i = 0; i < 60 && !ws && proc.exitCode === null; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
    const page = list.find((t) => t.type === 'page')
    if (page && proc.exitCode === null) ws = new WebSocket(page.webSocketDebuggerUrl)
  } catch {}
  if (!ws) await sleep(200)
}
if (!ws) {
  console.error('chrome did not start on port ' + port)
  done(1)
}
await new Promise((r) => ws.addEventListener('open', r))
let id = 0
const pending = new Map()
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data)
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg)
    pending.delete(msg.id)
  }
})
const send = (method, params = {}) =>
  new Promise((r) => {
    const i = ++id
    pending.set(i, r)
    ws.send(JSON.stringify({ id: i, method, params }))
  })
const evaluate = async (expression) => {
  const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, timeout: 600000 })
  if (res.result?.exceptionDetails) throw new Error(res.result.exceptionDetails.exception?.description ?? JSON.stringify(res.result.exceptionDetails).slice(0, 800))
  return res.result?.result?.value
}

let report
try {
  await send('Runtime.enable')
  await evaluate(`${synthCode}\n;window.JL = JL; true`)
  report = await evaluate(
    `(${measureInPage.toString()})(${JSON.stringify({ legacyIds, volume: VOLUME, calibrate: flag('--calibrate'), windowLu: WINDOW_LU, peakCeiling: PEAK_CEILING, soloCeiling: SOLO_CEILING })})`,
  )
} catch (e) {
  console.error('measurement failed: ' + e.message)
  ws.close()
  done(1)
}
ws.close()

// ——— the report ———
const pad = (v, n) => String(v ?? '—').padEnd(n)
const num = (v, n) => String(v ?? '—').padStart(n)
console.log(`reference: ${report.reference.lufs} LUFS (${report.reference.what}; ${report.reference.stations} stations, ${report.reference.silent.length} silent), peak ${report.reference.peakMax}`)
console.log(`\n${pad('station', 15)}${pad('lead', 11)}${num('s', 6)}${num('LUFS', 8)}${num('off', 7)}${num('peak', 7)}${num('open', 7)}${num('lead', 7)}${num('Hz', 7)}${num('ring', 6)}${num('ms', 7)}`)
for (const r of report.jingles) console.log(`${pad(r.station, 15)}${pad(r.voice, 11)}${num(r.seconds, 6)}${num(r.lufs, 8)}${num(r.offLu, 7)}${num(r.peak, 7)}${num(r.openingLu, 7)}${num(r.leadLu, 7)}${num(r.centroidHz, 7)}${num(r.ringS, 6)}${num(r.buildMs, 7)}`)
console.log(`\n${pad('voice', 12)}${pad('family', 8)}${num('level', 8)}${num('was', 8)}${num('peak', 7)}${num('Hz', 7)}${num('×f', 7)}${num('est', 7)}${num('ring', 6)}  leads`)
for (const v of report.voices) console.log(`${pad(v.voice, 12)}${pad(v.family, 8)}${num(v.level, 8)}${num(v.was, 8)}${num(v.peak, 7)}${num(v.centroidHz, 7)}${num(v.brightness, 7)}${num(v.estimated, 7)}${num(v.ringS, 6)}  ${v.leads.join(', ') || `(accompanies ×${v.accompanies})`}`)
console.log('\nsummary', JSON.stringify(report.summary))
if (report.log.length) console.log(report.log.join('\n'))

if (flag('--calibrate') && flag('--write')) {
  let source = readFileSync(VOICES_FILE, 'utf8')
  for (const v of report.voices) {
    const at = new RegExp(`(\\n  ${v.voice}: \\{\\n[^\\n]*?level: )[0-9.]+`)
    if (!at.test(source)) {
      console.error(`could not find the level of «${v.voice}» in jingleVoices.ts`)
      done(1)
    }
    source = source.replace(at, `$1${v.level}`)
  }
  writeFileSync(VOICES_FILE, source)
  console.log(`\nwrote ${report.voices.length} levels to src/audio/jingleVoices.ts`)
}
// Stamped now, from the files as they stand. A calibration that was NOT written measured levels that are not in
// the file, so its report cannot vouch for the file: it gets a stamp no fingerprint will ever match.
report = { measured: flag('--calibrate') && !flag('--write') ? 'calibrated in memory, not written: not a measurement of the files' : fnv(fingerprintText()), ...report }
if (outFile) {
  mkdirSync(dirname(resolve(outFile)), { recursive: true })
  writeFileSync(outFile, JSON.stringify(report, null, 1) + '\n')
  console.log(`saved ${outFile}`)
}
const bad = report.summary.outside.length + report.summary.overCeiling.length
if (flag('--strict') && bad > 0) {
  console.error(`outside the window: ${report.summary.outside.join(', ') || '—'}; over the ceiling: ${report.summary.overCeiling.join(', ') || '—'}`)
  done(1)
}
done(0)
