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
3. Abre la política de privacidad desde Acerca de. El enlace de vuelta conserva la partida. Los enlaces externos quedan bloqueados.
4. En un iPhone con soporte háptico, comprueba los dos golpes en cada junta, la palanca, las puertas y la frenada de emergencia. Desactiva la vibración en pausa y comprueba que cesan todos los golpes sin perder sonido ni balanceo.

## Integración

`LocalGame.swift` sirve únicamente recursos empaquetados del juego mediante un catálogo local. `RideHaptics.swift` registra `window.webkit.messageHandlers.japanLoopHaptics` solo cuando [Core Haptics confirma la capacidad del dispositivo](https://developer.apple.com/documentation/corehaptics/chhapticdevicecapability/supportshaptics). En el simulador es normal que falte el ajuste.

El juego envía `postMessage({kind, intensity})`, con intensidad de 0 a 1. Los eventos `rail`, `notch`, `doors` y `emergency` producen impulsos breves de Core Haptics con distinta nitidez. UIKit cubre el arranque del motor háptico y las interrupciones. El primer bogie encuentra una junta a un cuarto de carril de la salida de Nagoya. Cada eje dispara a la vez el sonido y el golpe, de modo que `stop` no deja una secuencia pendiente. Solo se aceptan mensajes de la página principal local mientras la escena está activa.

Para una prueba posterior en dispositivo, el destino de Xcode debe incluir los tres archivos Swift y la carpeta de recursos `Web/` con el contenido de `dist-store/`. Usa el delegado de escena del módulo correspondiente y un identificador de desarrollo propio. El guion de este directorio solo genera binarios de simulador.
