// 日本語 — written for people who know what a 停止位置 is.
//
// This is NOT a translation of the Spanish word for word. The people most
// likely to read it are Japanese railway enthusiasts, and they will notice a
// 運転手 where a 運転士 belongs before they notice anything else. So the
// vocabulary is the railway's own. In use below:
//
//   運転士 (never 運転手) · マスコン · 力行 · 非常ブレーキ · 停止位置
//   定時 / 早着 / 遅延 · ダイヤ · ホーム · ドア扱い · 乗降 · 発車
//   積み残し · 滑走 · 通過
//
// and, for whoever adds a string that needs them: 惰行 (coasting), 制動 /
// 常用ブレーキ (service braking), ノッチ, 制限速度, 時刻表 (the printed
// timetable — the running schedule a driver keeps is ダイヤ), のりば.
//
// Register is です・ます throughout; HUD labels and toasts may be bare nouns,
// the way a cab display is. Punctuation is full-width (：、。「」), numbers and
// units stay half-width.
//
// `about.legal` says outright that the line is 架空 (fictional): the stations
// borrow real place names and sit in an impossible order, and without that
// sentence a Japanese reader takes it for a mistake rather than a choice.
//
// Pending a native railfan's read-through before release — see the WP2b notes.

import type { Messages } from './en.ts'

export const ja: Messages = {
  // ——— HUD ———
  'hud.menu': 'メニュー',
  'hud.atmo': '空と季節：時刻・季節・天気',
  'hud.atmo.now': '空と季節：{season}、{weather}',
  'hud.station.now': '出発',
  'hud.station.next': '到着',
  'hud.timetable': 'ダイヤ',
  'hud.onboard': '車内 {n}人',
  'hud.score': '得点 {n}',
  'hud.best': 'ベスト {n}',
  'hud.mute': '音を消す',
  'hud.unmute': '音を出す',
  'hud.camera': '視点：{view}。タップで切り替えます。',
  'hud.lever': 'マスコン',
  'hud.neutral': '中立',
  'hud.power': '力行 {label}',
  'hud.brake': 'ブレーキ {label}',
  'hud.ebrake': '非常ブレーキ',

  'door.idle': 'ドア',
  'door.can-open': '▶ ドア開',
  'door.boarding': '◀ 乗降打切',
  'door.can-close': '◀ ドア閉',
  'door.closing': '戸閉中…',

  'camera.cab': '運転台',
  'camera.exterior': '車外',
  'camera.platform': 'ホーム',
  'cinema.offer': '踏切を見る',
  'cinema.playing': '運転台に戻る',

  'unit.seconds': '{s}秒',

  // ——— Sky: phases of the day ———
  'phase.smallHours': '未明',
  'phase.firstLight': '明け方',
  'phase.sunrise': '日の出',
  'phase.morning': '朝',
  'phase.midMorning': '昼前',
  'phase.midday': '昼',
  'phase.afternoon': '午後',
  'phase.sunset': '日の入り',
  'phase.twilight': '夕暮れ',
  'phase.night': '夜',
  'phase.deepNight': '深夜',

  // ——— Atmosphere panel ———
  'atmo.title': '空と季節',
  'atmo.hint': '列車とダイヤは一時停止中',
  'atmo.time': '時刻',
  'atmo.season': '季節',
  'atmo.weather': '天気',
  'atmo.auto': '自動',
  'atmo.autoHint': '天気は自動で変わります。天気を選ぶと固定されます。',
  'atmo.now': '現在：{phase}',
  'atmo.pin': '時刻を固定',
  'atmo.release': '時計を再開',
  'atmo.speed': '一日の長さ',
  'atmo.done': '完了',

  'time.sunrise': '日の出',
  'time.midday': '昼',
  'time.sunset': '日の入り',
  'time.dusk': '夕暮れ',
  'time.night': '夜',

  'season.spring': '春',
  'season.summer': '夏',
  'season.autumn': '秋',
  'season.winter': '冬',

  'weather.clear': '晴れ',
  'weather.cloudy': '曇り',
  'weather.rain': '雨',
  'weather.storm': '雷雨',
  'weather.rain.winter': '雪',
  'weather.storm.winter': '吹雪',

  'rain.drizzle': '霧雨',
  'rain.steady': '本降りの雨',
  'rain.downpour': '土砂降り',
  'rain.stormFar': '遠くで雷',
  'rain.stormNear': '近くで雷雨',
  'rain.snowLight': '小雪',
  'rain.snow': '雪',
  'rain.snowHeavy': '大雪',
  'rain.blizzard': '猛吹雪',

  'front.snowStart': '雪が降り始めました ❄️',
  'front.stormStart': '雷雨がやって来ました ⛈️',
  'front.rainStart': '雨が降り始めました 🌧️',
  'front.snowStop': '雪がやみました',
  'front.rainStop': '雨が上がりました ☂️',

  // ——— Adhesion ———
  'rail.desk.wet': '湿潤・250 m・{kmh} km/h 以下',
  'rail.desk.snow': '凍結・250 m・{kmh} km/h 以下',
  'hud.approachCard': '100 m標識の通過速度の目安は{kmh} km/hです。上下の三角がひし形に見える位置で止めます。',
  'hud.passAt': '通過目安',
  'hud.lineUp': '停止位置',
  'hud.gotOn': '乗車 {n}人',
  'hud.gotOff': '降車 {n}人',
  'rail.wet': '≤{kmh} km/h・レール湿潤、早めにブレーキ',
  'rail.wet.short': '≤{kmh} km/h・湿潤',
  'rail.snow.short': '≤{kmh} km/h・凍結',
  'rail.snow': '≤{kmh} km/h・レール凍結、かなり早めにブレーキ',

  // ——— Welcome screen ———
  'start.tagline': '運転士になってミニチュアの日本を走り、全30駅のスタンプを集めよう。',
  'start.board': '運転台に乗り込む',
  'start.departure': '出発駅を選択',
  'start.from': '出発駅',
  'start.next': '次の駅',
  'start.help': '遊び方',
  'start.first': '初めての乗務',
  'start.route': '{origin}を出発し、{first}、{second}、{third}の順に停車しましょう。その後も運転を続けられます。',
  'menu.replayCoach': '運転ガイドを再開',
  'coach.start': 'レバーを上へ',
  'coach.brake': '{notch}でブレーキ',
  'coach.creep': 'ゆっくり前へ',
  'coach.open': 'ドアを開ける',
  'coach.wait': '乗降中です',
  'coach.close': 'ドアを閉める',
  'howto.goal.label': '目標：',
  'howto.goal': '各駅のホームで、停止位置にぴたりと停めます。',
  'howto.lever.label': 'マスコン：',
  'howto.lever': 'ハンドルを上にドラッグすると力行（P1〜P5）、下でブレーキ（B1〜B7／EB）。',
  'howto.boards.label': '駅への進入',
  'howto.boards': '左側の100 m標識の手前で減速し、運転票の速度で通過します。B3を目安に調整し、上下の三角が重なってひし形に見える位置で止めます。',
  'howto.service': '停車後に開け、乗降が済んだら閉めます。開けずに{seconds}秒待つと自動で開きます。',
  'howto.doors.label': 'ドア：',
  'howto.doors': '停車したらドアを開け、乗降が終わったら閉めます。すばやいドア扱いにはボーナスがつきます。',
  'help.keyboard.label': 'キーボード：',
  'help.keyboard': '↑／W で力行、↓／S でブレーキ、スペースで非常ブレーキ、D でドア。',

  // ——— Pause menu ———
  'menu.title': '一時停止',
  'menu.resume': '運転再開',
  'menu.newTrip': '出発駅を変更',
  'menu.newTripHint': 'タイトルに戻ると今回の運転は終了します。保存済みのスタンプと最高記録は残ります。',
  'menu.newTripConfirm': 'タイトルに戻る · {station}',
  'menu.timeScale': '速さを選ぶと時計が動き出します。',
  'menu.timeScale.slow': '旅 · 26分40秒',
  'menu.timeScale.normal': '標準 · 8分',
  'menu.timeScale.fast': '高速 · 2分',
  'menu.atmo': '空と季節：時刻・季節・天気',
  'menu.timetable': 'ダイヤ',
  'menu.quality': 'グラフィック',
  'menu.quality.high': '高',
  'menu.quality.low': '低（省電力）',
  'menu.quality.hint': '次回の起動から適用されます。',
  'menu.quality.reload': '今すぐ再読み込み',
  'menu.instruments': '計器表示',
  'menu.instruments.analog': '運転台',
  'menu.instruments.full': 'すべて',
  'menu.cabView': '運転台視点',
  'menu.cabView.classic': '標準',
  'menu.cabView.wide': 'ワイド',
  'menu.cinema': 'シネマカメラ',
  'menu.cinema.auto': '自動',
  'menu.cinema.manual': '手動',
  'menu.cinema.off': 'オフ',
  'menu.rideMotion': '車体の揺れ',
  'menu.lamp': '手元灯',
  'menu.lamp.off': '常時点灯',
  'menu.lamp.on': '明滅と作動音',
  'menu.voices': '車内放送',
  'menu.japaneseVolume': '日本語放送の音量',
  'menu.japaneseVolume.soft': '小',
  'menu.japaneseVolume.normal': '標準',
  'menu.japaneseVolume.loud': '大',
  'menu.voices.auto': '自動',
  'menu.voices.ja': '日本語',
  'menu.voices.es': '日・西',
  'menu.voices.en': '日・英',
  'menu.voices.off': 'チャイムのみ',
  'menu.rideMotion.off': 'なし',
  'menu.rideMotion.gentle': '弱め',
  'menu.rideMotion.normal': '標準',
  'menu.rideHaptics': 'バイブレーション',
  'menu.rideHaptics.off': 'オフ',
  'menu.rideHaptics.on': 'オン',
  'menu.controls': '操作方法',
  'menu.close': '閉じる',

  'schedule.relaxed': 'ゆとり',
  'schedule.relaxed.hint': '余裕たっぷり',
  'schedule.normal': '標準',
  'schedule.normal.hint': '少しだけ余裕あり',
  'schedule.strict': '厳しめ',
  'schedule.strict.hint': '正確な運転が求められます',

  'help.lever.label': 'マスコン：',
  'help.lever': '上で力行（P1〜P5）、下でブレーキ（B1〜B7／EB）。微調整はハンドルの中央からドラッグ。',
  'help.doors.label': 'ドア：',
  'help.doors': '停車後に「ドア開」を押し、乗降が済んだら「ドア閉」を押します。停車後{seconds}秒で自動的に開きます。',
  'help.view.label': '視点：',
  'help.view': 'カメラボタンで運転台・車外・ホームを切り替えます。',
  'help.stations.label': '駅の記録：',
  'help.stations': '駅スタンプ帳で、集めたスタンプと各駅の一番よい停車記録を確認できます。',

  // ——— Toasts ———
  'stop.perfect': '停止位置ぴったり！ 🎯',
  'stop.good': 'うまく停まりました',
  'stop.ok': 'まずまずの停車です',
  'stop.overshot': 'オーバーランしました…',
  'stop.undershot': '停止位置の手前で止まりました…',
  'stop.short': '{distance} m手前',
  'stop.past': '{distance} m超過',
  'stop.verdict': '{station}：{verdict}',
  'stop.missed': '{station}：通過してしまいました。次の駅へ向かいます',

  'transfer.none': '乗降なし',
  'transfer.missed.one': '{n}人が乗り降りできませんでした',
  'transfer.missed.other': '{n}人が乗り降りできませんでした',
  'transfer.full': '満員です！　ホームに積み残しが出ました',

  'skip.title': '{station}を通過',
  'skip.stranded': '積み残し{n}人',
  'skip.carried.one': '降りられなかった{n}人',
  'skip.carried.other': '降りられなかった{n}人',
  'list.separator': '、',

  'punctuality.early': '早着 {time}',
  'punctuality.onTime': '定時 ⏱',
  'punctuality.tight': 'ぎりぎり {time}',
  'punctuality.late': '遅延 {time}',

  'bonus.doorsInstant': '電光石火のドア扱い！',
  'bonus.doorsQuick': 'すばやいドア扱い',
  'bonus.departure': '定時発車！',

  // ——— One-off explanations ———
  'hint.ok': '了解',
  'hint.rail.title': 'レールが滑りやすい状態です',
  'hint.desk.wet': 'レールが濡れています。早めに減速し、残り250 mまでに{kmh} km/h以下を目指しましょう。',
  'hint.desk.snow': 'レールが凍結しています。十分に余裕をもって減速し、残り250 mまでに{kmh} km/h以下を目指しましょう。',
  'hint.rail.wet': 'レールが濡れていると、強いブレーキでは車輪が滑走します。B4〜B7 はどれも同じ（弱い）効きです。早めにブレーキをかけましょう。250 m の標識を {kmh} km/h 以下で通過するのが目安です。',
  'hint.rail.snow': 'レールに雪が積もっています。B3 以上はどれも同じ（弱い）効きです。かなり早めにブレーキをかけましょう。250 m の標識を {kmh} km/h 以下で通過するのが目安です。',
  'hint.interrupt.title': '乗降を打ち切りました',
  'hint.interrupt': 'ダイヤ上の時間は稼げますが、ドアまでたどり着けなかったお客さまはホームに取り残され、減点になります。',
  'hint.atmo.title': '空はあなたのもの',
  'hint.atmo': '時計をタップして時刻・季節・天気を選べます。選択中は列車が一時停止します。',

  // ——— About / legal ———
  'about.title': 'このゲームについて',
  'about.independent': 'ジャパンループはインディーゲームです。',
  'about.createdBy': '制作：{author}',
  'about.privacy.title': 'プライバシー',
  'about.privacy': 'Japan Loopは個人情報を収集しません。記録、スタンプ、設定はこの端末にのみ保存されます。',
  'about.privacy.link': 'プライバシーポリシー',
  'about.licenses.title': 'ライセンス',
  'about.licenses.three': 'three.js（3Dエンジン）：MIT ライセンス',
  'about.crew.title': '乗務員紹介',
  'about.crew.fiction': 'このゲームづくりの「こだわり」に顔をつけた、7人の架空の人物です。',
  'about.legal.title': '免責事項',
  'about.legal': 'インディーゲームです。世界・車両・駅メロディーはすべてオリジナルです。いかなる鉄道事業者とも提携しておらず、協賛も受けていません。駅名は日本の実在の地名を借りたものにすぎず、路線は架空のものです。',
  'about.back': '戻る',

  'team.aiko.role': 'クリエイティブディレクター／元・録り鉄',
  'team.aiko.note': 'スタジオを立ち上げるまでの3年間、レコーダーを手に東京じゅうのホームを歩き回りました。',
  'team.marco.role': 'リードプログラマー',
  'team.marco.note': '12歳のとき QBasic で初めての鉄道シミュレーターを作り、それ以来ずっと作り続けています。',
  'team.yui.role': 'アート・世界観',
  'team.yui.note': '環状線の30のホームすべてを、四季それぞれに撮影しました。',
  'team.diego.role': 'サウンドデザイン',
  'team.diego.note': '各駅のオリジナル発車メロディーを、1987年製のアップライトピアノで作曲しています。',
  'team.haruto.role': '鉄道考証・鉄道史',
  'team.haruto.note': '絶版になった時刻表を集めていて、考証の甘いところはチーム全員に指摘して回ります。',
  'team.lena.role': 'UX・インターフェース',
  'team.lena.note': 'ただのソフトウェアでも、マスコンには「重み」が感じられなければならないと言って譲りません。',
  'team.sam.role': 'プロデュース・コミュニティ',
  'team.sam.note': 'リリースのたびに、ほかの6人の意見をなんとかまとめ上げているのは、この人です。',
}
