/* ============================================================
   PATCHBOOK — App-Logik
   Speicher: IndexedDB (DB "patchbook", Store "sounds")
   Prinzip: Jede Änderung wird sofort geschrieben → kein Verlust,
   auch nach App-Update (Storage-Name bleibt stabil).
   ============================================================ */
(function () {
  'use strict';

  const APP_VERSION = '1.0.0';
  const DB_NAME = 'patchbook';
  const DB_VER = 1;
  const STORE = 'sounds';
  const LS = { ocr: 'pb.ocr', sort: 'pb.sort' };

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
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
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
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  async function dbAll() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const rq = tx.objectStore(STORE).getAll();
      rq.onsuccess = () => resolve(rq.result || []);
      rq.onerror = () => reject(rq.error);
    });
  }
  async function dbPut(item) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(item);
      tx.oncomplete = () => resolve(item);
      tx.onerror = () => reject(tx.error);
    });
  }
  async function dbDel(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  /* ============================================================
     2. STATE
     ============================================================ */
  const state = {
    sounds: [],
    filter: 'all',
    sort: localStorage.getItem(LS.sort) || 'manual',
    query: '',
    openId: null,
    tab: 'library',
    draft: { image: null, favorite: false },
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
    // Dropbox-Shortlinks (db.tt) etc. unverändert
    return s;
  }

  function isFolderLink(raw) {
    return /dropbox\.com\/(scl\/)?fo\//i.test(String(raw || '')) || /dropbox\.com\/sh\//i.test(String(raw || ''));
  }

  function fileLabel(url) {
    try {
      const u = new URL(playableUrl(url) || url);
      const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || 'Audio');
      return last.replace(/\.[a-z0-9]{2,5}$/i, '');
    } catch (e) { return 'Audio'; }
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

  async function fileToDataURL(file, maxEdge, quality) {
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
    // sehr große Ergebnisse nochmal kleiner
    if (out.length > 900000) {
      const cv2 = document.createElement('canvas');
      const s2 = Math.min(1, 1000 / Math.max(cw, ch));
      cv2.width = Math.round(cw * s2); cv2.height = Math.round(ch * s2);
      cv2.getContext('2d').drawImage(cv, 0, 0, cv2.width, cv2.height);
      out = cv2.toDataURL('image/jpeg', 0.72);
    }
    return out;
  }

  /* ============================================================
     5. OCR — Preset-Nr. & Synth aus dem Foto erraten (optional)
     ============================================================ */
  const SYNTHS = ['Prophet-6 Desktop', 'Prophet-6', 'Prophet-5', 'Prophet-10', 'Prophet-12', 'Take 5', 'Pro 3', 'Rev2', 'OB-6', 'OB-X8', 'OB-Xa',
    'Juno-60', 'Juno-106', 'Jupiter-8', 'Jupiter-6', 'SH-101', 'TB-303', 'JX-3P', 'Moog One', 'Minimoog', 'Matriarch',
    'Mother-32', 'Subsequent 37', 'Sub 37', 'Minilogue', 'Monologue', 'Prologue', 'Polysix', 'MS-20', 'Wavestate',
    'Nord Lead', 'Nord Stage', 'Nord Wave', 'PolyBrute', 'MicroFreak', 'MiniBrute', 'Hydrasynth', 'Iridium', 'Blofeld',
    'Deepmind 12', 'Neutron', 'Analog Four', 'Digitone', 'Virus TI', 'Super 6', 'Bass Station', 'Peak', 'Summit', 'Pulse 2'];
  const BRANDS = ['sequential', 'dave smith', 'oberheim', 'moog', 'roland', 'korg', 'nord', 'clavia', 'arturia', 'novation',
    'elektron', 'access', 'waldorf', 'behringer', 'udo', 'vermona', 'studio electronics', 'prophet', 'juno', 'jupiter'];

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('OCR-Bibliothek nicht ladbar'));
      document.head.appendChild(s);
    });
  }

  let tesseractReady = null;
  function ensureTesseract() {
    if (window.Tesseract) return Promise.resolve();
    if (!tesseractReady) {
      tesseractReady = loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js');
    }
    return tesseractReady;
  }

  function guessSynth(text) {
    const low = ' ' + text.toLowerCase().replace(/[\u2010-\u2015]/g, '-') + ' ';
    // exakte Modellnamen zuerst (längste zuerst)
    const sorted = SYNTHS.slice().sort((a, b) => b.length - a.length);
    for (const name of sorted) {
      const n = name.toLowerCase();
      if (low.includes(n)) return name;
      const dense = n.replace(/[-\s]/g, '');
      if (dense.length > 3 && low.replace(/[-\s]/g, '').includes(dense)) return name;
    }
    for (const b of BRANDS) {
      if (low.includes(b)) return b.replace(/\b\w/g, (m) => m.toUpperCase());
    }
    return '';
  }

  function guessPreset(text) {
    const t = String(text).replace(/(?<=[\s#.:])[Oo](?=\d)/g, '0').replace(/(?<=\d)[Oo]\b/g, '0');
    let m = t.match(/(?:preset|patch|program|prog|sound)\s*(?:no\.?|nr\.?|#)?\s*[:\-]?\s*(\d{1,3})/i);
    if (!m) m = t.match(/#\s*(\d{1,3})/);
    if (!m) m = t.match(/\bP\s*(\d{1,3})\b/);
    if (m) return String(m[1]).padStart(3, '0');
    const nums = (t.match(/\b\d{1,3}\b/g) || []).filter((n) => +n <= 799);
    if (!nums.length) return '';
    const three = nums.find((n) => n.length === 3);
    return three || nums[0];
  }

  async function runOcr(dataURL, onStatus) {
    onStatus('loading');
    await ensureTesseract();
    onStatus('reading');
    const res = await window.Tesseract.recognize(dataURL, 'eng', {
      logger: (m) => { if (m.status === 'recognizing text') onStatus('reading'); }
    });
    const text = (res && res.data && res.data.text) || '';
    return { text: text, synth: guessSynth(text), preset: guessPreset(text) };
  }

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
    if (!item || !item.audio) { toast('Kein Audio-Link hinterlegt'); return; }
    if (isFolderLink(item.audio)) { toast('Das ist ein Ordner-Link — bitte Datei-Link nutzen'); return; }

    const url = playableUrl(item.audio);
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
    if (state.filter === 'audio') list = list.filter((s) => !!s.audio);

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
    const hasAudio = !!s.audio;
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

  function render() {
    const list = sortedList();
    $('#count').textContent = state.sounds.length;
    const box = $('#list');
    box.innerHTML = list.map(cardHTML).join('');
    const showEmpty = state.sounds.length === 0;
    $('#empty').hidden = !showEmpty;
    $('#toolbar').style.display = showEmpty ? 'none' : '';
    if (showEmpty) box.innerHTML = '';
    else if (!list.length) {
      box.innerHTML = '<div class="empty" style="padding-top:40px"><h2>Nichts gefunden</h2><p>Andere Suche oder Filter probieren.</p></div>';
    }
    paintProgress();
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
    state.draft = { image: null, favorite: false };
    $('#photoPreview').hidden = true;
    $('#photoPreview').removeAttribute('src');
    $('#photoEmpty').hidden = false;
    $('#photoBadge').hidden = true;
    $('#photoDrop').classList.remove('has-img');
    $('#ocr').hidden = true;
    $('#favToggle').setAttribute('aria-pressed', 'false');
    $('#audioHint').classList.remove('warn');
    $('#audioHint').textContent = 'Teile-Link einfügen – wird automatisch abspielbar gemacht.';
    $('#btnSave').textContent = 'Speichern';
    $('#addTitle').textContent = 'Sound hinzufügen';
    $('#addSub').textContent = 'Foto, Preset-Nummer und Dropbox-Link.';
  }

  async function handlePhoto(file) {
    if (!file) return;
    try {
      const dataUrl = await fileToDataURL(file);
      state.draft.image = dataUrl;
      const p = $('#photoPreview');
      p.src = dataUrl; p.hidden = false;
      $('#photoEmpty').hidden = true;
      $('#photoBadge').hidden = false;
      $('#photoDrop').classList.add('has-img');
      if (localStorage.getItem(LS.ocr) !== 'off') autoOcr(dataUrl);
    } catch (e) {
      toast('Bild konnte nicht geladen werden');
    }
  }

  async function autoOcr(dataUrl) {
    const box = $('#ocr'), txt = $('#ocrText');
    box.hidden = false;
    box.classList.remove('done');
    txt.textContent = 'Bild wird gelesen …';
    try {
      const r = await runOcr(dataUrl, (st) => {
        if (st === 'loading') txt.textContent = 'Texterkennung lädt …';
        if (st === 'reading') txt.textContent = 'Preset-Nr. & Synth erkennen …';
      });
      window.__lastOcr = r;
      const filled = [];
      if (r.preset && !$('#fPreset').value.trim()) { $('#fPreset').value = r.preset; filled.push('Nr. ' + r.preset); }
      if (r.synth && !$('#fSynth').value.trim()) { $('#fSynth').value = r.synth; filled.push(r.synth); }
      if (!$('#fName').value.trim() && (r.synth || r.preset)) {
        $('#fName').value = [r.synth, r.preset ? '#' + r.preset : ''].filter(Boolean).join(' ');
      }
      box.classList.add('done');
      txt.textContent = filled.length ? 'Erkannt: ' + filled.join(' · ') + ' — korrigierbar' : 'Nichts erkannt — bitte manuell eintragen';
    } catch (e) {
      box.hidden = true;
    }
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
    if (isFolderLink(v)) { h.classList.add('warn'); h.textContent = 'Das ist ein Ordner-Link. Öffne die Datei in Dropbox und nutze „Link kopieren“.'; }
    else if (/dropbox\.com/i.test(v)) { h.classList.remove('warn'); h.textContent = 'Dropbox erkannt – wird beim Abspielen auf Direkt-Link umgestellt.'; }
    else { h.classList.remove('warn'); h.textContent = 'Direkter Audio-Link (mp3/m4a/wav).'; }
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
      image: state.draft.image || null,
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
      toast('Speichern fehlgeschlagen: ' + (err && err.message ? err.message : 'unbekannt'));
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
  }

  function detailHTML(s) {
    const hasAudio = !!s.audio;
    const hero = s.image
      ? '<img src="' + s.image + '" alt="">'
      : '<svg class="noimg" viewBox="0 0 24 24" width="42" height="42" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><circle cx="8.5" cy="10.5" r="1.6"/><path d="M3 17.5l5.2-4 3.6 3 3-2.5 5.2 4.2"/></svg>';

    return '' +
      '<div class="detail-hero" id="dHero">' + hero + '</div>' +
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

      (hasAudio
        ? '<div class="bigplayer">' +
            '<div class="bp-top">' +
              '<button class="bp-play" data-play="' + s.id + '" aria-label="Play">' +
                '<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><path d="M8 5.2v13.6L19 12z"/></svg>' +
              '</button>' +
              '<div class="bp-info">' +
                '<div class="bp-label">Aufnahme</div>' +
                '<div class="bp-name">' + esc(fileLabel(s.audio)) + '</div>' +
              '</div>' +
            '</div>' +
            '<div class="bp-bar" id="dBar"><div class="bp-fill" data-fill="' + s.id + '"></div></div>' +
            '<div class="bp-times"><span data-cur="' + s.id + '">0:00</span><span data-dur="' + s.id + '">--:--</span></div>' +
          '</div>'
        : '<div class="bigplayer"><div class="bp-label">Aufnahme</div><div class="bp-name" style="color:var(--muted)">Kein Audio-Link hinterlegt</div></div>') +

      '<div class="field" style="margin-bottom:14px">' +
        '<span class="lbl">Dropbox-Link</span>' +
        '<input id="dAudio" type="url" inputmode="url" spellcheck="false" placeholder="https://www.dropbox.com/scl/fi/…" value="' + esc(s.audio) + '">' +
        '<span class="hint" id="dAudioHint"></span>' +
      '</div>' +

      '<div class="field" style="margin-bottom:16px">' +
        '<span class="lbl">Notiz</span>' +
        '<textarea id="dNotes" rows="3" maxlength="500" placeholder="Bank, Effekt, Einsatz …">' + esc(s.notes) + '</textarea>' +
      '</div>' +

      '<div class="mini-actions">' +
        '<button class="btn btn-ghost" id="dUp">↑ Nach oben</button>' +
        '<button class="btn btn-ghost" id="dDown">↓ Nach unten</button>' +
      '</div>' +

      (hasAudio ? '<div class="detail-actions"><a class="detail-link" id="dOpen" href="' + esc(playableUrl(s.audio)) + '" target="_blank" rel="noopener">' + (/dropbox\.com/i.test(s.audio) ? 'In Dropbox öffnen' : 'Audio öffnen') + ' ↗</a></div>' : '') +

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
      if (!v) { hint.classList.remove('warn'); hint.textContent = 'Leer lassen, wenn keine Aufnahme existiert.'; }
      else if (isFolderLink(v)) { hint.classList.add('warn'); hint.textContent = 'Ordner-Link – nicht abspielbar. Bitte Datei-Link nutzen.'; }
      else if (/dropbox\.com/i.test(v)) { hint.classList.remove('warn'); hint.textContent = 'Dropbox erkannt – Direkt-Link wird automatisch erzeugt.'; }
      else { hint.classList.remove('warn'); hint.textContent = 'Direkter Audio-Link.'; }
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

    $('#dHero').addEventListener('click', () => $('#dPhoto').click());
    $('#dPhoto').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!f) return;
      const cur = get();
      if (!cur) return;
      cur.image = await fileToDataURL(f);
      cur.updatedAt = now();
      await dbPut(cur);
      $('#dHero').innerHTML = '<img src="' + cur.image + '" alt="">';
      render();
      toast('Foto aktualisiert');
    });

    $('#dClose').addEventListener('click', () => { closeSheet(); render(); });
    $('#dDel').addEventListener('click', async () => {
      const cur = get();
      if (!cur) return;
      if (!confirm('„' + (cur.name || 'Sound') + '“ wirklich löschen?')) return;
      await dbDel(id);
      state.sounds = state.sounds.filter((x) => x.id !== id);
      if (player.id === id) stopAll();
      closeSheet(); render(); toast('Gelöscht');
    });

    const move = async (dir) => {
      const list = state.sounds.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
      const i = list.findIndex((x) => x.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= list.length) { toast('Ende erreicht'); return; }
      // order-Werte neu vergeben, damit sauber getauscht wird
      list.forEach((x, k) => { x.order = k + 1; });
      const t = list[i].order; list[i].order = list[j].order; list[j].order = t;
      await dbPut(list[i]); await dbPut(list[j]);
      state.sort = 'manual';
      localStorage.setItem(LS.sort, 'manual');
      $('#sort').value = 'manual';
      render();
      toast(dir < 0 ? 'Nach oben verschoben' : 'Nach unten verschoben');
    };
    $('#dUp').addEventListener('click', () => move(-1));
    $('#dDown').addEventListener('click', () => move(1));
  }

  function closeSheet() {
    $('#sheet').hidden = true;
    $('#scrim').hidden = true;
    $('#menuSheet').hidden = true;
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
     12. MENÜ: Backup / Einstellungen
     ============================================================ */
  $('#btnMenu').addEventListener('click', async () => {
    $('#menuSheet').hidden = false;
    $('#scrim').hidden = false;
    document.body.style.overflow = 'hidden';
    $('#menuOcr').checked = localStorage.getItem(LS.ocr) !== 'off';
    $('#verInfo').textContent = 'Patchbook ' + APP_VERSION;
    try {
      const est = await navigator.storage.estimate();
      const used = (est.usage || 0) / 1048576;
      $('#storageInfo').textContent = state.sounds.length + ' Sounds · ' + used.toFixed(1) + ' MB belegt · lokal auf dem Gerät';
    } catch (e) {
      $('#storageInfo').textContent = state.sounds.length + ' Sounds · lokal auf dem Gerät';
    }
  });
  $('#menuClose').addEventListener('click', () => { closeSheet(); });

  $('#menuOcr').addEventListener('change', (e) => {
    localStorage.setItem(LS.ocr, e.target.checked ? 'on' : 'off');
    toast(e.target.checked ? 'Auto-Erkennung an' : 'Auto-Erkennung aus');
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
  $('#importInput').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const fr = new FileReader();
    fr.onload = async () => {
      try {
        const parsed = JSON.parse(fr.result);
        const incoming = Array.isArray(parsed) ? parsed : (parsed.sounds || []);
        if (!Array.isArray(incoming)) throw new Error('Format');
        let added = 0, updated = 0;
        const maxOrder = state.sounds.reduce((m, s) => Math.max(m, s.order || 0), 0);
        let k = 0;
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
        toast('Import: ' + added + ' neu, ' + updated + ' aktualisiert');
        closeSheet();
      } catch (err) {
        toast('Import fehlgeschlagen — Datei prüfen');
      }
    };
    fr.readAsText(f);
  });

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
    fillSynthList();
    $('#sort').value = state.sort;
    $('#audio').setAttribute('playsinline', '');

    // Storage-Persistenz anfragen (iOS: verhindert Aufräumen)
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().catch(() => {});
    }

    try {
      state.sounds = await dbAll();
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

    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }

  document.addEventListener('DOMContentLoaded', boot);
  if (document.readyState !== 'loading') boot();
})();
