import { readEnumPref, readFlagPref, writePref } from '../storage.ts'

const MOTION_KEY = 'yamanote-ride-motion'
const LAMP_KEY = 'yamanote-reading-lamp'
const HAPTICS_KEY = 'yamanote-ride-haptics'

// Read once on launch. An explicit choice in Pause takes priority over the
// system default, and still takes effect if the browser blocks storage.
const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
let motion = Number(readEnumPref(MOTION_KEY, ['0', '0.5', '1'], reduce ? '0' : '1'))
let haptics = readFlagPref(HAPTICS_KEY, true)
let lampContact = readFlagPref(LAMP_KEY, !reduce)

/** The left lamp and its ballast share one switch. Steady reading light stays on. */
export function getLampContact(): boolean {
  return lampContact
}

export function setLampContact(enabled: boolean): void {
  lampContact = enabled
  writePref(LAMP_KEY, enabled ? '1' : '0')
}

/** Multiplier for the visual ride only. Vibration is an independent choice. */
export function getRideMotion(): number {
  return motion
}

export function setRideMotion(value: number): void {
  if (value !== 0 && value !== 0.5 && value !== 1) return
  motion = value
  writePref(MOTION_KEY, String(value))
}

export type ImpactKind = 'notch' | 'doors' | 'emergency' | 'rail' | 'stop'
interface HapticBridge {
  postMessage(message: { kind: ImpactKind; intensity: number }): void
}

/** Present only in the local iPhone wrapper on hardware that supports impacts. */
export function rideBridge(): HapticBridge | undefined {
  const host = globalThis as { webkit?: { messageHandlers?: { japanLoopHaptics?: HapticBridge } } }
  const bridge = host.webkit?.messageHandlers?.japanLoopHaptics
  return typeof bridge?.postMessage === 'function' ? bridge : undefined
}

/** Do not send a test pulse when opening the menu. */
export function hasRideHaptics(): boolean {
  try {
    return !!rideBridge() || typeof globalThis.navigator?.vibrate === 'function'
  } catch {
    return false
  }
}

export function getRideHaptics(): boolean {
  return haptics && hasRideHaptics()
}

export function setRideHaptics(enabled: boolean): void {
  haptics = enabled
  writePref(HAPTICS_KEY, enabled ? '1' : '0')
}
