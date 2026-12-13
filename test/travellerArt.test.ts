import test from 'node:test'
import assert from 'node:assert/strict'
import { CLOTH_INK, drawTraveller, travellerFabric } from '../src/game/travellerArt.ts'

// The atlas baker needs no fonts or images. Keep a record of the absolute
// M/L/Q/H/V contours and apply the canvas transform to each control point.
// Bézier curves remain inside the convex hull of those points.
class Outline {
  static count = 0
  points: number[] = []
  constructor(path: string) {
    Outline.count++
    const tokens = path.match(/[a-z]|-?(?:\d*\.)?\d+/gi)!
    let x = 0, y = 0, mode = ''
    for (let i = 0; i < tokens.length;) {
      if (/^[A-Za-z]$/.test(tokens[i])) mode = tokens[i++]
      if (mode === 'Z') continue
      assert.ok(['M','L','Q','H','V'].includes(mode))
      if (mode !== 'V') x = Number(tokens[i++])
      if (mode !== 'H') y = Number(tokens[i++])
      this.points.push(x, y)
    }
  }
}

class Cell {
  inks = new Set<string>()
  set fillStyle(v: string) { this.inks.add(v) }
  set strokeStyle(v: string) { this.inks.add(v) }
  private matrix = [1,0,0,1,0,0]
  stack: number[][] = []
  minX = Infinity
  maxX = -Infinity
  minY = Infinity
  maxY = -Infinity
  signature = 0
  save() { this.stack.push(this.matrix) }
  restore() { this.matrix = this.stack.pop()! }
  transform(a: number, b: number, c: number, d: number, x: number, y: number) {
    const [u,v,w,h,l,t] = this.matrix
    this.matrix = [u*a+w*b,v*a+h*b,u*c+w*d,v*c+h*d,u*x+w*y+l,v*x+h*y+t]
  }
  translate(x: number, y: number) { this.transform(1,0,0,1,x,y) }
  scale(x: number, y: number) { this.transform(x,0,0,y,0,0) }
  rotate(r: number) { this.transform(Math.cos(r),Math.sin(r),-Math.sin(r),Math.cos(r),0,0) }
  beginPath() {}
  moveTo(x: number, y: number) {
    const [u,v,w,h,l,t] = this.matrix
    const px = u*x+w*y+l, py = v*x+h*y+t
    this.minX = Math.min(this.minX,px)
    this.maxX = Math.max(this.maxX,px)
    this.minY = Math.min(this.minY,py)
    this.maxY = Math.max(this.maxY,py)
    this.signature = Math.imul(this.signature ^ Math.round(32*(px+py*23)), 16777619)
  }
  lineTo(x: number, y: number) { this.moveTo(x,y) }
  quadraticCurveTo(x: number, y: number, a: number, b: number) { this.moveTo(x,y); this.moveTo(a,b) }
  ellipse(x: number, y: number, rx: number, ry: number) {
    for (const dx of [-rx,rx]) for (const dy of [-ry,ry]) this.moveTo(x+dx,y+dy)
  }
  fill(path?: Outline) {
    if (path) for (let i = 0; i < path.points.length; i += 2) this.moveTo(path.points[i],path.points[i+1])
  }
  stroke(path: Outline) { this.fill(path) }
}

test('the 16 commuters fit the trimmed sheet in every pose, share contours and keep a planted foot', () => {
  const prior = Object.getOwnPropertyDescriptor(globalThis,'Path2D')
  Object.defineProperty(globalThis,'Path2D',{ value: Outline, configurable: true })
  try {
    const rows = [0,1,2,3,4,5,6,7,11,12,13,14,15,16,17,18]
    const counts: number[] = []
    for (const repeat of [false,true]) {
      for (const row of rows) {
        const signatures = new Set<number>()
        for (let pose = 0; pose < 18; pose++) {
          const pair = [false,true].map(wet => {
            const c = new Cell()
            const scale = repeat ? 0.54 : 1
            c.scale(scale,scale)
            c.translate(-20,0)
            // Direct portraits (the painted vendors) keep actual colours.
            // Only the sprite sheet asks for the two dyeable inks.
            drawTraveller(c as unknown as CanvasRenderingContext2D,row,pose,wet,repeat)
            const label = 'row ' + row + ' pose ' + pose + ' wet ' + wet
            assert.equal(c.inks.has(CLOTH_INK),repeat,label)
            if (!repeat) assert.ok(c.inks.has(travellerFabric(row,0)),label)
            else {
              const keys = [...c.inks].filter(hex => {
                const red = parseInt(hex.slice(1,3),16)
                const green = parseInt(hex.slice(3,5),16)
                const blue = parseInt(hex.slice(5,7),16)
                return green > Math.max(red,blue)
              })
              assert.equal(keys.length,2,label)
            }
            assert.equal(c.stack.length,0,label)
            assert.ok(c.minX >= 0 && c.maxX <= 88*scale,label)
            assert.ok(c.minY > 0 && Math.abs(c.maxY - 182*scale) < 1e-6,label)
            return c.signature
          })
          signatures.add(pair[0])
          assert.equal(pair[0] === pair[1], [3,5,14].includes(row))
        }
        assert.equal(signatures.size,18,'distinct poses for row ' + row)
      }
      counts.push(Outline.count)
    }
    assert.equal(counts[0],counts[1])
    assert.ok(counts[0] < 180)
  } finally {
    if (prior) Object.defineProperty(globalThis,'Path2D',prior)
    else Reflect.deleteProperty(globalThis,'Path2D')
  }
})
