/* ============================================================
   PATCHBOOK — App-Logik
   Speicher: IndexedDB (DB "patchbook", Store "sounds")
   Prinzip: Jede Änderung wird sofort geschrieben → kein Verlust,
   auch nach App-Update (Storage-Name bleibt stabil).
   ============================================================ */
(function () {
  'use strict';

  const APP_VERSION = '1.7.4';
  const DB_NAME = 'patchbook';
  const DB_VER = 3;
  const STORE = 'sounds';
  const C_STORE = 'collections';
  const BK_STORE = 'backups';
  const LS = { sort: 'pb.sort' };

  /* ---------- kleine Helfer ---------- */
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => 's_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const now = () => Date.now();
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

  function fmtTime(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return m + ':' + String(s).padStart(2, '0');
  }

  let toastTimer = null;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = tx(msg);
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  /* ============================================================
     0. SPRACHE (DE / EN)
     ============================================================ */
  const I18N = {
    de: {
      'aria.search': 'Suchen', 'aria.menu': 'Menü', 'aria.sort': 'Sortierung',
      'ph.search': 'Name, Synth, Preset-Nr. …',
      'filter.all': 'Alle', 'filter.fav': 'Favoriten', 'filter.audio': 'Mit Audio',
      'sort.manual': 'Manuell', 'sort.new': 'Neueste', 'sort.name': 'Name A–Z', 'sort.synth': 'Synth A–Z', 'sort.preset': 'Preset-Nr.',
      'empty.title': 'Noch keine Sounds',
      'empty.text': 'Tippe unten auf <strong>Sound hinzufügen</strong>, lade ein Foto deines Synths hoch und halte Preset-Nummer + Audio-Link fest.',
      'empty.cta': 'Ersten Sound anlegen',
      'add.title': 'Sound hinzufügen', 'add.sub': 'Foto, Preset-Nummer und Audio-Link.',
      'photo.title': 'Foto vom Synth', 'photo.sub': 'aus Kamera oder Mediathek', 'photo.change': 'ändern',
      'lbl.name': 'Name', 'lbl.nameHint': 'frei benennbar', 'lbl.synth': 'Synthesizer', 'lbl.preset': 'Preset-Nr.',
      'lbl.collection': 'Collection', 'lbl.optional': 'optional', 'col.none': 'Keine',
      'lbl.audio': 'Audio-Link', 'lbl.audioHint': 'Dropbox oder Google Drive',
      'hint.audio': 'Teile-Link einfügen – wird automatisch abspielbar gemacht.',
      'ph.name': 'z. B. „Warm Brass Pad“', 'ph.notes': 'Bank, Effekt, Einsatz …',
      'lbl.notes': 'Notiz', 'fav.mark': 'Als Favorit markieren',
      'btn.save': 'Speichern', 'btn.clear': 'Felder leeren', 'btn.close': 'Schließen', 'btn.done': 'Fertig',
      'note.autosave': 'Alles wird automatisch lokal gespeichert.',
      'tab.library': 'My Sounds', 'tab.add': 'Sound hinzufügen',
      'menu.collections': 'Collections verwalten', 'menu.collectionsSub': 'anlegen, umbenennen, löschen',
      'menu.share': 'Patches teilen', 'menu.shareSub': 'Link erzeugen — für alle, eine Collection oder einen Synth',
      'menu.backups': 'Automatische Sicherungen', 'menu.backupsSub': 'Letzte Sicherung …',
      'menu.export': 'Backup exportieren', 'menu.exportSub': 'alle Sounds + Bilder als .json',
      'menu.clipOut': 'Backup in Zwischenablage', 'menu.clipOutSub': 'für den Wechsel zwischen Safari und Home-Screen-App',
      'menu.import': 'Backup importieren', 'menu.importSub': 'Zusammenführen mit bestehender Library',
      'menu.clipIn': 'Aus Zwischenablage importieren', 'menu.clipInSub': 'Backup oder geteilten Link einfügen',
      'menu.lang': 'Sprache', 'menu.langSub': 'Language of the app',
      'menu.storage': 'Speicher', 'menu.version': 'Version',
      'col.title': 'Collections', 'col.newPh': 'Neue Collection …', 'col.create': 'Anlegen',
      'crop.title': 'Bildausschnitt', 'crop.apply': 'Übernehmen',
      'crop.hint': 'Ziehen zum Verschieben · zwei Finger zum Zoomen',
      'crop.portrait': 'Hoch 2:3', 'crop.reset': 'Zurücksetzen', 'crop.cancel': 'Abbrechen',
      'bk.title': 'Sicherungen',
      'bk.sub': 'Patchbook sichert automatisch nach jeder Änderung (kurz verzögert) und prüft zusätzlich jede Minute. Die letzten 3 Stände bleiben erhalten.',
      'bk.clear': 'Alle Sicherungen löschen',
      'share.title': 'Teilen', 'share.sub': 'Was soll in den Link? Preset-Namen, Nummern, Audio-Links und Collections sind immer dabei.',
      'share.photos': 'Fotos mitsenden', 'share.photosSub': 'macht den Link deutlich größer',
      'share.make': 'Link erzeugen', 'share.copy': 'Kopieren', 'share.send': 'Teilen',
      'guest.title': 'Geteilt', 
      'empty.where': 'Wo sind meine gespeicherten Sounds?',
      'help.title': 'Speicher',
      'help.q': 'Wo sind meine gespeicherten Sounds?',
      'help.p1': 'iOS gibt der Home-Screen-App und Safari getrennte Speicher. Beide haben also ihre eigene Bibliothek — nichts ist verloren, es liegt nur getrennt.',
      'help.p2': 'Du holst deine Sounds so herüber: in der Ansicht, wo sie liegen, ⋯ → Backup in Zwischenablage. Danach hier: ⋯ → Aus Zwischenablage importieren.',
      'help.copyOut': 'Backup kopieren', 'help.clipIn': 'Aus Zwischenablage holen',
      'help.note': 'Tipp: Am einfachsten dauerhaft nur in einer der beiden Ansichten arbeiten.',
      'menu.tut': 'Tutorial', 'menu.tutSub': '',
      'tut.prev': 'Zurück', 'tut.next': 'Weiter', 'tut.skip': 'Überspringen', 'tut.start': "Los geht's",
      'tut.1t': '1 · In Safari öffnen',
      'tut.1b': 'Ruf patchbook.surge.sh in Safari auf — nicht in Chrome. Nur Safari kann Websites zum Home-Bildschirm hinzufügen.',
      'tut.2t': '2 · Teilen-Menü öffnen',
      'tut.2b': 'Tippe unten rechts auf die drei Punkte und dann auf „Teilen“.',
      'tut.3t': '3 · Zum Home-Bildschirm',
      'tut.3b': 'Im Teilen-Menü nach unten scrollen und „Zum Home-Bildschirm“ wählen (untere Reihe, zweites Symbol).',
      'tut.4t': '4 · Hinzufügen',
      'tut.4b': 'Lass „Als Web-App öffnen“ eingeschaltet — dann startet Patchbook ohne Safari-Leiste. Danach oben rechts auf „Hinzufügen“.',
      'tut.5t': '5 · Fertig',
      'tut.5b': 'Das Icon liegt auf deinem Home-Screen. Deine Patches bleiben lokal auf dem Gerät gespeichert.',
      'save': 'Speichern', 'saved': 'Gespeichert'
    },
    en: {
      'aria.search': 'Search', 'aria.menu': 'Menu', 'aria.sort': 'Sort order',
      'ph.search': 'Name, synth, preset no. …',
      'filter.all': 'All', 'filter.fav': 'Favourites', 'filter.audio': 'With audio',
      'sort.manual': 'Manual', 'sort.new': 'Newest', 'sort.name': 'Name A–Z', 'sort.synth': 'Synth A–Z', 'sort.preset': 'Preset no.',
      'empty.title': 'No sounds yet',
      'empty.text': 'Tap <strong>Add sound</strong> below, upload a photo of your synth and keep the preset number + audio link.',
      'empty.cta': 'Create first sound',
      'add.title': 'Add sound', 'add.sub': 'Photo, preset number and audio link.',
      'photo.title': 'Photo of the synth', 'photo.sub': 'camera or library', 'photo.change': 'change',
      'lbl.name': 'Name', 'lbl.nameHint': 'free choice', 'lbl.synth': 'Synthesizer', 'lbl.preset': 'Preset no.',
      'lbl.collection': 'Collection', 'lbl.optional': 'optional', 'col.none': 'None',
      'lbl.audio': 'Audio link', 'lbl.audioHint': 'Dropbox or Google Drive',
      'hint.audio': 'Paste a share link — it is made playable automatically.',
      'ph.name': 'e.g. “Warm Brass Pad”', 'ph.notes': 'Bank, effect, use case …',
      'lbl.notes': 'Note', 'fav.mark': 'Mark as favourite',
      'btn.save': 'Save', 'btn.clear': 'Clear fields', 'btn.close': 'Close', 'btn.done': 'Done',
      'note.autosave': 'Everything is saved locally and automatically.',
      'tab.library': 'My Sounds', 'tab.add': 'Add sound',
      'menu.collections': 'Manage collections', 'menu.collectionsSub': 'create, rename, delete',
      'menu.share': 'Share patches', 'menu.shareSub': 'create a link — all, one collection or one synth',
      'menu.backups': 'Automatic backups', 'menu.backupsSub': 'Last backup …',
      'menu.export': 'Export backup', 'menu.exportSub': 'all sounds + photos as .json',
      'menu.clipOut': 'Backup to clipboard', 'menu.clipOutSub': 'for moving between Safari and the home-screen app',
      'menu.import': 'Import backup', 'menu.importSub': 'merge into the existing library',
      'menu.clipIn': 'Import from clipboard', 'menu.clipInSub': 'paste a backup or a shared link',
      'menu.lang': 'Language', 'menu.langSub': 'Sprache der App',
      'menu.storage': 'Storage', 'menu.version': 'Version',
      'col.title': 'Collections', 'col.newPh': 'New collection …', 'col.create': 'Create',
      'crop.title': 'Crop image', 'crop.apply': 'Apply',
      'crop.hint': 'Drag to move · pinch to zoom',
      'crop.portrait': 'Portrait 2:3', 'crop.reset': 'Reset', 'crop.cancel': 'Cancel',
      'bk.title': 'Backups',
      'bk.sub': 'Patchbook saves automatically after every change (slightly delayed) and also checks once a minute. The last 3 states are kept.',
      'bk.clear': 'Delete all backups',
      'share.title': 'Share', 'share.sub': 'What goes into the link? Preset names, numbers, audio links and collections are always included.',
      'share.photos': 'Include photos', 'share.photosSub': 'makes the link much bigger',
      'share.make': 'Create link', 'share.copy': 'Copy', 'share.send': 'Share',
      'guest.title': 'Shared', 
      'empty.where': 'Where are my saved sounds?',
      'help.title': 'Storage',
      'help.q': 'Where are my saved sounds?',
      'help.p1': 'iOS gives the home-screen app and Safari separate storage. Both have their own library — nothing is lost, it is just stored apart.',
      'help.p2': 'To bring your sounds over: in the view that has them, ⋯ → Backup to clipboard. Then here: ⋯ → Import from clipboard.',
      'help.copyOut': 'Copy backup', 'help.clipIn': 'Import from clipboard',
      'help.note': 'Tip: the simplest is to keep working in just one of the two views.',
      'menu.tut': 'Tutorial', 'menu.tutSub': '',
      'tut.prev': 'Back', 'tut.next': 'Next', 'tut.skip': 'Skip', 'tut.start': "Let's go",
      'tut.1t': '1 · Open in Safari',
      'tut.1b': 'Open patchbook.surge.sh in Safari — not Chrome. Only Safari can add websites to the home screen.',
      'tut.2t': '2 · Open the share menu',
      'tut.2b': 'Tap the three dots at the bottom right, then tap “Share”.',
      'tut.3t': '3 · Add to Home Screen',
      'tut.3b': 'Scroll down in the share sheet and choose “Add to Home Screen” (bottom row, second icon).',
      'tut.4t': '4 · Add',
      'tut.4b': 'Keep “Open as Web App” switched on — then Patchbook starts without the Safari bar. Then tap “Add” at the top right.',
      'tut.5t': '5 · Done',
      'tut.5b': 'The icon is on your home screen now. Your patches stay stored locally on the device.',
      'save': 'Save', 'saved': 'Saved'
    }
  };

  /* Deutsche Texte im Code → Englisch (für Toasts, Dialoge, Listen) */
  const PHRASES = {
    'Mit Mikrofon aufnehmen': 'Record with microphone',
    'Neu aufnehmen': 'Record again',
    'Aufnahme verwerfen': 'Discard recording',
    'Stop': 'Stop',
    'Aufnahme bereit': 'Recording ready',
    'Aufnahme gespeichert': 'Recording saved',
    'Aufnahme entfernt': 'Recording removed',
    'Eigene Aufnahme': 'Own recording',
    'Kein Zugriff aufs Mikrofon': 'No access to the microphone',
    'Mikrofon nicht verfügbar': 'Microphone not available',
    'Aufnahme nicht möglich': 'Recording not possible',
    'Nichts aufgenommen': 'Nothing recorded',
    'Kein Audio hinterlegt': 'No audio saved',
    'Kein Audio-Link hinterlegt': 'No audio link saved',
    'Kein Audio-Link': 'No audio link',
    'Das ist ein Ordner-Link — bitte Datei-Link nutzen': 'That is a folder link — please use a file link',
    'Audio nicht abspielbar — Link prüfen oder in Dropbox öffnen': 'Audio cannot be played — check the link',
    'Teile-Link einfügen – wird automatisch abspielbar gemacht.': 'Paste a share link — it is made playable automatically.',
    'Das ist ein Ordner-Link. Öffne die Datei in Dropbox und nutze „Link kopieren“.': 'That is a folder link. Open the file and use “Copy link”.',
    'Dropbox erkannt – wird beim Abspielen auf Direkt-Link umgestellt.': 'Dropbox detected — converted to a direct link on playback.',
    'Google Drive erkannt – wird beim Abspielen auf Direkt-Link umgestellt.': 'Google Drive detected — converted to a direct link on playback.',
    'Direkter Audio-Link (mp3/m4a/wav).': 'Direct audio link (mp3/m4a/wav).',
    'Direkter Audio-Link.': 'Direct audio link.',
    'Leer lassen, wenn keine Aufnahme existiert.': 'Leave empty if there is no recording.',
    'Ordner-Link – nicht abspielbar. Bitte Datei-Link nutzen.': 'Folder link — not playable. Please use a file link.',
    'Felder geleert': 'Fields cleared',
    'Bitte mindestens Name, Synth oder Preset-Nr. angeben': 'Please enter at least a name, synth or preset no.',
    'Gespeichert': 'Saved',
    'Speichern fehlgeschlagen': 'Saving failed',
    'Foto aktualisiert': 'Photo updated',
    'Collection geändert': 'Collection changed',
    'Aus Collection entfernt': 'Removed from collection',
    'Gelöscht': 'Deleted',
    'Ende erreicht': 'Already at the end',
    'Nach oben verschoben': 'Moved up',
    'Nach unten verschoben': 'Moved down',
    'Bild nicht lesbar': 'Image cannot be read',
    'Zuschneiden fehlgeschlagen': 'Cropping failed',
    'Sicherung unlesbar': 'Backup cannot be read',
    'Stand wiederhergestellt': 'State restored',
    'Alle Sicherungen löschen?': 'Delete all backups?',
    'Sicherungen gelöscht': 'Backups deleted',
    'Link kopiert': 'Link copied',
    'Kopieren nicht möglich — Text manuell markieren': 'Cannot copy — select the text manually',
    'Nichts ausgewählt': 'Nothing selected',
    'Geteilter Link enthält keine Patches': 'The shared link contains no patches',
    'Geteilter Link ist unlesbar oder beschädigt': 'The shared link is unreadable or damaged',
    'Auto-Erkennung an': 'Auto-scan on',
    'Auto-Erkennung aus': 'Auto-scan off',
    'Backup geteilt': 'Backup shared',
    'Export abgebrochen': 'Export cancelled',
    'Backup exportiert': 'Backup exported',
    'Backup kopiert': 'Backup copied',
    'Zwischenablage ist leer': 'Clipboard is empty',
    'Kein gültiges Backup in der Zwischenablage': 'No valid backup in the clipboard',
    'Import fehlgeschlagen — Datei prüfen': 'Import failed — check the file',
    'Bitte einen Namen eingeben': 'Please enter a name',
    'Umbenannt': 'Renamed',
    'Collection gelöscht': 'Collection deleted',
    'Lokaler Speicher nicht verfügbar': 'Local storage not available',
    'Sound': 'Sound',
    'Ohne Namen': 'Untitled',
    'kein Audio': 'no audio',
    'nicht abspielbar — in Dropbox öffnen ↗': 'not playable — open in cloud ↗',
    'Audio': 'Audio',
    'Preset': 'Preset',
    'Name': 'Name',
    'Synth': 'Synth',
    'Preset-Nr.': 'Preset no.',
    'Collection': 'Collection',
    'Keine Collection': 'No collection',
    'Aufnahme': 'Recording',
    'Kein Audio-Link hinterlegt': 'No audio link saved',
    'Dropbox-Link': 'Audio link',
    'Notiz': 'Note',
    '↑ Nach oben': '↑ Move up',
    '↓ Nach unten': '↓ Move down',
    'Audio öffnen': 'Open audio',
    'In Dropbox öffnen': 'Open in Dropbox',
    'In Google Drive öffnen': 'Open in Google Drive',
    'Sound löschen': 'Delete sound',
    'Fertig': 'Done',
    'Änderungen werden automatisch gespeichert': 'Changes are saved automatically',
    'Alle Sounds': 'All sounds',
    'Ohne Collection': 'No collection',
    '+ Collection': '+ Collection',
    'Keine Collection — lege unten die erste an.': 'No collection yet — create the first one below.',
    'Lade …': 'Loading …',
    'Noch keine Sicherung. Sobald du etwas speicherst, legt Patchbook automatisch Stände an.': 'No backup yet. As soon as you save something, Patchbook creates states automatically.',
    'Laden': 'Restore',
    'Gast-Ansicht': 'Guest view',
    'Ausgewählte übernehmen': 'Import selected',
    'Geteilte Patches': 'Shared patches',
    'Patch': 'Patch',
    'Patches': 'Patches',
    'übernommen': 'imported',
    'neu': 'new',
    'aktualisiert': 'updated',
    'Nichts gefunden': 'Nothing found',
    'Andere Suche oder Filter probieren.': 'Try another search or filter.',
    'Collection „{name}“ angelegt': 'Collection “{name}” created',
    'Collection „{name}“ löschen?': 'Delete collection “{name}”?',
    '{n} Sound(s) bleiben erhalten und rutschen in „Ohne Collection“.': '{n} sound(s) are kept and move to “No collection”.',
    '{n} Patch(es) übernommen': '{n} patch(es) imported',
    'Import: {a} neu, {u} aktualisiert': 'Import: {a} new, {u} updated',
    '„{name}“ wirklich löschen?': 'Really delete “{name}”?',
    'Stand vom {d} wiederherstellen?\nDer jetzige Stand wird vorher gesichert.': 'Restore the state from {d}?\nThe current state is backed up first.',
    '{n} Sounds ausgewählt': '{n} sounds selected',
    'keine Sounds in dieser Auswahl': 'no sounds in this selection',
    '{n} Sounds · {k} KB Link': '{n} sounds · {k} KB link',
    ' · mit Fotos': ' · with photos',
    ' · ohne Fotos': ' · without photos',
    'Der Link ist sehr lang ({k} KB) — manche Messenger kürzen ihn. Tipp: Fotos ausschalten oder weniger Sounds wählen.': 'The link is very long ({k} KB) — some messengers truncate it. Tip: turn off photos or select fewer sounds.',
    '{n} Patches geteilt': '{n} patches shared',
    'Nichts wird gespeichert, bis du es übernimmst.': 'Nothing is saved until you import it.',
    'Diese Home-Screen-App hat einen eigenen Speicher. Wenn du Patchbook vorher in Safari benutzt hast: dort ⋯ → Backup in Zwischenablage, hier → Aus Zwischenablage importieren.': 'This home-screen app has its own storage. If you used Patchbook in Safari before: there ⋯ → Backup to clipboard, here → Import from clipboard.',
    'Kopieren nicht möglich': 'Cannot copy',
    '{n} Sounds · {m} MB belegt · lokal auf dem Gerät': '{n} sounds · {m} MB used · stored on this device',
    '{n} Sounds · lokal auf dem Gerät': '{n} sounds · stored on this device',
    'Text hier einfügen:': 'paste text here:',
    'Alle Bilder werden mitkopiert.': 'All photos are included.'
  };

  function getLang() {
    const saved = localStorage.getItem('pb.lang');
    return saved === 'de' ? 'de' : 'en';   // Standard: Englisch
  }

  /* t() für Schlüssel aus dem HTML, tx() für deutsche Texte im Code */
  function t(key) {
    const L = getLang();
    const dict = I18N[L] || I18N.de;
    return dict[key] != null ? dict[key] : (I18N.de[key] != null ? I18N.de[key] : key);
  }
  function tx(str, vars) {
    let out = String(str);
    if (getLang() === 'en') out = PHRASES[out] != null ? PHRASES[out] : out;
    if (vars) for (const k in vars) out = out.split('{' + k + '}').join(vars[k]);
    return out;
  }

  function applyLang() {
    const L = getLang();
    document.documentElement.lang = L;
    $$('[data-i18n]').forEach((el) => { el.textContent = t(el.getAttribute('data-i18n')); });
    $$('[data-i18n-html]').forEach((el) => { el.innerHTML = t(el.getAttribute('data-i18n-html')); });
    $$('[data-i18n-ph]').forEach((el) => { el.setAttribute('placeholder', t(el.getAttribute('data-i18n-ph'))); });
    $$('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria'))); });
    $$('#langSwitch button').forEach((b) => b.classList.toggle('is-on', b.getAttribute('data-lang') === L));
  }

  function setLang(code) {
    localStorage.setItem('pb.lang', code === 'en' ? 'en' : 'de');
    applyLang();
    render();
    paintBackupInfo();
    localizeDom(document.body);
    toast(code === 'en' ? 'Language: English' : 'Sprache: Deutsch');
  }

  /* Übersetzt deutsche Texte, die dynamisch ins DOM geschrieben werden */
  function localizeDom(root) {
    if (getLang() !== 'en' || !root) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const n of nodes) {
      const raw = n.nodeValue;
      const key = raw.trim();
      if (key && PHRASES[key]) n.nodeValue = raw.replace(key, PHRASES[key]);
    }
    root.querySelectorAll('[placeholder],[aria-label],[title]').forEach((el) => {
      ['placeholder', 'aria-label', 'title'].forEach((a) => {
        const v = el.getAttribute(a);
        if (v && PHRASES[v.trim()]) el.setAttribute(a, PHRASES[v.trim()]);
      });
    });
  }


  /* ============================================================
     1. STORAGE  (IndexedDB — überlebt Updates & Neustarts)
     ============================================================ */
  let dbPromise = null;
  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = () => {
        const db = req.result;
        // NIEMALS löschen — nur ergänzen, falls Store fehlt
        if (!db.objectStoreNames.contains(STORE)) {
          const st = db.createObjectStore(STORE, { keyPath: 'id' });
          st.createIndex('createdAt', 'createdAt');
        }
        if (!db.objectStoreNames.contains(C_STORE)) {
          const cs = db.createObjectStore(C_STORE, { keyPath: 'id' });
          cs.createIndex('order', 'order');
        }
        if (!db.objectStoreNames.contains(BK_STORE)) {
          const bs = db.createObjectStore(BK_STORE, { keyPath: 'id' });
          bs.createIndex('at', 'at');
        }
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  async function dbAll(store) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store || STORE, 'readonly');
      const rq = tx.objectStore(store || STORE).getAll();
      rq.onsuccess = () => resolve(rq.result || []);
      rq.onerror = () => reject(rq.error);
    });
  }
  async function dbPut(item, store) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store || STORE, 'readwrite');
      tx.objectStore(store || STORE).put(item);
      tx.oncomplete = () => { if (isUserData(store)) markDirty(); resolve(item); };
      tx.onerror = () => reject(tx.error);
    });
  }
  async function dbDel(id, store) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store || STORE, 'readwrite');
      tx.objectStore(store || STORE).delete(id);
      tx.oncomplete = () => { if (isUserData(store)) markDirty(); resolve(); };
      tx.onerror = () => reject(tx.error);
    });
  }

  /* ============================================================
     2. STATE
     ============================================================ */
  const state = {
    sounds: [],
    collections: [],
    filter: 'all',
    collection: 'all',
    sort: localStorage.getItem(LS.sort) || 'manual',
    query: '',
    openId: null,
    tab: 'library',
    draft: { image: null, favorite: false, collectionId: '', audioLocal: null, audioLocalSecs: 0 },
    badAudio: new Set()
  };

  /* ============================================================
     3. AUDIO-LINK AUFBEREITEN
     ============================================================ */
  function playableUrl(raw) {
    if (!raw) return '';
    let s = String(raw).trim();
    if (!s) return '';
    if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
    let u;
    try { u = new URL(s); } catch (e) { return s; }
    const host = u.hostname.toLowerCase();
    if (host === 'dropbox.com' || host.endsWith('.dropbox.com')) {
      // Ordner-Links sind nicht abspielbar
      if (/\/(scl\/)?fo\//.test(u.pathname) || u.pathname.startsWith('/sh/')) return s;
      u.searchParams.set('dl', '1');
      return 'https://dl.dropboxusercontent.com' + u.pathname + (u.search ? '?' + u.searchParams.toString() : '');
    }
    // Google Drive: Freigabe-Link → direkter Audio-Stream
    if (host === 'drive.google.com' || host === 'docs.google.com' || host === 'drive.usercontent.google.com') {
      const id = driveId(u);
      if (id) return 'https://drive.usercontent.google.com/download?id=' + id + '&export=download';
      return s;
    }
    return s;
  }

  function isFolderLink(raw) {
    const v = String(raw || '');
    return /dropbox\.com\/(scl\/)?fo\//i.test(v) || /dropbox\.com\/sh\//i.test(v) ||
      /drive\.google\.com\/drive\/(u\/\d+\/)?folders\//i.test(v);
  }

  function driveId(u) {
    const m = u.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/) || u.pathname.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
    if (m) return m[1];
    const q = u.searchParams.get('id');
    return q && /^[a-zA-Z0-9_-]{10,}$/.test(q) ? q : '';
  }

  function isDrive(url) { return /drive\.google\.com|docs\.google\.com/i.test(String(url || '')); }
  function isDropbox(url) { return /dropbox\.com/i.test(String(url || '')); }

  function openLabel(url) {
    if (isDrive(url)) return tx('In Google Drive öffnen');
    if (isDropbox(url)) return tx('In Dropbox öffnen');
    return tx('Audio öffnen');
  }

  function fileLabel(url) {
    try {
      const u = new URL(/^https?:\/\//i.test(url) ? url : 'https://' + url);
      const segs = u.pathname.split('/').filter(Boolean);
      let last = decodeURIComponent(segs.pop() || '');
      if (!last || /^(view|download|preview)$/i.test(last)) last = '';
      if (!last) return isDrive(url) ? 'Google Drive' : (isDropbox(url) ? 'Dropbox' : tx('Audio'));
      return last.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_]+/g, ' ');
    } catch (e) { return tx('Audio'); }
  }

  /* ============================================================
     4. BILD EINLESEN + KOMPRIMIEREN
     ============================================================ */
  function loadImg(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Bild nicht lesbar')); };
      img.src = url;
    });
  }

  async function fileToDataURL(file, maxEdge, quality, noCap) {
    maxEdge = maxEdge || 1400;
    quality = quality || 0.82;
    let img;
    try {
      img = await loadImg(file);
    } catch (e) {
      // Fallback: Original als DataURL
      return await new Promise((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(fr.result);
        fr.onerror = rej;
        fr.readAsDataURL(file);
      });
    }
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const scale = Math.min(1, maxEdge / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
    const cv = document.createElement('canvas');
    cv.width = cw; cv.height = ch;
    const ctx = cv.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, cw, ch);
    let out = cv.toDataURL('image/jpeg', quality);
    // sehr große Ergebnisse nochmal kleiner (nicht beim OCR-Bild)
    if (!noCap && out.length > 900000) {
      const cv2 = document.createElement('canvas');
      const s2 = Math.min(1, 1000 / Math.max(cw, ch));
      cv2.width = Math.round(cw * s2); cv2.height = Math.round(ch * s2);
      cv2.getContext('2d').drawImage(cv, 0, 0, cv2.width, cv2.height);
      out = cv2.toDataURL('image/jpeg', 0.72);
    }
    return out;
  }

  /* Bekannte Synth-Namen für das Eingabefeld (nur Vorschläge, keine Erkennung) */
  const SYNTHS = ['Prophet-6 Desktop', 'Prophet-6', 'Prophet-5', 'Prophet-10', 'Prophet-12', 'Take 5', 'Pro 3', 'Rev2', 'OB-6', 'OB-X8', 'OB-Xa',
    'Juno-60', 'Juno-106', 'Jupiter-8', 'Jupiter-6', 'SH-101', 'TB-303', 'JX-3P', 'Moog One', 'Minimoog', 'Matriarch',
    'Mother-32', 'Subsequent 37', 'Sub 37', 'Minilogue', 'Monologue', 'Prologue', 'Polysix', 'MS-20', 'Wavestate',
    'Nord Lead', 'Nord Stage', 'Nord Wave', 'PolyBrute', 'MicroFreak', 'MiniBrute', 'Hydrasynth', 'Iridium', 'Blofeld',
    'Deepmind 12', 'Neutron', 'Analog Four', 'Digitone', 'Virus TI', 'Super 6', 'Bass Station', 'Peak', 'Summit', 'Pulse 2'];

  /* ============================================================
     6. PLAYER (ein Audio-Element, viele Oberflächen)
     ============================================================ */
  const audio = $('#audio');
  const player = { id: null, url: '' };

  function playBtnSvg(playing) {
    return playing
      ? '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>'
      : '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M8 5.2v13.6L19 12z"/></svg>';
  }

  function stopAll() {
    audio.pause();
    player.id = null;
    paintPlayState();
  }

  function paintPlayState() {
    $$('[data-gplay]').forEach((b) => {
      const on = player.id === 'g_' + b.getAttribute('data-gplay') && !audio.paused;
      b.innerHTML = on
        ? '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><rect x="6.5" y="5" width="4" height="14" rx="1"/><rect x="13.5" y="5" width="4" height="14" rx="1"/></svg>'
        : playBtnSvg(false);
      b.classList.toggle('is-playing', on);
    });
    $$('[data-play]').forEach((b) => {
      const id = b.getAttribute('data-play');
      const on = player.id === id && !audio.paused;
      if (b.classList.contains('bp-play')) {
        b.innerHTML = on
          ? '<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><rect x="6.5" y="5" width="4" height="14" rx="1"/><rect x="13.5" y="5" width="4" height="14" rx="1"/></svg>'
          : '<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><path d="M8 5.2v13.6L19 12z"/></svg>';
      } else {
        b.innerHTML = playBtnSvg(on);
        b.classList.toggle('is-playing', on);
      }
    });
  }

  function paintProgress() {
    const dur = audio.duration;
    const cur = audio.currentTime || 0;
    const pct = isFinite(dur) && dur > 0 ? (cur / dur) * 100 : 0;
    $$('[data-fill]').forEach((f) => {
      if (f.getAttribute('data-fill') === player.id) f.style.width = pct.toFixed(2) + '%';
    });
    $$('[data-cur]').forEach((f) => {
      if (f.getAttribute('data-cur') === player.id) f.textContent = fmtTime(cur);
    });
    $$('[data-dur]').forEach((f) => {
      if (f.getAttribute('data-dur') === player.id) f.textContent = isFinite(dur) && dur > 0 ? fmtTime(dur) : '--:--';
    });
  }

  function togglePlay(id) {
    const item = state.sounds.find((s) => s.id === id);
    if (!item || (!item.audio && !item.audioLocal)) { toast('Kein Audio hinterlegt'); return; }
    if (item.audio && !item.audioLocal && isFolderLink(item.audio)) { toast('Das ist ein Ordner-Link — bitte Datei-Link nutzen'); return; }

    const url = item.audioLocal || playableUrl(item.audio);
    if (player.id === id) {
      if (audio.paused) { audio.play().catch(onAudioError); } else { audio.pause(); }
      paintPlayState();
      return;
    }
    player.id = id;
    player.url = url;
    audio.src = url;
    audio.currentTime = 0;
    paintPlayState();
    paintProgress();
    audio.play().catch(onAudioError);
  }

  function onAudioError() {
    const id = player.id;
    if (id) state.badAudio.add(id);
    toast('Audio nicht abspielbar — Link prüfen oder in Dropbox öffnen');
    player.id = null;
    paintPlayState();
    if (id) render();
  }

  audio.addEventListener('timeupdate', paintProgress);
  audio.addEventListener('loadedmetadata', paintProgress);
  audio.addEventListener('play', paintPlayState);
  audio.addEventListener('pause', paintPlayState);
  audio.addEventListener('ended', () => { paintPlayState(); paintProgress(); });
  audio.addEventListener('error', () => { if (player.id) onAudioError(); });

  /* ============================================================
     7. RENDER LIBRARY
     ============================================================ */
  function sortedList() {
    let list = state.sounds.slice();
    const q = state.query.trim().toLowerCase();
    if (q) {
      list = list.filter((s) =>
        [s.name, s.synth, s.preset, s.notes].join(' ').toLowerCase().includes(q)
      );
    }
    if (state.filter === 'fav') list = list.filter((s) => s.favorite);
    if (state.filter === 'audio') list = list.filter((s) => !!(s.audio || s.audioLocal));
    if (state.collection === 'none') list = list.filter((s) => !s.collectionId);
    else if (state.collection !== 'all') list = list.filter((s) => s.collectionId === state.collection);

    const S = state.sort;
    list.sort((a, b) => {
      if (S === 'new') return (b.createdAt || 0) - (a.createdAt || 0);
      if (S === 'name') return String(a.name || '').localeCompare(String(b.name || ''), 'de');
      if (S === 'synth') return String(a.synth || '').localeCompare(String(b.synth || ''), 'de') || (a.order || 0) - (b.order || 0);
      if (S === 'preset') return String(a.preset || 'zzz').localeCompare(String(b.preset || 'zzz'), 'de', { numeric: true });
      return (a.order || 0) - (b.order || 0);
    });
    return list;
  }

  function cardHTML(s) {
    const hasAudio = !!(s.audio || s.audioLocal);
    const playing = player.id === s.id && !audio.paused;
    const img = s.image
      ? '<img src="' + s.image + '" alt="" loading="lazy">'
      : '<svg class="noimg" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="8.5" cy="10" r="1.5"/><path d="M3.5 17l5-4 3.5 3 3-2.5 5 4"/></svg>';

    return '' +
      '<article class="card' + (playing ? ' is-open' : '') + '" data-id="' + s.id + '">' +
        '<div class="card-main" data-open="' + s.id + '" role="button" tabindex="0">' +
          '<div class="thumb">' + img + '</div>' +
          '<div class="card-body">' +
            '<h3 class="card-title">' + esc(s.name || 'Ohne Namen') + '</h3>' +
            '<div class="card-meta">' +
              (s.synth ? '<span class="card-synth">' + esc(s.synth) + '</span>' : '') +
              (s.preset ? '<span class="preset">#' + esc(s.preset) + '</span>' : '') +
            '</div>' +
            (hasAudio
              ? (state.badAudio.has(s.id)
                  ? '<div class="player"><a class="pnolink linkable" href="' + esc(playableUrl(s.audio)) + '" target="_blank" rel="noopener">nicht abspielbar — in Dropbox öffnen ↗</a></div>'
                  : '<div class="player">' +
                      '<button class="pbtn' + (playing ? ' is-playing' : '') + '" data-play="' + s.id + '" aria-label="Play">' + playBtnSvg(playing) + '</button>' +
                      '<div class="pbar"><div class="pbar-track"><div class="pbar-fill" data-fill="' + s.id + '" style="width:0%"></div></div></div>' +
                      '<span class="ptime" data-cur="' + s.id + '">0:00</span>' +
                    '</div>')
              : '<div class="player"><span class="pnolink">kein Audio</span></div>') +
          '</div>' +
        '</div>' +
        '<button class="card-star-btn' + (s.favorite ? ' on' : '') + '" data-fav="' + s.id + '" aria-label="Favorit">' +
          '<svg viewBox="0 0 24 24" width="17" height="17" fill="' + (s.favorite ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 3.6l2.6 5.4 5.9.8-4.3 4.1 1.1 5.8L12 17l-5.3 2.7L7.8 14 3.5 9.8l5.9-.8z"/></svg>' +
        '</button>' +
      '</article>';
  }

  function collectionOptions(selected) {
    const cols = state.collections.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
    const sel = selected || '';
    let o = '<option value=""' + (sel ? '' : ' selected') + '>' + esc(tx('Keine Collection')) + '</option>';
    o += cols.map((c) => '<option value="' + c.id + '"' + (sel === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>').join('');
    return o;
  }

  function renderCollectionBar() {
    const bar = $('#colbar');
    if (!bar) return;
    const cols = state.collections.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
    const loose = state.sounds.filter((s) => !s.collectionId).length;
    bar.hidden = false;

    const chip = (id, label, on) => '<button class="cchip' + (on ? ' is-on' : '') + '" data-col="' + id + '">' + esc(label) + '</button>';
    let html = chip('all', 'Alle Sounds', state.collection === 'all');
    cols.forEach((c) => {
      const n = state.sounds.filter((s) => s.collectionId === c.id).length;
      html += chip(c.id, c.name + (n ? ' · ' + n : ''), state.collection === c.id);
    });
    if (loose) html += chip('none', 'Ohne Collection', state.collection === 'none');
    html += '<button class="cchip cchip-add" id="colAdd">+ Collection</button>';
    bar.innerHTML = html;
  }

  function fillCollectionSelects() {
    const cols = state.collections.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
    const opts = '<option value="">' + esc(t('col.none')) + '</option>' + cols.map((c) => '<option value="' + c.id + '">' + esc(c.name) + '</option>').join('');
    const fs = $('#fCollection');
    if (fs) {
      const cur = fs.value;
      fs.innerHTML = opts;
      if (cur) fs.value = cur;
    }
  }

  function render() {
    const list = sortedList();
    $('#count').textContent = state.sounds.length;
    renderCollectionBar();
    fillCollectionSelects();
    const box = $('#list');
    box.innerHTML = list.map(cardHTML).join('');
    const showEmpty = state.sounds.length === 0;
    $('#empty').hidden = !showEmpty;
    $('#toolbar').style.display = showEmpty ? 'none' : '';
    if (showEmpty) box.innerHTML = '';
    else if (!list.length) {
      box.innerHTML = '<div class="empty" style="padding-top:40px"><h2>' + tx('Nichts gefunden') + '</h2><p>' + tx('Andere Suche oder Filter probieren.') + '</p></div>';
    }
    paintProgress();
    localizeDom(document.body);
    showStorageHint();
  }

  /* ============================================================
     8. TABS
     ============================================================ */
  function setTab(tab) {
    state.tab = tab;
    $('#viewLibrary').hidden = tab !== 'library';
    $('#viewAdd').hidden = tab !== 'add';
    $$('.tab').forEach((b) => {
      if (b.getAttribute('data-tab') === tab) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    if (tab === 'library') { closeSheet(); render(); }
    else { closeSheet(); resetForm(); setTimeout(() => $('#fName').focus({ preventScroll: true }), 120); }
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  }

  /* ============================================================
     9. ADD-FORMULAR
     ============================================================ */
  function resetForm() {
    const f = $('#form');
    f.reset();
    state.draft = { image: null, favorite: false, collectionId: '', audioLocal: null, audioLocalSecs: 0 };
    if (window.__recAdd) window.__recAdd.reset();
    $('#photoPreview').hidden = true;
    $('#photoPreview').removeAttribute('src');
    $('#photoEmpty').hidden = false;
    $('#photoBadge').hidden = true;
    $('#photoDrop').classList.remove('has-img');

    $('#favToggle').setAttribute('aria-pressed', 'false');
    $('#audioHint').classList.remove('warn');
    $('#audioHint').textContent = t('hint.audio');
    $('#btnSave').textContent = t('btn.save');
    $('#addTitle').textContent = t('add.title');
    $('#addSub').textContent = t('add.sub');
    fillCollectionSelects();
    localizeDom($('#viewAdd'));
  }

  function handlePhoto(file) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    cropOpen(url, (out) => {
      state.draft.image = out.store;
      const p = $('#photoPreview');
      p.src = out.store; p.hidden = false;
      $('#photoEmpty').hidden = true;
      $('#photoBadge').hidden = false;
      $('#photoDrop').classList.add('has-img');

    });
  }



  $('#photoDrop').addEventListener('click', () => $('#photoInput').click());
  $('#photoInput').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    handlePhoto(f);
    e.target.value = '';
  });
  $('#favToggle').addEventListener('click', () => {
    state.draft.favorite = !state.draft.favorite;
    $('#favToggle').setAttribute('aria-pressed', state.draft.favorite ? 'true' : 'false');
  });
  $('#fAudio').addEventListener('input', (e) => {
    const v = e.target.value.trim();
    const h = $('#audioHint');
    if (!v) { h.classList.remove('warn'); h.textContent = 'Teile-Link einfügen – wird automatisch abspielbar gemacht.'; return; }
    if (isFolderLink(v)) { h.classList.add('warn'); h.textContent = tx('Das ist ein Ordner-Link. Öffne die Datei in Dropbox und nutze „Link kopieren“.'); }
    else if (isDrive(v)) { h.classList.remove('warn'); h.textContent = tx('Google Drive erkannt – wird beim Abspielen auf Direkt-Link umgestellt.'); }
    else if (isDropbox(v)) { h.classList.remove('warn'); h.textContent = tx('Dropbox erkannt – wird beim Abspielen auf Direkt-Link umgestellt.'); }
    else { h.classList.remove('warn'); h.textContent = tx('Direkter Audio-Link (mp3/m4a/wav).'); }
  });
  $('#btnReset').addEventListener('click', () => { resetForm(); toast('Felder geleert'); });
  $('#emptyAdd').addEventListener('click', () => setTab('add'));

  $('#form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#fName').value.trim();
    const synth = $('#fSynth').value.trim();
    const preset = $('#fPreset').value.trim();
    const audioUrl = $('#fAudio').value.trim();
    const notes = $('#fNotes').value.trim();

    if (!name && !synth && !preset) { toast('Bitte mindestens Name, Synth oder Preset-Nr. angeben'); $('#fName').focus(); return; }

    const maxOrder = state.sounds.reduce((m, s) => Math.max(m, s.order || 0), 0);
    const item = {
      id: uid(),
      name: name || [synth, preset ? '#' + preset : ''].filter(Boolean).join(' ') || 'Ohne Namen',
      synth: synth,
      preset: preset,
      audio: audioUrl,
      notes: notes,
      collectionId: ($('#fCollection') && $('#fCollection').value) || '',
      image: state.draft.image || null,
      audioLocal: state.draft.audioLocal || null,
      audioLocalSecs: state.draft.audioLocalSecs || 0,
      favorite: !!state.draft.favorite,
      order: maxOrder + 1,
      createdAt: now(),
      updatedAt: now(),
      schema: 1
    };
    try {
      await dbPut(item);
      state.sounds.push(item);
      toast('Gespeichert');
      resetForm();
      setTab('library');
    } catch (err) {
      toast(tx('Speichern fehlgeschlagen') + ': ' + (err && err.message ? err.message : '?'));
    }
  });

  /* ============================================================
     10. DETAIL-SHEET
     ============================================================ */
  let saveTimer = null;

  function openSheet(id) {
    const s = state.sounds.find((x) => x.id === id);
    if (!s) return;
    state.openId = id;
    $('#sheetBody').innerHTML = detailHTML(s);
    $('#sheet').hidden = false;
    $('#scrim').hidden = false;
    document.body.style.overflow = 'hidden';
    wireDetail(id);
    paintPlayState();
    paintProgress();
    localizeDom($('#sheetBody'));
  }

  function detailHTML(s) {
    const hasAudio = !!(s.audio || s.audioLocal);
    const hero = s.image
      ? '<img src="' + s.image + '" alt="">'
      : '<svg class="noimg" viewBox="0 0 24 24" width="42" height="42" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><circle cx="8.5" cy="10.5" r="1.6"/><path d="M3 17.5l5.2-4 3.6 3 3-2.5 5.2 4.2"/></svg>';

    return '' +
      '<div class="sheet-topbar">' +
        '<span class="sheet-title">Preset</span>' +
        '<button class="sheet-done" id="dCloseTop">Fertig</button>' +
      '</div>' +
      '<div class="detail-hero" id="dHero">' +
        '<div class="hero-inner" id="dHeroPic">' + hero + '</div>' +
        (s.image ? '<button class="hero-crop" id="dCrop">✂ Ausschnitt</button>' : '') +
      '</div>' +
      '<div class="field" style="margin-bottom:12px">' +
        '<span class="lbl">Name</span>' +
        '<input id="dName" type="text" maxlength="80" value="' + esc(s.name) + '">' +
      '</div>' +
      '<div class="row2" style="margin-bottom:14px">' +
        '<div class="field" style="margin:0"><span class="lbl">Synth</span>' +
          '<input id="dSynth" type="text" maxlength="60" list="synthList" value="' + esc(s.synth) + '"></div>' +
        '<div class="field" style="margin:0"><span class="lbl">Preset-Nr.</span>' +
          '<input id="dPreset" type="text" inputmode="numeric" maxlength="12" value="' + esc(s.preset) + '"></div>' +
      '</div>' +

      '<div class="field" style="margin-bottom:14px">' +
        '<span class="lbl">Collection</span>' +
        '<select id="dCollection" class="select">' + collectionOptions(s.collectionId) + '</select>' +
      '</div>' +

      (hasAudio
        ? '<div class="bigplayer">' +
            '<div class="bp-top">' +
              '<button class="bp-play" data-play="' + s.id + '" aria-label="Play">' +
                '<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><path d="M8 5.2v13.6L19 12z"/></svg>' +
              '</button>' +
              '<div class="bp-info">' +
                '<div class="bp-label">Aufnahme</div>' +
                '<div class="bp-name">' + esc(s.audioLocal ? tx('Eigene Aufnahme') : fileLabel(s.audio)) + '</div>' +
              '</div>' +
            '</div>' +
            '<div class="bp-bar" id="dBar"><div class="bp-fill" data-fill="' + s.id + '"></div></div>' +
            '<div class="bp-times"><span data-cur="' + s.id + '">0:00</span><span data-dur="' + s.id + '">--:--</span></div>' +
          '</div>'
        : '<div class="bigplayer"><div class="bp-label">Aufnahme</div><div class="bp-name" style="color:var(--muted)">Kein Audio-Link hinterlegt</div></div>') +

      '<div class="field" style="margin-bottom:14px">' +
        '<span class="lbl">Audio-Link</span>' +
        '<input id="dAudio" type="url" inputmode="url" spellcheck="false" placeholder="https://www.dropbox.com/scl/fi/…" value="' + esc(s.audio) + '">' +
        '<span class="hint" id="dAudioHint"></span>' +
      '</div>' +
      '<div class="rec-host" id="dRec"></div>' +

      '<div class="field" style="margin-bottom:16px">' +
        '<span class="lbl">Notiz</span>' +
        '<textarea id="dNotes" rows="3" maxlength="500" placeholder="' + esc(t('ph.notes')) + '">' + esc(s.notes) + '</textarea>' +
      '</div>' +

      (s.audio ? '<div class="detail-actions"><a class="detail-link" id="dOpen" href="' + esc(playableUrl(s.audio)) + '" target="_blank" rel="noopener">' + openLabel(s.audio) + ' ↗</a></div>' : '') +

      '<div class="detail-actions">' +
        '<button class="btn btn-danger" id="dDel">Sound löschen</button>' +
        '<button class="btn btn-ghost" id="dClose">Fertig</button>' +
      '</div>' +

      '<div class="saved-note">Änderungen werden automatisch gespeichert</div>' +
      '<input type="file" id="dPhoto" accept="image/*" hidden>';
  }

  function wireDetail(id) {
    const get = () => state.sounds.find((x) => x.id === id);
    const s = get();
    if (!s) return;

    const hint = $('#dAudioHint');
    const paintHint = () => {
      const v = $('#dAudio').value.trim();
      if (!v) { hint.classList.remove('warn'); hint.textContent = tx('Leer lassen, wenn keine Aufnahme existiert.'); }
      else if (isFolderLink(v)) { hint.classList.add('warn'); hint.textContent = tx('Ordner-Link – nicht abspielbar. Bitte Datei-Link nutzen.'); }
      else if (isDrive(v)) { hint.classList.remove('warn'); hint.textContent = tx('Google Drive erkannt – wird beim Abspielen auf Direkt-Link umgestellt.'); }
      else if (isDropbox(v)) { hint.classList.remove('warn'); hint.textContent = tx('Dropbox erkannt – wird beim Abspielen auf Direkt-Link umgestellt.'); }
      else { hint.classList.remove('warn'); hint.textContent = tx('Direkter Audio-Link.'); }
    };
    paintHint();

    const persist = () => {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(async () => {
        const cur = get();
        if (!cur) return;
        cur.name = $('#dName').value.trim() || cur.name || 'Ohne Namen';
        cur.synth = $('#dSynth').value.trim();
        cur.preset = $('#dPreset').value.trim();
        cur.audio = $('#dAudio').value.trim();
        cur.notes = $('#dNotes').value.trim();
        cur.updatedAt = now();
        try { await dbPut(cur); } catch (e) { toast('Speichern fehlgeschlagen'); }
      }, 350);
    };

    ['#dName', '#dSynth', '#dPreset', '#dNotes'].forEach((sel) => $(sel).addEventListener('input', persist));
    $('#dAudio').addEventListener('input', () => { paintHint(); persist(); });
    $('#dAudio').addEventListener('change', () => {
      // Player-Quelle aktualisieren, wenn sich der Link geändert hat
      if (player.id === id) stopAll();
      state.badAudio.delete(id);
      const cur = get();
      if (!cur) return;
      const hadPlayer = !!$('#sheet').querySelector('.bigplayer .bp-bar');
      const hasPlayer = !!cur.audio;
      if (hadPlayer !== hasPlayer) openSheet(id); // Player-Bereich neu aufbauen
      else { const a = $('#dOpen'); if (a) a.href = playableUrl(cur.audio); }
      render();
    });

    $('[data-play="' + id + '"]', $('#sheet'))?.addEventListener('click', () => togglePlay(id));

    const bar = $('#dBar');
    if (bar) bar.addEventListener('click', (e) => {
      if (player.id !== id) { togglePlay(id); return; }
      const r = bar.getBoundingClientRect();
      const p = clamp((e.clientX - r.left) / r.width, 0, 1);
      if (isFinite(audio.duration)) audio.currentTime = p * audio.duration;
      paintProgress();
    });

    mountRecorder($('#dRec'), s.audioLocal || '', async (url, mime, secs) => {
      const cur = get();
      if (!cur) return;
      cur.audioLocal = url || null;
      cur.audioLocalSecs = secs || 0;
      cur.updatedAt = now();
      await dbPut(cur);
      render();
      openSheet(id);
      toast(url ? 'Aufnahme gespeichert' : 'Aufnahme entfernt');
    });

    $('#dHero').addEventListener('click', () => $('#dPhoto').click());

    const saveNewImage = async (dataUrl) => {
      const c2 = get();
      if (!c2) return;
      c2.image = dataUrl;
      c2.updatedAt = now();
      await dbPut(c2);
      const pic = $('#dHeroPic');
      if (pic) pic.innerHTML = '<img src="' + dataUrl + '" alt="">';
      render();
      toast('Foto aktualisiert');
    };

    const dcrop = $('#dCrop');
    if (dcrop) dcrop.addEventListener('click', (e) => {
      e.stopPropagation();
      const c2 = get();
      if (!c2 || !c2.image) return;
      cropOpen(c2.image, (out) => { saveNewImage(out.store); });
    });

    $('#dPhoto').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!f) return;
      cropOpen(URL.createObjectURL(f), (out) => { saveNewImage(out.store); });
    });

    $('#dClose').addEventListener('click', () => { closeSheet(); render(); });
    $('#dCloseTop').addEventListener('click', () => { closeSheet(); render(); });

    const selC = $('#dCollection');
    if (selC) selC.addEventListener('change', async () => {
      const cur = get();
      if (!cur) return;
      cur.collectionId = selC.value || '';
      cur.updatedAt = now();
      await dbPut(cur);
      render();
      toast(cur.collectionId ? 'Collection geändert' : 'Aus Collection entfernt');
    });
    $('#dDel').addEventListener('click', async () => {
      const cur = get();
      if (!cur) return;
      if (!confirm(tx('„{name}“ wirklich löschen?', { name: cur.name || tx('Sound') }))) return;
      await dbDel(id);
      state.sounds = state.sounds.filter((x) => x.id !== id);
      if (player.id === id) stopAll();
      closeSheet(); render(); toast('Gelöscht');
    });

  }

  function closeSheet() {
    $('#sheet').hidden = true;
    $('#scrim').hidden = true;
    $('#menuSheet').hidden = true;
    $('#colSheet').hidden = true;
    $('#cropSheet').hidden = true;
    $('#bkSheet').hidden = true;
    $('#shareSheet').hidden = true;
    $('#guestSheet').hidden = true;
    $('#helpSheet').hidden = true;
    if (!$('#tutSheet').hidden) { localStorage.setItem('pb.tut', 'done'); $('#tutSheet').hidden = true; }
    document.body.style.overflow = '';
    state.openId = null;
  }
  $('#scrim').addEventListener('click', () => { closeSheet(); render(); });

  /* ============================================================
     11. LIBRARY-EVENTS
     ============================================================ */
  $('#list').addEventListener('click', async (e) => {
    const play = e.target.closest('[data-play]');
    if (play) { e.preventDefault(); togglePlay(play.getAttribute('data-play')); return; }
    const fav = e.target.closest('[data-fav]');
    if (fav) {
      e.preventDefault();
      const id = fav.getAttribute('data-fav');
      const s = state.sounds.find((x) => x.id === id);
      if (!s) return;
      s.favorite = !s.favorite;
      s.updatedAt = now();
      await dbPut(s);
      render();
      return;
    }
    const open = e.target.closest('[data-open]');
    if (open) { e.preventDefault(); openSheet(open.getAttribute('data-open')); }
  });

  $('#chips').addEventListener('click', (e) => {
    const c = e.target.closest('.chip');
    if (!c) return;
    state.filter = c.getAttribute('data-filter');
    $$('.chip').forEach((x) => x.classList.toggle('is-on', x === c));
    render();
  });

  $('#sort').addEventListener('change', (e) => {
    state.sort = e.target.value;
    localStorage.setItem(LS.sort, state.sort);
    render();
  });

  $('#btnSearch').addEventListener('click', () => {
    const w = $('#searchWrap');
    w.hidden = !w.hidden;
    if (!w.hidden) $('#search').focus();
    else { $('#search').value = ''; state.query = ''; render(); }
  });
  $('#search').addEventListener('input', (e) => { state.query = e.target.value; render(); });

  $$('.tab').forEach((b) => b.addEventListener('click', () => setTab(b.getAttribute('data-tab'))));

  /* ============================================================
     11c. BILD-ZUSCHNITT
     ============================================================ */
  const crop = {
    img: new Image(), iw: 0, ih: 0, fw: 0, fh: 0,
    base: 1,    s: 1, tx: 0, ty: 0, aspect: 1.6,
    onDone: null, src: '', prevSheet: false
  };

  function cropOpen(src, onDone) {
    crop.onDone = onDone;
    crop.src = src;
    crop.s = 1; crop.tx = 0; crop.ty = 0; crop.aspect = 1.6;
    // Detail-Blatt darunter ausblenden, sonst stehen zwei Sheets übereinander
    crop.prevSheet = !$('#sheet').hidden;
    if (crop.prevSheet) $('#sheet').hidden = true;
    const im = $('#cropImg');
    const img = new Image();
    img.onload = () => {
      crop.img = img;
      crop.iw = img.naturalWidth || img.width;
      crop.ih = img.naturalHeight || img.height;
      im.src = src;
      $('#cropSheet').hidden = false;
      $('#scrim').hidden = false;
      document.body.style.overflow = 'hidden';
      $('#cropZoom').value = 1;
      $$('#cropAspects .cchip').forEach((c) => c.classList.toggle('is-on', Math.abs(parseFloat(c.getAttribute('data-aspect')) - 1.6) < 0.01));
      requestAnimationFrame(() => { cropLayout(); });
    };
    img.onerror = () => { toast('Bild nicht lesbar'); cropRelease(); };
    img.src = src;
  }

  function cropRelease() {
    if (crop.src && crop.src.indexOf('blob:') === 0) { try { URL.revokeObjectURL(crop.src); } catch (e) {} }
    crop.src = '';
  }

  function cropLayout() {
    const f = $('#cropFrame');
    crop.fw = f.clientWidth || 320;
    crop.fh = Math.round(crop.fw / crop.aspect);
    f.style.height = crop.fh + 'px';
    crop.base = Math.max(crop.fw / crop.iw, crop.fh / crop.ih);
    crop.s = 1; crop.tx = 0; crop.ty = 0;
    $('#cropZoom').value = 1;
    cropUpdate();
  }

  function cropUpdate() {
    const im = $('#cropImg');
    const dw = crop.iw * crop.base * crop.s;
    const dh = crop.ih * crop.base * crop.s;
    const maxX = Math.max(0, (dw - crop.fw) / 2);
    const maxY = Math.max(0, (dh - crop.fh) / 2);
    crop.tx = Math.min(maxX, Math.max(-maxX, crop.tx));
    crop.ty = Math.min(maxY, Math.max(-maxY, crop.ty));
    im.style.width = dw + 'px';
    im.style.height = dh + 'px';
    im.style.transform = 'translate(' + crop.tx.toFixed(2) + 'px,' + crop.ty.toFixed(2) + 'px) translate(-50%,-50%)';
  }

  function cropSetScale(v) {
    crop.s = Math.min(6, Math.max(1, v));
    $('#cropZoom').value = crop.s;
    cropUpdate();
  }

  function cropRect() {
    const k = crop.base * crop.s;
    const dw = crop.iw * k, dh = crop.ih * k;
    const left = (crop.fw - dw) / 2 + crop.tx;
    const top = (crop.fh - dh) / 2 + crop.ty;
    let sx = -left / k, sy = -top / k;
    let sw = crop.fw / k, sh = crop.fh / k;
    sx = Math.min(Math.max(0, sx), Math.max(0, crop.iw - sw));
    sy = Math.min(Math.max(0, sy), Math.max(0, crop.ih - sh));
    return { sx: sx, sy: sy, sw: Math.min(sw, crop.iw), sh: Math.min(sh, crop.ih) };
  }

  function cropRender(r, maxEdge, q) {
    const scale = Math.min(1, maxEdge / Math.max(r.sw, r.sh));
    const cw = Math.max(1, Math.round(r.sw * scale));
    const ch = Math.max(1, Math.round(r.sh * scale));
    const cv = document.createElement('canvas');
    cv.width = cw; cv.height = ch;
    const ctx = cv.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(crop.img, r.sx, r.sy, r.sw, r.sh, 0, 0, cw, ch);
    return cv.toDataURL('image/jpeg', q);
  }

  function cropClose() {
    $('#cropSheet').hidden = true;
    cropRelease();
    if (crop.prevSheet) { $('#sheet').hidden = false; crop.prevSheet = false; }
    const anyOpen = !$('#sheet').hidden || !$('#menuSheet').hidden || !$('#colSheet').hidden;
    if (!anyOpen) { $('#scrim').hidden = true; document.body.style.overflow = ''; }
  }

  /* Gesten: Touch-first (1 Finger ziehen, 2 Finger zoomen), Maus separat */
  const cFrame = $('#cropFrame');
  const g = { mode: null, x: 0, y: 0, tx: 0, ty: 0, d0: 1, s0: 1, mx: 0, my: 0 };

  function frameCenter() {
    const r = cFrame.getBoundingClientRect();
    return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
  }
  function tdist(t) { return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY); }
  function tmid(t) { return { x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 }; }

  cFrame.addEventListener('touchstart', (e) => {
    if (e.touches.length >= 2) {
      g.mode = 'pinch';
      g.d0 = tdist(e.touches) || 1;
      g.s0 = crop.s;
      const m = tmid(e.touches), c = frameCenter();
      g.mx = m.x - c.cx; g.my = m.y - c.cy;
      g.tx = crop.tx; g.ty = crop.ty;
    } else if (e.touches.length === 1) {
      g.mode = 'drag';
      g.x = e.touches[0].clientX; g.y = e.touches[0].clientY;
      g.tx = crop.tx; g.ty = crop.ty;
    }
  }, { passive: true });

  cFrame.addEventListener('touchmove', (e) => {
    if (g.mode === 'pinch' && e.touches.length >= 2) {
      e.preventDefault();
      const k = (tdist(e.touches) || g.d0) / g.d0;
      const ns = Math.min(6, Math.max(1, g.s0 * k));
      const f = ns / g.s0;
      crop.s = ns;
      // um den Punkt zwischen den Fingern zoomen
      crop.tx = g.mx - (g.mx - g.tx) * f;
      crop.ty = g.my - (g.my - g.ty) * f;
      const z = $('#cropZoom'); if (z) z.value = ns;
      cropUpdate();
    } else if (g.mode === 'drag' && e.touches.length === 1) {
      e.preventDefault();
      crop.tx = g.tx + (e.touches[0].clientX - g.x);
      crop.ty = g.ty + (e.touches[0].clientY - g.y);
      cropUpdate();
    }
  }, { passive: false });

  cFrame.addEventListener('touchend', (e) => {
    if (e.touches.length === 1) {
      g.mode = 'drag';
      g.x = e.touches[0].clientX; g.y = e.touches[0].clientY;
      g.tx = crop.tx; g.ty = crop.ty;
    } else if (!e.touches.length) {
      g.mode = null;
    }
  }, { passive: true });
  cFrame.addEventListener('touchcancel', () => { g.mode = null; }, { passive: true });

  /* Maus (Desktop) */
  let mDown = false, mx0 = 0, my0 = 0, mtx = 0, mty = 0;
  cFrame.addEventListener('mousedown', (e) => {
    mDown = true; mx0 = e.clientX; my0 = e.clientY; mtx = crop.tx; mty = crop.ty;
    e.preventDefault();
  });
  window.addEventListener('mousemove', (e) => {
    if (!mDown) return;
    crop.tx = mtx + (e.clientX - mx0);
    crop.ty = mty + (e.clientY - my0);
    cropUpdate();
  });
  window.addEventListener('mouseup', () => { mDown = false; });
  cFrame.addEventListener('wheel', (e) => {
    e.preventDefault();
    cropSetScale(crop.s * (e.deltaY < 0 ? 1.08 : 0.92));
  }, { passive: false });

  $('#cropZoom').addEventListener('input', (e) => cropSetScale(parseFloat(e.target.value)));
  $('#cropReset').addEventListener('click', () => { cropLayout(); });
  $('#cropCancel').addEventListener('click', () => { cropClose(); crop.onDone = null; });
  $('#cropAspects').addEventListener('click', (e) => {
    const c = e.target.closest('[data-aspect]');
    if (!c) return;
    crop.aspect = parseFloat(c.getAttribute('data-aspect')) || 1.6;
    $$('#cropAspects .cchip').forEach((x) => x.classList.toggle('is-on', x === c));
    cropLayout();
  });
  $('#cropApply').addEventListener('click', () => {
    let r = cropRect();
    if (!r.sw || !r.sh || r.sw < 8 || r.sh < 8) { cropLayout(); r = cropRect(); }
    let out;
    try {
      out = { store: cropRender(r, 1400, 0.82) };
      if (!out.store || out.store.length < 2000) { cropLayout(); r = cropRect(); out = { store: cropRender(r, 1400, 0.82) }; }
    } catch (e) { toast('Zuschneiden fehlgeschlagen'); return; }
    if (!out.store || out.store.length < 2000) { toast('Zuschneiden fehlgeschlagen'); return; }
    const cb = crop.onDone;
    cropClose();
    crop.onDone = null;
    if (cb) cb(out);
  });

  /* ============================================================
     11d. AUTOMATISCHE BACKUPS (rollierende Snapshots in der App)
     ============================================================ */
  const BK = { timer: null, lastSig: '', lastAt: 0, max: 3 };

  function isUserData(store) { return !store || store === STORE || store === C_STORE; }

  function dataSignature() {
    const a = state.sounds.map((s) => s.id + ':' + s.updatedAt).sort().join(',');
    const b = state.collections.map((c) => c.id + ':' + c.name).sort().join(',');
    return a + '|' + b;
  }

  async function snapshot(reason) {
    const sig = dataSignature();
    if ((reason === 'auto' || !reason) && sig === BK.lastSig) return;
    if (!state.sounds.length && !state.collections.length) return;
    let payload;
    try { payload = JSON.stringify({ sounds: state.sounds, collections: state.collections }); }
    catch (e) { return; }
    const rec = {
      id: 'bk_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      at: now(), reason: reason || 'auto', count: state.sounds.length,
      bytes: payload.length, data: payload
    };
    try {
      await dbPut(rec, BK_STORE);
      BK.lastSig = sig; BK.lastAt = rec.at;
      localStorage.setItem('pb.lastBackup', String(rec.at));
      await pruneBackups();
      paintBackupInfo();
    } catch (e) { /* Speicher voll — still bleiben, Daten sind ja schon gespeichert */ }
  }

  async function pruneBackups() {
    const all = (await dbAll(BK_STORE)).sort((a, b) => b.at - a.at);
    for (const old of all.slice(BK.max)) await dbDel(old.id, BK_STORE);
  }

  function markDirty() {
    clearTimeout(BK.timer);
    BK.timer = setTimeout(() => { snapshot('auto'); }, 4000);
  }

  function paintBackupInfo() {
    const el = $('#bkInfo');
    if (!el) return;
    const t = parseInt(localStorage.getItem('pb.lastBackup') || '0', 10);
    el.textContent = t
      ? 'Letzte Sicherung ' + new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) + ' · automatisch'
      : 'Noch keine Sicherung';
  }

  async function openBackups() {
    openSheetRaw('#bkSheet');
    const box = $('#bkList');
    box.innerHTML = '<div class="col-empty">Lade …</div>';
    const list = (await dbAll(BK_STORE)).sort((a, b) => b.at - a.at);
    if (!list.length) {
      box.innerHTML = '<div class="col-empty">Noch keine Sicherung. Sobald du etwas speicherst, legt Patchbook automatisch Stände an.</div>';
      return;
    }
    box.innerHTML = list.map((b) => {
      const d = new Date(b.at);
      const time = d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) + ' · ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
      return '<div class="col-row">' +
        '<div class="bk-meta"><strong>' + time + '</strong><small>' + b.count + ' Sounds · ' + Math.round(b.bytes / 1024) + ' KB' + (b.reason && b.reason !== 'auto' ? ' · ' + esc(b.reason) : '') + '</small></div>' +
        '<button class="btn btn-ghost bk-restore" data-restore="' + b.id + '">' + tx('Laden') + '</button>' +
        '</div>';
    }).join('');
    localizeDom($('#bkSheet'));
  }

  async function restoreBackup(id) {
    const rec = (await dbAll(BK_STORE)).find((x) => x.id === id);
    if (!rec) return;
    const d = new Date(rec.at).toLocaleString('de-DE');
    if (!confirm(tx('Stand vom {d} wiederherstellen?\nDer jetzige Stand wird vorher gesichert.', { d: d }))) return;
    await snapshot('vor Wiederherstellung');
    let parsed;
    try { parsed = JSON.parse(rec.data); } catch (e) { toast('Sicherung unlesbar'); return; }
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction([STORE, C_STORE], 'readwrite');
      tx.objectStore(STORE).clear();
      tx.objectStore(C_STORE).clear();
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    for (const s of (parsed.sounds || [])) await dbPut(s);
    for (const c of (parsed.collections || [])) await dbPut(c, C_STORE);
    state.sounds = await dbAll();
    state.collections = await dbAll(C_STORE);
    closeSheet();
    render();
    toast('Stand wiederhergestellt');
  }

  $('#bkList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-restore]');
    if (!b) return;
    restoreBackup(b.getAttribute('data-restore'));
  });
  $('#bkClear').addEventListener('click', async () => {
    if (!confirm('Alle Sicherungen löschen?')) return;
    for (const b of await dbAll(BK_STORE)) await dbDel(b.id, BK_STORE);
    openBackups();
    toast('Sicherungen gelöscht');
  });

  /* ============================================================
     11e. TEILEN PER LINK + GAST-ANSICHT
     ============================================================ */
  const share = { scope: 'all', photos: false, url: '' };
  const guest = { payload: null, pick: new Set() };

  function bytesToB64u(bytes) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + chunk, bytes.length)));
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64uToBytes(s) {
    let t = s.replace(/-/g, '+').replace(/_/g, '/');
    while (t.length % 4) t += '=';
    const bin = atob(t);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function packShare(obj) {
    const raw = new TextEncoder().encode(JSON.stringify(obj));
    if (typeof CompressionStream === 'undefined') return 'p1.' + bytesToB64u(raw);
    try {
      const st = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      const buf = new Uint8Array(await new Response(st).arrayBuffer());
      return 'd1.' + bytesToB64u(buf);
    } catch (e) {
      return 'p1.' + bytesToB64u(raw);
    }
  }

  async function unpackShare(str) {
    const method = str.charAt(0);
    const payload = str.slice(str.indexOf('.') + 1);
    const bytes = b64uToBytes(payload);
    let json;
    if (method === 'd' && typeof DecompressionStream !== 'undefined') {
      const st = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      json = await new Response(st).text();
    } else {
      json = new TextDecoder().decode(bytes);
    }
    return JSON.parse(json);
  }

  function shareCandidates() {
    const sc = share.scope;
    if (sc === 'all') return state.sounds.slice();
    if (sc.indexOf('c:') === 0) return state.sounds.filter((s) => s.collectionId === sc.slice(2));
    if (sc.indexOf('s:') === 0) {
      const name = sc.slice(2).toLowerCase();
      return state.sounds.filter((s) => (s.synth || '').trim().toLowerCase() === name);
    }
    return [];
  }

  function scopeLabel() {
    const sc = share.scope;
    if (sc === 'all') return 'Alle Sounds';
    if (sc.indexOf('c:') === 0) {
      const c = state.collections.find((x) => x.id === sc.slice(2));
      return c ? 'Collection „' + c.name + '“' : 'Collection';
    }
    if (sc.indexOf('s:') === 0) return sc.slice(2);
    return 'Auswahl';
  }

  function renderShareScope() {
    const box = $('#shareScope');
    const cols = state.collections.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
    const synthSet = {};
    state.sounds.forEach((s) => { const k = (s.synth || '').trim(); if (k) synthSet[k] = (synthSet[k] || 0) + 1; });
    const synths = Object.keys(synthSet).sort((a, b) => a.localeCompare(b, 'de'));

    const chip = (id, label, n) => '<button class="cchip' + (share.scope === id ? ' is-on' : '') + '" data-scope="' + esc(id) + '">' + esc(label) + (n ? ' · ' + n : '') + '</button>';
    let html = chip('all', tx('Alle Sounds'), state.sounds.length);
    cols.forEach((c) => {
      const n = state.sounds.filter((s) => s.collectionId === c.id).length;
      if (n) html += chip('c:' + c.id, c.name, n);
    });
    synths.forEach((sy) => html += chip('s:' + sy, sy, synthSet[sy]));
    box.innerHTML = html;
    localizeDom($('#shareSheet'));
    const n = shareCandidates().length;
    $('#shareCount').textContent = n ? tx('{n} Sounds ausgewählt', { n: n }) : tx('keine Sounds in dieser Auswahl');
    $('#shareMake').disabled = !n;
    $('#shareOut').hidden = true;
    share.url = '';
  }

  async function makeShareLink() {
    const items = shareCandidates();
    if (!items.length) return;
    const colName = (id) => (state.collections.find((c) => c.id === id) || {}).name || '';
    const payload = {
      v: 1, at: now(), from: 'Patchbook', scope: scopeLabel(),
      sounds: items.map((s) => {
        const o = {
          n: s.name || '', s: s.synth || '', p: s.preset || '', a: s.audio || '',
          t: s.notes || '', f: s.favorite ? 1 : 0, c: colName(s.collectionId)
        };
        if (share.photos && s.image) o.i = s.image;
        return o;
      })
    };
    const packed = await packShare(payload);
    const url = location.origin + location.pathname + '#g=' + packed;
    share.url = url;
    $('#shareUrl').value = url;
    $('#shareOut').hidden = false;
    const box = $('#shareHint');
    box.classList.remove('warn');
    if (url.length > 12000) {
      box.classList.add('warn');
      box.textContent = tx('Der Link ist sehr lang ({k} KB) — manche Messenger kürzen ihn. Tipp: Fotos ausschalten oder weniger Sounds wählen.', { k: Math.round(url.length / 1024) });
    } else {
      box.textContent = tx('{n} Sounds · {k} KB Link', { n: items.length, k: Math.round(url.length / 1024) }) + (share.photos ? tx(' · mit Fotos') : tx(' · ohne Fotos'));
    }
  }

  async function copyShareLink() {
    if (!share.url) return;
    try {
      await navigator.clipboard.writeText(share.url);
      toast('Link kopiert');
    } catch (e) {
      const t = $('#shareUrl');
      t.select(); t.setSelectionRange(0, 99999);
      try { document.execCommand('copy'); toast('Link kopiert'); } catch (e2) { toast('Kopieren nicht möglich — Text manuell markieren'); }
    }
  }

  /* ---- Gast-Ansicht ---- */
  function openGuest(payload) {
    guest.payload = payload;
    guest.pick = new Set((payload.sounds || []).map((_, i) => i));
    const box = $('#guestBody');
    const items = payload.sounds || [];
    const when = payload.at ? new Date(payload.at).toLocaleDateString('de-DE') : '';
    let html = '' +
      '<div class="guest-head">' +
        '<div class="guest-badge">Gast-Ansicht</div>' +
        '<h2 class="guest-title">' + esc(payload.scope || 'Geteilte Patches') + '</h2>' +
        '<p class="guest-sub">' + tx('{n} Patches geteilt', { n: items.length }) + (when ? ' · ' + when : '') + '. ' + tx('Nichts wird gespeichert, bis du es übernimmst.') + '</p>' +
      '</div>';
    html += '<div class="guest-list">';
    items.forEach((g, i) => {
      const meta = [g.s, g.p ? '#' + g.p : '', g.c].filter(Boolean).join(' · ');
      html += '<label class="guest-row">' +
        '<input type="checkbox" class="guest-check" data-gi="' + i + '"' + (guest.pick.has(i) ? ' checked' : '') + '>' +
        '<div class="guest-info"><strong>' + esc(g.n || 'Ohne Namen') + '</strong><small>' + esc(meta || '—') + '</small></div>' +
        (g.a ? '<button type="button" class="guest-play" data-gplay="' + i + '" aria-label="Play">' + playBtnSvg(false) + '</button>' : '') +
        '</label>';
    });
    html += '</div>';
    html += '<div class="guest-actions">' +
      '<button class="btn btn-primary" id="guestImport">Ausgewählte übernehmen</button>' +
      '<button class="btn btn-ghost" data-close-sheet>Schließen</button>' +
      '</div>' +
      '<p class="guest-note">Geteilte Links enthalten Preset-Daten und Audio-Links. Fotos werden nur mitgeschickt, wenn sie beim Teilen aktiviert wurden. Wichtig: Der Import landet im Speicher der App, in der du den Link öffnest (Home-Screen-App und Safari haben getrennte Speicher — öffne den Link am besten in derselben Ansicht, in der du Patchbook nutzt).</p>';
    box.innerHTML = html;
    openSheetRaw('#guestSheet');
  }

  async function importGuestSelection() {
    const items = guest.payload && guest.payload.sounds ? guest.payload.sounds : [];
    const targets = items.filter((_, i) => guest.pick.has(i));
    if (!targets.length) { toast('Nichts ausgewählt'); return; }
    const maxOrder = state.sounds.reduce((m, s) => Math.max(m, s.order || 0), 0);
    const colCache = {};
    const findCol = (name) => {
      if (!name) return '';
      const key = name.trim().toLowerCase();
      if (colCache[key] !== undefined) return colCache[key];
      let c = state.collections.find((x) => (x.name || '').trim().toLowerCase() === key);
      if (!c) {
        c = { id: 'c_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: name.trim(), order: state.collections.length + 1, createdAt: now() };
        state.collections.push(c);
        dbPut(c, C_STORE);
      }
      colCache[key] = c.id;
      return c.id;
    };
    let n = 0;
    for (const g of targets) {
      const rec = {
        id: uid(),
        name: g.n || 'Ohne Namen',
        synth: g.s || '',
        preset: g.p || '',
        audio: g.a || '',
        notes: g.t || '',
        image: g.i || null,
        favorite: !!g.f,
        collectionId: findCol(g.c),
        order: maxOrder + (++n),
        createdAt: now(),
        updatedAt: now(),
        schema: 1
      };
      await dbPut(rec);
      state.sounds.push(rec);
    }
    closeSheet();
    render();
    toast(tx('{n} Patch(es) übernommen', { n: n }));
  }

  $('#guestBody').addEventListener('change', (e) => {
    const c = e.target.closest('[data-gi]');
    if (!c) return;
    const i = parseInt(c.getAttribute('data-gi'), 10);
    if (c.checked) guest.pick.add(i); else guest.pick.delete(i);
  });
  $('#guestBody').addEventListener('click', (e) => {
    const p = e.target.closest('[data-gplay]');
    if (p) {
      e.preventDefault();
      const i = p.getAttribute('data-gplay');
      const g = guest.payload.sounds[parseInt(i, 10)];
      const url = playableUrl(g.a);
      if (!url) { toast('Kein Audio-Link'); return; }
      if (player.id === 'g_' + i) {
        if (audio.paused) audio.play().catch(onAudioError); else audio.pause();
        paintPlayState();
        return;
      }
      stopAll();
      player.id = 'g_' + i;
      audio.src = url;
      audio.play().catch(onAudioError);
      paintPlayState();
      return;
    }
    if (e.target.closest('#guestImport')) importGuestSelection();
    else if (e.target.closest('[data-close-sheet]')) closeSheet();
  });

  async function checkIncomingShare() {
    const h = location.hash || '';
    const m = h.match(/[#&]g=([^&]+)/);
    if (!m) return;
    try {
      const payload = await unpackShare(decodeURIComponent(m[1]));
      if (payload && Array.isArray(payload.sounds)) openGuest(payload);
      else toast('Geteilter Link enthält keine Patches');
    } catch (e) {
      toast('Geteilter Link ist unlesbar oder beschädigt');
    }
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  }

  function openSheetRaw(sel) {
    $(sel).hidden = false;
    $('#scrim').hidden = false;
    document.body.style.overflow = 'hidden';
    localizeDom($(sel));
  }

  /* ---- Speicherhinweis (Safari vs. Home-Screen-App) ---- */
  function showStorageHint() {
    const el = $('#emptyHint');
    if (!el) return;
    el.hidden = state.sounds.length > 0;
  }

  function openHelp() {
    openSheetRaw('#helpSheet');
  }

  /* ---- Zwischenablage-Brücke (Safari ↔ Home-Screen-App) ---- */
  function backupPayload() {
    return {
      app: 'patchbook', version: APP_VERSION, exportedAt: new Date().toISOString(),
      sounds: state.sounds, collections: state.collections
    };
  }

  async function copyBackupToClipboard() {
    const json = JSON.stringify(backupPayload());
    let ok = false;
    try { await navigator.clipboard.writeText(json); ok = true; } catch (e) { ok = false; }
    if (!ok) {
      const ta = document.createElement('textarea');
      ta.value = json;
      ta.style.position = 'fixed'; ta.style.top = '-1000px'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
    }
    toast(ok ? 'Backup kopiert' : 'Kopieren nicht möglich');
    if (ok) closeSheet();
  }

  async function importFromClipboard() {
    let txt = '';
    try { txt = await navigator.clipboard.readText(); } catch (e) { txt = ''; }
    if (!txt || !txt.trim()) {
      // Fallback: manuell einfügen lassen
      const inp = prompt(tx('Zwischenablage ist leer') + ' — ' + tx('Text hier einfügen:'));
      if (!inp) return;
      txt = inp;
    }
    txt = txt.trim();
    const m = txt.match(/[#&]g=([^&\s]+)/);
    if (m) {
      try {
        const payload = await unpackShare(decodeURIComponent(m[1]));
        if (payload && Array.isArray(payload.sounds)) { closeSheet(); openGuest(payload); return; }
      } catch (e) { /* weiter unten als JSON probieren */ }
    }
    let parsed = null;
    try { parsed = JSON.parse(txt); } catch (e) { parsed = null; }
    if (parsed) { await applyBackupObject(parsed); return; }
    toast('Kein gültiges Backup in der Zwischenablage');
  }

  /* ============================================================
     11f. TUTORIAL (Home-Screen)
     ============================================================ */
  const TUT_STEPS = 5;
  let tutIdx = 0;

  function renderTut() {
    const n = tutIdx + 1;
    $('#tutCounter').textContent = n + ' / ' + TUT_STEPS;
    const img = $('#tutImg');
    img.src = 'tuto/step' + n + '.jpg?v=2';
    img.alt = t('tut.' + n + 't');
    $('#tutTitle').textContent = t('tut.' + n + 't');
    $('#tutText').textContent = t('tut.' + n + 'b');
    let dots = '';
    for (let i = 0; i < TUT_STEPS; i++) dots += '<span class="tut-dot' + (i === tutIdx ? ' on' : '') + '"></span>';
    $('#tutDots').innerHTML = dots;
    $('#tutPrev').style.display = tutIdx === 0 ? 'none' : '';
    document.querySelector('.tut-nav').classList.toggle('single', tutIdx === 0);
    $('#tutNext').textContent = tutIdx === TUT_STEPS - 1 ? t('tut.start') : t('tut.next');
    $('#tutSkip').style.visibility = tutIdx === TUT_STEPS - 1 ? 'hidden' : 'visible';
    $('#tutSheet').scrollTop = 0;
  }

  function openTut() {
    tutIdx = 0;
    renderTut();
    openSheetRaw('#tutSheet');
  }

  function closeTut() {
    localStorage.setItem('pb.tut', 'done');
    closeSheet();
  }

  $('#tutNext').addEventListener('click', () => {
    if (tutIdx >= TUT_STEPS - 1) { closeTut(); return; }
    tutIdx++; renderTut();
  });
  $('#tutPrev').addEventListener('click', () => { if (tutIdx > 0) { tutIdx--; renderTut(); } });
  $('#tutSkip').addEventListener('click', closeTut);
  $('#tutClose').addEventListener('click', closeTut);
  $('#menuTutorial').addEventListener('click', () => { $('#menuSheet').hidden = true; openTut(); });


  /* ============================================================
     11g. MIKROFON-AUFNAHME (lokal gespeichert)
     ============================================================ */
  const REC_HTML =
    '<button type="button" class="rec-btn" data-rec-start>' +
      '<span class="rec-dot"></span><span data-rec-label>Mit Mikrofon aufnehmen</span>' +
    '</button>' +
    '<div class="rec-live" data-rec-live hidden>' +
      '<span class="rec-time" data-rec-time>0:00</span>' +
      '<div class="rec-meter"><i></i></div>' +
      '<button type="button" class="rec-stop" data-rec-stop>Stop</button>' +
    '</div>' +
    '<div class="rec-play" data-rec-play hidden>' +
      '<div class="rec-mini">' +
        '<button type="button" class="rec-playbtn" data-rec-toggle aria-label="Play">' +
          '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>' +
        '</button>' +
        '<div class="rec-bar"><i></i></div>' +
        '<span class="rec-dur" data-rec-dur>0:00</span>' +
      '</div>' +
      '<button type="button" class="rec-del" data-rec-del>Aufnahme verwerfen</button>' +
    '</div>' +
    '<audio data-rec-audio preload="metadata" playsinline></audio>';

  function mountRecorder(host, initialUrl, onSave) {
    if (!host) return null;
    host.innerHTML = REC_HTML;
    const q = (sel) => host.querySelector(sel);
    const startBtn = q('[data-rec-start]');
    const live = q('[data-rec-live]');
    const play = q('[data-rec-play]');
    const audioEl = q('[data-rec-audio]');
    const timeEl = q('[data-rec-time]');
    const bar = q('.rec-meter i');
    const label = q('[data-rec-label]');
    let mr = null, chunks = [], t0 = 0, iv = null, stream = null, actx = null;

    function teardown() {
      if (iv) { clearInterval(iv); iv = null; }
      if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
      if (actx) { try { actx.close(); } catch (e) {} actx = null; }
      live.hidden = true;
      startBtn.hidden = false;
      timeEl.textContent = '0:00';
      if (bar) bar.style.width = '6%';
    }

    function setExisting(url) {
      try { audioEl.pause(); audioEl.currentTime = 0; } catch (e) {}
      if (playBar) playBar.style.width = '0%';
      if (durEl) durEl.textContent = '0:00';
      if (url) {
        audioEl.src = url;
        play.hidden = false;
        label.textContent = tx('Neu aufnehmen');
      } else {
        audioEl.removeAttribute('src');
        play.hidden = true;
        label.textContent = tx('Mit Mikrofon aufnehmen');
      }
    }

    function stopRec() {
      if (mr && mr.state !== 'inactive') {
        try { mr.stop(); } catch (e) { teardown(); }
      } else {
        teardown();
      }
    }

    async function startRec() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('Mikrofon nicht verfügbar'); return; }
      if (!window.MediaRecorder) { toast('Aufnahme nicht möglich'); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (e) { toast('Kein Zugriff aufs Mikrofon'); return; }

      let mime = '';
      ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].some((t) => {
        if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) { mime = t; return true; }
        return false;
      });
      try {
        mr = mime ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 64000 }) : new MediaRecorder(stream);
      } catch (e) {
        try { mr = new MediaRecorder(stream); } catch (e2) { toast('Aufnahme nicht möglich'); teardown(); return; }
      }

      chunks = [];
      mr.ondataavailable = (ev) => { if (ev.data && ev.data.size) chunks.push(ev.data); };
      mr.onstop = () => {
        const type = (mr && mr.mimeType) || mime || 'audio/mp4';
        const secs = Math.max(1, Math.round((Date.now() - t0) / 1000));
        const blob = new Blob(chunks, { type: type });
        mr = null;
        teardown();
        if (!blob.size) { toast('Nichts aufgenommen'); return; }
        const rd = new FileReader();
        rd.onload = () => {
          const url = String(rd.result);
          setExisting(url);
          if (onSave) onSave(url, type, secs);
        };
        rd.readAsDataURL(blob);
      };

      // Pegelanzeige
      try {
        actx = new (window.AudioContext || window.webkitAudioContext)();
        const src = actx.createMediaStreamSource(stream);
        const an = actx.createAnalyser();
        an.fftSize = 512;
        src.connect(an);
        const buf = new Uint8Array(an.frequencyBinCount);
        mr.__an = an; mr.__buf = buf;
      } catch (e) { /* ohne Pegel weiter */ }

      t0 = Date.now();
      try { mr.start(); } catch (e) { toast('Aufnahme nicht möglich'); teardown(); return; }

      startBtn.hidden = true;
      play.hidden = true;
      live.hidden = false;

      iv = setInterval(() => {
        const sec = Math.floor((Date.now() - t0) / 1000);
        timeEl.textContent = Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
        if (mr && mr.__an && bar) {
          mr.__an.getByteFrequencyData(mr.__buf);
          let sum = 0;
          for (let i = 0; i < mr.__buf.length; i++) sum += mr.__buf[i];
          const lvl = Math.min(1, (sum / mr.__buf.length) / 80);
          bar.style.width = Math.round(6 + lvl * 94) + '%';
        }
        if (sec >= 120) stopRec();
      }, 100);
    }

    const toggleBtn = q('[data-rec-toggle]');
    const playBar = q('.rec-bar i');
    const durEl = q('[data-rec-dur]');
    const fmtS = (v) => {
      if (!isFinite(v) || v <= 0) return '0:00';
      const m = Math.floor(v / 60), sec = Math.floor(v % 60);
      return m + ':' + String(sec).padStart(2, '0');
    };
    const syncDur = () => { if (audioEl.readyState >= 1) durEl.textContent = fmtS(audioEl.duration); };
    audioEl.addEventListener('loadedmetadata', syncDur);
    audioEl.addEventListener('durationchange', syncDur);
    setTimeout(syncDur, 250); setTimeout(syncDur, 1200);
    audioEl.addEventListener('timeupdate', () => {
      const p = audioEl.duration ? (audioEl.currentTime / audioEl.duration) : 0;
      playBar.style.width = Math.max(0, Math.min(100, p * 100)) + '%';
    });
    const stopPlay = () => {
      audioEl.pause();
      toggleBtn.classList.remove('playing');
      toggleBtn.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>';
    };
    audioEl.addEventListener('ended', () => { stopPlay(); audioEl.currentTime = 0; playBar.style.width = '0%'; });
    toggleBtn.addEventListener('click', () => {
      if (audioEl.paused) {
        audioEl.play();
        toggleBtn.classList.add('playing');
        toggleBtn.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';
      } else {
        stopPlay();
      }
    });

    startBtn.addEventListener('click', startRec);
    q('[data-rec-stop]').addEventListener('click', stopRec);
    q('[data-rec-del]').addEventListener('click', () => {
      setExisting('');
      if (onSave) onSave(null, '', 0);
    });
    setExisting(initialUrl || '');
    return { reset() { teardown(); setExisting(''); }, stop: stopRec };
  }

  /* ============================================================
     12. MENÜ: Backup / Einstellungen
     ============================================================ */
  $('#btnMenu').addEventListener('click', async () => {
    $('#menuSheet').hidden = false;
    $('#scrim').hidden = false;
    document.body.style.overflow = 'hidden';

    $('#verInfo').textContent = 'Patchbook ' + APP_VERSION;
    try {
      const est = await navigator.storage.estimate();
      const used = (est.usage || 0) / 1048576;
      $('#storageInfo').textContent = tx('{n} Sounds · {m} MB belegt · lokal auf dem Gerät', { n: state.sounds.length, m: used.toFixed(1) });
    } catch (e) {
      $('#storageInfo').textContent = tx('{n} Sounds · lokal auf dem Gerät', { n: state.sounds.length });
    }
    paintBackupInfo();
    applyLang();
    localizeDom($('#menuSheet'));
    if (guest.payload === null && getLang() === 'en') localizeDom(document.body);
  });
  $('#menuClose').addEventListener('click', () => { closeSheet(); });
  $('#menuCollections').addEventListener('click', () => { $('#menuSheet').hidden = true; openCollections(false); });
  $('#menuShare').addEventListener('click', () => {
    $('#menuSheet').hidden = true;
    share.scope = 'all'; share.photos = false;
    const ph = $('#sharePhotos'); if (ph) ph.checked = false;
    renderShareScope();
    openSheetRaw('#shareSheet');
  });
  $('#menuBackups').addEventListener('click', () => { $('#menuSheet').hidden = true; openBackups(); });

  /* Teilen-Sheet */
  $('#shareScope').addEventListener('click', (e) => {
    const c = e.target.closest('[data-scope]');
    if (!c) return;
    share.scope = c.getAttribute('data-scope');
    renderShareScope();
  });
  $('#sharePhotos').addEventListener('change', (e) => {
    share.photos = e.target.checked;
    $('#shareOut').hidden = true;
  });
  $('#shareMake').addEventListener('click', makeShareLink);
  $('#shareCopy').addEventListener('click', copyShareLink);
  $('#shareSend').addEventListener('click', async () => {
    if (!share.url) return;
    if (navigator.share) {
      try { await navigator.share({ title: 'Patchbook Patches', text: 'Patches für Patchbook', url: share.url }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    copyShareLink();
  });

  $('#menuExport').addEventListener('click', async () => {
    const data = {
      app: 'patchbook', version: APP_VERSION, exportedAt: new Date().toISOString(),
      sounds: state.sounds
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const fname = 'patchbook-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    try {
      if (navigator.canShare) {
        const file = new File([blob], fname, { type: 'application/json' });
        if (navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({ files: [file], title: 'Patchbook Backup' });
            toast('Backup geteilt');
            return;
          } catch (shareErr) {
            // Nutzer hat abgebrochen → nicht zusätzlich herunterladen
            if (shareErr && shareErr.name === 'AbortError') { toast('Export abgebrochen'); return; }
            // anderer Fehler → Download-Fallback
          }
        }
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = fname;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast('Backup exportiert');
    } catch (e) { toast('Export abgebrochen'); }
  });

  $('#menuImport').addEventListener('click', () => $('#importInput').click());

  async function applyBackupObject(parsed) {
    const incoming = Array.isArray(parsed) ? parsed : (parsed && parsed.sounds);
    if (!Array.isArray(incoming)) throw new Error('Format');
    const cols = (parsed && parsed.collections) || [];
    let added = 0, updated = 0;
    const maxOrder = state.sounds.reduce((m, s) => Math.max(m, s.order || 0), 0);
    let k = 0;
    // Collections aus dem Backup ergänzen
    for (const c of cols) {
      if (!c || !c.name) continue;
      const exists = state.collections.find((x) => (x.name || '').toLowerCase() === String(c.name).toLowerCase());
      if (!exists) {
        const rec = { id: c.id || uid(), name: c.name, order: c.order || (state.collections.length + 1), createdAt: c.createdAt || now() };
        await dbPut(rec, C_STORE);
        state.collections.push(rec);
      }
    }
    for (const inc of incoming) {
      if (!inc || typeof inc !== 'object') continue;
      const rec = {
        id: inc.id || uid(),
        name: inc.name || 'Ohne Namen',
        synth: inc.synth || '',
        preset: inc.preset || '',
        audio: inc.audio || '',
        notes: inc.notes || '',
        image: inc.image || null,
        favorite: !!inc.favorite,
        collectionId: inc.collectionId || '',
        order: inc.order || (maxOrder + (++k)),
        createdAt: inc.createdAt || now(),
        updatedAt: inc.updatedAt || now(),
        schema: 1
      };
      const existing = state.sounds.find((s) => s.id === rec.id);
      if (existing) {
        if ((rec.updatedAt || 0) > (existing.updatedAt || 0)) {
          Object.assign(existing, rec);
          await dbPut(existing);
          updated++;
        }
      } else {
        await dbPut(rec);
        state.sounds.push(rec);
        added++;
      }
    }
    render();
    toast(tx('Import: {a} neu, {u} aktualisiert', { a: added, u: updated }));
    closeSheet();
    return { added, updated };
  }

  $('#importInput').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const fr = new FileReader();
    fr.onload = async () => {
      try {
        await applyBackupObject(JSON.parse(fr.result));
      } catch (err) {
        toast('Import fehlgeschlagen — Datei prüfen');
      }
    };
    fr.readAsText(f);
  });

  /* Hilfe-Sheet */
  $('#emptyHint').addEventListener('click', openHelp);
  $('#helpCopyOut').addEventListener('click', copyBackupToClipboard);
  $('#helpClipIn').addEventListener('click', () => { closeSheet(); importFromClipboard(); });

  /* Zwischenablage-Brücke + Sprache */
  $('#menuExportClip').addEventListener('click', copyBackupToClipboard);
  $('#menuClipIn').addEventListener('click', () => { $('#menuSheet').hidden = true; importFromClipboard(); });
  $$('#langSwitch button').forEach((b) => b.addEventListener('click', () => setLang(b.getAttribute('data-lang'))));

  /* ============================================================
     12b. COLLECTIONS
     ============================================================ */
  function openCollections(focusNew) {
    renderCollections();
    $('#colSheet').hidden = false;
    $('#scrim').hidden = false;
    document.body.style.overflow = 'hidden';
    if (focusNew) setTimeout(() => { const i = $('#colName'); if (i) i.focus(); }, 260);
  }

  function renderCollections() {
    const box = $('#colList');
    const cols = state.collections.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
    if (!cols.length) {
      box.innerHTML = '<div class="col-empty">Noch keine Collection — lege unten die erste an.</div>';
      return;
    }
    box.innerHTML = cols.map((c) => {
      const n = state.sounds.filter((s) => s.collectionId === c.id).length;
      return '<div class="col-row">' +
        '<input class="col-input" data-rename="' + c.id + '" value="' + esc(c.name) + '" maxlength="40" spellcheck="false">' +
        '<span class="col-count">' + n + '</span>' +
        '<button class="col-del" data-delcol="' + c.id + '" aria-label="Collection löschen">✕</button>' +
        '</div>';
    }).join('');
    localizeDom($('#colSheet'));
  }

  async function createCollection(name) {
    name = String(name || '').trim();
    if (!name) { toast('Bitte einen Namen eingeben'); return; }
    const maxOrder = state.collections.reduce((m, c) => Math.max(m, c.order || 0), 0);
    const c = {
      id: 'c_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: name, order: maxOrder + 1, createdAt: now()
    };
    await dbPut(c, C_STORE);
    state.collections.push(c);
    render(); renderCollections();
    toast(tx('Collection „{name}“ angelegt', { name: name }));
  }

  $('#colbar').addEventListener('click', (e) => {
    if (e.target.closest('#colAdd')) { openCollections(true); return; }
    const c = e.target.closest('[data-col]');
    if (!c) return;
    state.collection = c.getAttribute('data-col');
    render();
  });

  $('#colCreate').addEventListener('click', async () => {
    const i = $('#colName');
    await createCollection(i.value);
    i.value = '';
  });
  $('#colName').addEventListener('keydown', async (e) => {
    if (e.key === 'Enter') { e.preventDefault(); await createCollection(e.target.value); e.target.value = ''; }
  });

  $('#colList').addEventListener('change', async (e) => {
    const inp = e.target.closest('[data-rename]');
    if (!inp) return;
    const id = inp.getAttribute('data-rename');
    const c = state.collections.find((x) => x.id === id);
    if (!c) return;
    const name = inp.value.trim() || c.name;
    inp.value = name;
    if (name === c.name) return;
    c.name = name;
    await dbPut(c, C_STORE);
    render();
    toast('Umbenannt');
  });

  $('#colList').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-delcol]');
    if (!btn) return;
    const id = btn.getAttribute('data-delcol');
    const c = state.collections.find((x) => x.id === id);
    if (!c) return;
    const n = state.sounds.filter((s) => s.collectionId === id).length;
    const warn = n ? '\n' + tx('{n} Sound(s) bleiben erhalten und rutschen in „Ohne Collection“.', { n: n }) : '';
    if (!confirm(tx('Collection „{name}“ löschen?', { name: c.name }) + warn)) return;
    // Sounds behalten wir, nur die Zuordnung fällt weg
    for (const s of state.sounds) {
      if (s.collectionId === id) { s.collectionId = ''; s.updatedAt = now(); await dbPut(s); }
    }
    await dbDel(id, C_STORE);
    state.collections = state.collections.filter((x) => x.id !== id);
    if (state.collection === id) state.collection = 'all';
    render(); renderCollections();
    toast('Collection gelöscht');
  });

  /* ---- Swipe-down zum Schließen (zusammen mit Fertig-Buttons) ---- */
  function enableSwipeClose(el) {
    if (!el) return;
    let startY = 0, dy = 0, active = false;
    el.addEventListener('touchstart', (e) => {
      if (el.scrollTop > 2) return;
      startY = e.touches[0].clientY; dy = 0; active = true;
      el.style.transition = 'none';
    }, { passive: true });
    el.addEventListener('touchmove', (e) => {
      if (!active) return;
      dy = e.touches[0].clientY - startY;
      if (dy > 0 && el.scrollTop <= 2) el.style.transform = 'translateY(' + dy + 'px)';
    }, { passive: true });
    el.addEventListener('touchend', () => {
      if (!active) return;
      active = false;
      el.style.transition = '';
      el.style.transform = '';
      if (dy > 110) closeSheet();
      dy = 0;
    }, { passive: true });
  }

  /* ============================================================
     13. START
     ============================================================ */
  function fillSynthList() {
    const dl = $('#synthList');
    dl.innerHTML = SYNTHS.map((s) => '<option value="' + esc(s) + '">').join('');
  }

  let booted = false;
  async function boot() {
    if (booted) return;
    booted = true;
    applyLang();
    fillSynthList();
    window.__recAdd = mountRecorder($('#recAdd'), null, (url, mime, secs) => {
      state.draft.audioLocal = url || null;
      state.draft.audioLocalSecs = secs || 0;
      if (url) toast('Aufnahme bereit');
    });
    $('#sort').value = state.sort;
    $('#audio').setAttribute('playsinline', '');

    // Storage-Persistenz anfragen (iOS: verhindert Aufräumen)
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().catch(() => {});
    }

    try {
      state.sounds = await dbAll();
      state.collections = await dbAll(C_STORE);
      // order reparieren, falls Altbestand ohne order
      let need = false;
      state.sounds.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
      state.sounds.forEach((s, i) => { if (typeof s.order !== 'number') { s.order = i + 1; need = true; } });
      if (need) for (const s of state.sounds) await dbPut(s);
    } catch (e) {
      console.error('DB-Fehler', e);
      toast('Lokaler Speicher nicht verfügbar');
    }

    render();
    setTab('library');

    // Automatische Sicherungen: sofort wenn nötig, danach jede Minute prüfen
    paintBackupInfo();
    const lastBk = parseInt(localStorage.getItem('pb.lastBackup') || '0', 10);
    if (!lastBk || Date.now() - lastBk > 120000) snapshot('start');
    setInterval(() => {
      if (dataSignature() !== BK.lastSig) snapshot('auto');
    }, 60000);

    // Erststart: Tutorial zeigen
    if (localStorage.getItem('pb.tut') !== 'done') {
      setTimeout(() => { if ($('#sheet').hidden && $('#guestSheet').hidden) openTut(); }, 800);
    }

    // Geteilter Link?
    checkIncomingShare();
    window.addEventListener('hashchange', () => { checkIncomingShare(); });

    // Schließen vereinfachen: Wisch nach unten, Griff antippen, „Fertig“
    ['#sheet', '#colSheet', '#menuSheet'].forEach((sel) => enableSwipeClose($(sel)));
    $$('.sheet-grab').forEach((g) => g.addEventListener('click', () => closeSheet()));
    $$('[data-close-sheet]').forEach((b) => b.addEventListener('click', () => { closeSheet(); render(); }));

    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      const hadController = !!navigator.serviceWorker.controller;
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        // neue Version hat übernommen → einmal frisch laden
        if (!hadController || reloaded) return;
        reloaded = true;
        location.reload();
      });
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
        reg.update().catch(() => {});
        setInterval(() => { reg.update().catch(() => {}); }, 30 * 60 * 1000);
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden) reg.update().catch(() => {});
        });
      }).catch(() => {});
    }
  }

  document.addEventListener('DOMContentLoaded', boot);
  if (document.readyState !== 'loading') boot();
})();
