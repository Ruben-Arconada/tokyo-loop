// Painted once into the commuter atlas. All movement is in the choice of
// frame. Local (64,158) lands on the platform at cell y=182. The two
// outer strips x=0..20 and 108..128 are trimmed when packing for mobile.
type Look = 'suit' | 'jacket' | 'sailor' | 'shirt' | 'coat' | 'hood' | 'mac' | 'work' | 'knit'
type Hair = 'crop' | 'bob' | 'tail' | 'grey' | 'bun' | 'cap' | 'waves' | 'phones'
type Carry = 'case' | 'tote' | 'satchel' | 'pack' | 'cane' | 'lunch' | 'none'
type Gesture = 'watch' | 'timetable' | 'map' | 'talk' | 'strap' | 'glasses' | 'wave' | 'cap' | 'book' | 'scarf' | 'phones' | 'paper' | 'photo' | 'ticket'
type Outfit = [
  coat: string, shadow: string, pants: string, deep: string, hair: string, height: number, width: number,
  cut: Look, style: Hair, carry: Carry, bag: string, umbrella: string | null, gesture: Gesture,
]

// Preserve the original eight identities, including the two without an
// umbrella. The attendant and elementary school rows 8–10 have separate art.
const outfits: Record<number, Outfit> = {
  0: ['#3d4c61','#222f42','#283447','#171e2b','#29262a',1,1,'suit','crop','case','#603e32','#1d2738','watch'],
  1: ['#7a8388','#4b5863','#394757','#252e3d','#382b2b',.95,.90,'jacket','bob','tote','#884739','#7a3040','timetable'],
  2: ['#ede7d7','#aeaea7','#2d3e56','#1d2b42','#28242b',.91,.86,'sailor','tail','satchel','#825b40','#cfd8e2','talk'],
  3: ['#dcded6','#939e9e','#374254','#232b40','#29262a',.94,.92,'shirt','crop','pack','#3b5758',null,'strap'],
  4: ['#92725b','#614e44','#53585a','#343b3c','#c9c4b8',.905,.97,'coat','grey','cane','#543e32','#414034','glasses'],
  5: ['#b6553f','#7d3b32','#43505d','#2b3440','#47302a',.985,1.02,'hood','waves','none','#743633',null,'map'],
  6: ['#986777','#684652','#443e4b','#252633','#392829',.945,.94,'mac','bun','tote','#af8555','#5a4a66','wave'],
  7: ['#c5b99d','#978971','#344b54','#233444','#403432',.97,1,'shirt','cap','pack','#895448','#274a4a','cap'],
  11: ['#517782','#314956','#3d515a','#273541','#302a29',.965,1.08,'work','cap','none','#334e61','#344955','watch'],
  12: ['#598579','#335754','#454250','#2a2939','#412a2a',.99,.89,'coat','waves','none','#8d5543','#915347','book'],
  13: ['#967e91','#645367','#625356','#453840','#ded7c9',.865,.98,'knit','bun','tote','#406363','#434156','scarf'],
  14: ['#cf944d','#9e5e37','#476484','#2b3f5c','#2b2530',.945,.96,'hood','phones','pack','#384859',null,'phones'],
  15: ['#aa9f86','#776b5a','#504c50','#34343f','#4e4541',1.025,1.035,'mac','grey','case','#393837','#394452','paper'],
  16: ['#3c4e6f','#26344f','#555869','#363448','#372927',.922,.89,'jacket','tail','satchel','#7b4840','#70517a','talk'],
  17: ['#708155','#49573f','#75574b','#47383a','#38302d',1.005,1.03,'work','waves','pack','#915038','#56563f','photo'],
  18: ['#92a7b3','#576c83','#363f59','#212c41','#30242a',.964,.92,'knit','bob','lunch','#b17854','#6c4250','ticket'],
}

// Two muted inks reserved for the moving sprites' cloth. Only these exceed
// the green threshold in linear RGB. Other callers (including the painted
// food sellers) receive the actual outfit colours without needing a shader.
export const CLOTH_INK = '#528652'
const CLOTH_FOLD = '#365936'
// Four cloth choices for each cut, including its original colour. Uniforms
// stay recognisable, with variations in the whites and indigos only.
const fabrics: Record<number, [string,string,string]> = {
  0: ['#53545b','#465f60','#565069'],
  1: ['#9e5e58','#4e6d80','#886976'],
  2: ['#d3dde2','#ede1dc','#dae2dd'],
  3: ['#b2c7d4','#c8bc9e','#b6c8c0'],
  4: ['#486582','#63596d','#814941'],
  5: ['#4b7f83','#cc963c','#775374'],
  6: ['#b0774f','#547870','#59749b'],
  7: ['#86a4a1','#a36b54','#7683a1'],
  11: ['#7a8061','#425574','#946b46'],
  12: ['#97535a','#bf8c52','#536385'],
  13: ['#ad5353','#517d7a','#77608a'],
  14: ['#5b7898','#ad4c4a','#6a874e'],
  15: ['#6c7774','#836556','#53697b'],
  16: ['#484259','#314c50','#29334d'],
  17: ['#436e8a','#a0543b','#b18a4d'],
  18: ['#c59579','#9d687d','#609086'],
}

export function travellerFabric(row: number, colour: number): string {
  if (!outfits[row]) return CLOTH_INK
  return colour === 0 ? outfits[row][0] : fabrics[row][colour - 1]
}

const ivory = '#f6eedc', ink = '#202736', sole = '#211f27'
const highlight = '#fff2cf53', shadow = '#1c1c3045'
const paths = new Map<string, Path2D>()

// Only static contours enter this cache. Body proportions and every joint
// are transformed or drawn with canvas operations, never interpolated SVG.
function contour(d: string): Path2D {
  let path = paths.get(d)
  if (!path) {
    path = new Path2D(d)
    paths.set(d, path)
  }
  return path
}

type Point = [number, number]
class Brush {
  readonly c: CanvasRenderingContext2D
  constructor(c: CanvasRenderingContext2D) { this.c = c }
  fill(color: string, d: string) {
    this.c.fillStyle = color
    this.c.fill(contour(d))
  }
  line(color: string, width: number, d: string) {
    this.c.strokeStyle = color
    this.c.lineWidth = width
    this.c.stroke(contour(d))
  }
  dot(color: string, x: number, y: number, rx: number, ry: number) {
    const c = this.c
    c.fillStyle = color
    c.beginPath()
    c.ellipse(x,y,rx,ry,0,0,Math.PI * 2)
    c.fill()
  }
  // Local Y runs down the bone, so the end of one cuff lands exactly on
  // the hand. The same cut works for the leading and trailing foot.
  limb(a: Point, b: Point, w0: number, w1: number, light: string, dark: string) {
    const c = this.c, dx = b[0] - a[0], dy = b[1] - a[1]
    const length = Math.sqrt(dx * dx + dy * dy)
    if (!length) return
    const u = dx / length, v = dy / length
    c.save()
    c.transform(v,-u,u,v,a[0],a[1])
    c.fillStyle = dark
    c.beginPath()
    c.moveTo(-w0,0)
    c.quadraticCurveTo(0,-w0 * 1.65,w0,0)
    c.lineTo(w1,length)
    c.lineTo(-w1,length)
    c.fill()
    c.fillStyle = light
    c.beginPath()
    c.moveTo(-w0,0)
    c.quadraticCurveTo(-w0*.44,-w0*1.1,w0*.34,-1)
    c.lineTo(w1*.1,length*.85)
    c.lineTo(w1*.6,length*.9)
    c.lineTo(-w1,length)
    c.fill()
    c.restore()
  }
}

function shoe(b: Brush, ankle: Point, side: boolean, away: boolean, leg: number, trainers: boolean) {
  const c = b.c
  c.save()
  c.translate(...ankle)
  if (!side) c.scale(leg, 1)
  b.fill(sole, side ? 'M-6 -2L5 -2 9 2Q19 3 19 7L18 9H-6Q-8 7 -6 -2Z'
    : away ? 'M-6 -2H6L8 4 7 9H-7Z' : 'M-6 -2H5L9 2Q16 3 16 7L15 9H-6Z')
  if (trainers) b.line('#cfc6ac',2,side ? 'M-6 8H17' : away ? 'M-5 8H6' : 'M-5 8H14')
  b.line('#777079',1.4,away ? 'M-4 3H4' : 'M5 1L11 4')
  c.restore()
}

function leg(b: Brush, outfit: Outfit, row: number, sign: number, phase: number, side: boolean, away: boolean, stride: number, hip: number) {
  const [, ,pants,deep] = outfit
  const skirt = row === 1 || row === 2 || row === 16
  const walking = phase >= 0
  const slow = row === 4 || row === 13
  const advancing = sign * stride
  const passing = phase === (sign === 1 ? 3 : 1)
  const lift = passing ? (slow ? 5 : 10) : 0
  const step = slow ? 13 : row === 11 ? 18 : 21
  let hx = 64 + sign * (side ? 2 : 8)
  let kx = 64 + sign * (skirt ? 8 : 10), x = kx
  if (side) {
    kx = 64 + advancing * step * .5 + (passing ? 11 : 2)
    x = 64 + (walking ? advancing * step - (passing ? 10 : 0) : sign * 6)
  } else if (walking) {
    hx -= stride * 1.5
    kx += sign * (passing ? -1.5 : 1.5)
    x += sign * (passing ? -2 : 1)
  } else {
    x += sign * (skirt ? 1 : row === 5 || row === 11 ? 5 : row === 7 ? -3 : 2)
    kx += row % 2 ? 2 : -1
    x -= skirt || row === 7 ? 3 : 0
  }
  const up = lift + (!side && (away ? advancing > 0 : advancing < 0) ? 5 : 0)
  const knee: Point = [kx,113 - up * .57]
  const foot: Point = [x,149 - up]
  const lit = skirt ? '#524754' : pants
  const dark = skirt ? '#322f3a' : deep
  const shade = side && sign < 0 || !side && (away ? advancing > 0 : advancing < 0)
  b.limb([hx,hip],knee,skirt ? 6 : 10,skirt ? 4.7 : 7.8,shade ? dark : lit,dark)
  b.limb(knee,foot,skirt ? 5.2 : 7.9,skirt ? 3.8 : 7.1,shade ? dark : lit,dark)
  shoe(b,foot,side,away,sign,row === 5 || row === 14 || row === 17)
}

function face(b: Brush, outfit: Outfit, row: number, side: boolean, away: boolean, angle: number, skin: string, tan: string) {
  const c = b.c, [, , , ,hair, , , ,style] = outfit
  const woman = [1,2,6,12,13,16,18].includes(row)
  c.save()
  c.translate(side ? 68 : 65,13)
  c.rotate(angle)
  if (style === 'bun') b.dot(hair,away ? -2 : -10,-8,6.8,6.8)
  if (style === 'tail') b.fill(hair,'M-7 -7Q-18 -9 -18 1L-21 25Q-12 21 -11 9L-5 -3Z')
  if (style === 'bob' || row === 12) b.fill(hair,'M-11 -5Q-16 7 -15 16Q0 21 11 13L10 -5Z')
  b.fill(tan,'M-11 -4Q-9 -14 5 -11Q12 -10 11 2L9 9Q7 14 2 13Q-10 11 -11 -4Z')
  b.fill(skin,side ? 'M-6 -6Q11 -15 10 0L13 4 11 5Q11 14 4 12L-7 6Z'
    : 'M-7 -6Q10 -15 10 -2L11 3Q10 13 4 12Q-5 12 -7 -6Z')
  b.dot(tan,-8,3,3.2,3.9)
  b.dot(skin,-8,2.4,2.3,2.8)
  if (away) {
    b.fill(hair,'M-11 5Q-16 -12 -3 -13Q13 -16 12 4L9 10Q-1 14 -9 10Z')
    if (row === 4 || row === 13) {
      b.line('#888383',2,'M-10 3Q-7 11 2 10L8 9')
      b.line('#faf2dd',2.4,'M-9 -5Q-4 -12 6 -10')
    }
    if (style === 'grey') b.fill('#d1c5b078','M-11 -3Q0 -11 11 -3L10 6 6 0Q0 -4 -6 0L-10 5Z')
    if (style === 'tail') {
      b.fill(hair,'M-7 1Q3 0 3 9L-1 31Q-10 27 -8 16Z')
      b.line('#ac6351',2,'M-7 7L3 8')
    }
    if (style === 'bun') {
      if (row === 13) b.dot('#918982',1,.5,8,7.8)
      b.dot(hair,1,-1,7,7)
    }
  } else {
    b.fill(hair,row === 4 ? 'M-10 5Q-16 -3 -10 -10Q-6 -15 5 -12L9 -10Q1 -10 -4 -6L-6 2 -8 0Z'
      : woman ? 'M-11 7Q-17 -9 -5 -13Q8 -16 12 -5L12 3 8 -4 6 0 4 -5Q0 0 -4 0L-7 7 -7 0Z'
      : 'M-10 6Q-14 3 -13 -6L-11 -5Q-10 -15 2 -13Q13 -13 12 -3L7 -5 4 -4 1 -6 -4 -3 -5 4 -7 0Z')
    if (style === 'bob' || row === 12) b.fill(hair,'M-12 -1L-5 -2Q-6 12 0 15L-13 15Z')
    if (style === 'waves') {
      b.fill(hair,'M-12 -2Q-16 -12 -7 -11Q-2 -18 5 -12Q13 -14 12 -5L5 -4 2 -6 -4 -3Z')
    }
    if (style === 'grey') b.fill('#d6ccc381','M-12 -5Q-11 -14 4 -13L-3 -10 -6 -4Z')
    b.line('#5b4138',1.25,side ? 'M6 0L9 0' : 'M-1 0Q1 -1 3 0M6 0Q8 -1 9 0')
    if (!side) b.dot(ink,1,2.7,1.1,1.45)
    b.dot(ink,8,2.65,1,1.42)
    b.dot('#de826f75',side ? 5 : -.2,5.7,2.5,1.3)
    if (row === 4 || row === 13) {
      b.line('#fff5db',2.1,'M-11 -4Q-9 -12 1 -11')
      b.line('#a86954',1,side ? 'M4 5L2 6M7 8L6 10' : 'M-2 5L-4 6M2 7L1 9M9 7L9 9')
      if (row === 4) b.line('#eee7d8',2,'M-4 -4L-6 1M-1 -11L6 -11')
    }
    if (row === 4 || row === 12 || row === 13 || row === 15) {
      b.line('#443b3c',1.15,side ? 'M-6 1H12Q12 7 7 6Q5 5 5 1' : 'M-7 1H11Q12 7 8 6Q6 6 6 2H5Q5 7 1 6Q-2 6 -2 1')
    }
    b.line('#914e44',1.1,side ? 'M8 8L10 8' : 'M3.3 8Q5 9.3 7 8')
  }
  b.line('#f9d5b533',2.2,'M-9 -6Q-5 -12 5 -10')
  if (style === 'cap') {
    b.fill(row === 7 ? '#3c6161' : '#355065',away ? 'M-13 -2Q-10 -20 6 -13L13 -4 12 1Z' : 'M-13 -4Q-9 -19 6 -13L11 -6 18 -4 18 -2 -12 -3Z')
    b.line('#eac9979c',1.5,'M-10 -5L10 -5')
  }
  if (style === 'phones') {
    b.line(ink,3,'M-10 3Q-14 -14 2 -14Q11 -14 12 -5')
    b.dot(ink,-8,3,4.7,6.3)
    b.dot('#e5813a',-8,3,3.8,5.1)
    b.dot('#743d26',-8,3,2,2.8)
  }
  c.restore()
}

// Wired headphones and a belt cassette player. Let the nearer arm pass
// in front of the cord, including when the traveller adjusts the ear pad.
function cassette(b: Brush, side: boolean) {
  const c = b.c
  b.line(ink,1.55,side ? 'M60 20Q60 28 70 33Q82 42 73 62' : 'M57 20Q56 28 65 34Q79 43 68 62')
  c.save()
  c.translate(side ? 73 : 68,62)
  if (side) c.scale(.72,1)
  b.fill(ink,'M-8 0H9V16H-8Z M-1 -3H1V1H-1Z')
  b.fill('#36618b','M-7 1H7V14H-7Z')
  b.fill('#d1c9b3','M-7 1H7V4H-7Z M-5 6H5V11H-5Z')
  b.fill('#e5813a','M3 0H7V3H3Z')
  b.dot(ink,-2.5,8.5,1.55,1.55)
  b.dot(ink,2.5,8.5,1.55,1.55)
  c.restore()
}

function jacket(b: Brush, outfit: Outfit, row: number, side: boolean, away: boolean, stride: number, tan: string, takingPhoto: boolean, coat: string, shade: string) {
  const [, ,pants,deep, , , ,cut, ,carry,bag] = outfit
  const c = b.c
  c.save()
  if (side) {
    c.translate(64,0)
    c.scale(.72,1)
    c.translate(-64,0)
  }
  if (row === 1 || row === 2 || row === 16) {
    c.save()
    c.translate(64,76)
    c.rotate(stride * (side ? .044 : .023))
    c.translate(-64,-76)
    b.fill(pants,'M49 66L78 68 86 108Q66 112 42 108Z')
    b.fill(deep,'M49 67L66 74 54 86 51 109 42 108Z')
    if (row !== 1) b.fill(deep,'M56 78L53 109H57Z M62 78L60 110H64Z M68 78L67 110H71Z M74 78L75 109H79Z')
    if (row === 16) b.line('#baa194',1.5,'M43 104Q65 107 84 104')
    c.restore()
  }

  b.fill(shade,'M55 27L71 27 82 33 83 47 79 62 84 82 73 84 67 81 65 85 43 84 46 61 39 40Q39 33 55 27Z')
  b.fill(coat,away ? 'M56 27L71 27 80 33 82 46 77 62 81 81 49 81 54 59 50 45 43 33Z'
    : 'M56 27L71 27 80 33 82 46 77 62 81 81 71 82 67 77 64 82 50 82 54 59 50 45 43 33Z')
  b.fill('#fff2cf30','M46 34L56 28 71 27 79 33 68 31 57 33 51 42Z')
  b.fill('#2d2b381f','M51 53L64 62 79 57 78 65 54 66Z')
  if (cut === 'coat' || cut === 'mac') {
    b.fill(shade,'M45 60H78L89 114Q60 117 38 114Z')
    b.fill(coat,'M53 63H78L86 112 49 112Z')
    b.line(shade,1.8,away ? 'M63 93L64 113' : 'M68 64L69 107')
    b.fill('#47383a','M47 61L78 61 79 66 45 65Z')
    if (row === 15) b.fill(shade,'M55 62L59 63 55 91 51 91Z')
    if (row === 12) b.line('#e2bd9755',2,'M46 81L54 73M76 74L82 81')
  }
  b.fill(tan,'M59 19L72 19 72 30 66 36 57 28Z')

  if (away) {
    b.line(shade,1.5,'M63 33V59M47 39Q65 44 79 38')
    b.fill(shade,'M52 30L55 26 74 26 77 30 65 34Z')
    if (cut === 'sailor') {
      b.fill(pants,'M47 30L78 29 81 52 46 52Z')
      b.line(ivory,1.5,'M50 32V48H77V32')
    }
    if (cut === 'hood') {
      b.fill(shade,'M44 32Q39 23 50 23L73 23Q87 26 80 39L65 52Q48 48 44 32Z')
      b.line(highlight,2,'M46 31Q56 42 72 39')
    }
  } else if (cut === 'suit' || cut === 'jacket' || cut === 'mac') {
    b.fill(ivory,'M55 26L66 31 73 26 68 55Z')
    b.fill(row === 0 || row === 16 ? '#874144' : '#bd9380','M64 32L69 32 68 35 71 50 67 55 64 36Z')
    b.fill(shade,'M56 26L48 34 55 38 51 42 68 61Z M74 27L79 35 74 38 76 41 68 56Z')
    b.fill(coat,'M56 26L49 33 55 36 53 40 66 56Z')
    b.line('#ede3c66e',1.2,'M55 26L66 56M71 45L77 44')
    b.dot('#49393a',67,61,1.3,1.3)
    b.dot('#49393a',67,69,1.3,1.3)
    if (row === 16) b.dot('#d5b66d',57,40,1.7,1.7)
  } else if (cut === 'sailor') {
    b.fill(pants,'M51 27L67 35 76 27 79 34 68 54 46 34Z')
    b.line(ivory,1.55,'M47 31L67 48 76 31')
    b.fill('#9c4040','M67 45L55 41 55 51 66 49 62 62 71 59 69 49 76 52 77 42Z')
  } else if (cut === 'shirt' || cut === 'work') {
    b.fill(cut === 'shirt' ? ivory : shade,'M55 26L67 31 74 27 78 33 71 38 67 33 62 39 52 31Z')
    b.line(shade,1.5,'M68 37L69 79M71 49H77')
    if (row === 11) {
      b.fill(shade,'M50 46H62V57L56 59 50 57Z M70 46H80V57L75 59 70 57Z')
      b.line('#c6bc9d',2,'M49 42H63M71 42H80')
      b.fill('#bd8d4e','M53 60H62V65H53Z')
    }
    if (takingPhoto) {
      b.line(ink,1.8,'M52 29L54 21M77 28L78 21')
    } else if (row === 17) {
      b.line(ink,2.4,'M53 32L62 60H74L77 33')
      b.fill(ink,'M58 54H78V67H58Z')
      b.dot('#8f9c9c',69,60,5,5)
      b.dot('#202935',69,60,3.8,3.8)
    }
  } else if (cut === 'hood') {
    b.fill(shade,'M41 34L44 25 54 22 75 28 80 36 68 41 55 37Z')
    b.line(highlight,2.5,'M49 29L69 35 78 31')
    b.line(highlight,1.7,'M64 39V48M71 39V52')
    b.fill('#21253422','M56 62H75L79 76H50Z')
  } else if (row === 18) {
    b.fill(ivory,'M53 26L66 31 74 26 69 48Z')
    b.line(shade,2,'M66 43V80 M47 74L56 71M73 71L80 74')
    b.fill('#c45f4d','M55 28L68 33 75 27 72 37 61 46 61 36Z')
  }
  if (cut === 'coat' || row === 13) {
    const scarf = row === 4 ? '#48595a' : row === 12 ? '#ab5b44' : '#c7ad83'
    b.fill(scarf,'M44 32L51 25 75 27 81 33 71 40 55 37Z')
    b.line(highlight,2.8,'M52 29L71 35 77 32')
    if (row !== 4) b.fill(scarf,'M58 36L67 36 63 61 54 58Z')
    if (row === 13) {
      b.line(shade,3,'M46 69L81 69 M46 77L81 77')
      b.line('#ead5ae',1.8,'M50 72L55 75 60 72 65 75 70 72 75 75 80 72')
      b.line('#ebceb3',1.6,'M61 40L58 57M65 41L61 58')
    }
  }
  if (carry === 'satchel') b.line(bag,4,side ? 'M61 30L42 75' : 'M77 31L48 79')
  if (carry === 'pack' && !away) b.line(deep,4,'M50 30Q54 31 54 49L50 62M78 32L79 49')
  c.restore()
}

function pack(b: Brush, color: string, side: boolean, away: boolean) {
  const c = b.c
  c.save()
  c.translate(away ? 64 : side ? 44 : 45.5,32)
  if (!away) c.scale(side ? .69 : .84,1)
  b.fill(ink,'M-17 11Q-16 -2 0 -2Q16 -2 17 10L20 41Q20 50 13 51H-13Q-20 50 -20 43Z')
  b.fill(color,'M-16 13Q-15 1 -4 1H5Q14 2 14 14L16 39 -18 40Z')
  b.fill(shadow,'M-14 25Q-4 21 12 25V41H-14Z')
  b.line(highlight,1.6,'M-11 27H9M-14 12Q0 8 12 12')
  b.dot('#cdb88a',3,17,2,2)
  c.restore()
}

function satchel(b: Brush, color: string, side: boolean) {
  const c = b.c
  c.save()
  c.translate(side ? 45 : 40,78)
  b.fill(color,'M-12 -13H10Q14 -13 14 -8V10H-14V-8Z')
  b.fill(shadow,'M-14 -4L14 -6V-2L-14 3Z')
  b.line(highlight,1.4,'M-13 -6L1 -3 13 -7')
  b.dot('#dbb676',0,-2,2,2)
  c.restore()
}

function caseInHand(b: Brush, hand: Point, type: Carry, color: string) {
  const c = b.c
  c.save()
  c.translate(...hand)
  if (type === 'lunch') c.scale(.74,.67)
  b.line('#51362b',3,'M-6 7Q0 -6 6 7')
  b.fill(color,type === 'case' ? 'M-14 5H15V26H-15Z' : 'M-14 5H14L11 29H-11Z')
  b.fill(shadow,'M-14 5L-7 7 -6 26H-11Z')
  b.line('#ecc598a0',1.6,'M-10 10H11')
  b.dot('#dbb676',1,12,1.8,1.6)
  if (type === 'lunch') b.line(ivory,2.2,'M-7 5L8 27M8 5L-7 27')
  c.restore()
}

function umbrella(b: Brush, hand: Point, color: string, tilt: number) {
  const c = b.c
  c.save()
  c.translate(...hand)
  c.rotate(tilt)
  b.line('#2c2d35',2.2,'M-6 -5Q-4 -11 -1 -9L0 -6V52')
  b.fill(color,'M-4 6Q0 3 4 6L1 47H-1Z')
  b.line('#d9d4c396',1.5,'M-2 8L0 41M-3 15H3')
  b.dot('#8f9499',0,51,1.4,2)
  c.restore()
}

function gesturePoint(action: Gesture, alt: number): Point {
  switch (action) {
    case 'watch': return [59,56 - 2*alt]
    case 'timetable':
    case 'map': return [73,56 - 3*alt]
    case 'talk': return [91 + 3*alt,39 - 4*alt]
    case 'wave': return [91 + 4*alt,23 + 3*alt]
    case 'cap': return [78 + alt,9 - 2*alt]
    case 'glasses': return [76,15 + 2*alt]
    case 'phones': return [55,17 + alt]
    case 'strap': return [76,52 - 4*alt]
    case 'scarf': return [68,38 - 3*alt]
    case 'book': return [74,57 - 2*alt]
    case 'paper': return [74,63 - 2*alt]
    case 'photo': return [78,20 + 4*alt]
    case 'ticket': return [74,57 - 3*alt]
  }
}

function prop(b: Brush, action: Gesture, hand: Point, alt: number, skin: string) {
  const c = b.c
  c.save()
  c.translate(...hand)
  switch (action) {
    case 'watch':
      b.line(ink,4,'M8 -4V5')
      b.dot('#b5a488',8,0,4.7,4.7)
      b.dot(ivory,8,0,3.2,3.2)
      b.line(ink,1.1,'M6 -1H8V2')
      break
    case 'timetable':
      c.rotate(-.27 + .05*alt)
      b.fill('#943a31','M-15 -16H3V0H-15Z')
      b.fill(ivory,'M-13 -12H3V-1H-13Z')
      b.line('#76614e',1.25,'M-11 -9H-6M-11 -6H-6M-11 -3H-6M-3 -9H1M-3 -6H1M-3 -3H0')
      break
    case 'map':
      c.rotate(-.27 + .05*alt)
      b.fill(ivory,'M-23 -17L-14 -14 -5 -17 4 -14V1L-5 -2 -14 1 -23 -2Z')
      b.fill('#dac7a6','M-14 -14L-5 -17V-2L-14 1Z')
      b.line('#36618b',2,'M-18 -13L-12 -7H-7L-3 -3')
      b.line('#b63632',2,'M-21 -5H-15L-9 -11H1')
      b.dot(ink,-12,-8,2,2)
      b.dot(ivory,-12,-8,1,1)
      break
    case 'book':
      b.fill('#863d34','M-25 -14L-12 -11 2 -14V1L-12 5 -25 2Z')
      b.fill('#e9dcc2','M-24 -16L-12 -13 1 -16V-13L-12 -10 -24 -13Z')
      b.line('#c98162',1.8,'M-12 -10V4')
      break
    case 'paper':
      b.fill('#e9deca','M-18 -26L4 -25 2 0 -18 1Z')
      b.line('#676661',3,'M-14 -20H1')
      b.line('#807c74',1.3,'M-15 -15H0M-15 -12H0M-15 -6H0')
      break
    case 'ticket':
      b.fill('#f0d7a4','M-8 -11L5 -12 6 -4 -7 -3Z')
      b.line('#80574a',1.6,'M-6 -8H1')
      break
    case 'photo':
      b.fill(ink,'M-20 -7H2V7H-20Z')
      b.dot('#b4b1a3',-9,0,6,6)
      b.dot(ink,-9,0,4.3,4.3)
      b.dot('#9cc5ce',-10,-1,1.4,1.4)
      break
  }
  if (action === 'map' || action === 'timetable') b.line(skin,3.8,'M2 1L-2 -3')
  c.restore()
}

/**
 * 0–1 waiting, 2–5 profile walk, 6–9 approaching, 10–13 departing,
 * 14–15 the traveller's own gesture, 16–17 stationary profile and back.
 */
export function drawTraveller(ctx: CanvasRenderingContext2D, row: number, pose: number, wet: boolean, fabricMask = false): void {
  // Node's world tests use an empty canvas and have no browser Path2D.
  if (typeof Path2D === 'undefined') return
  const outfit = outfits[row]
  if (!outfit) return
  const b = new Brush(ctx)
  const [, , , , ,height,width, , ,carry,bag,rain,action] = outfit
  const coat = fabricMask ? CLOTH_INK : outfit[0]
  const shade = fabricMask ? CLOTH_FOLD : outfit[1]
  const old = row === 4 || row === 13
  const skin = old ? '#deb08d' : row === 11 || row === 17 ? '#d9a07c' : '#efbf9b'
  const tan = old ? '#b77f63' : '#bf8469'
  const walk = pose >= 2 && pose < 14
  const side = pose === 16 || walk && pose < 6
  const away = pose === 17 || walk && pose >= 10
  const gesturing = pose === 14 || pose === 15
  const alt = pose === 1 || pose === 15 ? 1 : 0
  const phase = walk ? (pose - 2) % 4 : -1
  const stride = phase === 0 ? 1 : phase === 2 ? -1 : 0
  const pass = phase === 1 ? 1 : phase === 3 ? -1 : 0
  const mirror = !side && ([1,3,7,12,14,16,18].includes(row) !== away)
  const sway = side ? 0 : walk ? pass*1.6 : alt * 1.2 - .6
  const bob = walk ? (pass ? -1 : 1) * (old ? .6 : 1.3) : alt * .4
  const lean = (old ? (side ? .175 : .075) : side && walk ? .055 : row === 5 || row === 14 ? -.043 : row % 3 === 0 ? .022 : -.012) + .014*alt + stride*.009
  const handBag = carry === 'case' || carry === 'tote' || carry === 'lunch'
  const holding = carry === 'pack' && !walk && !side && !away

  ctx.save()
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.translate(64,182)
  ctx.scale(mirror ? -width : width,height)
  ctx.translate(-64,-158)

  const first = side ? -1 : (away ? stride : -stride) || -1
  leg(b,outfit,row,first,phase,side,away,stride,78 + bob)
  leg(b,outfit,row,-first,phase,side,away,stride,78 + bob)
  ctx.translate(64 + sway,78 + bob)
  ctx.rotate(lean)
  ctx.translate(-64,-78)

  // Far arm behind the coat when travelling in profile. The free arm
  // counters the near leg. The bag hand swings less than the empty one.
  function arm(left: boolean) {
    const sign = left ? -1 : 1
    const swing = stride * sign * (old ? .58 : 1)
    const shoulder: Point = [side ? (left ? 61 : 69) : 63 + sign*20,38]
    const elbow: Point = side ? [shoulder[0] + swing*8 - 3,60] : [63 + sign*26 + swing,59]
    let hand: Point = side
      ? [shoulder[0] + 3 + swing*(handBag && left ? 11 : 17),82 - Math.abs(swing)*3]
      : [63 + sign*(24 + pass*1.4),82 - swing*3]
    if (left && row === 15 && !side) hand[0] += 1.5
    if (left && carry === 'cane') hand = [side ? 84 + swing*6 : 38,away ? 78 : 68]
    else if (left && gesturing && action === 'phones') hand = gesturePoint(action,alt)
    else if (left && holding && !(gesturing && action === 'photo')) hand = [55,47 - alt*2]
    else if (left && !walk && !side && !away && carry === 'satchel') hand = [53,60 + alt]
    else if (!left && !gesturing && !walk && !side && !away && (!wet || !rain) && [0,5,11,15].includes(row)) hand = [80,70 + alt]
    else if (!left && !gesturing && !walk && !side && !away && (!wet || !rain) && [1,6,13].includes(row)) hand = [82,79 - alt]
    else if (left && !walk && !side && !away && (row === 5 || row === 11)) hand = [50,73 + alt]
    else if (left && gesturing && (action === 'book' || action === 'photo')) hand = action === 'book' ? [49,57 - 2*alt] : [58,20 + 4*alt]
    else if (!left && gesturing && action !== 'phones') hand = gesturePoint(action,alt)
    if (hand[1] < 47) {
      elbow[0] += sign * (hand[1] < 28 ? 5 : 1)
      elbow[1] = Math.max(34, hand[1] * .53 + 26)
    }
    const front = !side || left
    b.limb(shoulder,elbow,7.6,6.1,front ? coat : shade,shade)
    b.limb(elbow,hand,6.2,5.1,front ? coat : shade,shade)
    if (front) {
      b.dot(coat,elbow[0]-1.5,elbow[1]-1,4,3.8)
      b.dot(highlight,shoulder[0]-2,shoulder[1]-3,2.7,1.15)
    }
    if (left && handBag) caseInHand(b,hand,carry,bag)
    if (left && carry === 'cane') {
      const [x,y] = hand
      ctx.save()
      ctx.translate(x,y)
      ctx.rotate(-lean + (side ? .12*stride : .025))
      ctx.scale(1,(155.9 - y - bob - Math.sin(lean) * (x - 64)) / 86)
      b.line('#48342b',3.6,'M0 0L-1 86')
      b.line('#b17b42',1.8,'M-.8 4L-1.6 80')
      b.line(ink,4.2,'M-1 81V86')
      b.line('#493731',4,'M-4 0H7')
      ctx.restore()
    }
    const umbrellaLeft = (side || gesturing) && carry !== 'cane'
    if (wet && rain && left === umbrellaLeft) {
      // Tote and umbrella can share a wrist. In a two-handed gesture
      // the folded canopy hangs by its loop from the crook of the arm.
      const support = hand[1] < 50 ? elbow : hand
      umbrella(b,support,rain,side ? .24 : hand[1] < 50 ? .035 : left ? .15 : -.10)
    }
    if (front) {
      ctx.save()
      ctx.translate(...hand)
      ctx.rotate(Math.atan2(elbow[0] - hand[0],hand[1] - elbow[1]))
      if (row === 0 || row === 1 || row === 16 || row === 2) b.line(ivory,2,'M-5 -3H5')
      b.fill(skin,'M-4 -2Q-5 3 -2 6Q2 8 4 4L4 -2Z')
      b.dot(tan,3.2,1.8,1.8,2.4)
      if (!left && gesturing && (action === 'talk' || action === 'wave')) {
        b.line(skin,3.7,'M-2 2L-3 9M1 3L1 10M3 2L5 8M-2 0L-7 3')
      }
      ctx.restore()
    } else b.dot(tan,...hand,4,5)
    if (!left && gesturing) prop(b,action,hand,alt,skin)
  }

  if (side) arm(false)
  if (carry === 'pack' && !away) pack(b,bag,side,false)
  if (carry === 'satchel' && !away) satchel(b,bag,side)
  jacket(b,outfit,row,side,away,stride,tan,gesturing && action === 'photo',coat,shade)
  const down = gesturing && ['watch','book','paper','timetable','map','ticket'].includes(action)
  face(b,outfit,row,side,away,down ? .27 + alt*.042 : (old ? .12 : row%2 ? -.043 : .028) - .054*alt + pass*.019,skin,tan)
  if (action === 'phones' && !away) cassette(b,side)
  arm(true)
  if (!side) arm(false)
  if (carry === 'pack' && away) pack(b,bag,false,true)
  if (carry === 'satchel' && away) satchel(b,bag,false)
  ctx.restore()
}
