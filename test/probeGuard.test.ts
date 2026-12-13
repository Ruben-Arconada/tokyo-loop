import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { playerSceneChange } from '../src/game/probeGuard.ts'

// ————————————————————————————————————————————————————————————————
// The Atmosphere panel and the camera chip stayed live through a probe and
// changed the measured scene without cancelling it. A stand-in for the parts
// of Game that matter: the probe's scene, what endProbe restores, and the
// preference the season writes. Then the wiring, read from source.
// ————————————————————————————————————————————————————————————————

class World {
  season = 'spring'
  camera = 'exterior'
  saved = 'spring'
  probe: { seasonBefore: string; cameraBefore: string } | null = null
  hints: string[] = []
  startProbe() {
    this.probe = { seasonBefore: this.season, cameraBefore: this.camera }
    this.season = 'winter' // PROBE_SCENES
    this.camera = 'cab'
  }
  abortProbe() {
    const p = this.probe!
    this.probe = null
    this.season = p.seasonBefore // endProbe: no writePref
    this.camera = p.cameraBefore
    this.hints.push('probe.cancelled')
  }
  onSeasonSet(s: string) {
    playerSceneChange(this.probe !== null, () => this.abortProbe(), () => {
      this.season = s
      this.saved = s
    })
  }
  onCameraSet(m: string) {
    playerSceneChange(this.probe !== null, () => this.abortProbe(), () => (this.camera = m))
  }
}

test('estación del año tocada en plena sonda: la sonda se cancela y queda lo elegido, en pantalla y guardado', () => {
  const w = new World()
  w.startProbe()
  w.onSeasonSet('summer')
  assert.equal(w.probe, null, 'a log measured in another scene must not be handed back')
  assert.deepEqual(w.hints, ['probe.cancelled'])
  // Restore first, choice after: the restore does not overwrite the pick.
  assert.equal(w.season, 'summer')
  assert.equal(w.saved, 'summer')
  assert.equal(w.camera, 'exterior', 'the rest of the probe scene is put back')
})

test('chip de cámara en plena sonda: cancela y deja la cámara elegida, no la de antes de la sonda', () => {
  const w = new World()
  w.startProbe()
  w.onCameraSet('platform')
  assert.equal(w.probe, null)
  assert.equal(w.camera, 'platform')
  assert.equal(w.season, 'spring')
})

test('sin sonda: el cambio se aplica y no se avisa de nada', () => {
  const w = new World()
  w.onSeasonSet('autumn')
  w.onCameraSet('cab')
  assert.deepEqual(w.hints, [])
  assert.equal(w.season, 'autumn')
  assert.equal(w.camera, 'cab')
})

// ——— Game does not build under node: the wiring is read from source. ———

const src = readFileSync(new URL('../src/game/Game.ts', import.meta.url), 'utf8')
const body = (name: string) => {
  const from = src.indexOf(`\n  ${name}(`)
  assert.ok(from > 0, name)
  return src.slice(from, src.indexOf('\n  }\n', from))
}

test('los seis mandos del jugador que cambian escena o cámara pasan por byPlayer', () => {
  assert.match(src, /import \{ playerSceneChange \} from '\.\/probeGuard'/)
  assert.match(body('private byPlayer'), /playerSceneChange\(this\.probe !== null, \(\) => this\.abortProbe\('scene'\), apply\)/)
  // The notice says what happened: «paused midway» would be false here, and pausing keeps its own wording.
  assert.match(body('private abortProbe'), /reason === 'scene' \? 'probe\.cancelled\.scene' : 'probe\.cancelled'/)
  assert.match(src, /if \(p && this\.probe\) this\.abortProbe\(\)/)
  for (const cb of ['onTimeScaleChange: \\(pace\\)', 'onTimeSet: \\(hour\\)', 'onSeasonSet: \\(s\\)', 'onCameraSet: \\(m\\)', 'onWeatherSet: \\(w\\)', 'onWeatherAutoSet: \\(\\)']) {
    assert.match(src, new RegExp(`${cb} => this\\.byPlayer\\(`), cb)
  }
})

test('los cambios de la propia sonda no pasan por la guarda (no se cancelaría al arrancar)', () => {
  for (const fn of ['setCameraMode', 'private startProbe', 'private endProbe', 'private applyAtmosphere', 'private applyWeather', 'private setWeatherAuto']) {
    assert.doesNotMatch(body(fn), /byPlayer|playerSceneChange|abortProbe/, fn)
  }
  // And byPlayer has exactly the six callers above.
  assert.equal(src.match(/this\.byPlayer\(/g)?.length, 6)
})
