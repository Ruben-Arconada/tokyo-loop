import { STAFF_POSE } from './staffRitual.ts'
import { TRAVELLER_SHEET as SHEET } from './travellerPoses.ts'
import { drawTraveller } from './travellerArt.ts'

type Ink = CanvasRenderingContext2D
const navy = '#20334c', wool = '#364d67', shadow = '#18253a', milk = '#f9f2df'
const skin = '#efc39f', blush = '#d59b79', gold = '#dfb25d', hair = '#322932', shoe = '#232634'

function shape(c: Ink, color: string, ...points: number[]) {
  c.beginPath()
  c.moveTo(points[0], points[1])
  for (let j = 2; j < points.length; j += 2) c.lineTo(points[j], points[j + 1])
  c.closePath()
  c.fillStyle = color
  c.fill()
}

function round(c: Ink, color: string, x: number, y: number, w: number, h: number) {
  c.fillStyle = color
  c.beginPath()
  c.ellipse(x, y, w, h, 0, 0, Math.PI * 2)
  c.fill()
}

function stroke(c: Ink, color: string, width: number, ...points: number[]) {
  c.beginPath()
  c.moveTo(points[0], points[1])
  for (let j = 2; j < points.length; j += 2) c.lineTo(points[j], points[j + 1])
  c.lineWidth = width
  c.strokeStyle = color
  c.stroke()
}

function portrait(c: Ink, child: boolean, side: boolean, back: boolean, bob: boolean) {
  c.save()
  if (child) c.scale(1.17, 1.17)
  round(c, hair, 0, -1, 11.6, 12.6)
  if (bob) shape(c, hair, -11,-2, 10,-4, 12,13, -13,14)
  if (!back) {
    round(c, blush, 1, 1, 10.1, 11.5)
    round(c, skin, side ? 5 : 3, 1.6, side ? 7 : 8.3, 10.6)
    if (side) shape(c, skin, 10,0, 14,4, 10,5)
    shape(c, hair, -11,-7, 10,-7, 11,-2, 6,-4, 0,-1, 2,-4, -5,1, -7,5, -12,0)
    if (side) round(c, hair, -6,-1, 6.7,10)
    round(c, blush, side ? 0 : -7, 3, 2, 3)
    if (!side) round(c, hair, 0, 2.5, 1.1, 1.55)
    round(c, hair, 8, 2.3, 1.1, 1.55)
    stroke(c,'#915d50',1.2,side ? 8 : 4,7.7, side ? 11 : 7,7.2)
  }
  if (child) {
    round(c, '#f8c934', 0,-7.2, 12.8,8.6)
    shape(c,'#e5a528',-13,-8, -8,-5, 12,-7, 14,-2, -13,-2)
    round(c, '#fed755', 1,-4, 17.2,2.1)
    stroke(c,'#fff09a',1.4,-9,-11,-4,-14,0,-14.5)
  } else {
    shape(c,navy,-12,-4,-14,-13,-10,-16,10,-16,14,-12,11,-4)
    shape(c,wool,-12,-13,-9,-16,9,-16,13,-13,4,-12)
    stroke(c,gold,2,-11,-7,12,-7)
    round(c,shadow,4,-4,13.4,2.5)
    round(c,gold,3,-10,2.6,2.8)
  }
  c.restore()
}

/** One uniform and the same four signals as the driver sees from the seat. */
function attendant(c: Ink, pose: number) {
  const bow = pose === STAFF_POSE.bow
  const pointing = pose === STAFF_POSE.pointUp || pose === STAFF_POSE.point
  shape(c,navy,49,97,79,97,80,176,68,176,63,121,59,176,46,176)
  shape(c,shadow,50,106,65,112,59,175,53,175,57,141)
  shape(c,wool,69,115,74,127,76,166,72,174)
  shape(c,shoe,46,174,59,174,59,182,39,182,40,179)
  shape(c,shoe,68,174,79,174,87,179,87,182,68,182)
  c.translate(64,103)
  if (bow) c.rotate(.55)
  shape(c,navy,-18,-46,-6,-54,5,-54,18,-48,14,-18,18,4,2,6,-3,2,-17,5,-14,-18)
  shape(c,wool,-17,-45,-6,-54,4,-27,0,-14,-13,-24)
  shape(c,milk,-8,-53,7,-54,1,-29)
  shape(c,'#6d3944',-2,-48,3,-48,2,-44,4,-38,1,-30,-1,-39)
  shape(c,shadow,-8,-54,-13,-47,-7,-43,-10,-39,1,-25)
  shape(c,wool,7,-53,12,-47,8,-44,11,-39,1,-25)
  stroke(c,gold,2.8,7,-35,13,-35)
  for (let y=-24;y<0;y+=9) round(c,gold,1,y,1.35,1.35)
  for (const sign of [-1,1]) {
    const raised = sign === 1 && pointing
    const x = raised ? 48 : (bow ? 4 : 19) * sign
    const y = raised ? (pose === STAFF_POSE.pointUp ? -70 : -42) : 1
    const midX = raised ? 30 : sign * 20
    const midY = raised ? (y-47)/2 + 3 : -23
    const col = sign === 1 ? navy : wool
    stroke(c,col,11,sign*15,-42,midX,midY,x,y)
    stroke(c,shadow,3,sign*14,-39,midX-sign*3,midY,x-sign*3,y)
    c.save()
    c.translate(x,y)
    c.rotate(Math.atan2(y-midY,x-midX)-Math.PI/2)
    stroke(c,gold,2.1,-4,-6,4,-6)
    round(c,milk,0,4,4.7,6.1)
    if (raised) stroke(c,milk,3.8,2,5,2,14)
    c.restore()
  }
  c.translate(0,-65)
  portrait(c,false,false,false,false)
}

function randoseru(c: Ink, red: boolean) {
  const base = red ? '#983739' : '#28303b'
  shape(c,base,-21,-32,-17,-41,15,-42,20,-38,21,-4,16,2,-15,2,-21,-2)
  shape(c,red ? '#c54840' : '#394557',-18,-36,16,-38,16,-14,9,-10,-14,-11)
  stroke(c,red?'#ed8475':'#687581',1.9,-16,-35,13,-36)
  round(c,'#c7b694',0,-7,2.5,2)
}

/** A shorter stride, cloth school hat and stiff leather school bag.
 * The child's world scale and timetable are set by StreetLife / Passengers. */
function schoolchild(c: Ink, girl: boolean, pose: number, wet: boolean) {
  const side = pose === 16 || (pose >= 2 && pose < 6)
  const back = pose === 17 || (pose >= 10 && pose < 14)
  const walking = pose >= 2 && pose < 14
  const phase = walking ? (pose - 2) % 4 : -1
  const stride = phase === 0 ? 1 : phase === 2 ? -1 : 0
  const hip = (walking && stride === 0 ? 111 : 113)
  c.translate(64,hip)
  const strap = girl ? '#a94139' : '#394254'
  for (const s of [-1,1]) {
    const front = side ? s * stride : 0
    const lift = phase === (s > 0 ? 1 : 3) ? 7 : 0
    const x = side ? 23 * front - lift : s*(10 + stride*1.6)
    const shoeY = 182-hip-lift-(side ? 0 : Math.max(0,-s*stride*5))
    const knee = side ? front*14 + lift*.95 : s*9
    const dark = side && s < 0
    stroke(c,dark ? blush : skin,10,s*(side ? 2 : 8),6,knee,35-lift/2,x,shoeY-6)
    stroke(c,dark ? '#bcbfc3' : milk,10,x*.75+knee*.25,shoeY-21,x,shoeY-7)
    const foot = side ? 1 : s
    shape(c,shoe,x-6*foot,shoeY-7,x+4*foot,shoeY-8,x+11*foot,shoeY-4,x+11*foot,shoeY,x-6*foot,shoeY)
    stroke(c, '#a5907a',1.5,x-3,shoeY-3,x+4,shoeY-3)
  }
  c.rotate((walking ? .045 : -.035)+(pose === 1 ? .035 : 0))
  if (!back) {
    c.save()
    if (side) { c.translate(-15,-1); c.scale(.72,1) }
    randoseru(c,girl)
    c.restore()
  }
  shape(c,navy,-15,-5,14,-6,19,21,-18,21)
  shape(c,wool,-8,0,11,-1,16,18,1,20)
  if (!girl) shape(c,shadow,-1,10,3,10,5,22,-2,22)
  shape(c,'#d7d7ca',-18,-38,-6,-46,8,-45,15,-37,16,0,-15,1)
  shape(c,milk,-11,-40,6,-45,15,-36,14,-3,-5,-3)
  stroke(c,skin,9,1,-45,1,-49)
  for (const s of [-1,1]) {
    const x = side ? 0 : s*15
    const handX = side ? -s*stride*16 : s*20
    const handY = side ? 3 - Math.abs(stride)*4 : (s === 1 && pose >= 14 && pose < 16 ? -23 : 5)
    if (side && s === -1) continue
    stroke(c,skin,7.5,x,-29,handX,handY)
    stroke(c,s < 0 ? '#c7cac3' : milk,11,x,-34,x*.72+handX*.28,-23)
    stroke(c,strap,4,side ? -8 : s*11,-39,side ? -5 : s*10,-13)
    if (wet && s === 1) {
      stroke(c,shoe,2,handX,handY,handX+3,handY+53)
      shape(c,'#e7ab23',handX-3,handY+8,handX+4,handY+7,handX+4,handY+49,handX,handY+51)
    }
  }
  if (back) randoseru(c,girl)
  c.translate(side ? 4 : 1,-59)
  portrait(c,true,side,back,girl)
}

export function paintTravellers(ctx: Ink, wet: boolean, kids: boolean, bike: ((c: Ink, variant: number) => void) | null) {
  const { rows, cols, width, height, span } = SHEET
  for (let row = 0; row < rows; row++) {
    if (!kids && (row === 9 || row === 10)) continue
    const staff = row === 8
    for (let pose = 0; pose < (staff ? 6 : cols); pose++) {
      ctx.save()
      ctx.translate(pose*width,row*height)
      ctx.beginPath()
      ctx.rect(0,0,width,height)
      ctx.clip()
      ctx.translate(width/2,0)
      ctx.scale(width/(staff ? 128 : span),height/192)
      ctx.translate(-64,0)
      ctx.lineJoin = ctx.lineCap = 'round'
      if (staff && bike && (pose === 1 || pose === 5)) bike(ctx, pose === 1 ? 0 : 1)
      else if (staff) attendant(ctx,pose)
      else if (row === 9 || row === 10) schoolchild(ctx,row === 10,pose,wet)
      else drawTraveller(ctx,row,pose,wet,true)
      ctx.restore()
    }
  }
}
