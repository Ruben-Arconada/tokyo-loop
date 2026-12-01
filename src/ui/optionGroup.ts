// ————————————————————————————————————————————————————————————————
// One row of options in Pause, named for a screen reader (D5-H, Lena).
//
// The rows were a title <span> and a <div> of toggle buttons side by side,
// related only by the eye: a screen reader landed on «Wide, toggle button,
// pressed» and never said WHICH option that was — cab view, graphics level,
// timetable or announcements. Each row is now a `role="group"` whose name is
// its own title, through `aria-labelledby` (the title is the visible text, so
// it follows the language switch with no second string to keep in step).
//
// Pure markup, no DOM: UI.ts writes every option row through this, and
// test/uiOptionGroups.test.ts checks both the markup and that no row in
// UI.ts is written by hand.
// ————————————————————————————————————————————————————————————————

export interface OptionGroupSpec {
  /** Unique id of the title — the group's accessible name points at it. */
  id: string
  /** Attributes of the title span (e.g. `data-i18n="menu.quality"`), or… */
  titleAttrs?: string
  /** …its literal text, for a heading that is not in the catalogue (the language row, written in every language at once). */
  titleText?: string
  /** Class of the buttons' row (`pa-lang-row quality-row`…). */
  row: string
  buttons: string
  /** Class of the block around title and row. Default `perf-block`. */
  block?: string
  /** Class of the title span. Default `perf-title`. */
  titleClass?: string
  /** Markup after the row, inside the block (the graphics level's reload hint). */
  after?: string
}

export function optionGroup(o: OptionGroupSpec): string {
  const block = o.block ?? 'perf-block'
  const titleClass = o.titleClass ?? 'perf-title'
  const titleClassAttr = titleClass ? ` class="${titleClass}"` : ''
  const titleAttrs = o.titleAttrs ? ` ${o.titleAttrs}` : ''
  return (
    `<div class="${block}">` +
    `<span${titleClassAttr} id="${o.id}"${titleAttrs}>${o.titleText ?? ''}</span>` +
    `<div class="${o.row}" role="group" aria-labelledby="${o.id}">${o.buttons}</div>` +
    (o.after ?? '') +
    `</div>`
  )
}

/** Marks the chosen button of a row by `aria-pressed` as well as by the `active` class: the state, not only its colour. */
export function markPressed(buttons: Iterable<HTMLElement>, isOn: (b: HTMLElement) => boolean): void {
  for (const b of buttons) {
    const on = isOn(b)
    b.classList.toggle('active', on)
    b.setAttribute('aria-pressed', String(on))
  }
}
