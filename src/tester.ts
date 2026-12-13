// The Vite dev server is the only place where the lab tools are available.
// A developer can preview the player UI for one load with ?tester=0.
// Never consult or mutate a previous installation's stored tester flag.
export function decideTesterMode(dev: boolean, store: boolean, search: string): boolean {
  return dev && !store && new URLSearchParams(search).get('tester') !== '0'
}

// The performance probe checks this every frame. Keep the decision for
// this page load so measurement does not allocate or parse a query string.
let enabled: boolean | undefined

// Call sites also guard tool code with import.meta.env.DEV so Vite can
// discard that code, its markup and its translations in both releases.
export function isTesterMode(): boolean {
  if (!import.meta.env?.DEV || typeof window === 'undefined') return false
  return enabled ??= decideTesterMode(import.meta.env.DEV, import.meta.env.VITE_STORE_BUILD === '1', window.location.search)
}
