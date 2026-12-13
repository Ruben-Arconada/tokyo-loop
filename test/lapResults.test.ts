import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Track } from '../src/game/Track.ts'
import { Train, type TrainRunState } from '../src/game/Train.ts'
import { STATIONS } from '../src/data/stations.ts'
import { startsNewLap } from '../src/game/lapResults.ts'

// ————————————————————————————————————————————————————————————————
// The line diagram's grades were never wiped: the second lap showed last
// lap's notes on the stations ahead. The rule runs here against the REAL
// Train's events, wired the way Game wires them (paint on onStopped/onMissed,
// clear per startsNewLap), with a map standing in for the dots. Then the
// wiring, read from source.
// ————————————————————————————————————————————————————————————————

const N = STATIONS.length
const track = new Track()

function rig(origin = 0) {
  const dots = new Map<number, string>()
  const log: string[] = []
  const train = new Train(track, {
    onDepartAnnounce: (cur) => {
      if (startsNewLap({ kind: 'departed', from: cur }, origin)) {
        dots.clear()
        log.push(`clear@depart${cur}`)
      }
    },
    onStopped: (idx, r) => dots.set(idx, r.grade),
    onMissed: (idx) => {
      if (startsNewLap({ kind: 'missed', station: idx }, origin)) {
        dots.clear()
        log.push(`clear@miss${idx}`)
      }
      dots.set(idx, 'missed')
    },
  })
  return { train, dots, log }
}

/** Stops at `idx` (from 10 u short, at a stand), opens, boards and closes; returns the dots seen at the platform. */
function serve(train: Train, dots: Map<number, string>, idx: number) {
  // Read through a call: an assert on train.state would narrow it for the loops below.
  const state = (): TrainRunState => train.state
  train.jumpToApproach(idx, 10)
  train.update(1 / 60)
  assert.equal(train.state, 'stopped')
  assert.ok(train.requestDoorAction())
  const atPlatform: string[] = []
  for (let i = 0; i < 60 * 60 && !train.boardingComplete; i++) {
    train.update(1 / 60)
    atPlatform.push([...dots.keys()].join(','))
  }
  assert.ok(train.requestDoorAction())
  for (let i = 0; i < 60 * 10 && state() !== 'running'; i++) {
    train.update(1 / 60)
    if (state() !== 'running') atPlatform.push([...dots.keys()].join(','))
  }
  assert.equal(state(), 'running')
  return atPlatform
}

function rollThrough(train: Train, idx: number) {
  train.jumpToApproach(idx, 120)
  train.speedKmh = 90
  train.setNotch(5)
  for (let i = 0; i < 60 * 30 && train.targetStationIndex === idx; i++) train.update(1 / 60)
  assert.notEqual(train.targetStationIndex, idx)
}

test('cierre de vuelta en Nagoya: su nota se ve toda la parada y al salir se borran todas', () => {
  const { train, dots, log } = rig()
  serve(train, dots, 5)
  rollThrough(train, 7)
  assert.deepEqual([...dots.keys()].sort((a, b) => a - b), [5, 7])
  const seen = serve(train, dots, 0)
  // Every frame at the platform, doors open and closing, Nagoya's note is there with the lap's.
  assert.ok(seen.length > 0 && seen.every((k) => k === '5,7,0'), 'Nagoya is painted on arrival and stays the whole dwell')
  assert.deepEqual([...dots.keys()], [], 'leaving Nagoya starts a clean lap')
  assert.deepEqual(log, ['clear@depart0'])
})

test('salir de cualquier otra estación no borra nada', () => {
  const { train, dots, log } = rig()
  serve(train, dots, 3)
  serve(train, dots, N - 1) // the last station, whose next stop is Nagoya
  assert.deepEqual([...dots.keys()], [3, N - 1])
  assert.deepEqual(log, [])
})

test('pasar Nagoya de largo también empieza vuelta: las demás se borran y su rojo se queda a la vista', () => {
  const { train, dots, log } = rig()
  serve(train, dots, 12)
  rollThrough(train, 0)
  assert.deepEqual([...dots.entries()], [[0, 'missed']])
  assert.deepEqual(log, ['clear@miss0'])
})

test('arranque de partida y «Ir a una estación»: ningún borrado', () => {
  const { train, dots, log } = rig()
  // The game starts at Nagoya, 'running', with no stop: the first departure fires nothing.
  train.setNotch(5)
  for (let i = 0; i < 60 * 20; i++) train.update(1 / 60)
  serve(train, dots, 8)
  train.jumpToApproach(0, 300) // the sheet, towards Nagoya
  train.jumpToApproach(20, 300)
  assert.deepEqual([...dots.keys()], [8])
  assert.deepEqual(log, [])
})

test('al salir desde Uji la vuelta se reinicia en Uji, incluso si se pasa de largo', () => {
  const { train, dots, log } = rig(8)
  train.departFrom(8)
  serve(train, dots, 23)
  serve(train, dots, 0)
  assert.deepEqual([...dots.keys()], [23, 0])
  serve(train, dots, 8)
  assert.equal(dots.size, 0)
  serve(train, dots, 0)
  rollThrough(train, 8)
  assert.deepEqual([...dots.entries()], [[8, 'missed']])
  assert.deepEqual(log, ['clear@depart8', 'clear@miss8'])
})

// ——— Game and UI do not build under node: the wiring is read from source. ———

test('cableado: Game borra al salir de Nagoya y antes de pintar el rojo de Nagoya; UI quita las cuatro notas', () => {
  const src = readFileSync(new URL('../src/game/Game.ts', import.meta.url), 'utf8')
  assert.match(src, /import \{ startsNewLap \} from '\.\/lapResults'/)
  const dep = src.slice(src.indexOf('onDepartAnnounce: (cur, next) => {'), src.indexOf('onArrivingAnnounce:'))
  assert.match(dep, /if \(startsNewLap\(\{ kind: 'departed', from: cur \}, this\.train\.originStationIndex\)\) this\.ui\.clearStationResults\(\)/)
  const miss = src.slice(src.indexOf('onMissed: (idx) => {'), src.indexOf('onDoorsOpen:'))
  const clear = miss.indexOf("if (startsNewLap({ kind: 'missed', station: idx }, this.train.originStationIndex)) this.ui.clearStationResults()")
  const paint = miss.indexOf("this.ui.setStationResult(idx, 'missed')")
  assert.ok(clear > 0 && paint > clear, 'cleared BEFORE the miss is painted')
  // Nobody else clears: not the jump, not a stop.
  assert.equal(src.match(/clearStationResults\(\)/g)?.length, 2)

  const ui = readFileSync(new URL('../src/ui/UI.ts', import.meta.url), 'utf8')
  const m = ui.match(/\n  clearStationResults\(\) \{\n([^]*?)\n  \}\n/)
  assert.ok(m, 'UI.clearStationResults exists')
  assert.match(m[1], /for \(const dot of this\.stationDots\) dot\.classList\.remove\('grade-perfect', 'grade-good', 'grade-ok', 'grade-miss'\)/)
})
