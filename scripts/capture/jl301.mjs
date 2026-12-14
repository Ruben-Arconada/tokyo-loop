// Offline artwork for the loading screen, the start menu and installed icons.
// In the browser on the local Vite origin, run
//   (await import('/scripts/capture/jl301.mjs')).downloadPrints()
// Place the resulting files in public/icons/. No part of this scene is
// loaded at runtime. Both trains in play and this print use TrainConsist.
import * as T from 'three'
import { CAR_LEN, TrainConsist, WINDSCREEN } from '../../src/game/TrainConsist.ts'
import { HEAD } from '../../src/game/showaExterior.ts'
import { coverDriver } from './coverDriver.ts'

function paper(w, h, opaque=true) {
  const page = document.createElement('canvas')
  page.width = w
  page.height = h
  const ink = page.getContext('2d',{alpha:!opaque})
  ink.imageSmoothingQuality='high'
  return ink
}

export function makeImages(args=['poster']){
  const renderer = new T.WebGLRenderer({antialias:true, alpha:true,preserveDrawingBuffer:true})
  const scene = new T.Scene()
  const straight = {
    pointAt:(t,v = new T.Vector3())=>v.set(0,0,(t-.5)*1000),
    tangentAt:(_t,v=new T.Vector3())=>v.set(0,0,1),
    getLength:()=>1000,
  }
  const train = new TrainConsist(scene,straight,true,true,true,true)
  train.setVisible(true)
  const sky = new T.HemisphereLight(0xfff9f0,0x897889,1.58)
  const sun = new T.DirectionalLight(0xfff2d5,2.52)
  sun.position.set(6,7,5)
  const rim = new T.DirectionalLight(0xffbd76,3.8)
  rim.position.set(-5,2,-2)
  scene.add(sky,sun,rim)
  const images = {}
  if(args[0]==='poster'){
    rightOfWay(scene)
    scene.fog=new T.Fog(0x563444,16,58)
    const size = 2048
    const ctx = paper(size,size)
    ctx.scale(size / 1000, size / 1000)
    backdrop(ctx)
    const camera=new T.PerspectiveCamera(42,1,.08,150)
    camera.position.set(6.7,3.85,38.9)
    camera.lookAt(0,3.88,26.8)
    renderer.setSize(size,size)
    train.update(.5,0,'left',.32,undefined,36)
    // A one-off illustration for the travel print. The game keeps the
    // real windscreen, side windows and driving desk completely clear.
    const pilot = new T.Mesh(new T.PlaneGeometry(WINDSCREEN.paneH,WINDSCREEN.paneH),
      new T.MeshBasicMaterial({map:coverDriver(),transparent:true,depthWrite:false,color:0xd4e1e6}))
    pilot.position.set(.03,WINDSCREEN.centreY-.26,CAR_LEN/2+WINDSCREEN.z-.18)
    pilot.applyMatrix4(train.carMatrix(0))
    pilot.renderOrder=-1
    scene.add(pilot)
    renderer.render(scene,camera)
    ctx.drawImage(renderer.domElement,0,0,1000,1000)
    const shade = ctx.createLinearGradient(0,742,0,1000)
    shade.addColorStop(0,'#1c112400')
    shade.addColorStop(1,'#100d24bb')
    ctx.fillStyle=shade
    ctx.fillRect(0,742,1000,258)
    // Local to the printed scene. The flares follow the actual two lenses.
    for(const sign of [-1,1]){
      const q = new T.Vector3(sign*HEAD.x,HEAD.y,CAR_LEN/2+WINDSCREEN.z+.2)
        .applyMatrix4(train.carMatrix(0)).project(camera)
      const x=(q.x+1)*500, y=(1-q.y)*500
      const light=ctx.createRadialGradient(x,y,0,x,y,73)
      light.addColorStop(0,'#fffada')
      light.addColorStop(.21,'#ffe57bde')
      light.addColorStop(.34,'#ffb74870')
      light.addColorStop(.62,'#ff933621')
      light.addColorStop(1,'#eb631200')
      ctx.globalCompositeOperation='screen'
      ctx.fillStyle=light
      ctx.fillRect(x-73,y-73,146,146)
      ctx.globalCompositeOperation='source-over'
    }
    const variant = (name, pixels, scale=1, shiftX=0, shiftY=0)=>{
      const c=paper(pixels,pixels)
      c.drawImage(ctx.canvas,pixels*shiftX,pixels*shiftY,pixels*scale,pixels*scale)
      images[name+'.png']=c.canvas.toDataURL()
    }
    variant('jl301',1024)
    variant('icon-512',512,1.31,-.025,-.277)
    variant('icon-192',192,1.31,-.025,-.277)
    variant('apple-touch-icon',180,1.31,-.025,-.277)
    variant('icon-maskable-512',512,1.16,-.002,-.16)
    const tiny=paper(32,32,false)
    const atlas=scene.children[0].children.find(m=>m.count===2 && !m.castShadow).material.map.image
    tiny.beginPath()
    tiny.arc(16,16,16,0,Math.PI*2)
    tiny.clip()
    tiny.drawImage(atlas,320,0,192,192,0,0,32,32)
    images['favicon-32.png']=tiny.canvas.toDataURL()
    const card=paper(1200,630)
    card.fillStyle='#102729'
    card.fillRect(0,0,1200,630)
    card.drawImage(ctx.canvas,0,0,630,630)
    for(const y of [145,477]){
      card.fillStyle='#d5a457'
      card.fillRect(692,y,449,2)
      card.fillStyle='#ed633d'
      card.fillRect(692,y+6,449,5)
    }
    card.textAlign='center'
    card.fillStyle='#f8c573'
    card.font='bold 30px "Hiragino Sans",sans-serif'
    card.fillText('ジャパンループ',916,239)
    card.fillStyle='#fff0c9'
    card.font='900 84px "Helvetica Neue",sans-serif'
    card.fillText('Japan Loop',916,345,474)
    card.fillStyle='#efd4a3'
    card.font='bold 23px monospace'
    card.fillText('J L   •   3 0 1',916,422)
    images['ogimage.png']=card.canvas.toDataURL()
  } else {
    // Inspection sheet with the actual materials and no surrounding art.
    scene.background = new T.Color(0x9ca8a7)
    function draw(name,w,h,eye,target,fov,load=32,doors=0,night=.05){
      const cam = new T.PerspectiveCamera(fov,w/h,.05,300)
      cam.position.set(...eye)
      cam.lookAt(...target)
      renderer.setSize(w,h)
      train.update(.5,doors,'left',night,undefined,load)
      renderer.render(scene,cam)
      console.log(name,renderer.info.render.triangles,renderer.info.render.calls)
      images[name+'.png'] = renderer.domElement.toDataURL()
    }
    draw('cara',750,740,[.9,3.8,37],[.1,2.7,29.8],42)
    draw('tres',1120,630,[8,5.6,39],[0,2.7,26.8],31)
    draw('puertas',1120,590,[10,2.9,21],[0,2.65,19],33,30,1)
    draw('perfil',1120,590,[7,3.5,26],[0,2.6,19],33,48)
    draw('libre',1120,590,[9,3.25,18],[0,2.5,18],32,0)
  }
  renderer.dispose()
  return images
}

export function downloadPrints(){
  for(const [name,url] of Object.entries(makeImages())){
    const link=document.createElement('a')
    link.download=name
    link.href=url
    link.click()
  }
}
// Railway travel print. Art direction only, no second copy of the train.
// This scene is rendered offline and isn't imported by the game.
function backdrop(ctx) {
  let seed = 301
  const rand = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296
  const fill = (colour, x, y, w, h) => { ctx.fillStyle = colour; ctx.fillRect(x, y, w, h) }
  function poly(colour, points) {
    ctx.fillStyle = colour
    ctx.beginPath()
    for (const [x, y] of points) ctx.lineTo(x, y)
    ctx.closePath()
    ctx.fill()
  }
  function line(colour, width, ...points) {
    ctx.strokeStyle = colour
    ctx.lineWidth = width
    ctx.beginPath()
    for (const [x, y] of points) ctx.lineTo(x, y)
    ctx.stroke()
  }
  const sky = ctx.createLinearGradient(0, 0, 0, 570)
  for (const [stop, ink] of [[0,'#1c5162'],[.28,'#5d9fa1'],[.54,'#ffc882'],[.78,'#f58952'],[1,'#da5543']]) sky.addColorStop(stop,ink)
  fill(sky,0,0,1000,1000)
  const glow = ctx.createRadialGradient(612,220,10,612,220,344)
  glow.addColorStop(0,'#ffeabdcd')
  glow.addColorStop(1,'#fff0c800')
  fill(glow,0,0,1000,600)
  ctx.beginPath()
  ctx.arc(612,220,136,0,Math.PI*2)
  ctx.fillStyle='#ff5524'
  ctx.fill()
  for (let i=0;i<32;i++) {
    const x = rand()*1150-190, y = 44+rand()*224, span=55+rand()*156
    if (x>366 && x<663 && y<211) continue
    const h = 2+rand()*12
    poly(i%2 ? '#fbd9a999' : '#fff1c886',[[x,y],[x+span*.38,y-h*.33],[x+span*.55,y-h],[x+span*.7,y-h*.37],[x+span,y],[x+span*.8,y+1]])
  }
  // Crater, snow fields, folds in the shadow of the mountain.
  const profile=[[114,438],[305,362],[427,302],[501,257],[547,218],[567,199],[584,200],[596,197],[618,199],[632,199],[653,220],[720,269],[857,341],[1030,387],[1050,612],[80,606]]
  poly('#615473',profile)
  poly('#344766',[[105,442],[339,354],[537,264],[608,200],[589,244],[633,220],[685,269],[666,249],[702,281],[726,304],[946,405],[729,512],[176,521]])
  poly('#fff2cd',profile.slice(2,13).concat([[726,290],[641,237],[685,282],[631,246],[644,264],[610,239],[577,269],[585,241],[523,283],[563,237],[484,285],[502,266]]))
  poly('#fab684',[[596,197],[618,199],[632,199],[653,220],[720,269],[857,341],[726,290],[640,233],[658,256],[619,227],[620,213]])
  for(let i=0;i<34;i++){
    const sign = rand()>.5?1:-1, x = 600+rand()*112*sign, y=237+Math.abs(600-x)*.64+rand()*45
    poly(rand()>.59?'#fff5cf45':'#fca77940',[[x,y],[x+sign*(10+rand()*47),y+rand()*28+9],[x+sign*(4+rand()*12),y+10]])
  }
  for(const [y,c] of [[347,'#504665'],[370,'#454565'],[394,'#273b59']]){
    const ridge=[[-10,710]]
    for(let x=-10;x<1040;x+=16)ridge.push([x,y+Math.sin(x*.025)*11+rand()*11])
    poly(c,ridge.concat([[1040,710]]))
  }
  for(let i=0;i<19;i++)fill('#ffd7927a',rand()*1100-250,283+rand()*148,45+rand()*280,1+rand()*3)
  // Two ranks of downtown rooftops, the early lights coming on.
  for(const [level,tint,shade] of [[438,'#7c5265','#574866'],[509,'#3f4157','#2d354c'],[579,'#263448','#182c40']]){
    for(let x=-18;x<1000;){
      const w=17+Math.floor(rand()*45), y=level-rand()*91
      fill(tint,x,y,w,1060-y)
      fill(shade,x,y,w*.64,1060-y)
      if(rand()<.7)fill(shade,x+4,y-8,w*.42,9)
      if(rand()<.29)fill(shade,x+w*.25,y-23,2,23)
      for(let j=y+8;j<690;j+=11)for(let k=x+3;k<x+w-5;k+=8){
        if(rand()<.46)fill(rand()>.18?'#f8cb85':'#e78047',k,j,4,5)
      }
      x+=w+1
    }
  }
  // Tokyo Tower. A tapered truss and the two panoramic decks.
  ctx.save()
  ctx.translate(292,91)
  for(let i=0;i<14;i++){
    const top=89+i*20, w=6+i*i*.28, w1=6+(i+1)*(i+1)*.28
    const paint = i===3 || i===4 || i===8 ? '#fff1c6' : '#cc3b26'
    for(const s of [-1,1]){
      line(paint,4,[s*w,top],[s*w1,top+20])
      line(paint,2,[s*w,top],[-s*w1,top+20])
      line(paint,2.4,[s*w,top],[0,top])
    }
  }
  for(let n=0;n<9;n++)fill(n%2?'#fff6d8':'#cf4228',-1-n*.68,n*10,2+n*1.36,11)
  for(const [y,w] of [[125,16],[205,32]]){
    fill('#af3625',-w,y,w*2,16)
    fill('#ffecc7',-w,y+2,w*2,9)
    for(let x=-w+2;x<w;x+=5)fill('#473c4d',x,y+3,3,6)
    fill('#5a3842',-w+3,y+13,2*w-6,5)
  }
  ctx.restore()
  // The wire and a receding city pole cross the unprinted sky to the right.
  for(const x of [930,816,745]){
    const y=x===930?166:x===816?273:335
    line('#303347',6,[x,y-12],[x,538])
    line('#252734',4,[x-52,y+30],[x+56,y+30])
    line('#303347',3,[x-45,y+30],[x,y+60],[x+45,y+30])
    for(const dx of [-41,-16,16,41])fill('#ffe3aa',x+dx-3,y+21,6,9)
  }
  for(const dx of [-41,16,41]){
    ctx.strokeStyle='#352e3d'
    ctx.lineWidth=1.5
    ctx.beginPath()
    ctx.moveTo(1130+dx,-330)
    ctx.quadraticCurveTo(1007+dx,126,930+dx,187)
    ctx.quadraticCurveTo(850+dx,270,816+dx,294)
    ctx.lineTo(745+dx,356)
    ctx.lineTo(699+dx,416)
    ctx.stroke()
  }
  // Swallows in the last light.
  for(const [x,y,a] of [[410,151,1],[453,131,.65],[411,112,.54],[781,241,.7]]) {
    ctx.save();ctx.translate(x,y);ctx.scale(a,a)
    poly('#183646',[[-19,-7],[-8,-5],[0,0],[6,-7],[19,-11],[8,-5],[0,4],[-8,-2]])
    ctx.restore()
  }
}

function rightOfWay(scene) {
  function beam(x,y,z,w,h,d,colour) {
    const obj = new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color:colour,roughness:.65}))
    obj.position.set(x,y,z)
    scene.add(obj)
    return obj
  }
  const shadow = new T.Mesh(new T.PlaneGeometry(5.45,62),new T.MeshBasicMaterial({color:0x100f1b,transparent:true,opacity:.68,depthWrite:false}))
  shadow.rotateX(-Math.PI/2)
  shadow.position.set(.03,.018,-.6)
  scene.add(shadow)
  beam(0,-.58,0,6.6,.6,110,0x283140)
  beam(0,-.46,0,4.1,.4,110,0x393038)
  for(let z=-34;z<48;z+=.86) {
    beam(0,-.215,z,3.8,.14,.31,0x584844)
    for(const sign of [-1,1]) beam(1.05*sign,-.13,z,.44,.07,.29,0x242535)
  }
  for(const sign of [-1,1]){
    beam(1.05*sign,-.08,0,.088,.16,110,0x594a50)
    beam(1.05*sign,-.026,0,.156,.061,110,0xe3c598)
    beam(3.2*sign,-1.05,0,.17,1.66,110,0x663334)
    beam(3.2*sign,-.24,0,.24,.14,110,0xc47948)
    beam(3.24*sign,-.43,0,.25,.043,110,0x472e35)
    beam(3.14*sign,.54,0,.059,.067,110,0x222836)
    beam(3.14*sign,.18,0,.033,.039,110,0x322c34)
    for(let z=-34;z<48;z+=2.45) {
      beam(3.14*sign,.15,z,.07,.81,.085,0x292635)
      beam(3.29*sign,-1.08,z,.12,1.52,.12,0x8c4c36)
    }
  }
}
