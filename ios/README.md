# Japan Loop en el simulador de iPhone

Esta aplicación de prueba carga la edición de tienda en un `WKWebView` con Web Audio. Funciona sin servidor, red ni bibliotecas externas. El simulador permite comprobar el juego, la interfaz y la pausa. **Para sentir los impactos hace falta un iPhone compatible y una app firmada para ese dispositivo.** El acceso directo de Safari y GitHub Pages funcionan fuera de esta aplicación.

## Compilar

Usa un Mac con Xcode y las dependencias del juego instaladas. Desde la raíz del proyecto ejecuta lo siguiente.

```sh
npm run build:store
app=$(ios/build-simulator.sh)
printf '%s\n' "$app"
```

El guion compila con `xcrun`, sin seleccionar equipo ni certificado. Copia `dist-store/` dentro de una aplicación nueva en `/private/tmp`. Vuelve a ejecutar ambas órdenes si cambias el juego. El destino técnico de esta prueba es iOS Simulator 16 o posterior. El mínimo para la tienda sigue pendiente de pruebas físicas.

Con un simulador de iPhone ya abierto, estos comandos instalan y arrancan la copia de prueba. Si hay varios abiertos, sustituye `booted` por el identificador de uno.

```sh
xcrun simctl install booted "$app"
xcrun simctl launch booted local.japanloop.ride
```

## Comprobaciones

1. Arranca sin conexión, entra en cabina y comprueba el sonido y los dos sentidos de giro de pantalla.
2. Pon la app en segundo plano mientras avanzas. Al volver debe seguir en pausa hasta que reanudes.
3. Abre la política de privacidad desde Acerca de. El enlace de vuelta conserva la partida. Las direcciones externas aparecen como texto seleccionable para copiar. El visor sigue bloqueando la navegación externa.
4. En un iPhone con soporte háptico, comprueba los dos golpes en cada junta, la palanca, las puertas y la frenada de emergencia. Desactiva la vibración en pausa y comprueba que cesan todos los golpes sin perder sonido ni balanceo.

## Integración

`LocalGame.swift` sirve únicamente recursos empaquetados del juego mediante un catálogo local. `RideHaptics.swift` registra `window.webkit.messageHandlers.japanLoopHaptics` solo cuando [Core Haptics confirma la capacidad del dispositivo](https://developer.apple.com/documentation/corehaptics/chhapticdevicecapability/supportshaptics). En el simulador es normal que falte el ajuste.

El juego envía `postMessage({kind, intensity})`, con intensidad de 0 a 1. Los eventos `rail`, `notch`, `doors` y `emergency` producen impulsos breves de Core Haptics con distinta nitidez. UIKit cubre el arranque del motor háptico y las interrupciones. El primer bogie encuentra una junta a un cuarto de carril de la salida de Nagoya. Cada eje dispara a la vez el sonido y el golpe, de modo que `stop` no deja una secuencia pendiente. Solo se aceptan mensajes de la página principal local mientras la escena está activa.

Para una prueba posterior en dispositivo, el destino de Xcode debe incluir los tres archivos Swift y la carpeta de recursos `Web/` con el contenido de `dist-store/`. Usa el delegado de escena del módulo correspondiente y un identificador de desarrollo propio. El guion de este directorio solo genera binarios de simulador.

## Game Center opcional · 0.3.8

El pasaporte incluye la marca local de precisión en todas las ediciones. Al reunir los 47 sellos también muestra cuántos son perfectos. En el simulador habitual, la web y JL Háptica no se registra el puente a GameKit. La prueba de fluidez nunca participa en la clasificación.

En la edición habilitada, abrir el pasaporte muestra los logros locales y la mejor marca. El botón **Game Center** abre el panel de Apple. **Compartir resultados** solicita confirmación nativa con el alias de la cuenta activa. Al aceptar se envían los logros completados en este dispositivo y la mejor marca elegible, incluidos los resultados locales anteriores. No se envían sellos individuales, preferencias, recorridos ni informes de rendimiento. La cuenta y el alias permanecen en la interfaz nativa. El juego no mantiene una cola de reintentos entre cuentas.

La clasificación suma los errores absolutos de frenada en JL02 Himeji, JL03 Susukino y JL04 Nishiki. La marca se redondea una vez, al final, a centímetros del juego. Para participar hay que iniciar el servicio en JL01 Nagoya con horario normal y carril seco y llegar puntual a las tres paradas, según la tolerancia de seis segundos de la simulación. Cambiar la dificultad, circular sobre vía mojada o nevada, saltarse una parada o usar un salto de pruebas invalida el intento. Los logros del pasaporte siguen sus propias reglas.

### Configuración del destino habilitado

1. Crear un destino de desarrollo independiente con un identificador de app propio. Añadir la [capacidad Game Center en Xcode](https://developer.apple.com/documentation/gamekit/initializing-and-configuring-game-center) y usar un perfil que la incluya. Mantener sin cambios el destino habitual de JL Háptica.
2. Incluir `LoopGameCenter.swift` junto a los tres archivos de la app y definir `JAPAN_LOOP_GAME_CENTER` en **Active Compilation Conditions** exclusivamente para este destino. Empaquetar el contenido de `dist-store/` en `Web/`.
3. Configurar estos seis componentes en el paquete GameKit del destino. Los identificadores son ejemplos locales sin registrar. El puente rechaza el prefijo `example.`, los identificadores vacíos o duplicados y la aplicación local del simulador.

| Clave del diccionario | Identificador de ejemplo | Objetivo |
| --- | --- | --- |
| service3 | example.japanloop.service3 | Primer servicio, tres paradas seguidas desde Nagoya |
| service5 | example.japanloop.service5 | Maquinista en prácticas, cinco paradas seguidas |
| service10 | example.japanloop.service10 | Maquinista veterano, diez paradas seguidas |
| collector | example.japanloop.collector | Japón en el bolsillo, los 47 sellos en una o más partidas |
| perfect | example.japanloop.perfect | Precisión japonesa, 47 sellos perfectos |
| precision | example.japanloop.precision.v1 | Precisión Nagoya–Nishiki, clasificación clásica ascendente por mejor resultado, entero de 0 a 7800 cm |

4. En el Info.plist de ese destino, crear el diccionario `JapanLoopGameCenter` con las seis claves y sus identificadores reales de tipo String. Añadir la entrada `bundleID` con el valor `$(PRODUCT_BUNDLE_IDENTIFIER)`. Configurar el formato, localizaciones y límites según [las propiedades de la clasificación](https://developer.apple.com/help/app-store-connect/reference/game-center/leaderboards/).
5. Tras firmar, ejecutar `sh ios/verify-game-center.sh /ruta/JapanLoop.app` antes de distribuir la variante. Verifica la firma, el permiso `com.apple.developer.game-center` y la coherencia local de los identificadores. No comprueba su alta en Apple. [Diagnóstico de permisos de Apple](https://developer.apple.com/documentation/bundleresources/diagnosing-issues-with-entitlements).
6. Para una prueba aislada en dispositivo, utilizar el paquete GameKit local y **Debug → GameKit → Manage Game Progress** en Xcode. Antes de distribuir, verificar la [configuración en App Store Connect](https://developer.apple.com/help/app-store-connect/configure-game-center/overview-of-game-center), las fichas y la información de privacidad. [Game Center y la privacidad](https://www.apple.com/legal/privacy/data/es/game-center/).

### Comprobaciones en iPhone

- Arranque, apertura del pasaporte y conducción sin diálogos automáticos.
- Cancelar el inicio de sesión, perder la conexión y volver a abrir el libro. Deben conservarse los sellos. El botón de compartir solo está disponible con resultados.
- Probar la confirmación y cancelarla. Cambiar de cuenta antes de confirmar y comprobar que el envío se detiene. Volver a compartir requiere una confirmación nueva.
- En el entorno local de GameKit, probar las cinco metas, la suma de errores por ambos lados de la marca y la conservación del menor resultado. Repetir una entrega parcial no debe degradar logros ni marcas.
- Verificar que la hoja de privacidad no recibe el puente de juego y que el informe de fluidez nunca se envía al sistema de clasificación.
