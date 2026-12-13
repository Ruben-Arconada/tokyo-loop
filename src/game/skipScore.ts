// ————————————————————————————————————————————————————————————————
// Whether a skipped station must refresh the score chip.
//
// A skip always breaks the perfect-stop streak, but Game.onMissed only
// published the score (commitScore → UI.setScore, the one way the HUD
// learns the streak) when the skip cost points. A skip that cost 0 left
// «MEJOR … · 🔥x4» on screen for a whole segment with the streak already
// gone. Refreshing on EVERY skip would also pulse the score chip ('bump')
// for a skip that changed nothing on it; so it refreshes when the score
// moved OR there was a streak for the HUD to drop. «A streak» is any streak
// (> 0), not the 2 from which the HUD paints the flame: the rule must not
// depend on a threshold that lives in UI.paintBest. The price is one pulse
// with nothing new on the chip after a streak of exactly 1 and a free skip.
//
// Pure so it is tested under node; Game.ts cannot be.
// ————————————————————————————————————————————————————————————————

/** True when a skip with this penalty, after a streak of `streakBefore` perfect stops, changes the score chip. */
export function skipRefreshesScore(penalty: number, streakBefore: number): boolean {
  return penalty > 0 || streakBefore > 0
}
