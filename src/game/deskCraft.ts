/** Static print and contact shading for the JL 301. These passes share the
 * existing canvas sheets, including their mipmaps and room lighting. */
import * as THREE from 'three'
import { mulberry32 } from './Rng.ts'

type Ink = string | CanvasGradient
type Ctx = CanvasRenderingContext2D

function band(ctx: Ctx, x: number, y: number, dx: number, dy: number, stops: [number, string][]) {
  const gradient = ctx.createLinearGradient(x, y, x + dx, y + dy)
  for (const [t, ink] of stops) gradient.addColorStop(t, ink)
  return gradient
}

function disc(ctx: Ctx, x: number, y: number, r: number, ink: Ink) {
  ctx.fillStyle = ink
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
}

/** 3.44 × .99 m of painted steel. Match texel density in both directions
 * so a circle under a handle stays round and the edge never streaks. */
export const WORKTOP = { x: 8, y: 148, w: 139, h: 40 } as const

/** A quiet, matt lining with a diffuse reflection from the side windows.
 * The old tiled scratch marks looked like snow even with clear skies. */
export function paintLining(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 4
  canvas.height = 64
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = band(ctx, 0, 0, 0, 64, [
    [0, '#1b231f'], [.23, '#36423a'], [.48, '#485142'], [.78, '#343b32'], [1, '#1b211e'],
  ])
  ctx.fillRect(0, 0, 4, 64)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

// Key centres on the 144 px panel atlas, also used to mount the 3D caps.
export const KEY_BANK = { x: -.045, height: 144, emergency: 32, door: 86 } as const

/** Light through the windscreen catches the rolled lip. Keep the wells
 * dark and wear the paint only at the rim and where fingers find the button. */
export function finishEnamel(ctx: Ctx, width: number, X: (metres: number) => number, button: boolean) {
  ctx.save()
  const rnd = mulberry32(0x301ba5e)
  ctx.fillStyle = band(ctx, 0, 0, width, 0, [
    [0, '#00100891'], [.13, '#00292812'], [.32, '#ffefce21'], [.56, '#12202307'],
    [.79, '#7a98690e'], [1, '#061918a8'],
  ])
  ctx.fillRect(0, 0, width, 144)
  ctx.fillStyle = band(ctx, 0, 0, 0, 23, [
    [0, '#060f0feb'], [.24, '#172d2a'], [.34, '#cad8b6'], [.39, '#92b19d'],
    [.5, '#324e41'], [.65, '#06161669'], [1, '#04171600'],
  ])
  ctx.fillRect(0, 0, width, 22)
  for (let i = 0; i < 80; i++) {
    ctx.fillStyle = i % 2 ? '#f2d19883' : '#20291894'
    ctx.fillRect(rnd() * width, 7 + rnd() * 4, 1 + rnd() * 4, 1)
  }

  // Light from the two hoods. Only touch the panel around the openings.
  const wash = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.save()
    ctx.translate(x,y)
    ctx.scale(w,h)
    const light = ctx.createRadialGradient(0,0,0,0,0,1)
    light.addColorStop(0, color)
    light.addColorStop(1, 'rgba(255,199,119,0)')
    ctx.fillStyle = light
    ctx.fillRect(-1,-1,2,2)
    ctx.restore()
  }
  for(const x of [X(-1.02), X(.94)]) {
    wash(x,25,142,100,'#dca06566')
    ctx.fillStyle = band(ctx,x-89,0,178,0,[[0,'#705a3a'],[.11,'#ebc488'],[.34,'#ebd1a1'],[.85,'#d9aa6c'],[1,'#655335']])
    ctx.fillRect(x-89, 15, 178, 5)
    ctx.fillStyle='#ffedb9'
    ctx.fillRect(x-80,19,160,1.4)
    for (const sign of [-1,1]) {
      disc(ctx,x+sign*84,17.4,1.5,'#4e4b40')
      disc(ctx,x+sign*84,16.9,.8,'#ccc398')
    }
  }
  // Old lacquer catches the light on the rolled edge and at fasteners.
  // Leave the central paint and the printed scales undisturbed.
  for(const xx of [-1.53,-.68,.58]) {
    const x=X(xx)
    for (const y of [26,123]) {
      for(let j=0;j<21;j++) {
        const a = rnd()*Math.PI*2, r=6+rnd()*3
        disc(ctx,x+Math.cos(a)*r,y+Math.sin(a)*r,.35+rnd()*.68,j%3===0?'#ead6a367':'#18201d44')
      }
    }
  }
  // Cartridge seams in the metal. Taller parts shade the pressed steel
  // immediately below them, but the timetable is separate paper.
  for (const [x, y, w] of [[-1.02, 76, 195], [.948, 99, 196], [1.435, 135, 105]]) {
    ctx.fillStyle = band(ctx, 0, y, 0, 10, [[0, '#010808e8'], [1, '#01080800']])
    ctx.fillRect(X(x) - w / 2, y, w, 10)
  }
  ctx.fillStyle = band(ctx, 0, 128, 0, 16, [[0, '#07141500'], [1, '#061110df']])
  ctx.fillRect(0, 128, width, 16)

  if (button) {
    const x = X(KEY_BANK.x)
    // A black rubber gasket and a shallow contact shadow under the red key.
    disc(ctx, x + 1, KEY_BANK.emergency + 2, 22, '#091413')
    disc(ctx, x, KEY_BANK.emergency, 21, '#422f1e')
    ctx.save()
    ctx.translate(0, KEY_BANK.door - 72)
    const seat = ctx.createRadialGradient(x, 74, 13, x + 1, 76, 32)
    seat.addColorStop(0, '#03070b')
    seat.addColorStop(.54, '#050e0ff2')
    seat.addColorStop(1, '#01090900')
    disc(ctx, x + 1, 76, 32, seat)
    // A rubbed alloy collar, soft on the side the glove approaches from.
    disc(ctx, x, 72, 26, band(ctx, x - 12, 47, 15, 50, [
      [0, '#0f1717'], [.48, '#071012'], [.82, '#8e7756'], [1, '#ddc39c'],
    ]))
    disc(ctx, x, 72, 24.5, '#071416')
    for (let i = 0; i < 26; i++) {
      const t = 1.8 + rnd() * 1.8, r = 25 + rnd() * 5
      ctx.fillStyle = i % 2 ? '#f3cd863f' : '#0a0c0a55'
      ctx.fillRect(x + Math.cos(t) * r, 72 + Math.sin(t) * r, 2, 1)
    }
    ctx.fillStyle = '#172423'
    ctx.fillRect(x - 16, 99, 32, 13)
    ctx.fillStyle = '#efe7c8'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'bold 12px "Hiragino Sans", "Yu Gothic", sans-serif'
    ctx.fillText('ドア', x, 106)
    for (const dx of [-21, 21]) {
      disc(ctx, x + dx, 103, 3.5, '#111615')
      disc(ctx, x + dx, 102, 2.4, '#a29978')
      ctx.fillStyle = '#282a22'
      ctx.fillRect(x + dx - 2, 101, 4, 1)
    }
    ctx.restore()
  }
  // Each return has its own swatch, separated by wide mip gutters.
  ctx.fillStyle = band(ctx, 0, 150, 0, 36, [
    [0, '#172622'], [.12, '#2b4139'], [.28, '#495e54'], [.93, '#253b34'], [1, '#162622'],
  ])
  ctx.fillRect(0, 144, width, 48)
  ctx.fillStyle = band(ctx, 0, 150, 0, 36, [
    [0, '#4c6355'], [.10, '#889683'], [.17, '#3c5249'], [.62, '#263a32'], [.85, '#192724'], [1, '#101e1c'],
  ])
  ctx.fillRect(672, 144, 192, 48)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(880, 144, 144, 48)

  // One uninterrupted field of satin paint. Only the raised housing
  // and the two control bases occlude the light from the windshield.
  const { x, y, w, h } = WORKTOP
  ctx.fillStyle = band(ctx, x, y, 0, h, [
    [0, '#101f1b'], [.19, '#22332a'], [.29, '#303e32'], [.43, '#536550'],
    [.68, '#5e705b'], [.94, '#475745'], [1, '#24372f'],
  ])
  ctx.fillRect(0, 144, 160, 48)
  ctx.fillStyle = band(ctx, x, y, w, 0, [
    [0, '#0d2019ac'], [.09, '#0a1a192b'], [.31, '#d4dbc20b'], [.62, '#b8ddd816'],
    [.86, '#33452a08'], [1, '#000c0b9a'],
  ])
  ctx.fillRect(0, 144, 160, 48)
  // A soft polish follows the hand travel, stronger at the power handle.
  for (const side of [-1,1]) {
    const center = x+w/2+side*25
    ctx.save()
    ctx.translate(center,y+26)
    ctx.scale(side,1)
    const fade = ctx.createRadialGradient(0,0,0,0,0,22)
    fade.addColorStop(0,'#ffecbc00')
    fade.addColorStop(.38,'#f8e4ae08')
    fade.addColorStop(.53,side<0?'#ead7a824':'#eed0a11b')
    fade.addColorStop(.72,'#e1d1b40d')
    fade.addColorStop(1,'#f7d8a300')
    ctx.fillStyle=fade
    ctx.fillRect(-5,-19,30,22)
    ctx.restore()
  }
  wash(x+w*.29, y+31, 31, 16, '#ebd4a521')
  wash(x+w*.78, y+19, 30, 11, '#ffd79c20')
  wash(x+w*.53, y+16, 26, 13, '#94b9b21a')
  // Fine, irregular shifts of sheen in the paint, not rows of scratches.
  for(let i=0;i<980;i++){
    const u=x+rnd()*w,v=y+rnd()*h
    const radius=.12+rnd()*.72
    disc(ctx,u,v,radius,rnd()>.44?'#ffebc204':'#1a251b05')
  }
  for(const center of [x+40,x+96]){
    for(let i=0;i<36;i++){
      const d=(rnd()-.5)*25
      disc(ctx,center+d,y+38.5+rnd()*.85,.18+rnd()*.40,i%2===0?'#dbc59b80':'#21251c87')
    }
  }
  ctx.restore()
}

export function paintHandleWell(ctx: Ctx, x: number, y: number, scaleX: number, scaleY: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scaleX, scaleY)
  const shadow = ctx.createRadialGradient(0, 0, .13, 0, .016, .205)
  shadow.addColorStop(0, '#030a0add')
  shadow.addColorStop(.33, '#04100f83')
  shadow.addColorStop(1, '#03160c00')
  disc(ctx, 0, .025, .24, shadow)
  ctx.restore()
}

// The spare alpha channel is a lamp mask on this opaque mesh. The
// coefficients combine with the existing night and tunnel factors.
export function lampMask(ctx: Ctx, X: (metres:number)=>number) {
  ctx.save()
  const wash = (x:number,y:number,w:number,h:number,amount:number)=>{
    ctx.save()
    ctx.translate(x,y)
    ctx.scale(w,h)
    const ramp=ctx.createRadialGradient(0,0,0,0,0,1)
    ramp.addColorStop(0,'rgba(0,0,0,'+amount+')')
    ramp.addColorStop(.43,'rgba(0,0,0,'+amount*.65+')')
    ramp.addColorStop(1,'transparent')
    ctx.fillStyle=ramp
    ctx.fillRect(-1,-1,2,2)
    ctx.restore()
  }
  ctx.globalCompositeOperation='destination-out'
  ctx.beginPath()
  ctx.rect(0,0,1024,143)
  ctx.clip()
  for (const x of [X(-1.02),X(.94)]) {
    wash(x,18,119,12,.62)
    wash(x,29,152,96,.29)
  }
  // The left strip is just outside the narrow phone view. Its light also
  // catches the rolled edge above the speedometer, never the printed dial.
  wash(X(-.56),13,164,18,.30)
  wash(X(-.62),35,114,80,.18)
  wash(X(1.40), 54, 100,110,.48)
  ctx.restore()
  ctx.save()
  ctx.globalCompositeOperation='destination-out'
  ctx.beginPath()
  ctx.rect(0,145,160,47)
  ctx.clip()
  const {x,y,w}=WORKTOP
  wash(x+w*.224,y+18,25,18,.38)
  wash(x+w*.786,y+18,26,18,.55)
  wash(x+w*.39,y+18,20,19,.32)
  wash(x+w*.576,y+14,10,9,.13)
  ctx.restore()
}

/** Switch plates sit underneath the five real three-dimensional toggles. */
export function paintSwitchPlate(ctx: Ctx, cx: number) {
  ctx.fillStyle = band(ctx, cx - 63, 0, 126, 0, [
    [0, '#142023'], [.04, '#7c8878'], [.1, '#43564d'], [.8, '#27342e'], [1, '#101e1c'],
  ])
  ctx.fillRect(cx - 63, 14, 126, 166)
  ctx.fillStyle = '#cabf9d'
  ctx.fillRect(cx - 56, 20, 112, 42)
  ctx.fillStyle = '#f9f1d8'
  ctx.fillRect(cx - 56, 20, 112, 4)
  const ring = band(ctx, cx - 24, 72, 46, 63, [
    [0, '#ecede1'], [.22, '#7f9891'], [.42, '#253531'], [.74, '#a8ac93'], [1, '#43443c'],
  ])
  disc(ctx, cx + 3, 115, 36, '#11211d')
  disc(ctx, cx, 107, 35, ring)
  disc(ctx, cx, 107, 27, '#131c1c')
  disc(ctx, cx, 107, 21, '#030707')
}

// The last 80 pixels of the timetable sheet hold a small silk keepsake.
export const PAPER_WIDTH = 300
export const FORM_WIDTH = 176
export const CHARM = { x: 306, y: 8, w: 76, h: 142 } as const

/** Paper curl, spring clip and the operator's pencil marks on the margin. */
export function finishPaper(ctx: Ctx) {
  ctx.save()
  ctx.fillStyle = band(ctx, 0, 0, 385, 35, [
    [0, '#50351c70'], [.05, '#744d2317'], [.36, '#ffd1832a'],
    [.77, '#fff3d127'], [.92, '#75482423'], [1, '#493d295e'],
  ])
  ctx.fillRect(0, 0, 384, 512)
  ctx.fillStyle = band(ctx, 0, 290, 0, 20, [[0, '#59482900'], [.49, '#845a301f'], [.56, '#ffffed80'], [1, '#fffff400']])
  ctx.fillRect(0, 290, 384, 20)
  ctx.lineWidth = 6
  ctx.lineCap = 'round'
  ctx.strokeStyle = '#b73e32de'
  ctx.beginPath()
  ctx.moveTo(29, 134)
  ctx.lineTo(39, 144)
  ctx.lineTo(59, 119)
  ctx.stroke()
  ctx.beginPath()
  ctx.ellipse(315, 185, 42, 19, -.09, .3, 6.95)
  ctx.stroke()
  // Vermilion inspection seal on the blank title margin.
  ctx.strokeStyle = ctx.fillStyle = '#b34536'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.arc(344, 42, 19, 0, Math.PI * 2)
  ctx.stroke()
  ctx.font = 'bold 24px "Hiragino Sans", "Yu Gothic", sans-serif'
  ctx.fillText('済', 344, 43)
  ctx.fillStyle = band(ctx, 0, 21, 0, 20, [[0, '#170c00b3'], [1, '#28170100']])
  ctx.fillRect(117, 18, 156, 23)
  ctx.fillStyle = band(ctx, 0, 0, 0, 25, [
    [0, '#2a302f'], [.4, '#677671'], [.57, '#e8ede1'], [.7, '#c5c6ac'], [1, '#303937'],
  ])
  ctx.fillRect(115, 0, 154, 25)
  for (const x of [133, 251]) {
    disc(ctx, x, 11, 6, '#232d2a')
    disc(ctx, x, 10, 4, '#89948b')
  }
  ctx.restore()
}

/** Leave the edge nearest the touch lever to a pencil rack. Squaring up
 * the timetable keeps the red departure circle in view on a notched phone. */
export function paintPencilRack(ctx: Ctx) {
  ctx.save()
  ctx.fillStyle = band(ctx, FORM_WIDTH, 0, PAPER_WIDTH - FORM_WIDTH, 0, [
    [0, '#0f1614'], [.1, '#47594c'], [.22, '#202d29'], [.92, '#11231f'], [1, '#63756d'],
  ])
  ctx.fillRect(FORM_WIDTH, 0, PAPER_WIDTH - FORM_WIDTH + 1, 512)
  for (const [i, x] of [219, 258].entries()) {
    ctx.save()
    ctx.translate(x, i ? 57 : 29)
    ctx.rotate(i ? .026 : -.015)
    ctx.fillStyle = '#091514'
    ctx.fillRect(-6, 25, 23, 414)
    ctx.fillStyle = '#e5c290'
    ctx.beginPath()
    ctx.moveTo(-9, 56)
    ctx.lineTo(0, 0)
    ctx.lineTo(9, 56)
    ctx.fill()
    ctx.fillStyle = i ? '#6d99ac' : '#c35036'
    ctx.fillRect(-2, 0, 4, 17)
    ctx.fillStyle = band(ctx, -9, 0, 18, 0, [
      [0, i ? '#376b81' : '#ae3929'], [.35, i ? '#a0cee0' : '#fb9660'],
      [.44, i ? '#578ead' : '#e35b36'], [1, i ? '#1b293e' : '#6a221b'],
    ])
    ctx.fillRect(-9, 53, 18, 375)
    ctx.fillStyle = '#edce8f'
    for (const y of [399, 411]) ctx.fillRect(-9, y, 18, 5)
    ctx.restore()
  }
  for (const y of [158, 332]) {
    ctx.fillStyle = '#0a100cb0'
    ctx.fillRect(207, y + 9, 82, 54)
    ctx.fillStyle = band(ctx, 0, y, 0, 47, [[0, '#e1c98a'], [.18, '#ae9a63'], [.74, '#756039'], [1, '#473f2c']])
    ctx.fillRect(207, y, 82, 47)
    for (const x of [214, 282]) disc(ctx, x, y + 24, 4, '#433520')
  }
  ctx.restore()
}

/** A driver's embroidered omamori, pinned on the left jamb. The mesh
 * follows the two folded shoulders. No transparent sprite or extra light. */
export function paintCharm(ctx: Ctx) {
  ctx.save()
  ctx.translate(CHARM.x, CHARM.y)
  ctx.fillStyle = band(ctx, 0, 0, 76, 0, [
    [0, '#551e23'], [.1, '#9a332f'], [.38, '#c7503f'], [.8, '#9c302d'], [1, '#45161d'],
  ])
  ctx.fillRect(-2, -2, 80, 146)
  ctx.fillStyle = '#112939'
  ctx.fillRect(8, 29, 60, 104)
  ctx.strokeStyle = '#ebc577'
  ctx.lineWidth = 3
  ctx.strokeRect(7, 28, 62, 106)
  disc(ctx, 48, 55, 14, '#ee9c54')
  const crest = (ink: string, pts: number[]) => {
    ctx.fillStyle = ink
    ctx.beginPath()
    for (let i = 0; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i+1])
    ctx.closePath()
    ctx.fill()
  }
  crest('#729992', [9,82,32,55,43,55,67,82,67,94,9,94])
  crest('#fff2d0', [18,72,32,55,43,55,58,72,45,67,40,75,35,66,29,71,28,66])
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 ? '#6daba9' : '#285972'
    ctx.fillRect(9, 87 + i * 4, 58, 4)
  }
  ctx.fillStyle = '#fff1c1'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = 'bold 23px "Hiragino Sans", "Yu Gothic", sans-serif'
  ctx.fillText('御守', 38, 117)
  for (let i = 0; i < 142; i += 3) {
    ctx.fillStyle = '#ffe8b318'
    ctx.fillRect(0, i, 76, 1)
  }
  for (const side of [-1, 1]) {
    ctx.strokeStyle = '#f9ebce'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.ellipse(38 + side * 11, 17, 12, 6, -side * .24, 0, Math.PI * 2)
    ctx.moveTo(38, 19)
    ctx.lineTo(38 + side * 8, 35)
    ctx.stroke()
  }
  disc(ctx, 38, 16, 5, '#ebbc64')
  ctx.restore()
}

/** Side panel seen at eye level in free look. The supply is a fixed 1.5 kV. */
export function paintServicePanel(ctx: Ctx) {
  ctx.save()
  const nickel = (y: number, height: number) => band(ctx, 22, y, 85, height, [
    [0, '#d4d7c5'], [.23, '#728782'], [.45, '#e1e4ce'], [.7, '#4e6563'], [1, '#1b2826'],
  ])
  ctx.fillStyle = band(ctx, 0, 0, 256, 485, [[0, '#647569'], [.42, '#394943'], [1, '#182720']])
  ctx.fillRect(0, 0, 256, 512)
  ctx.strokeStyle = nickel(0, 512)
  ctx.lineWidth = 5
  ctx.strokeRect(4, 4, 248, 504)
  ctx.strokeStyle = '#0d1614'
  ctx.strokeRect(10, 10, 236, 492)
  for (const x of [25, 231]) {
    for (const y of [26, 484]) {
      disc(ctx, x, y+1, 8, '#172421')
      disc(ctx, x, y, 6, '#a7b3a5')
      ctx.fillStyle = '#222d2d'
      ctx.fillRect(x-5, y-1, 10, 2)
    }
  }
  ctx.fillStyle = '#ece4ca'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = 'bold 19px "Hiragino Sans", "Yu Gothic", sans-serif'
  ctx.fillText('架線電圧', 128, 30)
  disc(ctx, 130, 125, 78, '#0f1b1b')
  disc(ctx, 128, 120, 76, nickel(61, 110))
  disc(ctx, 128, 120, 69, '#0b1112')
  disc(ctx, 128, 120, 64, band(ctx, 112, 56, 32, 126, [[0, '#0a1211'], [.18, '#2e403f'], [1, '#101818']]))
  for (let i = 0; i <= 20; i++) {
    ctx.save()
    ctx.translate(128, 120)
    ctx.rotate((i - 10) * .156)
    ctx.fillStyle = i >= 19 ? '#e57356' : '#f1ead0'
    ctx.fillRect(-1.5, -59, 3, i % 5 === 0 ? 13 : 7)
    ctx.restore()
  }
  ctx.font = 'bold 21px monospace'
  ctx.fillStyle = '#efe9ce'
  ctx.fillText('1.5 kV', 128, 150)
  ctx.strokeStyle = '#f5b758'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.moveTo(119, 129)
  ctx.lineTo(163, 85)
  ctx.stroke()
  disc(ctx, 128, 120, 9, '#080d0c')
  disc(ctx, 128, 120, 6, '#90968a')
  ctx.fillStyle = nickel(206, 127)
  ctx.fillRect(31, 206, 194, 123)
  ctx.fillStyle = band(ctx, 0, 209, 0, 114, [[0, '#111615'], [.1, '#36423c'], [1, '#26312b']])
  ctx.fillRect(34, 209, 188, 116)
  for (let y = 226; y <= 307; y += 16) for (let x = 56; x <= 201; x += 18) {
    disc(ctx, x, y+1.6, 5, '#657066')
    disc(ctx, x, y, 5, '#09100f')
  }
  ctx.restore()
}
