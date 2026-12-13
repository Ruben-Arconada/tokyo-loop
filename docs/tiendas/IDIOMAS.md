# Idiomas de interfaz y de ficha de tienda para un simulador de trenes japonés (iOS + Google Play)

**Conclusión:** la release candidate debe salir con tres idiomas completos (japonés, inglés y español) y con el inglés `en-US` como idioma principal de ambas fichas, no el español. Los demás idiomas van en una segunda oleada decidida con datos reales de instalaciones.

No existe dato público de descargas de simuladores ferroviarios por país o idioma (Sensor Tower y AppMagic lo tienen de pago). La evidencia de género que uso son indicios: idiomas y valoraciones de competidores, cifras declaradas por desarrolladores y datos generales de mercado.

## 1. Lista priorizada

Los códigos de Apple y Google no coinciden; los de la tabla son los exactos de cada consola.

### Nivel 1: imprescindibles para el lanzamiento (interfaz y ficha)

| Idioma | App Store Connect | Google Play | Por qué |
|---|---|---|---|
| Japonés | `ja` | `ja-JP` | Mercado natural del género. Japón genera más de 10.000 M$ al año en compras dentro de juegos y 585 M de descargas. El escaparate japonés de Apple solo admite japonés e inglés (EE. UU.). Japón ocupa el puesto 96 de 123 en dominio del inglés (EF EPI 2025), así que sin japonés no hay mercado. |
| Inglés (EE. UU.) | `en-US` | `en-US` | Es el idioma al que caen todos los países sin traducción. EE. UU. es el primer país por ingresos y el segundo por descargas (1.740 M en el primer semestre de 2026). India es el primero por descargas (3.780 M) y su escaparate de Apple está en inglés. Apple también indexa las palabras clave `en-US` en Japón. |
| Español | `es-ES` y `es-MX` | `es-ES` y `es-419` (opcional `es-US`) | Ya existe, así que el coste es casi nulo. `es-MX` es el idioma por defecto de los escaparates de Apple en México, Argentina, Colombia y Chile, y se indexa en el de EE. UU. |

Indicios de género en Japón:
- La serie Train Drive ATS declara unos 6 millones de descargas (cifra del propio desarrollador). Su tercera entrega tiene 2.859 valoraciones en la App Store japonesa y está en 14 idiomas.
- SenSim tiene 2.476 valoraciones en Japón y está en japonés, inglés, francés, coreano y los dos chinos.
- La base de aficionados al ferrocarril se estima en 1,5–2 millones, pero la fuente es académica y antigua.
- iOS concentra la mayoría del gasto y una ligera ventaja en descargas. En uso, una encuesta de agosto de 2026 da 54,1 % a Android y 45,6 % a iPhone. Hay que cuidar las dos tiendas.

### Nivel 2: recomendados (segunda oleada, 4–8 semanas después)

| Idioma | App Store Connect | Google Play | Por qué |
|---|---|---|---|
| Chino tradicional | `zh-Hant` | `zh-TW` (y `zh-HK`) | Taiwán envió 6,76 M de visitantes a Japón en 2025 y Hong Kong 2,52 M. Las dos tiendas operan allí con normalidad y los competidores japoneses lo incluyen. |
| Coreano | `ko` | `ko-KR` | Corea es el cuarto mercado por ingresos y el primer emisor de visitantes a Japón (9,46 M). La obligación de agente local solo alcanza a unas 95–100 empresas grandes. |
| Alemán | `de-DE` | `de-DE` | Alemania es el quinto mercado por ingresos y crece un 5,1 %. |
| Portugués de Brasil | `pt-BR` | `pt-BR` | Brasil es el tercero por descargas (1.510 M en el primer semestre de 2026). |
| Francés | `fr-FR` | `fr-FR` | Completa el paquete europeo habitual; SenSim lo incluye. |

### Nivel 3: opcionales (solo si los datos lo piden)

| Idioma | App Store Connect | Google Play | Nota |
|---|---|---|---|
| Indonesio | `id` | `id` | Indonesia es el cuarto por descargas (1.460 M, +8 %). Yakarta opera unos 1.000 coches japoneses usados, el 80 % de la serie 205 de JR East. Barato de traducir, y el escaparate de Apple ya cae en inglés. |
| Tailandés | `th` | `th` | Más de 1 M de visitantes a Japón. |
| Italiano | `it` | `it-IT` | Mercado menor. |
| Chino simplificado | `zh-Hans` | `zh-CN` | Google Play no opera en China continental y la App Store china exige registro ICP con entidad o editor local. Solo llega a diáspora, Singapur y Malasia. |
| Ruso, turco, vietnamita, hindi | `ru`, `tr`, `vi`, `hi` | `ru-RU`, `tr-TR`, `vi`, `hi-IN` | Mucho volumen de descargas y poco valor; el inglés cubre India. |

`en-GB`, `en-AU` y `en-CA` no hacen falta: caen en `en-US` si es el idioma principal.

### Dos reglas de consola
- **Idioma principal.** Apple muestra el idioma principal donde no hay traducción. Con el español de principal, Alemania o Corea verían la ficha en español. Cambiarlo después exige una versión aprobada.
- **Traducción automática.** Google traduce la ficha automáticamente a los idiomas que no aportes y lo avisa con un cartel; Apple no traduce nada.

## 2. Riesgos de calidad

1. **Megafonía generada con voces del sistema de macOS (bloqueante).** `scripts/build-pa.mjs` (línea 51) usa `say` con las voces Kyoko, Mónica y Samantha. La licencia de macOS (Sequoia, §2.F, leída en el PDF oficial) las limita a uso personal no comercial. Prohíbe expresamente grabarlas, publicarlas o redistribuirlas en contexto comercial o de difusión pública. Hay que regrabar con un servicio de voz con licencia comercial o con un locutor antes de publicar. Además, el público ferroviario japonés detecta enseguida un acento tonal sintético en los nombres de estación.
2. **El fraseo japonés es correcto.** «次は、◯◯、◯◯です。お出口は左側です。» y «ドアが閉まります。ご注意ください。» son naturales. El inglés real de JR East dice «The doors on the left side will open»; el juego dice «Doors will open on the left side». Alinearlo es opcional.
3. **Rótulo de cabina «戸締» (por verificar).** Está en `src/game/CabInterior.ts` (línea 588). Según mi conocimiento, la leyenda habitual es «戸閉» o «戸じめ»; no encontré fuente que lo confirme. Es justo lo que debe revisar un aficionado nativo.
4. **Terminología japonesa.** Lista de mi conocimiento, a validar por un revisor nativo:
   - 運転士 (no 運転手) y 車掌.
   - 力行, 惰行 y 制動; ノッチ; 常用ブレーキ y 非常ブレーキ.
   - 停止位置, 定時, 早着 y 遅延, 制限速度, 出発進行.
   - Nombres oficiales de las líneas de enlace: 中央線, 京浜東北線, 丸ノ内線.
   - Registro です・ます en toda la interfaz.
5. **Geografía inventada.** La ficha japonesa debe decir que es una línea ficticia (架空路線). Si no, llegarán reseñas de «geografía incorrecta».
6. **Marcas.** No usar «電車でGO!» ni nombres de líneas de JR en nombre o palabras clave.
7. **Glifos chinos en lugar de japoneses (no probado en dispositivo).** Mitigado en la RC 0.2.4: `index.html` declara `lang="en"` y el idioma elegido fija `<html lang>` en tiempo de ejecución; los rótulos horneados de `src/game/signage.ts` se pintan con `lang=ja` y una pila de fuentes japonesas, para que los kanji salgan con sus formas japonesas aunque el móvil no esté en japonés. «Hiragino Sans», «Noto Sans JP» y «Yu Gothic» siguen sin existir con ese nombre en todos los Android: queda por comprobar en dispositivo, y la solución de fondo sigue siendo incluir un subconjunto de fuente japonesa.
8. **Terminología en otros idiomas** (de mi conocimiento, a validar):
   - Español: «maquinista» es neutro. Varían «megafonía» / «anuncios» y «billete» / «boleto»; en México, «ustedes».
   - Inglés: «driver», «conductor», «platform», «notch», «coasting».
   - Coreano: 기관사, 승강장, 역행 / 타행 / 제동.
   - Chino: 月台 en Taiwán frente a 站台 en China. Nunca convertir automáticamente de simplificado a tradicional.
   - Alemán: Triebfahrzeugführer, Fahrstufe, Bahnsteig.
9. **Traducción automática.** Google advierte que sus traducciones automáticas no pasan revisión humana y recomienda hablantes nativos.

## 3. Recomendación para la release candidate

**Idiomas.** Interfaz y ficha en japonés, inglés y español. En Apple: `en-US` (principal), `ja`, `es-ES` y `es-MX`. En Google: `en-US` (por defecto), `ja-JP`, `es-ES` y `es-419`. Nada más en esta versión.

**Megafonía.** Mantener japonés + inglés (como en un tren japonés real) y español opcional. Para los demás idiomas, subtítulos traducidos, no más audio.

**Trabajo técnico previo.**
- Sacar los textos a catálogos por clave con el inglés como maestro.
- Añadir selector de idioma y detección por `navigator.languages`. Hoy `src/game/Game.ts` (línea 64) solo distingue español e inglés.
- Guardar la preferencia con clave prefijada, por la regla del origen compartido.
- Declarar los idiomas en el empaquetado nativo. En iOS la fila «Idiomas» de la tienda sale de las carpetas `.lproj` o de `CFBundleLocalizations`, no de la ficha.

**Volumen.** Un recuento heurístico del repositorio da unas 150 cadenas y 1.100 palabras visibles (interfaz, 30 descripciones de estación, créditos). Probablemente se queda corto. Presupuesto 2.500–3.000 palabras por idioma contando la ficha.

**Coste.** Las tarifas son de lista de proveedores y parten del inglés: 0,10–0,14 € por palabra para japonés, alemán y francés; 0,09–0,14 € para coreano, chino tradicional y portugués de Brasil. La revisión en el juego cuesta 37–46 € por hora. Los totales siguientes son mi estimación:

| Concepto | Estimación |
|---|---|
| Japonés (traducción + 3 h de revisión + 3–4 h de revisor aficionado) | 550–650 € |
| Inglés (desde el español, con corrección nativa) | 100–350 € |
| Total de la release candidate, sin contar la regrabación de megafonía | 700–1.100 € |
| Cada idioma de la segunda oleada | 400–450 € |
| Segunda oleada completa (5 idiomas) | 2.000–2.300 € |

El coste que de verdad limita a un equipo pequeño es el mantenimiento: notas de versión, capturas con texto y reseñas en cada idioma. Tres idiomas son sostenibles; ocho no lo son sin automatizar.

**Segunda oleada.** Decidirla con las recomendaciones de traducción de Play Console y las instalaciones por idioma y territorio. Orden propuesto: `zh-Hant`, `ko`, `de-DE`, `pt-BR`, `fr-FR`, y después `id`.

## Fuentes

Apple y Google:
- Códigos de Apple: https://developer.apple.com/documentation/appstoreconnectapi/managing-metadata-in-your-app-by-using-locale-shortcodes
- Idiomas por escaparate de Apple: https://developer.apple.com/help/app-store-connect/reference/app-information/app-store-localizations
- Idioma principal en Apple: https://developer.apple.com/help/app-store-connect/manage-app-information/localize-app-information/
- Guía de internacionalización de Apple: https://developer.apple.com/internationalization/
- Los 11 idiomas nuevos de Apple (marzo de 2026): https://developer.apple.com/news/?id=97t4mt64
- Códigos y traducción en Google Play: https://support.google.com/googleplay/android-developer/answer/9844778?hl=en
- Indexación cruzada de palabras clave: https://www.apptweak.com/en/aso-blog/how-to-benefit-from-cross-localization-on-the-app-store
- Fila «Idiomas» en iOS: https://developer.apple.com/forums/thread/836440
- Licencia de macOS Sequoia: https://www.apple.com/legal/sla/docs/macOSSequoia.pdf

Mercado:
- Japón 2026 (Sensor Tower): https://sensortower.com/blog/state-of-japan-gaming-2026
- Descargas e ingresos por país, primer semestre de 2026: https://wnhub.io/news/analytics/item-51613
- Ranking de países 2025 (AppMagic): https://gamedevreports.substack.com/p/appmagic-mobile-market-landscape
- Cuota de sistemas en Japón: https://www.digitaltoday.co.kr/en/view/105472/android-tops-iphone-in-japan-smartphone-os-survey-shows
- Dominio del inglés en Japón: https://www.nippon.com/en/japan-data/h02620/
- Visitantes a Japón en 2025: https://www.jnto.go.jp/news/press/20260121_monthly.html y https://travelvoice.jp/english/international-arrivals-in-japan-exceeded-42-million-in-2025-10-million-more-than-2019

Género:
- Train Drive ATS 3: https://apps.apple.com/jp/app/id1255750146
- SenSim: https://apps.apple.com/JP/app/id1390241909
- Estimación de aficionados: https://tokyo-metro-u.repo.nii.ac.jp/record/3608/files/20010-009-003.pdf
- Trenes japoneses en Yakarta: https://toyokeizai.net/articles/-/753081

Regulación y costes:
- Registro ICP en China: https://www.macrumors.com/2023/10/03/apple-adopts-tighter-china-app-store-rules/
- Licencia de juegos en China: https://www.scmp.com/abacus/games/article/3052563/why-apples-new-rules-games-china-could-spell-trouble-indies
- Agente local en Corea: https://www.koreaherald.com/article/10593422
- Tarifas de Allcorrect: https://allcorrectgames.com/localization-pricing/
- Tarifas de Alconost: https://alconost.com/en/blog/localization-cost
- Anuncios en inglés de JR East: https://trafficnews.jp/post/107443