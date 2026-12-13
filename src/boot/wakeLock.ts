// ————————————————————————————————————————————————————————————————
// Screen Wake Lock, held only while the train is being driven.
//
// The handle is a detent lever: you set a notch and let go. A run between two
// stations lasts longer than a phone's auto-lock (30 s by default on iOS), the
// outside view invites watching, and the automated probes drive for seven
// minutes with nobody touching the glass. Without a lock the screen dims and
// locks mid-run, which fires visibilitychange, cuts the audio and — for a
// probe — leaves a hole in the log.
//
// Three rules, each of which is a bug if broken:
//
//  · It may never throw or reject into the game. The API is missing on older
//    engines, refused in an installed iOS web app before 18.4, and denied on
//    low battery. Not getting a lock is normal, not an error.
//  · It is RELEASED whenever the loop stops. The pause menu and the start
//    screen must let the phone sleep: a lock that is never dropped keeps a
//    forgotten phone lit until the battery is gone.
//  · A request that resolves AFTER the game stopped wanting it is released on
//    arrival. request() is asynchronous; "start, then pause at once" would
//    otherwise hand back a sentinel nobody holds a reference to release.
//
// The system drops the lock by itself every time the page is hidden, so the
// game calls reacquire() when it becomes visible again.
//
// The platform is injected so the three rules can be tested under node.
// ————————————————————————————————————————————————————————————————

/** The slice of WakeLockSentinel this uses. */
export interface WakeLockSentinelLike {
  release(): Promise<unknown>
  addEventListener(type: 'release', listener: () => void): void
}

export interface WakeLockPlatform {
  /** `navigator.wakeLock.request('screen')`, or null where the API does not exist. May throw or reject. */
  request: (() => Promise<WakeLockSentinelLike>) | null
  /** A hidden document cannot hold a lock; asking only produces a rejection. */
  visible: () => boolean
}

function browserPlatform(): WakeLockPlatform {
  // Typed by hand rather than through lib.dom: there the property is declared
  // as always present, which is precisely what cannot be assumed.
  const nav = globalThis.navigator as { wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinelLike> } } | undefined
  const api = nav?.wakeLock
  return {
    request: api ? () => api.request('screen') : null,
    visible: () => globalThis.document?.visibilityState === 'visible',
  }
}

export class ScreenWakeLock {
  private sentinel: WakeLockSentinelLike | null = null
  private wanted = false
  private requesting = false
  private readonly platform: WakeLockPlatform

  constructor(platform: WakeLockPlatform = browserPlatform()) {
    this.platform = platform
  }

  /** True while the system is actually keeping the screen on for us. */
  get held(): boolean {
    return this.sentinel !== null
  }

  /** Keep the screen awake (true) or let the phone sleep again (false). */
  hold(want: boolean): void {
    this.wanted = want
    if (want) this.acquire()
    else this.release()
  }

  /** Call when the page becomes visible: the system released the lock when it hid. */
  reacquire(): void {
    if (this.wanted) this.acquire()
  }

  private acquire(): void {
    if (this.sentinel || this.requesting) return
    const { request, visible } = this.platform
    if (!request) return
    let pending: Promise<WakeLockSentinelLike>
    try {
      if (!visible()) return
      this.requesting = true
      pending = request()
    } catch {
      this.requesting = false
      return
    }
    pending.then(
      (sentinel) => {
        this.requesting = false
        if (!this.wanted) {
          // Paused while the request was in flight: nobody wants this any more.
          sentinel.release().catch(() => {})
          return
        }
        this.sentinel = sentinel
        // The system can take it back at any time (page hidden, power saving).
        // Forget it then, so the next reacquire() really asks again.
        sentinel.addEventListener('release', () => {
          if (this.sentinel === sentinel) this.sentinel = null
        })
      },
      () => {
        // Refused. The game is exactly as playable as it was a moment ago.
        this.requesting = false
      },
    )
  }

  private release(): void {
    const sentinel = this.sentinel
    this.sentinel = null
    if (!sentinel) return
    try {
      sentinel.release().catch(() => {})
    } catch {
      // A sentinel the system already took back.
    }
  }
}
