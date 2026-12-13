import { getRideHaptics, rideBridge, type ImpactKind } from './rideSettings.ts'

// Use wall time. Several physics ticks can land in one frame on a busy phone.
// Never queue a late vibration after its sound or after the game has paused.
let previousRailAt = -Infinity
let nextRailAt = 0
let vibratingUntil = 0

function pulse(now: number, kind: ImpactKind, intensity: number, pattern: VibratePattern): boolean {
  try {
    if (!getRideHaptics() || globalThis.document?.hidden) return false
    const bridge = rideBridge()
    if (bridge) bridge.postMessage({ kind, intensity })
    else if (!navigator.vibrate(pattern)) return false
    vibratingUntil = now + (typeof pattern === 'number' ? pattern : pattern.reduce((sum, ms) => sum + ms, 0))
    return true
  } catch {
    // A denied or incomplete WebView implementation must never interrupt driving.
    return false
  }
}

/** One axle crossing. Duration is the only intensity control in the web API. */
export function railHaptic(speed01: number, strength: number): void {
  if (!(speed01 >= 0.06 && strength > 0)) return
  const now = performance.now()
  if (now < nextRailAt) return
  const force = Math.min(1, speed01 * strength)
  // Keep the following axle softer even on approach. This is the final
  // transient intensity for the phone, without a second attenuation in Swift.
  const intensity = 0.48 + 0.16 * Math.min(1, strength) + 0.34 * force
  if (!pulse(now, 'rail', intensity, 4 + Math.round(3 * force))) return
  // Keep the two distinct taps of the bogie (~65 ms apart at top speed),
  // while limiting catch-up to two taps in any 240 ms window.
  // At 30 Hz a pair can occupy adjacent frames (33 ms apart).
  nextRailAt = Math.max(now + 28, previousRailAt + 240)
  previousRailAt = now
}

/** Controls always take priority over the rail, including during a rapid drag. */
export function controlHaptic(kind: 'notch' | 'emergency' | 'doors'): void {
  const now = performance.now()
  const intensity = kind === 'emergency' ? 1 : kind === 'doors' ? 0.75 : 0.82
  if (pulse(now, kind, intensity, kind === 'emergency' ? [18, 32, 18] : kind === 'doors' ? 12 : 8)) {
    nextRailAt = Math.max(nextRailAt, now + 120)
  }
}

export function stopRideHaptics(): void {
  // Cancel even if the page just went hidden or the preference has changed.
  if (vibratingUntil > performance.now()) {
    try {
      const bridge = rideBridge()
      if (bridge) bridge.postMessage({ kind: 'stop', intensity: 0 })
      else navigator.vibrate?.(0)
    } catch { /* cancellation is best effort */ }
  }
  vibratingUntil = nextRailAt = 0
  previousRailAt = -Infinity
}
