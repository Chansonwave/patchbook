# Patchbook — Preset-Library für Hardware-Synthesizer

Web-App (PWA) für iPhone. Foto vom Synth + Preset-Nummer + Dropbox-Audio an einem Ort.
Alles liegt lokal auf dem Gerät (IndexedDB) — kein Account, kein Server, keine Cloud.

## Dateien

```
index.html            Oberfläche
app.css               Design
app.js                gesamte Logik (Storage, Player, OCR, Backup)
manifest.webmanifest  PWA-Manifest (Home-Screen-Name, Icon, Standalone)
sw.js                 Service Worker (Offline-Hülle)
icons/                App-Icons
```

## Aufs iPhone bringen

1. Ordner auf einen HTTPS-Server legen (GitHub Pages, Netlify, Vercel, eigener Webspace).
   HTTPS ist wichtig: nur dann wird die App im Standalone-Modus gestartet und offline gecacht.
2. URL in **Safari** öffnen (nicht Chrome).
3. Teilen-Symbol → **Zum Home-Bildschirm** → Hinzufügen.
4. Ab jetzt startet Patchbook wie eine native App, ohne Safari-Leiste.

Für einen schnellen Test im WLAN reicht auch:

```bash
cd patchbook && python3 -m http.server 8765
# im iPhone-Safari: http://<Mac-IP>:8765
```
(Über http gibt es keinen Offline-Cache, die Daten liegen aber trotzdem lokal.)

## Bedienung

- **My Sounds** — alle Einträge. Suche, Filter (Alle / Favoriten / Mit Audio),
  Sortierung (Manuell, Neueste, Name, Synth, Preset-Nr.).
  Play-Button in der Karte spielt die angehängte Aufnahme.
- **Sound hinzufügen** — Foto wählen (Kamera oder Mediathek). Die Texterkennung
  liest Preset-Nummer und Synth-Modell aus dem Bild und füllt die Felder vor
  (jederzeit korrigierbar). Dropbox-Link einfügen, speichern.
- **Eintrag antippen** — Detailansicht. Alles direkt editierbar, wird automatisch
  gespeichert. Foto antippen = Foto austauschen. „Nach oben / unten“ sortiert
  manuell, „Sound löschen“ entfernt den Eintrag.
- **⋯ Menü** — Backup exportieren/importieren, Auto-Texterkennung an/aus,
  Speicherbelegung.

## Dropbox-Links

Es muss ein **Datei-Link** sein (Rechtsklick/Teilensymbol auf der Datei →
„Link kopieren“), kein Ordner-Link. Die App wandelt
`www.dropbox.com/…?dl=0` automatisch in einen abspielbaren Direkt-Link
(`dl.dropboxusercontent.com/…?dl=1`) um. Klappt die Wiedergabe trotzdem nicht,
zeigt die Karte „in Dropbox öffnen“ als Ausweg.

## Daten & Updates

- Alle Einträge liegen in IndexedDB (`patchbook` → Store `sounds`), Bilder als
  komprimierte JPEG-DataURLs (~150–400 KB pro Foto).
- Speichername und Schema bleiben bei Updates gleich: **Code austauschen löscht
  keine Daten.** Bei Bedarf nur Stores ergänzen, nie entfernen.
- Zusätzlich `navigator.storage.persist()` beim Start, damit iOS den Speicher
  nicht aufräumt.
- Sicherheitsnetz: **⋯ → Backup exportieren** (eine .json mit allen Bildern).
  Import führt zusammen statt zu überschreiben.

## Grenzen

- Die Audio-Wiedergabe braucht eine Internetverbindung (Dropbox-Streaming);
  offline sind nur die Metadaten und Bilder verfügbar.
- Sehr große WAV-Dateien in Dropbox streamen langsam — mp3/m4a (~128–320 kbps)
  ist die bessere Wahl.
