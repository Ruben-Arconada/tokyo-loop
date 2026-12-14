import test from 'node:test'
import assert from 'node:assert/strict'
import { gaugeAngle, makeCabAnnunciatorTexture, makeGaugeFaceTexture, makeSpeedIndex } from '../src/game/signage.ts'
import { MAX_SPEED_KMH } from '../src/game/Train.ts'
import { installRecordingDocument, type RecordingCanvas } from './support/recordingCanvas.ts'

const canvases = installRecordingDocument()

const speed = { max: 120, majorEvery: 20, unit: 'km/h', redFrom: MAX_SPEED_KMH }
const pressure = { max: 1000, majorEvery: 200, unit: 'kPa', inner: { max: 400, majorEvery: 100, color: '#ff8f6b' } }
const labels = ['戸締', 'ATS', '非常']

function artwork(crafted?: boolean): RecordingCanvas[] {
  const start = canvases.length
  makeGaugeFaceTexture(speed, true, crafted)
  makeGaugeFaceTexture(pressure, true, crafted)
  makeCabAnnunciatorTexture(labels, true, crafted)
  return canvases.slice(start)
}

test('cabina: craft=off conserva las dos esferas y los testigos de 0.3.0', () => {
  const before = artwork(false)
  assert.deepEqual(before.map(c => c.digest()), [
    '256x256:d4ca58749118cbab',
    '256x256:ec217674bf9c62a0',
    '384x128:13e17ed3c616739c',
  ])
  for (const [i, canvas] of artwork().entries()) {
    assert.deepEqual([canvas.width, canvas.height], [before[i].width, before[i].height])
    assert.notEqual(canvas.digest(), before[i].digest())
  }
})

test('cabina: las inscripciones y el comienzo de la banda roja conservan su valor', () => {
  const [kmh, kpa, lamps] = artwork()
  const printed = (c: RecordingCanvas) => c.lines.flatMap(line => /^fillText\("([^"]+)"/.exec(line)?.slice(1) ?? [])
  assert.deepEqual(printed(kmh), ['0', '20', '40', '60', '80', '100', '120', 'km/h'])
  assert.deepEqual(printed(kpa), ['0', '200', '400', '600', '800', '1000', 'kPa'])
  assert.deepEqual(printed(lamps), labels)
  assert.ok(kmh.lines.some(line => line.startsWith('arc(') && line.endsWith(`,${gaugeAngle(MAX_SPEED_KMH / 120)},${gaugeAngle(1)})`)))
})

test('las cifras del JL 301 dejan esmalte visible entre el número y las graduaciones', () => {
  const [kmh, kpa] = artwork()
  for (const dial of [kmh, kpa]) {
    for (const line of dial.lines) {
      if (!/^fillText\("\d+"/.test(line)) continue
      const [text, x, y, width] = JSON.parse(`[${line.slice(9, -1)}]`) as [string, number, number, number]
      const dx = Math.abs(x - 128), dy = Math.abs(y - 128)
      assert.ok(width >= text.length * (dial === kmh ? 14 : 12), text)
      // Cota conservadora de tinta de 39/36 px en el velocímetro y 28 en el manómetro.
      const halfHeight = dial === kmh ? (text.length === 3 ? 14 : 15) : 11
      const far = Math.hypot(dx + width / 2, dy + halfHeight)
      const near = Math.hypot(Math.max(0, dx - width / 2), Math.max(0, dy - halfHeight))
      if (dial === kmh) {
        // Los números quedan entre la escala interior (r=58) y el bisel (r=113).
        assert.ok(near >= 61 && far <= 112, text)
        const a = gaugeAngle(Number(text) / speed.max)
        assert.ok(Math.abs((x - 128) - Math.cos(a) * 86) < 1e-6, text)
        assert.ok(Math.abs((y - 128) - Math.sin(a) * 86) < 1e-6, text)
      } else {
        // Las cifras del manómetro siguen dentro de las marcas y fuera del arco rojo.
        assert.ok(far <= 92, text)
        if (Number(text) <= 400) assert.ok(near >= 49, text)
      }
    }
  }
})

test('cabina: las marcas rojas de 0 a 400 kPa coinciden con la calibración real de las agujas', () => {
  const [, kpa] = artwork()
  let red = false
  let ticks = 0
  for (const line of kpa.lines) {
    if (line.startsWith('strokeStyle=')) red = line === `strokeStyle="${pressure.inner.color}"`
    if (!red || !line.startsWith('moveTo(')) continue
    const [x, y] = line.slice(7, -1).split(',').map(Number)
    const angle = gaugeAngle((ticks * 50) / 1000)
    const r = Math.hypot(x - 128, y - 128)
    assert.ok(Math.abs((x - 128) / r - Math.cos(angle)) < 1e-8)
    assert.ok(Math.abs((y - 128) / r - Math.sin(angle)) < 1e-8)
    ticks++
  }
  assert.equal(ticks, 9)
})

test('the removable index and the speed needle use the same calibration without repainting per frame', () => {
  for (const inner of [true, false]) {
    const dial = makeGaugeFaceTexture(speed, true, inner)
    const clean = dial.image
    const initial = dial.version
    const count = canvases.length
    const setTarget = makeSpeedIndex(dial, inner)
    setTarget(null)
    assert.equal(dial.version, initial)
    assert.equal(canvases.length, count)
    setTarget(40)
    const marked = canvases[count]
    assert.equal(dial.image, marked)
    assert.equal(dial.version, initial + 1)
    assert.ok(marked.lines.includes('rotate(' + gaugeAngle(40 / 120) + ')'))
    const calls = marked.lines.length
    setTarget(40)
    assert.equal(dial.version, initial + 1)
    assert.equal(marked.lines.length, calls)
    for (const kmh of [21, 0]) {
      setTarget(kmh)
      assert.ok(marked.lines.includes('rotate(' + gaugeAngle(kmh / 120) + ')'))
    }
    assert.equal(marked.lines.filter(line => line.startsWith('drawImage(')).length, 3)
    assert.equal(marked.lines.some(line => line.startsWith('fillText(')), false)
    assert.equal(canvases.length, count + 1)
    setTarget(null)
    assert.equal(dial.image, clean)
    assert.equal(dial.version, initial + 4)
    dial.dispose()
  }
})
