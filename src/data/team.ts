// The crew of the credits: seven invented railfans and Japanophiles who share
// one rule — if it isn't fun, immersive, and good to look at and listen to, it
// doesn't ship. They are FICTION, and the About screen says so right above the
// list, before anyone reads a name. It did not always: the same seven used to
// be introduced in the first person as the studio that made the game, with the
// disclaimer in small print underneath, which on a store page sold by one
// individual is a false statement about who the developer is.
//
// Only the names live here. What each one does and their one-line story are
// `team.<id>.role` / `team.<id>.note` in the catalogues (src/i18n), because
// those are sentences and sentences get translated; a name does not.

export interface TeamMember {
  id: 'aiko' | 'marco' | 'yui' | 'diego' | 'haruto' | 'lena' | 'sam'
  name: string
}

export const TEAM: TeamMember[] = [
  { id: 'aiko', name: 'Aiko Tanabe' },
  { id: 'marco', name: 'Marco Ferretti' },
  { id: 'yui', name: 'Yui Sakamoto' },
  { id: 'diego', name: 'Diego Reyes' },
  { id: 'haruto', name: 'Haruto Endo' },
  { id: 'lena', name: 'Lena Vogt' },
  { id: 'sam', name: 'Sam Okafor' },
]

/**
 * The REAL credit line, shown as «Created by …» at the top of About.
 *
 * Empty on purpose. Who signs this game is the author's call — a legal name,
 * a handle, a studio mark — and the stores hold the app to it (the seller
 * name and the copyright field must agree with what the app says). While it
 * is empty the screen states only what is certainly true, that this is an
 * independent game, and prints no author at all rather than a guess.
 */
export const AUTHOR_CREDIT: string = ''
