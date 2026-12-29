/* ==========================================================================
   Csomagk\u00f6vet\u0151 PWA \u2013 Vanilla JS
   Backend: Google Apps Script Web App (doGet / doPost)
   Nyelv: magyar / angol \u00b7 T\u00e9m\u00e1k: 7 sz\u00edn \u00b7 Kabala: nincs / cica / f\u00f3ka
   ========================================================================== */
(function () {
  'use strict';

  /* ---------------- T\u00e1rol\u00e1s ---------------- */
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
    pageCounts: store.get('ck_pages_v1', {}),
    codeMap: store.get('ck_codes_v1', {}),
    updated: null,
    filter: store.get(LS.filter, null),
    view: store.get(LS.view, 'parcels'),
    tfilter: store.get(LS.tfilter, null),
    query: '',
    loading: false,
    pending: new Set(),
    paxDir: {},          // k\u00e1rty\u00e1nk\u00e9nt v\u00e1lasztott ir\u00e1ny (Oda / Vissza / all)
    viewer: null,        // { list: [{fileId,title}], i }
    timer: null,
    wakeLock: null
  };

  function guessLang() {
    const l = (navigator.language || 'hu').toLowerCase();
    return l.indexOf('hu') === 0 ? 'hu' : 'en';
  }

  /* ---------------- Csomi Android-app h\u00edd (ha az appban fut) ---------------- */
  const native = () => (window.CsomiAndroid && typeof window.CsomiAndroid.setConfig === 'function') ? window.CsomiAndroid : null;
  function syncNative() {
    const n = native();
    if (!n) return;
    try {
      if (state.settings.url && state.settings.token) n.setConfig(state.settings.url, state.settings.token, state.prefs.lang);
    } catch (e) { /* r\u00e9gi app-verzi\u00f3 */ }
  }

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  /* ---------------- Ford\u00edt\u00e1sok ---------------- */
  const I18N = {
    hu: {
      appTitle: 'Csomagjaim', refresh: 'Friss\u00edt\u00e9s', settings: 'Be\u00e1ll\u00edt\u00e1sok', viewLabel: 'N\u00e9zet',
      viewParcels: 'Csomagok', viewTickets: 'Jegyek',
      searchPh: 'Keres\u00e9s: webshop, term\u00e9k, k\u00f3d, c\u00edm, \u00fati c\u00e9l\u2026',
      chipPickup: '\u00c1tvehet\u0151', chipTransit: 'Rendelve / \u00faton', chipDone: '\u00c1tv\u00e9ve', chipAll: '\u00d6sszes',
      chipUpcoming: 'K\u00f6zelg\u0151', chipPast: 'Elm\u00falt',
      offline: 'Offline vagy \u2013 a legut\u00f3bb let\u00f6lt\u00f6tt adatokat l\u00e1tod.',
      setupTitle: 'K\u00f6ss\u00fck \u00f6ssze a backenddel', setupText: 'Add meg az Apps Script Web App URL-j\u00e9t \u00e9s az API tokent.',
      setupBtn: 'Be\u00e1ll\u00edt\u00e1sok megnyit\u00e1sa',
      settingsTitle: 'Be\u00e1ll\u00edt\u00e1sok', appearance: 'Megjelen\u00e9s', language: 'Nyelv', theme: 'Sz\u00edn', mascot: 'Kabala',
      mascotNone: 'Nincs', mascotCat: 'Cic\u00e1s', mascotSeal: 'F\u00f3k\u00e1s', connection: 'Kapcsolat',
      urlLabel: 'Apps Script Web App URL', tokenLabel: 'API token', autoRefresh: 'Automatikus friss\u00edt\u00e9s',
      refOff: 'Kikapcsolva', ref2: '2 percenk\u00e9nt', ref5: '5 percenk\u00e9nt', ref15: '15 percenk\u00e9nt',
      hideOld: '30 napn\u00e1l r\u00e9gebbi \u00e1tvett csomagok \u00e9s elm\u00falt jegyek elrejt\u00e9se',
      testBtn: 'Kapcsolat tesztel\u00e9se', runNowBtn: 'Levelek feldolgoz\u00e1sa most', cancel: 'M\u00e9gse', save: 'Ment\u00e9s',
      localNote: 'Az adatok csak ezen az eszk\u00f6z\u00f6n t\u00e1rol\u00f3dnak.', close: 'Bez\u00e1r\u00e1s',
      themes: { default: 'Alap', bw: 'Fekete-feh\u00e9r', pink: 'R\u00f3zsasz\u00edn', purple: 'Lila', blue: 'K\u00e9k', karton: 'Kartondoboz', night: '\u00c9jf\u00e9li neon' },
      styles: { classic: 'Klasszikus', minimal: 'Letisztult', elegant: 'Eleg\u00e1ns', playful: 'Boh\u00f3k\u00e1s', trendy: 'Trendi', young: 'Fiatalos' },
      pets: { none: 'Nincs', cat: 'Cica', dog: 'Kutya', seal: 'F\u00f3ki', pigeon: 'Galamb' }, style: 'St\u00edlus', pet: 'Kiskedvenc',

      noSync: 'M\u00e9g nincs szinkron', updatedAgo: 'Friss\u00edtve {t}',
      justNow: '\u00e9pp most', minAgo: '{n} perce', hourAgo: '{n} \u00f3r\u00e1ja', dayAgo: '{n} napja',
      today: 'ma', tomorrow: 'holnap', yesterday: 'tegnap',
      copied: 'Kim\u00e1solva: {v}', refreshed: 'Friss\u00edtve', markedReceived: '\u00c1tvettnek jel\u00f6lve \u2705', reverted: 'Vissza\u00e1ll\u00edtva',
      saveFailed: 'Nem siker\u00fclt menteni: {e}', imported: 'Be\u00e1ll\u00edt\u00e1sok import\u00e1lva \u2705',
      noResults: 'Nincs tal\u00e1lat erre: \u201e{q}\u201d.',
      emptyPickup: 'Most nincs \u00e1tvehet\u0151 csomagod.', emptyTransit: 'Nincs folyamatban l\u00e9v\u0151 rendel\u00e9s.',
      emptyDone: 'M\u00e9g nincs \u00e1tvett csomag.', emptyAll: 'M\u00e9g nincs rendel\u00e9s. A levelek feldolgoz\u00e1sa ut\u00e1n itt jelennek meg.',
      emptyUpcoming: 'Nincs k\u00f6zelg\u0151 utaz\u00e1sod vagy esem\u00e9nyed.', emptyPast: 'M\u00e9g nincs elm\u00falt jegy.',
      emptyTall: 'M\u00e9g nincs jegyed. A jegyv\u00e1s\u00e1rl\u00e1si levelek itt jelennek meg.',
      mascotEmptyCat: 'A cica szund\u00edt, nincs itt csomag.', mascotEmptySeal: 'A f\u00f3ka napozik, nincs itt csomag.',
      unknown: 'Ismeretlen', qrAlt: '\u00c1tv\u00e9teli QR-k\u00f3d', qrZoom: 'QR-k\u00f3d nagy\u00edt\u00e1sa', tapToZoom: 'Koppints a nagy\u00edt\u00e1shoz',
      pickupCode: 'Nyit\u00f3k\u00f3d', copy: 'M\u00e1sol\u00e1s', copyCode: 'Nyit\u00f3k\u00f3d m\u00e1sol\u00e1sa', pickupUntil: '\u00c1tvehet\u0151 eddig: {d}',
      map: 'T\u00e9rk\u00e9p', route: '\u00datvonal', received: '\u00c1tv\u00e9ve', receive: '\u00c1tvettem', manual: 'k\u00e9zzel jel\u00f6lve', saving: 'ment\u00e9s\u2026',
      notOrder: 'Ez nem rendel\u00e9s \u2013 elrejt\u00e9s', notTicket: 'Ez nem jegy / duplik\u00e1lt \u2013 elrejt\u00e9s', hiddenToast: 'Elrejtve. \u00daj lev\u00e9l sem hozza vissza.',
      details: 'R\u00e9szletek', dId: 'Azonos\u00edt\u00f3', dTracking: 'Csomagsz\u00e1m', dCarrier: 'Fut\u00e1r', dAccount: 'Fi\u00f3k',
      dSubject: 'Utols\u00f3 lev\u00e9l', dUpdated: 'Friss\u00edtve', dSeller: 'Elad\u00f3',
      fWith: 'Egy csomagban ezzel', fFrom: 'Honnan', fItems: 'Mi van benne', fEta: 'Mikorra', fCarrier: 'Ki hozza', fTo: 'Hov\u00e1', fUntil: 'Meddig', fDone: '\u00c1tv\u00e9ve', fOrdered: 'Rendelve', notShipped: 'M\u00e9g nem adt\u00e1k fel', orderedToday: 'ma rendelve', waitingDays: '{n} napja v\u00e1r felad\u00e1sra',
      askSeller: '\u00e9rdemes r\u00e1k\u00e9rdezni az elad\u00f3n\u00e1l',
      mascotPickupCat: 'Mia\u00fa! \u00c1tvehet\u0151 a csomagod.', mascotPickupSeal: 'Arf! \u00c1tvehet\u0151 a csomagod.',
      bookingRef: 'Foglal\u00e1si sz\u00e1m', copyRef: 'Foglal\u00e1si sz\u00e1m m\u00e1sol\u00e1sa', addCal: 'Napt\u00e1rba', pastBadge: 'Elm\u00falt',
      ticketQrAlt: 'Jegy QR-k\u00f3dja', calSeller: 'Elad\u00f3', calRef: 'Foglal\u00e1s', calSeat: 'Hely',
      inMin: '{n} perc m\u00falva', todayInHours: 'ma, {n} \u00f3ra m\u00falva', startedToday: 'ma, m\u00e1r elkezd\u0151d\u00f6tt', inDays: '{n} nap m\u00falva', past: 'elm\u00falt',
      qrLibMissing: 'A QR-gener\u00e1tor nem t\u00f6lt\u00f6tt be (offline?). K\u00f3d: {c}', qrLoadFail: 'A QR-k\u00e9p nem t\u00f6lthet\u0151 be.', loading: 'Bet\u00f6lt\u00e9s\u2026',
      errNotJson: 'Nem JSON v\u00e1lasz \u2013 ellen\u0151rizd a Web App URL-t (\u2026/exec) \u00e9s a hozz\u00e1f\u00e9r\u00e9st (\u201eB\u00e1rki\u201d).',
      errToken: 'Hib\u00e1s API token.', errUnknown: 'Ismeretlen hiba', errPrefix: 'Hiba: {e}',
      badUrl: '\u274c \u00c9rv\u00e9nytelen URL (https:// kell).', echoUrl: '\u274c Ez nem a webalkalmaz\u00e1s c\u00edme. A \u2026/exec v\u00e9g\u0171 URL kell (Bevezet\u00e9sek kezel\u00e9se \u2192 M\u00e1sol\u00e1s).',
      testing: 'Tesztel\u00e9s\u2026', testOk: '\u2705 Kapcsolat rendben \u2013 {n} sor a t\u00e1bl\u00e1zatban.',
      netErr: '\u274c H\u00e1l\u00f3zati/CORS hiba \u2013 ellen\u0151rizd az URL-t \u00e9s a \u201eB\u00e1rki\u201d hozz\u00e1f\u00e9r\u00e9st.',
      needUrlToken: 'El\u0151bb add meg az URL-t \u00e9s a tokent.', running: 'Levelek feldolgoz\u00e1sa a szerveren\u2026 (ak\u00e1r 1\u20134 perc)',
      runDone: '\u2705 K\u00e9sz: {p} \u00faj lev\u00e9l, ebb\u0151l {o} rendel\u00e9s/jegy{e}.', runErrors: ', {n} hiba', invalidForm: '\u274c Adj meg \u00e9rv\u00e9nyes https URL-t \u00e9s tokent.',
      passengers: 'Utasok \u00e9s jegyek', ticketsSummary: '{t} jegy \u00b7 {p} utas \u00b7 {b} foglal\u00e1s', bookingRefs: 'Foglal\u00e1si sz\u00e1mok',
      ticketN: '{n}. jegy', openPdf: 'Megnyit\u00e1s PDF-k\u00e9nt', pdfFail: 'Az el\u0151n\u00e9zet nem t\u00f6lthet\u0151 be. Nyisd meg PDF-k\u00e9nt:',
      showTicketHint: 'Ellen\u0151rz\u00e9skor a teljes jegyet mutasd fel. Nagy\u00edt\u00e1shoz h\u00fazd sz\u00e9t k\u00e9t ujjal.',
      zoomHint: 'A jegy k\u00f3dja nagy\u00edtva. Ha a kalauz a teljes jegyet k\u00e9ri:', fullTicket: 'Teljes jegy', bigCode: 'K\u00f3d nagyban',
      dirAll: 'Mind', prev: '\u2039 El\u0151z\u0151', next: 'K\u00f6vetkez\u0151 \u203a',
      rateLimited: '\u23f3 A Gemini ingyenes kerete most betelt \u2013 p\u00e1r perc m\u00falva mag\u00e1t\u00f3l \u00fajrapr\u00f3b\u00e1lja.',
      notReady: 'M\u00e9g nem vehet\u0151 \u00e1t', storeCode: 'Rendel\u00e9ssz\u00e1m \u2013 mondd be a pultn\u00e1l', openingHours: 'Nyitva: {h}',
      mascotStoreCat: 'Mia\u00fa! \u00c1tveheted a boltban.', mascotStoreSeal: 'Arf! \u00c1tveheted a boltban.',
      paxSummary: '{p} utas \u00b7 oda-vissza \u00b7 {b} foglal\u00e1s', ticketSummary: '{n} k\u00f3d \u00b7 {b} foglal\u00e1s', entryCode: 'Bel\u00e9p\u0151k\u00f3d', ticketInMail: 'Jegy a lev\u00e9lben', ticketInMailHint: 'Enn\u00e9l a jegyn\u00e9l nincs k\u00fcl\u00f6n PDF: a visszaigazol\u00f3 levelet kell felmutatni.', carrierParcel: '-csomag', senderUnknown: 'Felad\u00f3 ismeretlen', mergeQ: 'Melyik rendel\u00e9sedhez tartozik ez a csomag?', mergeBtn: '\u00d6sszevon\u00e1s', mergedToast: '\u00d6sszevonva \u2013 a csomagsz\u00e1m \u00e9s az automata \u00e1tker\u00fclt a rendel\u00e9sedhez.', notifyLabel: '\ud83d\udd14 \u00c9rtes\u00edt\u00e9s, ha v\u00e1ltozik valami', notifyHint: '\u00daj rendel\u00e9s, feladt\u00e1k, \u00e1tvehet\u0151 (k\u00f3ddal), k\u00e9sik, k\u00e9zbes\u00edtve, \u00faj jegy. Kb. 15 percenk\u00e9nt n\u00e9z r\u00e1.', notifyTest: 'Pr\u00f3ba-\u00e9rtes\u00edt\u00e9s', notifyTestTitle: '\ud83d\udce6 \u00c1tvehet\u0151: Pr\u00f3ba Webshop', notifyTestText: 'k\u00f3d: 123456 \u00b7 Foxpost \u2013 \u00edgy fog kin\u00e9zni', pinWidget: '\ud83d\udcf2 Widget hozz\u00e1ad\u00e1sa a kezd\u0151k\u00e9perny\u0151h\u00f6z', pinWidgetOk: 'N\u00e9zd meg a felugr\u00f3 ablakot: koppints a \u201eHozz\u00e1ad\u00e1s\u201d gombra.', pinWidgetNo: 'Ez a telefon nem engedi az appb\u00f3l kirakni \u2013 a kezd\u0151k\u00e9perny\u0151 Widgetek list\u00e1j\u00e1ban keresd: Csomi.', openTicketLink: 'Jegy megnyit\u00e1sa', ticketLinkHint: 'A jegy a jegyiroda oldal\u00e1n van \u2013 ott mutasd fel a QR-k\u00f3dot.', seatWord: 'sz\u00e9k', foodCode: 'B\u00fcf\u00e9 / mozikaja', sharedCode: 'k\u00f6z\u00f6s QR, {n} f\u0151', doc: 'jegy', docs: 'jegy', seatShort: 'hely', pkgsTitle: '{n} csomagban j\u00f6n', pkgN: '{n}. csomag', pkgsDone: '{d}/{n} \u00e1tv\u00e9ve', bookingsN: '{n} v\u00e1s\u00e1rl\u00e1s',
      paxNote: 'Az Oda/Vissza gomb megnyitja az utas menetjegy\u00e9t, a K\u00f6vetkez\u0151 \u203a-vel j\u00f6n a helyjegye, majd a k\u00f6vetkez\u0151 utas.'
    },
    en: {
      appTitle: 'My parcels', refresh: 'Refresh', settings: 'Settings', viewLabel: 'View',
      viewParcels: 'Parcels', viewTickets: 'Tickets',
      searchPh: 'Search: shop, item, code, address, destination\u2026',
      chipPickup: 'Ready', chipTransit: 'Ordered / on the way', chipDone: 'Picked up', chipAll: 'All',
      chipUpcoming: 'Upcoming', chipPast: 'Past',
      offline: 'You are offline \u2013 showing the last downloaded data.',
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
      copied: 'Copied: {v}', refreshed: 'Updated', markedReceived: 'Marked as picked up \u2705', reverted: 'Undone',
      saveFailed: 'Could not save: {e}', imported: 'Settings imported \u2705',
      noResults: 'No results for \u201c{q}\u201d.',
      emptyPickup: 'No parcels ready for pickup.', emptyTransit: 'No orders in progress.',
      emptyDone: 'No picked-up parcels yet.', emptyAll: 'No orders yet. They appear here once your emails are processed.',
      emptyUpcoming: 'No upcoming trips or events.', emptyPast: 'No past tickets yet.',
      emptyTall: 'No tickets yet. Ticket purchase emails show up here.',
      mascotEmptyCat: 'The cat is napping \u2013 no parcels here.', mascotEmptySeal: 'The seal is sunbathing \u2013 no parcels here.',
      unknown: 'Unknown', qrAlt: 'Pickup QR code', qrZoom: 'Enlarge QR code', tapToZoom: 'Tap to enlarge',
      pickupCode: 'Pickup code', copy: 'Copy', copyCode: 'Copy pickup code', pickupUntil: 'Pick up by {d}',
      map: 'Map', route: 'Directions', received: 'Picked up', receive: 'I picked it up', manual: 'marked by hand', saving: 'saving\u2026',
      notOrder: 'Not an order \u2013 hide it', notTicket: 'Not a ticket / duplicate \u2013 hide it', hiddenToast: 'Hidden. New emails won\'t bring it back.',
      details: 'Details', dId: 'ID', dTracking: 'Tracking no.', dCarrier: 'Carrier', dAccount: 'Account',
      dSubject: 'Last email', dUpdated: 'Updated', dSeller: 'Seller',
      fWith: 'Same parcel as', fFrom: 'From', fItems: 'What\u2019s inside', fEta: 'Expected', fCarrier: 'Delivered by', fTo: 'Where', fUntil: 'Pick up by', fDone: 'Received', fOrdered: 'Ordered', notShipped: 'Not shipped yet', orderedToday: 'ordered today', waitingDays: 'waiting {n} days to ship',
      askSeller: 'worth asking the seller',
      mascotPickupCat: 'Meow! Your parcel is ready.', mascotPickupSeal: 'Arf! Your parcel is ready.',
      bookingRef: 'Booking ref', copyRef: 'Copy booking reference', addCal: 'Add to calendar', pastBadge: 'Past',
      ticketQrAlt: 'Ticket QR code', calSeller: 'Seller', calRef: 'Booking', calSeat: 'Seat',
      inMin: 'in {n} min', todayInHours: 'today, in {n} h', startedToday: 'today, already started', inDays: 'in {n} days', past: 'past',
      qrLibMissing: 'QR generator did not load (offline?). Code: {c}', qrLoadFail: 'Could not load the QR image.', loading: 'Loading\u2026',
      errNotJson: 'Not a JSON response \u2013 check the Web App URL (\u2026/exec) and access (\u201cAnyone\u201d).',
      errToken: 'Wrong API token.', errUnknown: 'Unknown error', errPrefix: 'Error: {e}',
      badUrl: '\u274c Invalid URL (must start with https://).', echoUrl: '\u274c That is not the web app URL. Use the one ending in \u2026/exec (Manage deployments \u2192 Copy).',
      testing: 'Testing\u2026', testOk: '\u2705 Connected \u2013 {n} rows in the sheet.',
      netErr: '\u274c Network/CORS error \u2013 check the URL and the \u201cAnyone\u201d access setting.',
      needUrlToken: 'Enter the URL and token first.', running: 'Processing emails on the server\u2026 (up to 1\u20134 minutes)',
      runDone: '\u2705 Done: {p} new emails, {o} orders/tickets{e}.', runErrors: ', {n} errors', invalidForm: '\u274c Enter a valid https URL and token.',
      passengers: 'Passengers & tickets', ticketsSummary: '{t} tickets \u00b7 {p} passengers \u00b7 {b} bookings', bookingRefs: 'Booking refs',
      ticketN: 'Ticket {n}', openPdf: 'Open as PDF', pdfFail: 'Preview could not be loaded. Open it as a PDF:',
      showTicketHint: 'Show the whole ticket at inspection. Pinch to zoom.',
      zoomHint: 'The ticket code, enlarged. If the inspector wants the whole ticket:', fullTicket: 'Whole ticket', bigCode: 'Big code',
      dirAll: 'All', prev: '\u2039 Previous', next: 'Next \u203a',
      rateLimited: '\u23f3 Gemini free quota is used up for now \u2013 it will retry automatically in a few minutes.',
      notReady: 'Not ready for pickup yet', storeCode: 'Order number \u2013 tell it at the counter', openingHours: 'Open: {h}',
      mascotStoreCat: 'Meow! Ready for pickup in store.', mascotStoreSeal: 'Arf! Ready for pickup in store.',
      paxSummary: '{p} passengers \u00b7 return trip \u00b7 {b} bookings', ticketSummary: '{n} codes \u00b7 {b} bookings', entryCode: 'Entry code', ticketInMail: 'Ticket in the email', ticketInMailHint: 'No separate PDF for this ticket: show the confirmation email.', carrierParcel: ' parcel', senderUnknown: 'Sender unknown', mergeQ: 'Which of your orders is this parcel?', mergeBtn: 'Merge', mergedToast: 'Merged \u2013 the parcel number and locker moved to your order.', notifyLabel: '\ud83d\udd14 Notify me when something changes', notifyHint: 'New order, shipped, ready for pickup (with code), delayed, delivered, new ticket. Checks about every 15 minutes.', notifyTest: 'Test notification', notifyTestTitle: '\ud83d\udce6 Ready for pickup: Test shop', notifyTestText: 'code: 123456 \u00b7 Foxpost \u2013 this is how it looks', pinWidget: '\ud83d\udcf2 Add widget to home screen', pinWidgetOk: 'Check the pop-up and tap \u201cAdd\u201d.', pinWidgetNo: 'This phone doesn\'t allow adding it from the app \u2013 find \u201cCsomi\u201d in the home screen widget list.', openTicketLink: 'Open ticket', ticketLinkHint: 'The ticket lives on the seller\'s site \u2013 show the QR code from there.', seatWord: 'seat', foodCode: 'Snacks / food', sharedCode: 'shared QR, {n} people', doc: 'ticket', docs: 'tickets', seatShort: 'seat', pkgsTitle: 'Arrives in {n} parcels', pkgN: 'Parcel {n}', pkgsDone: '{d}/{n} received', bookingsN: '{n} purchases',
      paxNote: 'Outbound/Return opens the passenger\u2019s ticket; Next \u203a shows the seat reservation, then the next passenger.'
    }
  };

  const LABELS = {
    hu: {},
    en: {
      'Megrendelve': 'Ordered', '\u00daton van': 'On the way', '\u00c1tvehet\u0151': 'Ready for pickup', '\u00c1tv\u00e9ve': 'Picked up',
      'Jegy': 'Ticket', 'Ismeretlen': 'Unknown',
      'H\u00e1zhozsz\u00e1ll\u00edt\u00e1s': 'Home delivery', 'Csomagautomata': 'Parcel locker', '\u00c1tv\u00e9teli pont': 'Pickup point', 'Szem\u00e9lyes \u00e1tv\u00e9tel': 'In-store pickup',
      'Utaz\u00e1s': 'Travel', 'Esem\u00e9ny': 'Event', 'Csomag': 'Parcel',
      'Vonat': 'Train', 'Rep\u00fcl\u0151': 'Flight', 'Busz': 'Bus', 'Haj\u00f3': 'Ferry', 'Sz\u00ednh\u00e1z': 'Theatre', 'Koncert': 'Concert',
      'Mozi': 'Cinema', 'Sport': 'Sport', 'Fesztiv\u00e1l': 'Festival', 'M\u00fazeum': 'Museum', 'Egy\u00e9b': 'Other',
      'Menetjegy': 'Train ticket', 'Helyjegy': 'Seat reservation', 'Besz\u00e1ll\u00f3k\u00e1rtya': 'Boarding pass', 'Bel\u00e9p\u0151jegy': 'Admission',
      'Oda': 'Outbound', 'Vissza': 'Return', 'Oda-vissza': 'Return trip'
    }
  };

  function t(key, vars) {
    const dict = I18N[state.prefs.lang] || I18N.hu;
    let s = dict[key] !== undefined ? dict[key] : (I18N.hu[key] !== undefined ? I18N.hu[key] : key);
    if (vars) Object.keys(vars).forEach(k => { s = s.split('{' + k + '}').join(vars[k]); });
    return s;
  }
  /** A backendb\u0151l j\u00f6v\u0151 magyar \u00e9rt\u00e9kek (st\u00e1tusz, helysz\u00edn, kateg\u00f3ria) megjelen\u00edt\u00e9se a v\u00e1lasztott nyelven. */
  function L(v) { return (LABELS[state.prefs.lang] || {})[v] || v; }

  const DATE_NAMES = {
    hu: {
      months: ['jan.', 'febr.', 'm\u00e1rc.', '\u00e1pr.', 'm\u00e1j.', 'j\u00fan.', 'j\u00fal.', 'aug.', 'szept.', 'okt.', 'nov.', 'dec.'],
      days: ['vas\u00e1rnap', 'h\u00e9tf\u0151', 'kedd', 'szerda', 'cs\u00fct\u00f6rt\u00f6k', 'p\u00e9ntek', 'szombat']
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

  /* ---------------- T\u00e9m\u00e1k \u00e9s kabal\u00e1k ---------------- */
  const THEMES = [
    { id: 'default', primary: '#4f46e5', bg: '#f4f5fb' },
    { id: 'bw',      primary: '#111111', bg: '#ffffff' },
    { id: 'pink',    primary: '#c81e6a', bg: '#fff1f7' },
    { id: 'purple',  primary: '#6d28d9', bg: '#f5f3ff' },
    { id: 'blue',    primary: '#1d4ed8', bg: '#eff6ff' },
    { id: 'karton',  primary: '#7c4a1e', bg: '#efe3cf' },
    { id: 'night',   primary: '#c6f432', bg: '#0e1022' }
  ];

  /* ---- St\u00edlusok: bet\u0171t\u00edpusok (Google Fonts) ---- */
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
      cat: { pickup: 'Mia\u00fa! \u00c1tvehet\u0151 a csomagod.', store: 'Mia\u00fa! \u00c1tveheted a boltban.', empty: 'A cica szund\u00edt, nincs itt csomag.' },
      dog: { pickup: 'Vau! \u00c1tvehet\u0151 a csomagod.', store: 'Vau! \u00c1tveheted a boltban.', empty: 'A kutyus a labd\u00e1j\u00e1t keresi, nincs itt csomag.' },
      seal: { pickup: 'Arf! \u00c1tvehet\u0151 a csomagod.', store: 'Arf! \u00c1tveheted a boltban.', empty: 'A f\u00f3ka napozik, nincs itt csomag.' },
      pigeon: { pickup: 'Burukk! \u00c1tvehet\u0151 a csomagod.', store: 'Burukk! \u00c1tveheted a boltban.', empty: 'A galamb morzs\u00e1t csipeget, nincs itt csomag.' }
    },
    en: {
      cat: { pickup: 'Meow! Your parcel is ready.', store: 'Meow! Ready for pickup in store.', empty: 'The cat is napping \u2013 no parcels here.' },
      dog: { pickup: 'Woof! Your parcel is ready.', store: 'Woof! Ready for pickup in store.', empty: 'The pup is looking for its ball \u2013 no parcels here.' },
      seal: { pickup: 'Arf! Your parcel is ready.', store: 'Arf! Ready for pickup in store.', empty: 'The seal is sunbathing \u2013 no parcels here.' },
      pigeon: { pickup: 'Coo! Your parcel is ready.', store: 'Coo! Ready for pickup in store.', empty: 'The pigeon is pecking crumbs \u2013 no parcels here.' }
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
        <span class="pet-mini">${pt === 'none' ? '\u2013' : petSvg(pt)}</span>${esc(petNames[pt])}
      </button>`).join('');

    const names = t('themes');
    $('#themeGrid').innerHTML = THEMES.map(x => `
      <button type="button" class="swatch${x.id === p.theme ? ' on' : ''}" data-theme-id="${x.id}" aria-pressed="${x.id === p.theme}">
        <span class="dot" style="background:linear-gradient(135deg, ${x.primary} 50%, ${x.bg} 50%)"></span>${esc(names[x.id])}
      </button>`).join('');

    $('#brandIcon').innerHTML = p.mascot !== 'none' ? mascotSvg() : '\ud83d\udce6';
  }

  function setPref(key, value) {
    state.prefs[key] = value;
    store.set(LS.prefs, state.prefs);
    applyPrefs();
    render();
    if (key === 'lang') syncNative();
  }

  /* ---------------- Seg\u00e9dek ---------------- */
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

  /** "2026-12-08" / "2026-12-08 14:00\u201318:00" / "2026-12-10 - 2026-12-14" \u2192 olvashat\u00f3 d\u00e1tum a v\u00e1lasztott nyelven. */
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
    rest = rest.replace(/^-\s*/, '\u2013 ');
    // time window (e.g. Dec 7-9): show the date next to today/tomorrow to avoid confusion
    if (rest && diff >= -1 && diff <= 1) label = shortDate(d) + ' (' + label + ')';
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
    if (o.deliveryType !== 'H\u00e1zhozsz\u00e1ll\u00edt\u00e1s' && o.carrier && q.toLowerCase().indexOf(o.carrier.toLowerCase()) < 0) {
      q = o.carrier + ' ' + q;
    }
    return q.trim();
  }
  const mapsSearchUrl = q => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
  const mapsDirUrl = q => 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(q);

  /* ---------------- Kateg\u00f3ri\u00e1k ---------------- */
  function isTicket(o) {
    return o.category === 'Utaz\u00e1s' || o.category === 'Esem\u00e9ny' || o.status === 'Jegy';
  }

  /** Jegy: k\u00f6zelg\u0151, am\u00edg a v\u00e9ge (vagy kezd\u00e9se) el nem m\u00falt; d\u00e1tum n\u00e9lk\u00fcl k\u00f6zelg\u0151nek sz\u00e1m\u00edt. */
  function ticketCat(o) {
    // a jegy a nap v\u00e9g\u00e9ig (de legal\u00e1bb a kezd\u00e9s/v\u00e9ge ut\u00e1n 4 \u00f3r\u00e1ig) k\u00f6zelg\u0151 marad \u2013 k\u00e9s\u00e9sn\u00e9l is k\u00e9zn\u00e9l van
    const end = parseDate(o.end) || parseDate(o.start);
    if (!end) return 'upcoming';
    const eod = new Date(end); eod.setHours(23, 59, 59, 999);
    return Math.max(end.getTime() + 4 * 3600000, eod.getTime()) >= Date.now() ? 'upcoming' : 'past';
  }

  function baseCategory(o) {
    if (o.received || o.status === '\u00c1tv\u00e9ve') return 'done';
    if (o.status === '\u00c1tvehet\u0151') return 'pickup';
    return 'transit';
  }
  /** T\u00f6bb csomagos rendel\u00e9s: a rendel\u00e9s csomag-sorai (szerver: parent mez\u0151). */
  function kidsOf(o) { return (state.kidsMap && state.kidsMap[o.id]) || []; }
  function packagesOf(o) {
    const kids = kidsOf(o);
    return kids.length ? (o.tracking ? [o] : []).concat(kids) : [o];
  }
  function category(o) {
    const kids = kidsOf(o);
    if (!kids.length) return baseCategory(o);
    const cats = packagesOf(o).map(baseCategory);
    return cats.indexOf('pickup') >= 0 ? 'pickup' : cats.indexOf('transit') >= 0 ? 'transit' : 'done';
  }
  const STATUS_CLASS = { 'Megrendelve': 'st-ordered', '\u00daton van': 'st-transit', '\u00c1tvehet\u0151': 'st-pickup', '\u00c1tv\u00e9ve': 'st-done' };
  const TYPE_ICON = { 'Csomagautomata': '\ud83d\uddc4\ufe0f', '\u00c1tv\u00e9teli pont': '\ud83c\udfea', 'H\u00e1zhozsz\u00e1ll\u00edt\u00e1s': '\ud83c\udfe0', 'Szem\u00e9lyes \u00e1tv\u00e9tel': '\ud83c\udfec' };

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

  /* ---------------- Renderel\u00e9s ---------------- */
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

    const byId = {};
    state.orders.forEach(o => { byId[o.id] = o; });
    state.kidsMap = {};
    state.orders.forEach(o => { if (o.parent && byId[o.parent]) (state.kidsMap[o.parent] = state.kidsMap[o.parent] || []).push(o); });
    const all = visibleOrders();
    const parcels = all.filter(o => !isTicket(o) && !(o.parent && byId[o.parent]));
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
      $('#emptyArt').innerHTML = state.prefs.mascot !== 'none' ? mascotSvg() : '\ud83c\udf89';
    }

    $$('[data-qr-text]').forEach(el => drawQr(el, el.dataset.qrText, 6));
    $$('[data-qr-ref]').forEach(el => loadQrRef(el, el.dataset.qrRef));
  }

  function cardHtml(o) {
    const cat = category(o);
    const status = o.received ? '\u00c1tv\u00e9ve' : (o.status || 'Ismeretlen');
    const hue = hashHue(o.webshop || '?');
    const q = mapsQuery(o);
    const showMaps = q && o.deliveryType !== 'H\u00e1zhozsz\u00e1ll\u00edt\u00e1s' && cat !== 'done';
    const deadline = o.pickupDeadline ? prettyDate(o.pickupDeadline) : '';
    const deadlineSoon = (() => {
      const d = parseDate(o.pickupDeadline);
      return d && cat === 'pickup' && (d - Date.now()) < 36 * 3600000;
    })();
    const withMascot = cat === 'pickup' && state.prefs.mascot !== 'none';
    // fut\u00e1rc\u00e9g levele felad\u00f3 n\u00e9lk\u00fcl (pl. GLS): k\u00e9zzel hozz\u00e1rendelhet\u0151 egy rendel\u00e9sedhez
    const carrierOnly = CARRIER_RE.test(o.webshop || '') && (!o.item || /felad\u00f3 ismeretlen|csomag$/i.test(o.item));
    // csak csomagsz\u00e1m n\u00e9lk\u00fcli, nyitott rendel\u00e9sek j\u00f6hetnek sz\u00f3ba; a legval\u00f3sz\u00edn\u0171bb (Vinted-f\u00e9le, m\u00e9g nem feladott) el\u00f6l
    // k\u00fcl\u00f6n k\u00e1rty\u00e1n \u00e1ll\u00f3 fut\u00e1r-csomag (azonos\u00edt\u00f3 = csomagsz\u00e1m), pl. Temu Foxpost-csomag: egy rendel\u00e9shez rendelhet\u0151
    const loose = !o.parent && o.tracking && o.id === o.tracking && !kidsOf(o).length;
    const sameShop = x => String(x.webshop || '').split(/\s+/)[0].toLowerCase() === String(o.webshop || '').split(/\s+/)[0].toLowerCase();
    const mergeTargets = (carrierOnly || loose) && cat !== 'done' ? state.orders.filter(x => x.id !== o.id && !isTicket(x) && !x.parent &&
      category(x) !== 'done' && !CARRIER_RE.test(x.webshop || '') && !(x.tracking && x.id === x.tracking))
      .sort((a, b) => (sameShop(b) - sameShop(a)) || ((!b.tracking) - (!a.tracking)) ||
        (/vinted|j\u00f3fog\u00e1s|jofogas|vatera/i.test(b.webshop) - /vinted|j\u00f3fog\u00e1s|jofogas|vatera/i.test(a.webshop)) ||
        ((b.status === 'Megrendelve') - (a.status === 'Megrendelve'))) : [];
    const short = v => v.length > 42 ? v.slice(0, 41) + '\u2026' : v;
    const mergeHtml = mergeTargets.length ? `<div class="merge-box">
        <label class="small muted" for="mg-${esc(o.id)}">${esc(t('mergeQ'))}</label>
        <div class="merge-row"><select id="mg-${esc(o.id)}">${mergeTargets.map(x => `<option value="${esc(x.id)}">${esc(short(x.webshop + (x.item ? ' \u00b7 ' + x.item : '')))}</option>`).join('')}</select>
        <button type="button" class="btn btn-primary" data-action="merge" data-id="${esc(o.id)}">${esc(t('mergeBtn'))}</button></div></div>` : '';

    let qrHtml = '';
    if (cat !== 'done' && (o.qrImage || o.qrRef || o.qrText)) {
      const inner = o.qrImage ? `<img src="${esc(o.qrImage)}" alt="${esc(t('qrAlt'))}">`
        : o.qrRef ? `<span data-qr-ref="${esc(o.qrRef)}" style="display:block;width:200px;height:200px"></span>`
        : `<span data-qr-text="${esc(o.qrText)}" style="display:block;width:200px;height:200px"></span>`;
      qrHtml = `<div class="qr-wrap"><button class="qr-thumb" data-action="qr" data-id="${esc(o.id)}" aria-label="${esc(t('qrZoom'))}">${inner}</button></div>
        <div class="qr-hint">${esc(t('tapToZoom'))}</div>`;
    }

    const isStore = o.deliveryType === 'Szem\u00e9lyes \u00e1tv\u00e9tel';
    const storeRef = isStore && !o.pickupCode && cat === 'pickup' && o.id && !/^GEN-/.test(o.id) ? o.id : '';
    const codeHtml = storeRef ? `
      <div class="code-row">
        <div>
          <div class="code-label">${esc(t('storeCode'))}</div>
          <div class="code-value${storeRef.length > 7 ? ' long' : ''}">${esc(storeRef)}</div>
        </div>
        <button class="btn btn-copy" data-action="copy" data-value="${esc(storeRef)}" aria-label="${esc(t('copy'))}">\ud83d\udccb ${esc(t('copy'))}</button>
      </div>` : o.pickupCode && cat !== 'done' ? `
      <div class="code-row">
        <div>
          <div class="code-label">${esc(t('pickupCode'))}</div>
          <div class="code-value${o.pickupCode.length > 9 ? ' long' : ''}">${esc(o.pickupCode)}</div>
        </div>
        <button class="btn btn-copy" data-action="copy" data-value="${esc(o.pickupCode)}" aria-label="${esc(t('copyCode'))}">\ud83d\udccb ${esc(t('copy'))}</button>
      </div>` : '';

    const mascotLine = withMascot ? `<div class="mascot-line">${esc(petText(isStore ? 'store' : 'pickup'))}</div>` : '';
    const pickupBox = (codeHtml || qrHtml || mascotLine) ? `<div class="pickup-box">${mascotLine}${codeHtml}${qrHtml}</div>` : '';

    const metaParts = [];
    if (o.deliveryType) metaParts.push(`<span>${TYPE_ICON[o.deliveryType] || '\ud83d\udccd'} ${esc(L(o.deliveryType))}</span>`);
    if (o.eta && cat !== 'done') metaParts.push(`<span>\ud83d\uddd3\ufe0f ${esc(prettyDate(o.eta))}</span>`);
    if (deadline && cat === 'pickup') metaParts.push(`<span class="${deadlineSoon ? 'deadline' : ''}">\u23f3 ${esc(t('pickupUntil', { d: deadline }))}</span>`);
    if (cat === 'done' && o.updatedAt) metaParts.push(`<span>\u2705 ${esc(relTime(o.updatedAt))}</span>`);
    if (o.openingHours && cat !== 'done') metaParts.push(`<span>\ud83d\udd58 ${esc(t('openingHours', { h: o.openingHours }))}</span>`);

    let waitingHtml = '';
    if (o.status === 'Megrendelve' && !o.received) {
      const since = o.createdAt ? new Date(o.createdAt) : null;
      if (since && !isNaN(since)) {
        const days = Math.floor((Date.now() - since.getTime()) / 86400000);
        const late = days >= 5;
        const txt = days <= 0 ? t('orderedToday') : t('waitingDays', { n: days });
        const what = isStore ? t('notReady') : t('notShipped');
        const txt2 = isStore ? (days <= 0 ? t('orderedToday') : t('dayAgo', { n: days })) : txt;
        waitingHtml = `<div class="waiting${late ? ' late' : ''}">${late ? '\u26a0\ufe0f' : '\u23f3'} ${esc(what)} \u00b7 ${esc(txt2)}${late ? ' \u2013 ' + esc(t('askSeller')) : ''}</div>`;
      } else {
        waitingHtml = `<div class="waiting">\u23f3 ${esc(isStore ? t('notReady') : t('notShipped'))}</div>`;
      }
    }

    const details = [
      [t('dId'), o.id], [t('dTracking'), o.tracking], [t('dCarrier'), o.carrier],
      [t('dAccount'), o.account], [t('dSubject'), o.subject], [t('dUpdated'), o.updatedAt ? o.updatedAt.replace('T', ' ') : '']
    ].filter(r => r[1]).map(r => `<dt>${esc(r[0])}</dt><dd>${esc(r[1])}</dd>`).join('');

    const pending = state.pending.has(o.id);

    // \u00c1ttekint\u0151 adatsorok: honnan, mi van benne, mikorra, ki hozza, hov\u00e1, meddig
    const facts = [];
    const fact = (icon, label, value, cls) => { if (value) facts.push(`<div class="fact${cls ? ' ' + cls : ''}"><dt>${icon} ${esc(label)}</dt><dd>${value}</dd></div>`); };
    const sellerTxt = carrierOnly ? t('senderUnknown') : (o.webshop || t('unknown'));
    if (carrierOnly) fact('\ud83d\udecd\ufe0f', t('fFrom'), esc(sellerTxt));
    const lateWait = / late/.test(waitingHtml);
    if (!carrierOnly) fact('\ud83d\udce6', t('fItems'), esc(o.item || ''), 'wide');
    const sinceD = o.createdAt ? new Date(o.createdAt) : null;
    if (cat === 'done') fact('\u2705', t('fDone'), esc(o.updatedAt ? relTime(o.updatedAt) : t('received')));
    else if (o.eta) fact('\ud83d\uddd3\ufe0f', t('fEta'), esc(prettyDate(o.eta)) + (o.status === 'Megrendelve' ? ' <span class="muted">\u00b7 ' + esc(t('notShipped')) + '</span>' : ''));
    else if (o.status === 'Megrendelve' && !lateWait) fact('\ud83d\uddd3\ufe0f', t('fEta'), esc(isStore ? t('notReady') : t('notShipped')) +
      (sinceD && !isNaN(sinceD) ? ' <span class="muted">\u00b7 ' + esc(t('fOrdered')) + ' ' + esc(prettyDate(o.createdAt.slice(0, 10))) + '</span>' : ''));
    if (!isStore) fact('\ud83d\ude9a', t('fCarrier'), (o.carrier ? esc(o.carrier) : (carrierOnly ? esc(String(o.webshop).split(/\s+/)[0]) : '')) +
      (o.tracking ? ` <span class="muted trk">\u00b7 <code>${esc(o.tracking)}</code></span>` : ''));
    // t\u00f6bb rendel\u00e9s egy csomagban (k\u00f6z\u00f6s csomagsz\u00e1m, pl. Temu)
    const normT = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const sameT = (a, b) => { a = normT(a); b = normT(b); return !!a && !!b && (a === b || (Math.min(a.length, b.length) >= 8 && (a.indexOf(b) >= 0 || b.indexOf(a) >= 0))); };
    const mates = o.tracking ? state.orders.filter(x => x.id !== o.id && !isTicket(x) && x.parent !== o.id && o.parent !== x.id && sameT(x.tracking, o.tracking)) : [];
    if (mates.length) fact('\ud83d\udd17', t('fWith'), mates.map(x => esc((x.item || x.id) + (x.item ? '' : ''))).join('<br>'), 'wide');
    if (cat !== 'done') fact(TYPE_ICON[o.deliveryType] || '\ud83d\udccd', t('fTo'),
      [o.deliveryType ? esc(L(o.deliveryType)) : '', o.address ? esc(o.address) : ''].filter(Boolean).join('<br>'), 'wide');
    if (deadline && cat === 'pickup') fact('\u23f3', t('fUntil'), `<span class="${deadlineSoon ? 'deadline' : ''}">${esc(deadline)}</span>`);
    if (o.openingHours && cat !== 'done') fact('\ud83d\udd58', t('openingHours', { h: '' }).replace(/[:\s]+$/, ''), esc(o.openingHours));
    const factsHtml = facts.length ? `<dl class="facts">${facts.join('')}</dl>` : '';

    // T\u00f6bb csomagban \u00e9rkez\u0151 rendel\u00e9s: csomagonk\u00e9nt \u00e1llapot, k\u00f3d, automata, \u00e1tvettem-pipa
    const pkgs = kidsOf(o).length ? packagesOf(o) : null;
    let pkgHtml = '';
    if (pkgs) {
      const doneN = pkgs.filter(p => baseCategory(p) === 'done').length;
      pkgHtml = `<div class="pkgs"><div class="pkgs-head"><strong>\ud83d\udce6 ${esc(t('pkgsTitle', { n: pkgs.length }))}</strong>
        <span class="muted small">${esc(t('pkgsDone', { d: doneN, n: pkgs.length }))}</span></div>
        ${pkgs.map((p, i) => {
          const pc = baseCategory(p);
          const pst = p.received ? '\u00c1tv\u00e9ve' : (p.status || 'Ismeretlen');
          const pq = mapsQuery(p);
          const pf = [];
          const pfact = (icon, label, value, cls) => { if (value) pf.push(`<div class="fact${cls ? ' ' + cls : ''}"><dt>${icon} ${esc(label)}</dt><dd>${value}</dd></div>`); };
          if (p.eta && pc !== 'done') pfact('\ud83d\uddd3\ufe0f', t('fEta'), esc(prettyDate(p.eta)));
          pfact('\ud83d\ude9a', t('fCarrier'), (p.carrier ? esc(p.carrier) : '') + (p.tracking ? ` <span class="muted trk">\u00b7 <code>${esc(p.tracking)}</code></span>` : ''));
          if (pc !== 'done') pfact(TYPE_ICON[p.deliveryType] || '\ud83d\udccd', t('fTo'), [p.deliveryType ? esc(L(p.deliveryType)) : '', p.address ? esc(p.address) +
            (pq && p.deliveryType !== 'H\u00e1zhozsz\u00e1ll\u00edt\u00e1s' ? ` \u00b7 <a href="${esc(mapsSearchUrl(pq))}" target="_blank" rel="noopener">${esc(t('map'))}</a>` : '') : ''].filter(Boolean).join('<br>'), 'wide');
          if (p.pickupDeadline && pc === 'pickup') pfact('\u23f3', t('fUntil'), esc(prettyDate(p.pickupDeadline)));
          const pend = state.pending.has(p.id);
          return `<div class="pkg is-${pc}">
            <div class="pkg-top"><span class="pkg-name">${esc(t('pkgN', { n: i + 1 }))}${p.item && p !== o ? ' \u00b7 ' + esc(p.item) : ''}</span>
              <span class="badge ${STATUS_CLASS[pst] || 'st-ordered'}">${esc(L(pst))}</span></div>
            ${pf.length ? `<dl class="facts">${pf.join('')}</dl>` : ''}
            ${p.pickupCode && pc !== 'done' ? `<div class="code-row"><div><div class="code-label">${esc(t('pickupCode'))}</div>
              <div class="code-value${p.pickupCode.length > 9 ? ' long' : ''}">${esc(p.pickupCode)}</div></div>
              <button class="btn btn-copy" data-action="copy" data-value="${esc(p.pickupCode)}" aria-label="${esc(t('copyCode'))}">\ud83d\udccb ${esc(t('copy'))}</button></div>` : ''}
            ${pc !== 'done' && (p.qrImage || p.qrRef || p.qrText) ? `<button class="btn" data-action="qr" data-id="${esc(p.id)}">\ud83d\udd33 ${esc(t('qrZoom'))}</button>` : ''}
            <label class="receive">
              <input type="checkbox" data-action="receive" data-id="${esc(p.id)}" ${p.received ? 'checked' : ''} ${pend ? 'disabled' : ''}>
              <span class="box"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg></span>
              <span><span class="label">${esc(p.received ? t('received') : t('receive'))}</span></span>
            </label></div>`;
        }).join('')}</div>`;
    }
    const aggStatus = pkgs ? ({ pickup: '\u00c1tvehet\u0151', done: '\u00c1tv\u00e9ve' }[cat] ||
      (pkgs.some(p => p.status === '\u00daton van') ? '\u00daton van' : 'Megrendelve')) : status;

    return `
    <article class="card is-${cat}${withMascot ? ' has-mascot' : ''}" data-id="${esc(o.id)}">
      ${withMascot ? `<div class="mascot-peek" aria-hidden="true">${mascotSvg()}</div>` : ''}
      <div class="card-head">
        <div class="shop-avatar" style="background:hsl(${hue} 62% 42%)" aria-hidden="true">${esc(initials(o.webshop))}</div>
        <div class="card-title">
          <h3>${esc(carrierOnly ? String(o.webshop).split(/\s+/)[0] + t('carrierParcel') : (o.webshop || t('unknown')))}</h3>
          ${pkgs && o.item ? `<p class="item">${esc(o.item)}</p>` : (!carrierOnly && o.createdAt ? `<p class="item muted">${esc(t('fOrdered'))}: ${esc(prettyDate(o.createdAt.slice(0, 10)))}</p>` : '')}
        </div>
        <span class="badge ${STATUS_CLASS[aggStatus] || 'st-ordered'}">${esc(L(aggStatus))}</span>
      </div>
      ${pkgs ? pkgHtml : `
      ${factsHtml}
      ${lateWait ? waitingHtml : ''}
      ${pickupBox}`}
      ${!pkgs && showMaps ? `
      <div class="actions">
        <a class="btn btn-primary" href="${esc(mapsSearchUrl(q))}" target="_blank" rel="noopener">\ud83d\uddfa\ufe0f ${esc(t('map'))}</a>
        <a class="btn" href="${esc(mapsDirUrl(q))}" target="_blank" rel="noopener">\ud83e\udded ${esc(t('route'))}</a>
      </div>` : ''}
      ${pkgs ? '' : `<label class="receive">
        <input type="checkbox" data-action="receive" data-id="${esc(o.id)}" ${o.received ? 'checked' : ''} ${pending ? 'disabled' : ''}>
        <span class="box"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg></span>
        <span>
          <span class="label">${esc(o.received ? t('received') : t('receive'))}</span>
          ${o.manual ? `<span class="sub"> \u00b7 ${esc(t('manual'))}</span>` : ''}
          ${pending ? `<span class="sub"> \u00b7 ${esc(t('saving'))}</span>` : ''}
        </span>
      </label>`}
      ${mergeHtml}
      <details class="more"><summary>${esc(t('details'))}</summary>${details ? `<dl>${details}</dl>` : ''}
        <button type="button" class="btn btn-hide" data-action="hide" data-id="${esc(o.id)}">\ud83d\ude48 ${esc(t('notOrder'))}</button></details>
    </article>`;
  }

  /* ---------------- Jegyek ---------------- */
  const TICKET_ICON = { 'Vonat': '\ud83d\ude86', 'Rep\u00fcl\u0151': '\u2708\ufe0f', 'Busz': '\ud83d\ude8c', 'Haj\u00f3': '\u26f4\ufe0f', 'Sz\u00ednh\u00e1z': '\ud83c\udfad', 'Koncert': '\ud83c\udfb5',
    'Mozi': '\ud83c\udfac', 'Sport': '\ud83c\udfdf\ufe0f', 'Fesztiv\u00e1l': '\ud83c\udfaa', 'M\u00fazeum': '\ud83c\udfdb\ufe0f', 'Egy\u00e9b': '\ud83c\udfab' };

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

  /** Google Napt\u00e1r sablonlink \u2013 a felhaszn\u00e1l\u00f3 hagyja j\u00f3v\u00e1 a ment\u00e9st. */
  function calendarUrl(o) {
    const s = String(o.start || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
    if (!s) return '';
    const pad = n => String(n).padStart(2, '0');
    let dates;
    if (s[4]) {
      const st = new Date(+s[1], +s[2] - 1, +s[3], +s[4], +s[5]);
      let en = parseDate(o.end);
      if (!en || !/\d{2}:\d{2}/.test(o.end) || en <= st) en = new Date(st.getTime() + (o.category === 'Esem\u00e9ny' ? 3 : 2) * 3600000);
      const f = d => d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + 'T' + pad(d.getHours()) + pad(d.getMinutes()) + '00';
      dates = f(st) + '/' + f(en);
    } else {
      const st = new Date(+s[1], +s[2] - 1, +s[3]);
      const en = new Date(st.getTime() + 86400000);
      const f = d => d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
      dates = f(st) + '/' + f(en);
    }
    const title = (TICKET_ICON[o.ticketType] || '\ud83c\udfab') + ' ' + (o.item || o.webshop || 'Jegy');
    const details = [o.webshop && t('calSeller') + ': ' + o.webshop, o.id && t('calRef') + ': ' + o.id, o.seat && t('calSeat') + ': ' + o.seat]
      .filter(Boolean).join('\n');
    const loc = o.category === 'Utaz\u00e1s' ? (o.origin || o.destination || '') : (o.destination || '');
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE&ctz=Europe%2FBudapest' +
      '&text=' + encodeURIComponent(title) + '&dates=' + dates +
      '&details=' + encodeURIComponent(details) + '&location=' + encodeURIComponent(loc);
  }

  /** Azonos utaz\u00e1s/esem\u00e9ny (ugyanaz a kezd\u00e9s) t\u00f6bb foglal\u00e1sa egy k\u00e1rty\u00e1ra ker\u00fcl. */
  function groupTickets(list) {
    const groups = [];
    const byKey = {};
    list.forEach(o => {
      const norm = v => String(v || '').toLowerCase().replace(/[^0-9a-z\u00e1\u00e9\u00ed\u00f3\u00f6\u0151\u00fa\u00fc\u0171]/g, '');
      // Ugyanazon a napon, ugyanann\u00e1l az elad\u00f3n\u00e1l vett jegyek = egy utaz\u00e1s/esem\u00e9ny
      // (a csoportos v\u00e1s\u00e1rl\u00e1sok k\u00fcl\u00f6n foglal\u00e1si sz\u00e1mmal is \u00f6sszeker\u00fclnek)
      const firstWord = norm(String(o.webshop || '').split(/\s+/)[0]);
      const key = !/^\d{4}-\d{2}-\d{2}/.test(o.start || '') ? 'id|' + o.id
        : o.category === 'Utaz\u00e1s' ? 'Utaz\u00e1s|' + o.start.slice(0, 10)
        : (o.category || '') + '|' + o.start.slice(0, 10) + '|' + firstWord;
      if (!byKey[key]) { byKey[key] = { key: key, orders: [] }; groups.push(byKey[key]); }
      byKey[key].orders.push(o);
    });
    const realTime = v => /\d{2}:\d{2}/.test(v || '') && !/00:00/.test(v);
    groups.forEach(g => {
      g.primary = g.orders.slice().sort((a, b) =>
        (realTime(b.start) ? 1 : 0) - (realTime(a.start) ? 1 : 0) ||
        (b.end ? 1 : 0) - (a.end ? 1 : 0) || String(b.item || '').length - String(a.item || '').length)[0];
      // legkor\u00e1bbi val\u00f3di indul\u00e1s, legk\u00e9s\u0151bbi \u00e9rkez\u00e9s az \u00f6sszes foglal\u00e1sb\u00f3l
      const starts = g.orders.map(x => x.start).filter(realTime).sort();
      // a jegy \u00e9rv\u00e9nyess\u00e9g\u00e9nek v\u00e9ge (23:59) nem \u00e9rkez\u00e9si id\u0151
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
    // jegy linken (pl. Jegy.hu): gomb a jegy megnyit\u00e1s\u00e1hoz
    const links = [...new Set(orders.map(x => x.ticketUrl).filter(u => /^https:\/\//i.test(u || '')))];
    // Nincs PDF \u00e9s link: a lev\u00e9l maga a jegy \u2192 gomb a lev\u00e9l megnyit\u00e1s\u00e1hoz
    const hasFiles = orders.some(x => (x.ticketFiles || []).length);
    const thread = orders.map(x => (x.threadIds || [])[0]).filter(Boolean)[0];
    const acct = (String(orders[0].account || '').match(/[\w.+-]+@gmail\.com/i) || [])[0];
    const mailHtml = !hasFiles && !links.length && thread ? `<div class="ticket-links">
      <a class="btn ticket-link" href="https://mail.google.com/mail/${acct ? '?authuser=' + encodeURIComponent(acct) : 'u/0/'}#all/${esc(thread)}" target="_blank" rel="noopener">\ud83d\udce7 ${esc(t('ticketInMail'))}</a>
      <p class="muted small">${esc(t('ticketInMailHint'))}</p></div>` : '';
    const linkHtml = links.length ? `<div class="ticket-links">${links.map((u, i) => `<a class="btn btn-primary ticket-link" href="${esc(u)}" target="_blank" rel="noopener">\ud83c\udf9f\ufe0f ${esc(t('openTicketLink'))}${links.length > 1 ? ' ' + (i + 1) : ''}</a>`).join('')}
      <p class="muted small">${esc(t('ticketLinkHint'))}</p></div>` : '';
    // \u00f6sszevont foglal\u00e1sn\u00e1l a c\u00edm a teljes l\u00e9tsz\u00e1mot mutassa
    const paxCount = new Set([].concat(...orders.map(x => (x.ticketFiles || []).map(f => (f.passenger || '').trim())))).size;
    if (orders.length > 1 && paxCount > 0) {
      const fo = state.prefs.lang === 'en' ? ' people' : ' f\u0151';
      o.item = /\d+\s*f\u0151/.test(o.item || '') ? o.item.replace(/\d+\s*f\u0151/, paxCount + fo) : (o.item || '') + ', ' + paxCount + fo;
    }
    const tc = ticketCat(o);
    const icon = TICKET_ICON[o.ticketType] || '\ud83c\udfab';
    const d = parseDate(o.start);
    const hasTime = /\d{2}:\d{2}/.test(o.start || '');
    const timeM = String(o.start || '').match(/(\d{2}:\d{2})/);
    const endM = String(o.end || '').match(/(\d{2}:\d{2})/);
    const travel = o.category === 'Utaz\u00e1s';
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
          <span class="time">${esc(n.days[d.getDay()])}${timeM ? ' ' + esc(timeM[1]) : ''}${endM ? ' \u2192 ' + esc(endM[1]) : ''}</span>
          <span class="rel">${esc(untilText(d, hasTime))}</span>
        </div>
      </div>` : (o.start ? `<div class="meta"><span>\ud83d\uddd3\ufe0f ${esc(o.start)}</span></div>` : '');

    const routeHtml = travel && (o.origin || o.destination) ? `
      <div class="route">
        <span><b>${esc(o.origin || '\u2013')}</b></span><span class="arrow" aria-hidden="true">\u2192</span><span class="to"><b>${esc(o.destination || '\u2013')}</b></span>
      </div>` : (!travel && o.destination ? `<div class="address">\ud83d\udccd ${esc(o.destination)}</div>` : '');

    // \u00dcl\u0151helyek, foglal\u00e1si sz\u00e1mok, utasok \u2013 az \u00f6sszes \u00f6sszevont foglal\u00e1sb\u00f3l
    const seats = Array.from(new Set(orders.map(x => x.seat).filter(Boolean)));
    const seatHtml = seats.length ? `<div class="meta">${seats.map(x => `<span>\ud83d\udcba ${esc(x)}</span>`).join('')}</div>` : '';
    const refs = Array.from(new Set(orders.map(x => x.id).filter(id => id && !/^GEN-/.test(id))));
    const refsHtml = refs.length === 1 ? `
      <div class="ref-row"><span>${esc(t('bookingRef'))}: <code>${esc(refs[0])}</code></span>
        <button class="btn btn-copy" style="background:var(--surface-2)" data-action="copy" data-value="${esc(refs[0])}" aria-label="${esc(t('copyRef'))}">\ud83d\udccb</button></div>`
      : refs.length > 1 ? `
      <div class="refs"><span class="refs-label">${esc(t('bookingRefs'))}:</span>
        ${refs.map(r => `<button class="ref-chip" data-action="copy" data-value="${esc(r)}" aria-label="${esc(t('copyRef'))} ${esc(r)}"><code>${esc(r)}</code> \ud83d\udccb</button>`).join('')}</div>` : '';

    // Bel\u00e9p\u0151-/l\u00e1togat\u00e1si k\u00f3d (pl. Gamer \u201evisit code\u201d, Planet\u00e1rium \u201eEinlassnummer\u201d)
    const codes = Array.from(new Set(orders.map(x => x.pickupCode).filter(Boolean)));
    const entryHtml = codes.length ? codes.map(c => `
      <div class="code-row">
        <div><div class="code-label">${esc(t('entryCode'))}</div><div class="code-value${c.length > 7 ? ' long' : ''}">${esc(c)}</div></div>
        <button class="btn btn-copy" data-action="copy" data-value="${esc(c)}" aria-label="${esc(t('copy'))}">\ud83d\udccb ${esc(t('copy'))}</button>
      </div>`).join('') : '';
    const files = [];
    const seenNames = new Set();
    const normSt = v => String(v || '').toLowerCase().replace(/[^0-9a-z\u00e1\u00e9\u00ed\u00f3\u00f6\u0151\u00fa\u00fc\u0171]/g, '');
    const originN = normSt(o.origin);
    orders.forEach(x => (x.ticketFiles || []).forEach(f0 => {
      // a szerver tartalom szerint sz\u0171ri az ism\u00e9tl\u0151d\u0151 f\u00e1jlokat; az azonos n\u00e9v (\u201eticket.pdf\u201d) m\u00e1s v\u00e1s\u00e1rl\u00e1s is lehet
      if (seenNames.has(f0.fileId)) return;
      seenNames.add(f0.fileId);
      const f = Object.assign({}, f0);
      // r\u00e9gebbi adatokn\u00e1l a fajta/ir\u00e1ny a le\u00edr\u00e1sb\u00f3l is kiolvashat\u00f3
      if (!f.kind) { const k = String(f.desc || '').match(/^(Menetjegy|Helyjegy|Besz\u00e1ll\u00f3k\u00e1rtya|Bel\u00e9p\u0151jegy)/i); if (k) f.kind = k[1][0].toUpperCase() + k[1].slice(1).toLowerCase(); }
      if (!f.dir && originN) {
        const parts = String(f.desc || '').split('\u2192');
        if (parts.length > 1) {
          if (normSt(parts[0]).endsWith(originN)) f.dir = 'Oda';
          else if (normSt(parts[1]).startsWith(originN)) f.dir = 'Vissza';
        }
      }
      files.push(f);
    }));
    // Egy PDF-ben t\u00f6bb jegy (pl. mozi: 3 oldal = 3 jegy) \u2192 oldalank\u00e9nt k\u00fcl\u00f6n jegy
    const pc = state.pageCounts || {};
    const seatNums = (String(o.seat || '').match(/sor\D*?((?:\d+\s*[,.\-\u2013]?\s*)+)/i) || [])[1];
    const seatList = seatNums ? seatNums.split(/[^\d]+/).filter(Boolean) : [];
    const cm = state.codeMap || {};
    const paxN = Number((String(o.item || '').match(/(\d+)\s*f\u0151/) || [])[1]) || 0;
    for (let k = files.length - 1; k >= 0; k--) {
      const f = files[k], n = pc[f.fileId] || 1;
      const info = o.category === 'Esem\u00e9ny' ? cm[f.fileId] : null;
      if (info && info.codes.length && !f.page) {
        // k\u00f3donk\u00e9nt k\u00fcl\u00f6n \u201ejegy\u201d: t\u00f6bb QR egy oldalon, k\u00f6z\u00f6s QR t\u00f6bb f\u0151re, b\u00fcf\u00e9-QR k\u00fcl\u00f6n
        const tix = info.codes.filter(c => c.kind === 'ticket');
        const parts = info.codes.map(c => {
          const ti = tix.indexOf(c);
          let label, sub = [];
          if (c.kind === 'food') { label = t('foodCode'); }
          else {
            label = L('Bel\u00e9p\u0151jegy');
            if (tix.length === 1 && (c.n > 1 || paxN > 1)) sub.push(t('sharedCode', { n: c.n || paxN }));
            else if (seatList.length === tix.length) sub.push(seatList[ti] + '. ' + t('seatWord'));
            if (tix.length > 1) sub.push((ti + 1) + '/' + tix.length);
          }
          return Object.assign({}, f, { page: c.page, code: c.i + 1, kind: c.kind === 'food' ? 'B\u00fcf\u00e9' : f.kind || 'Bel\u00e9p\u0151jegy',
            label: label, desc: [f.desc].concat(sub).filter(Boolean).join(' \u00b7 ') });
        });
        files.splice(k, 1, ...parts);
        continue;
      }
      if (n > 1 && !f.page) {
        const parts = [];
        for (let pg = 1; pg <= n; pg++) {
          const seat = seatList.length === n ? seatList[pg - 1] + '. ' + t('seatWord') : '';
          parts.push(Object.assign({}, f, { page: pg, desc: [f.desc, seat, pg + '/' + n].filter(Boolean).join(' \u00b7 ') }));
        }
        files.splice(k, 1, ...parts);
      }
    }
    const buyCount = new Set([].concat(...orders.map(x => (x.ticketFiles || []).map(f => f.msg).filter(Boolean)))).size;
    let paxHtml = '';
    if (files.length) {
      const KIND_RANK = { 'Menetjegy': 0, 'Besz\u00e1ll\u00f3k\u00e1rtya': 1, 'Bel\u00e9p\u0151jegy': 2, 'Helyjegy': 3 };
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
                <span class="tix-sub">${esc(mine.length + ' ' + (mine.length > 1 ? t('docs') : t('doc')) + (seats.length ? ' \u00b7 ' + t('seatShort') + ' ' + seats.join(', ') : ''))}</span></span>
                <span aria-hidden="true">\u203a</span></button>`;
          };
          return `<div class="pax pax-row"><div class="pax-name">\ud83d\udc64 ${esc(name)}</div><div class="pax-tix two">${btn('Oda')}${btn('Vissza')}</div></div>`;
        }
        return `<div class="pax"><div class="pax-name">\ud83d\udc64 ${esc(name)}</div><div class="pax-tix">
          ${list.map((f, i) => `<button class="tix-btn" data-action="ticketfile" data-group="${esc(group.key)}" data-file="${esc(f.fileId)}" data-page="${f.page || ''}" data-code="${f.code || ''}" data-title="${esc(name + ' \u2013 ' + (f.desc || t('ticketN', { n: i + 1 })))}">
            <span aria-hidden="true">${f.kind === 'B\u00fcf\u00e9' ? '\ud83c\udf7f' : '\ud83c\udfab'}</span><span class="tix-label"><span class="tix-kind">${esc(f.label || (f.kind ? L(f.kind) : (f.desc || t('ticketN', { n: i + 1 }))))}</span>${f.kind && f.desc ? `<span class="tix-sub">${esc(f.desc)}</span>` : ''}</span></button>`).join('')}
        </div></div>`;
      }).join('');

      // lapozhat\u00f3 sorrend a n\u00e9zeget\u0151h\u00f6z: ir\u00e1nyonk\u00e9nt, utasonk\u00e9nt, menetjegy \u2192 helyjegy
      state.tripFiles = state.tripFiles || {};
      const seq = {};
      ['Oda', 'Vissza', 'all'].forEach(dir => {
        seq[dir] = [];
        names.forEach(name => byPax[name].slice().sort(byKind)
          .filter(f => dir === 'all' || f.dir === dir || f.dir === 'Oda-vissza' || !hasDirs)
          .forEach(f => seq[dir].push({ fileId: f.fileId, page: f.page || 0, code: f.code || 0, pax: name,
            title: name + ' \u2013 ' + [f.dir ? L(f.dir) : '', f.label || (f.kind ? L(f.kind) : ''), f.desc].filter(Boolean).join(' \u00b7 ') })));
      });
      state.tripFiles[group.key] = seq;

      paxHtml = `
      <div class="pax-box" data-group="${esc(group.key)}">
        <div class="pax-head"><strong>${esc(t('passengers'))}</strong>
          <span class="muted small">${esc(hasDirs ? t('paxSummary', { p: names.length, b: Math.max(refs.length, 1) })
            : t('ticketSummary', { n: files.length, b: Math.max(refs.length, buyCount, 1) }))}</span></div>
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
          <p class="item">${esc([o.webshop, L(o.ticketType)].filter(Boolean).join(' \u00b7 '))}</p>
        </div>
        <span class="badge ${tc === 'past' ? 'st-past' : 'st-ticket'}">${esc(tc === 'past' ? t('pastBadge') : L(o.category || 'Jegy'))}</span>
      </div>
      ${whenHtml}
      ${routeHtml}
      ${seatHtml}
      ${entryHtml}
      ${refsHtml}
      ${paxHtml}
      ${paxHtml ? '' : qrHtml}
      ${linkHtml}
      ${mailHtml}
      ${(cal || (mapsTarget && tc === 'upcoming')) ? `
      <div class="actions">
        ${cal ? `<a class="btn btn-primary" href="${esc(cal)}" target="_blank" rel="noopener">\ud83d\udcc5 ${esc(t('addCal'))}</a>` : ''}
        ${mapsTarget && tc === 'upcoming' ? `<a class="btn" href="${esc(mapsDirUrl(mapsTarget))}" target="_blank" rel="noopener">\ud83e\udded ${esc(t('route'))}</a>` : ''}
      </div>` : ''}
      <details class="more"><summary>${esc(t('details'))}</summary>${details ? `<dl>${details}</dl>` : ''}
        <button type="button" class="btn btn-hide" data-action="hide" data-id="${esc(orders.map(x => x.id).join('\n'))}">\ud83d\ude48 ${esc(t('notTicket'))}</button></details>
    </article>`;
  }

  /* ---------------- Jegy-PDF-ek ---------------- */
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  const PDFJS_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const FILE_CACHE = 'ck-files-v1';
  const memFiles = {};

  /** A PDF base64 tartalma: el\u0151bb a helyi t\u00e1rb\u00f3l (offline is), k\u00fcl\u00f6nben a backendr\u0151l. */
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
    if (cache) { try { await cache.put(key, new Response(b64)); } catch (e) { /* t\u00e1rhely tele */ } }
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
   * Megkeresi a jegyen a 2D k\u00f3dot (QR / Aztec / DataMatrix): s\u0171r\u0171, kb. n\u00e9gyzetes,
   * sok vil\u00e1gos-s\u00f6t\u00e9t v\u00e1lt\u00e1st tartalmaz\u00f3 ter\u00fclet. Visszaadja a dobozt a canvas pixeleiben, vagy null-t.
   */
  function findCodeBox(canvas, multi) {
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
    // 1 cell\u00e1s t\u00e1g\u00edt\u00e1s, hogy a k\u00f3d bels\u0151 \u00fcres/teli r\u00e9szei ne v\u00e1gj\u00e1k sz\u00e9t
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
    const all = [];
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
      if (bw >= 5 && bh >= 5 && aspect > 0.5 && aspect < 2 && fill > 0.3) {
        all.push({ x0, y0, bw, bh, n });
        if (!best || n > best.n) best = { x0, y0, bw, bh, n };
      }
    }
    if (!best) return multi ? [] : null;
    const k = canvas.width / W;
    const toBox = (b) => {
      const pad = Math.max(b.bw, b.bh) * cell * 0.12;
      const x = Math.max(0, (b.x0 * cell - pad) * k), y = Math.max(0, (b.y0 * cell - pad) * k);
      return { x, y, w: Math.min(canvas.width - x, (b.bw * cell + 2 * pad) * k), h: Math.min(canvas.height - y, (b.bh * cell + 2 * pad) * k) };
    };
    if (multi) {
      // minden k\u00f3d az oldalon (a log\u00f3k/zaj kisz\u0171r\u00e9s\u00e9re: legal\u00e1bb a legnagyobb k\u00f3d harmada)
      return all.filter(b => b.bw * b.bh >= best.bw * best.bh * 0.33)
        .sort((a, b) => (Math.abs(a.y0 - b.y0) > 3 ? a.y0 - b.y0 : a.x0 - b.x0)).map(toBox);
    }
    const pad = Math.max(best.bw, best.bh) * cell * 0.12; // csendes z\u00f3na a k\u00f3d k\u00f6r\u00fcl
    const x = Math.max(0, (best.x0 * cell - pad) * k);
    const y = Math.max(0, (best.y0 * cell - pad) * k);
    const w = Math.min(canvas.width - x, (best.bw * cell + 2 * pad) * k);
    const h = Math.min(canvas.height - y, (best.bh * cell + 2 * pad) * k);
    return { x, y, w, h };
  }

  async function openTicketFile(fileId, title, onlyPage, codeNo) {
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
    const isEventFile = state.orders.some(o => o.category === '\u0045sem\u00e9ny' && (o.ticketFiles || []).some(f => f.fileId === fileId));
    if (isEventFile && !(state.codeMap || {})[fileId]) {
      analyzeCodes(fileId, b64).then(() => { if (!$('#qrDialog').open) render(); else state.needsRender = true; }).catch(() => {});
    }

    try {
      const lib = await loadPdfJs();
      const doc = await lib.getDocument({ data: b64ToBytes(b64) }).promise;
      const pages = document.createElement('div');
      pages.className = 'pdf-pages';
      const cssWidth = Math.min(window.innerWidth - 32, 820);
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      let found = null;
      notePageCount(fileId, doc.numPages);
      const from = onlyPage && onlyPage <= doc.numPages ? onlyPage : 1;
      const to = onlyPage && onlyPage <= doc.numPages ? onlyPage : doc.numPages;
      for (let i = from; i <= to; i++) {
        const page = await doc.getPage(i);
        const base = page.getViewport({ scale: 1 });
        const sc = (cssWidth * dpr) / base.width;
        const vp = page.getViewport({ scale: sc });
        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', (title || 'Jegy') + ' \u2013 ' + i + '/' + doc.numPages);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        pages.appendChild(canvas);
        if (!found) {
          let b = null;
          if (codeNo) { const all = findCodeBox(canvas, true); b = all[codeNo - 1] || all[0] || null; }
          else b = findCodeBox(canvas);
          if (b) found = { page, sc, b };
        }
      }

      // A k\u00f3d nagy\u00edtva, \u00e9lesen \u00fajrarajzolva (a jegyb\u0151l semmi nem v\u00e9sz el: a teljes jegy egy gombnyira van)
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
        zc.setAttribute('aria-label', (title || 'Jegy') + ' \u2013 k\u00f3d');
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

  /** El\u0151z\u0151 / K\u00f6vetkez\u0151 a n\u00e9zeget\u0151ben \u2013 ellen\u0151rz\u00e9skor v\u00e9gig lehet lapozni mindenki jegy\u00e9t. */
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
      openTicketFile(v.list[n].fileId, v.list[n].title, v.list[n].page, v.list[n].code);
    }));
  }

  /** A k\u00f6zelg\u0151 (30 napon bel\u00fcli) utak jegyeit el\u0151re let\u00f6lti, hogy offline is meglegyenek. */
  const TICKET_RE = /jegy|ticket|bel\u00e9p|belep|sz\u00e9k|szek|\bsor\b|terem|seat|row|admit/i;
  const FOOD_RE = /b\u00fcf\u00e9|bufe|men\u00fc|menu|popcorn|nacho|\u00fcd\u00edt\u0151|udito|ital|snack|kaja|food|drink|combo|komb\u00f3|hot\s*dog|concession|bar\b|kupon|voucher/i;
  /** Egy jegy-PDF \u00f6sszes QR-/vonalk\u00f3dja oldalank\u00e9nt, a k\u00f6rnyez\u0151 sz\u00f6veg alapj\u00e1n c\u00edmk\u00e9zve (jegy / b\u00fcf\u00e9). */
  async function analyzeCodes(fileId, b64) {
    const lib = await loadPdfJs();
    const doc = await lib.getDocument({ data: b64ToBytes(b64) }).promise;
    const codes = [];
    for (let pn = 1; pn <= doc.numPages; pn++) {
      const page = await doc.getPage(pn);
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: 1000 / base.width });
      const cv = document.createElement('canvas');
      cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
      const cx = cv.getContext('2d');
      cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
      await page.render({ canvasContext: cx, viewport: vp }).promise;
      const boxes = findCodeBox(cv, true);
      if (!boxes.length) continue;
      let items = [];
      try {
        const tc = await page.getTextContent();
        items = tc.items.map(it => { const pt = vp.convertToViewportPoint(it.transform[4], it.transform[5]); return { x: pt[0], y: pt[1], s: it.str }; });
      } catch (e) { items = []; }
      boxes.forEach((b, i) => {
        // a k\u00f3d felett/mellett/alatt l\u00e9v\u0151 sz\u00f6veg d\u00f6nti el, mire val\u00f3
        // a k\u00f3dhoz LEGK\u00d6ZELEBBI kulcssz\u00f3 d\u00f6nt (jegy vagy b\u00fcf\u00e9); a v\u00edzszintes t\u00e1vols\u00e1g t\u00f6bbet sz\u00e1m\u00edt
        const cxm = b.x + b.w / 2, cym = b.y + b.h / 2;
        const dist = it => Math.hypot((it.x - cxm) * 1.6, it.y - cym);
        const kw = items.filter(it => FOOD_RE.test(it.s) || TICKET_RE.test(it.s)).sort((p, q) => dist(p) - dist(q));
        const food = kw.length > 0 && FOOD_RE.test(kw[0].s) && dist(kw[0]) < b.h * 3;
        const cnt = items.filter(it => /(\d+)\s*(db|jegy|f\u0151|fo|szem\u00e9ly|ticket)/i.test(it.s)).sort((p, q) => dist(p) - dist(q))[0];
        const m = cnt && dist(cnt) < b.h * 3 ? cnt.s.match(/(\d+)\s*(db|jegy|f\u0151|fo|szem\u00e9ly|ticket)/i) : null;
        codes.push({ page: pn, i: i, kind: food ? 'food' : 'ticket', n: m ? Number(m[1]) : 0,
          box: { x: b.x / cv.width, y: b.y / cv.height, w: b.w / cv.width, h: b.h / cv.height } });
      });
    }
    state.codeMap = state.codeMap || {};
    state.codeMap[fileId] = { pages: doc.numPages, codes: codes };
    store.set('ck_codes_v1', state.codeMap);
    notePageCount(fileId, doc.numPages, true);
    return codes;
  }

  /** PDF-oldalsz\u00e1m megjegyz\u00e9se (t\u00f6bb jegy egy PDF-ben); v\u00e1ltoz\u00e1skor \u00fajrarajzol. */
  function notePageCount(fileId, n, silent) {
    state.pageCounts = state.pageCounts || store.get('ck_pages_v1', {});
    if (state.pageCounts[fileId] === n) return;
    state.pageCounts[fileId] = n;
    store.set('ck_pages_v1', state.pageCounts);
    if (silent) return true;
    if (!$('#qrDialog').open) render(); else state.needsRender = true;
  }

  async function prefetchTicketFiles() {
    const soon = Date.now() + 30 * 86400000;
    const ids = [];
    const eventIds = new Set();
    state.orders.filter(isTicket).forEach(o => {
      if (o.category === 'Esem\u00e9ny') (o.ticketFiles || []).forEach(f => eventIds.add(f.fileId));
      const d = parseDate(o.start);
      const recent = d && d.getTime() > Date.now() - 2 * 86400000;
      if ((ticketCat(o) === 'upcoming' || recent) && (!d || d.getTime() < soon)) (o.ticketFiles || []).forEach(f => ids.push(f.fileId));
    });
    state.pageCounts = state.pageCounts || store.get('ck_pages_v1', {});
    let changed = false;
    for (const id of ids) {
      let b64;
      try { b64 = await getFileB64(id); } catch (e) { return; } // h\u00e1l\u00f3zati hiba \u2192 k\u00e9s\u0151bb \u00fajra
      if (eventIds.has(id) && !(state.codeMap || {})[id]) {
        try { await analyzeCodes(id, b64); changed = true; } catch (e) { /* nem kritikus */ }
      } else if (!state.pageCounts[id]) {
        try {
          const lib = await loadPdfJs();
          const doc = await lib.getDocument({ data: b64ToBytes(b64) }).promise;
          if (notePageCount(id, doc.numPages, true) && doc.numPages > 1) changed = true;
        } catch (e) { /* nem kritikus */ }
      }
    }
    if (changed) { if (!$('#qrDialog').open) render(); else state.needsRender = true; }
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
    $('#qrTitle').textContent = (o.webshop || '') + (o.item ? ' \u2013 ' + o.item : '');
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
      // text/plain \u2192 nincs CORS preflight (az Apps Script nem kezel OPTIONS k\u00e9r\u00e9st)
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
    o.status = value ? '\u00c1tv\u00e9ve' : (o.pickupCode ? '\u00c1tvehet\u0151' : '\u00daton van');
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

  const CARRIER_RE = /\bgls|foxpost|packeta|zasilkovna|\bmpl\b|magyar posta|\bdpd|expressone|sameday|easybox|\bdhl\b|\bups\b|fedex|inpost/i;

  async function mergeOrder(srcId, targetId) {
    if (!srcId || !targetId) return;
    try {
      const res = await apiPost({ action: 'merge', id: srcId, target: targetId });
      if (!res || !res.ok) throw new Error((res && res.error) || 'merge');
      state.orders = state.orders.filter(x => x.id !== srcId).map(x => x.id === targetId && res.order ? Object.assign({}, x, res.order) : x);
      store.set(LS.cache, { orders: state.orders, updated: state.updated });
      render();
      toast(t('mergedToast'), 3000);
      const nat = native(); if (nat && nat.refreshWidget) try { nat.refreshWidget(); } catch (e) { }
    } catch (e) {
      toast(t('saveFailed', { e: e.message }), 3500);
    }
  }

  async function hideOrder(idList) {
    const ids = String(idList).split('\n').filter(Boolean);
    const before = state.orders.slice();
    state.orders = state.orders.filter(x => ids.indexOf(x.id) < 0);
    if (state.orders.length === before.length) return;
    render();
    try {
      for (const id of ids) await apiPost({ action: 'hide', id: id, value: true });
      store.set(LS.cache, { orders: state.orders, updated: state.updated });
      toast(t('hiddenToast'), 3000);
    } catch (e) {
      state.orders = before;
      render();
      toast(t('saveFailed', { e: e.message }), 3500);
    }
  }

  /* ---------------- Be\u00e1ll\u00edt\u00e1sok ---------------- */
  function openSettings() {
    $('#inpUrl').value = state.settings.url || '';
    $('#inpToken').value = state.settings.token || '';
    $('#inpInterval').value = String(state.settings.interval || 0);
    $('#inpHideOld').checked = !!state.settings.hideOld;
    $('#testResult').textContent = '';
    Object.keys(STYLE_FONTS).forEach(loadStyleFont);   // az \u201eAa\u201d mint\u00e1k a saj\u00e1t bet\u0171j\u00fckkel l\u00e1tsz\u00f3djanak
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
  /** A b\u00f6ng\u00e9sz\u0151 \u00e1ltal mutatott \u201eecho\u201d c\u00edm csak egy elmentett v\u00e1laszt ad vissza \u2013 ezt kisz\u0171rj\u00fck. */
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
      out.textContent = e instanceof TypeError ? t('netErr') : '\u274c ' + e.message;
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
      $('#testResult').textContent = '\u274c ' + e.message;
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

  /** Gyors be\u00e1ll\u00edt\u00e1s linkkel: index.html#url=...&token=... (a hash nem megy el a szerverre). */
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

  /* ---------------- Esem\u00e9nyek ---------------- */
  function bind() {
    $('#btnRefresh').addEventListener('click', () => refresh(false));
    $('#btnSettings').addEventListener('click', openSettings);
    $('#btnOpenSetup').addEventListener('click', openSettings);
    $('#btnCancel').addEventListener('click', () => $('#settingsDialog').close());
    $('#btnTest').addEventListener('click', testConnection);
    $('#btnRunNow').addEventListener('click', runNow);
    // Android-app: widget kirak\u00e1sa gombbal (ha a telefon widgetlist\u00e1ja nem mutatja)
    const nat = native();
    if (nat && typeof nat.setNotify === 'function') {
      $('#notifyBox').hidden = false;
      try { $('#notifyOn').checked = !!nat.getNotify(); } catch (e) { $('#notifyOn').checked = true; }
      $('#notifyOn').addEventListener('change', (e) => {
        try { nat.setNotify(!!e.target.checked); } catch (err) { /* r\u00e9gi app */ }
        // enged\u00e9lyk\u00e9r\u00e9s ut\u00e1n friss\u00edtj\u00fck a pip\u00e1t
        setTimeout(() => { try { $('#notifyOn').checked = !!nat.getNotify(); } catch (err) { } }, 4000);
      });
      $('#btnNotifyTest').addEventListener('click', () => {
        try { nat.testNotify(t('notifyTestTitle'), t('notifyTestText')); } catch (err) { toast(err.message); }
      });
    }
    if (nat && typeof nat.pinWidget === 'function') {
      $('#btnPinWidget').hidden = false;
      $('#btnPinWidget').addEventListener('click', () => {
        let ok = 0;
        try { ok = nat.pinWidget(); } catch (e) { ok = 0; }
        toast(ok ? t('pinWidgetOk') : t('pinWidgetNo'), 5000);
      });
    }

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

    // Megjelen\u00e9s: azonnal \u00e9rv\u00e9nyes \u00e9s ment\u0151dik (a M\u00e9gse nem vonja vissza)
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
      if (btn.dataset.action === 'hide') { e.preventDefault(); hideOrder(btn.dataset.id); return; }
      if (btn.dataset.action === 'merge') { e.preventDefault(); mergeOrder(btn.dataset.id, $('#mg-' + CSS.escape(btn.dataset.id)).value); return; }
      if (btn.dataset.action === 'qr') { e.preventDefault(); openQr(btn.dataset.id); }
      if (btn.dataset.action === 'ticketdir' || btn.dataset.action === 'ticketfile') {
        e.preventDefault();
        const seq = (state.tripFiles || {})[btn.dataset.group] || {};
        const list = seq[btn.dataset.action === 'ticketdir' ? btn.dataset.dir : 'all'] || [];
        let i = btn.dataset.action === 'ticketdir'
          ? list.findIndex(x => x.pax === btn.dataset.pax)
          : list.findIndex(x => x.fileId === btn.dataset.file && String(x.page || '') === String(btn.dataset.page || '') && String(x.code || '') === String(btn.dataset.code || ''));
        if (i < 0) i = 0;
        if (!list.length) { openTicketFile(btn.dataset.file, btn.dataset.title, Number(btn.dataset.page) || 0, Number(btn.dataset.code) || 0); return; }
        state.viewer = { list: list, i: i };
        openTicketFile(list[i].fileId, list[i].title, list[i].page, list[i].code);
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
    $('#qrDialog').addEventListener('close', () => { if (state.needsRender) { state.needsRender = false; render(); } $('#qrDialog .qr-full').classList.remove('pdf-mode'); if (state.wakeLock) { state.wakeLock.release().catch(() => {}); state.wakeLock = null; } });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && state.updated && Date.now() - new Date(state.updated).getTime() > 60000) refresh(true);
    });
    window.addEventListener('online', () => refresh(true));
    window.addEventListener('offline', () => { $('#offlineBanner').hidden = false; });
    window.addEventListener('load', () => render());
  }

  /* ---------------- Ind\u00edt\u00e1s ---------------- */
  /** Gyorsmen\u00fc / widget-koppint\u00e1s: index.html?view=tickets vagy ?view=parcels&f=pickup */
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
      const hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.register('sw.js').then(reg => {
        // visszat\u00e9r\u00e9skor (app el\u0151t\u00e9rbe j\u00f6n) n\u00e9zzen \u00faj verzi\u00f3t
        document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
      }).catch(err => console.warn('SW', err));
      // \u00faj verzi\u00f3 \u00e1tvette az ir\u00e1ny\u00edt\u00e1st \u2192 egyszeri \u00fajrat\u00f6lt\u00e9s, hogy r\u00f6gt\u00f6n az \u00faj app fusson
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || reloaded) return;
        if ($('#qrDialog').open || $('#settingsDialog').open) return;
        reloaded = true; location.reload();
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
