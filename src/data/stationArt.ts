import { STATIONS } from './stations.ts'

// ————————————————————————————————————————————————————————————————
// Which station architecture each stop wears (RC2, StationKit).
//
// The district in stations.ts says what the TOWN around a stop is; this says
// what the STATION is built like. They are related but not the same thing:
// a district can hold several canopy shapes, and the shape is what the eye
// recognises first — from the cab at 300 m, from the outside orbit and from
// the platform camera alike.
//
// Pure data, no three: the contract tests read it under node's own runner.
//
// The one rule this table exists to keep: NO THREE CONSECUTIVE STOPS share a
// canopy silhouette, counted around the real ring order including the seam
// 29 → 0. With that order four business stops run in a row (Shinsekai →
// Ginza → Tokyo → Yokohama) and four shitamachi ones (Kōyasan → Kanazawa →
// Takayama → Uji), which is why terminal and market need three subvariants
// each (acta §1.3, C1). The window test lives in test/stationKitContract.
//
// Susukino, Nishiki and Nara already have authored shells (ArtPass021/023):
// they are listed here with the silhouette their canopy really has, so the
// window rule sees them, but `shell: 'authored'` means the kit never builds a
// carcass there — it may only add substrate, in a later train.
// ————————————————————————————————————————————————————————————————

/** The six station families. `urban` is the downtown district, `market` the shitamachi one. */
export type StationFamily = 'terminal' | 'market' | 'urban' | 'green' | 'bay' | 'youth'

export const STATION_FAMILIES: readonly StationFamily[] = ['terminal', 'market', 'urban', 'green', 'bay', 'youth']

/**
 * A canopy silhouette, named by its railway typology (単式ホーム上屋). Two stops
 * with the same name read as the same station from the cab; that is what the
 * window rule compares. Allegory never changes a silhouette — it lives in the
 * station building and the departure vignette, not on the platform roof.
 */
export type CanopySilhouette =
  // terminal (business)
  | 'truss-gable' //       1: steel trusses on one central column row, raised ridge skylight
  | 'butterfly' //         2: V roof on Y columns, gutter down the middle
  | 'flat-portal' //       3: flat steel portal frame on two column rows
  // market (shitamachi)
  | 'kirizuma' //          1: timber gable on two rows (Nishiki's authored roof is one too)
  | 'katanagare' //        2: timber lean-to on rear posts
  | 'clerestory-gable' //  3: two-tier gable with a raised clerestory
  // the other four families
  | 'folded' //            urban: dark steel folded plate (Susukino's authored roof)
  | 'irimoya' //           green: low hip-and-gable on stone bases (Nara's authored roof)
  | 'low-shed' //          bay 1: low single slope on slender posts, open to the sea
  | 'barrel' //            bay 2: shallow barrel vault
  | 'sawtooth' //          youth 1: north-light sawtooth
  | 'blade' //             youth 2: single central column, thin flat blade

export interface StationArt {
  family: StationFamily
  /** 1-based, within the family. Decides the canopy silhouette. */
  subvariant: number
  silhouette: CanopySilhouette
  /**
   * `kit`: the StationKit builds this stop's shell once its family registers a
   * recipe for it. `authored`: an ArtPass already owns the shell — the kit may
   * add substrate (platform furniture) but never a second roof.
   */
  shell: 'kit' | 'authored'
}

/** Subvariant → silhouette, per family. A family that adds a subvariant adds its silhouette here. */
export const FAMILY_SILHOUETTES: Readonly<Record<StationFamily, readonly CanopySilhouette[]>> = {
  terminal: ['truss-gable', 'butterfly', 'flat-portal'],
  market: ['kirizuma', 'katanagare', 'clerestory-gable'],
  urban: ['folded'],
  green: ['irimoya'],
  bay: ['low-shed', 'barrel'],
  youth: ['sawtooth', 'blade'],
}

/** The district a family serves — the table below must agree with stations.ts. */
export const FAMILY_DISTRICT: Readonly<Record<StationFamily, string>> = {
  terminal: 'business',
  market: 'shitamachi',
  urban: 'downtown',
  green: 'green',
  bay: 'bay',
  youth: 'youth',
}

/**
 * Haruto's rule: a saturated accent only in downtown and youth. Everywhere
 * else the single accent colour of a canopy is muted (the business blue-grey,
 * the shitamachi rust…). Families read it; the contract does not police
 * colour, because colour is the panel's call.
 *
 * The rule is about the CANOPY. A vignette past the platform end may carry a
 * local colour of its own — the one declared exception today is Shinsekai's
 * red paper lanterns (terminal family, business district): they hang in the
 * departure vignette, never on the roof.
 */
export const FAMILY_SATURATED_ACCENT: Readonly<Record<StationFamily, boolean>> = {
  terminal: false,
  market: false,
  urban: true,
  green: false,
  bay: false,
  youth: true,
}

const kit = (family: StationFamily, subvariant: number): StationArt => ({
  family,
  subvariant,
  silhouette: FAMILY_SILHOUETTES[family][subvariant - 1],
  shell: 'kit',
})
const authored = (family: StationFamily, silhouette: CanopySilhouette): StationArt => ({
  family,
  subvariant: 0,
  silhouette,
  shell: 'authored',
})

/**
 * Keyed by station id, independent of the number of stops: a reorder of
 * the ring must fail the window test loudly, not silently re-dress stops.
 */
export const STATION_ART: Readonly<Record<string, StationArt>> = {
  tokyo: kit('terminal', 1), // brick headhouse; the subvariant every other family copies
  yokohama: kit('terminal', 3),
  susukino: authored('urban', 'folded'),
  nishiki: authored('market', 'kirizuma'),
  nara: authored('green', 'irimoya'),
  koyasan: kit('market', 2),
  kanazawa: kit('market', 3),
  takayama: kit('market', 1),
  uji: kit('market', 2),
  kiyomizu: kit('green', 1),
  'shirakawa-go': kit('market', 1), // gasshō is the station BUILDING, never the platform roof (C17)
  arashiyama: kit('market', 3),
  fukuoka: kit('urban', 1),
  karuizawa: kit('green', 1),
  hiroshima: kit('youth', 1),
  chukagai: kit('youth', 2),
  nagoya: kit('urban', 1),
  sendai: kit('terminal', 2),
  'fushimi-inari': kit('youth', 1),
  dotonbori: kit('youth', 2),
  otaru: kit('terminal', 1),
  yoshino: kit('green', 1),
  shizuoka: kit('terminal', 3),
  kawasaki: kit('terminal', 2),
  kamakura: kit('bay', 1),
  enoshima: kit('bay', 2),
  himeji: kit('terminal', 2),
  kobe: kit('bay', 1),
  shinsekai: kit('terminal', 3),
  ginza: kit('terminal', 2),
  'mito': kit('terminal', 1),
  'bamboo': kit('green', 1),
  'kusatsu': kit('market', 1),
  'aizu': kit('market', 2),
  'forest-inn': kit('green', 1),
  'morioka': kit('terminal', 2),
  'akita': kit('youth', 1),
  'fukui': kit('market', 3),
  'kofu': kit('green', 1),
  'otsu': kit('bay', 2),
  'tottori': kit('terminal', 3),
  'takamatsu': kit('market', 2),
  'naruto': kit('bay', 1),
  'matsuyama': kit('market', 1),
  'kumamoto': kit('urban', 1),
  'miyazaki': kit('green', 1),
  'kagoshima': kit('bay', 2),
}

/** The art of the stop at ring index `i`. Throws on a station the table forgot: a missing row is a bug, not a default. */
export function stationArtAt(i: number): StationArt {
  const station = STATIONS[i]
  const art = station && STATION_ART[station.id]
  if (!art) throw new Error(`stationArt: falta la estación ${station?.id ?? i}`)
  return art
}

/**
 * Every window of `span` consecutive stops (wrapping the seam) that repeats a
 * silhouette, as the ring indices of its first stop. Pure, over any order, so
 * the test can prove it catches a planted repeat.
 */
export function silhouetteWindowRepeats(silhouettes: readonly string[], span = 3): number[] {
  const n = silhouettes.length
  const bad: number[] = []
  for (let i = 0; i < n; i++) {
    const seen = new Set<string>()
    for (let k = 0; k < Math.min(span, n); k++) seen.add(silhouettes[(i + k) % n])
    if (seen.size < Math.min(span, n)) bad.push(i)
  }
  return bad
}
