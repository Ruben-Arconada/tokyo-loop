// English — the MASTER catalogue and the fallback for everything.
//
// The other languages are typed against this object (`Messages`), so `tsc`
// refuses a catalogue that is missing a key or carries one this file does not
// have. Add a string HERE first; the compiler then lists every other file that
// owes a translation.
//
// Conventions:
//  · `{name}` is a placeholder filled by `t(key, { name })`. Every language
//    must use the same placeholders for a key (test/i18n.test.ts checks it).
//  · A key ending in `.one` / `.other` is a plural pair, picked by `tn()`
//    through Intl.PluralRules. Languages without a singular (Japanese) repeat
//    the same sentence in both.
//  · Nothing drawn inside the 3D world is in here. Station boards, cab
//    legends and the destination roll are part of the scenery — a Japanese
//    train does not relabel its dials for the passenger's phone language.

export const en = {
  // ——— HUD ———
  'hud.menu': 'Menu',
  'hud.atmo': 'Atmosphere: time, season and weather',
  'hud.atmo.now': 'Atmosphere: {season}, {weather}',
  'hud.station.now': 'CURRENT STOP',
  'hud.station.next': 'NEXT',
  'hud.timetable': 'TIMETABLE',
  'hud.onboard': 'ON BOARD {n}',
  'hud.best': 'BEST {n}',
  'hud.mute': 'Mute sound',
  'hud.unmute': 'Unmute sound',
  'hud.camera': 'View: {view}. Tap to change.',
  'hud.ebrake': 'Emergency brake',

  // The door button names what a press does NOW (see DOOR_LABEL_KEYS in UI.ts).
  'door.idle': 'DOORS',
  'door.can-open': '▶ OPEN',
  'door.boarding': '◀ CLOSE NOW',
  'door.can-close': '◀ CLOSE',
  'door.closing': 'CLOSING…',

  'camera.cab': 'Cab',
  'camera.exterior': 'Exterior',
  'camera.platform': 'Platform',

  // Timetable readout. Minutes are written m:ss in every language; only the
  // bare-seconds form needs a unit.
  'unit.seconds': '{s}s',

  // ——— Sky: phases of the day (the caption under the HUD clock) ———
  'phase.smallHours': 'Small hours',
  'phase.firstLight': 'First light',
  'phase.sunrise': 'Sunrise',
  'phase.morning': 'Morning',
  'phase.midMorning': 'Mid-morning',
  'phase.midday': 'Midday',
  'phase.afternoon': 'Afternoon',
  'phase.sunset': 'Sunset',
  'phase.twilight': 'Twilight',
  'phase.night': 'Night',
  'phase.deepNight': 'Dead of night',

  // ——— Atmosphere panel ———
  'atmo.title': 'Atmosphere',
  'atmo.hint': 'Applies at once — the world keeps rolling behind.',
  'atmo.time': 'Time of day',
  'atmo.season': 'Season',
  'atmo.weather': 'Weather',
  'atmo.auto': 'Auto',
  'atmo.autoHint': 'The sky goes its own way: fronts roll in and pass by themselves.',
  'atmo.now': 'Right now: {phase}',
  'atmo.done': 'Done',

  'time.sunrise': 'Sunrise',
  'time.midday': 'Midday',
  'time.sunset': 'Sunset',
  'time.dusk': 'Dusk',
  'time.night': 'Night',

  'season.spring': 'Spring',
  'season.summer': 'Summer',
  'season.autumn': 'Autumn',
  'season.winter': 'Winter',

  // Winter wears the same two states under another name — "Rain" in January
  // would be a lie.
  'weather.clear': 'Clear',
  'weather.cloudy': 'Cloudy',
  'weather.rain': 'Rain',
  'weather.storm': 'Storm',
  'weather.rain.winter': 'Snow',
  'weather.storm.winter': 'Blizzard',

  // What the hour is doing to the falling weather; slotted into `atmo.now`,
  // hence lower case.
  'rain.drizzle': 'drizzle',
  'rain.steady': 'steady rain',
  'rain.downpour': 'downpour',
  'rain.stormFar': 'distant thunderstorm',
  'rain.stormNear': 'thunderstorm overhead',
  'rain.snowLight': 'light snow',
  'rain.snow': 'snowfall',
  'rain.snowHeavy': 'heavy snow',
  'rain.blizzard': 'whiteout blizzard',

  // The front director narrating the sky.
  'front.snowStart': 'Snow is starting ❄️',
  'front.stormStart': 'A storm front is overhead ⛈️',
  'front.rainStart': 'Rain is starting 🌧️',
  'front.snowStop': 'The snow has stopped',
  'front.rainStop': 'The rain is clearing ☂️',

  // ——— Adhesion ———
  'rail.wet': '≤{kmh} km/h · wet rail, brake earlier',
  'rail.snow': '≤{kmh} km/h · icy rail, brake much earlier',

  // ——— Welcome screen ———
  'start.tagline': 'Be the driver. One full lap of a miniature Japan — temples, villages, neon and sea — from small hours to small hours.',
  'start.board': 'Step into the cab 🚃',
  'howto.goal.label': 'Goal:',
  'howto.goal': 'stop the train right on the mark at every station.',
  'howto.lever.label': 'Lever:',
  'howto.lever': 'drag it up for power (P1–P5), down to brake (B1–B7/EB).',
  'howto.doors.label': 'Doors:',
  'howto.doors': 'open them once you have stopped and close them when boarding is done — quick reflexes earn a bonus.',
  'help.keyboard.label': 'Keyboard:',
  'help.keyboard': '↑/W power, ↓/S brake, Space = emergency brake, D = doors.',

  // ——— Pause menu ———
  'menu.title': 'Paused',
  'menu.resume': 'Resume',
  'menu.timeScale': 'Day/night cycle speed',
  'menu.timeScale.slow': 'Slow',
  'menu.timeScale.normal': 'Normal',
  'menu.timeScale.fast': 'Fast',
  'menu.atmo': 'Atmosphere — time, season and weather',
  'menu.timetable': 'Timetable',
  'menu.quality': 'Graphics',
  'menu.quality.high': 'High',
  'menu.quality.low': 'Low (saves battery)',
  'menu.quality.hint': 'Applies the next time the game starts.',
  'menu.quality.reload': 'Reload now',
  'menu.cabView': 'Cab view',
  'menu.cabView.classic': 'Classic',
  'menu.cabView.wide': 'Wide',
  'menu.pa': 'Announcements',
  'menu.pa.off': 'No voice (chime only)',
  'menu.controls': 'Controls',
  'menu.close': 'Close',

  'schedule.relaxed': 'Relaxed',
  'schedule.relaxed.hint': 'Margin to spare',
  'schedule.normal': 'Normal',
  'schedule.normal.hint': 'A small cushion',
  'schedule.strict': 'Strict',
  'schedule.strict.hint': 'Calls for precise driving',

  'help.lever.label': 'Lever:',
  'help.lever': 'up for power (P1–P5), down to brake (B1–B7/EB).',
  'help.doors.label': 'Doors:',
  'help.doors': 'the DOORS button opens once you have stopped and closes after boarding.',
  'help.view.label': 'View:',
  'help.view': 'the camera chip cycles cab, exterior and platform.',
  'help.stations.label': 'Stations:',
  'help.stations': 'tap the station names or the line diagram at the top — or “Go to a station” in this menu — to jump to any platform.',

  // ——— Station sheet ———
  'teleport.title': 'Go to a station',
  'teleport.hint': 'You start 300 m short of the platform, at a standstill. The timetable resyncs — it is a jump, not a delay.',
  'teleport.cancel': 'Cancel',
  'teleport.done': 'Jumped to 300 m short of {station}',

  // ——— Toasts ———
  'stop.perfect': 'Perfect stop! 🎯',
  'stop.good': 'Good stop',
  'stop.ok': 'Decent stop',
  'stop.overshot': 'You overshot the platform…',
  'stop.undershot': 'You stopped short…',
  'stop.verdict': '{station} — {verdict}',
  'stop.missed': '{station} — no stop, carrying on to the next one',

  'transfer.none': 'nobody on or off',
  'transfer.missed.one': '{n} left behind when the doors closed',
  'transfer.missed.other': '{n} left behind when the doors closed',
  'transfer.full': 'Train full! Some were left on the platform',

  'skip.title': '{station} skipped',
  'skip.stranded': '{n} on the platform',
  'skip.carried.one': '{n} wanted to get off',
  'skip.carried.other': '{n} wanted to get off',
  'list.separator': ', ',

  'punctuality.early': 'Early {time}',
  'punctuality.onTime': 'On time ⏱',
  'punctuality.tight': 'Cutting it fine — {time}',
  'punctuality.late': 'Late {time}',

  'bonus.doorsInstant': 'Doors in an instant!',
  'bonus.doorsQuick': 'Quick doors',
  'bonus.departure': 'On-time departure!',

  // ——— One-off explanations ———
  'hint.ok': 'Got it',
  'hint.rail.title': 'Reduced adhesion',
  'hint.rail.wet': 'On a wet rail the higher brake notches slide: B4–B7 all bite the same (not much). Start braking earlier — from the 250 m marker, ideally below 65 km/h.',
  'hint.rail.snow': 'Snow on the rail: B3 and above all bite the same (not much). Brake much earlier — from the 250 m marker, ideally below 55 km/h.',
  'hint.interrupt.title': 'You cut the boarding short',
  'hint.interrupt': 'You gain time on the timetable, but anyone who had not reached a door stays on the platform — and it counts against you.',
  'hint.atmo.title': 'The sky is yours',
  'hint.atmo': 'Tap the clock at the top to open “Atmosphere”: time of day, season and weather — the world changes at once.',

  // ——— About / legal ———
  'about.title': 'About',
  'about.independent': 'Japan Loop is an independent game.',
  'about.createdBy': 'Created by {author}',
  'about.privacy.title': 'Privacy',
  'about.privacy': 'Japan Loop collects no data. Your best scores and settings are stored only on this device.',
  'about.privacy.link': 'Privacy policy',
  'about.licenses.title': 'Licenses',
  'about.licenses.three': 'three.js (3D engine) — MIT License',
  'about.crew.title': 'The crew',
  'about.crew.fiction': 'Seven fictional characters who put a face to the obsessions this game was made with.',
  'about.legal.title': 'Legal notice',
  'about.legal': 'An independent game with an original world, rolling stock and melodies. It is not affiliated with or sponsored by any railway company; the stations evoke real places in Japan as place names only.',
  'about.back': 'Back',

  // The seven are fiction and say so on screen, right above the list.
  'team.aiko.role': 'Creative director & former amateur driver',
  'team.aiko.note': 'Spent three years walking platforms all over Tokyo with a recorder before founding the studio.',
  'team.marco.role': 'Lead programmer',
  'team.marco.note': 'Built his first train simulator in QBasic at twelve and never stopped.',
  'team.yui.role': 'Art and atmosphere',
  'team.yui.note': 'Has photographed all thirty platforms of the loop in each of the four seasons.',
  'team.diego.role': 'Sound design',
  'team.diego.note': 'Composes the original melody of every station on his 1987 upright piano.',
  'team.haruto.role': 'Railway research and history',
  'team.haruto.note': 'Collects out-of-print timetables and corrects the whole team on accuracy.',
  'team.lena.role': 'UX and interfaces',
  'team.lena.note': 'Insists the master controller must feel “heavy” even though it is only software.',
  'team.sam.role': 'Production and community',
  'team.sam.note': 'The one who actually gets the other six to agree before every release.',
}

/** Every catalogue has exactly these keys — no more, no fewer. */
export type Messages = Record<keyof typeof en, string>
export type MessageKey = keyof typeof en
