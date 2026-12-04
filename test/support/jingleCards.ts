import { readFileSync } from 'node:fs'
import { STATIONS } from '../../src/data/stations.ts'
import { leadOf, midiName, stationJingle, type Jingle, type JingleMode } from '../../src/data/jingles.ts'
import type { VoiceId } from '../../src/audio/jingleVoices.ts'
import { allPairs, legacyProfiles, profileOf, type Pair } from './jingleDistance.ts'

// ————————————————————————————————————————————————————————————————
// The cards of docs/JINGLES.md, written from the scores themselves.
//
// A table typed by hand into a document is out of date the first time
// somebody moves a note. So the three tables of that document are GENERATED:
// the key, tempo, metre, length, instruments and opening notes come from
// data/jingles.ts, the closest pairs from the metric of jingleDistance.ts,
// the measurements from the render report, and
// test/jingleDocs.test.ts fails when the document and the code disagree
// (`UPDATE_JINGLE_DOCS=1` rewrites the tables instead of failing).
//
// The one thing that IS written here by hand is the idea of each jingle, in
// Spanish: the document is for the author, who reads Spanish, and the
// one-line comments in the score are for whoever edits the score.
// ————————————————————————————————————————————————————————————————

/** The place, and what the jingle does about it. One line each, in ring order. */
export const JINGLE_IDEAS: Record<string, string> = {
  tokyo: 'La gran terminal: un carillón de campanas tubulares, una fanfarria con puntillo que sube el acorde de tónica y baja andando.',
  yokohama: 'El puerto donde nació el jazz japonés: vibráfono con swing que entra a contratiempo sobre un acorde 6/9 — la noria girando.',
  susukino: 'Neón bajo la nieve del norte: cristal muy agudo cayendo de tres en tres, como copos delante de un rótulo. Lidio: brilla en vez de resolver.',
  nishiki: 'La cocina de Kioto: un cuchillo sobre la tabla y una marimba que salta con el puntillo de una canción de mercado.',
  nara: 'La antigua capital: el laúd de corte (biwa) bajo el acorde tenido de un shō. Lento, grave, sin tercera — los ciervos saludan primero.',
  koyasan: 'Monasterios entre cedros: un golpe de la gran campana y un shakuhachi que encuentra su nota desde abajo. Sin compás: una respiración.',
  kanazawa: 'Callejones de casas de té y pan de oro: un shamisen tras la celosía, con aire entre las frases, y polvo de oro cayendo en los huecos.',
  takayama: 'Pueblo de montaña en día de festival: la flauta de la carroza sobre tambor y gong de mano, en la escala de las canciones de trabajo.',
  uji: 'Campos de té y un paso a nivel que canta: las dos notas del paso, a un tono, y la celesta que crece de ellas.',
  kiyomizu: '«Agua pura»: tres gotas por los tres chorros de la cascada Otowa, sonando como un arpa de agua (suikinkutsu). En tres.',
  'shirakawa-go': 'Tejados de paja que rezan al valle: el armonio de la escuela del pueblo meciendo una nana menor en seis por ocho.',
  arashiyama: 'Bambú y río: el shishi-odoshi vuelca y su golpe se acelera solo; después bambú hueco, corta-larga, como cañas chocando al viento.',
  fukuoka: 'Puestos de ramen junto a la playa a medianoche: city pop en piano eléctrico, la melodía apoyada en un 3-3-2 sobre séptimas mayores.',
  karuizawa: 'El bosque donde la ciudad va a respirar: primero el uguisu — una nota larga y un quiebro — y cuerdas en pizzicato que le contestan en lidio.',
  hiroshima: 'Tranvías cruzando un delta: la campana de dos golpes del tranvía ES el motivo — «chin-chin» — y escala abajo. Glockenspiel brillante.',
  chukagai: 'Farolillos y vapor: un gong de ópera y un salterio (yangqin) corriendo por las teclas negras.',
  nagoya: 'Los delfines dorados del castillo, uno frente a otro: dos coros de metales, uno llama y el otro responde más grave, con oro por encima.',
  sendai: 'Luz entre hojas de zelkova: una kalimba en cinco — larga, larga, corta, corta — el paso de quien pasea mirando hacia arriba.',
  'fushimi-inari': 'Mil torii monte arriba: los cascabeles del santuario y el tambor del zorro llamando dos veces — «kon-kon» — en cada puerta, cada una un escalón más alta.',
  dotonbori: 'Pantallas gigantes sobre el canal: un secuenciador en semicorcheas y, al final, la línea cae una octava — el corredor que se mete bajo la ciudad.',
  otaru: 'Almacenes del canal, lámparas de vidrio y la ciudad de las cajas de música: un vals en peine metálico con un salto de sexta.',
  yoshino: 'Una montaña que florece en cuatro niveles: cuatro células descendentes, cada una empezando más arriba, y luego caen los pétalos.',
  shizuoka: 'El Fuji sobre los tejados: una ocarina que dibuja la montaña — sube una ladera hasta la cima y baja por la otra — sobre un arpa.',
  kawasaki: 'Fábricas convertidas en torres de cristal: un pistón de acero golpeado, grave-agudo, cuya nota alta va subiendo hasta abrirse.',
  kamakura: 'El Gran Buda y el mar detrás del andén: oleaje, seis notas en un cuenco (rin) y la campana del templo para cerrar. Sin compás.',
  enoshima: 'El faro al final del puente: una barcarola de arpa, cada compás una ola, la lámpara girando una vez por compás — y la séptima menor de una canción isleña.',
  himeji: 'La garza blanca: un violín de arco (kokyū) ya en el aire sobre una nota larga, que cae en tresillos y remonta, sobre un koto.',
  kobe: 'El barrio extranjero sobre el puerto: un vals musette, a uno, girando sobre sí mismo como las luces colina arriba.',
  shinsekai: 'Brochetas y farolillos bajo la torre: la onda cuadrada del viejo salón recreativo, arrastrando una escala de enka con un guiño arriba.',
  ginza: 'Escaparates y las orquestas de baile de los años treinta: un clarinete de paseo, cada paso adornado desde el semitono inferior.',
}

const MODE_ES: Record<JingleMode, string> = {
  major: 'mayor',
  lydian: 'lidio',
  mixolydian: 'mixolidio',
  dorian: 'dórico',
  aeolian: 'menor natural',
  majorPentatonic: 'pentatónica mayor (yonanuki)',
  yonanukiMinor: 'yonanuki menor',
  yo: 'yo (陽)',
  minyo: 'min’yō',
  miyakoBushi: 'miyako-bushi',
  inSen: 'in-sen',
}

const VOICE_ES: Record<VoiceId, string> = {
  tubular: 'campanas tubulares',
  glocken: 'glockenspiel',
  celesta: 'celesta',
  musicBox: 'caja de música',
  glass: 'cristal',
  suikin: 'suikinkutsu',
  rin: 'cuenco rin',
  metal: 'acero golpeado',
  vibes: 'vibráfono',
  marimba: 'marimba',
  bamboo: 'bambú',
  kalimba: 'kalimba',
  koto: 'koto',
  shamisen: 'shamisen',
  harp: 'arpa',
  yangqin: 'yangqin',
  biwa: 'biwa',
  pizz: 'pizzicato',
  kokyu: 'kokyū',
  shakuhachi: 'shakuhachi',
  fue: 'fue (flauta de festival)',
  whistle: 'ocarina',
  harmonium: 'armonio',
  musette: 'acordeón musette',
  clarinet: 'clarinete',
  epiano: 'piano eléctrico',
  brass: 'metales',
  neon: 'sinte «neón»',
  chip: 'onda cuadrada',
  bass: 'bajo',
  pad: 'colchón (shō)',
  bonsho: 'campana bonshō',
  gong: 'gong',
  taiko: 'taiko',
  tsuzumi: 'tsuzumi',
  clack: 'hyōshigi',
  kane: 'kane',
  suzu: 'suzu',
  wave: 'oleaje',
}

/** How many notes of the tune the card shows: enough to hum it, short enough for a table. */
const MOTIF_NOTES = 10

/** The opening of the tune in note names, bar lines kept: `D5 A4 D5 F♯5 A5 | B5 A5 …`. */
function motif(jingle: Jingle): string {
  const lead = leadOf(jingle)
  const out: string[] = []
  let bar = 0
  let barEnd = lead.bars[0]
  for (const [i, note] of lead.notes.slice(0, MOTIF_NOTES).entries()) {
    while (note.beat >= barEnd - 1e-9 && bar < lead.bars.length - 1) {
      barEnd += lead.bars[++bar]
      if (i > 0) out.push('|')
    }
    out.push(midiName(note.midi).replace('#', '♯'))
  }
  return out.join(' ') + (lead.notes.length > MOTIF_NOTES ? ' …' : '')
}

const cell = (text: string) => text.replaceAll('|', '\\|')

/** Station, idea, key, tempo, instruments and opening notes of all thirty, as a Markdown table. */
export function jingleCardsMarkdown(): string {
  const rows = STATIONS.map((station, i) => {
    const jingle = stationJingle(station.id)!
    const { tonic, mode, bpm, meter, swing } = jingle.def
    const lead = leadOf(jingle)
    const others = [...new Set(jingle.parts.filter((p) => p !== lead).map((p) => VOICE_ES[p.voice]))].filter((v) => v !== VOICE_ES[lead.voice])
    const key = `${tonic.replace('b', '♭').replace('#', '♯')} ${MODE_ES[mode]}`
    const tempo = `${bpm} · ${meter === 'free' ? 'libre' : meter}${swing ? ' · swing' : ''} · ${jingle.duration.toFixed(1)} s`
    const timbre = `**${VOICE_ES[lead.voice]}**${others.length ? ` + ${others.join(', ')}` : ''}`
    return `| JL${String(i + 1).padStart(2, '0')} | ${station.nameEn} ${station.nameJa} | ${cell(JINGLE_IDEAS[station.id])} | ${key} | ${tempo} | ${timbre} | \`${cell(motif(jingle))}\` |`
  })
  return ['| # | Estación | Idea | Tonalidad | Tempo · compás · duración | Timbre (voz principal + acompañamiento) | Motivo (arranque de la melodía) |', '|---|---|---|---|---|---|---|', ...rows].join('\n')
}

interface RenderReport {
  reference: { lufs: number; peakMax: number }
  jingles: { station: string; lufs: number; offLu: number; peak: number; openingLu: number; leadLu: number; centroidHz: number; ringS: number; buildMs: number }[]
}

const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(2)}`

const nameOf = (id: string) => STATIONS.find((s) => s.id === id)!.nameEn
const decimal = (n: number) => n.toFixed(2).replace('.', ',')
const medianOf = (xs: readonly number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}

/** The four distances of the metric, as the table names them. */
const DISTANCES: [label: string, read: (p: Pair) => number][] = [
  ['Melodía entera, sin timbre', (p) => p.whole.tune],
  ['Melodía entera, con timbre', (p) => p.whole.sound],
  ['Primeros 2 s, sin timbre', (p) => p.opening.tune],
  ['Primeros 2 s, con timbre', (p) => p.opening.sound],
]

/**
 * The closest pair of the thirty on each distance, against the melodies the
 * game drew before — the numbers the metric's floors are read against.
 */
export function jingleDistancesMarkdown(): string {
  const fresh = allPairs(STATIONS.map((s) => profileOf(stationJingle(s.id)!)))
  const legacy = allPairs(legacyProfiles(STATIONS.map((s) => s.id)))
  const rows = DISTANCES.map(([label, read]) => {
    const closest = fresh.reduce((best, p) => (read(p) < read(best) ? p : best))
    return `| ${label} | **${decimal(read(closest))}** (${nameOf(closest.a)} ~ ${nameOf(closest.b)}) | ${decimal(medianOf(fresh.map(read)))} | ${decimal(Math.min(...legacy.map(read)))} | ${decimal(medianOf(legacy.map(read)))} |`
  })
  const figure = fresh.reduce((best, p) => (p.shared > best.shared ? p : best))
  const sharing = (pairs: Pair[]) => pairs.filter((p) => p.shared > 5).length
  return [
    `| Distancia (0 = igual, 1 = nada en común) | Ahora: la pareja más cercana de ${fresh.length} | Ahora: mediana | Antes: la más cercana de ${legacy.length} | Antes: mediana |`,
    '|---|---|---|---|---|',
    ...rows,
    `| Figura común más larga (notas seguidas con los mismos saltos y el mismo ritmo) | **${figure.shared}** (${nameOf(figure.a)} ~ ${nameOf(figure.b)}) | — | ${Math.max(...legacy.map((p) => p.shared))} | ${sharing(legacy)} parejas comparten más de 5 |`,
  ].join('\n')
}

/** What the muted browser measured for each jingle (scripts/audio/measure-jingles.mjs), as a Markdown table. */
export function jingleMeasurementsMarkdown(reportPath: string): string {
  const report = JSON.parse(readFileSync(reportPath, 'utf8')) as RenderReport
  const rows = report.jingles.map((r) => `| ${r.station} | ${r.lufs.toFixed(2)} | ${signed(r.offLu)} | ${r.peak.toFixed(2)} | ${signed(r.leadLu)} | ${signed(r.openingLu)} | ${r.centroidHz} | ${r.ringS.toFixed(2)} | ${r.buildMs.toFixed(1)} |`)
  return [
    `Referencia: la melodía publicada (campana a 0,4) mide **${report.reference.lufs.toFixed(2)} LUFS** de media y pica a ${report.reference.peakMax.toFixed(2)}.`,
    '',
    '| Estación | LUFS | Δ ref. (LU) | Pico | Melodía sola vs. todo (LU) | Primeros 2 s vs. todo (LU) | Centroide (Hz) | Cola (s) | Montaje (ms, escritorio) |',
    '|---|---|---|---|---|---|---|---|---|',
    ...rows,
  ].join('\n')
}
