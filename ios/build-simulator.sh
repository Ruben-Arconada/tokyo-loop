#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
if [ ! -f dist-store/index.html ] || [ -e dist-store/sw.js ] || [ -e dist-store/audio/pa ] ||
   [ -n "$(find dist-store -type l -print -quit)" ]; then
    echo "Hace falta una copia local válida. Ejecuta npm run build:store" >&2
    exit 1
fi

out=$(mktemp -d /private/tmp/japan-loop-sim.XXXXXXXX)
app="$out/JapanLoopSim.app"
mkdir "$app"
sdk=$(xcrun --sdk iphonesimulator --show-sdk-path)
xcrun --sdk iphonesimulator swiftc -sdk "$sdk" -target "$(uname -m)-apple-ios16.0-simulator" \
    -module-cache-path "$out/cache" -module-name JapanLoopSim -parse-as-library \
    ios/JapanLoop.swift ios/LocalGame.swift ios/RideHaptics.swift -o "$app/JapanLoopSim"
cp ios/Info.plist "$app/Info.plist"
cp dist-store/icons/apple-touch-icon.png "$app/AppIcon60x60@3x.png"
cp -R dist-store "$app/Web"
printf '%s\n' "$app"
