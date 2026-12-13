/** Display the actual change in the tally, after its zero floor, on the line that earned it. */
export function scoreChange(delta: number): string {
  if (!delta) return ''
  return delta > 0 ? `  +${delta}` : `  −${-delta}`
}
