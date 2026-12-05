/* ==========================================================================
   Csomagkövető PWA – Vanilla JS
   Backend: Google Apps Script Web App (doGet / doPost)
   Nyelv: magyar / angol · Témák: 7 szín · Kabala: nincs / cica / fóka
   ========================================================================== */
(function () {
  'use strict';

  /* ---------------- Tárolás ---------------- */
  const LS = {
    settings: 'ck_settings_v1',
    prefs: 'ck_prefs_v1',
    cache: 'ck_cache_v1',
    qr: 'ck_qr_cache_v1',
    filter: 'ck_filter_v1',
    view: 'ck_view_v1',
    tfilter: 'ck_tfilter_v1'
  };

  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
      catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); return true; }
      catch (e) { return false; }
    }
  };

  const state = {
    settings: Object.assign({ url: '', token: '', interval: 5, hideOld: true }, store.get(LS.settings, {})),
    prefs: Object.assign({ lang: guessLang(), theme: 'default', style: 'classic', mascot: 'none' }, store.get(LS.prefs, {})),
    orders: [],
    updated: null,
    filter: store.get(LS.filter, null),
    view: store.get(LS.view, 'parcels'),
    tfilter: store.get(LS.tfilter, null),
    query: '',
    loading: false,
    pending: new Set(),
    paxDir: {},          // kártyánként választott irány (Oda / Vissza / all)
    viewer: null,        // { list: [{fileId,title}], i }
    timer: null,
    wakeLock: null
  };

  function guessLang() {
    const l = (navigator.language || 'hu').toLowerCase();
    return l.indexOf('hu') === 0 ? 'hu' : 'en';
  }

  /* ---------------- Csomi Android-app híd (ha az appban fut) ---------------- */
  const native = () => (window.CsomiAndroid && typeof window.CsomiAndroid.setConfig === 'function') ? window.CsomiAndroid : null;
  function syncNative() {
    const n = native();
    if (!n) return;
    try {
      if (state.settings.url && state.settings.token) n.setConfig(state.settings.url, state.settings.token, state.prefs.lang);
    } catch (e) { /* régi app-verzió */ }
  }

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  /* ---------------- Fordítások ---------------- */
  const I18N = {
    hu: {
      appTitle: 'Csomagjaim', refresh: 'Frissítés', settings: 'Beállítások', viewLabel: 'Nézet',
      viewParcels: 'Csomagok', viewTickets: 'Jegyek',
      searchPh: 'Keresés: webshop, termék, kód, cím, úti cél…',
      chipPickup: 'Átvehető', chipTransit: 'Rendelve / úton', chipDone: 'Átvéve', chipAll: 'Összes',
      chipUpcoming: 'Közelgő', chipPast: 'Elmúlt',
      offline: 'Offline vagy – a legutóbb letöltött adatokat látod.',
      setupTitle: 'Kössük össze a backenddel', setupText: 'Add meg az Apps Script Web App URL-jét és az API tokent.',
      setupBtn: 'Beállítások megnyitása',
      settingsTitle: 'Beállítások', appearance: 'Megjelenés', language: 'Nyelv', theme: 'Szín', mascot: 'Kabala',
      mascotNone: 'Nincs', mascotCat: 'Cicás', mascotSeal: 'Fókás', connection: 'Kapcsolat',
      urlLabel: 'Apps Script Web App URL', tokenLabel: 'API token', autoRefresh: 'Automatikus frissítés',
      refOff: 'Kikapcsolva', ref2: '2 percenként', ref5: '5 percenként', ref15: '15 percenként',
      hideOld: '30 napnál régebbi átvett csomagok és elmúlt jegyek elrejtése',
      testBtn: 'Kapcsolat tesztelése', runNowBtn: 'Levelek feldolgozása most', cancel: 'Mégse', save: 'Mentés',
      localNote: 'Az adatok csak ezen az eszközön tárolódnak.', close: 'Bezárás',
      themes: { default: 'Alap', bw: 'Fekete-fehér', pink: 'Rózsaszín', purple: 'Lila', blue: 'Kék', karton: 'Kartondoboz', night: 'Éjféli neon' },
      styles: { classic: 'Klasszikus', minimal: 'Letisztult', elegant: 'Elegáns', playful: 'Bohókás', trendy: 'Trendi', young: 'Fiatalos' },
      pets: { none: 'Nincs', cat: 'Cica', dog: 'Kutya', seal: 'Fóka', pigeon: 'Galamb' }, style: 'Stílus', pet: 'Kiskedvenc',

      noSync: 'Még nincs szinkron', updatedAgo: 'Frissítve {t}',
      justNow: 'épp most', minAgo: '{n} perce', hourAgo: '{n} órája', dayAgo: '{n} napja',
      today: 'ma', tomorrow: 'holnap', yesterday: 'tegnap',
      copied: 'Kimásolva: {v}', refreshed: 'Frissítve', markedReceived: 'Átvettnek jelölve ✅', reverted: 'Visszaállítva',
      saveFailed: 'Nem sikerült menteni: {e}', imported: 'Beállítások importálva ✅',
      noResults: 'Nincs találat erre: „{q}”.',
      emptyPickup: 'Most nincs átvehető csomagod.', emptyTransit: 'Nincs folyamatban lévő rendelés.',
      emptyDone: 'Még nincs átvett csomag.', emptyAll: 'Még nincs rendelés. A levelek feldolgozása után itt jelennek meg.',
      emptyUpcoming: 'Nincs közelgő utazásod vagy eseményed.', emptyPast: 'Még nincs elmúlt jegy.',
      emptyTall: 'Még nincs jegyed. A jegyvásárlási levelek itt jelennek meg.',
      mascotEmptyCat: 'A cica szundít, nincs itt csomag.', mascotEmptySeal: 'A fóka napozik, nincs itt csomag.',
      unknown: 'Ismeretlen', qrAlt: 'Átvételi QR-kód', qrZoom: 'QR-kód nagyítása', tapToZoom: 'Koppints a nagyításhoz',
      pickupCode: 'Nyitókód', copy: 'Másolás', copyCode: 'Nyitókód másolása', pickupUntil: 'Átvehető eddig: {d}',
      map: 'Térkép', route: 'Útvonal', received: 'Átvéve', receive: 'Átvettem', manual: 'kézzel jelölve', saving: 'mentés…',
      details: 'Részletek', dId: 'Azonosító', dTracking: 'Csomagszám', dCarrier: 'Futár', dAccount: 'Fiók',
      dSubject: 'Utolsó levél', dUpdated: 'Frissítve', dSeller: 'Eladó',
      notShipped: 'Még nem adták fel', orderedToday: 'ma rendelve', waitingDays: '{n} napja vár feladásra',
      askSeller: 'érdemes rákérdezni az eladónál',
      mascotPickupCat: 'Miaú! Átvehető a csomagod.', mascotPickupSeal: 'Arf! Átvehető a csomagod.',
      bookingRef: 'Foglalási szám', copyRef: 'Foglalási szám másolása', addCal: 'Naptárba', pastBadge: 'Elmúlt',
      ticketQrAlt: 'Jegy QR-kódja', calSeller: 'Eladó', calRef: 'Foglalás', calSeat: 'Hely',
      inMin: '{n} perc múlva', todayInHours: 'ma, {n} óra múlva', startedToday: 'ma, már elkezdődött', inDays: '{n} nap múlva', past: 'elmúlt',
      qrLibMissing: 'A QR-generátor nem töltött be (offline?). Kód: {c}', qrLoadFail: 'A QR-kép nem tölthető be.', loading: 'Betöltés…',
      errNotJson: 'Nem JSON válasz – ellenőrizd a Web App URL-t (…/exec) és a hozzáférést („Bárki”).',
      errToken: 'Hibás API token.', errUnknown: 'Ismeretlen hiba', errPrefix: 'Hiba: {e}',
      badUrl: '❌ Érvénytelen URL (https:// kell).', echoUrl: '❌ Ez nem a webalkalmazás címe. A …/exec végű URL kell (Bevezetések kezelése → Másolás).',
      testing: 'Tesztelés…', testOk: '✅ Kapcsolat rendben – {n} sor a táblázatban.',
      netErr: '❌ Hálózati/CORS hiba – ellenőrizd az URL-t és a „Bárki” hozzáférést.',
      needUrlToken: 'Előbb add meg az URL-t és a tokent.', running: 'Levelek feldolgozása a szerveren… (akár 1–4 perc)',
      runDone: '✅ Kész: {p} új levél, ebből {o} rendelés/jegy{e}.', runErrors: ', {n} hiba', invalidForm: '❌ Adj meg érvényes https URL-t és tokent.',
      passengers: 'Utasok és jegyek', ticketsSummary: '{t} jegy · {p} utas · {b} foglalás', bookingRefs: 'Foglalási számok',
      ticketN: '{n}. jegy', openPdf: 'Megnyitás PDF-ként', pdfFail: 'Az előnézet nem tölthető be. Nyisd meg PDF-ként:',
      showTicketHint: 'Ellenőrzéskor a teljes jegyet mutasd fel. Nagyításhoz húzd szét két ujjal.',
      zoomHint: 'A jegy kódja nagyítva. Ha a kalauz a teljes jegyet kéri:', fullTicket: 'Teljes jegy', bigCode: 'Kód nagyban',
      dirAll: 'Mind', prev: '‹ Előző', next: 'Következő ›',
      rateLimited: '⏳ A Gemini ingyenes kerete most betelt – pár perc múlva magától újrapróbálja.',
      notReady: 'Még nem vehető át', storeCode: 'Rendelésszám – mondd be a pultnál', openingHours: 'Nyitva: {h}',
      mascotStoreCat: 'Miaú! Átveheted a boltban.', mascotStoreSeal: 'Arf! Átveheted a boltban.',
      paxSummary: '{p} utas · oda-vissza · {b} foglalás', doc: 'jegy', docs: 'jegy', seatShort: 'hely',
      paxNote: 'Az Oda/Vissza gomb megnyitja az utas menetjegyét, a Következő ›-vel jön a helyjegye, majd a következő utas.'
    },
    en: {
      appTitle: 'My parcels', refresh: 'Refresh', settings: 'Settings', viewLabel: 'View',
      viewParcels: 'Parcels', viewTickets: 'Tickets',
      searchPh: 'Search: shop, item, code, address, destination…',
      chipPickup: 'Ready', chipTransit: 'Ordered / on the way', chipDone: 'Picked up', chipAll: 'All',
      chipUpcoming: 'Upcoming', chipPast: 'Past',
      offline: 'You are offline – showing the last downloaded data.',
      setupTitle: 'Connect to your backend', setupText: 'Enter the Apps Script Web App URL and the API token.',
      setupBtn: 'Open settings',
      settingsTitle: 'Settings', appearance: 'Appearance', language: 'Language', theme: 'Colour', mascot: 'Mascot',
      mascotNone: 'None', mascotCat: 'Cat', mascotSeal: 'Seal', connection: 'Connection',
      urlLabel: 'Apps Script Web App URL', tokenLabel: 'API token', autoRefresh: 'Auto refresh',
      refOff: 'Off', ref2: 'Every 2 minutes', ref5: 'Every 5 minutes', ref15: 'Every 15 minutes',
      hideOld: 'Hide parcels picked up and tickets used more than 30 days ago',
      testBtn: 'Test connection', runNowBtn: 'Process emails now', cancel: 'Cancel', save: 'Save',
      localNote: 'Your data is stored only on this device.', close: 'Close',
      themes: { default: 'Classic', bw: 'Black & white', pink: 'Pink', purple: 'Purple', blue: 'Blue', karton: 'Cardboard', night: 'Midnight neon' },
      styles: { classic: 'Classic', minimal: 'Minimal', elegant: 'Elegant', playful: 'Playful', trendy: 'Trendy', young: 'Bold & young' },
      pets: { none: 'None', cat: 'Cat', dog: 'Dog', seal: 'Seal', pigeon: 'Pigeon' }, style: 'Style', pet: 'Pet',

      noSync: 'Not synced yet', updatedAgo: 'Updated {t}',
      justNow: 'just now', minAgo: '{n} min ago', hourAgo: '{n} h ago', dayAgo: '{n} days ago',
      today: 'today', tomorrow: 'tomorrow', yesterday: 'yesterday',
      copied: 'Copied: {v}', refreshed: 'Updated', markedReceived: 'Marked as picked up ✅', reverted: 'Undone',
      saveFailed: 'Could not save: {e}', imported: 'Settings imported ✅',
      noResults: 'No results for “{q}”.',
      emptyPickup: 'No parcels ready for pickup.', emptyTransit: 'No orders in progress.',
      emptyDone: 'No picked-up parcels yet.', emptyAll: 'No orders yet. They appear here once your emails are processed.',
      emptyUpcoming: 'No upcoming trips or events.', emptyPast: 'No past tickets yet.',
      emptyTall: 'No tickets yet. Ticket purchase emails show up here.',
      mascotEmptyCat: 'The cat is napping – no parcels here.', mascotEmptySeal: 'The seal is sunbathing – no parcels here.',
      unknown: 'Unknown', qrAlt: 'Pickup QR code', qrZoom: 'Enlarge QR code', tapToZoom: 'Tap to enlarge',
      pickupCode: 'Pickup code', copy: 'Copy', copyCode: 'Copy pickup code', pickupUntil: 'Pick up by {d}',
      map: 'Map', route: 'Directions', received: 'Picked up', receive: 'I picked it up', manual: 'marked by hand', saving: 'saving…',
      details: 'Details', dId: 'ID', dTracking: 'Tracking no.', dCarrier: 'Carrier', dAccount: 'Account',
      dSubject: 'Last email', dUpdated: 'Updated', dSeller: 'Seller',
      notShipped: 'Not shipped yet', orderedToday: 'ordered today', waitingDays: 'waiting {n} days to ship',
      askSeller: 'worth asking the seller',
      mascotPickupCat: 'Meow! Your parcel is ready.', mascotPickupSeal: 'Arf! Your parcel is ready.',
      bookingRef: 'Booking ref', copyRef: 'Copy booking reference', addCal: 'Add to calendar', pastBadge: 'Past',
      ticketQrAlt: 'Ticket QR code', calSeller: 'Seller', calRef: 'Booking', calSeat: 'Seat',
      inMin: 'in {n} min', todayInHours: 'today, in {n} h', startedToday: 'today, already started', inDays: 'in {n} days', past: 'past',
      qrLibMissing: 'QR generator did not load (offline?). Code: {c}', qrLoadFail: 'Could not load the QR image.', loading: 'Loading…',
      errNotJson: 'Not a JSON response – check the Web App URL (…/exec) and access (“Anyone”).',
      errToken: 'Wrong API token.', errUnknown: 'Unknown error', errPrefix: 'Error: {e}',
      badUrl: '❌ Invalid URL (must start with https://).', echoUrl: '❌ That is not the web app URL. Use the one ending in …/exec (Manage deployments → Copy).',
      testing: 'Testing…', testOk: '✅ Connected – {n} rows in the sheet.',
      netErr: '❌ Network/CORS error – check the URL and the “Anyone” access setting.',
      needUrlToken: 'Enter the URL and token first.', running: 'Processing emails on the server… (up to 1–4 minutes)',
      runDone: '✅ Done: {p} new emails, {o} orders/tickets{e}.', runErrors: ', {n} errors', invalidForm: '❌ Enter a valid https URL and token.',
      passengers: 'Passengers & tickets', ticketsSummary: '{t} tickets · {p} passengers · {b} bookings', bookingRefs: 'Booking refs',
      ticketN: 'Ticket {n}', openPdf: 'Open as PDF', pdfFail: 'Preview could not be loaded. Open it as a PDF:',
      showTicketHint: 'Show the whole ticket at inspection. Pinch to zoom.',
      zoomHint: 'The ticket code, enlarged. If the inspector wants the whole ticket:', fullTicket: 'Whole ticket', bigCode: 'Big code',
      dirAll: 'All', prev: '‹ Previous', next: 'Next ›',
      rateLimited: '⏳ Gemini free quota is used up for now – it will retry automatically in a few minutes.',
      notReady: 'Not ready for pickup yet', storeCode: 'Order number – tell it at the counter', openingHours: 'Open: {h}',
      mascotStoreCat: 'Meow! Ready for pickup in store.', mascotStoreSeal: 'Arf! Ready for pickup in store.',
      paxSummary: '{p} passengers · return trip · {b} bookings', doc: 'ticket', docs: 'tickets', seatShort: 'seat',
      paxNote: 'Outbound/Return opens the passenger’s ticket; Next › shows the seat reservation, then the next passenger.'
    }
  };

  const LABELS = {
    hu: {},
    en: {
      'Megrendelve': 'Ordered', 'Úton van': 'On the way', 'Átvehető': 'Ready for pickup', 'Átvéve': 'Picked up',
      'Jegy': 'Ticket', 'Ismeretlen': 'Unknown',
      'Házhozszállítás': 'Home delivery', 'Csomagautomata': 'Parcel locker', 'Átvételi pont': 'Pickup point', 'Személyes átvétel': 'In-store pickup',
      'Utazás': 'Travel', 'Esemény': 'Event', 'Csomag': 'Parcel',
      'Vonat': 'Train', 'Repülő': 'Flight', 'Busz': 'Bus', 'Hajó': 'Ferry', 'Színház': 'Theatre', 'Koncert': 'Concert',
      'Mozi': 'Cinema', 'Sport': 'Sport', 'Fesztivál': 'Festival', 'Múzeum': 'Museum', 'Egyéb': 'Other',
      'Menetjegy': 'Train ticket', 'Helyjegy': 'Seat reservation', 'Beszállókártya': 'Boarding pass', 'Belépőjegy': 'Admission',
      'Oda': 'Outbound', 'Vissza': 'Return', 'Oda-vissza': 'Return trip'
    }
  };

  function t(key, vars) {
    const dict = I18N[state.prefs.lang] || I18N.hu;
    let s = dict[key] !== undefined ? dict[key] : (I18N.hu[key] !== undefined ? I18N.hu[key] : key);
    if (vars) Object.keys(vars).forEach(k => { s = s.split('{' + k + '}').join(vars[k]); });
    return s;
  }
  /** A backendből jövő magyar értékek (státusz, helyszín, kategória) megjelenítése a választott nyelven. */
  function L(v) { return (LABELS[state.prefs.lang] || {})[v] || v; }

  const DATE_NAMES = {
    hu: {
      months: ['jan.', 'febr.', 'márc.', 'ápr.', 'máj.', 'jún.', 'júl.', 'aug.', 'szept.', 'okt.', 'nov.', 'dec.'],
      days: ['vasárnap', 'hétfő', 'kedd', 'szerda', 'csütörtök', 'péntek', 'szombat']
    },
    en: {
      months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
      days: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
    }
  };
  const DN = () => DATE_NAMES[state.prefs.lang] || DATE_NAMES.hu;
  function shortDate(d) {
    const n = DN();
    return state.prefs.lang === 'en' ? n.months[d.getMonth()] + ' ' + d.getDate() : n.months[d.getMonth()] + ' ' + d.getDate() + '.';
  }

  /* ---------------- Témák és kabalák ---------------- */
  const THEMES = [
    { id: 'default', primary: '#4f46e5', bg: '#f4f5fb' },
    { id: 'bw',      primary: '#111111', bg: '#ffffff' },
    { id: 'pink',    primary: '#c81e6a', bg: '#fff1f7' },
    { id: 'purple',  primary: '#6d28d9', bg: '#f5f3ff' },
    { id: 'blue',    primary: '#1d4ed8', bg: '#eff6ff' },
    { id: 'karton',  primary: '#7c4a1e', bg: '#efe3cf' },
    { id: 'night',   primary: '#c6f432', bg: '#0e1022' }
  ];

  /* ---- Stílusok: betűtípusok (Google Fonts) ---- */
  const STYLES = ['classic', 'minimal', 'elegant', 'playful', 'trendy', 'young'];
  const STYLE_FONTS = {
    minimal: 'family=Inter:wght@400;500;600;700',
    elegant: 'family=Fraunces:opsz,wght@9..144,500;9..144,600;9..144,700&family=DM+Sans:wght@400;500;600;700',
    playful: 'family=Fredoka:wght@400;500;600;700',
    trendy: 'family=Space+Grotesk:wght@400;500;600;700',
    young: 'family=Bricolage+Grotesque:opsz,wght@12..96,400;12..96,600;12..96,800'
  };
  const STYLE_SAMPLE_FONT = { classic: 'system-ui', minimal: 'Inter', elegant: 'Fraunces', playful: 'Fredoka', trendy: 'Space Grotesk', young: 'Bricolage Grotesque' };
  function loadStyleFont(style) {
    const q = STYLE_FONTS[style];
    if (!q || document.getElementById('ck-font-' + style)) return;
    const l = document.createElement('link');
    l.id = 'ck-font-' + style; l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?' + q + '&display=swap';
    document.head.appendChild(l);
  }

  /* ---- Kiskedvencek (pets.js) ---- */
  const PETS = ['cat', 'dog', 'seal', 'pigeon'];
  const PET_TEXT = {
    hu: {
      cat: { pickup: 'Miaú! Átvehető a csomagod.', store: 'Miaú! Átveheted a boltban.', empty: 'A cica szundít, nincs itt csomag.' },
      dog: { pickup: 'Vau! Átvehető a csomagod.', store: 'Vau! Átveheted a boltban.', empty: 'A kutyus a labdáját keresi, nincs itt csomag.' },
      seal: { pickup: 'Arf! Átvehető a csomagod.', store: 'Arf! Átveheted a boltban.', empty: 'A fóka napozik, nincs itt csomag.' },
      pigeon: { pickup: 'Burukk! Átvehető a csomagod.', store: 'Burukk! Átveheted a boltban.', empty: 'A galamb morzsát csipeget, nincs itt csomag.' }
    },
    en: {
      cat: { pickup: 'Meow! Your parcel is ready.', store: 'Meow! Ready for pickup in store.', empty: 'The cat is napping – no parcels here.' },
      dog: { pickup: 'Woof! Your parcel is ready.', store: 'Woof! Ready for pickup in store.', empty: 'The pup is looking for its ball – no parcels here.' },
      seal: { pickup: 'Arf! Your parcel is ready.', store: 'Arf! Ready for pickup in store.', empty: 'The seal is sunbathing – no parcels here.' },
      pigeon: { pickup: 'Coo! Your parcel is ready.', store: 'Coo! Ready for pickup in store.', empty: 'The pigeon is pecking crumbs – no parcels here.' }
    }
  };
  const petText = (kind) => {
    const m = state.prefs.mascot;
    const lang = PET_TEXT[state.prefs.lang] ? state.prefs.lang : 'hu';
    return (PET_TEXT[lang][m] || {})[kind] || '';
  };
  const petSvg = (name) => ((window.CSOMI_PETS || {})[name]) || '';
  const mascotSvg = () => petSvg(state.prefs.mascot);

  function applyPrefs() {
    const p = state.prefs;
    document.documentElement.setAttribute('data-theme', p.theme);
    if (STYLES.indexOf(p.style) < 0) p.style = 'classic';
    document.documentElement.setAttribute('data-style', p.style);
    loadStyleFont(p.style);
    document.documentElement.setAttribute('lang', p.lang);
    const th = THEMES.find(x => x.id === p.theme) || THEMES[0];
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', p.theme === 'night' ? th.bg : th.primary);
    document.title = 'Csomi';
    const n = native();
    if (n && typeof n.setThemeColor === 'function') {
      try { n.setThemeColor(th.bg); } catch (e) { /* nem kritikus */ }
    }

    $$('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    $$('[data-i18n-ph]').forEach(el => { el.setAttribute('placeholder', t(el.dataset.i18nPh)); });
    $$('[data-i18n-aria]').forEach(el => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });

    $$('[data-lang]').forEach(b => { b.classList.toggle('on', b.dataset.lang === p.lang); b.setAttribute('aria-pressed', b.dataset.lang === p.lang); });
    const styleNames = t('styles');
    $('#styleGrid').innerHTML = STYLES.map(st => `
      <button type="button" class="style-card${st === p.style ? ' on' : ''}" data-style-id="${st}" aria-pressed="${st === p.style}">
        <span class="aa" style="font-family:'${STYLE_SAMPLE_FONT[st]}', system-ui">Aa</span><span class="nm">${esc(styleNames[st])}</span>
      </button>`).join('');
    const petNames = t('pets');
    $('#petGrid').innerHTML = ['none'].concat(PETS).map(pt => `
      <button type="button" class="pet-card${pt === p.mascot ? ' on' : ''}" data-mascot="${pt}" aria-pressed="${pt === p.mascot}">
        <span class="pet-mini">${pt === 'none' ? '–' : petSvg(pt)}</span>${esc(petNames[pt])}
      </button>`).join('');

    const names = t('themes');
    $('#themeGrid').innerHTML = THEMES.map(x => `
      <button type="button" class="swatch${x.id === p.theme ? ' on' : ''}" data-theme-id="${x.id}" aria-pressed="${x.id === p.theme}">
        <span class="dot" style="background:linear-gradient(135deg, ${x.primary} 50%, ${x.bg} 50%)"></span>${esc(names[x.id])}
      </button>`).join('');

    $('#brandIcon').innerHTML = p.mascot !== 'none' ? mascotSvg() : '📦';
  }

  function setPref(key, value) {
    state.prefs[key] = value;
    store.set(LS.prefs, state.prefs);
    applyPrefs();
    render();
    if (key === 'lang') syncNative();
  }

  /* ---------------- Segédek ---------------- */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function toast(msg, ms) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('show'), ms || 2200);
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

  /** "2026-12-08" / "2026-12-08 14:00–18:00" / "2026-12-10 - 2026-12-14" → olvasható dátum a választott nyelven. */
  function prettyDate(s) {
    if (!s) return '';
    const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}:\d{2}))?(?::\d{2})?(.*)$/);
    if (!m) return String(s);
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    if (isNaN(d)) return String(s);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.round((d - today) / 86400000);
    const n = DN();
    let label = state.prefs.lang === 'en'
      ? n.days[d.getDay()].slice(0, 3) + ', ' + shortDate(d)
      : shortDate(d) + ', ' + n.days[d.getDay()];
    if (diff === 0) label = t('today');
    else if (diff === 1) label = t('tomorrow');
    else if (diff === -1) label = t('yesterday');
    const time = m[4] ? ' ' + m[4] : '';
    let rest = (m[5] || '').trim();
    rest = rest.replace(/(\d{4})-(\d{2})-(\d{2})/g, (_, y, mo, da) => shortDate(new Date(+y, +mo - 1, +da)));
    rest = rest.replace(/^-\s*/, '– ');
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
    if (sec < 60) return t('justNow');
    if (sec < 3600) return t('minAgo', { n: Math.round(sec / 60) });
    if (sec < 86400) return t('hourAgo', { n: Math.round(sec / 3600) });
    return t('dayAgo', { n: Math.round(sec / 86400) });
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
    toast(t('copied', { v: text }));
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

  /* ---------------- Kategóriák ---------------- */
  function isTicket(o) {
    return o.category === 'Utazás' || o.category === 'Esemény' || o.status === 'Jegy';
  }

  /** Jegy: közelgő, amíg a vége (vagy kezdése) el nem múlt; dátum nélkül közelgőnek számít. */
  function ticketCat(o) {
    const end = parseDate(o.end) || parseDate(o.start);
    if (!end) return 'upcoming';
    return end.getTime() >= Date.now() ? 'upcoming' : 'past';
  }

  function category(o) {
    if (o.received || o.status === 'Átvéve') return 'done';
    if (o.status === 'Átvehető') return 'pickup';
    return 'transit';
  }
  const STATUS_CLASS = { 'Megrendelve': 'st-ordered', 'Úton van': 'st-transit', 'Átvehető': 'st-pickup', 'Átvéve': 'st-done' };
  const TYPE_ICON = { 'Csomagautomata': '🗄️', 'Átvételi pont': '🏪', 'Házhozszállítás': '🏠', 'Személyes átvétel': '🏬' };

  function visibleOrders() {
    const thirtyDays = Date.now() - 30 * 86400000;
    return state.orders.filter(o => {
      if (!state.settings.hideOld) return true;
      if (isTicket(o)) {
        if (ticketCat(o) !== 'past') return true;
        const d = parseDate(o.end) || parseDate(o.start);
        return !(d && d.getTime() < thirtyDays);
      }
      if (category(o) === 'done') {
        const ts = new Date(o.updatedAt).getTime();
        if (!isNaN(ts) && ts < thirtyDays) return false;
      }
      return true;
    });
  }

  function matchesQuery(o, q) {
    if (!q) return true;
    const hay = [o.id, o.webshop, o.item, o.address, o.pickupCode, o.tracking, o.carrier, o.status, L(o.status),
      o.deliveryType, o.origin, o.destination, o.seat, o.ticketType, L(o.ticketType), o.category]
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

  function sortTickets(list) {
    return list.slice().sort((a, b) => {
      const ca = ticketCat(a), cb = ticketCat(b);
      if (ca !== cb) return ca === 'upcoming' ? -1 : 1;
      const da = parseDate(a.start), db = parseDate(b.start);
      if (da && db) return ca === 'upcoming' ? da - db : db - da;
      if (da) return -1; if (db) return 1;
      return String(b.updatedAt).localeCompare(String(a.updatedAt));
    });
  }

  /* ---------------- Renderelés ---------------- */
  function render() {
    const hasSettings = !!(state.settings.url && state.settings.token);
    $('#setupState').hidden = hasSettings;
    $('#lastSync').textContent = state.updated ? t('updatedAgo', { t: relTime(state.updated) }) : t('noSync');
    if (!hasSettings) {
      $('#list').innerHTML = '';
      $('#emptyState').hidden = true;
      $('#skeleton').hidden = true;
      return;
    }

    const all = visibleOrders();
    const parcels = all.filter(o => !isTicket(o));
    const tickets = all.filter(isTicket);
    const counts = { pickup: 0, transit: 0, done: 0, all: parcels.length, upcoming: 0, past: 0, tall: tickets.length };
    parcels.forEach(o => counts[category(o)]++);
    const tgroups = groupTickets(tickets);
    counts.tall = tgroups.length;
    tgroups.forEach(g => counts[ticketCat(g.primary)]++);
    counts.vparcels = counts.pickup + counts.transit;
    counts.vtickets = counts.upcoming;
    $$('[data-count]').forEach(el => { el.textContent = counts[el.dataset.count]; });

    const view = state.view === 'tickets' ? 'tickets' : 'parcels';
    $$('.view-btn').forEach(b => {
      const on = b.dataset.view === view;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $('#chipsParcels').hidden = view !== 'parcels';
    $('#chipsTickets').hidden = view !== 'tickets';

    let list, emptyKey;
    if (view === 'parcels') {
      const filter = state.filter || (counts.pickup ? 'pickup' : (counts.transit ? 'transit' : 'all'));
      $$('[data-filter]').forEach(c => {
        const on = c.dataset.filter === filter;
        c.classList.toggle('active', on);
        c.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      list = sortOrders(parcels.filter(o => (filter === 'all' || category(o) === filter) && matchesQuery(o, state.query)));
      emptyKey = { pickup: 'emptyPickup', transit: 'emptyTransit', done: 'emptyDone', all: 'emptyAll' }[filter];
    } else {
      const tfilter = state.tfilter || (counts.upcoming ? 'upcoming' : 'tall');
      $$('[data-tfilter]').forEach(c => {
        const on = c.dataset.tfilter === tfilter;
        c.classList.toggle('active', on);
        c.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      list = sortTickets(tgroups
        .filter(g => (tfilter === 'tall' || ticketCat(g.primary) === tfilter) &&
          g.orders.some(o => matchesQuery(o, state.query) || (o.ticketFiles || []).some(f => matchesQuery({ id: f.passenger, item: f.desc }, state.query))))
        .map(g => g.primary))
        .map(p => tgroups.find(g => g.primary === p));
      emptyKey = { upcoming: 'emptyUpcoming', past: 'emptyPast', tall: 'emptyTall' }[tfilter];
    }

    $('#skeleton').hidden = !(state.loading && !state.orders.length);
    $('#list').innerHTML = view === 'tickets' ? list.map(ticketCardHtml).join('') : list.map(cardHtml).join('');

    const empty = !state.loading && list.length === 0;
    $('#emptyState').hidden = !empty;
    if (empty) {
      let txt = state.query ? t('noResults', { q: state.query }) : t(emptyKey);
      if (!state.query && state.prefs.mascot !== 'none') txt += ' ' + petText('empty');
      $('#emptyText').textContent = txt;
      $('#emptyArt').innerHTML = state.prefs.mascot !== 'none' ? mascotSvg() : '🎉';
    }

    $$('[data-qr-text]').forEach(el => drawQr(el, el.dataset.qrText, 6));
    $$('[data-qr-ref]').forEach(el => loadQrRef(el, el.dataset.qrRef));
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
    const withMascot = cat === 'pickup' && state.prefs.mascot !== 'none';

    let qrHtml = '';
    if (cat !== 'done' && (o.qrImage || o.qrRef || o.qrText)) {
      const inner = o.qrImage ? `<img src="${esc(o.qrImage)}" alt="${esc(t('qrAlt'))}">`
        : o.qrRef ? `<span data-qr-ref="${esc(o.qrRef)}" style="display:block;width:200px;height:200px"></span>`
        : `<span data-qr-text="${esc(o.qrText)}" style="display:block;width:200px;height:200px"></span>`;
      qrHtml = `<div class="qr-wrap"><button class="qr-thumb" data-action="qr" data-id="${esc(o.id)}" aria-label="${esc(t('qrZoom'))}">${inner}</button></div>
        <div class="qr-hint">${esc(t('tapToZoom'))}</div>`;
    }

    const isStore = o.deliveryType === 'Személyes átvétel';
    const storeRef = isStore && !o.pickupCode && cat === 'pickup' && o.id && !/^GEN-/.test(o.id) ? o.id : '';
    const codeHtml = storeRef ? `
      <div class="code-row">
        <div>
          <div class="code-label">${esc(t('storeCode'))}</div>
          <div class="code-value${storeRef.length > 7 ? ' long' : ''}">${esc(storeRef)}</div>
        </div>
        <button class="btn btn-copy" data-action="copy" data-value="${esc(storeRef)}" aria-label="${esc(t('copy'))}">📋 ${esc(t('copy'))}</button>
      </div>` : o.pickupCode && cat !== 'done' ? `
      <div class="code-row">
        <div>
          <div class="code-label">${esc(t('pickupCode'))}</div>
          <div class="code-value${o.pickupCode.length > 9 ? ' long' : ''}">${esc(o.pickupCode)}</div>
        </div>
        <button class="btn btn-copy" data-action="copy" data-value="${esc(o.pickupCode)}" aria-label="${esc(t('copyCode'))}">📋 ${esc(t('copy'))}</button>
      </div>` : '';

    const mascotLine = withMascot ? `<div class="mascot-line">${esc(petText(isStore ? 'store' : 'pickup'))}</div>` : '';
    const pickupBox = (codeHtml || qrHtml || mascotLine) ? `<div class="pickup-box">${mascotLine}${codeHtml}${qrHtml}</div>` : '';

    const metaParts = [];
    if (o.deliveryType) metaParts.push(`<span>${TYPE_ICON[o.deliveryType] || '📍'} ${esc(L(o.deliveryType))}</span>`);
    if (o.eta && cat !== 'done') metaParts.push(`<span>🗓️ ${esc(prettyDate(o.eta))}</span>`);
    if (deadline && cat === 'pickup') metaParts.push(`<span class="${deadlineSoon ? 'deadline' : ''}">⏳ ${esc(t('pickupUntil', { d: deadline }))}</span>`);
    if (cat === 'done' && o.updatedAt) metaParts.push(`<span>✅ ${esc(relTime(o.updatedAt))}</span>`);
    if (o.openingHours && cat !== 'done') metaParts.push(`<span>🕘 ${esc(t('openingHours', { h: o.openingHours }))}</span>`);

    let waitingHtml = '';
    if (o.status === 'Megrendelve' && !o.received) {
      const since = o.createdAt ? new Date(o.createdAt) : null;
      if (since && !isNaN(since)) {
        const days = Math.floor((Date.now() - since.getTime()) / 86400000);
        const late = days >= 5;
        const txt = days <= 0 ? t('orderedToday') : t('waitingDays', { n: days });
        const what = isStore ? t('notReady') : t('notShipped');
        const txt2 = isStore ? (days <= 0 ? t('orderedToday') : t('dayAgo', { n: days })) : txt;
        waitingHtml = `<div class="waiting${late ? ' late' : ''}">${late ? '⚠️' : '⏳'} ${esc(what)} · ${esc(txt2)}${late ? ' – ' + esc(t('askSeller')) : ''}</div>`;
      } else {
        waitingHtml = `<div class="waiting">⏳ ${esc(isStore ? t('notReady') : t('notShipped'))}</div>`;
      }
    }

    const details = [
      [t('dId'), o.id], [t('dTracking'), o.tracking], [t('dCarrier'), o.carrier],
      [t('dAccount'), o.account], [t('dSubject'), o.subject], [t('dUpdated'), o.updatedAt ? o.updatedAt.replace('T', ' ') : '']
    ].filter(r => r[1]).map(r => `<dt>${esc(r[0])}</dt><dd>${esc(r[1])}</dd>`).join('');

    const pending = state.pending.has(o.id);

    return `
    <article class="card is-${cat}${withMascot ? ' has-mascot' : ''}" data-id="${esc(o.id)}">
      ${withMascot ? `<div class="mascot-peek" aria-hidden="true">${mascotSvg()}</div>` : ''}
      <div class="card-head">
        <div class="shop-avatar" style="background:hsl(${hue} 62% 42%)" aria-hidden="true">${esc(initials(o.webshop))}</div>
        <div class="card-title">
          <h3>${esc(o.webshop || t('unknown'))}</h3>
          ${o.item ? `<p class="item">${esc(o.item)}</p>` : ''}
        </div>
        <span class="badge ${STATUS_CLASS[status] || 'st-ordered'}">${esc(L(status))}</span>
      </div>
      ${metaParts.length ? `<div class="meta">${metaParts.join('')}</div>` : ''}
      ${waitingHtml}
      ${o.address && cat !== 'done' ? `<div class="address">📍 ${esc(o.address)}</div>` : ''}
      ${pickupBox}
      ${showMaps ? `
      <div class="actions">
        <a class="btn btn-primary" href="${esc(mapsSearchUrl(q))}" target="_blank" rel="noopener">🗺️ ${esc(t('map'))}</a>
        <a class="btn" href="${esc(mapsDirUrl(q))}" target="_blank" rel="noopener">🧭 ${esc(t('route'))}</a>
      </div>` : ''}
      <label class="receive">
        <input type="checkbox" data-action="receive" data-id="${esc(o.id)}" ${o.received ? 'checked' : ''} ${pending ? 'disabled' : ''}>
        <span class="box"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg></span>
        <span>
          <span class="label">${esc(o.received ? t('received') : t('receive'))}</span>
          ${o.manual ? `<span class="sub"> · ${esc(t('manual'))}</span>` : ''}
          ${pending ? `<span class="sub"> · ${esc(t('saving'))}</span>` : ''}
        </span>
      </label>
      ${details ? `<details class="more"><summary>${esc(t('details'))}</summary><dl>${details}</dl></details>` : ''}
    </article>`;
  }

  /* ---------------- Jegyek ---------------- */
  const TICKET_ICON = { 'Vonat': '🚆', 'Repülő': '✈️', 'Busz': '🚌', 'Hajó': '⛴️', 'Színház': '🎭', 'Koncert': '🎵',
    'Mozi': '🎬', 'Sport': '🏟️', 'Fesztivál': '🎪', 'Múzeum': '🏛️', 'Egyéb': '🎫' };

  function untilText(d, hasTime) {
    const now = new Date();
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const day = new Date(d); day.setHours(0, 0, 0, 0);
    const diffDays = Math.round((day - today) / 86400000);
    if (diffDays < 0) return t('past');
    if (diffDays === 0) {
      if (!hasTime) return t('today');
      const mins = Math.round((d - now) / 60000);
      if (mins < 0) return t('startedToday');
      if (mins < 60) return t('inMin', { n: mins });
      return t('todayInHours', { n: Math.floor(mins / 60) });
    }
    if (diffDays === 1) return t('tomorrow');
    return t('inDays', { n: diffDays });
  }

  /** Google Naptár sablonlink – a felhasználó hagyja jóvá a mentést. */
  function calendarUrl(o) {
    const s = String(o.start || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
    if (!s) return '';
    const pad = n => String(n).padStart(2, '0');
    let dates;
    if (s[4]) {
      const st = new Date(+s[1], +s[2] - 1, +s[3], +s[4], +s[5]);
      let en = parseDate(o.end);
      if (!en || !/\d{2}:\d{2}/.test(o.end) || en <= st) en = new Date(st.getTime() + (o.category === 'Esemény' ? 3 : 2) * 3600000);
      const f = d => d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + 'T' + pad(d.getHours()) + pad(d.getMinutes()) + '00';
      dates = f(st) + '/' + f(en);
    } else {
      const st = new Date(+s[1], +s[2] - 1, +s[3]);
      const en = new Date(st.getTime() + 86400000);
      const f = d => d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
      dates = f(st) + '/' + f(en);
    }
    const title = (TICKET_ICON[o.ticketType] || '🎫') + ' ' + (o.item || o.webshop || 'Jegy');
    const details = [o.webshop && t('calSeller') + ': ' + o.webshop, o.id && t('calRef') + ': ' + o.id, o.seat && t('calSeat') + ': ' + o.seat]
      .filter(Boolean).join('\n');
    const loc = o.category === 'Utazás' ? (o.origin || o.destination || '') : (o.destination || '');
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE&ctz=Europe%2FBudapest' +
      '&text=' + encodeURIComponent(title) + '&dates=' + dates +
      '&details=' + encodeURIComponent(details) + '&location=' + encodeURIComponent(loc);
  }

  /** Azonos utazás/esemény (ugyanaz a kezdés) több foglalása egy kártyára kerül. */
  function groupTickets(list) {
    const groups = [];
    const byKey = {};
    list.forEach(o => {
      const norm = v => String(v || '').toLowerCase().replace(/[^0-9a-záéíóöőúüű]/g, '');
      // Ugyanazon a napon, ugyanannál az eladónál vett jegyek = egy utazás/esemény
      // (a csoportos vásárlások külön foglalási számmal is összekerülnek)
      const firstWord = norm(String(o.webshop || '').split(/\s+/)[0]);
      const key = !/^\d{4}-\d{2}-\d{2}/.test(o.start || '') ? 'id|' + o.id
        : o.category === 'Utazás' ? 'Utazás|' + o.start.slice(0, 10)
        : (o.category || '') + '|' + o.start.slice(0, 10) + '|' + firstWord;
      if (!byKey[key]) { byKey[key] = { key: key, orders: [] }; groups.push(byKey[key]); }
      byKey[key].orders.push(o);
    });
    const realTime = v => /\d{2}:\d{2}/.test(v || '') && !/00:00/.test(v);
    groups.forEach(g => {
      g.primary = g.orders.slice().sort((a, b) =>
        (realTime(b.start) ? 1 : 0) - (realTime(a.start) ? 1 : 0) ||
        (b.end ? 1 : 0) - (a.end ? 1 : 0) || String(b.item || '').length - String(a.item || '').length)[0];
      // legkorábbi valódi indulás, legkésőbbi érkezés az összes foglalásból
      const starts = g.orders.map(x => x.start).filter(realTime).sort();
      // a jegy érvényességének vége (23:59) nem érkezési idő
      const ends = g.orders.map(x => x.end).filter(v => realTime(v) && !/23:59/.test(v)).sort();
      g.start = starts[0] || g.primary.start;
      g.end = ends[ends.length - 1] || '';
      g.category = g.primary.category;
    });
    return groups;
  }

  function ticketCardHtml(group) {
    const o = Object.assign({}, group.primary, { start: group.start, end: group.end });
    const orders = group.orders;
    // összevont foglalásnál a cím a teljes létszámot mutassa
    const paxCount = new Set([].concat(...orders.map(x => (x.ticketFiles || []).map(f => (f.passenger || '').trim())))).size;
    if (orders.length > 1 && paxCount > 0) {
      const fo = state.prefs.lang === 'en' ? ' people' : ' fő';
      o.item = /\d+\s*fő/.test(o.item || '') ? o.item.replace(/\d+\s*fő/, paxCount + fo) : (o.item || '') + ', ' + paxCount + fo;
    }
    const tc = ticketCat(o);
    const icon = TICKET_ICON[o.ticketType] || '🎫';
    const d = parseDate(o.start);
    const hasTime = /\d{2}:\d{2}/.test(o.start || '');
    const timeM = String(o.start || '').match(/(\d{2}:\d{2})/);
    const endM = String(o.end || '').match(/(\d{2}:\d{2})/);
    const travel = o.category === 'Utazás';
    const mapsTarget = travel ? o.origin : o.destination;
    const cal = tc === 'upcoming' ? calendarUrl(o) : '';
    const n = DN();

    let qrHtml = '';
    if (tc === 'upcoming' && (o.qrImage || o.qrRef || o.qrText)) {
      const inner = o.qrImage ? `<img src="${esc(o.qrImage)}" alt="${esc(t('ticketQrAlt'))}">`
        : o.qrRef ? `<span data-qr-ref="${esc(o.qrRef)}" style="display:block;width:200px;height:200px"></span>`
        : `<span data-qr-text="${esc(o.qrText)}" style="display:block;width:200px;height:200px"></span>`;
      qrHtml = `<div class="pickup-box" style="background:var(--primary-soft)"><div class="qr-wrap"><button class="qr-thumb" data-action="qr" data-id="${esc(o.id)}" aria-label="${esc(t('qrZoom'))}">${inner}</button></div><div class="qr-hint">${esc(t('tapToZoom'))}</div></div>`;
    }

    const whenHtml = d ? `
      <div class="ticket-when">
        <div class="date-block" aria-hidden="true"><div class="mon">${esc(n.months[d.getMonth()].replace('.', ''))}</div><div class="day">${d.getDate()}</div></div>
        <div class="when-text">
          <span class="time">${esc(n.days[d.getDay()])}${timeM ? ' ' + esc(timeM[1]) : ''}${endM ? ' → ' + esc(endM[1]) : ''}</span>
          <span class="rel">${esc(untilText(d, hasTime))}</span>
        </div>
      </div>` : (o.start ? `<div class="meta"><span>🗓️ ${esc(o.start)}</span></div>` : '');

    const routeHtml = travel && (o.origin || o.destination) ? `
      <div class="route">
        <span><b>${esc(o.origin || '–')}</b></span><span class="arrow" aria-hidden="true">→</span><span class="to"><b>${esc(o.destination || '–')}</b></span>
      </div>` : (!travel && o.destination ? `<div class="address">📍 ${esc(o.destination)}</div>` : '');

    // Ülőhelyek, foglalási számok, utasok – az összes összevont foglalásból
    const seats = Array.from(new Set(orders.map(x => x.seat).filter(Boolean)));
    const seatHtml = seats.length ? `<div class="meta">${seats.map(x => `<span>💺 ${esc(x)}</span>`).join('')}</div>` : '';
    const refs = Array.from(new Set(orders.map(x => x.id).filter(id => id && !/^GEN-/.test(id))));
    const refsHtml = refs.length === 1 ? `
      <div class="ref-row"><span>${esc(t('bookingRef'))}: <code>${esc(refs[0])}</code></span>
        <button class="btn btn-copy" style="background:var(--surface-2)" data-action="copy" data-value="${esc(refs[0])}" aria-label="${esc(t('copyRef'))}">📋</button></div>`
      : refs.length > 1 ? `
      <div class="refs"><span class="refs-label">${esc(t('bookingRefs'))}:</span>
        ${refs.map(r => `<button class="ref-chip" data-action="copy" data-value="${esc(r)}" aria-label="${esc(t('copyRef'))} ${esc(r)}"><code>${esc(r)}</code> 📋</button>`).join('')}</div>` : '';

    const files = [];
    const seenNames = new Set();
    const normSt = v => String(v || '').toLowerCase().replace(/[^0-9a-záéíóöőúüű]/g, '');
    const originN = normSt(o.origin);
    orders.forEach(x => (x.ticketFiles || []).forEach(f0 => {
      if (f0.name && seenNames.has(f0.name)) return;   // ugyanaz a jegy két levélből
      if (f0.name) seenNames.add(f0.name);
      const f = Object.assign({}, f0);
      // régebbi adatoknál a fajta/irány a leírásból is kiolvasható
      if (!f.kind) { const k = String(f.desc || '').match(/^(Menetjegy|Helyjegy|Beszállókártya|Belépőjegy)/i); if (k) f.kind = k[1][0].toUpperCase() + k[1].slice(1).toLowerCase(); }
      if (!f.dir && originN) {
        const parts = String(f.desc || '').split('→');
        if (parts.length > 1) {
          if (normSt(parts[0]).endsWith(originN)) f.dir = 'Oda';
          else if (normSt(parts[1]).startsWith(originN)) f.dir = 'Vissza';
        }
      }
      files.push(f);
    }));
    let paxHtml = '';
    if (files.length) {
      const KIND_RANK = { 'Menetjegy': 0, 'Beszállókártya': 1, 'Belépőjegy': 2, 'Helyjegy': 3 };
      const byKind = (a, b) => (KIND_RANK[a.kind] ?? 4) - (KIND_RANK[b.kind] ?? 4);
      const byPax = {};
      files.forEach(f => {
        const k = (f.passenger || '?').trim();
        (byPax[k] = byPax[k] || []).push(f);
      });
      const names = Object.keys(byPax).sort((a, b) => a.localeCompare(b, 'hu'));
      const hasDirs = files.some(f => f.dir === 'Oda') && files.some(f => f.dir === 'Vissza');
      const seatOf = f => { const m = String(f.desc || '').match(/(\d+)\.?\s*kocsi\D+(\d+)/i); return m ? m[1] + '/' + m[2] : ''; };

      const rows = names.map(name => {
        const list = byPax[name].slice().sort(byKind);
        if (hasDirs) {
          const btn = (dir) => {
            const mine = list.filter(f => f.dir === dir || f.dir === 'Oda-vissza');
            if (!mine.length) return '';
            const seats = mine.filter(f => f.kind === 'Helyjegy').map(seatOf).filter(Boolean);
            return `<button class="tix-btn dir-btn" data-action="ticketdir" data-group="${esc(group.key)}" data-dir="${dir}" data-pax="${esc(name)}">
                <span class="tix-label"><span class="tix-kind">${esc(L(dir))}</span>
                <span class="tix-sub">${esc(mine.length + ' ' + (mine.length > 1 ? t('docs') : t('doc')) + (seats.length ? ' · ' + t('seatShort') + ' ' + seats.join(', ') : ''))}</span></span>
                <span aria-hidden="true">›</span></button>`;
          };
          return `<div class="pax pax-row"><div class="pax-name">👤 ${esc(name)}</div><div class="pax-tix two">${btn('Oda')}${btn('Vissza')}</div></div>`;
        }
        return `<div class="pax"><div class="pax-name">👤 ${esc(name)}</div><div class="pax-tix">
          ${list.map((f, i) => `<button class="tix-btn" data-action="ticketfile" data-group="${esc(group.key)}" data-file="${esc(f.fileId)}" data-title="${esc(name + ' – ' + (f.desc || t('ticketN', { n: i + 1 })))}">
            <span aria-hidden="true">🎫</span><span class="tix-label"><span class="tix-kind">${esc(f.kind ? L(f.kind) : (f.desc || t('ticketN', { n: i + 1 })))}</span>${f.kind && f.desc ? `<span class="tix-sub">${esc(f.desc)}</span>` : ''}</span></button>`).join('')}
        </div></div>`;
      }).join('');

      // lapozható sorrend a nézegetőhöz: irányonként, utasonként, menetjegy → helyjegy
      state.tripFiles = state.tripFiles || {};
      const seq = {};
      ['Oda', 'Vissza', 'all'].forEach(dir => {
        seq[dir] = [];
        names.forEach(name => byPax[name].slice().sort(byKind)
          .filter(f => dir === 'all' || f.dir === dir || f.dir === 'Oda-vissza' || !hasDirs)
          .forEach(f => seq[dir].push({ fileId: f.fileId, pax: name,
            title: name + ' – ' + [f.dir ? L(f.dir) : '', f.kind ? L(f.kind) : '', f.desc].filter(Boolean).join(' · ') })));
      });
      state.tripFiles[group.key] = seq;

      paxHtml = `
      <div class="pax-box" data-group="${esc(group.key)}">
        <div class="pax-head"><strong>${esc(t('passengers'))}</strong>
          <span class="muted small">${esc(t('paxSummary', { p: names.length, b: Math.max(refs.length, 1) }))}</span></div>
        ${rows}
        ${hasDirs ? `<p class="muted small pax-note">${esc(t('paxNote'))}</p>` : ''}
      </div>`;
    }

    const details = [[t('dSeller'), o.webshop], [t('dSubject'), o.subject], [t('dAccount'), o.account],
      [t('dUpdated'), o.updatedAt ? o.updatedAt.replace('T', ' ') : '']]
      .filter(r => r[1]).map(r => `<dt>${esc(r[0])}</dt><dd>${esc(r[1])}</dd>`).join('');

    return `
    <article class="card ${tc === 'past' ? 'is-past' : ''}" data-id="${esc(o.id)}">
      <div class="card-head">
        <div class="shop-avatar" style="background:hsl(${hashHue(o.webshop || '?')} 55% 42%);font-size:1.2rem" aria-hidden="true">${icon}</div>
        <div class="card-title">
          <h3>${esc(o.item || o.webshop || L('Jegy'))}</h3>
          <p class="item">${esc([o.webshop, L(o.ticketType)].filter(Boolean).join(' · '))}</p>
        </div>
        <span class="badge ${tc === 'past' ? 'st-past' : 'st-ticket'}">${esc(tc === 'past' ? t('pastBadge') : L(o.category || 'Jegy'))}</span>
      </div>
      ${whenHtml}
      ${routeHtml}
      ${seatHtml}
      ${refsHtml}
      ${paxHtml}
      ${paxHtml ? '' : qrHtml}
      ${(cal || (mapsTarget && tc === 'upcoming')) ? `
      <div class="actions">
        ${cal ? `<a class="btn btn-primary" href="${esc(cal)}" target="_blank" rel="noopener">📅 ${esc(t('addCal'))}</a>` : ''}
        ${mapsTarget && tc === 'upcoming' ? `<a class="btn" href="${esc(mapsDirUrl(mapsTarget))}" target="_blank" rel="noopener">🧭 ${esc(t('route'))}</a>` : ''}
      </div>` : ''}
      ${details ? `<details class="more"><summary>${esc(t('details'))}</summary><dl>${details}</dl></details>` : ''}
    </article>`;
  }

  /* ---------------- Jegy-PDF-ek ---------------- */
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  const PDFJS_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const FILE_CACHE = 'ck-files-v1';
  const memFiles = {};

  /** A PDF base64 tartalma: előbb a helyi tárból (offline is), különben a backendről. */
  async function getFileB64(id) {
    if (memFiles[id]) return memFiles[id];
    const key = new Request(location.origin + '/__ck_file/' + encodeURIComponent(id));
    let cache = null;
    try { cache = await caches.open(FILE_CACHE); } catch (e) { cache = null; }
    if (cache) {
      const hit = await cache.match(key);
      if (hit) return (memFiles[id] = await hit.text());
    }
    const data = await apiGet({ action: 'qr', id: id }, { timeout: 45000 });
    const b64 = String(data.dataUrl || '').replace(/^data:[^,]*,/, '');
    memFiles[id] = b64;
    if (cache) { try { await cache.put(key, new Response(b64)); } catch (e) { /* tárhely tele */ } }
    return b64;
  }

  function b64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (loadPdfJs._p) return loadPdfJs._p;
    loadPdfJs._p = new Promise((resolve, reject) => {
      const sc = document.createElement('script');
      sc.src = PDFJS;
      sc.onload = () => {
        if (!window.pdfjsLib) { reject(new Error('pdf.js')); return; }
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
        resolve(window.pdfjsLib);
      };
      sc.onerror = () => { loadPdfJs._p = null; reject(new Error('pdf.js')); };
      document.head.appendChild(sc);
    });
    return loadPdfJs._p;
  }

  function openPdfBlob(b64) {
    const url = URL.createObjectURL(new Blob([b64ToBytes(b64)], { type: 'application/pdf' }));
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  /**
   * Megkeresi a jegyen a 2D kódot (QR / Aztec / DataMatrix): sűrű, kb. négyzetes,
   * sok világos-sötét váltást tartalmazó terület. Visszaadja a dobozt a canvas pixeleiben, vagy null-t.
   */
  function findCodeBox(canvas) {
    const W = 600;
    const H = Math.max(1, Math.round(canvas.height * W / canvas.width));
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    g.drawImage(canvas, 0, 0, W, H);
    const px = g.getImageData(0, 0, W, H).data;
    const dark = new Uint8Array(W * H);
    for (let i = 0, j = 0; i < px.length; i += 4, j++) dark[j] = (px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11) < 110 ? 1 : 0;

    const cell = 10, gw = Math.floor(W / cell), gh = Math.floor(H / cell);
    const codey = new Uint8Array(gw * gh);
    for (let gy = 0; gy < gh; gy++) {
      for (let gx = 0; gx < gw; gx++) {
        let d = 0, tr = 0;
        for (let y = gy * cell; y < (gy + 1) * cell; y++) {
          let prev = dark[y * W + gx * cell];
          for (let x = gx * cell; x < (gx + 1) * cell; x++) {
            const v = dark[y * W + x];
            d += v; if (v !== prev) tr++; prev = v;
          }
        }
        const ratio = d / (cell * cell);
        if (ratio > 0.15 && ratio < 0.9 && tr >= 6) codey[gy * gw + gx] = 1;
      }
    }
    // 1 cellás tágítás, hogy a kód belső üres/teli részei ne vágják szét
    const grown = new Uint8Array(gw * gh);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      if (!codey[y * gw + x]) continue;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const yy = y + dy, xx = x + dx;
        if (yy >= 0 && yy < gh && xx >= 0 && xx < gw) grown[yy * gw + xx] = 1;
      }
    }
    const seen = new Uint8Array(gw * gh);
    let best = null;
    for (let i = 0; i < gw * gh; i++) {
      if (!grown[i] || seen[i]) continue;
      const stack = [i]; seen[i] = 1;
      let x0 = gw, y0 = gh, x1 = -1, y1 = -1, n = 0;
      while (stack.length) {
        const k = stack.pop();
        const x = k % gw, y = (k - x) / gw;
        if (codey[k]) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        [k - 1, k + 1, k - gw, k + gw].forEach(m => {
          if (m < 0 || m >= gw * gh || seen[m] || !grown[m]) return;
          if ((m === k - 1 && x === 0) || (m === k + 1 && x === gw - 1)) return;
          seen[m] = 1; stack.push(m);
        });
      }
      if (x1 < 0) continue;
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
      const aspect = bw / bh, fill = n / (bw * bh);
      if (bw >= 5 && bh >= 5 && aspect > 0.5 && aspect < 2 && fill > 0.3 && (!best || n > best.n)) best = { x0, y0, bw, bh, n };
    }
    if (!best) return null;
    const k = canvas.width / W;
    const pad = Math.max(best.bw, best.bh) * cell * 0.12; // csendes zóna a kód körül
    const x = Math.max(0, (best.x0 * cell - pad) * k);
    const y = Math.max(0, (best.y0 * cell - pad) * k);
    const w = Math.min(canvas.width - x, (best.bw * cell + 2 * pad) * k);
    const h = Math.min(canvas.height - y, (best.bh * cell + 2 * pad) * k);
    return { x, y, w, h };
  }

  async function openTicketFile(fileId, title) {
    const wrap = $('#qrDialog .qr-full');
    const box = $('#qrFullBox');
    wrap.classList.add('pdf-mode');
    $('#qrTitle').textContent = title || '';
    $('#qrCodeText').textContent = '';
    box.innerHTML = `<p class="muted">${esc(t('loading'))}</p>`;
    renderViewerNav();
    if (!$('#qrDialog').open) $('#qrDialog').showModal();
    try { if ('wakeLock' in navigator && !state.wakeLock) state.wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { /* nem kritikus */ }

    let b64;
    try { b64 = await getFileB64(fileId); }
    catch (e) { box.innerHTML = `<p>${esc(t('qrLoadFail'))}</p><p class="muted small">${esc(e.message)}</p>`; return; }

    try {
      const lib = await loadPdfJs();
      const doc = await lib.getDocument({ data: b64ToBytes(b64) }).promise;
      const pages = document.createElement('div');
      pages.className = 'pdf-pages';
      const cssWidth = Math.min(window.innerWidth - 32, 820);
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      let found = null;
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const base = page.getViewport({ scale: 1 });
        const sc = (cssWidth * dpr) / base.width;
        const vp = page.getViewport({ scale: sc });
        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', (title || 'Jegy') + ' – ' + i + '/' + doc.numPages);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        pages.appendChild(canvas);
        if (!found) {
          const b = findCodeBox(canvas);
          if (b) found = { page, sc, b };
        }
      }

      // A kód nagyítva, élesen újrarajzolva (a jegyből semmi nem vész el: a teljes jegy egy gombnyira van)
      let zoom = null;
      if (found) {
        const target = Math.min(window.innerWidth - 24, window.innerHeight * 0.62, 640) * dpr;
        const xv = found.b.x / found.sc, yv = found.b.y / found.sc;
        const wv = found.b.w / found.sc, hv = found.b.h / found.sc;
        const s2 = target / Math.max(wv, hv);
        const zc = document.createElement('canvas');
        zc.width = Math.round(wv * s2); zc.height = Math.round(hv * s2);
        zc.className = 'code-zoom';
        zc.setAttribute('role', 'img');
        zc.setAttribute('aria-label', (title || 'Jegy') + ' – kód');
        const zctx = zc.getContext('2d');
        zctx.fillStyle = '#fff'; zctx.fillRect(0, 0, zc.width, zc.height);
        const vp2 = found.page.getViewport({ scale: s2, offsetX: -xv * s2, offsetY: -yv * s2 });
        await found.page.render({ canvasContext: zctx, viewport: vp2 }).promise;
        zoom = zc;
      }

      box.innerHTML = '';
      const hint = document.createElement('p');
      hint.className = 'muted small pdf-hint';
      const toggle = document.createElement('button');
      toggle.className = 'btn btn-primary';
      const pdfBtn = document.createElement('button');
      pdfBtn.className = 'btn'; pdfBtn.textContent = t('openPdf');
      pdfBtn.addEventListener('click', () => openPdfBlob(b64));

      const showZoom = (on) => {
        if (zoom) zoom.hidden = !on;
        pages.hidden = on;
        hint.textContent = on ? t('zoomHint') : t('showTicketHint');
        toggle.textContent = on ? t('fullTicket') : t('bigCode');
        toggle.hidden = !zoom;
      };
      let zoomOn = !!zoom;
      toggle.addEventListener('click', () => { zoomOn = !zoomOn; showZoom(zoomOn); });
      if (zoom) box.appendChild(zoom);
      box.appendChild(hint);
      box.appendChild(toggle);
      box.appendChild(pages);
      box.appendChild(pdfBtn);
      showZoom(zoomOn);
    } catch (e) {
      box.innerHTML = `<p>${esc(t('pdfFail'))}</p>`;
      const btn = document.createElement('button');
      btn.className = 'btn btn-primary'; btn.textContent = t('openPdf');
      btn.addEventListener('click', () => openPdfBlob(b64));
      box.appendChild(btn);
    }
  }

  /** Előző / Következő a nézegetőben – ellenőrzéskor végig lehet lapozni mindenki jegyét. */
  function renderViewerNav() {
    let nav = $('#viewerNav');
    if (!nav) {
      nav = document.createElement('div');
      nav.id = 'viewerNav';
      nav.className = 'viewer-nav';
      $('#qrTitle').after(nav);
    }
    const v = state.viewer;
    if (!v || v.list.length < 2) { nav.hidden = true; return; }
    nav.hidden = false;
    nav.innerHTML = `
      <button type="button" class="btn" data-nav="-1" ${v.i === 0 ? 'disabled' : ''}>${esc(t('prev'))}</button>
      <span class="viewer-pos">${v.i + 1} / ${v.list.length}</span>
      <button type="button" class="btn btn-primary" data-nav="1" ${v.i === v.list.length - 1 ? 'disabled' : ''}>${esc(t('next'))}</button>`;
    nav.querySelectorAll('[data-nav]').forEach(b => b.addEventListener('click', (e) => {
      e.stopPropagation();
      const n = v.i + Number(b.dataset.nav);
      if (n < 0 || n >= v.list.length) return;
      v.i = n;
      openTicketFile(v.list[n].fileId, v.list[n].title);
    }));
  }

  /** A közelgő (30 napon belüli) utak jegyeit előre letölti, hogy offline is meglegyenek. */
  async function prefetchTicketFiles() {
    const soon = Date.now() + 30 * 86400000;
    const ids = [];
    state.orders.filter(isTicket).forEach(o => {
      const d = parseDate(o.start);
      if (ticketCat(o) === 'upcoming' && (!d || d.getTime() < soon)) (o.ticketFiles || []).forEach(f => ids.push(f.fileId));
    });
    for (const id of ids) {
      try { await getFileB64(id); } catch (e) { return; } // hálózati hiba → később újra
    }
  }

  /* ---------------- QR ---------------- */
  function drawQr(el, text, cell) {
    if (!text) return;
    if (typeof window.qrcode !== 'function') {
      el.innerHTML = '<span style="font:600 12px system-ui;color:#555;line-height:1.3;display:block;padding:8px">' +
        esc(t('qrLibMissing', { c: text })) + '</span>';
      return;
    }
    try {
      const qr = window.qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      el.innerHTML = qr.createSvgTag({ cellSize: cell || 6, margin: 2, scalable: true });
      const svg = el.querySelector('svg');
      if (svg) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'QR'); }
    } catch (e) {
      el.textContent = 'QR: ' + text;
    }
  }

  async function getQrRefDataUrl(ref) {
    const cache = store.get(LS.qr, {});
    if (cache[ref]) return cache[ref];
    const data = await apiGet({ action: 'qr', id: ref });
    cache[ref] = data.dataUrl;
    const keys = Object.keys(cache);
    if (keys.length > 20) keys.slice(0, keys.length - 20).forEach(k => delete cache[k]);
    store.set(LS.qr, cache);
    return data.dataUrl;
  }

  async function loadQrRef(el, ref) {
    try {
      const url = await getQrRefDataUrl(ref);
      el.outerHTML = `<img src="${esc(url)}" alt="${esc(t('qrAlt'))}">`;
    } catch (e) {
      el.textContent = t('qrLoadFail');
    }
  }

  async function openQr(id) {
    const o = state.orders.find(x => x.id === id);
    if (!o) return;
    const box = $('#qrFullBox');
    $('#qrDialog .qr-full').classList.remove('pdf-mode');
    state.viewer = null;
    if ($('#viewerNav')) $('#viewerNav').hidden = true;
    $('#qrTitle').textContent = (o.webshop || '') + (o.item ? ' – ' + o.item : '');
    $('#qrCodeText').textContent = isTicket(o) ? '' : (o.pickupCode || '');
    box.innerHTML = '';
    if (o.qrImage) box.innerHTML = `<img src="${esc(o.qrImage)}" alt="QR">`;
    else if (o.qrRef) {
      box.innerHTML = `<span>${esc(t('loading'))}</span>`;
      try { box.innerHTML = `<img src="${esc(await getQrRefDataUrl(o.qrRef))}" alt="QR">`; }
      catch (e) { box.textContent = t('qrLoadFail'); }
    } else if (o.qrText) {
      const span = document.createElement('span');
      box.appendChild(span);
      drawQr(span, o.qrText, 10);
    }
    $('#qrDialog').showModal();
    try { if ('wakeLock' in navigator) state.wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { /* nem kritikus */ }
  }

  function closeQr() {
    $('#qrDialog').close();
    $('#qrDialog .qr-full').classList.remove('pdf-mode');
    if (state.wakeLock) { state.wakeLock.release().catch(() => {}); state.wakeLock = null; }
  }

  /* ---------------- API ---------------- */
  function apiUrl(params) {
    const u = new URL(state.settings.url);
    Object.keys(params).forEach(k => u.searchParams.set(k, params[k]));
    return u.toString();
  }

  function apiError(data) {
    return new Error(data.error === 'unauthorized' ? t('errToken') : (data.error || t('errUnknown')));
  }

  async function apiGet(params, opts) {
    const p = Object.assign({ token: state.settings.token, _: Date.now() }, params);
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), (opts && opts.timeout) || 30000);
    try {
      const res = await fetch(apiUrl(p), { method: 'GET', redirect: 'follow', cache: 'no-store', signal: ctrl.signal });
      const text = await res.text();
      let data;
      try { data = JSON.parse(text); } catch (e) { throw new Error(t('errNotJson')); }
      if (!data.ok) throw apiError(data);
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
      let data;
      try { data = JSON.parse(await res.text()); } catch (e) { throw new Error(t('errNotJson')); }
      if (!data.ok) throw apiError(data);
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
        store.set(LS.cache, { orders: state.orders.map(o => Object.assign({}, o, { qrImage: '' })), updated: state.updated });
      }
      if (!silent) toast(t('refreshed'));
      setTimeout(prefetchTicketFiles, 1500);
      const n = native();
      if (n && typeof n.refreshWidget === 'function') { try { n.refreshWidget(); } catch (e) { /* nem kritikus */ } }
    } catch (e) {
      const offline = !navigator.onLine || e.name === 'AbortError' || e instanceof TypeError;
      if (offline) $('#offlineBanner').hidden = false;
      else { $('#errorBanner').textContent = t('errPrefix', { e: e.message }); $('#errorBanner').hidden = false; }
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
    o.received = value;
    o.status = value ? 'Átvéve' : (o.pickupCode ? 'Átvehető' : 'Úton van');
    o.manual = true;
    state.pending.add(id);
    render();
    try {
      const data = await apiPost({ action: 'setReceived', id: id, value: value });
      if (data.order) Object.assign(o, data.order);
      if (navigator.vibrate) navigator.vibrate(value ? [20, 40, 20] : 20);
      toast(value ? t('markedReceived') : t('reverted'));
      if (value && state.prefs.mascot !== 'none') {
        const pet = document.querySelector('#brandIcon .pet');
        if (pet) { pet.classList.remove('jump'); void pet.getBoundingClientRect(); pet.classList.add('jump'); }
      }
      store.set(LS.cache, { orders: state.orders, updated: state.updated });
    } catch (e) {
      Object.assign(o, prev);
      toast(t('saveFailed', { e: e.message }), 3500);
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
    Object.keys(STYLE_FONTS).forEach(loadStyleFont);   // az „Aa” minták a saját betűjükkel látszódjanak
    applyPrefs();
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
  /** A böngésző által mutatott „echo” cím csak egy elmentett választ ad vissza – ezt kiszűrjük. */
  const isEchoUrl = u => /googleusercontent\.com\/macros\/echo/i.test(u);

  function saveSettings(s) {
    state.settings = s;
    store.set(LS.settings, s);
    setupTimer();
    syncNative();
  }

  async function testConnection() {
    const s = readForm();
    const out = $('#testResult');
    if (!validUrl(s.url)) { out.textContent = t('badUrl'); return; }
    if (isEchoUrl(s.url)) { out.textContent = t('echoUrl'); return; }
    out.textContent = t('testing');
    const old = state.settings;
    state.settings = Object.assign({}, old, s);
    try {
      await apiGet({ action: 'ping' }, { timeout: 15000 });
      const data = await apiGet({ action: 'list' }, { timeout: 20000 });
      out.textContent = t('testOk', { n: data.count });
    } catch (e) {
      out.textContent = e instanceof TypeError ? t('netErr') : '❌ ' + e.message;
    } finally {
      state.settings = old;
    }
  }

  async function runNow() {
    const s = readForm();
    if (!validUrl(s.url) || !s.token) { $('#testResult').textContent = t('needUrlToken'); return; }
    if (isEchoUrl(s.url)) { $('#testResult').textContent = t('echoUrl'); return; }
    const old = state.settings;
    state.settings = Object.assign({}, old, s);
    const btn = $('#btnRunNow');
    btn.disabled = true;
    $('#testResult').textContent = t('running');
    try {
      const data = await apiPost({ action: 'runNow' }, 330000);
      const st = data.stats || {};
      $('#testResult').textContent = t('runDone', {
        p: st.processed || 0, o: st.orders || 0, e: st.errors ? t('runErrors', { n: st.errors }) : ''
      }) + (st.lastError ? '\n' + (/429|quota|RESOURCE_EXHAUSTED/i.test(st.lastError) ? t('rateLimited') : st.lastError) : '');
      refresh(true);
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
    if (url && token && validUrl(url) && !isEchoUrl(url)) {
      saveSettings(Object.assign({}, state.settings, { url: url, token: token }));
      toast(t('imported'));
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
      if (!validUrl(s.url) || !s.token || isEchoUrl(s.url)) {
        ev.preventDefault();
        $('#testResult').textContent = isEchoUrl(s.url) ? t('echoUrl') : t('invalidForm');
        return;
      }
      saveSettings(s);
      state.orders = [];
      refresh(false);
    });

    // Megjelenés: azonnal érvényes és mentődik (a Mégse nem vonja vissza)
    document.addEventListener('click', (e) => {
      const lb = e.target.closest('[data-lang]');
      if (lb) { setPref('lang', lb.dataset.lang); return; }
      const mb = e.target.closest('[data-mascot]');
      if (mb) { setPref('mascot', mb.dataset.mascot); return; }
      const tb = e.target.closest('[data-theme-id]');
      if (tb) { setPref('theme', tb.dataset.themeId); return; }
      const sb = e.target.closest('[data-style-id]');
      if (sb) { setPref('style', sb.dataset.styleId); }
    });

    let searchT;
    $('#search').addEventListener('input', (e) => {
      clearTimeout(searchT);
      searchT = setTimeout(() => { state.query = e.target.value.trim(); render(); }, 120);
    });

    $$('[data-filter]').forEach(c => c.addEventListener('click', () => {
      state.filter = c.dataset.filter;
      store.set(LS.filter, state.filter);
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }));
    $$('[data-tfilter]').forEach(c => c.addEventListener('click', () => {
      state.tfilter = c.dataset.tfilter;
      store.set(LS.tfilter, state.tfilter);
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }));
    $$('.view-btn').forEach(b => b.addEventListener('click', () => {
      state.view = b.dataset.view;
      store.set(LS.view, state.view);
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }));

    $('#list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      if (btn.dataset.action === 'copy') { e.preventDefault(); copyText(btn.dataset.value); }
      if (btn.dataset.action === 'qr') { e.preventDefault(); openQr(btn.dataset.id); }
      if (btn.dataset.action === 'ticketdir' || btn.dataset.action === 'ticketfile') {
        e.preventDefault();
        const seq = (state.tripFiles || {})[btn.dataset.group] || {};
        const list = seq[btn.dataset.action === 'ticketdir' ? btn.dataset.dir : 'all'] || [];
        let i = btn.dataset.action === 'ticketdir'
          ? list.findIndex(x => x.pax === btn.dataset.pax)
          : list.findIndex(x => x.fileId === btn.dataset.file);
        if (i < 0) i = 0;
        if (!list.length) { openTicketFile(btn.dataset.file, btn.dataset.title); return; }
        state.viewer = { list: list, i: i };
        openTicketFile(list[i].fileId, list[i].title);
      }

    });
    $('#list').addEventListener('change', (e) => {
      const cb = e.target.closest('[data-action="receive"]');
      if (cb) setReceived(cb.dataset.id, cb.checked);
    });

    $('#btnQrClose').addEventListener('click', closeQr);
    $('#qrDialog').addEventListener('click', (e) => {
      if (e.target.closest('.qr-full-box') || e.target.closest('.pdf-mode') || e.target.closest('.viewer-nav')) { if (e.target.id === 'btnQrClose') closeQr(); return; }
      if (e.target.id !== 'btnQrClose') closeQr();
    });
    $('#qrDialog').addEventListener('close', () => { $('#qrDialog .qr-full').classList.remove('pdf-mode'); if (state.wakeLock) { state.wakeLock.release().catch(() => {}); state.wakeLock = null; } });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && state.updated && Date.now() - new Date(state.updated).getTime() > 60000) refresh(true);
    });
    window.addEventListener('online', () => refresh(true));
    window.addEventListener('offline', () => { $('#offlineBanner').hidden = false; });
    window.addEventListener('load', () => render());
  }

  /* ---------------- Indítás ---------------- */
  /** Gyorsmenü / widget-koppintás: index.html?view=tickets vagy ?view=parcels&f=pickup */
  function applyUrlParams() {
    const q = new URLSearchParams(location.search);
    const v = q.get('view'), f = q.get('f');
    if (v === 'tickets' || v === 'parcels') state.view = v;
    if (f && ['pickup', 'transit', 'done', 'all'].indexOf(f) >= 0) state.filter = f;
    if (v || f) history.replaceState(null, '', location.pathname + location.hash);
  }

  function init() {
    applyUrlParams();
    applyPrefs();
    bind();
    importFromHash();
    syncNative();
    const cached = store.get(LS.cache, null);
    if (cached && cached.orders) { state.orders = cached.orders; state.updated = cached.updated; }
    render();
    setupTimer();
    refresh(true);

    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').catch(err => console.warn('SW', err));
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
