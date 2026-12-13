// Headless capture of Japan Loop poses (dev only; no dependencies).
//
//   node scripts/capture/shoot.mjs <chromePort> <baseUrl> <outDir> '<JSON array of poses>' [datasetKeys]
//
// baseUrl   a DEV server with the harness, e.g. 'http://localhost:5173/?canon&capture'
//           (graphics fuses go here: &stationkit=legacy, &air=legacy…).
//           NOT 127.0.0.1:5173 — on Rubén's Mac that can be another project.
// pose      { name, station, distance, camera: 'cab'|'exterior'|'platform', hour, season, weather,
//             hud?: boolean, page?: true (screenshot the PAGE, HUD included, instead of the canvas),
//             pre?: 'js run before the pose', eval?: 'js whose value is printed' }
// dataKeys  comma list of <html data-*> reports to print at the end (stationkit, art021, renderInfo…)
// env       SIZE=844x390 (default 800x370), DSF=2, MOBILE=1, CHROME_BIN=/path/to/chrome
//
// Why this exists: the in-app browser pane is HIDDEN to the page (document.hidden), so the game pauses
// itself there and nothing with the HUD can be captured; and requestAnimationFrame freezes in
// automation tabs. This drives a real headless Chrome over CDP with Node's own WebSocket.
import { spawn } from 'node:child_process'
import { writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { existsSync } from 'node:fs'

const [, , port, url, outdir, posesJson, dataKeys = ''] = process.argv
if (!port || !url || !outdir || !posesJson) { console.error('usage: node shoot.mjs <port> <url> <outDir> <posesJSON> [dataKeys]'); process.exit(2) }
const poses = JSON.parse(posesJson)
const [W, H] = (process.env.SIZE || '800x370').split('x').map(Number)
const DSF = Number(process.env.DSF || 1)
const MOBILE = process.env.MOBILE === '1'
const CANDIDATES = [
  process.env.CHROME_BIN,
  homedir() + '/Library/Caches/ms-playwright/chromium_headless_shell-1228/chrome-headless-shell-mac-arm64/chrome-headless-shell',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean)
const bin = CANDIDATES.find((p) => existsSync(p))
if (!bin) { console.error('no Chrome found: set CHROME_BIN'); process.exit(2) }
const HEADLESS = /headless-shell/.test(bin) ? [] : ['--headless=new']
const profile = `${tmpdir()}/japan-loop-capture-${port}`
rmSync(profile, { recursive: true, force: true })
const proc = spawn(bin, [
  ...HEADLESS,
  '--mute-audio', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, `--window-size=${W},${H}`,
  '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', 'about:blank',
], { stdio: 'ignore' })
const done = (code) => { try { proc.kill() } catch {} ; process.exit(code) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ws
for (let i = 0; i < 60 && !ws; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
    const page = list.find((t) => t.type === 'page')
    if (page) ws = new WebSocket(page.webSocketDebuggerUrl)
  } catch {}
  if (!ws) await sleep(200)
}
if (!ws) { console.error('chrome did not start on port ' + port); done(1) }
await new Promise((r) => ws.addEventListener('open', r))
let id = 0
const pending = new Map()
const logs = []
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data)
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id) }
  if (msg.method === 'Runtime.consoleAPICalled' && /error|warning/.test(msg.params.type)) logs.push(msg.params.type + ': ' + msg.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 400))
  if (msg.method === 'Runtime.exceptionThrown') logs.push('EXC: ' + (msg.params.exceptionDetails.exception?.description ?? JSON.stringify(msg.params.exceptionDetails)).slice(0, 600))
})
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
const evaluate = async (expression) => {
  const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, timeout: 120000 })
  if (res.result?.exceptionDetails) throw new Error(res.result.exceptionDetails.exception?.description ?? JSON.stringify(res.result.exceptionDetails).slice(0, 800))
  return res.result?.result?.value
}
await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DSF, mobile: MOBILE })
await send('Page.navigate', { url })
let ready = false
for (let i = 0; i < 90 && !ready; i++) {
  await sleep(500)
  try { ready = await evaluate(`(async () => { if (!window.__harness) return false; await window.__harness; return typeof window.__pose === 'function' })()`) } catch {}
}
if (!ready) { console.error('the capture harness never appeared (is the URL a DEV server with ?capture?)\n' + logs.join('\n')); done(1) }
mkdirSync(outdir, { recursive: true })
for (const pose of poses) {
  const { name = 'shot', eval: extra, page, pre, ...p } = pose
  try {
    const out = await evaluate(`(async () => {
      ${pre ? `await (${pre});` : ''}
      const applied = await window.__pose(${JSON.stringify({ hud: false, ...p })})
      const shot = await window.__shot()
      let stats = null
      try { const s = window.__stats(); const f = s.rects && (s.rects.frame || Object.values(s.rects)[0]); stats = f ? { luma: f.luma, sat: f.sat, pctDark: f.pctDark, pctBright: f.pctBright, pctBurnt: f.pctBurnt } : null } catch {}
      let info = null
      try { info = JSON.parse(document.documentElement.dataset.renderInfo || document.body.dataset.renderInfo || 'null') } catch {}
      let extra = null
      ${extra ? `try { extra = await (${extra}) } catch (e) { extra = 'eval error: ' + e.message }` : ''}
      return { shot, applied, stats, info, extra }
    })()`)
    if (page) { const cap = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${outdir}/${name}.png`, Buffer.from(cap.result.data, 'base64')) } else writeFileSync(`${outdir}/${name}.png`, Buffer.from(String(out.shot).split(',')[1], 'base64'))
    console.log(name, JSON.stringify({ stats: out.stats, info: out.info, extra: out.extra }))
  } catch (e) { console.log(name, 'FAILED:', e.message) }
}
if (dataKeys) {
  const data = await evaluate(`JSON.stringify(Object.fromEntries(${JSON.stringify(dataKeys.split(','))}.map((k) => [k, document.documentElement.dataset[k] ?? document.body.dataset[k] ?? null])))`)
  console.log('DATA', data)
}
if (logs.length) console.log('CONSOLE\n' + [...new Set(logs)].slice(0, 25).join('\n'))
ws.close()
done(0)
