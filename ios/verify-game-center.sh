#!/bin/sh
# Read-only post-archive check for a deliberately enabled Game Center target.
# Never add this capability to the local JL Háptica build.
set -eu
[ "$#" -eq 1 ] && [ -f "$1/Info.plist" ] || {
    echo 'Uso: sh ios/verify-game-center.sh /ruta/JapanLoop.app' >&2
    exit 2
}
app=$1
/usr/bin/codesign --verify --strict "$app"
/usr/bin/codesign --display --entitlements - --xml "$app" 2>/dev/null |
    /usr/bin/python3 -c '
import plistlib, sys

def require(condition, reason):
    if not condition:
        raise SystemExit(reason)

try:
    signature = plistlib.loads(sys.stdin.buffer.read())
except plistlib.InvalidFileException:
    raise SystemExit("No se pudieron leer los permisos de firma")
require(signature.get("com.apple.developer.game-center") is True, "Falta el permiso firmado de Game Center")
with open(sys.argv[1], "rb") as file:
    info = plistlib.load(file)
bundle = info["CFBundleIdentifier"]
require(bundle and bundle != "local.japanloop.ride" and signature.get("application-identifier", "").endswith("." + bundle), "Identificador de firma incorrecto")
config = info.get("JapanLoopGameCenter", {})
require(config.get("bundleID") == bundle, "La configuración no corresponde a esta app")
ids = [config.get(key) for key in ("service3", "service5", "service10", "collector", "perfect", "precision")]
require(all(isinstance(value, str) and value and not value.startswith("example.") and "$" not in value for value in ids), "Faltan identificadores de Game Center")
require(len(set(ids)) == 6, "Identificadores repetidos")
print("Verificada la firma con Game Center y los seis identificadores locales")
' "$app/Info.plist"
