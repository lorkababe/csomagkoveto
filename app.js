/* ==========================================================================
   Csomagkövető PWA – Vanilla JS
   Backend: Google Apps Script Web App (doGet / doPost)
   ========================================================================== */
(function () {
  'use strict';

  /* ---------------- Állapot és tárolás ---------------- */
  const LS = {
    settings: 'ck_settings_v1',
    cache: 'ck_cache_v1',
    qr: 'ck_qr_cache_v1',
    filter: 'ck_filter_v1'
  };

  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
      catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); return true; }
      catch (e) { return false; } // tele a tárhely / privát mód
    }
  };

  const state = {
    settings: Object.assign({ url: '', token: '', interval: 5, hideOld: true }, store.get(LS.settings, {})),
    orders: [],
    updated: null,
    filter: store.get(LS.filter, null),
    query: '',
    loading: false,
    pending: new Set(),     // folyamatban lévő pipálások
    timer: null,
    wakeLock: null
  };

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  /* ---------------- Segédek ---------------- */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function toast(msg, ms) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), ms || 2200);
  }

  function hashHue(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
    return h % 360;
  }

  function initials(name) {
    const parts = String(name || '?').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/);
    return ((parts[0] || '?')[0] + (parts[1] ? parts[1][0] : (parts[0] || '')[1] || '')).toUpperCase();
  }

  const MONTHS = ['jan.', 'febr.', 'márc.', 'ápr.', 'máj.', 'jún.', 'júl.', 'aug.', 'szept.', 'okt.', 'nov.', 'dec.'];
  const DAYS = ['vasárnap', 'hétfő', 'kedd', 'szerda', 'csütörtök', 'péntek', 'szombat'];

  /** "2026-12-08" vagy "2026-12-08 14:00–18:00" → "dec. 8., hétfő 14:00–18:00"; egyéb szöveg változatlan. */
  function prettyDate(s) {
    if (!s) return '';
    const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}:\d{2}))?(?::\d{2})?(.*)$/);
    if (!m) return String(s);
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    if (isNaN(d)) return String(s);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.round((d - today) / 86400000);
    let label = MONTHS[d.getMonth()] + ' ' + d.getDate() + '., ' + DAYS[d.getDay()];
    if (diff === 0) label = 'ma';
    else if (diff === 1) label = 'holnap';
    else if (diff === -1) label = 'tegnap';
    const time = m[4] ? ' ' + m[4] : '';
    const rest = (m[5] || '').trim();
    return label + time + (rest ? ' ' + rest : '');
  }

  function parseDate(s) {
    if (!s) return null;
    const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
    if (!m) return null;
    return new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 23, m[5] ? +m[5] : 59);
  }

  function relTime(iso) {
    const d = iso ? new Date(iso) : null;
    if (!d || isNaN(d)) return '';
    const sec = Math.round((Date.now() - d.getTime()) / 1000);
    if (sec < 60) return 'épp most';
    if (sec < 3600) return Math.round(sec / 60) + ' perce';
    if (sec < 86400) return Math.round(sec / 3600) + ' órája';
    return Math.round(sec / 86400) + ' napja';
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } finally { ta.remove(); }
    }
    if (navigator.vibrate) navigator.vibrate(30);
    toast('Kimásolva: ' + text);
  }

  function mapsQuery(o) {
    let q = o.address || '';
    if (o.deliveryType !== 'Házhozszállítás' && o.carrier && q.toLowerCase().indexOf(o.carrier.toLowerCase()) < 0) {
      q = o.carrier + ' ' + q;
    }
    return q.trim();
  }
  const mapsSearchUrl = q => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
  const mapsDirUrl = q => 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(q);

  /* ---------------- Állapot-kategóriák ---------------- */
  function category(o) {
    if (o.received || o.status === 'Átvéve') return 'done';
    if (o.status === 'Átvehető') return 'pickup';
    return 'transit'; // Megrendelve, Úton van, ismeretlen
  }
  const STATUS_CLASS = { 'Megrendelve': 'st-ordered', 'Úton van': 'st-transit', 'Átvehető': 'st-pickup', 'Átvéve': 'st-done' };
  const TYPE_ICON = { 'Csomagautomata': '🗄️', 'Átvételi pont': '🏪', 'Házhozszállítás': '🏠' };

  function visibleOrders() {
    const thirtyDays = Date.now() - 30 * 86400000;
    return state.orders.filter(o => {
      if (state.settings.hideOld && category(o) === 'done') {
        const t = new Date(o.updatedAt).getTime();
        if (!isNaN(t) && t < thirtyDays) return false;
      }
      return true;
    });
  }

  function matchesQuery(o, q) {
    if (!q) return true;
    const hay = [o.id, o.webshop, o.item, o.address, o.pickupCode, o.tracking, o.carrier, o.status, o.deliveryType]
      .join(' ').toLowerCase();
    return q.toLowerCase().split(/\s+/).every(w => hay.indexOf(w) >= 0);
  }

  function sortOrders(list) {
    const rank = { pickup: 0, transit: 1, done: 2 };
    return list.slice().sort((a, b) => {
      const ca = category(a), cb = category(b);
      if (rank[ca] !== rank[cb]) return rank[ca] - rank[cb];
      if (ca === 'pickup') {
        const da = parseDate(a.pickupDeadline), db = parseDate(b.pickupDeadline);
        if (da && db) return da - db;
        if (da) return -1; if (db) return 1;
      }
      if (ca === 'transit') {
        const da = parseDate(a.eta), db = parseDate(b.eta);
        if (da && db) return da - db;
        if (da) return -1; if (db) return 1;
      }
      return String(b.updatedAt).localeCompare(String(a.updatedAt));
    });
  }

  /* ---------------- Renderelés ---------------- */
  function render() {
    const hasSettings = !!(state.settings.url && state.settings.token);
    $('#setupState').hidden = hasSettings;
    if (!hasSettings) {
      $('#list').innerHTML = '';
      $('#emptyState').hidden = true;
      $('#skeleton').hidden = true;
      return;
    }

    const base = visibleOrders();
    const counts = { pickup: 0, transit: 0, done: 0, all: base.length };
    base.forEach(o => counts[category(o)]++);
    $$('[data-count]').forEach(el => { el.textContent = counts[el.dataset.count]; });

    // Alapértelmezett szűrő (amíg a felhasználó nem választ): ahol van csomag
    const filter = state.filter || (counts.pickup ? 'pickup' : (counts.transit ? 'transit' : 'all'));
    $$('.chip').forEach(c => {
      const on = c.dataset.filter === filter;
      c.classList.toggle('active', on);
      c.setAttribute('aria-selected', on ? 'true' : 'false');
    });

    const list = sortOrders(base.filter(o =>
      (filter === 'all' || category(o) === filter) && matchesQuery(o, state.query)));

    $('#skeleton').hidden = !(state.loading && !state.orders.length);
    $('#list').innerHTML = list.map(cardHtml).join('');

    const empty = !state.loading && list.length === 0;
    $('#emptyState').hidden = !empty;
    if (empty) {
      $('#emptyText').textContent = state.query
        ? 'Nincs találat erre: „' + state.query + '”.'
        : ({ pickup: 'Most nincs átvehető csomagod.', transit: 'Nincs úton lévő csomag.', done: 'Még nincs átvett csomag.', all: 'Még nincs rendelés. A levelek feldolgozása után itt jelennek meg.' })[filter];
    }

    // QR-kódok kirajzolása (szövegből generált / Drive-ból töltött)
    $$('[data-qr-text]').forEach(el => drawQr(el, el.dataset.qrText, 6));
    $$('[data-qr-ref]').forEach(el => loadQrRef(el, el.dataset.qrRef));

    $('#lastSync').textContent = state.updated ? 'Frissítve ' + relTime(state.updated) : 'Még nincs szinkron';
  }

  function cardHtml(o) {
    const cat = category(o);
    const status = o.received ? 'Átvéve' : (o.status || 'Ismeretlen');
    const hue = hashHue(o.webshop || '?');
    const q = mapsQuery(o);
    const showMaps = q && o.deliveryType !== 'Házhozszállítás' && cat !== 'done';
    const deadline = o.pickupDeadline ? prettyDate(o.pickupDeadline) : '';
    const deadlineSoon = (() => {
      const d = parseDate(o.pickupDeadline);
      return d && cat === 'pickup' && (d - Date.now()) < 36 * 3600000;
    })();

    let qrHtml = '';
    if (cat === 'pickup' || (cat !== 'done' && (o.qrImage || o.qrRef || o.qrText))) {
      if (o.qrImage) {
        qrHtml = `<div class="qr-wrap"><button class="qr-thumb" data-action="qr" data-id="${esc(o.id)}" aria-label="QR-kód nagyítása">
            <img src="${esc(o.qrImage)}" alt="Átvételi QR-kód"></button></div>`;
      } else if (o.qrRef) {
        qrHtml = `<div class="qr-wrap"><button class="qr-thumb" data-action="qr" data-id="${esc(o.id)}" aria-label="QR-kód nagyítása">
            <span data-qr-ref="${esc(o.qrRef)}" style="display:block;width:200px;height:200px"></span></button></div>`;
      } else if (o.qrText) {
        qrHtml = `<div class="qr-wrap"><button class="qr-thumb" data-action="qr" data-id="${esc(o.id)}" aria-label="QR-kód nagyítása">
            <span data-qr-text="${esc(o.qrText)}" style="display:block;width:200px;height:200px"></span></button></div>`;
      }
      if (qrHtml) qrHtml += '<div class="qr-hint">Koppints a nagyításhoz</div>';
    }

    const codeHtml = o.pickupCode && cat !== 'done' ? `
      <div class="code-row">
        <div>
          <div class="code-label">Nyitókód</div>
          <div class="code-value">${esc(o.pickupCode)}</div>
        </div>
        <button class="btn btn-copy" data-action="copy" data-value="${esc(o.pickupCode)}" aria-label="Nyitókód másolása">📋 Másolás</button>
      </div>` : '';

    const pickupBox = (codeHtml || qrHtml) ? `<div class="pickup-box">${codeHtml}${qrHtml}</div>` : '';

    const metaParts = [];
    if (o.deliveryType) metaParts.push(`<span>${TYPE_ICON[o.deliveryType] || '📍'} ${esc(o.deliveryType)}</span>`);
    if (o.eta && cat !== 'done') metaParts.push(`<span>🗓️ ${esc(prettyDate(o.eta))}</span>`);
    if (deadline && cat === 'pickup') metaParts.push(`<span class="${deadlineSoon ? 'deadline' : ''}">⏳ Átvehető eddig: ${esc(deadline)}</span>`);
    if (cat === 'done' && o.updatedAt) metaParts.push(`<span>✅ ${esc(relTime(o.updatedAt))}</span>`);

    const details = [
      ['Azonosító', o.id], ['Csomagszám', o.tracking], ['Futár', o.carrier],
      ['Fiók', o.account], ['Utolsó levél', o.subject], ['Frissítve', o.updatedAt ? o.updatedAt.replace('T', ' ') : '']
    ].filter(r => r[1]).map(r => `<dt>${esc(r[0])}</dt><dd>${esc(r[1])}</dd>`).join('');

    const pending = state.pending.has(o.id);

    return `
    <article class="card is-${cat}" data-id="${esc(o.id)}">
      <div class="card-head">
        <div class="shop-avatar" style="background:hsl(${hue} 62% 48%)" aria-hidden="true">${esc(initials(o.webshop))}</div>
        <div class="card-title">
          <h3>${esc(o.webshop || 'Ismeretlen')}</h3>
          ${o.item ? `<p class="item">${esc(o.item)}</p>` : ''}
        </div>
        <span class="badge ${STATUS_CLASS[status] || 'st-ordered'}">${esc(status)}</span>
      </div>
      ${metaParts.length ? `<div class="meta">${metaParts.join('')}</div>` : ''}
      ${o.address && cat !== 'done' ? `<div class="address">📍 ${esc(o.address)}</div>` : ''}
      ${pickupBox}
      ${showMaps ? `
      <div class="actions">
        <a class="btn btn-primary" href="${esc(mapsSearchUrl(q))}" target="_blank" rel="noopener">🗺️ Térkép</a>
        <a class="btn" href="${esc(mapsDirUrl(q))}" target="_blank" rel="noopener">🧭 Útvonal</a>
      </div>` : ''}
      <label class="receive">
        <input type="checkbox" data-action="receive" data-id="${esc(o.id)}" ${o.received ? 'checked' : ''} ${pending ? 'disabled' : ''}>
        <span class="box"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg></span>
        <span>
          <span class="label">${o.received ? 'Átvéve' : 'Átvettem'}</span>
          ${o.manual ? '<span class="sub"> · kézzel jelölve</span>' : ''}
          ${pending ? '<span class="sub"> · mentés…</span>' : ''}
        </span>
      </label>
      ${details ? `<details class="more"><summary>Részletek</summary><dl>${details}</dl></details>` : ''}
    </article>`;
  }

  /* ---------------- QR ---------------- */
  function drawQr(el, text, cell) {
    if (!text) return;
    if (typeof window.qrcode !== 'function') {
      el.innerHTML = '<span style="font:600 12px system-ui;color:#555;line-height:1.3;display:block;padding:8px">' +
        'A QR-generátor nem töltött be (offline?). Kód: ' + esc(text) + '</span>';
      return;
    }
    try {
      const qr = window.qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      el.innerHTML = qr.createSvgTag({ cellSize: cell || 6, margin: 2, scalable: true });
      const svg = el.querySelector('svg');
      if (svg) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'QR-kód'); }
    } catch (e) {
      el.textContent = 'QR-hiba: ' + text;
    }
  }

  async function getQrRefDataUrl(ref) {
    const cache = store.get(LS.qr, {});
    if (cache[ref]) return cache[ref];
    const data = await apiGet({ action: 'qr', id: ref });
    cache[ref] = data.dataUrl;
    // csak a legutóbbi 20 képet tartjuk meg
    const keys = Object.keys(cache);
    if (keys.length > 20) keys.slice(0, keys.length - 20).forEach(k => delete cache[k]);
    store.set(LS.qr, cache);
    return data.dataUrl;
  }

  async function loadQrRef(el, ref) {
    try {
      const url = await getQrRefDataUrl(ref);
      el.outerHTML = `<img src="${esc(url)}" alt="Átvételi QR-kód">`;
    } catch (e) {
      el.textContent = 'QR-kép nem tölthető be';
    }
  }

  async function openQr(id) {
    const o = state.orders.find(x => x.id === id);
    if (!o) return;
    const box = $('#qrFullBox');
    $('#qrTitle').textContent = (o.webshop || '') + (o.item ? ' – ' + o.item : '');
    $('#qrCodeText').textContent = o.pickupCode || '';
    box.innerHTML = '';
    if (o.qrImage) box.innerHTML = `<img src="${esc(o.qrImage)}" alt="QR-kód">`;
    else if (o.qrRef) {
      box.innerHTML = '<span>Betöltés…</span>';
      try { box.innerHTML = `<img src="${esc(await getQrRefDataUrl(o.qrRef))}" alt="QR-kód">`; }
      catch (e) { box.textContent = 'A QR-kép nem tölthető be.'; }
    } else if (o.qrText) {
      const span = document.createElement('span');
      box.appendChild(span);
      drawQr(span, o.qrText, 10);
    }
    $('#qrDialog').showModal();
    // Képernyő ébren tartása, amíg a QR látszik (ha támogatott)
    try { if ('wakeLock' in navigator) state.wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { /* nem kritikus */ }
  }

  function closeQr() {
    $('#qrDialog').close();
    if (state.wakeLock) { state.wakeLock.release().catch(() => {}); state.wakeLock = null; }
  }

  /* ---------------- API ---------------- */
  function apiUrl(params) {
    const u = new URL(state.settings.url);
    Object.keys(params).forEach(k => u.searchParams.set(k, params[k]));
    return u.toString();
  }

  async function apiGet(params, opts) {
    const p = Object.assign({ token: state.settings.token, _: Date.now() }, params);
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), (opts && opts.timeout) || 30000);
    try {
      const res = await fetch(apiUrl(p), { method: 'GET', redirect: 'follow', cache: 'no-store', signal: ctrl.signal });
      const text = await res.text();
      let data;
      try { data = JSON.parse(text); }
      catch (e) { throw new Error('Nem JSON válasz – ellenőrizd a Web App URL-t és a hozzáférést („Anyone”).'); }
      if (!data.ok) throw new Error(data.error === 'unauthorized' ? 'Hibás API token.' : (data.error || 'Ismeretlen hiba'));
      return data;
    } finally { clearTimeout(to); }
  }

  async function apiPost(body, timeoutMs) {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), timeoutMs || 30000);
    try {
      // text/plain → nincs CORS preflight (az Apps Script nem kezel OPTIONS kérést)
      const res = await fetch(state.settings.url, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(Object.assign({ token: state.settings.token }, body)),
        signal: ctrl.signal
      });
      const data = JSON.parse(await res.text());
      if (!data.ok) throw new Error(data.error === 'unauthorized' ? 'Hibás API token.' : (data.error || 'Ismeretlen hiba'));
      return data;
    } finally { clearTimeout(to); }
  }

  async function refresh(silent) {
    if (!state.settings.url || !state.settings.token || state.loading) { render(); return; }
    state.loading = true;
    $('#btnRefresh').classList.add('spinning');
    render();
    try {
      const data = await apiGet({ action: 'list' });
      state.orders = data.orders || [];
      state.updated = data.updated || new Date().toISOString();
      $('#errorBanner').hidden = true;
      $('#offlineBanner').hidden = true;
      if (!store.set(LS.cache, { orders: state.orders, updated: state.updated })) {
        // Ha a képek miatt nem fér el, QR-képek nélkül mentjük
        store.set(LS.cache, { orders: state.orders.map(o => Object.assign({}, o, { qrImage: '' })), updated: state.updated });
      }
      if (!silent) toast('Frissítve');
    } catch (e) {
      const offline = !navigator.onLine || e.name === 'AbortError' || e instanceof TypeError;
      if (offline) $('#offlineBanner').hidden = false;
      else { $('#errorBanner').textContent = 'Hiba: ' + e.message; $('#errorBanner').hidden = false; }
    } finally {
      state.loading = false;
      $('#btnRefresh').classList.remove('spinning');
      render();
    }
  }

  async function setReceived(id, value) {
    const o = state.orders.find(x => x.id === id);
    if (!o) return;
    const prev = { received: o.received, status: o.status, manual: o.manual };
    // Optimista frissítés
    o.received = value;
    o.status = value ? 'Átvéve' : (o.pickupCode ? 'Átvehető' : 'Úton van');
    o.manual = true;
    state.pending.add(id);
    render();
    try {
      const data = await apiPost({ action: 'setReceived', id: id, value: value });
      if (data.order) Object.assign(o, data.order);
      if (navigator.vibrate) navigator.vibrate(value ? [20, 40, 20] : 20);
      toast(value ? 'Átvettnek jelölve ✅' : 'Visszaállítva');
      store.set(LS.cache, { orders: state.orders, updated: state.updated });
    } catch (e) {
      Object.assign(o, prev);
      toast('Nem sikerült menteni: ' + e.message, 3500);
    } finally {
      state.pending.delete(id);
      render();
    }
  }

  /* ---------------- Beállítások ---------------- */
  function openSettings() {
    $('#inpUrl').value = state.settings.url || '';
    $('#inpToken').value = state.settings.token || '';
    $('#inpInterval').value = String(state.settings.interval || 0);
    $('#inpHideOld').checked = !!state.settings.hideOld;
    $('#testResult').textContent = '';
    $('#settingsDialog').showModal();
  }

  function readForm() {
    return {
      url: $('#inpUrl').value.trim(),
      token: $('#inpToken').value.trim(),
      interval: parseInt($('#inpInterval').value, 10) || 0,
      hideOld: $('#inpHideOld').checked
    };
  }

  function validUrl(u) {
    try { const x = new URL(u); return x.protocol === 'https:'; } catch (e) { return false; }
  }

  function saveSettings(s) {
    state.settings = s;
    store.set(LS.settings, s);
    setupTimer();
  }

  async function testConnection() {
    const s = readForm();
    const out = $('#testResult');
    if (!validUrl(s.url)) { out.textContent = '❌ Érvénytelen URL (https:// kell).'; return; }
    out.textContent = 'Tesztelés…';
    const old = state.settings;
    state.settings = Object.assign({}, old, s);
    try {
      await apiGet({ action: 'ping' }, { timeout: 15000 });
      const data = await apiGet({ action: 'list' }, { timeout: 20000 });
      out.textContent = '✅ Kapcsolat rendben – ' + data.count + ' rendelés a táblázatban.';
    } catch (e) {
      out.textContent = '❌ ' + (e instanceof TypeError ? 'Hálózati/CORS hiba – ellenőrizd az URL-t és a „Who has access: Anyone” beállítást.' : e.message);
    } finally {
      state.settings = old;
    }
  }

  async function runNow() {
    const s = readForm();
    if (!validUrl(s.url) || !s.token) { $('#testResult').textContent = 'Előbb add meg az URL-t és a tokent.'; return; }
    const old = state.settings;
    state.settings = Object.assign({}, old, s);
    const btn = $('#btnRunNow');
    btn.disabled = true;
    $('#testResult').textContent = 'Levelek feldolgozása a szerveren… (akár 1–4 perc)';
    try {
      const data = await apiPost({ action: 'runNow' }, 330000);
      const st = data.stats || {};
      $('#testResult').textContent = '✅ Kész: ' + (st.processed || 0) + ' új levél, ebből ' + (st.orders || 0) + ' rendelés' +
        (st.errors ? ', ' + st.errors + ' hiba' : '') + '.';
    } catch (e) {
      $('#testResult').textContent = '❌ ' + e.message;
    } finally {
      state.settings = old;
      btn.disabled = false;
    }
  }

  function setupTimer() {
    clearInterval(state.timer);
    const min = state.settings.interval;
    if (min > 0) state.timer = setInterval(() => { if (!document.hidden) refresh(true); }, min * 60000);
  }

  /** Gyors beállítás linkkel: index.html#url=...&token=... (a hash nem megy el a szerverre). */
  function importFromHash() {
    if (!location.hash || location.hash.length < 5) return false;
    const p = new URLSearchParams(location.hash.slice(1));
    const url = p.get('url'), token = p.get('token');
    history.replaceState(null, '', location.pathname + location.search);
    if (url && token && validUrl(url)) {
      saveSettings(Object.assign({}, state.settings, { url: url, token: token }));
      toast('Beállítások importálva ✅');
      return true;
    }
    return false;
  }

  /* ---------------- Események ---------------- */
  function bind() {
    $('#btnRefresh').addEventListener('click', () => refresh(false));
    $('#btnSettings').addEventListener('click', openSettings);
    $('#btnOpenSetup').addEventListener('click', openSettings);
    $('#btnCancel').addEventListener('click', () => $('#settingsDialog').close());
    $('#btnTest').addEventListener('click', testConnection);
    $('#btnRunNow').addEventListener('click', runNow);

    $('#settingsForm').addEventListener('submit', (ev) => {
      const s = readForm();
      if (!validUrl(s.url) || !s.token) {
        ev.preventDefault();
        $('#testResult').textContent = '❌ Adj meg érvényes https URL-t és tokent.';
        return;
      }
      saveSettings(s);
      state.orders = [];
      refresh(false);
    });

    let searchT;
    $('#search').addEventListener('input', (e) => {
      clearTimeout(searchT);
      searchT = setTimeout(() => { state.query = e.target.value.trim(); render(); }, 120);
    });

    $$('.chip').forEach(c => c.addEventListener('click', () => {
      state.filter = c.dataset.filter;
      store.set(LS.filter, state.filter);
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }));

    // Delegált események a kártyákon
    $('#list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      if (btn.dataset.action === 'copy') { e.preventDefault(); copyText(btn.dataset.value); }
      if (btn.dataset.action === 'qr') { e.preventDefault(); openQr(btn.dataset.id); }
    });
    $('#list').addEventListener('change', (e) => {
      const cb = e.target.closest('[data-action="receive"]');
      if (cb) setReceived(cb.dataset.id, cb.checked);
    });

    $('#btnQrClose').addEventListener('click', closeQr);
    $('#qrDialog').addEventListener('click', (e) => { if (e.target.closest('.qr-full-box')) return; if (e.target.id !== 'btnQrClose') closeQr(); });
    $('#qrDialog').addEventListener('close', () => { if (state.wakeLock) { state.wakeLock.release().catch(() => {}); state.wakeLock = null; } });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && state.updated && Date.now() - new Date(state.updated).getTime() > 60000) refresh(true);
    });
    window.addEventListener('online', () => refresh(true));
    window.addEventListener('offline', () => { $('#offlineBanner').hidden = false; });

    // A QR-könyvtár későn töltődhet be – akkor rajzoljuk újra
    window.addEventListener('load', () => render());
  }

  /* ---------------- Indítás ---------------- */
  function init() {
    bind();
    importFromHash();
    const cached = store.get(LS.cache, null);
    if (cached && cached.orders) { state.orders = cached.orders; state.updated = cached.updated; }
    render();
    setupTimer();
    refresh(true);

    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').catch(err => console.warn('SW regisztráció sikertelen', err));
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
