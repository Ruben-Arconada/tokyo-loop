// ————————————————————————————————————————————————————————————————
// Keep lab strings behind import.meta.env.DEV so neither player build ships
// the station picker, probe controls or listening screen translations.
//
// A language with no entry here falls back to English, so adding an interface
// language stays one file and one line (see index.ts) — the tools simply
// speak English to that tester until someone translates them.
// ————————————————————————————————————————————————————————————————

import { getLocale, interpolate, type Locale, type Vars } from './index.ts'

const en = {
  'teleport.title': 'DEV · Go to a station',
  'teleport.hint': 'Jumping ends this run. You keep your stamps. The train starts at a standstill before the platform with an adjusted timetable.',
  'teleport.cancel': 'Cancel',
  'teleport.done': 'Stopped just before {station}',
  'perf.title': 'Performance',
  'perf.measure': '⏺ Measure performance',
  'perf.stop': '⏹ Stop measuring',
  'perf.probeSectors': '🧪 Sector A/B probe (auto, ~2 min)',
  'perf.probeGraphics': '🌿 Graphics probe (Nishiki↔Nara) — auto, ~6 min',
  'perf.probeNoon': '☀️ Noon probe (Dōtonbori↔Shinsekai tunnel, Tokyo, Takayama) — auto, ~8 min',
  'perf.copy': 'Copy log',
  'perf.clear': 'Clear',
  'perf.copied': 'Log copied ({kb} KB)',
  'perf.copyByHand': 'Copy the selected text by hand',
  'perf.empty': 'No data yet.',
  'perf.stored': 'There is a saved log.',
  'perf.headline': '{time} · {fps} fps average · p95 {p95} ms · {hitches} hitches · worst {worst} ms · max {draws} draws',
  'perf.previous': '{headline} (previous session)',
  'probe.sectors': 'Sector A/B probe',
  'probe.graphics': 'Graphics probe · Nara ↔ Nishiki · winter + blizzard + night',
  'probe.muted': ' (MUTED)',
  'probe.sectorsOn': ' · sectors ON',
  'probe.sectorsOff': ' · sectors OFF',
  'probe.progress': '{label}{muted} — leg {leg} of {total}{sectors}',
  'probe.noon': 'Noon probe · tunnel + Tokyo + Takayama · spring, clear, 13:00',
  'probe.noon.done.title': 'Noon probe complete',
  'probe.done.title': 'Graphics probe complete',
  'probe.done': 'Copy the log from this menu and note whether the phone was cool, warm, hot or uncomfortable at the end. The world and the hour have been restored.',
  'probe.cancelled.title': 'Probe cancelled',
  'probe.cancelled': 'It was paused midway, and that leaves resources loaded outside the record: the log would no longer tell the truth. Start it again and let it finish by itself (about {minutes} minutes).',
  'probe.cancelled.scene': 'The scene or the camera was changed midway: the log would no longer match the scene it declares. Start it again and leave the Atmosphere panel and the camera alone until it finishes by itself (about {minutes} minutes).',
  'jukebox.open': '🎵 Station jingles (listen to all 30)',
  'jukebox.title': 'Station jingles',
  'jukebox.hint': '▶ plays a station\'s jingle once. «Before» plays the melody the published game draws for it — eleven stations get none. Tap another to cut the one that is playing.',
  'jukebox.playAll': '▶ All in a row',
  'jukebox.stop': '■ Stop',
  'jukebox.play': 'Play the jingle of {station}',
  'jukebox.legacy': 'Before',
  'jukebox.legacySilent': 'silent',
  'jukebox.idle': 'Tap a station.',
  'jukebox.playing': '♪ {station} — {n} of {total}',
  'jukebox.playingLegacy': '♪ {station} — as published',
  'jukebox.muted': 'No sound: unmute the game and tap again.',
  'jukebox.unavailable': 'The sound is not available right now (a call, or the game was in the background): tap again.',
  'jukebox.close': 'Close',
}

export type TesterMessages = Record<keyof typeof en, string>
export type TesterKey = keyof typeof en

const ja: TesterMessages = {
  'teleport.title': 'DEV · 駅を選んで移動',
  'teleport.hint': '移動すると連続停車の記録は途切れます。獲得したスタンプは残ります。列車はホーム手前で停止し、ダイヤは移動先に合わせて補正されます。',
  'teleport.cancel': 'キャンセル',
  'teleport.done': '{station}の手前に停車しました',
  'perf.title': 'パフォーマンス',
  'perf.measure': '⏺ パフォーマンスを計測',
  'perf.stop': '⏹ 計測を停止',
  'perf.probeSectors': '🧪 セクター A/B テスト（自動・約2分）',
  'perf.probeGraphics': '🌿 グラフィックテスト（錦↔奈良）— 自動・約6分',
  'perf.probeNoon': '☀️ 正午テスト（道頓堀↔新世界トンネル・東京・高山）— 自動・約8分',
  'perf.copy': 'ログをコピー',
  'perf.clear': '消去',
  'perf.copied': 'ログをコピーしました（{kb} KB）',
  'perf.copyByHand': '選択されたテキストを手動でコピーしてください',
  'perf.empty': 'まだデータがありません。',
  'perf.stored': '保存済みのログがあります。',
  'perf.headline': '{time} · 平均 {fps} fps · p95 {p95} ms · カクつき {hitches} 回 · 最悪 {worst} ms · 最大 {draws} draws',
  'perf.previous': '{headline}（前回のセッション）',
  'probe.sectors': 'セクター A/B テスト',
  'probe.graphics': 'グラフィックテスト · 奈良 ↔ 錦 · 冬＋吹雪＋夜',
  'probe.muted': '（消音）',
  'probe.sectorsOn': ' · セクター ON',
  'probe.sectorsOff': ' · セクター OFF',
  'probe.progress': '{label}{muted} — 区間 {leg} / {total}{sectors}',
  'probe.noon': '正午テスト · トンネル＋東京＋高山 · 春・晴れ・13:00',
  'probe.noon.done.title': '正午テストが完了しました',
  'probe.done.title': 'グラフィックテストが完了しました',
  'probe.done': 'このメニューからログをコピーし、終了時の端末が冷たい・ぬるい・熱い・持てないほど熱い、のどれだったかを控えてください。世界と時刻は元に戻してあります。',
  'probe.cancelled.title': 'テストを中止しました',
  'probe.cancelled': '途中で一時停止したため、記録の外でリソースが読み込まれたままになり、ログが正確ではなくなります。もう一度開始し、最後まで自動で走らせてください（約{minutes}分）。',
  'probe.cancelled.scene': '途中で時刻・季節・天気またはカメラが変更されたため、ログが記載どおりのシーンのものではなくなります。もう一度開始し、終わるまで「空と季節」パネルとカメラには触れないでください（約{minutes}分）。',
  'jukebox.open': '🎵 発車メロディ（全30駅を試聴）',
  'jukebox.title': '発車メロディ',
  'jukebox.hint': '▶ でその駅のメロディを1回再生します。「旧」は公開中のゲームが割り当てているメロディです（11駅は無音）。別の駅を押すと、再生中のものは止まります。',
  'jukebox.playAll': '▶ 連続再生',
  'jukebox.stop': '■ 停止',
  'jukebox.play': '{station}のメロディを再生',
  'jukebox.legacy': '旧',
  'jukebox.legacySilent': '無音',
  'jukebox.idle': '駅を選んでください。',
  'jukebox.playing': '♪ {station} — {n} / {total}',
  'jukebox.playingLegacy': '♪ {station} — 公開中のメロディ',
  'jukebox.muted': '音が出ません。ゲームの消音を解除して、もう一度押してください。',
  'jukebox.unavailable': '今は音を出せません（通話中、またはバックグラウンドから戻った直後など）。もう一度押してください。',
  'jukebox.close': '閉じる',
}

// The author's own wording, as it was in the templates — minus «pégamelo en
// el chat» after the copy, which described one developer's workflow to
// whoever happened to be holding the phone, and minus the version number that
// used to be part of a button's name.
const es: TesterMessages = {
  'teleport.title': 'DEV · Ir a una estación',
  'teleport.hint': 'El salto interrumpe el servicio. Conservas los sellos. El tren aparecerá parado antes del andén y se ajustará el horario.',
  'teleport.cancel': 'Cancelar',
  'teleport.done': 'Tren detenido antes de {station}',
  'perf.title': 'Rendimiento',
  'perf.measure': '⏺ Medir rendimiento',
  'perf.stop': '⏹ Detener medición',
  'perf.probeSectors': '🧪 Prueba A/B de sectores (auto, ~2 min)',
  'perf.probeGraphics': '🌿 Prueba gráfica (Nishiki↔Nara) — auto, ~6 min',
  'perf.probeNoon': '☀️ Prueba de mediodía (túnel Dōtonbori↔Shinsekai, Tokio, Takayama) — auto, ~8 min',
  'perf.copy': 'Copiar log',
  'perf.clear': 'Borrar',
  'perf.copied': 'Log copiado ({kb} KB)',
  'perf.copyByHand': 'Copia el texto seleccionado a mano',
  'perf.empty': 'Sin datos todavía.',
  'perf.stored': 'Hay un log guardado.',
  'perf.headline': '{time} · {fps} fps de media · p95 {p95} ms · {hitches} tirones · peor {worst} ms · máx {draws} draws',
  'perf.previous': '{headline} (sesión anterior)',
  'probe.sectors': 'Prueba A/B sectores',
  'probe.graphics': 'Prueba gráfica · Nara ↔ Nishiki · invierno + ventisca + noche',
  'probe.muted': ' (SILENCIADA)',
  'probe.sectorsOn': ' · sectores ON',
  'probe.sectorsOff': ' · sectores OFF',
  'probe.progress': '{label}{muted} — tramo {leg} de {total}{sectors}',
  'probe.noon': 'Prueba de mediodía · túnel + Tokio + Takayama · primavera, despejado, 13:00',
  'probe.noon.done.title': 'Prueba de mediodía completada',
  'probe.done.title': 'Prueba gráfica completada',
  'probe.done': 'Copia el log desde este menú y anota si el móvil estaba frío, templado, caliente o incómodo al terminar. El mundo y la hora ya se han restaurado.',
  'probe.cancelled.title': 'Prueba cancelada',
  'probe.cancelled': 'Se ha pausado a mitad, y eso deja recursos cargados fuera del registro: el log ya no diría la verdad. Vuelve a lanzarla y déjala terminar sola (unos {minutes} minutos).',
  'probe.cancelled.scene': 'Se ha cambiado la escena o la cámara a mitad: el log ya no correspondería a la escena que declara. Vuelve a lanzarla y no toques el panel de Atmósfera ni la cámara hasta que termine sola (unos {minutes} minutos).',
  'jukebox.open': '🎵 Jingles de estación (escuchar los 30)',
  'jukebox.title': 'Jingles de estación',
  'jukebox.hint': '▶ toca una vez el jingle de la estación. «Antes» toca la melodía que sortea el juego publicado — once estaciones se quedan sin ninguna. Toca otra para cortar la que suena.',
  'jukebox.playAll': '▶ Todas seguidas',
  'jukebox.stop': '■ Parar',
  'jukebox.play': 'Tocar el jingle de {station}',
  'jukebox.legacy': 'Antes',
  'jukebox.legacySilent': 'mudo',
  'jukebox.idle': 'Toca una estación.',
  'jukebox.playing': '♪ {station} — {n} de {total}',
  'jukebox.playingLegacy': '♪ {station} — como está publicado',
  'jukebox.muted': 'Sin sonido: quita el silencio del juego y vuelve a tocar.',
  'jukebox.unavailable': 'Ahora mismo no puede sonar (una llamada, o el juego venía de segundo plano): vuelve a tocar.',
  'jukebox.close': 'Cerrar',
}

/** Exported for the placeholder-parity test; the app only goes through `tt()`. */
export const TESTER_CATALOGUES: Partial<Record<Locale, TesterMessages>> = { en, ja, es }

/** `t()` for the tester tools. */
export function tt(key: TesterKey, vars?: Vars): string {
  return interpolate((TESTER_CATALOGUES[getLocale()] ?? en)[key], vars)
}
