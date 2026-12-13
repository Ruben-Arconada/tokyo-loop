# Revisión del japonés — 0.2.4 (2026-12-01)

Tres revisores independientes leyeron **completos** `src/i18n/ja.ts`, los textos japoneses de `src/boot/messages.ts` y la ficha `ja` de `fichas.json`, cada uno con una lente distinta (jugador japonés de juegos de trenes; aficionado al ferrocarril y ex-empleado de estación; redactor de fichas de tienda). Un árbitro comprobó cada hallazgo contra los ficheros reales, los límites de la ficha y las variables, y aceptó 27 cambios, que están aplicados.

> **Qué es y qué no es esto.** Es una revisión hecha por el equipo con modelos de lenguaje, cruzada entre tres lecturas y arbitrada. **No es la revisión de una persona nativa**, que sigue siendo la recomendación antes de enviar la ficha a una tienda. Lo que sí descarta: calcos del inglés, términos que no usa un maquinista, el nombre del juego escrito de dos formas y palabras clave desaprovechadas.

## Valoración del árbitro

He comprobado contra los ficheros reales todas las cadenas que figuran como «actual» y existen tal cual. Las variables ({station}, {n}) se conservan. El botón de puerta no se alarga: pasa de 7 a 6 caracteres, con el «◀ » incluido. La ficha cumple los límites: nombre 12/30 (sin cambios), subtítulo 14/30, breve 39/80, promocional 61/170, palabras clave 82/100 (19 términos, sin espacios tras las comas, sin duplicados y sin palabras del nombre ni del subtítulo nuevo) y descripción en torno a 560/4000.

Los tres revisores coinciden en el núcleo: 元アマチュア運転士, el botón すぐ閉める, el nombre en latín en las pantallas de error, 頭上で雷雨, el aviso legal de la ficha (架空), 青い時間 y aprovechar las palabras clave. Hay además dos coincidencias de dos revisores: 車内放送 (no 駅の放送) y 前面展望. También acepto los retoques únicos que corrigen un calco evidente o alinean terminología con el propio juego (通過, 積み残し, 発車メロディー, 雷雨, 中断).

Hay dos hallazgos técnicos colaterales:
- La clave stop.missed está en el catálogo, pero nadie llama a showMissedToast, así que hoy no se ve.
- test/storeListing.test.ts no detecta repeticiones en japonés, porque la regex con límites \p{L} no encaja en un texto sin espacios. Lo ha señalado C y está confirmado leyendo la línea 58. La comprobación de las palabras clave de esta ronda se ha hecho a mano.

## Cambios aplicados

| Dónde | Antes | Ahora | Motivo | Apoyos |
|---|---|---|---|---|
| `ja.ts` · team.aiko.role | クリエイティブディレクター／元アマチュア運転士 | クリエイティブディレクター／元・録り鉄 | 運転士 es una profesión con licencia y «アマチュア運転士» no existe. Su nota describe a una 録り鉄. Lo señalan los tres revisores. | 3 |
| `ja.ts` · door.boarding | ◀ すぐ閉める | ◀ 乗降打切 | Era el único botón de puerta con forma verbal coloquial. 乗降打切 es un sustantivo de panel que sigue nombrando la acción, como exige el comentario de UI.ts. Enlaza con hint.interrupt.title (乗降を打ち切りました) y es más corto (6 caracteres frente a 7). | 3 |
| `messages.ts` · ja.webglTitle | この端末では Japan Loop を実行できません | この端末ではジャパンループをプレイできません | En japonés el juego se llama ジャパンループ en todas partes, y 実行 es jerga de software (los tres señalan el nombre; A y C, el verbo). | 3 |
| `messages.ts` · ja.startTitle | Japan Loop を起動できませんでした | ジャパンループを起動できませんでした | Mismo nombre del juego en japonés que en el resto de la interfaz y en la ficha. | 3 |
| `ja.ts` · rain.stormNear | 頭上で雷雨 | 近くで雷雨 | 頭上で es un calco de «overhead». 近く forma pareja con 遠くで雷 (A y C) y 雷雨 conserva el estado del tiempo (B y C). | 3 |
| `fichas.json` · texts.ja.description (último párrafo) | 「ジャパンループ」はオリジナルの世界と音楽による独立した作品です。いかなる鉄道会社とも提携・公認の関係はありません。駅名は実在の土地を地名として想起させるものです。 | 「ジャパンループ」は、オリジナルの世界と音楽でつくったインディーゲームです。いかなる鉄道事業者とも提携しておらず、公認も受けていません。駅名は日本の実在の地名を借りたもので、路線は架空のものです。 | «想起させる» es una traducción literal. La ficha queda alineada con about.legal, y la palabra 架空 evita que el orden imposible de las estaciones se lea como un error. | 3 |
| `fichas.json` · texts.ja.description (■ 時間が流れる世界, 1.ª viñeta) | ・一日の移ろい：朝の低い光、たそがれの青い時間、夜の街の窓明かり。 | ・一日の移ろい：朝の低い光、夕暮れのブルーアワー、夜の街の窓明かり。 | 青い時間 es un calco de «blue hour»; el término asentado es ブルーアワー. | 3 |
| `fichas.json` · texts.ja.keywords | シミュレーター,鉄道,運転士,運転台,通勤,駅,列車,でんしゃ,トレイン,癒し,オフライン,東京,京都,ジオラマ,環状線 | シミュレーター,鉄道,運転士,運転台,通勤,駅,列車,でんしゃ,癒し,オフライン,東京,京都,ジオラマ,環状線,駅メロ,発車メロディー,マスコン,ダイヤ,鉄道ファン | Solo se usaban 60 de 100 caracteres. Sale トレイン (B y C: casi nadie lo busca) y entran búsquedas reales de aficionados en las que coinciden los revisores: マスコン (3), 発車メロディー (3), 駅メロ (A y C), ダイヤ (B y C) y 鉄道ファン (B). Son 82 caracteres, sin espacios ni repeticiones, y nada se repite del nombre ni del subtítulo (el subtítulo nuevo incluido). | 3 |
| `fichas.json` · texts.ja.subtitle | ミニチュアの日本を電車で一周 | ミニチュアの日本をぐるり一周 | 電車 ya está en el nombre (ジャパンループ 電車運転) y repetirlo desperdicia espacio indexable (B y C). Quedan 14 caracteres de 30. Elijo la propuesta de B porque no depende de cambiar el nombre ni de quitar 運転士 de las palabras clave. | 2 |
| `fichas.json` · texts.ja.description (■ スマートフォンのために, 3.ª viñeta) | 駅の放送は日本語と、英語またはスペイン語。 | 車内放送は日本語と、英語またはスペイン語。 | Lo que suena son anuncios de a bordo (次は／まもなく／ドアが閉まります), no la megafonía de la estación, y el menú lo llama 車内放送 (menu.pa). | 2 |
| `fichas.json` · texts.ja.description (■ スマートフォンのために, 1.ª viñeta) | 横向きでは前面の窓が画面いっぱいに広がります。 | 横向きでは前面展望が画面いっぱいに広がります。 | 前面展望 es el término que usan y buscan los aficionados para la vista por el parabrisas. | 2 |
| `ja.ts` · menu.atmo | 空と季節 — 時刻・季節・天気 | 空と季節：時刻・季節・天気 | La raya larga es puntuación inglesa. Así coincide con hud.atmo y con la norma de puntuación de la cabecera del fichero. | 2 |
| `ja.ts` · menu.timeScale.fast | はやい | 速め | Al lado de ゆっくり／標準, el adjetivo en hiragana suena infantil. 速め sigue el patrón de 厳しめ (schedule.strict). | 2 |
| `ja.ts` · transfer.full | 満員です！ホームに積み残しが出ました | 満員です！　ホームに積み残しが出ました | En japonés, cuando sigue otra frase después de ！ se deja un espacio de ancho completo. | 2 |
| `ja.ts` · stop.missed | {station}：停車できませんでした。次の駅へ向かいます | {station}：通過してしまいました。次の駅へ向かいます | Pasarse una parada se dice 通過してしまった; 停車できませんでした suena a avería del tren. Encaja con skip.title (〜を通過) y conserva {station}. Aviso: hoy showMissedToast no lo llama nadie (código muerto), pero la cadena sigue en el catálogo. | 1 |
| `ja.ts` · skip.stranded | ホームに残された{n}人 | 積み残し{n}人 | 積み残し es el término ferroviario: figura en el vocabulario de la cabecera y ya lo usa transfer.full. Sin espacio, para que quede igual que 降りられなかった{n}人 en el toast compuesto. Conserva {n}. | 1 |
| `ja.ts` · team.diego.note | 各駅のオリジナルメロディーを、1987年製のアップライトピアノで作曲しています。 | 各駅のオリジナル発車メロディーを、1987年製のアップライトピアノで作曲しています。 | La melodía de cada estación es, por antonomasia, el 発車メロディー. Es también el término que usan la ficha y el texto promocional. | 1 |
| `ja.ts` · team.aiko.note | スタジオを立ち上げるまでの3年間、録音機を手に東京じゅうのホームを歩き回りました。 | スタジオを立ち上げるまでの3年間、レコーダーを手に東京じゅうのホームを歩き回りました。 | 録音機 suena anticuado; un 録り鉄 dice レコーダー. Va emparejado con el nuevo cargo. | 1 |
| `ja.ts` · stop.good | 良い停車です | うまく停まりました | Es un calco de «Good stop» y desentona entre 停止位置ぴったり！ y まずまずの停車です. | 1 |
| `ja.ts` · team.sam.note | リリースのたびに、ほかの6人の意見を本当にまとめ上げているのはこの人です。 | リリースのたびに、ほかの6人の意見をなんとかまとめ上げているのは、この人です。 | 本当に es un calco de «actually» y suena raro. なんとか recoge el matiz humorístico del inglés. | 1 |
| `messages.ts` · ja.runtimeBody | 予期しないエラーが発生したため、ゲームを停止しました。再読み込みすると運転に戻れます。 | 予期しないエラーが発生したため、ゲームを中断しました。再読み込みすると運転に戻れます。 | En un juego de trenes, 停止 se lee primero como «el tren se ha detenido». Para una partida interrumpida se dice 中断. | 1 |
| `ja.ts` · hint.rail.wet | レールが濡れていると、強いブレーキでは車輪が滑走します。B4〜B7 はどれも同じ（弱い）効きです。早めにブレーキをかけましょう。250 m の標識から、できれば 65 km/h 以下が目安です。 | レールが濡れていると、強いブレーキでは車輪が滑走します。B4〜B7 はどれも同じ（弱い）効きです。早めにブレーキをかけましょう。250 m の標識を 65 km/h 以下で通過するのが目安です。 | «標識から…以下が目安» no deja claro qué tiene que ir por debajo de 65 ni desde dónde. Se mantiene el espaciado actual del fichero. | 1 |
| `ja.ts` · hint.rail.snow | レールに雪が積もっています。B3 以上はどれも同じ（弱い）効きです。かなり早めにブレーキをかけましょう。250 m の標識から、できれば 55 km/h 以下が目安です。 | レールに雪が積もっています。B3 以上はどれも同じ（弱い）効きです。かなり早めにブレーキをかけましょう。250 m の標識を 55 km/h 以下で通過するのが目安です。 | El mismo motivo que hint.rail.wet. | 1 |
| `ja.ts` · teleport.hint | ホームの300 m手前に、停車した状態で現れます。ダイヤは合わせ直されるので、遅延にはなりません。 | ホームの300 m手前に、停車した状態で現れます。ダイヤは移動先に合わせて補正されるので、遅延扱いにはなりません。 | 合わせ直される es vago. 補正 y 遅延扱い son los términos operativos para «el horario se recalcula y no cuenta como retraso». | 1 |
| `fichas.json` · texts.ja.description (■ 本格的な運転, 3.ª viñeta) | ・速さではなく、なめらかで定時の運転が評価されるダイヤ。 | ・評価されるのは速さではなく、なめらかで正確な定時運転。 | Una ダイヤ no evalúa a nadie (calco de «a timetable that rewards»), y «なめらかで定時の運転» encadena mal el adjetivo con el sustantivo en の. | 1 |
| `fichas.json` · texts.ja.description (■ 時間が流れる世界, 2.ª viñeta) | ・四季と、雨・嵐・雪。 | ・四季と、雨・雷雨・雪。 | En el juego el estado se llama 雷雨 (weather.storm). La ficha tiene que prometer lo que se ve en pantalla con ese mismo nombre. | 1 |
| `fichas.json` · texts.ja.description (cabecera de la 3.ª sección) | ■ スマートフォンのために | ■ スマートフォンで快適に | «〜のために» a secas como titular es traducción de «made for a phone»; スマートフォンで快適に es la fórmula comercial corriente. | 1 |

Además, por coherencia con lo anterior: la ficha en inglés decía «Station announcements» y son anuncios de a bordo; ahora dice «On-board announcements». Y `test/storeListing.test.ts` ya detecta palabras clave repetidas en idiomas que se escriben sin espacios (antes una repetición en japonés pasaba sin verse).

## Propuestas descartadas

- hint.interrupt «ダイヤ上の時間は稼げますが» → «遅れは取り戻せますが» (B): solo lo propone un revisor y cambia el sentido, porque solo hay retraso que recuperar si vas tarde, y el botón también sirve cuando vas en hora.
- Unificar en todo el fichero el espacio entre cifra/unidad y japonés (A): es una norma global que hay que decidir aparte, no un cambio de una sola clave. En hint.rail.* se ha respetado el estilo actual.
- ja.webglTitle con 動作させることができません (C): alarga el título; se prefiere プレイできません (A).
- rain.stormNear «近くで雷» (A) y «真上で雷雨» (B): se elige 近くで雷雨, en el que coinciden dos revisores por cada mitad.
- door.boarding «◀ ドア閉（打切り）» (C) y «◀ 乗降打切り» (B): alargan el botón; se elige el más corto, 乗降打切 (A).
- Subtítulo «運転士になってミニチュア日本を一周» (C): depende de cambiar el nombre y de quitar 運転士 de las palabras clave. Se usa el de B.
- Palabras clave 鉄道ゲーム (A), ゲーム y 3D (C) y 四季 (C): 鉄道ゲーム solapa con 鉄道, y las demás son genéricas. Se priorizan las que tienen más apoyos.
- promotionalText con nueva primera frase y 止め→停め (C): es cuestión de gusto; una lista de sustantivos es aceptable en un texto promocional.
- «朝の低い光» → «朝の低い陽ざし» (C): gusto personal.
- keywords sin シミュレーター/運転士 (C): solo tiene sentido si cambia el nombre (ver decisiones).

## Decisiones que quedan para Rubén

- 戸締 → 戸閉 en el testigo de cabina (una sola cadena en buildScreens). Los tres revisores nativos se inclinan por 戸閉: es lo que se usa en las cabinas actuales de JR y de las privadas, y coincidiría con 戸閉中… del botón. Ninguno lo cuenta como error.
- Nombre en la tienda (C): «ジャパンループ 電車運転» → «ジャパンループ：電車運転シミュレーター» (19/30). El nombre es lo que más pesa en la búsqueda, pero cambia la marca. Si se acepta, conviene quitar シミュレーター de las palabras clave.
- La ficha en inglés dice «Station announcements» y tiene el mismo fallo que el japonés: son anuncios de a bordo. Revisar en/es en la misma pasada.
- Según FICHAS.md, la línea de 車内放送 solo vale si la versión de tienda lleva las voces con licencia. Y «データは一切収集しません» deja de ser cierto si el empaquetado nativo añade analítica.
- Si se quiere una norma única de espaciado entre cifra/unidad y kana en ja.ts (A propone no separar), hay que decidirla para todo el fichero.
