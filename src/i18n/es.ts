// Español — the language the game was written in.
//
// These are the author's own words, moved here verbatim from the templates
// they used to be hard-coded in. Do not "improve" them while translating
// something else: this file is the voice of the game, and the other two
// catalogues were written to carry that voice, not the other way round.
//
// Three things did change on the way, on purpose:
//  · the two toasts that read «1 se quedaron…» / «1 querían bajar» have a
//    singular now (`.one`);
//  · the station sheet no longer says the train lands «en marcha» — it lands
//    at a stand, and has since the day the jump was written;
//  · «Juego de fans no oficial» is gone. This is an original game set in
//    Japan, not a derivative of anybody's franchise, and the old wording
//    invited exactly the question it had no reason to raise.

import type { Messages } from './en.ts'

export const es: Messages = {
  // ——— HUD ———
  'hud.menu': 'Menú',
  'hud.atmo': 'Atmósfera: hora, estación y clima',
  'hud.atmo.now': 'Atmósfera: {season}, {weather}',
  'hud.station.now': 'PARADA ACTUAL',
  'hud.station.next': 'PRÓXIMA',
  'hud.timetable': 'HORARIO',
  'hud.onboard': 'A BORDO {n}',
  'hud.best': 'MEJOR {n}',
  'hud.mute': 'Silenciar sonido',
  'hud.unmute': 'Activar sonido',
  'hud.camera': 'Vista: {view}. Tocar para cambiar.',
  'hud.ebrake': 'Freno de emergencia',

  'door.idle': 'PUERTAS',
  'door.can-open': '▶ ABRIR',
  'door.boarding': '◀ CERRAR YA',
  'door.can-close': '◀ CERRAR',
  'door.closing': 'CERRANDO…',

  'camera.cab': 'Cabina',
  'camera.exterior': 'Exterior',
  'camera.platform': 'Andén',

  'unit.seconds': '{s}s',

  // ——— Sky: phases of the day ———
  'phase.smallHours': 'Madrugada',
  'phase.firstLight': 'Alba',
  'phase.sunrise': 'Amanecer',
  'phase.morning': 'Mañana',
  'phase.midMorning': 'Media mañana',
  'phase.midday': 'Mediodía',
  'phase.afternoon': 'Tarde',
  'phase.sunset': 'Atardecer',
  'phase.twilight': 'Crepúsculo',
  'phase.night': 'Noche',
  'phase.deepNight': 'Noche cerrada',

  // ——— Atmosphere panel ———
  'atmo.title': 'Atmósfera',
  'atmo.hint': 'Se aplica al instante — el mundo sigue rodando detrás.',
  'atmo.time': 'Hora del día',
  'atmo.season': 'Estación del año',
  'atmo.weather': 'Clima',
  'atmo.auto': 'Auto',
  'atmo.autoHint': 'El cielo va por libre: los frentes llegan y pasan solos.',
  'atmo.now': 'Ahora mismo: {phase}',
  'atmo.done': 'Listo',

  'time.sunrise': 'Amanecer',
  'time.midday': 'Mediodía',
  'time.sunset': 'Atardecer',
  'time.dusk': 'Anochecer',
  'time.night': 'Noche',

  'season.spring': 'Primavera',
  'season.summer': 'Verano',
  'season.autumn': 'Otoño',
  'season.winter': 'Invierno',

  'weather.clear': 'Despejado',
  'weather.cloudy': 'Nublado',
  'weather.rain': 'Lluvia',
  'weather.storm': 'Tormenta',
  'weather.rain.winter': 'Nieve',
  'weather.storm.winter': 'Ventisca',

  'rain.drizzle': 'chirimiri',
  'rain.steady': 'lluvia constante',
  'rain.downpour': 'aguacero',
  'rain.stormFar': 'tormenta lejana',
  'rain.stormNear': 'tormenta encima',
  'rain.snowLight': 'nevada fina',
  'rain.snow': 'nevada',
  'rain.snowHeavy': 'nevada copiosa',
  'rain.blizzard': 'ventisca cerrada',

  'front.snowStart': 'Empieza a nevar ❄️',
  'front.stormStart': 'Un frente de tormenta encima ⛈️',
  'front.rainStart': 'Empieza a llover 🌧️',
  'front.snowStop': 'Deja de nevar',
  'front.rainStop': 'Escampa ☂️',

  // ——— Adhesion ———
  'rail.wet': '≤{kmh} km/h · carril mojado, frena antes',
  'rail.snow': '≤{kmh} km/h · carril helado, frena mucho antes',

  // ——— Welcome screen ———
  'start.tagline': 'Sé el maquinista. Una vuelta completa a un Japón en miniatura — templos, aldeas, neón y mar — de madrugada a madrugada.',
  'start.board': 'Subir a la cabina 🚃',
  'howto.goal.label': 'Objetivo:',
  'howto.goal': 'detén el tren justo en el andén de cada estación.',
  'howto.lever.label': 'Palanca:',
  'howto.lever': 'arrástrala arriba para acelerar (P1–P5), abajo para frenar (B1–B7/EB).',
  'howto.doors.label': 'Puertas:',
  'howto.doors': 'ábrelas al parar y ciérralas cuando acabe el embarque — hay bonus por reflejos.',
  'help.keyboard.label': 'Teclado:',
  'help.keyboard': '↑/W acelera, ↓/S frena, espacio = freno de emergencia, D = puertas.',

  // ——— Pause menu ———
  'menu.title': 'Pausa',
  'menu.resume': 'Reanudar',
  'menu.timeScale': 'Velocidad del ciclo día/noche',
  'menu.timeScale.slow': 'Lento',
  'menu.timeScale.normal': 'Normal',
  'menu.timeScale.fast': 'Rápido',
  'menu.atmo': 'Atmósfera — hora, estación y clima',
  'menu.timetable': 'Horario',
  'menu.quality': 'Gráficos',
  'menu.quality.high': 'Alta',
  'menu.quality.low': 'Baja (ahorra batería)',
  'menu.quality.hint': 'Se aplica la próxima vez que se abra el juego.',
  'menu.quality.reload': 'Recargar ahora',
  'menu.cabView': 'Vista de cabina',
  'menu.cabView.classic': 'Clásica',
  'menu.cabView.wide': 'Amplia',
  'menu.pa': 'Megafonía',
  'menu.pa.off': 'Sin voz (solo campanilla)',
  'menu.controls': 'Controles',
  'menu.close': 'Cerrar',

  'schedule.relaxed': 'Tranquilo',
  'schedule.relaxed.hint': 'Margen de sobra',
  'schedule.normal': 'Normal',
  'schedule.normal.hint': 'Un pequeño colchón',
  'schedule.strict': 'Estricto',
  'schedule.strict.hint': 'Hay que conducir fino',

  'help.lever.label': 'Palanca:',
  'help.lever': 'arriba acelera (P1–P5), abajo frena (B1–B7/EB).',
  'help.doors.label': 'Puertas:',
  'help.doors': 'el botón PUERTAS abre al parar y cierra tras el embarque.',
  'help.view.label': 'Vista:',
  'help.view': 'el chip de cámara alterna cabina, exterior y andén.',
  'help.stations.label': 'Estaciones:',
  'help.stations': 'toca los nombres de estación o el diagrama de línea de arriba — o «Ir a una estación» en este menú — para saltar a cualquier andén.',

  // ——— Station sheet ———
  'teleport.title': 'Ir a una estación',
  'teleport.hint': 'Apareces a 300 m del andén, con el tren parado. El horario se resincroniza — es un salto, no un retraso.',
  'teleport.cancel': 'Cancelar',
  'teleport.done': 'Teletransportado — {station} a 300 m',

  // ——— Toasts ———
  'stop.perfect': '¡Parada perfecta! 🎯',
  'stop.good': 'Buena parada',
  'stop.ok': 'Parada correcta',
  'stop.overshot': 'Te has pasado el andén…',
  'stop.undershot': 'Te has quedado corto…',
  'stop.verdict': '{station} — {verdict}',
  'stop.missed': '{station} — sin parada, seguimos hasta la próxima',

  'transfer.none': 'sin movimiento',
  'transfer.missed.one': '{n} se quedó con las puertas cerradas',
  'transfer.missed.other': '{n} se quedaron con las puertas cerradas',
  'transfer.full': '¡Tren completo! Se han quedado en el andén',

  'skip.title': '{station} sin parada',
  'skip.stranded': '{n} en el andén',
  'skip.carried.one': '{n} quería bajar',
  'skip.carried.other': '{n} querían bajar',
  'list.separator': ', ',

  'punctuality.early': 'Adelantado {time}',
  'punctuality.onTime': 'En horario ⏱',
  'punctuality.tight': 'Ajustado — {time}',
  'punctuality.late': 'Con retraso {time}',

  'bonus.doorsInstant': '¡Puertas al instante!',
  'bonus.doorsQuick': 'Puertas rápidas',
  'bonus.departure': '¡Salida puntual!',

  // ——— One-off explanations ———
  'hint.ok': 'Entendido',
  'hint.rail.title': 'Adherencia reducida',
  'hint.rail.wet': 'Con el carril mojado los frenos altos patinan: B4–B7 rinden igual (poco). Empieza a frenar antes — desde la baliza de 250 m, mejor por debajo de 65 km/h.',
  'hint.rail.snow': 'Nieve en el carril: B3 en adelante rinden igual (poco). Frena mucho antes — desde la baliza de 250 m, mejor por debajo de 55 km/h.',
  'hint.interrupt.title': 'Has cortado el embarque',
  'hint.interrupt': 'Ganas tiempo para el horario, pero quien no haya llegado a la puerta se queda en el andén — y cuenta en tu contra.',
  'hint.atmo.title': 'El cielo es tuyo',
  'hint.atmo': 'Toca el reloj de arriba para abrir «Atmósfera»: hora del día, estación del año y clima — el mundo cambia al instante.',

  // ——— About / legal ———
  'about.title': 'Acerca de',
  'about.independent': 'Japan Loop es un juego independiente.',
  'about.createdBy': 'Creado por {author}',
  'about.privacy.title': 'Privacidad',
  'about.privacy': 'Japan Loop no recoge ningún dato. Tus récords y ajustes se guardan solo en este dispositivo.',
  'about.privacy.link': 'Política de privacidad',
  'about.licenses.title': 'Licencias',
  'about.licenses.three': 'three.js (motor 3D) — licencia MIT',
  'about.crew.title': 'La tripulación',
  'about.crew.fiction': 'Siete personajes de ficción que ponen cara a las manías con las que se hizo este juego.',
  'about.legal.title': 'Aviso legal',
  'about.legal': 'Juego independiente con mundo, material rodante y melodías originales. No está afiliado ni patrocinado por ninguna compañía ferroviaria; las estaciones evocan lugares reales de Japón únicamente como topónimos.',
  'about.back': 'Volver',

  'team.aiko.role': 'Directora creativa & ex-conductora aficionada',
  'team.aiko.note': 'Se pasó tres años recorriendo andenes de todo Tokio con una grabadora antes de fundar el estudio.',
  'team.marco.role': 'Programador principal',
  'team.marco.note': 'Construyó su primer simulador de trenes en QBasic a los doce años y nunca lo dejó.',
  'team.yui.role': 'Arte y ambientación',
  'team.yui.note': 'Ha fotografiado los treinta andenes del anillo en las cuatro estaciones del año.',
  'team.diego.role': 'Diseño de sonido',
  'team.diego.note': 'Compone las melodías originales de cada estación en su piano vertical de 1987.',
  'team.haruto.role': 'Investigación e historia ferroviaria',
  'team.haruto.note': 'Colecciona horarios de tren descatalogados y corrige a todo el equipo sobre precisión.',
  'team.lena.role': 'UX e interfaces',
  'team.lena.note': 'Insiste en que la palanca de mando se sienta "pesada" aunque sea solo software.',
  'team.sam.role': 'Producción y comunidad',
  'team.sam.note': 'El que de verdad se pone de acuerdo con los otros seis antes de cada lanzamiento.',
}
