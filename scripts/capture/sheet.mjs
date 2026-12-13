// Contact sheet of Japan Loop poses: ONE jpg grid, a label per cell (dev only; no dependencies).
//
//   COLS=5 SHEET=name node scripts/capture/sheet.mjs <chromePort> <baseUrl> <outDir> '<JSON array of poses>' [datasetKeys]
//
// Same arguments as shoot.mjs. env: COLS (5), CW x CH cell size (400x185), SHEET file name, CHROME_BIN,
// MASK='x0,y0,x1,y1;…' (black rectangles per cell, as fractions) and LABELS=0 (no captions) for blind tests.
// The cheap way to look at all 30 stations at once before a panel.
import { spawn } from 'node:child_process'
import { writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { existsSync } from 'node:fs'

const [, , port, url, outdir, posesJson, dataKeys = ''] = process.argv
if (!port || !url || !outdir || !posesJson) { console.error('usage: node shoot.mjs <port> <url> <outDir> <posesJSON> [dataKeys]'); process.exit(2) }
const poses = JSON.parse(posesJson)
const COLS = Number(process.env.COLS || 5), CW = Number(process.env.CW || 400), CH = Number(process.env.CH || 185)
const ROWS = Math.ceil(poses.length / COLS)
// MASK='x0,y0,x1,y1;…' blacks out rectangles of every cell (fractions of the cell): blind tests hide the dash or the track.
const MASKS = (process.env.MASK || '').split(';').filter(Boolean).map((m) => m.split(',').map(Number))
const LABELS = process.env.LABELS !== '0'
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
  '--mute-audio', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--window-size=800,370',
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
await send('Emulation.setDeviceMetricsOverride', { width: 800, height: 370, deviceScaleFactor: 1, mobile: false })
await send('Page.navigate', { url })
let ready = false
for (let i = 0; i < 90 && !ready; i++) {
  await sleep(500)
  try { ready = await evaluate(`(async () => { if (!window.__harness) return false; await window.__harness; return typeof window.__pose === 'function' })()`) } catch {}
}
if (!ready) { console.error('the capture harness never appeared (is the URL a DEV server with ?capture?)\n' + logs.join('\n')); done(1) }
mkdirSync(outdir, { recursive: true })
await evaluate(`(() => { const c = document.createElement('canvas'); c.width = ${COLS * CW}; c.height = ${ROWS * CH}; window.__sheet = c; const g = c.getContext('2d'); g.fillStyle = '#111'; g.fillRect(0, 0, c.width, c.height); return true })()`)
let idx = 0
for (const pose of poses) {
  const { name = 'shot', eval: extra, ...p } = pose
  const col = idx % COLS, row = Math.floor(idx / COLS); idx++
  try {
    const out = await evaluate(`(async () => {
      await window.__pose(${JSON.stringify({ hud: false, ...p })})
      const url = await window.__shot()
      const img = new Image(); img.src = url; await img.decode()
      const g = window.__sheet.getContext('2d')
      g.drawImage(img, ${col * CW}, ${row * CH}, ${CW}, ${CH})
      for (const [x0, y0, x1, y1] of ${JSON.stringify(MASKS)}) { g.fillStyle = '#000'; g.fillRect(${col * CW} + x0 * ${CW}, ${row * CH} + y0 * ${CH}, (x1 - x0) * ${CW}, (y1 - y0) * ${CH}) }
      if (!${LABELS}) return {}
      g.font = 'bold 13px sans-serif'; g.fillStyle = 'rgba(0,0,0,0.65)'; g.fillRect(${col * CW}, ${row * CH}, g.measureText(${JSON.stringify(name)}).width + 10, 18)
      g.fillStyle = '#fff'; g.fillText(${JSON.stringify(name)}, ${col * CW + 5}, ${row * CH + 13})
      let info = null
      try { info = JSON.parse(document.documentElement.dataset.renderInfo || 'null') } catch {}
      return { draws: info && info.draws, tri: info && info.triangles }
    })()`)
    console.log(name, JSON.stringify(out))
  } catch (e) { console.log(name, 'FAILED:', e.message) }
}
const sheet = await evaluate(`window.__sheet.toDataURL('image/jpeg', 0.86)`)
writeFileSync(`${outdir}/${process.env.SHEET || 'sheet'}.jpg`, Buffer.from(String(sheet).split(',')[1], 'base64'))
if (dataKeys) {
  const data = await evaluate(`JSON.stringify(Object.fromEntries(${JSON.stringify(dataKeys.split(','))}.map((k) => [k, document.documentElement.dataset[k] ?? document.body.dataset[k] ?? null])))`)
  console.log('DATA', data)
}
if (logs.length) console.log('CONSOLE\n' + [...new Set(logs)].slice(0, 25).join('\n'))
ws.close()
done(0)
