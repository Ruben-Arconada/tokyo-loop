# Fichas de tienda por idioma — Japan Loop

Los textos viven en **`docs/tiendas/fichas.json`** (una sola fuente) y
`test/storeListing.test.ts` comprueba en cada `npm test` que cada campo cabe en
el límite de su consola, que las palabras clave no repiten el nombre, que no
se cuela ninguna marca ferroviaria real ni una promesa que el juego no cumple,
y que cada idioma de la interfaz tiene su ficha en las dos tiendas.

El porqué de la elección de idiomas está en [IDIOMAS.md](IDIOMAS.md). Aquí va
el cómo.

## La decisión, en cinco líneas

1. **Tres idiomas completos, interfaz y ficha: inglés, japonés y español.**
2. **El idioma principal de las dos fichas es `en-US`**, no el español: es al
   que caen todos los países sin traducción, y Apple indexa sus palabras clave
   también en Japón. Cambiarlo después exige una versión aprobada.
3. **Japonés** porque es el mercado natural del género y su escaparate de
   Apple solo admite japonés e inglés: sin japonés no hay Japón.
4. **Español en dos variantes** (España y Latinoamérica) porque ya existe y
   `es-MX` es el idioma por defecto de la App Store en México, Argentina,
   Colombia y Chile.
5. **Nada más en esta versión.** La segunda oleada (`zh-Hant`, `ko`, `de`,
   `pt-BR`, `fr`, y después `id`) se decide con las instalaciones reales por
   territorio; tres idiomas son sostenibles para un equipo pequeño, ocho no.

## Qué texto va en qué idioma de cada consola

| Clave en `fichas.json` | App Store Connect | Google Play Console |
|---|---|---|
| `en` | `en-US` (**principal**) | `en-US` (**por defecto**) |
| `ja` | `ja` | `ja-JP` |
| `es` | `es-ES` | `es-ES` |
| `es-419` | `es-MX` | `es-419` |

`en-GB`, `en-AU` y `en-CA` no hacen falta: caen en `en-US`. Google traduce
automáticamente la ficha a los idiomas que no aportes y lo avisa con un cartel;
Apple no traduce nada.

## Qué campo es cada cosa

| Campo | App Store | Google Play | Límite |
|---|---|---|---|
| `name` | Nombre | Título | 30 |
| `subtitle` | Subtítulo | — | 30 |
| `shortDescription` | — | Descripción breve | 80 |
| `promotionalText` | Texto promocional (se cambia sin revisión) | — | 170 |
| `keywords` | Palabras clave (comas, sin espacios) | — (Google indexa la descripción) | 100 |
| `description` | Descripción | Descripción completa | 4.000 |

Apple ya indexa el nombre y el subtítulo: las palabras clave no los repiten.
En Google las palabras que importan tienen que estar en el título y en las
primeras líneas de la descripción, y lo están.

## Antes de pegarlos en una consola

- **El japonés está revisado por el equipo, no por una persona nativa.** Tres
  lecturas independientes y un árbitro repasaron la interfaz y la ficha
  (27 correcciones: calcos del inglés, terminología de maquinista, palabras
  clave) — detalle en [revision-japones-0.2.4.md](revision-japones-0.2.4.md).
  Antes de enviar la ficha a una tienda sigue haciendo falta que la lea una
  persona nativa. Mismo criterio que la interfaz.
- **Sonido.** La web y el paquete de tiendas excluyen las locuciones
  generadas con las voces de Apple. La 0.3.0 incluye 130 frases de megafonía
  con Kokoro. Revisa [la procedencia de las voces](../../LICENSES.md) y su
  distribución antes del envío. Al preparar vídeos para las
  fichas, usa la versión actual. No redistribuyas las grabaciones de voz
  de versiones anteriores.
- **«No recoge ningún dato».** Es cierto del juego tal como está
  (`public/privacy/index.html`). Si el empaquetado nativo añade analítica o
  informes de fallos, deja de serlo: cambia la frase y las respuestas de App
  Privacy y Data safety a la vez.
- **Idiomas declarados en el binario.** En iOS la fila «Idiomas» de la tienda
  sale de las carpetas `.lproj` o de `CFBundleLocalizations` (`en`, `ja`,
  `es`), no de la ficha. Hay que declararlos al empaquetar.
- **Capturas.** Las de `en-US` valen para todos los idiomas mientras no lleven
  texto; el HUD sí lo lleva, así que conviene tomarlas con la interfaz en el
  idioma de cada ficha (el idioma se cambia en vivo desde Pausa).
- **Nada de «×4», ni de marcas, ni de «fan game».** El test lo impide.

## Lo que esta carpeta NO resuelve

Siguen pendientes el envoltorio nativo, los iconos y las capturas, los
formularios de privacidad y edades y, en Google Play, la prueba cerrada de
12 testers durante 14 días para cuentas personales nuevas.
