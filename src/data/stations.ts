// The ring is a DREAM TOUR of Japan, not a real line: thirty stops, each an
// allegory of a recognizable Japanese place, matched to what the world
// actually shows there — the temple hill is Kiyomizu, the village of steep
// old roofs right after it is Shirakawa-gō, the vermilion torii is Fushimi
// Inari, the coast is Kamakura and Enoshima, the giant glowing billboard is
// Dōtonbori, and Tokyo sits in the densest cluster of skyscrapers.
// Geography is deliberately impossible (Sapporo two stops from Kyoto): this
// is the Japan of a postcard box, not of a map.
//
// The inter-station distances are UNCHANGED from the original layout: every
// world anchor (the hill center, the trench window, the crossing, the coast
// arc) derives from these cumulative distances, so they are load-bearing.

/**
 * Structural zone tier — drives density/height/vegetation/signage contrast
 * that reads the same at any hour (unlike lighting, which only shows at
 * night). 'quiet' = low-rise and green, 'mid' = moderate towers and mixed
 * use, 'urban' = dense skyline and neon-saturated.
 */
export type ZoneTier = 'quiet' | 'mid' | 'urban'

export type StationTheme = {
  buildingColor: number
  accentColor: number
  district: 'business' | 'downtown' | 'shitamachi' | 'green' | 'youth' | 'bay'
  tier: ZoneTier
}

export interface StationDef {
  /** Fixed physical site. This key is never used to name the station for players. */
  id: string
  /** Public identity shared by signage, announcements, jingles and stamps. */
  placeId: PlaceId
  nameEn: string
  nameJa: string
  /** Furigana reading of nameJa, shown small above the kanji on station signs. */
  nameKana: string
  distanceToNextKm: number
  landmark: boolean
  theme: StationTheme
  blurb: string
  /**
   * Which side the doors open, read out in announcements. An assigned
   * stylistic value — this stylized single-loop world has no second track.
   */
  doorSide: 'left' | 'right'
  /**
   * How many other lines meet the ring here — the hubs. Only the COUNT is
   * kept: it weights passenger demand, and the real line and company names it
   * used to list were never shown or spoken, just shipped in the bundle.
   */
  transfers?: number
  /**
   * Overrides how far out (world units) the arrival announcement fires;
   * default is Train's ARRIVING_ANNOUNCE_DISTANCE. JL21 fires early so the
   * whole Japanese line plays inside the Dōtonbori tunnel and the portal
   * crossing lands mid-announcement — the tunnel reverb is the point.
   */
  announceUnitsBefore?: number
}

const THEMES: Record<StationTheme['district'], StationTheme> = {
  business: { buildingColor: 0x445064, accentColor: 0x8fa3c4, district: 'business', tier: 'mid' },
  downtown: { buildingColor: 0x51465c, accentColor: 0xe0559a, district: 'downtown', tier: 'urban' },
  shitamachi: { buildingColor: 0x5c4a3c, accentColor: 0xd98f4a, district: 'shitamachi', tier: 'quiet' },
  green: { buildingColor: 0x3f5540, accentColor: 0x8fce6a, district: 'green', tier: 'quiet' },
  youth: { buildingColor: 0x4a3f5c, accentColor: 0xff5da2, district: 'youth', tier: 'urban' },
  bay: { buildingColor: 0x3a4a58, accentColor: 0x5ad1e0, district: 'bay', tier: 'mid' },
}

// The signs, stamps and original melodies follow the identity of each place.
const PLACES = [
  { id: 'tokyo', nameEn: 'Tokyo', nameJa: '東京', nameKana: 'とうきょう', blurb: 'Vías entre rascacielos de cristal y calles de neón en el corazón de la capital.' },
  { id: 'yokohama', nameEn: 'Yokohama', nameJa: '横浜', nameKana: 'よこはま', blurb: 'Torres a orillas de la bahía en el regreso a la ciudad.' },
  { id: 'susukino', nameEn: 'Susukino', nameJa: 'すすきの', nameKana: 'すすきの', blurb: 'El neón de Sapporo encendido bajo la nieve del norte.' },
  { id: 'nishiki', nameEn: 'Nishiki', nameJa: '錦', nameKana: 'にしき', blurb: 'La cocina de Kioto: un mercado estrecho que huele a té y encurtidos.' },
  { id: 'nara', nameEn: 'Nara', nameJa: '奈良', nameKana: 'なら', blurb: 'Un gran parque donde los ciervos saludan entre templos.' },
  { id: 'koyasan', nameEn: 'Koyasan', nameJa: '高野山', nameKana: 'こうやさん', blurb: 'Monasterios en silencio entre cedros centenarios.' },
  { id: 'kanazawa', nameEn: 'Kanazawa', nameJa: '金沢', nameKana: 'かなざわ', blurb: 'Callejas de casas de té y pan de oro.' },
  { id: 'takayama', nameEn: 'Takayama', nameJa: '高山', nameKana: 'たかやま', blurb: 'Un mar de tejados oscuros en un pueblo de montaña.' },
  { id: 'uji', nameEn: 'Uji', nameJa: '宇治', nameKana: 'うじ', blurb: 'Campos de té verde y un paso a nivel que canta.' },
  { id: 'kiyomizu', nameEn: 'Kiyomizu', nameJa: '清水', nameKana: 'きよみず', blurb: 'El templo de la colina: sakura y momiji sobre el andén.' },
  { id: 'shirakawa-go', nameEn: 'Shirakawa-go', nameJa: '白川郷', nameKana: 'しらかわごう', blurb: 'Las casas de tejado empinado que rezan juntas al valle.' },
  { id: 'arashiyama', nameEn: 'Arashiyama', nameJa: '嵐山', nameKana: 'あらしやま', blurb: 'El tranvía Randen, el bambú y el río.' },
  { id: 'fukuoka', nameEn: 'Fukuoka', nameJa: '福岡', nameKana: 'ふくおか', blurb: 'La torre junto a la playa y los puestos de ramen de la noche.' },
  { id: 'karuizawa', nameEn: 'Karuizawa', nameJa: '軽井沢', nameKana: 'かるいざわ', blurb: 'Bosques frescos donde la ciudad va a respirar.' },
  { id: 'hiroshima', nameEn: 'Hiroshima', nameJa: '広島', nameKana: 'ひろしま', blurb: 'Okonomiyaki y tranvías junto al delta.' },
  { id: 'chukagai', nameEn: 'Chukagai', nameJa: '中華街', nameKana: 'ちゅうかがい', blurb: 'El barrio chino de Yokohama: farolillos y vapor de baozi.' },
  { id: 'nagoya', nameEn: 'Nagoya', nameJa: '名古屋', nameKana: 'なごや', blurb: 'La gran terminal de ladrillo entre avenidas de oficinas.' },
  { id: 'sendai', nameEn: 'Sendai', nameJa: '仙台', nameKana: 'せんだい', blurb: 'La ciudad de los árboles: avenidas enteras bajo zelkovas.' },
  { id: 'fushimi-inari', nameEn: 'Fushimi Inari', nameJa: '伏見稲荷', nameKana: 'ふしみいなり', blurb: 'Mil torii bermellón subiendo la montaña del zorro.' },
  { id: 'dotonbori', nameEn: 'Dotonbori', nameJa: '道頓堀', nameKana: 'どうとんぼり', blurb: 'Pantallas gigantes sobre el canal — y el corredor se hunde bajo la ciudad.' },
  { id: 'otaru', nameEn: 'Otaru', nameJa: '小樽', nameKana: 'おたる', blurb: 'Almacenes y tejados a la orilla del mar.' },
  { id: 'yoshino', nameEn: 'Yoshino', nameJa: '吉野', nameKana: 'よしの', blurb: 'La montaña que se cubre entera de cerezos.' },
  { id: 'shizuoka', nameEn: 'Shizuoka', nameJa: '静岡', nameKana: 'しずおか', blurb: 'Té en las laderas y el Fuji asomado sobre los tejados.' },
  { id: 'kawasaki', nameEn: 'Kawasaki', nameJa: '川崎', nameKana: 'かわさき', blurb: 'Fábricas convertidas en torres de cristal.' },
  { id: 'kamakura', nameEn: 'Kamakura', nameJa: '鎌倉', nameKana: 'かまくら', blurb: 'La playa se abre a la vista del maquinista entre el mar y los pinos.' },
  { id: 'enoshima', nameEn: 'Enoshima', nameJa: '江の島', nameKana: 'えのしま', blurb: 'La isla del faro al final del puente.' },
  { id: 'himeji', nameEn: 'Himeji', nameJa: '姫路', nameKana: 'ひめじ', blurb: 'Una estación de fachadas claras entre los barrios de la ciudad.' },
  { id: 'kobe', nameEn: 'Kobe', nameJa: '神戸', nameKana: 'こうべ', blurb: 'El puente sobre el puerto y la torre roja entre los edificios.' },
  { id: 'shinsekai', nameEn: 'Shinsekai', nameJa: '新世界', nameKana: 'しんせかい', blurb: 'El barrio de luces y comercios a la salida del túnel de Dotonbori.' },
  { id: 'ginza', nameEn: 'Ginza', nameJa: '銀座', nameKana: 'ぎんざ', blurb: 'Escaparates y edificios de oficinas al final del recorrido.' },
] as const

type PlaceId = (typeof PLACES)[number]['id']
type StationSite = Omit<StationDef, 'nameEn' | 'nameJa' | 'nameKana' | 'blurb'>

// Rows are physical JL01…JL30. The original site keys remain in use by
// track geometry, art recipes, world seeds and performance captures.
// Moving a place only changes placeId. Keep the JL code and doors on site.
const SITES: StationSite[] = [
  { id: 'tokyo', placeId: 'nagoya', distanceToNextKm: 1.3, landmark: true, theme: THEMES.business, doorSide: 'left', transfers: 5 },
  { id: 'yokohama', placeId: 'himeji', distanceToNextKm: 1.2, landmark: false, theme: THEMES.business, doorSide: 'left' },
  { id: 'susukino', placeId: 'susukino', distanceToNextKm: 1.4, landmark: true, theme: THEMES.downtown, doorSide: 'left', transfers: 2 },
  { id: 'nishiki', placeId: 'nishiki', distanceToNextKm: 0.6, landmark: false, theme: THEMES.shitamachi, doorSide: 'right' },
  { id: 'nara', placeId: 'nara', distanceToNextKm: 1.1, landmark: true, theme: THEMES.green, doorSide: 'left', transfers: 2 },
  { id: 'koyasan', placeId: 'koyasan', distanceToNextKm: 1.4, landmark: false, theme: THEMES.shitamachi, doorSide: 'right' },
  { id: 'kanazawa', placeId: 'kanazawa', distanceToNextKm: 0.7, landmark: false, theme: THEMES.shitamachi, doorSide: 'left' },
  { id: 'takayama', placeId: 'takayama', distanceToNextKm: 1.2, landmark: false, theme: THEMES.shitamachi, doorSide: 'left' },
  { id: 'uji', placeId: 'uji', distanceToNextKm: 1.4, landmark: false, theme: THEMES.shitamachi, doorSide: 'right' },
  { id: 'kiyomizu', placeId: 'kiyomizu', distanceToNextKm: 1.2, landmark: false, theme: THEMES.green, doorSide: 'right' },
  { id: 'shirakawa-go', placeId: 'shirakawa-go', distanceToNextKm: 1.9, landmark: false, theme: THEMES.shitamachi, doorSide: 'left' },
  { id: 'arashiyama', placeId: 'arashiyama', distanceToNextKm: 1.8, landmark: false, theme: THEMES.shitamachi, doorSide: 'right' },
  { id: 'fukuoka', placeId: 'fukuoka', distanceToNextKm: 0.9, landmark: true, theme: THEMES.downtown, doorSide: 'left', transfers: 2 },
  { id: 'karuizawa', placeId: 'karuizawa', distanceToNextKm: 1.6, landmark: false, theme: THEMES.green, doorSide: 'right' },
  { id: 'hiroshima', placeId: 'hiroshima', distanceToNextKm: 1.1, landmark: false, theme: THEMES.youth, doorSide: 'right' },
  { id: 'chukagai', placeId: 'chukagai', distanceToNextKm: 0.9, landmark: false, theme: THEMES.youth, doorSide: 'left' },
  { id: 'nagoya', placeId: 'tokyo', distanceToNextKm: 1.4, landmark: true, theme: THEMES.downtown, doorSide: 'left', transfers: 4 },
  { id: 'sendai', placeId: 'sendai', distanceToNextKm: 1.0, landmark: false, theme: THEMES.business, doorSide: 'right' },
  { id: 'fushimi-inari', placeId: 'fushimi-inari', distanceToNextKm: 1.4, landmark: true, theme: THEMES.youth, doorSide: 'left', transfers: 2 },
  { id: 'dotonbori', placeId: 'dotonbori', distanceToNextKm: 2.1, landmark: true, theme: THEMES.youth, doorSide: 'left', transfers: 3 },
  { id: 'otaru', placeId: 'shinsekai', distanceToNextKm: 1.2, landmark: false, theme: THEMES.business, doorSide: 'right', announceUnitsBefore: 450 },
  { id: 'yoshino', placeId: 'yoshino', distanceToNextKm: 1.6, landmark: false, theme: THEMES.green, doorSide: 'right' },
  { id: 'shizuoka', placeId: 'shizuoka', distanceToNextKm: 1.6, landmark: false, theme: THEMES.business, doorSide: 'left' },
  { id: 'kawasaki', placeId: 'kawasaki', distanceToNextKm: 0.9, landmark: false, theme: THEMES.business, doorSide: 'left' },
  { id: 'kamakura', placeId: 'kobe', distanceToNextKm: 1.6, landmark: true, theme: THEMES.bay, doorSide: 'right', transfers: 3 },
  { id: 'enoshima', placeId: 'enoshima', distanceToNextKm: 1.3, landmark: false, theme: THEMES.bay, doorSide: 'right' },
  { id: 'himeji', placeId: 'otaru', distanceToNextKm: 1.5, landmark: false, theme: THEMES.business, doorSide: 'left' },
  { id: 'kobe', placeId: 'kamakura', distanceToNextKm: 1.2, landmark: false, theme: THEMES.bay, doorSide: 'right' },
  { id: 'shinsekai', placeId: 'yokohama', distanceToNextKm: 1.1, landmark: false, theme: THEMES.business, doorSide: 'left' },
  { id: 'ginza', placeId: 'ginza', distanceToNextKm: 0.9, landmark: false, theme: THEMES.business, doorSide: 'right' },
]

const catalogue = new Map(PLACES.map(place => [place.id, place]))
export const STATIONS: StationDef[] = SITES.map(site => {
  const { nameEn, nameJa, nameKana, blurb } = catalogue.get(site.placeId)!
  return { ...site, nameEn, nameJa, nameKana, blurb }
})

export const TOTAL_LOOP_KM = STATIONS.reduce((sum, s) => sum + s.distanceToNextKm, 0)

export function nextStationIndex(i: number): number {
  return (i + 1) % STATIONS.length
}

export function prevStationIndex(i: number): number {
  return (i - 1 + STATIONS.length) % STATIONS.length
}
