import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { Track } from '../src/game/Track.ts'
import { TrainConsist, CAR_LEN, CAR_OFFSETS, FLOOR_Y, NOSE_LEN, WINDSCREEN } from '../src/game/TrainConsist.ts'
import { HEAD } from '../src/game/showaExterior.ts'

// The train itself, built the way Game builds it. Its body texture is a
// canvas: node has none, so a canvas that accepts every call and draws nothing.
{
  const ctx = new Proxy({}, {
    get: (_, key) => key === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {},
    set: () => true,
  })
  const g = globalThis as unknown as { document?: unknown }
  g.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) }
}

const track = new Track()
const light = new T.SpotLight()
const scene = new T.Scene()
const train = new TrainConsist(scene,track,true,false,true,false)
const ride = {pitch:.007,roll:-.026,sway:.042,heave:.019}
const poses = [ride,ride,ride]
const point = new T.Vector3(), aim = new T.Vector3(), inv = new T.Matrix4()
function checkLenses() {
  const arr = train.headlampMatrices!
  const mid = new T.Vector3().fromArray(arr,12).lerp(new T.Vector3().fromArray(arr,28),.5)
  assert.ok(mid.distanceTo(light.position)<.001,'El haz debe coincidir con las lentes al milímetro')
  inv.copy(train.carMatrix(0)).invert()
  point.copy(light.position).applyMatrix4(inv)
  aim.setFromMatrixPosition(light.target.matrixWorld).applyMatrix4(inv)
  assert.ok(Math.abs(point.x)<1e-8 && Math.abs(point.y-HEAD.y)<1e-8)
  assert.ok(Math.abs(point.z-(CAR_LEN/2+WINDSCREEN.z+.2))<1e-8)
  assert.ok(Math.abs(aim.x)<1e-8 && Math.abs(aim.y-.3)<1e-8 && Math.abs(aim.z-point.z-60)<1e-8)
}
test('El foco apunta hacia delante y coincide con ambas lentes a lo largo de toda la vuelta',()=>{
  train.setVisible(true)
  for(let n=0;n<512;n++){
    const t=n/512
    train.update(t,0,'right',1,poses)
    train.aimHeadlight(light,t,ride)
    checkLenses()
  }
})
test('Al pasar de la cabina al andén tras cruzar el cierre del circuito, la luz no salta ni usa matrices antiguas',()=>{
  train.setVisible(true)
  train.update(.43,0,'left',1)
  for (const t of [.999999,0,.1,.79]) {
    train.setVisible(false)
    train.update(t,0,'left',1,poses)
    assert.equal(train.headlampMatrices,null)
    train.aimHeadlight(light,t,ride)
    const p=light.position.clone(),q=light.target.position.clone()
    train.setVisible(true)
    train.update(t,0,'left',1,poses)
    checkLenses()
    train.aimHeadlight(light,t,ride)
    assert.ok(p.equals(light.position) && q.equals(light.target.position))
  }
})
test('El foco del tren clásico también nace en el testero delantero, a la altura de sus luces bajas',()=>{
  const classic = new TrainConsist(new T.Scene(),track,true,false,false,false)
  classic.setVisible(true)
  classic.update(.2,0,'left',1)
  classic.aimHeadlight(light,.2)
  point.copy(light.position).applyMatrix4(inv.copy(classic.carMatrix(0)).invert())
  assert.ok(Math.abs(point.y-(FLOOR_Y+.05))<1e-8 && Math.abs(point.z-CAR_LEN/2-NOSE_LEN)<1e-8)
  assert.ok(Math.abs(CAR_OFFSETS[0]+CAR_LEN/2+WINDSCREEN.z+.2-29.91)<1e-8)
})
