import * as THREE from 'three'
import { FUJI, fujiRadiusAt } from './ridgeLayout.ts'
import { hashString, mulberry32 } from './Rng.ts'
import { tagGroup } from './worldHash.ts'

// Trade height samples for more meridians. The total stays at 2,496
// triangles in either season. Both snowlines belong to the same surface.
const SIDES = 96
const WINTER_LINE = .28
const REGULAR_LINE = .55
const heights = [0, -FUJI.baseY / FUJI.h, .17, WINTER_LINE, .4, REGULAR_LINE, .64, .72, .79, .85, .91, .95, .976, 1]

// A single strip wrapped round the cone. The pale fans and the narrower
// rock outcrops are drawn into the same print, so they cannot fight for
// depth. Paint across the seam and let the mip chain merge distant marks.
export function fujiFolds() {
  const rand = mulberry32(hashString('fuji-folds'))
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 128
  const c = canvas.getContext('2d')!
  c.fillStyle = '#fff'
  c.fillRect(0, 0, canvas.width, canvas.height)
  function fan(x: number, y: number, w: number, h: number, drift: number, ink: string) {
    c.fillStyle = ink
    for (const shift of [0, x < canvas.width / 2 ? canvas.width : -canvas.width]) {
      const px = x + shift
      if (px < -80 || px > canvas.width + 80) continue
      c.beginPath()
      c.moveTo(px, y)
      c.lineTo(px + drift * .42 + w * .27, y + h * .38)
      c.lineTo(px + drift * .32 + w * .05, y + h * .3)
      c.lineTo(px + drift * .9 + w * .55, y + .86 * h)
      c.lineTo(px + drift * 1.15 + w * .22, y + h * 1.45)
      c.lineTo(px + drift * .9 - w * .46, y + h)
      c.lineTo(px + drift * .51 - w * .38, y + h * .56)
      c.lineTo(px + drift * .66 - w * .17, y + h * .63)
      c.fill()
    }
  }
  for (let x = 0; x < canvas.width; x += 13 + 36 * rand()) {
    const y = 3 + rand() * 41, w = 17 + rand() * 27, d = (rand() - .5) * 38
    fan(x, y, w, 109 - y, d, '#99afd56b')
    fan(x, y + 14, w * .62, 95 - y, d - 2, '#8294b79e')
    fan(x + 2, y + 27, w * .29, 80 - y, d + 2, '#586789a4')
  }
  for (let i = 0; i < 235; i++) {
    const y = rand() * 116
    fan(rand() * canvas.width, y, 1 + rand() * 6, 6 + rand() * 36, 10 * rand() - 6, i % 3 ? '#6d83a453' : '#fffcf3ac')
  }
  // Dissolve the ink into the foothills below the snowfield.
  const wash = c.createLinearGradient(0, 94, 0, canvas.height)
  wash.addColorStop(0, '#ffffff00')
  wash.addColorStop(1, '#ffffff')
  c.fillStyle = wash
  c.fillRect(0, 94, canvas.width, canvas.height - 94)
  const map = new THREE.CanvasTexture(canvas)
  map.name = 'fuji-folds'
  map.wrapS = THREE.RepeatWrapping
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

function slope(rows: number[], snow: boolean) {
  const geo = new THREE.LatheGeometry(rows.map(h => new THREE.Vector2(fujiRadiusAt(h), h * FUJI.h)), SIDES)
  const pos = geo.attributes.position
  const colors = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3)
  for (let side = 0; side <= SIDES; side++) {
    // Close the last meridian exactly. Snow collects in long gullies;
    // a few rock spurs reach almost to the irregular crown.
    const a = (side % SIDES) * 2 * Math.PI / SIDES
    const fold = .5 * Math.sin(9 * a + .2) + .32 * Math.sin(21 * a + .4) + .18 * Math.sin(38 * a)
    const drop = .049 * fold + .019 * Math.sin(30 * a) - .032
    const lip = .013 * Math.abs(Math.sin(3 * a)) + .009 * Math.abs(Math.sin(10 * a))
    const shade = .5 + .5 * Math.cos(a - 3.65)
    for (let j = 0; j < rows.length; j++) {
      const t = rows[j]
      const atSnowline = t === REGULAR_LINE || t === WINTER_LINE
      const h = t === 1 ? 1 - lip : atSnowline ? t + drop : t
      const r = fujiRadiusAt(h)
      const phi = a + (1 - t) * .084 * Math.sin(5 * a + 3 * t)
      const i = side * rows.length + j
      pos.setXYZ(i, Math.sin(phi) * r, h * FUJI.h, Math.cos(phi) * r)
      // Share v=.25 at the seam in both seasons. The lower quarter of
      // the print fades into exposed rock.
      const v = snow ? .25 + .75 * (t - rows[0]) / (1 - rows[0]) : .25 * t / rows[rows.length - 1]
      geo.attributes.uv.setXY(i, side / SIDES, v)
      const ridge = THREE.MathUtils.smoothstep(fold + .22 * Math.sin(25 * a + 8 * t), -.24, .8)
      if (snow) {
        const shadow = .59 * shade + .08 * (1 - t) + .24 * ridge * (1 - THREE.MathUtils.smoothstep(t, .7, .99))
        colors.setXYZ(i, 1.08 - shadow, 1.04 - shadow * .84, 1.03 - shadow * .51)
      } else {
        const light = 1.03 - .45 * shade - .2 * ridge
        colors.setXYZ(i, light, light, .18 + .86 * light)
      }
    }
  }
  geo.setAttribute('color', colors)
  geo.computeVertexNormals()
  return geo
}

/**
 * At 5,000 units a depth step can be wider than five world units. Even a
 * snow shell inflated by 4% fought the rock at the summit. Split the same
 * surface at a shared rim instead. Only the two adjoining halves ever draw.
 */
export function makeFuji(rock: THREE.Material, snow: THREE.Material) {
  function split(row: number) {
    return { rock: slope(heights.slice(0, row + 1), false), snow: slope(heights.slice(row), true) }
  }
  const regular = split(heights.indexOf(REGULAR_LINE))
  const winter = split(heights.indexOf(WINTER_LINE))
  const body = tagGroup(new THREE.Mesh(regular.rock, rock), 'fuji-body')
  const cap = tagGroup(new THREE.Mesh(regular.snow, snow), 'fuji-snow')
  const winterCap = tagGroup(new THREE.Mesh(winter.snow, snow), 'fuji-snow')
  for (const mesh of [body, cap, winterCap]) mesh.position.set(FUJI.x, FUJI.baseY, FUJI.z)
  winterCap.visible = false
  return {
    body, cap, winterCap,
    setWinter(on: boolean) {
      body.geometry = on ? winter.rock : regular.rock
      cap.visible = !on
      winterCap.visible = on
    },
  }
}
