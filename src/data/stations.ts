// A postcard journey, one stop per prefecture. Operational site ids remain
// stable for platforms, track features and scenery. Public names, seals,
// announcements and jingles travel together via placeId.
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
  prefecture: string
  prefectureJa: string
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
  { id: 'nagoya', prefecture: 'Aichi', prefectureJa: '愛知県', nameEn: 'Nagoya', nameJa: '名古屋', nameKana: 'なごや', blurb: 'La gran terminal de ladrillo entre avenidas de oficinas.' },
  { id: 'himeji', prefecture: 'Hyogo', prefectureJa: '兵庫県', nameEn: 'Himeji', nameJa: '姫路', nameKana: 'ひめじ', blurb: 'Una estación de fachadas claras entre los barrios de la ciudad.' },
  { id: 'susukino', prefecture: 'Hokkaido', prefectureJa: '北海道', nameEn: 'Susukino', nameJa: 'すすきの', nameKana: 'すすきの', blurb: 'El neón de Sapporo encendido bajo la nieve del norte.' },
  { id: 'nishiki', prefecture: 'Kyoto', prefectureJa: '京都府', nameEn: 'Nishiki', nameJa: '錦', nameKana: 'にしき', blurb: 'La cocina de Kioto: un mercado estrecho que huele a té y encurtidos.' },
  { id: 'nara', prefecture: 'Nara', prefectureJa: '奈良県', nameEn: 'Nara', nameJa: '奈良', nameKana: 'なら', blurb: 'Un gran parque donde los ciervos saludan entre templos.' },
  { id: 'koyasan', prefecture: 'Wakayama', prefectureJa: '和歌山県', nameEn: 'Koyasan', nameJa: '高野山', nameKana: 'こうやさん', blurb: 'Monasterios en silencio entre cedros centenarios.' },
  { id: 'kanazawa', prefecture: 'Ishikawa', prefectureJa: '石川県', nameEn: 'Kanazawa', nameJa: '金沢', nameKana: 'かなざわ', blurb: 'Callejas de casas de té y pan de oro.' },
  { id: 'takayama', prefecture: 'Gifu', prefectureJa: '岐阜県', nameEn: 'Takayama', nameJa: '高山', nameKana: 'たかやま', blurb: 'Un mar de tejados oscuros en un pueblo de montaña.' },
  { id: 'ureshino', prefecture: 'Saga', prefectureJa: '佐賀県', nameEn: 'Ureshino', nameJa: '嬉野', nameKana: 'うれしの', blurb: 'El canto del paso a nivel se pierde entre hileras de té.' },
  { id: 'yasugi', prefecture: 'Shimane', prefectureJa: '島根県', nameEn: 'Yasugi', nameJa: '安来', nameKana: 'やすぎ', blurb: 'El templo en lo alto de la cuesta se asoma entre arces.' },
  { id: 'gokayama', prefecture: 'Toyama', prefectureJa: '富山県', nameEn: 'Gokayama', nameJa: '五箇山', nameKana: 'ごかやま', blurb: 'Los tejados de paja se juntan como manos que rezan.' },
  { id: 'kochi', prefecture: 'Kochi', prefectureJa: '高知県', nameEn: 'Kochi', nameJa: '高知', nameKana: 'こうち', blurb: 'Un tranvía pequeño cruza la tarde junto al río.' },
  { id: 'fukuoka', prefecture: 'Fukuoka', prefectureJa: '福岡県', nameEn: 'Fukuoka', nameJa: '福岡', nameKana: 'ふくおか', blurb: 'La torre junto a la playa y los puestos de ramen de la noche.' },
  { id: 'karuizawa', prefecture: 'Nagano', prefectureJa: '長野県', nameEn: 'Karuizawa', nameJa: '軽井沢', nameKana: 'かるいざわ', blurb: 'Bosques frescos donde la ciudad va a respirar.' },
  { id: 'hiroshima', prefecture: 'Hiroshima', prefectureJa: '広島県', nameEn: 'Hiroshima', nameJa: '広島', nameKana: 'ひろしま', blurb: 'Okonomiyaki y tranvías junto al delta.' },
  { id: 'nagasaki', prefecture: 'Nagasaki', prefectureJa: '長崎県', nameEn: 'Nagasaki', nameJa: '長崎', nameKana: 'ながさき', blurb: 'La puerta roja del barrio chino guarda el vapor de los puestos.' },
  { id: 'tokyo', prefecture: 'Tokyo', prefectureJa: '東京都', nameEn: 'Tokyo', nameJa: '東京', nameKana: 'とうきょう', blurb: 'Vías entre rascacielos de cristal y calles de neón en el corazón de la capital.' },
  { id: 'sendai', prefecture: 'Miyagi', prefectureJa: '宮城県', nameEn: 'Sendai', nameJa: '仙台', nameKana: 'せんだい', blurb: 'La ciudad de los árboles: avenidas enteras bajo zelkovas.' },
  { id: 'motonosumi', prefecture: 'Yamaguchi', prefectureJa: '山口県', nameEn: 'Motonosumi', nameJa: '元乃隅', nameKana: 'もとのすみ', blurb: 'Una hilera de torii bermellón marca el camino al santuario.' },
  { id: 'dotonbori', prefecture: 'Osaka', prefectureJa: '大阪府', nameEn: 'Dotonbori', nameJa: '道頓堀', nameKana: 'どうとんぼり', blurb: 'Pantallas gigantes sobre el canal — y el corredor se hunde bajo la ciudad.' },
  { id: 'beppu', prefecture: 'Oita', prefectureJa: '大分県', nameEn: 'Beppu', nameJa: '別府', nameKana: 'べっぷ', blurb: 'La torre encendida saluda al salir del túnel.' },
  { id: 'hirosaki', prefecture: 'Aomori', prefectureJa: '青森県', nameEn: 'Hirosaki', nameJa: '弘前', nameKana: 'ひろさき', blurb: 'Un paseo entre cerezos a los pies de la colina.' },
  { id: 'shizuoka', prefecture: 'Shizuoka', prefectureJa: '静岡県', nameEn: 'Shizuoka', nameJa: '静岡', nameKana: 'しずおか', blurb: 'Té en las laderas y el Fuji asomado sobre los tejados.' },
  { id: 'yokkaichi', prefecture: 'Mie', prefectureJa: '三重県', nameEn: 'Yokkaichi', nameJa: '四日市', nameKana: 'よっかいち', blurb: 'Tuberías de colores y luces de fábrica junto a la bahía.' },
  { id: 'chiba', prefecture: 'Chiba', prefectureJa: '千葉県', nameEn: 'Chiba', nameJa: '千葉', nameKana: 'ちば', blurb: 'Una torre de puerto se alza entre los barcos.' },
  { id: 'naha', prefecture: 'Okinawa', prefectureJa: '沖縄県', nameEn: 'Naha', nameJa: '那覇', nameKana: 'なは', blurb: 'El mar del sur visto desde la última ventanilla.' },
  { id: 'kurashiki', prefecture: 'Okayama', prefectureJa: '岡山県', nameEn: 'Kurashiki', nameJa: '倉敷', nameKana: 'くらしき', blurb: 'Almacenes junto al canal y reflejos en el agua.' },
  { id: 'kamakura', prefecture: 'Kanagawa', prefectureJa: '神奈川県', nameEn: 'Kamakura', nameJa: '鎌倉', nameKana: 'かまくら', blurb: 'La playa se abre a la vista del maquinista entre el mar y los pinos.' },
  { id: 'niigata', prefecture: 'Niigata', prefectureJa: '新潟県', nameEn: 'Niigata', nameJa: '新潟', nameKana: 'にいがた', blurb: 'La ciudad portuaria abre sus ventanas al mar de Japón.' },
  { id: 'omiya', prefecture: 'Saitama', prefectureJa: '埼玉県', nameEn: 'Omiya', nameJa: '大宮', nameKana: 'おおみや', blurb: 'El reloj preside la calle comercial de la ciudad del tren.' },
  { id: 'mito', prefecture: 'Ibaraki', prefectureJa: '茨城県', nameEn: 'Mito', nameJa: '水戸', nameKana: 'みと', blurb: 'Rumbo al jardín de los ciruelos.' },
  { id: 'utsunomiya', prefecture: 'Tochigi', prefectureJa: '栃木県', nameEn: 'Utsunomiya', nameJa: '宇都宮', nameKana: 'うつのみや', blurb: 'El viento peina los bambúes a los dos lados de la vía.' },
  { id: 'kusatsu', prefecture: 'Gunma', prefectureJa: '群馬県', nameEn: 'Kusatsu', nameJa: '草津', nameKana: 'くさつ', blurb: 'Una noche en el pueblo de las aguas termales.' },
  { id: 'aizu', prefecture: 'Fukushima', prefectureJa: '福島県', nameEn: 'Aizu', nameJa: '会津', nameKana: 'あいづ', blurb: 'Las tiendas bajan las persianas en la calle antigua.' },
  { id: 'ginzan-onsen', prefecture: 'Yamagata', prefectureJa: '山形県', nameEn: 'Ginzan Onsen', nameJa: '銀山温泉', nameKana: 'ぎんざんおんせん', blurb: 'Canta un grillo. La luz de la posada sigue encendida.' },
  { id: 'morioka', prefecture: 'Iwate', prefectureJa: '岩手県', nameEn: 'Morioka', nameJa: '盛岡', nameKana: 'もりおか', blurb: 'Las primeras luces del día al pie de las montañas.' },
  { id: 'akita', prefecture: 'Akita', prefectureJa: '秋田県', nameEn: 'Akita', nameJa: '秋田', nameKana: 'あきた', blurb: 'Una hilera de faroles acompaña el regreso a casa.' },
  { id: 'fukui', prefecture: 'Fukui', prefectureJa: '福井県', nameEn: 'Fukui', nameJa: '福井', nameKana: 'ふくい', blurb: 'Un desvío al país de los dinosaurios.' },
  { id: 'kofu', prefecture: 'Yamanashi', prefectureJa: '山梨県', nameEn: 'Kofu', nameJa: '甲府', nameKana: 'こうふ', blurb: 'Una pausa al abrigo del valle.' },
  { id: 'otsu', prefecture: 'Shiga', prefectureJa: '滋賀県', nameEn: 'Otsu', nameJa: '大津', nameKana: 'おおつ', blurb: 'Un billete para las orillas del lago Biwa.' },
  { id: 'tottori', prefecture: 'Tottori', prefectureJa: '鳥取県', nameEn: 'Tottori', nameJa: '鳥取', nameKana: 'とっとり', blurb: 'El viento trae arena de las dunas.' },
  { id: 'takamatsu', prefecture: 'Kagawa', prefectureJa: '香川県', nameEn: 'Takamatsu', nameJa: '高松', nameKana: 'たかまつ', blurb: 'Un cuenco de udon antes de partir.' },
  { id: 'naruto', prefecture: 'Tokushima', prefectureJa: '徳島県', nameEn: 'Naruto', nameJa: '鳴門', nameKana: 'なると', blurb: 'Camino del estrecho de los remolinos.' },
  { id: 'matsuyama', prefecture: 'Ehime', prefectureJa: '愛媛県', nameEn: 'Matsuyama', nameJa: '松山', nameKana: 'まつやま', blurb: 'El último baño de la tarde en Dogo.' },
  { id: 'kumamoto', prefecture: 'Kumamoto', prefectureJa: '熊本県', nameEn: 'Kumamoto', nameJa: '熊本', nameKana: 'くまもと', blurb: 'La calle comercial despierta al paso del tren.' },
  { id: 'miyazaki', prefecture: 'Miyazaki', prefectureJa: '宮崎県', nameEn: 'Miyazaki', nameJa: '宮崎', nameKana: 'みやざき', blurb: 'Una escapada a las costas del sur.' },
  { id: 'kagoshima', prefecture: 'Kagoshima', prefectureJa: '鹿児島県', nameEn: 'Kagoshima', nameJa: '鹿児島', nameKana: 'かごしま', blurb: 'Último puerto antes del regreso a Nagoya.' },
] as const

// Historical stamps remain in the book under the names they were earned
// with. Their original service numbers are not current destinations.
export const LEGACY_STAMPS = [
  { placeId: 'uji', index: 8, nameEn: 'Uji', nameJa: '宇治' },
  { placeId: 'kiyomizu', index: 9, nameEn: 'Kiyomizu', nameJa: '清水' },
  { placeId: 'shirakawa-go', index: 10, nameEn: 'Shirakawa-go', nameJa: '白川郷' },
  { placeId: 'arashiyama', index: 11, nameEn: 'Arashiyama', nameJa: '嵐山' },
  { placeId: 'chukagai', index: 15, nameEn: 'Chukagai', nameJa: '中華街' },
  { placeId: 'fushimi-inari', index: 18, nameEn: 'Fushimi Inari', nameJa: '伏見稲荷' },
  { placeId: 'shinsekai', index: 20, nameEn: 'Shinsekai', nameJa: '新世界' },
  { placeId: 'yoshino', index: 21, nameEn: 'Yoshino', nameJa: '吉野' },
  { placeId: 'kawasaki', index: 23, nameEn: 'Kawasaki', nameJa: '川崎' },
  { placeId: 'kobe', index: 24, nameEn: 'Kobe', nameJa: '神戸' },
  { placeId: 'enoshima', index: 25, nameEn: 'Enoshima', nameJa: '江の島' },
  { placeId: 'otaru', index: 26, nameEn: 'Otaru', nameJa: '小樽' },
  { placeId: 'yokohama', index: 28, nameEn: 'Yokohama', nameJa: '横浜' },
  { placeId: 'ginza', index: 29, nameEn: 'Ginza', nameJa: '銀座' },
] as const

type PlaceId = (typeof PLACES)[number]['id']
type StationSite = Omit<StationDef, 'nameEn' | 'nameJa' | 'nameKana' | 'blurb' | 'prefecture' | 'prefectureJa'>

const SITES: StationSite[] = [
  { id: 'tokyo', placeId: 'nagoya', distanceToNextKm: 1.3, landmark: true, theme: THEMES.business, doorSide: 'left', transfers: 5 },
  { id: 'yokohama', placeId: 'himeji', distanceToNextKm: 1.2, landmark: false, theme: THEMES.business, doorSide: 'left' },
  { id: 'susukino', placeId: 'susukino', distanceToNextKm: 1.4, landmark: true, theme: THEMES.downtown, doorSide: 'left', transfers: 2 },
  { id: 'nishiki', placeId: 'nishiki', distanceToNextKm: 0.6, landmark: false, theme: THEMES.shitamachi, doorSide: 'right' },
  { id: 'nara', placeId: 'nara', distanceToNextKm: 1.1, landmark: true, theme: THEMES.green, doorSide: 'left', transfers: 2 },
  { id: 'koyasan', placeId: 'koyasan', distanceToNextKm: 1.4, landmark: false, theme: THEMES.shitamachi, doorSide: 'right' },
  { id: 'kanazawa', placeId: 'kanazawa', distanceToNextKm: 0.7, landmark: false, theme: THEMES.shitamachi, doorSide: 'left' },
  { id: 'takayama', placeId: 'takayama', distanceToNextKm: 1.2, landmark: false, theme: THEMES.shitamachi, doorSide: 'left' },
  { id: 'uji', placeId: 'ureshino', distanceToNextKm: 1.4, landmark: false, theme: THEMES.shitamachi, doorSide: 'right' },
  { id: 'kiyomizu', placeId: 'yasugi', distanceToNextKm: 1.2, landmark: false, theme: THEMES.green, doorSide: 'right' },
  { id: 'shirakawa-go', placeId: 'gokayama', distanceToNextKm: 1.9, landmark: false, theme: THEMES.shitamachi, doorSide: 'left' },
  { id: 'arashiyama', placeId: 'kochi', distanceToNextKm: 1.8, landmark: false, theme: THEMES.shitamachi, doorSide: 'right' },
  { id: 'fukuoka', placeId: 'fukuoka', distanceToNextKm: 0.9, landmark: true, theme: THEMES.downtown, doorSide: 'left', transfers: 2 },
  { id: 'karuizawa', placeId: 'karuizawa', distanceToNextKm: 1.6, landmark: false, theme: THEMES.green, doorSide: 'right' },
  { id: 'hiroshima', placeId: 'hiroshima', distanceToNextKm: 1.1, landmark: false, theme: THEMES.youth, doorSide: 'right' },
  { id: 'chukagai', placeId: 'nagasaki', distanceToNextKm: 0.9, landmark: false, theme: THEMES.youth, doorSide: 'left' },
  { id: 'nagoya', placeId: 'tokyo', distanceToNextKm: 1.4, landmark: true, theme: THEMES.downtown, doorSide: 'left', transfers: 4 },
  { id: 'sendai', placeId: 'sendai', distanceToNextKm: 1.0, landmark: false, theme: THEMES.business, doorSide: 'right' },
  { id: 'fushimi-inari', placeId: 'motonosumi', distanceToNextKm: 1.4, landmark: true, theme: THEMES.youth, doorSide: 'left', transfers: 2 },
  { id: 'dotonbori', placeId: 'dotonbori', distanceToNextKm: 2.1, landmark: true, theme: THEMES.youth, doorSide: 'left', transfers: 3 },
  { id: 'otaru', placeId: 'beppu', distanceToNextKm: 1.2, landmark: false, theme: THEMES.business, doorSide: 'right', announceUnitsBefore: 450 },
  { id: 'yoshino', placeId: 'hirosaki', distanceToNextKm: 1.6, landmark: false, theme: THEMES.green, doorSide: 'right' },
  { id: 'shizuoka', placeId: 'shizuoka', distanceToNextKm: 1.6, landmark: false, theme: THEMES.business, doorSide: 'left' },
  { id: 'kawasaki', placeId: 'yokkaichi', distanceToNextKm: 0.9, landmark: false, theme: THEMES.business, doorSide: 'left' },
  { id: 'kamakura', placeId: 'chiba', distanceToNextKm: 1.6, landmark: true, theme: THEMES.bay, doorSide: 'right', transfers: 3 },
  { id: 'enoshima', placeId: 'naha', distanceToNextKm: 1.3, landmark: false, theme: THEMES.bay, doorSide: 'right' },
  { id: 'himeji', placeId: 'kurashiki', distanceToNextKm: 1.5, landmark: false, theme: THEMES.business, doorSide: 'left' },
  { id: 'kobe', placeId: 'kamakura', distanceToNextKm: 1.2, landmark: false, theme: THEMES.bay, doorSide: 'right' },
  { id: 'shinsekai', placeId: 'niigata', distanceToNextKm: 1.1, landmark: false, theme: THEMES.business, doorSide: 'left' },
  { id: 'ginza', placeId: 'omiya', distanceToNextKm: 0.9, landmark: false, theme: THEMES.business, doorSide: 'right' },
  { id: 'mito', placeId: 'mito', distanceToNextKm: 1.6, landmark: false, theme: THEMES.business, doorSide: 'right' },
  { id: 'bamboo', placeId: 'utsunomiya', distanceToNextKm: 1.0, landmark: false, theme: THEMES.green, doorSide: 'left' },
  { id: 'kusatsu', placeId: 'kusatsu', distanceToNextKm: 1.1, landmark: false, theme: THEMES.shitamachi, doorSide: 'left' },
  { id: 'aizu', placeId: 'aizu', distanceToNextKm: 1.7, landmark: false, theme: THEMES.shitamachi, doorSide: 'right' },
  { id: 'forest-inn', placeId: 'ginzan-onsen', distanceToNextKm: 1.2, landmark: false, theme: THEMES.green, doorSide: 'right' },
  { id: 'morioka', placeId: 'morioka', distanceToNextKm: 1.2, landmark: false, theme: THEMES.business, doorSide: 'left' },
  { id: 'akita', placeId: 'akita', distanceToNextKm: 1.1, landmark: false, theme: THEMES.youth, doorSide: 'left' },
  { id: 'fukui', placeId: 'fukui', distanceToNextKm: 1.2, landmark: false, theme: THEMES.shitamachi, doorSide: 'right' },
  { id: 'kofu', placeId: 'kofu', distanceToNextKm: 1.1, landmark: false, theme: THEMES.green, doorSide: 'right' },
  { id: 'otsu', placeId: 'otsu', distanceToNextKm: 1.3, landmark: false, theme: THEMES.bay, doorSide: 'left' },
  { id: 'tottori', placeId: 'tottori', distanceToNextKm: 1.2, landmark: false, theme: THEMES.business, doorSide: 'left' },
  { id: 'takamatsu', placeId: 'takamatsu', distanceToNextKm: 1.2, landmark: false, theme: THEMES.shitamachi, doorSide: 'right' },
  { id: 'naruto', placeId: 'naruto', distanceToNextKm: 1.1, landmark: false, theme: THEMES.bay, doorSide: 'right' },
  { id: 'matsuyama', placeId: 'matsuyama', distanceToNextKm: 1.3, landmark: false, theme: THEMES.shitamachi, doorSide: 'left' },
  { id: 'kumamoto', placeId: 'kumamoto', distanceToNextKm: 1.2, landmark: false, theme: THEMES.downtown, doorSide: 'left' },
  { id: 'miyazaki', placeId: 'miyazaki', distanceToNextKm: 1.3, landmark: false, theme: THEMES.green, doorSide: 'right' },
  { id: 'kagoshima', placeId: 'kagoshima', distanceToNextKm: 1.0, landmark: false, theme: THEMES.bay, doorSide: 'right' },
]

const catalogue = new Map(PLACES.map(place => [place.id, place]))
export const STATIONS: StationDef[] = SITES.map(site => {
  const { nameEn, nameJa, nameKana, blurb, prefecture, prefectureJa } = catalogue.get(site.placeId)!
  return { ...site, nameEn, nameJa, nameKana, blurb, prefecture, prefectureJa }
})

export const TOTAL_LOOP_KM = STATIONS.reduce((sum, s) => sum + s.distanceToNextKm, 0)

export function nextStationIndex(i: number): number {
  return (i + 1) % STATIONS.length
}

export function prevStationIndex(i: number): number {
  return (i - 1 + STATIONS.length) % STATIONS.length
}

/** Route distances, not percentages of the former loop. */
export function spanKm(km: number) { return km / TOTAL_LOOP_KM }

export function stationFraction(site: string, intoLeg = 0) {
  let km = 0
  for (const s of STATIONS) {
    if (s.id === site) return spanKm(km + s.distanceToNextKm * intoLeg)
    km += s.distanceToNextKm
  }
  throw new Error('Unknown physical site ' + site)
}

export const COAST_SPAN = Object.freeze({
  from: stationFraction('kawasaki') - spanKm(0.16),
  to: stationFraction('shinsekai') + spanKm(0.27),
})
