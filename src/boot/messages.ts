// ————————————————————————————————————————————————————————————————
// The words of the screens that exist for when the game itself does not:
// the loading line, the three ways of failing to start, and the two notices.
//
// They live HERE, apart from the game's own strings, on purpose. These are the
// messages shown when construction threw, when WebGL is missing, when the loop
// died — the moments where the least code possible should have to work. They
// may not depend on the UI, on a translation table loaded later, or on
// anything Game builds.
//
// English, Japanese and Spanish: the language the player chose in the game,
// or the device's when they have not chosen. No DOM at the top level:
// test/boot.test.ts reads this under node.
// ————————————————————————————————————————————————————————————————

export type BootLocale = 'en' | 'ja' | 'es'

export interface BootMessages {
  /** The splash line while the bundle loads and the world is built. */
  loading: string
  reload: string
  dismiss: string
  /** No WebGL 2: nothing the player does in the game can fix it. */
  webglTitle: string
  webglBody: string
  /** Construction threw for any other reason. */
  startTitle: string
  startBody: string
  /** The animation loop died mid-drive. */
  runtimeTitle: string
  runtimeBody: string
  /** Non-blocking: something outside the loop threw; the game may well be fine. */
  errorNotice: string
  /** The GL context is gone and the browser has been asked to give it back. */
  graphicsLost: string
  /** …and it did not come back in a reasonable time. */
  graphicsStuck: string
}

export const BOOT_MESSAGES: Record<BootLocale, BootMessages> = {
  en: {
    loading: 'Loading…',
    reload: 'Reload',
    dismiss: 'Dismiss',
    webglTitle: 'This device can’t run Japan Loop',
    webglBody:
      'The game draws its world with WebGL 2, and this browser did not provide it. Update your browser or system, close other apps or tabs, and try again.',
    startTitle: 'Japan Loop could not start',
    startBody: 'Something failed while the line was being built. Reload to try again; if it keeps happening, update your browser.',
    runtimeTitle: 'Something went wrong',
    runtimeBody: 'The game hit an unexpected error and had to stop. Reload to get back in the cab.',
    errorNotice: 'Something went wrong. If the game misbehaves, reload.',
    graphicsLost: 'Recovering graphics…',
    graphicsStuck: 'The graphics did not come back. Reload to continue.',
  },
  ja: {
    loading: '読み込み中…',
    reload: '再読み込み',
    dismiss: '閉じる',
    webglTitle: 'この端末では Japan Loop を実行できません',
    webglBody:
      'このゲームは WebGL 2 で世界を描画しますが、このブラウザでは利用できませんでした。ブラウザやOSを更新するか、ほかのアプリやタブを閉じてから、もう一度お試しください。',
    startTitle: 'Japan Loop を起動できませんでした',
    startBody: '路線の準備中に問題が発生しました。再読み込みしてもう一度お試しください。繰り返し発生する場合は、ブラウザを更新してください。',
    runtimeTitle: '問題が発生しました',
    runtimeBody: '予期しないエラーが発生したため、ゲームを停止しました。再読み込みすると運転に戻れます。',
    errorNotice: '問題が発生しました。動作がおかしい場合は再読み込みしてください。',
    graphicsLost: 'グラフィックを復旧しています…',
    graphicsStuck: 'グラフィックを復旧できませんでした。再読み込みしてください。',
  },
  es: {
    loading: 'Cargando…',
    reload: 'Recargar',
    dismiss: 'Cerrar',
    webglTitle: 'Este dispositivo no puede ejecutar Japan Loop',
    webglBody:
      'El juego dibuja su mundo con WebGL 2 y este navegador no lo ha proporcionado. Actualiza el navegador o el sistema, cierra otras apps o pestañas y vuelve a intentarlo.',
    startTitle: 'Japan Loop no ha podido arrancar',
    startBody: 'Algo ha fallado al construir la línea. Recarga para volver a intentarlo; si se repite, actualiza el navegador.',
    runtimeTitle: 'Algo ha fallado',
    runtimeBody: 'El juego ha encontrado un error inesperado y ha tenido que detenerse. Recarga para volver a la cabina.',
    errorNotice: 'Algo ha fallado. Si el juego se comporta de forma extraña, recarga.',
    graphicsLost: 'Recuperando gráficos…',
    graphicsStuck: 'Los gráficos no se han recuperado. Recarga para continuar.',
  },
}

/**
 * `navigator.language` → one of the three. Anything that is neither Japanese
 * nor Spanish reads English, including a missing value (some WebViews report
 * an empty string).
 */
export function pickBootLocale(language: string | null | undefined): BootLocale {
  const tag = (language ?? '').toLowerCase()
  // The primary subtag only, and only as a whole subtag: `ja-JP` and `es-419`
  // match, a hypothetical `jam` or `est` must not.
  const primary = tag.split(/[-_]/)[0]
  if (primary === 'ja') return 'ja'
  if (primary === 'es') return 'es'
  return 'en'
}

/**
 * The language the shell speaks: the one the player CHOSE in the game when
 * there is one, the device's otherwise.
 *
 * The interface language is a setting (stored by src/i18n, read here as a
 * plain string so this module depends on no other). Asking only the device
 * meant a player who had switched the game to Japanese on an English phone got
 * «Recovering graphics…» in English across a Japanese pause menu — the one
 * moment the game most needs to be understood.
 *
 * Only an exact, known id counts as a choice: anything else stored there is
 * not a language, and falls through to the device rather than to English.
 */
export function resolveBootLocale(saved: string | null | undefined, language: string | null | undefined): BootLocale {
  if (saved === 'en' || saved === 'ja' || saved === 'es') return saved
  return pickBootLocale(language)
}

// ————————————————————————————————————————————————————————————————
// Which uncaught errors are ours to tell the player about.
//
// A global handler sees everything the page sees, and most of that is not the
// game failing: a browser extension's script, a cross-origin error the browser
// refuses to describe ("Script error."), ResizeObserver's routine complaint,
// or the platform declining something optional (audio that may not resume
// without a tap, a wake lock on low battery, the clipboard). Telling the
// player "something went wrong" for any of those would be the false alarm.
// ————————————————————————————————————————————————————————————————

/** The fields of an ErrorEvent this decision needs — spelled out so node can test it without a DOM. */
export interface ErrorEventLike {
  message?: string
  filename?: string
  error?: unknown
}

export function isReportableError(e: ErrorEventLike, origin: string): boolean {
  // Cross-origin scripts are reported with no file, no line and no object.
  if (!e.filename && !e.error) return false
  if ((e.message ?? '').startsWith('ResizeObserver loop')) return false
  // Somebody else's file (an extension, an injected script): not our failure.
  if (e.filename && !e.filename.startsWith(origin)) return false
  return true
}

/** Rejections that mean "the platform said no to something optional", by DOMException name. */
const BENIGN_REJECTIONS = new Set(['AbortError', 'NotAllowedError', 'NotSupportedError', 'InvalidStateError', 'SecurityError'])

export function isReportableRejection(reason: unknown): boolean {
  // Only real errors: a promise rejected with a string or nothing at all is
  // not something we can say anything true about.
  if (!(reason instanceof Error)) return false
  return !BENIGN_REJECTIONS.has(reason.name)
}

/** One short line for the foot of an error screen — enough for a screenshot to be useful, never a stack. */
export function describeError(cause: unknown, max = 140): string {
  let text: string
  if (cause instanceof Error) text = `${cause.name}: ${cause.message}`
  else if (typeof cause === 'string') text = cause
  else if (cause === null || cause === undefined) text = ''
  else {
    try {
      text = String(cause)
    } catch {
      text = ''
    }
  }
  text = text.replace(/\s+/g, ' ').trim()
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}
