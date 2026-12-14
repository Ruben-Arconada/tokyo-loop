// Japan Loop's own enamel distance plates. A common 128 × 96 blank, four
// painted numerals with wide counters, and a diminishing row of black bars.
// The bars identify the distance even where the previous board was omitted.
export const APPROACH_MARKS = { 500: 3, 250: 2, 100: 1 } as const
export type ApproachDistance = keyof typeof APPROACH_MARKS

// Hand-cut 30 × 52 figures. No system font substitution on a different phone.
const figures: Record<string, string> = {
  '0': 'M0 16Q0 0 15 0T30 16V36Q30 52 15 52T0 36Z M10 15V37Q10 43 15 43T20 37V15Q20 9 15 9T10 15Z',
  '1': 'M2 9L14 0H22V43H29V52H2V43H11V13L2 20Z',
  '2': 'M0 16Q0 0 15 0Q30 0 30 14C30 24 24 29 18 36L12 42H30V52H0V43L15 25Q20 19 20 14Q20 9 15 9Q10 9 10 16Z',
  '5': 'M2 1H29V11H11L10 21Q13 18 18 18Q30 18 30 32V37Q30 52 15 52Q0 52 0 37H10Q10 43 15 43Q20 43 20 37V32Q20 27 15 27Q11 27 10 30H1Z',
}

export function paintApproachPlate(c: CanvasRenderingContext2D, metres: ApproachDistance) {
  c.save()
  const ink = '#161a17'
  c.fillStyle = ink
  c.fillRect(0, 0, 128, 96)
  c.fillStyle = '#868476'
  c.fillRect(1, 1, 126, 1)
  c.fillRect(1, 2, 1, 92)
  c.fillStyle = '#f9f2d5'
  c.fillRect(4, 4, 120, 61)
  c.fillStyle = '#f2b533'
  c.fillRect(4, 65, 120, 27)

  c.fillStyle = ink
  for (const [i, digit] of Array.from(String(metres)).entries()) {
    c.save()
    c.translate(8 + 34 * i, 9)
    c.fill(new Path2D(figures[digit]), 'evenodd')
    c.restore()
  }
  // Keep the unit inside its 14 px margin on every platform.
  c.fill(new Path2D('M108 61V50H111V51Q114 48 116 51Q122 48 122 54V61H119V54Q119 51 116.5 54V61H113.5V54Q113.5 51 111 54V61Z'))

  const marks = APPROACH_MARKS[metres]
  for (let i = 0; i < marks; i++) c.fillRect(54 + 32 * (i - (marks - 1) / 2), 70, 20, 17)

  // A pair of dull fasteners and chips at the folded lip, kept off the type.
  for (const x of [10, 118]) {
    c.fillStyle = '#92611d'
    c.fillRect(x - 2, 78, 4, 4)
    c.fillStyle = '#514b3a'
    c.fillRect(x - 2, 76, 4, 4)
    c.fillStyle = '#e0cf9d'
    c.fillRect(x - 1, 76, 2, 2)
  }
  c.fillStyle = '#968269'
  for (const [x, y, w] of [[5, 4, 4], [83, 4, 2], [120, 5, 4], [4, 88, 2], [36, 91, 4], [113, 90, 6]]) {
    c.fillRect(x, y, w, 2)
  }
  c.restore()
}
