import test from 'node:test'
import assert from 'node:assert/strict'
import { CHECK_ROUTE, RideCheck } from '../src/game/rideCheck.ts'
import { Track } from '../src/game/Track.ts'
import { Train } from '../src/game/Train.ts'
import { TOUR, TourMeter, angle } from '../src/game/demoTour.ts'

test('Dos vueltas con el tren real sin rebasar el andén, puntuar ni quedarse inmóvil', () => {
  const track = new Track()
  const train = new Train(track, {onStopped:()=>assert.fail('parada'),onMissed:()=>assert.fail('rebase')})
  const m = new TourMeter()
  assert.equal(new Set(TOUR.map(s=>s.place)).size, 8)
  assert.equal(new Set(TOUR.map(s=>s.camera)).size, 3)
  for (let i=0;i<2*TOUR.length;i++) {
    const s=m.shot
    train.jumpToApproach(s.station,s.from)
    train.prevSpeedKmh=train.speedKmh=s.speed
    assert.ok(Math.abs(train.distanceToTarget-s.from)<.001)
    const from = track.markerFor(train.currentStationIndex).tFraction
    const to = track.markerFor(s.station).tFraction
    assert.ok(((to-from+1)%1)*track.getLength()>s.from)
    let steps=0
    while(train.distanceToTarget>s.until) {
      assert.ok(++steps<1800,s.place)
      train.update(1/60)
      const r=m.sample(1000/60,train.distanceToTarget)
      if (r) assert.equal(r.place,s.place)
    }
    assert.ok(steps>420)
    assert.equal(m.index,(i+1)%TOUR.length)
    assert.equal(angle(s,s.from+10),s.yaw)
    assert.equal(angle(s,0),s.yaw+s.pan)
    if(i<TOUR.length) console.log(s.place, (steps/60).toFixed(2),'s')
  }
  assert.equal(m.lap,3)
})
test('El corte se incluye en el total, con su propio p95 y el punto de mayor espera', () => {
  const m=new TourMeter()
  m.sample(Number.NaN,300)
  m.sample(1100,300)
  for(let i=0;i<59;i++) m.sample(16, 200-i)
  const r=m.sample(56,5)!
  assert.equal(r.total.frames,61)
  assert.equal(r.total.over50,2)
  assert.equal(r.slowestAt,300)
  assert.equal(r.entry.worst,1100)
  assert.equal(r.travel.over50,1)
  // 250 ms of warmup credit plus 47 intervals of 16 ms. Of the 13
  // intervals left in travel, the nearest-rank p95 is the last one.
  assert.equal(r.entry.frames,48)
  assert.equal(r.travel.frames,13)
  assert.equal(r.travel.p95,56)
  assert.equal(m.sample(30,200,true)!.skipped,true)
  assert.equal(m.index,2)
})

test('El corte de 794 ms conserva su tiempo y las dos herramientas cuentan 33 imágenes en marcha', () => {
  const meter = new TourMeter()
  const check = new RideCheck({progress() {}, done() {}}, 1280, 720)
  const travel = []
  for (const _leg of CHECK_ROUTE) {
    for (const ms of [NaN, -1, Infinity, 0, 794, ...Array(79).fill(16)]) {
      meter.sample(ms, 200)
      check.sample(ms, 200)
    }
    const result = meter.sample(16, 0)!
    check.sample(16, 0)
    assert.equal(result.entry.worst, 794)
    assert.equal(result.entry.frames, 48)
    assert.equal(result.travel.frames, 33)
    assert.equal(result.total.ms, 794 + 80 * 16)
    assert.equal(result.total.ms, result.entry.ms + result.travel.ms)
    travel.push(result.travel)
  }
  assert.deepEqual(check.report(false)!.legs, travel)
})

test('Un corte manual y el límite exacto reinician el calentamiento', () => {
  const meter = new TourMeter()
  for (let i=0; i<4; i++) meter.sample(250, 300)
  assert.equal(meter.sample(17, 200, true)!.travel.frames, 1)
  assert.equal(meter.sample(1210, 200, true)!.entry.worst, 1210)
  assert.equal(meter.sample(16, 0)!.travel.frames, 0)
})
