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
- **Collections** — unter den Filtern liegt die Collection-Leiste: *Alle Sounds*,
  deine eigenen Collections (mit Anzahl) und *Ohne Collection*. Über
  **+ Collection** oder **⋯ → Collections verwalten** legst du neue an,
  benennst sie im Feld direkt um und löschst sie wieder. Beim Löschen bleiben
  die Sounds erhalten und rutschen nach *Ohne Collection*.
- **Sound hinzufügen** — Foto wählen (Kamera oder Mediathek). Danach öffnet sich
  der **Bildausschnitt**: ziehen zum Verschieben, zwei Finger zum Zoomen,
  Seitenverhältnis 16:10 / 1:1 / 4:3 / Hoch 2:3, Zoomregler für feine Korrektur,
  „Zurücksetzen“ setzt zurück. Erst der Ausschnitt wird gespeichert und
  ausgewertet. Die Texterkennung liest die **größte freistehende Zahl** im Bild
  als Preset-Nummer und den Synth-Namen aus dem Text (jederzeit korrigierbar).
  Zahlen, die an einem Modellnamen kleben (PROPHET-6, JUNO-106), werden bewusst
  ignoriert. Danach Dropbox-Link und Collection wählen, speichern.
- **Ausschnitt ändern** — in der Detailansicht unten rechts im Foto
  (✂ Ausschnitt), ohne das Bild neu hochzuladen. Foto antippen ersetzt es.
- **Eintrag antippen** — Detailansicht. Alles direkt editierbar, wird automatisch
  gespeichert. Foto antippen = Foto austauschen. „Nach oben / unten“ sortiert
  manuell, „Sound löschen“ entfernt den Eintrag.
- **Schließen** — oben rechts der orange **Fertig**-Button (bleibt beim Scrollen
  sichtbar), alternativ nach unten wischen, auf den grauen Griff tippen oder
  neben das Sheet tippen.
- **⋯ Menü** — Tutorial, Collections, Sicherungen, Backup exportieren/importieren,
  Zwischenablage-Import, Sprache, Speicherbelegung.

## Dropbox-Links

Es muss ein **Datei-Link** sein (Rechtsklick/Teilensymbol auf der Datei →
„Link kopieren“), kein Ordner-Link. Die App wandelt
`www.dropbox.com/…?dl=0` automatisch in einen abspielbaren Direkt-Link
(`dl.dropboxusercontent.com/…?dl=1`) um. Klappt die Wiedergabe trotzdem nicht,
zeigt die Karte „in Dropbox öffnen“ als Ausweg.

## Teilen per Link

1. **⋯ → Patches teilen**
2. Auswahl: **Alle Sounds**, eine **Collection** oder ein bestimmter **Synthesizer**
3. Optional **Fotos mitsenden** (macht den Link groß — nur bei wenigen Sounds sinnvoll)
4. **Link erzeugen** → kopieren oder direkt über das iOS-Teilen-Menü verschicken

Der Link steckt komplett in der Adresse (`#g=…`, deflate-komprimiert) — es gibt
keinen Server, niemand kann mitlesen, und der Link verfällt nicht. Preset-Namen,
Nummern, Audio-Links, Notizen und Collection-Zuordnung sind immer enthalten.

**Empfänger:** Link öffnen → **Gast-Ansicht** erscheint mit allen Patches
(anhörbar, nichts wird ungefragt gespeichert) → auswählen → „Übernehmen".
Collections mit gleichem Namen werden zusammengeführt, sonst neu angelegt.

Wichtig: Home-Screen-App und Safari haben auf iOS getrennte Speicher. Der
Empfänger sollte den Link in derselben Ansicht öffnen, in der er Patchbook
nutzt — sonst landet der Import im jeweils anderen Speicher.

## Automatische Sicherungen

- Nach **jeder Änderung** legt Patchbook nach ~4 Sekunden einen Stand an,
  zusätzlich prüft es **jede Minute**, ob sich etwas geändert hat.
- Die letzten **3 Stände** bleiben in der App (⋯ → Automatische Sicherungen),
  jederzeit mit „Laden" wiederherstellbar. Vor dem Wiederherstellen wird der
  aktuelle Stand erneut gesichert, ein Fehlgriff ist also umkehrbar.
- Zusätzlich weiterhin: **⋯ → Backup exportieren** als .json-Datei (für Geräte-
  wechsel oder ein zweites iPhone).

## Updates

Der Service Worker arbeitet **network-first**: HTML, CSS und JS kommen bei jedem
Start frisch aus dem Netz, der Cache ist nur die Offline-Reserve. Nach einem
Deploy ist die neue Version beim nächsten Öffnen aktiv — ohne Zutun, ohne
Cache-Löschen. Die installierte Version steht unter ⋯ → Version.

## Daten & Updates

- Alle Einträge liegen in IndexedDB (`patchbook` → Store `sounds`, Collections in
  `collections`), Bilder als komprimierte JPEG-DataURLs (~150–400 KB pro Foto).
- Speichername und Schema bleiben bei Updates gleich: **Code austauschen löscht
  keine Daten.** Neue Datenbank-Versionen legen nur fehlende Stores an, alte
  Inhalte bleiben unangetastet (getestet von Version 1 auf 2).
- Zusätzlich `navigator.storage.persist()` beim Start, damit iOS den Speicher
  nicht aufräumt.
- Sicherheitsnetz: **⋯ → Backup exportieren** (eine .json mit allen Bildern).
  Import führt zusammen statt zu überschreiben.

## Grenzen

- Die Audio-Wiedergabe braucht eine Internetverbindung (Dropbox-Streaming);
  offline sind nur die Metadaten und Bilder verfügbar.
- Sehr große WAV-Dateien in Dropbox streamen langsam — mp3/m4a (~128–320 kbps)
  ist die bessere Wahl.
