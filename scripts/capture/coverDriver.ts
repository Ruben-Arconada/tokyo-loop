import * as THREE from 'three'

// The conductor is part of the travel print only. Keep the illustration
// out of the train model and the player bundles.
const SIZE = 128
const EYES = 36

export function coverDriver(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const c = canvas.getContext('2d')!
  const navy = '#1e2a44', shadow = '#111d34', lapel = '#425a79'
  const brass = '#e3b956', skin = '#f0c8a8', white = '#f7f7f2'
  function oval(fill: string, x: number, y: number, w: number, h: number) {
    c.fillStyle = fill
    c.beginPath()
    c.ellipse(x, y, w, h, 0, 0, 2 * Math.PI)
    c.fill()
  }
  function shape(fill: string, ...xy: number[]) {
    c.fillStyle = fill
    c.beginPath()
    c.moveTo(xy[0], xy[1])
    for (let i = 2; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1])
    c.closePath()
    c.fill()
  }

  // Seat, shoulders, white shirt, burgundy tie and folded jacket lapels.
  oval('#273a4a', 64, 86, 38, 51)
  shape(navy, 24, 127, 28, 72, 34, 60, 53, 53, 75, 53, 94, 60, 100, 72, 104, 127)
  shape('#cb9376', 56, 45, 72, 45, 74, 57, 64, 64, 54, 57)
  shape(white, 52, 53, 64, 60, 76, 53, 64, 86)
  shape('#a13537', 59, 60, 69, 60, 66, 65, 68, 80, 64, 86, 60, 80, 62, 65)
  for (const sign of [-1, 1]) {
    c.save()
    c.translate(64, 0)
    c.scale(sign, 1)
    shape(lapel, 11, 51, 22, 59, 17, 62, 21, 65, 0, 89)
    shape(shadow, 29, 59, 36, 64, 42, 89, 36, 98, 21, 94, 22, 83)
    shape(brass, 22, 82, 40, 85, 40, 88, 22, 85)
    c.restore()
  }
  shape(brass, 76, 71, 87, 71, 87, 75, 76, 75)

  // A small expression readable beneath the peaked cap at orbit distance.
  oval(shadow, 64, 32, 19, 20)
  for (const x of [47, 81]) oval('#da9d7c', x, 38, 3, 5)
  oval(skin, 64, 35, 16, 18)
  shape('#d79d79', 48, 29, 80, 28, 80, 34, 48, 32)
  for (const x of [57, 71]) oval('#352a29', x, EYES, 1.8, 2.8)
  shape('#98594c', 60, 45, 68, 45, 66, 47, 62, 47)
  shape(navy, 41, 12, 46, 6, 64, 3, 82, 6, 87, 12, 82, 25, 46, 25)
  shape(lapel, 42, 12, 47, 7, 64, 4, 81, 7, 86, 12, 64, 8)
  shape(brass, 44, 18, 64, 16, 84, 18, 83, 21, 64, 19, 45, 21)
  oval(brass, 64, 14, 4, 5)
  oval(shadow, 64, 14, 2, 2)
  shape('#101829', 45, 23, 83, 23, 86, 27, 74, 30, 54, 30, 42, 27)

  // Hands at the controls behind the sill. One hand rests a little higher.
  shape('#172430', 7, 98, 120, 98, 124, 128, 4, 128)
  shape('#506477', 7, 97, 121, 97, 121, 101, 7, 101)
  for (const [x, y] of [[37, 89], [91, 94]]) {
    c.fillStyle = '#0c1826'
    c.fillRect(x - 4, y, 8, 13)
    oval(white, x, y, 10, 7)
    oval(white, x + (x < 64 ? 7 : -7), y - 4, 5, 4)
    oval('#c0d0dc', x, y + 4, 8, 2)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.name = 'Cover driver'
  return texture
}
