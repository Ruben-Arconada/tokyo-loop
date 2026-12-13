import * as THREE from 'three'

export const CAR_TYPES = ['sedan', 'taxi', 'kei', 'van', 'pickup', 'hatch'] as const
export type CarType = (typeof CAR_TYPES)[number]

// Length, half-width, sill of the windows, roof height, front and rear glazing
// at the belt and at the roof. The micro truck sits over its front axle.
type Profile = [number, number, number, number, number, number, number, number]
const profiles: Record<CarType, Profile> = {
  sedan: [4.36, 0.81, 0.87, 1.39, 1.03, -1.42, 0.39, -0.92],
  taxi: [4.43, 0.812, 0.92, 1.47, 1.06, -1.48, 0.48, -1.01],
  kei: [3.15, 0.686, 0.86, 1.48, 0.98, -1.47, 0.56, -1.32],
  van: [4.16, 0.79, 1.035, 1.93, 1.96, -1.96, 1.61, -1.91],
  pickup: [3.18, 0.692, 0.97, 1.72, 1.46, 0.19, 1.205, 0.245],
  hatch: [3.89, 0.798, 0.845, 1.325, 0.99, -1.81, 0.31, -0.96],
}

export function carLength(type: CarType) {
  return profiles[type][0]
}

type Point = [number, number, number]
const trim = 0x242732,
  tyre = 0x161820,
  chrome = 0xbec5bd,
  amber = 0xfda032

/** One paint-baked body for a shared traffic mesh. +Z leads. Brake lamps are
 * separate from tail lights so a stopped car reads even in the daytime. */
export function makeCar(type: CarType, paint: number): THREE.BufferGeometry {
  const pos: number[] = [],
    rgb: number[] = [],
    lamp: number[] = [],
    indices: number[] = []
  const color = new THREE.Color()
  function poly(points: Point[], hex: number, gain = 1, signal = 0, upperGain = gain) {
    const start = lamp.length
    color.setHex(hex)
    for (let k = 0; k < points.length; k++) {
      const l = k < 2 ? gain : upperGain
      pos.push(...points[k])
      lamp.push(signal)
      rgb.push(Math.min(1, color.r * l), Math.min(1, color.g * l), Math.min(1, color.b * l))
      if (k >= 2) indices.push(start, start + k - 1, start + k)
    }
  }
  // From the front edge towards the rear, counterclockwise seen from above.
  function ring(w: number, y: number, f: number, r: number, cut: number): Point[] {
    return [
      [-w + cut, y, f],
      [w - cut, y, f],
      [w, y, f - cut],
      [w, y, r + cut],
      [w - cut, y, r],
      [-w + cut, y, r],
      [-w, y, r + cut],
      [-w, y, f - cut],
    ]
  }
  function band(lo: Point[], hi: Point[], hex: number, brightness = 1) {
    for (let k = 0; k < 8; k++) {
      const next = (k + 1) % 8
      poly([lo[k], lo[next], hi[next], hi[k]], hex, brightness * [0.82, 0.88, 0.72, 0.56, 0.63, 0.74, 0.85, 0.97][k])
    }
  }
  function block(x: number, y: number, z: number, width: number, h: number, d: number, hex: number, signal = 0) {
    const a = x - width / 2,
      b = x + width / 2,
      f = z + d / 2,
      r = z - d / 2,
      t = y + h
    poly(
      [
        [a, y, f],
        [b, y, f],
        [b, t, f],
        [a, t, f],
      ],
      hex,
      0.82,
      signal,
    )
    poly(
      [
        [b, y, f],
        [b, y, r],
        [b, t, r],
        [b, t, f],
      ],
      hex,
      0.68,
      signal,
    )
    poly(
      [
        [b, y, r],
        [a, y, r],
        [a, t, r],
        [b, t, r],
      ],
      hex,
      0.62,
      signal,
    )
    poly(
      [
        [a, y, r],
        [a, y, f],
        [a, t, f],
        [a, t, r],
      ],
      hex,
      0.79,
      signal,
    )
    poly(
      [
        [a, t, f],
        [b, t, f],
        [b, t, r],
        [a, t, r],
      ],
      hex,
      1,
      signal,
    )
    poly(
      [
        [a, y, r],
        [b, y, r],
        [b, y, f],
        [a, y, f],
      ],
      hex,
      0.37,
      signal,
    )
  }
  const [length, w, belt, roof, front, rear, topF, topR] = profiles[type]
  const l = length / 2,
    f = l - 0.078
  const taxi = type === 'taxi',
    truck = type === 'pickup',
    van = type === 'van'
  const kei = type === 'kei',
    hatch = type === 'hatch',
    small = truck || kei
  const tyreR = small ? 0.246 : van ? 0.31 : 0.282
  const shadow = ring(w + 0.024, 0.012, l - 0.065, -l + 0.065, 0.225)
  poly(shadow, 0x353639)
  const base = ring(w - 0.065, 0.178, f - 0.062, 0.062 - f, 0.125)
  const skirt = ring(w, 0.33, f, -f, 0.087)
  const shoulder = ring(w, belt - 0.105, f, -f, 0.087)
  const deck = ring(w - 0.046, belt, f - 0.032, 0.032 - f, 0.055)
  band(base, skirt, trim)
  band(skirt, shoulder, paint, 0.94)
  band(shoulder, deck, paint, 1.08)
  if (truck) {
    // Drop the floor into the kei bed. The top rail wraps around its recess.
    const inset = ring(w - 0.098, belt, 0.106, -f + 0.082, 0.024)
    const floor = ring(w - 0.098, belt - 0.187, 0.106, -f + 0.082, 0.024)
    const rim = ring(w - 0.076, belt, 0.154, -f + 0.048, 0.044)
    band(rim, inset, paint)
    band(inset, floor, paint, 0.72)
    poly(floor, 0x6a6155)
    poly([deck[0], deck[1], deck[2], [w - 0.046, belt, 0.154], [0.046 - w, belt, 0.154], deck[7]], paint, 1.13)
  } else poly(deck, paint, 1.13)
  poly(base.reverse(), trim, 0.46)

  const v = w - 0.056,
    u = w - (truck || van ? 0.106 : 0.159)
  const lower = ring(v, belt, front, rear, 0.046)
  const upper = ring(u, roof - 0.054, topF, topR, 0.051)
  const cap = ring(u - 0.046, roof, topF - 0.04, topR + 0.04, 0.053)
  band(lower, upper, paint)
  band(upper, cap, van ? 0xedece2 : paint, 1.12)
  poly(cap, van ? 0xf7f3e7 : paint, 1.12)
  const contrast = new THREE.Color(paint).g > 0.27 ? 0x12665c : 0xf2da9b
  const plate = small ? 0xf3bd31 : taxi ? 0x12644c : 0xe9e9d8

  for (const s of [-1, 1]) {
    // Flats on the near-vertical nose or tail, including wraparound rubber bumpers.
    function end(x: number, y: number, width: number, h: number, depth: number, col: number, sig = 0) {
      const a = x - (s * width) / 2,
        b = x + (s * width) / 2,
        z = s * (f + depth)
      poly(
        [
          [a, y, z],
          [b, y, z],
          [b, y + h, z],
          [a, y + h, z],
        ],
        col,
        1,
        sig,
      )
    }
    block(0, 0.274, s * (l - 0.088), w * 2 - 0.022, 0.141, 0.164, trim)
    end(0, 0.348, w * 1.91, 0.023, 0.072, chrome)
    const lights = belt - 0.314
    end(0, lights - 0.022, 2 * w - 0.185, 0.214, 0.004, trim)
    if (s > 0) {
      for (let i = 0; i < 3; i++) end(0, lights + 0.036 + 0.048 * i, w * 0.72, 0.013, 0.008, chrome)
      end(0, lights + 0.053, 0.056, 0.073, 0.011, 0xe7d5ac)
    }
    for (const n of [-1, 1]) {
      const x = n * (w - 0.219)
      end(x, lights, 0.236, 0.159, 0.009, s > 0 ? 0xffedc4 : 0xcd2920, s > 0 ? 1 : 2)
      if (s < 0) {
        end(x, lights + 0.068, 0.226, 0.083, 0.012, 0xf84227, 3)
        end(n * (w - 0.37), lights, 0.054, 0.103, 0.009, 0xc0bfb7)
      } else if (!truck && !kei) end(x, lights, 0.014, 0.159, 0.012, trim)
      end(n * (w - 0.115), lights, 0.083, 0.159, 0.014, amber)
    }
    // Green commercial, yellow kei or white private registration plates.
    const py = lights - 0.134
    end(0, py, 0.324, 0.149, 0.073, plate)
    for (let i = 0; i < 4; i++) end((i - 1.5) * 0.064, py + 0.033, 0.031, 0.061, 0.078, taxi ? 0xe5ecd8 : 0x314337)

    // Reflection and a small silhouette painted into the windshield, like the train face.
    const low = s > 0 ? front : rear,
      high = s > 0 ? topF : topR
    const glass = (x: number, t: number, d = 0.005): Point => [
      x * s * (v + (u - v) * t),
      belt + (roof - 0.054 - belt) * t,
      low + (high - low) * t + s * d,
    ]
    poly([glass(-0.922, 0.02), glass(0.922, 0.02), glass(0.922, 0.98), glass(-0.922, 0.98)], trim)
    poly(
      [glass(-0.874, 0.08, 0.008), glass(0.874, 0.08, 0.008), glass(0.874, 0.92, 0.008), glass(-0.874, 0.92, 0.008)],
      0x475c66,
      0.44,
      0,
      1.35,
    )
    if (s > 0) {
      poly(
        [glass(-0.85, 0.09, 0.011), glass(-0.08, 0.09, 0.011), glass(-0.21, 0.31, 0.011), glass(-0.71, 0.31, 0.011)],
        0x202c38,
      )
      const head = (x: number, t: number, d = 0.015) =>
        glass(x, 0.26 + (t - 0.26) * (van ? 0.667 : truck ? 0.78 : 1), d)
      poly(
        [
          head(-0.57, 0.21),
          head(-0.36, 0.21),
          head(-0.3, 0.51),
          head(-0.32, 0.68),
          head(-0.49, 0.74),
          head(-0.62, 0.63),
          head(-0.62, 0.41),
        ],
        0x222b37,
      )
      poly(
        [
          head(-0.51, 0.305, 0.019),
          head(-0.408, 0.305, 0.019),
          head(-0.355, 0.408, 0.019),
          head(-0.36, 0.562, 0.019),
          head(-0.551, 0.525, 0.019),
          head(-0.576, 0.39, 0.019),
        ],
        0xb68e75,
      )
      poly(
        [glass(-0.84, 0.85, 0.012), glass(0.86, 0.61, 0.012), glass(0.86, 0.915, 0.012), glass(-0.84, 0.915, 0.012)],
        0x637c86,
      )
      poly(
        [
          glass(-0.63, 0.085, 0.023),
          glass(-0.615, 0.18, 0.023),
          glass(-0.544, 0.249, 0.023),
          glass(-0.53, 0.219, 0.023),
        ],
        trim,
      )
      poly(
        [
          glass(-0.544, 0.249, 0.023),
          glass(-0.53, 0.219, 0.023),
          glass(-0.36, 0.219, 0.023),
          glass(-0.34, 0.249, 0.023),
        ],
        trim,
      )
      poly(
        [
          glass(-0.36, 0.219, 0.023),
          glass(-0.29, 0.085, 0.023),
          glass(-0.26, 0.085, 0.023),
          glass(-0.34, 0.249, 0.023),
        ],
        trim,
      )
    }
    // Door glazing, black seals and painted pillars. Cab-over truck has a single window.
    const side = (t: number, h: number, d = 0.005): Point => [
      s * (v + (u - v) * h + d),
      belt + (roof - 0.054 - belt) * h,
      front + (topF - front) * h + (rear - front + (topR - rear - topF + front) * h) * t,
    ]
    const divisions = truck ? [0, 1] : van ? [0, 0.329, 0.67, 1] : kei || hatch ? [0, 0.567, 1] : [0, 0.505, 1]
    for (let k = 1; k < divisions.length; k++) {
      const gap = truck ? 0.091 : 0.054
      const a = divisions[k - 1] + (k === 1 ? gap : 0.014)
      const b = divisions[k] - (k === divisions.length - 1 ? gap : 0.014)
      function pane(m: number, bottom: number, top: number, depth: number, hex: number) {
        const p = s > 0 ? a + m : b - m,
          q = s > 0 ? b - m : a + m
        poly(
          [side(p, bottom, depth), side(q, bottom, depth), side(q, top, depth), side(p, top, depth)],
          hex,
          0.57,
          0,
          1.2,
        )
      }
      pane(0, 0.024, 0.978, 0.005, trim)
      pane(0.013, 0.083, 0.918, 0.009, k === 1 ? 0x4c6471 : 0x394d5c)
      pane(0.013, 0.71, 0.918, 0.012, k === 1 ? 0x637c87 : 0x536973)
    }
    function door(z: number, y: number, len: number, h: number, col: number, depth = 0.004) {
      const x = s * (w + depth),
        a = z + (s * len) / 2,
        b = z - (s * len) / 2
      poly(
        [
          [x, y, a],
          [x, y, b],
          [x, y + h, b],
          [x, y + h, a],
        ],
        col,
      )
    }
    door(0, 0.401, 2 * f - 0.18, 0.055, trim)
    door(0, 0.445, 2 * f - 0.18, 0.012, chrome, 0.005)
    if (taxi || van) {
      door(0, belt - 0.285, 2 * f - 0.18, 0.128, contrast)
      door(0, belt - 0.331, 2 * f - 0.18, 0.018, contrast)
    }
    if (taxi) {
      const badge = (r: number, x: number, col: number) =>
        poly(
          Array.from({ length: 8 }, (_, i) => {
            const a = (i * Math.PI) / 4
            return [s * (w + x), belt - 0.311 + r * Math.cos(a), 0.413 + s * r * Math.sin(a)]
          }),
          col,
        )
      badge(0.136, 0.008, contrast)
      badge(0.099, 0.012, paint)
      badge(0.051, 0.016, contrast)
    }
    if (truck) {
      door(0.19, 0.465, 0.023, belt - 0.571, trim, 0.007)
      for (const z of [-1.14, -0.659, -0.178]) door(z, 0.491, 0.126, 0.06, chrome, 0.009)
    }
    for (let k = 1; k < divisions.length; k++) {
      const z = front + (rear - front) * divisions[k]
      if (k < divisions.length - 1) door(z, 0.475, 0.018, belt - 0.58, trim, 0.007)
      if (k === 1 || (!kei && !hatch && !truck && k === 2)) door(z + 0.206, belt - 0.184, 0.147, 0.037, trim, 0.008)
    }
    const mirror = taxi || type === 'sedan' ? f - 0.393 : front - 0.173
    block(s * (w - 0.032), belt - 0.06, mirror, 0.071, 0.152, 0.04, trim)
    block(s * (w + 0.006), belt + 0.054, mirror, 0.149, 0.104, 0.09, trim)
    // Tread joins an outer tyre ring to a deeply shaded inner face.
    for (const station of [-1, 1]) {
      const axle = station * (l - (small ? 0.528 : van ? 0.731 : 0.913))
      const face = w + 0.057
      const spoke = (i: number, r: number, x: number): Point => {
        const a = (s * i * Math.PI) / 6
        return [s * x, tyreR + Math.cos(a) * r, axle + Math.sin(a) * r]
      }
      const circle = (r: number, x: number, hex: number) =>
        poly(
          Array.from({ length: 12 }, (_, i) => spoke(i, r, x)),
          hex,
        )
      poly(
        Array.from({ length: 7 }, (_, i) => spoke(i - 3, tyreR * 1.114, w + 0.012)),
        0x11151c,
      )
      for (let i = 0; i < 12; i++)
        poly(
          [
            spoke(i, tyreR, w - 0.124),
            spoke(i + 1, tyreR, w - 0.124),
            spoke(i + 1, tyreR, face),
            spoke(i, tyreR, face),
          ],
          tyre,
          0.56 + 0.52 * (1 + Math.cos(((i + 0.5) * Math.PI) / 6)),
        )
      poly(
        Array.from({ length: 12 }, (_, i) => spoke(-i, tyreR, w - 0.124)),
        tyre,
        0.73,
      )
      circle(tyreR, face, tyre)
      circle(tyreR * 0.635, face + 0.003, chrome)
      circle(tyreR * 0.461, face + 0.006, 0x606574)
      poly(
        Array.from({ length: 6 }, (_, i) => spoke(2 * i, tyreR * 0.273, face + 0.009)),
        chrome,
      )
    }
  }
  if (taxi) {
    block(0, roof, -0.17, 0.54, 0.04, 0.205, trim)
    block(0, roof + 0.04, -0.17, 0.43, 0.156, 0.155, 0xffeda5, 4)
    for (const z of [-0.25, -0.09]) block(0, roof + 0.068, z, 0.077, 0.089, 0.009, 0xc33627)
  }
  if (truck) {
    for (const x of [-0.53, -0.265, 0, 0.265, 0.53]) block(x, belt - 0.186, -0.646, 0.036, 0.018, 1.434, 0x908373)
    for (const s of [-1, 1]) block(s * (w - 0.078), belt - 0.004, -0.65, 0.072, 0.054, 1.688, paint)
    block(0, belt - 0.004, -f + 0.058, 2 * w - 0.106, 0.054, 0.06, paint)
  }
  if (hatch) block(0, belt + 0.046, -f + 0.124, 2 * w - 0.172, 0.055, 0.17, trim)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
  geometry.setAttribute('lamp', new THREE.Float32BufferAttribute(lamp, 1))
  geometry.setIndex(indices)
  return geometry
}
