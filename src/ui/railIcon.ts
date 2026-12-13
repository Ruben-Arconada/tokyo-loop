// Fixed 24-unit artwork, shared by the title screen and the cab. The enclosing
// button always carries its own text or localised accessible name.
const paths = {
  passenger: '<circle cx="12" cy="7" r="4"/><path d="M4.5 21v-2a7.5 5.5 0 0 1 15 0v2Z"/>',
  cab: '<rect x="5" y="3" width="14" height="15" rx="4"/><path d="M5 11h14M8 7h8M9 18l-3 3m9-3 3 3M8 21h8M9 14.5h.2m5.6 0h.2"/>',
  cinema: '<rect x="2" y="6" width="14" height="12" rx="2.5"/><path d="m16 10 6-3v10l-6-3Z"/>',
  exterior: '<path d="M3 16V9a3 3 0 0 1 3-3h10c3 0 5 5 5 8v2H3ZM3 12h17M8 6v6m5-6v6M3 20h18M7 16v2m10-2v2"/>',
  platform: '<path d="M3 21h18M5 21V8m14 13V8M2 8l10-5 10 5H2Zm7 13v-7h6v7M8 11h8"/>',
  sound: '<path d="M3 9h4l5-4v14l-5-4H3zM16 8.5a5 5 0 0 1 0 7m3-10a9 9 0 0 1 0 13"/>',
  muted: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6"/>',
  passport: '<rect x="4" y="2.5" width="16" height="19" rx="2.5"/><path d="M8 2.5v19M12 17h4"/><circle cx="14" cy="10" r="3"/>',
  arrow: '<path d="M3 12h17M13 5l7 7-7 7"/>',
  guide: '<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4.4 2.7c-1 .55-1.4 1-1.4 2.3m0 3h.1"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 7h.1M11 11h1v6h1"/>',
}
export function railIcon(name: keyof typeof paths): string {
  return `<svg class="rail-icon-art" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`
}
