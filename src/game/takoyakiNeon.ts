import * as THREE from 'three'
import { JA_FONT_STACK } from './signage.ts'
import { getRideMotion } from './rideSettings.ts'
import { GFX } from './gfxFlags.ts'

// Two circuits of painted tubes on one enamel board. The face winks and
// the steam rises. Only the small moving strokes change between circuits.
function paintCircuit(c: CanvasRenderingContext2D, wink: boolean) {
  const night = '#20162b', red = '#ff6551', rice = '#fff2bb', gold = '#ffbb4e', mint = '#79f3d9'
  c.fillStyle = night
  c.fillRect(0, 0, 320, 192)
  c.lineCap = c.lineJoin = 'round'
  const tube = (d: string, ink: string, width: number, fill?: string) => {
    const shape = new Path2D(d)
    if (fill) {
      c.fillStyle = fill
      c.fill(shape)
    }
    c.shadowBlur = 6
    c.shadowColor = c.strokeStyle = ink
    c.lineWidth = width
    c.stroke(shape)
    c.shadowBlur = 0
  }
  const dot = (x: number, y: number, r: number, ink: string) => {
    c.fillStyle = ink
    c.beginPath()
    c.arc(x, y, r, 0, 2 * Math.PI)
    c.fill()
  }
  tube('M17 8H303Q312 8 312 17V175Q312 184 303 184H17Q8 184 8 175V17Q8 8 17 8Z', red, 3)
  // Curled tentacles, a dancing octopus and its festival headband.
  tube('M45 113Q29 122 24 96M106 113Q121 121 130 99M52 119Q31 146 41 156Q47 164 53 154M101 120Q124 143 114 155Q105 163 100 155M69 121L62 157M85 121L89 157', red, 11)
  tube('M62 124Q48 140 56 145M92 124Q108 140 99 145', red, 7)
  tube('M38 94C24 19 123 15 115 94Q110 130 77 130Q43 130 38 94Z', red, 5, '#ab2735')
  tube('M35 67Q66 50 117 62M37 67L25 53M37 67L23 75', rice, 8)
  dot(77, 58, 8, rice)
  dot(77, 58, 5, red)
  dot(60, 85, 6, rice)
  if (wink) tube('M88 89L96 82L102 87', rice, 4)
  else dot(95, 85, 6, rice)
  tube('M64 105C64 91 91 91 91 105C91 119 64 119 64 105Z', gold, 5, night)
  tube('M48 99L55 97M99 97L106 99', '#ffb197', 3)

  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.font = '800 21px ' + JA_FONT_STACK
  c.fillStyle = c.shadowColor = mint
  c.shadowBlur = 4
  c.fillText('大阪名物', 222, 38)
  c.font = '900 42px ' + JA_FONT_STACK
  c.fillStyle = rice
  c.shadowColor = gold
  c.fillText('たこ焼き', 222, 81, 162)
  c.shadowBlur = 0
  tube('M142 39H167M277 39H300', mint, 3)

  // Three takoyaki and a bamboo pick in a folded paper boat.
  for (const x of [185, 222, 259]) {
    dot(x, 145, 17, gold)
    tube(`M${x - 11} 141q6 -9 12 -4t10 -1`, '#8b3424', 4)
    dot(x - 5, 144, 2, '#485f36')
    dot(x + 4, 141, 2, '#485f36')
  }
  tube('M265 131L284 112M150 148H294L275 165H169Z', rice, 4, '#a5362d')
  tube(wink ? 'M193 118q-5 -4 0 -11M225 119q-6 -5 0 -12M249 118q-5 -4 0 -11'
    : 'M188 124q8 -5 1 -12M219 124q8 -5 1 -12M244 124q8 -5 1 -12', mint, 3)
}

/** Reuse the landmark's quad and City clock. Bake once, never upload per frame. */
export function takoyakiNeon(): THREE.ShaderMaterial {
  const canvas = document.createElement('canvas')
  canvas.lang = 'ja'
  canvas.width = 320
  canvas.height = 384
  const c = canvas.getContext('2d')!
  paintCircuit(c, false)
  c.translate(0, 192)
  paintCircuit(c, true)
  const sign = new THREE.CanvasTexture(canvas)
  sign.name = 'dotonbori-takoyaki'
  return new THREE.ShaderMaterial({
    uniforms: {
      uSign: { value: sign },
      uTime: { value: 0 },
      uMotion: { get value() { return GFX.rideMotion ? getRideMotion() : 0 } },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D uSign;
      uniform float uTime, uMotion;
      void main() {
        vec2 st = vec2(vUv.x, vUv.y * 0.5);
        vec3 openEye = texture2D(uSign, st + vec2(0., 0.5)).rgb;
        vec3 wink = texture2D(uSign, st).rgb;
        float shift = smoothstep(0.18, 0.87, sin(0.94 * uTime * uMotion));
        gl_FragColor = vec4(mix(openEye, wink, shift), 1.0);
      }`,
  })
}
