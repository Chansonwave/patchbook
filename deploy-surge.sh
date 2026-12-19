#!/bin/bash
# Patchbook auf surge.sh veröffentlichen  →  https://patchbook.surge.sh
#
# Erstes Mal: dieses Skript im Terminal ausführen. surge fragt dann nach
# E-Mail + Passwort und legt damit automatisch einen kostenlosen Account an.
# Danach ist der Rechner eingeloggt und jeder weitere Deploy läuft ohne
# Nachfrage durch.
set -e
cd "$(dirname "$0")"

SURGE_BIN="$(command -v surge || echo "$HOME/.hermes/tools/node-26.12.1-darwin-arm64/bin/surge")"
if [ ! -x "$SURGE_BIN" ]; then
  echo "surge CLI nicht gefunden — bitte einmalig: npm install -g surge"
  exit 1
fi

# Build-Kontrolle: die drei Kernfiles müssen da sein
for f in index.html app.js app.css; do
  [ -f "$f" ] || { echo "Fehlende Datei: $f"; exit 1; }
done
node --check app.js >/dev/null || { echo "JS-Syntaxfehler"; exit 1; }

echo "→ Deploye $(pwd) nach https://patchbook.surge.sh"
"$SURGE_BIN" . patchbook.surge.sh
