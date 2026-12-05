/**
 * ============================================================================
 *  CSOMAGKÖVETŐ – AI-alapú rendelés- és csomagkövető backend
 *  Google Apps Script + Gmail + Google Sheets + Gemini API
 * ============================================================================
 *
 *  Fő belépési pontok:
 *    setup()                  – első futtatás: lapok, fejlécek, címke, token, trigger
 *    processNewEmails()       – Gmail-feldolgozás (ezt hívja az időzítő)
 *    createTimeDrivenTrigger()– időzítő (alapból 10 percenként) létrehozása
 *    doGet(e) / doPost(e)     – Web App végpontok a mobil PWA számára
 *    testGeminiWithSample()   – Gemini próbahívás egy minta levéllel
 *    showConfig()             – aktuális beállítások kiírása a naplóba
 *
 *  Minden beállítás a Script Properties-ben él (Projektbeállítások →
 *  Szkripttulajdonságok). A kódban NINCS éles kulcs.
 * ============================================================================
 */

/* ------------------------------------------------------------------------ */
/*  1. KONFIGURÁCIÓ                                                          */
/* ------------------------------------------------------------------------ */

/** Alapértékek – mindegyik felülírható azonos nevű Script Property-vel. */
const DEFAULTS = {
  // Gemini
  GEMINI_MODEL: 'gemini-2.5-flash',
  // Ha a fő modell 404-et ad (kivezették), sorban ezeket próbálja:
  GEMINI_FALLBACK_MODELS: 'gemini-3.5-flash,gemini-flash-latest',
  GEMINI_MAX_RETRIES: '3',

  // Gmail
  GMAIL_QUERY:
    'newer_than:21d -in:spam -in:trash ' +
    '(rendelés OR rendelésed OR megrendelés OR csomag OR csomagod OR szállítás OR ' +
    'kiszállítás OR futár OR automata OR átvétel OR átvehető OR nyitókód OR ' +
    'order OR shipped OR parcel OR delivery OR tracking OR ' +
    'foxpost OR packeta OR zásilkovna OR gls OR dpd OR posta OR "express one" OR ' +
    'emag OR alza OR vinted OR temu OR shein OR aliexpress OR amazon)',
  BATCH_SIZE: '15',            // max. ennyi ÚJ levelet dolgoz fel futásonként
  MAX_THREADS_SCAN: '60',      // ennyi szálat néz át a keresésből
  PROCESSED_LABEL: 'Csomagkoveto/Feldolgozva',
  MARK_AS_READ: 'false',       // 'true' → feldolgozás után olvasottnak jelöli
  ACCOUNT_TAG: '',             // pl. 'dorka-gmail' – több fióknál a forrás jelölése

  // Tárolás
  SHEET_NAME: 'Rendelesek',
  LOG_SHEET_NAME: 'Feldolgozott',
  FILES_SHEET_NAME: 'JegyFajlok',
  MAX_PDFS: '30',               // ennyi PDF-mellékletet küld egy levélből a Gemininek (csoportos jegyvásárlás!)
  QR_FOLDER_NAME: 'Csomagkoveto_QR',
  QR_INLINE_MAX_CHARS: '45000', // e fölött a QR-kép Drive-ba kerül (cella limit: 50 000)

  // Futás
  MAX_RUNTIME_MS: '270000',     // 4,5 perc – a 6 perces limit előtt leáll
  MAX_BODY_CHARS: '14000'       // ennyi karakter levéltörzs megy a Gemininek
};

/** Kötelező oszlopok sorrendje (a 1–12. a specifikáció szerinti). */
const HEADERS = [
  'RendelesID',          // 1
  'Webshop',             // 2
  'Termek',              // 3
  'Statusz',             // 4  Megrendelve | Úton van | Átvehető | Átvéve
  'Erkezes',             // 5
  'Helyszin',            // 6  Házhozszállítás | Csomagautomata | Átvételi pont
  'Cim',                 // 7
  'Nyitokod',            // 8
  'QR_Adat',             // 9  szöveg, data:image/... vagy drive:<fileId>
  'Atveve_Pipalva',      // 10 TRUE / FALSE
  'UtolsoFrissites',     // 11
  'ForrasEmailSubject',  // 12
  // --- bővítések ---
  'Csomagszam',          // 13 futár csomagszáma (tracking) – illesztéshez
  'Futar',               // 14 futárszolgálat neve
  'AtvetelHatarido',     // 15 meddig vehető át
  'KeziModositas',       // 16 TRUE, ha a felhasználó kézzel állított státuszt
  'ElozoStatusz',        // 17 kézi pipa visszavonásához
  'ForrasFiok',          // 18 melyik fiókból / címre jött
  'ThreadIDs',           // 19 Gmail szál-azonosítók (vesszővel)
  'Letrehozva',          // 20
  // --- jegyek ---
  'Kategoria',           // 21 Csomag | Utazás | Esemény
  'JegyTipus',           // 22 Vonat, Repülő, Busz, Színház, Koncert…
  'Kezdes',              // 23 indulás / kezdés (ÉÉÉÉ-HH-NN ÓÓ:PP)
  'Vege',                // 24 érkezés / befejezés
  'Honnan',              // 25 indulási hely (utazás)
  'Hova',                // 26 célállomás / helyszín
  'Ules'                 // 27 ülés, kocsi, szektor, kapu
];

const STATUSES = ['Megrendelve', 'Úton van', 'Átvehető', 'Átvéve'];
const CATEGORIES = ['Csomag', 'Utazás', 'Esemény'];
const TICKET_TYPES = ['Vonat', 'Repülő', 'Busz', 'Hajó', 'Színház', 'Koncert', 'Mozi', 'Sport', 'Fesztivál', 'Múzeum', 'Egyéb'];
const TICKET_STATUS = 'Jegy';
const STATUS_RANK = { 'Megrendelve': 1, 'Úton van': 2, 'Átvehető': 3, 'Átvéve': 4 };
const DELIVERY_TYPES = ['Házhozszállítás', 'Csomagautomata', 'Átvételi pont'];

function cfg_(key) {
  const v = PropertiesService.getScriptProperties().getProperty(key);
  return (v !== null && v !== '') ? v : (DEFAULTS[key] !== undefined ? DEFAULTS[key] : '');
}
function cfgInt_(key) { return parseInt(cfg_(key), 10) || parseInt(DEFAULTS[key], 10) || 0; }
function cfgBool_(key) { return String(cfg_(key)).toLowerCase() === 'true'; }

/* ------------------------------------------------------------------------ */
/*  2. TELEPÍTÉS / SEGÉDFÜGGVÉNYEK                                           */
/* ------------------------------------------------------------------------ */

/**
 * Első futtatás. Kézzel indítsd a szerkesztőből: setup
 *  - létrehozza/ellenőrzi a lapokat és fejléceket
 *  - elmenti a táblázat azonosítóját (SPREADSHEET_ID)
 *  - létrehozza a Gmail címkét
 *  - generál API_TOKEN-t, ha nincs
 *  - beállítja az időzítőt
 */
function setup() {
  const props = PropertiesService.getScriptProperties();

  // Táblázat: kötött szkriptnél az aktívat használjuk, különben SPREADSHEET_ID.
  let ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { /* önálló szkript */ }
  if (ss) {
    props.setProperty('SPREADSHEET_ID', ss.getId());
  } else if (!props.getProperty('SPREADSHEET_ID')) {
    ss = SpreadsheetApp.create('Csomagkövető adatbázis');
    props.setProperty('SPREADSHEET_ID', ss.getId());
    Logger.log('Új táblázat létrehozva: ' + ss.getUrl());
  }
  getOrdersSheet_();
  getLogSheet_();

  getOrCreateLabel_();

  if (!props.getProperty('API_TOKEN')) {
    props.setProperty('API_TOKEN', generateToken_());
  }
  if (!props.getProperty('GEMINI_API_KEY')) {
    Logger.log('⚠️  Hiányzik a GEMINI_API_KEY Script Property! Add meg: Projektbeállítások → Szkripttulajdonságok.');
  }

  createTimeDrivenTrigger();

  Logger.log('✅ Setup kész.');
  Logger.log('Táblázat: ' + getSpreadsheet_().getUrl());
  Logger.log('API_TOKEN (ezt add meg a mobil appban): ' + props.getProperty('API_TOKEN'));
}

/** Időzítő létrehozása (régi, azonos nevű triggereket törli). Perc: 1,5,10,15,30. */
function createTimeDrivenTrigger(minutes) {
  const every = [1, 5, 10, 15, 30].indexOf(Number(minutes)) >= 0 ? Number(minutes) : 10;
  deleteTriggers_();
  ScriptApp.newTrigger('processNewEmails').timeBased().everyMinutes(every).create();
  Logger.log('⏱️  Időzítő beállítva: processNewEmails ' + every + ' percenként.');
}

/** Időzítők törlése (pl. a rendszer szüneteltetéséhez). */
function deleteTriggers_() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'processNewEmails') ScriptApp.deleteTrigger(t);
  });
}
function removeTriggers() { deleteTriggers_(); Logger.log('Időzítők törölve.'); }

/** Új API_TOKEN generálása (a régi PWA-beállítás ezután érvénytelen). */
function rotateApiToken() {
  const t = generateToken_();
  PropertiesService.getScriptProperties().setProperty('API_TOKEN', t);
  Logger.log('Új API_TOKEN: ' + t);
}

/** Aktuális beállítások kiírása (a kulcsot maszkolva). */
function showConfig() {
  const p = PropertiesService.getScriptProperties().getProperties();
  Object.keys(DEFAULTS).forEach(function (k) { Logger.log(k + ' = ' + cfg_(k)); });
  Logger.log('SPREADSHEET_ID = ' + (p.SPREADSHEET_ID || '(nincs)'));
  Logger.log('GEMINI_API_KEY = ' + (p.GEMINI_API_KEY ? '••••' + p.GEMINI_API_KEY.slice(-4) : '(HIÁNYZIK)'));
  Logger.log('API_TOKEN = ' + (p.API_TOKEN ? '••••' + p.API_TOKEN.slice(-4) : '(nincs – futtasd a setup-ot)'));
  Logger.log('GEMINI_ACTIVE_MODEL = ' + (p.GEMINI_ACTIVE_MODEL || '(még nem volt hívás)'));
}

/** Feldolgozási napló ürítése → a GMAIL_QUERY ablakában lévő leveleket újra feldolgozza. */
function resetProcessedLog() {
  const sh = getLogSheet_();
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).clearContent();
  CacheService.getScriptCache().remove('processed_ids');
  Logger.log('Feldolgozási napló törölve.');
}

function generateToken_() {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,
    Utilities.getUuid() + ':' + Date.now() + ':' + Math.random());
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '').slice(0, 32);
}

/* ------------------------------------------------------------------------ */
/*  3. TÁBLÁZAT-HOZZÁFÉRÉS                                                    */
/* ------------------------------------------------------------------------ */

function getSpreadsheet_() {
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Nincs SPREADSHEET_ID. Futtasd a setup() függvényt.');
  return ss;
}

function getOrdersSheet_() {
  const ss = getSpreadsheet_();
  let sh = ss.getSheetByName(cfg_('SHEET_NAME'));
  if (!sh) sh = ss.insertSheet(cfg_('SHEET_NAME'));
  ensureHeaders_(sh, HEADERS);
  return sh;
}

const FILE_HEADERS = ['RendelesID', 'Utas', 'Leiras', 'FileId', 'FajlNev', 'MessageID', 'Letrehozva', 'Fajta', 'Irany'];
const TICKET_KINDS = ['Menetjegy', 'Helyjegy', 'Beszállókártya', 'Belépőjegy', 'Egyéb'];
const TICKET_DIRS = ['Oda', 'Vissza', 'Oda-vissza'];

function getFilesSheet_() {
  const ss = getSpreadsheet_();
  let sh = ss.getSheetByName(cfg_('FILES_SHEET_NAME'));
  if (!sh) sh = ss.insertSheet(cfg_('FILES_SHEET_NAME'));
  ensureHeaders_(sh, FILE_HEADERS);
  return sh;
}

/** { RendelesID: [ {passenger, desc, fileId, name} ] } */
function readTicketFiles_() {
  const sh = getFilesSheet_();
  const map = headerMap_(sh);
  const out = {};
  const last = sh.getLastRow();
  if (last < 2) return out;
  sh.getRange(2, 1, last - 1, sh.getLastColumn()).getValues().forEach(function (v) {
    const id = String(v[map.RendelesID] || '');
    if (!id || !v[map.FileId]) return;
    (out[id] = out[id] || []).push({
      passenger: String(v[map.Utas] || ''),
      desc: String(v[map.Leiras] || ''),
      fileId: String(v[map.FileId]),
      name: String(v[map.FajlNev] || ''),
      kind: map.Fajta !== undefined ? String(v[map.Fajta] || '') : '',
      dir: map.Irany !== undefined ? String(v[map.Irany] || '') : ''
    });
  });
  return out;
}

function getLogSheet_() {
  const ss = getSpreadsheet_();
  let sh = ss.getSheetByName(cfg_('LOG_SHEET_NAME'));
  if (!sh) sh = ss.insertSheet(cfg_('LOG_SHEET_NAME'));
  ensureHeaders_(sh, ['MessageID', 'Idopont', 'Eredmeny', 'RendelesID', 'Targy', 'Fiok']);
  return sh;
}

/** Hiányzó fejléceket a végére fűzi – meglévő oszlopsorrendet nem bántja. */
function ensureHeaders_(sh, headers) {
  const lastCol = Math.max(sh.getLastColumn(), 1);
  const existing = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  const isEmpty = existing.every(function (h) { return h === ''; });
  if (isEmpty) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
    return;
  }
  const missing = headers.filter(function (h) { return existing.indexOf(h) < 0; });
  if (missing.length) {
    sh.getRange(1, existing.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
  }
}

/** { 'RendelesID': 0, ... } – 0-alapú oszlopindexek fejléc szerint. */
function headerMap_(sh) {
  const row = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const map = {};
  row.forEach(function (h, i) { if (h !== '') map[String(h)] = i; });
  return map;
}

/** Sorok objektumként, _row = 1-alapú sorszám a lapon. */
function readOrders_(sh) {
  const map = headerMap_(sh);
  const last = sh.getLastRow();
  if (last < 2) return { map: map, rows: [] };
  const values = sh.getRange(2, 1, last - 1, sh.getLastColumn()).getValues();
  const rows = values.map(function (v, idx) {
    const o = { _row: idx + 2 };
    Object.keys(map).forEach(function (h) { o[h] = v[map[h]]; });
    return o;
  });
  return { map: map, rows: rows };
}

function writeOrderRow_(sh, map, rowNum, obj) {
  const width = sh.getLastColumn();
  const arr = new Array(width).fill('');
  Object.keys(map).forEach(function (h) {
    if (obj[h] !== undefined && obj[h] !== null) arr[map[h]] = obj[h];
  });
  sh.getRange(rowNum, 1, 1, width).setValues([arr]);
}

/* ------------------------------------------------------------------------ */
/*  4. FELDOLGOZÁSI NAPLÓ (üzenet-szintű duplikáció-védelem)                 */
/* ------------------------------------------------------------------------ */

function loadProcessedIds_() {
  const sh = getLogSheet_();
  const last = sh.getLastRow();
  const set = {};
  if (last >= 2) {
    sh.getRange(2, 1, last - 1, 1).getValues().forEach(function (r) { if (r[0]) set[String(r[0])] = true; });
  }
  return set;
}

function logProcessed_(entries) {
  if (!entries.length) return;
  const sh = getLogSheet_();
  sh.getRange(sh.getLastRow() + 1, 1, entries.length, entries[0].length).setValues(entries);
}

/** A napló 5000 sor fölött a legrégebbieket törli (a keresési ablaknál régebbiek feleslegesek). */
function trimLog_() {
  const sh = getLogSheet_();
  const max = 5000;
  const last = sh.getLastRow();
  if (last - 1 > max) sh.deleteRows(2, last - 1 - max);
}

/* ------------------------------------------------------------------------ */
/*  5. GMAIL-FELDOLGOZÁS                                                     */
/* ------------------------------------------------------------------------ */

function getOrCreateLabel_() {
  const name = cfg_('PROCESSED_LABEL');
  return GmailApp.getUserLabelByName(name) || GmailApp.createLabel(name);
}

/**
 * Fő feldolgozó – ezt hívja az időzítő.
 * A címke csak vizuális jelzés; a valódi „már feldolgozva” állapot üzenet-szinten
 * a Feldolgozott lapon van, mert a Gmail-címke szálra vonatkozik, és egy szálba
 * később új (pl. „átvehető”) levél is érkezhet.
 */
/** Igaz, ha ez a futás már birtokolja a szkriptzárat (a LockService nem újrabelépő). */
let HOLDS_SCRIPT_LOCK_ = false;

function processNewEmails() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) { Logger.log('Másik futás folyamatban – kihagyva.'); return; }
  HOLDS_SCRIPT_LOCK_ = true;

  const started = Date.now();
  const maxRuntime = cfgInt_('MAX_RUNTIME_MS');
  const batchSize = cfgInt_('BATCH_SIZE');
  const stats = { scanned: 0, processed: 0, orders: 0, skipped: 0, errors: 0 };

  try {
    if (!PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY')) {
      throw new Error('Hiányzik a GEMINI_API_KEY Script Property.');
    }
    const processed = loadProcessedIds_();
    const label = getOrCreateLabel_();
    const markRead = cfgBool_('MARK_AS_READ');
    const threads = GmailApp.search(cfg_('GMAIL_QUERY'), 0, cfgInt_('MAX_THREADS_SCAN'));

    // Időrendben (régi → új) dolgozzuk fel, hogy az állapotok jó sorrendben frissüljenek.
    const queue = [];
    threads.forEach(function (th) {
      th.getMessages().forEach(function (m) {
        stats.scanned++;
        if (!processed[m.getId()]) queue.push({ thread: th, msg: m });
      });
    });
    queue.sort(function (a, b) { return a.msg.getDate() - b.msg.getDate(); });

    const logEntries = [];
    const touchedThreads = {};

    for (let i = 0; i < queue.length && stats.processed < batchSize; i++) {
      if (Date.now() - started > maxRuntime) { Logger.log('Időkorlát közel – folytatás a következő futásban.'); break; }
      const item = queue[i];
      const m = item.msg;
      try {
        const result = processMessage_(m, item.thread);
        stats.processed++;
        if (result.isOrder) stats.orders++; else stats.skipped++;
        logEntries.push([m.getId(), new Date(), result.isOrder ? result.action : 'nem rendelés',
          result.orderId || '', truncate_(m.getSubject(), 200), accountTag_(m)]);
        touchedThreads[item.thread.getId()] = item.thread;
        if (markRead && m.isUnread()) m.markRead();
      } catch (err) {
        stats.errors++;
        const msg = String(err && err.message || err);
        Logger.log('Hiba (' + m.getSubject() + '): ' + msg);
        if (err && err.rateLimited) { Logger.log('Rate limit – a többi levél a következő futásban.'); break; }
        if (err && err.permanent) {
          // Végleges hiba (pl. hibás kérés) – naplózzuk, hogy ne ragadjon be örökre.
          logEntries.push([m.getId(), new Date(), 'HIBA: ' + truncate_(msg, 150), '', truncate_(m.getSubject(), 200), accountTag_(m)]);
        }
        // Átmeneti hibánál NEM naplózzuk → következő futáskor újrapróbálja.
      }
    }

    logProcessed_(logEntries);
    Object.keys(touchedThreads).forEach(function (id) {
      try { touchedThreads[id].addLabel(label); } catch (e) { /* nem kritikus */ }
    });
    trimLog_();
  } finally {
    HOLDS_SCRIPT_LOCK_ = false;
    lock.releaseLock();
    Logger.log('Kész: ' + JSON.stringify(stats) + ' (' + Math.round((Date.now() - started) / 1000) + ' mp)');
  }
  return stats;
}

function accountTag_(msg) {
  const tag = cfg_('ACCOUNT_TAG');
  if (tag) return tag;
  // Továbbított levélnél a "To" / "Delivered-To" mutatja az eredeti fiókot.
  try {
    const dt = msg.getHeader('Delivered-To') || msg.getTo() || '';
    return truncate_(dt, 120);
  } catch (e) { return ''; }
}

/** Egy levél teljes feldolgozása: kinyerés → (QR mentés) → upsert. */
function processMessage_(msg, thread) {
  const subject = msg.getSubject() || '';
  const from = msg.getFrom() || '';
  const date = msg.getDate();
  const body = extractBodyText_(msg);
  const images = collectImageCandidates_(msg);
  const pdfs = collectPdfCandidates_(msg);

  const ai = callGemini_(subject, from, date, body, images, pdfs);
  if (!ai || ai.is_order_related !== true) {
    return { isOrder: false };
  }

  const order = normalizeAiResult_(ai, subject, thread.getId());

  // QR-kép kiválasztása és tárolása
  if (ai.qr_image_index !== null && ai.qr_image_index !== undefined) {
    const idx = Number(ai.qr_image_index);
    if (idx >= 0 && idx < images.length) {
      order.qrImage = storeQrImage_(images[idx].blob, order.orderId);
    }
  }

  order.account = accountTag_(msg);
  order.subject = subject;
  order.threadId = thread.getId();

  const res = updateOrInsertOrder(order);

  // Jegy-PDF-ek utasonként
  if (order.category !== 'Csomag' && pdfs.length) {
    const listed = Array.isArray(ai.ticket_files) ? ai.ticket_files : [];
    const used = {};
    listed.forEach(function (tf) {
      const i = Number(tf && tf.pdf_index);
      if (!(i >= 0 && i < pdfs.length) || used[i]) return;
      used[i] = true;
      saveTicketFile_(res.orderId, pdfs[i], cleanStr_(tf.passenger, 80), cleanStr_(tf.description, 160), msg.getId(),
        cleanStr_(tf.kind, 30), cleanStr_(tf.direction, 20));
    });
    // Ha a Gemini nem sorolta be, de a fájlnév jegyre utal, akkor is mentjük
    pdfs.forEach(function (p, i) {
      if (!used[i] && /jegy|ticket|boarding|besz[aá]ll|pass/i.test(p.name)) saveTicketFile_(res.orderId, p, '', '', msg.getId());
    });
  }
  return { isOrder: true, action: res.action, orderId: res.orderId };
}

/** Szöveges törzs: plain body, vagy HTML → szöveg. Linkek URL-jét megtartja (kódokhoz hasznos). */
function extractBodyText_(msg) {
  let text = '';
  try { text = msg.getPlainBody() || ''; } catch (e) { text = ''; }
  if (text.replace(/\s/g, '').length < 40) {
    text = htmlToText_(msg.getBody() || '');
  }
  text = text.replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  return truncate_(text, cfgInt_('MAX_BODY_CHARS'));
}

function htmlToText_(html) {
  return String(html)
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, ' $2 ($1) ')
    .replace(/<(br|\/p|\/div|\/tr|\/h\d|\/li)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;/gi, "'");
}

/**
 * QR-gyanús képek összegyűjtése:
 *  1) csatolmányok + inline képek (cid:)
 *  2) HTML-be ágyazott data:image/... képek
 *  3) külső <img>, amelynek src/alt-ja QR-ra/kódra utal (letöltéssel)
 * Max. 4 kép megy a Gemininek; a QR-ra utaló nevűek előre kerülnek.
 */
function collectImageCandidates_(msg) {
  const out = [];
  const QR_HINT = /qr|kod|code|pickup|atvetel|barcode|label/i;
  const okMime = /^image\/(png|jpe?g|gif|webp)$/i;
  const MIN = 300, MAX = 3 * 1024 * 1024;

  try {
    const atts = msg.getAttachments({ includeInlineImages: true, includeAttachments: true });
    atts.forEach(function (a) {
      const ct = (a.getContentType() || '').toLowerCase();
      const size = a.getSize();
      if (okMime.test(ct) && size >= MIN && size <= MAX) {
        out.push({ blob: a.copyBlob(), name: a.getName() || 'csatolmany', hint: QR_HINT.test(a.getName() || '') });
      }
    });
  } catch (e) { Logger.log('Csatolmány-olvasási hiba: ' + e); }

  let html = '';
  try { html = msg.getBody() || ''; } catch (e) { html = ''; }

  // data: URI képek
  const dataRe = /<img[^>]+src=["']data:(image\/(?:png|jpe?g|gif|webp));base64,([^"']+)["'][^>]*>/gi;
  let m;
  while ((m = dataRe.exec(html)) && out.length < 8) {
    try {
      const bytes = Utilities.base64Decode(m[2].replace(/\s/g, ''));
      if (bytes.length >= MIN && bytes.length <= MAX) {
        out.push({ blob: Utilities.newBlob(bytes, m[1], 'beagyazott'), name: 'beagyazott', hint: QR_HINT.test(m[0]) });
      }
    } catch (e) { /* hibás base64 – kihagyjuk */ }
  }

  // Külső képek QR-utalással (pl. https://.../qr?code=...)
  const imgRe = /<img[^>]+>/gi;
  let fetched = 0;
  while ((m = imgRe.exec(html)) && fetched < 2) {
    const tag = m[0];
    const srcM = tag.match(/src=["'](https?:\/\/[^"']+)["']/i);
    if (!srcM) continue;
    const src = srcM[1].replace(/&amp;/g, '&');
    if (!/qr/i.test(src) && !/alt=["'][^"']*qr/i.test(tag)) continue;
    try {
      const resp = UrlFetchApp.fetch(src, { muteHttpExceptions: true, followRedirects: true });
      const blob = resp.getBlob();
      const ct = (blob.getContentType() || '').toLowerCase();
      const len = blob.getBytes().length;
      if (resp.getResponseCode() === 200 && okMime.test(ct) && len >= MIN && len <= MAX) {
        out.push({ blob: blob, name: 'kulso-qr', hint: true });
        fetched++;
      }
    } catch (e) { /* nem kritikus */ }
  }

  out.sort(function (a, b) { return (b.hint ? 1 : 0) - (a.hint ? 1 : 0); });
  return out.slice(0, 4);
}

/**
 * PDF-mellékletek (pl. MÁV/repülő/színházjegy). A számlát, szerződési feltételeket kihagyja.
 */
function collectPdfCandidates_(msg) {
  const SKIP = /sz[aá]ml|invoice|receipt|nyugta|bizonylat|felt[eé]tel|terms|[aá]szf|kivonat|szerz[oő]d|igazol[aá]s|policy|adatv[eé]delem/i;
  const out = [];
  try {
    msg.getAttachments({ includeInlineImages: false, includeAttachments: true }).forEach(function (a) {
      const ct = (a.getContentType() || '').toLowerCase();
      const name = a.getName() || '';
      if ((ct === 'application/pdf' || /\.pdf$/i.test(name)) && !SKIP.test(name) && a.getSize() <= 4 * 1024 * 1024) {
        out.push({ blob: a.copyBlob().setContentType('application/pdf'), name: name });
      }
    });
  } catch (e) { Logger.log('PDF-olvasási hiba: ' + e); }
  return out.slice(0, cfgInt_('MAX_PDFS'));
}

/** Utasnév a fájlnévből, ha a Gemini nem adott: "JEGY-Pribek_Gabriella-0722.pdf" → "Pribek Gabriella". */
function passengerFromFilename_(name) {
  const m = String(name).replace(/\.pdf$/i, '').replace(/^(jegy|ticket|e-?ticket|boarding[-_ ]?pass)[-_ ]*/i, '')
    .replace(/[-_ ]*\d{5,}$/, '').replace(/[_-]+/g, ' ').trim();
  return m || name;
}

/** Jegy-PDF mentése a privát Drive-mappába + sor a JegyFajlok lapon (duplikáció nélkül). */
function saveTicketFile_(orderId, pdf, passenger, desc, messageId, kind, dir) {
  kind = TICKET_KINDS.indexOf(kind) >= 0 ? kind : '';
  dir = TICKET_DIRS.indexOf(dir) >= 0 ? dir : '';
  const sh = getFilesSheet_();
  const map = headerMap_(sh);
  const last = sh.getLastRow();
  if (last >= 2) {
    const rows = sh.getRange(2, 1, last - 1, sh.getLastColumn()).getValues();
    for (let i = 0; i < rows.length; i++) {
      // ugyanaz a jegyfájl (pl. az eredeti levélben és a továbbított példányban is) csak egyszer kerül be
      if (String(rows[i][map.FajlNev]) === pdf.name &&
          (String(rows[i][map.MessageID]) === messageId || String(rows[i][map.RendelesID]) === String(orderId))) {
        // már mentve – csak a leírást/nevet frissítjük, ha most jobb jött
        if (passenger) sh.getRange(i + 2, map.Utas + 1).setValue(passenger);
        if (desc) sh.getRange(i + 2, map.Leiras + 1).setValue(desc);
        if (kind) sh.getRange(i + 2, map.Fajta + 1).setValue(kind);
        if (dir) sh.getRange(i + 2, map.Irany + 1).setValue(dir);
        if (String(rows[i][map.RendelesID]) !== String(orderId)) sh.getRange(i + 2, map.RendelesID + 1).setNumberFormat('@').setValue(orderId);
        return;
      }
    }
  }
  const file = getQrFolder_().createFile(pdf.blob.setName(pdf.name));
  const row = new Array(sh.getLastColumn()).fill('');
  row[map.RendelesID] = orderId;
  row[map.Utas] = passenger || passengerFromFilename_(pdf.name);
  row[map.Leiras] = desc || '';
  row[map.FileId] = file.getId();
  row[map.FajlNev] = pdf.name;
  row[map.MessageID] = messageId;
  row[map.Letrehozva] = new Date();
  row[map.Fajta] = kind;
  row[map.Irany] = dir;
  const r = sh.getLastRow() + 1;
  sh.getRange(r, map.RendelesID + 1).setNumberFormat('@');
  sh.getRange(r, 1, 1, row.length).setValues([row]);
}

/** QR-kép tárolása: kicsi → data URL a cellában; nagy → privát Drive mappa. */
function storeQrImage_(blob, orderId) {
  const mime = blob.getContentType() || 'image/png';
  const b64 = Utilities.base64Encode(blob.getBytes());
  const dataUrl = 'data:' + mime + ';base64,' + b64;
  if (dataUrl.length <= cfgInt_('QR_INLINE_MAX_CHARS')) return dataUrl;

  const folder = getQrFolder_();
  const file = folder.createFile(blob.setName('qr_' + String(orderId).replace(/[^\w.-]/g, '_') + '_' + Date.now()));
  return 'drive:' + file.getId(); // privát marad; a doGet szolgálja ki tokennel
}

function getQrFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('QR_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* törölték – újat csinálunk */ } }
  const f = DriveApp.createFolder(cfg_('QR_FOLDER_NAME'));
  props.setProperty('QR_FOLDER_ID', f.getId());
  return f;
}

/* ------------------------------------------------------------------------ */
/*  6. GEMINI API                                                            */
/* ------------------------------------------------------------------------ */

/** Szigorú válaszséma (OpenAPI-részhalmaz, amit a Gemini responseSchema elfogad). */
function geminiSchema_() {
  const nStr = { type: 'STRING', nullable: true };
  return {
    type: 'OBJECT',
    properties: {
      is_order_related: { type: 'BOOLEAN' },
      category: { type: 'STRING', enum: ['Csomag', 'Utazás', 'Esemény'] },
      ticket_type: { type: 'STRING', enum: ['Vonat', 'Repülő', 'Busz', 'Hajó', 'Színház', 'Koncert', 'Mozi', 'Sport', 'Fesztivál', 'Múzeum', 'Egyéb', 'Nincs'] },
      start_datetime: nStr,
      end_datetime: nStr,
      origin: nStr,
      destination: nStr,
      seat_info: nStr,
      order_id: nStr,
      tracking_number: nStr,
      webshop: nStr,
      carrier: nStr,
      item_summary: nStr,
      status: { type: 'STRING', enum: ['Megrendelve', 'Úton van', 'Átvehető', 'Átvéve', 'Ismeretlen'] },
      delivery_date: nStr,
      pickup_deadline: nStr,
      delivery_type: { type: 'STRING', enum: ['Házhozszállítás', 'Csomagautomata', 'Átvételi pont', 'Ismeretlen'] },
      address: nStr,
      pickup_code: nStr,
      has_qr: { type: 'BOOLEAN' },
      qr_data: nStr,
      qr_image_index: { type: 'INTEGER', nullable: true },
      ticket_files: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            pdf_index: { type: 'INTEGER' },
            passenger: { type: 'STRING' },
            kind: { type: 'STRING', enum: ['Menetjegy', 'Helyjegy', 'Beszállókártya', 'Belépőjegy', 'Egyéb'] },
            direction: { type: 'STRING', enum: ['Oda', 'Vissza', 'Oda-vissza', 'Nincs'] },
            description: { type: 'STRING' }
          },
          required: ['pdf_index']
        }
      },
      confidence: { type: 'NUMBER' }
    },
    required: ['is_order_related', 'category', 'status', 'delivery_type', 'has_qr'],
    propertyOrdering: ['is_order_related', 'category', 'ticket_type', 'start_datetime', 'end_datetime',
      'origin', 'destination', 'seat_info', 'order_id', 'tracking_number', 'webshop', 'carrier',
      'item_summary', 'status', 'delivery_date', 'pickup_deadline', 'delivery_type', 'address',
      'pickup_code', 'has_qr', 'qr_data', 'qr_image_index', 'ticket_files', 'confidence']
  };
}

function buildPrompt_(subject, from, date, body, images, pdfs) {
  const imgList = images.length
    ? images.map(function (im, i) { return '  [' + i + '] ' + im.name + (im.hint ? ' (QR-gyanús név)' : ''); }).join('\n')
    : '  (nincs kép)';
  const pdfList = pdfs && pdfs.length
    ? pdfs.map(function (p, i) { return '  [' + i + '] ' + p.name; }).join('\n')
    : '  (nincs PDF)';
  return [
    'Te egy magyar nyelvű e-mail-elemző vagy. Feladatod: egy webshop-, futár- vagy jegyvásárlási levélből',
    'kinyerni az adatokat, KIZÁRÓLAG a megadott JSON-sémában.',
    '',
    'Szabályok:',
    '- is_order_related=true, ha a levél konkrét rendelésről, csomagról VAGY megvásárolt jegyről szól.',
    '  false: hírlevél, reklám, kupon, kosárelhagyás, értékelés-kérés, marketing, jelszóváltás stb.',
    '- category:',
    '  * Csomag: fizikai termék, amit kiszállítanak vagy átvesznek (webshop, Vinted, futárértesítő).',
    '  * Utazás: vonat-, busz-, repülő-, hajójegy, beszállókártya, helyjegy (pl. MÁV, Volánbusz, FlixBus,',
    '    Wizz Air, Ryanair, ÖBB). Szállásfoglalás is ide tartozik (ticket_type: Egyéb).',
    '  * Esemény: színház, koncert, mozi, sport, fesztivál, múzeum, kiállítás jegye (pl. Jegymester,',
    '    Eventim, Interticket, Cinema City).',
    '  Ha a jegyet postán/futárral küldik ki fizikai formában, akkor is Utazás/Esemény a kategória.',
    '- ticket_type: jegynél a fajtája; csomagnál "Nincs".',
    '- start_datetime: jegynél az ELSŐ járat tényleges indulása / az esemény kezdése helyi idővel',
    '  "ÉÉÉÉ-HH-NN ÓÓ:PP" formában. NE a jegy érvényességének kezdetét (pl. "00:00") add meg, hanem a',
    '  menetrend szerinti indulást (pl. "06:50 Budapest-Kelenföld" → 06:50). Ha nincs időpont, csak dátum.',
    '  end_datetime: oda-vissza útnál a VISSZAÚT érkezése, egyébként az érkezés/befejezés. Csomagnál null.',
    '- origin: utazásnál az indulási állomás/repülőtér. destination: utazásnál a célállomás, eseménynél',
    '  a helyszín neve és címe (térképes kereséshez). Csomagnál mindkettő null.',
    '- seat_info: kocsi/ülés/szektor/sor/kapu/terminál, röviden (pl. "21. kocsi, 45. ülés"). Ha nincs, null.',
    '- Jegynél: order_id = foglalási szám / jegyazonosító; item_summary = rövid leírás',
    '  (pl. "Budapest-Kelenföld → Wien Hbf, 2 fő" vagy "Hamlet – Vígszínház"); status = "Ismeretlen";',
    '  delivery_type = "Ismeretlen"; webshop = az eladó (pl. MÁV, Wizz Air, Jegymester).',
    '  A jegyen lévő QR-/vonalkód képét jelöld qr_image_index-szel, a PDF jegyet nem kell.',
    '- Továbbított ("Fwd:") levélnél az eredeti, továbbított tartalmat elemezd.',
    '- order_id: a webshop rendelésszáma. tracking_number: a futár csomagszáma/követőszáma. Ha csak',
    '  az egyik van, a másik legyen null. Soha ne találj ki azonosítót.',
    '- webshop: a kereskedő neve (pl. eMAG, Alza, Vinted, Temu). carrier: a futár (Foxpost, Packeta,',
    '  GLS, DPD, Magyar Posta, Express One, Sameday, Easybox stb.). Ha a levél csak futártól jön és a',
    '  feladó/webshop neve szerepel benne, azt írd a webshophoz; ha nem, a webshop legyen a futár neve.',
    '- item_summary: rövid magyar összefoglaló a termék(ek)ről, max. 80 karakter (pl. "Bluetooth fejhallgató + tok").',
    '- status leképezés:',
    '  * Megrendelve: rendelés visszaigazolva, fizetve, feldolgozás alatt, csomagolás',
    '  * Úton van: feladva, átadva a futárnak, szállítás alatt, kiszállítás ma',
    '  * Átvehető: automatába/átvételi pontra érkezett, átvehető, nyitókód/PIN kiküldve',
    '  * Átvéve: kézbesítve, átvetted, sikeres átvétel, kiszállítva és aláírva',
    '  * Ismeretlen: rendeléshez kapcsolódik, de az állapot nem állapítható meg',
    '- delivery_date: várható érkezés vagy időablak, lehetőleg "ÉÉÉÉ-HH-NN" vagy "ÉÉÉÉ-HH-NN ÓÓ:PP–ÓÓ:PP".',
    '  A levél dátuma: ' + Utilities.formatDate(date, 'Europe/Budapest', 'yyyy-MM-dd HH:mm') +
    ' – a relatív kifejezéseket ("holnap", "kedden") ehhez képest számold.',
    '- pickup_deadline: meddig vehető át (ha szerepel), ugyanilyen formátumban.',
    '- delivery_type: Csomagautomata (Foxpost/Packeta Z-Box/Easybox/AlzaBox/MPL automata stb.),',
    '  Átvételi pont (bolt, PostaPont, Packeta pont, posta), Házhozszállítás (futár a címre).',
    '- address: térképes kereséshez alkalmas szöveg. Automatánál: szolgáltató + automata neve + cím',
    '  (pl. "Foxpost Budapest Allee automata, Október huszonharmadika u. 8-10, 1117 Budapest").',
    '  Házhozszállításnál a szállítási cím, ha szerepel. Ha nincs, null.',
    '- pickup_code: nyitókód / PIN / átvételi kód pontosan, ahogy a levélben áll (szóközök nélkül, ha egy kód).',
    '- has_qr: true, ha a levél QR-kódot tartalmaz vagy említ az átvételhez.',
    '- qr_data: ha a QR-kód TARTALMA a szövegben olvasható (pl. "QR-kód tartalma: ABC123"), vagy ha',
    '  a képen lévő QR-kódot biztosan ki tudod olvasni, ide írd. Bizonytalanság esetén null.',
    '- qr_image_index: a csatolt képek közül annak indexe, amelyik az ÁTVÉTELHEZ szükséges QR-kód',
    '  (nem logó, nem termékkép, nem bannerkép). Ha egyik sem, null.',
    '- ticket_files: jegynél MINDEN olyan csatolt PDF, ami utazásra/belépésre jogosító jegy (menetjegy,',
    '  helyjegy, beszállókártya, belépőjegy) – csoportos vásárlásnál akár 20+ is lehet, mindet sorold fel.',
    '  pdf_index = a PDF sorszáma az alábbi listában; passenger = az utas teljes neve ékezetekkel, ahogy a',
    '  jegyen/levélben áll (a fájlnév ékezet nélküli, azt javítsd); kind = Menetjegy / Helyjegy /',
    '  Beszállókártya / Belépőjegy / Egyéb; direction = Oda (a kiutazás járata), Vissza (a hazaút járata),',
    '  Oda-vissza (mindkettőre érvényes) vagy Nincs. Ha két egyforma "egy útra" menetjegy van egy utasnak',
    '  oda-vissza útnál, az egyik Oda, a másik Vissza (a PDF-ek sorrendje szerint az első az Oda).',
    '  description = rövid magyar leírás, pl. "Budapest-Kelenföld → Wien Hbf · 26. kocsi 53. hely".',
    '  Számla, igazolás, feltételek NEM jegy. Csomagnál üres lista.',
    '- confidence: 0–1 közötti szám, mennyire vagy biztos az adatokban.',
    '',
    'Csatolt képek (a képek a levél után, ebben a sorrendben jönnek):',
    imgList,
    '',
    'Csatolt PDF-ek (a képek után, ebben a sorrendben jönnek):',
    pdfList,
    '',
    '--- LEVÉL ---',
    'Feladó: ' + from,
    'Tárgy: ' + subject,
    '',
    body
  ].join('\n');
}

/**
 * Gemini hívás újrapróbálással, modell-tartalékkal és séma nélküli visszaeséssel.
 * Dob: Error (rateLimited=true 429-nél, permanent=true végleges 4xx-nél).
 */
function callGemini_(subject, from, date, body, images, pdfs) {
  pdfs = pdfs || [];
  const props = PropertiesService.getScriptProperties();
  const apiKey = props.getProperty('GEMINI_API_KEY');
  if (!apiKey) throw new Error('Hiányzik a GEMINI_API_KEY.');

  const parts = [{ text: buildPrompt_(subject, from, date, body, images, pdfs) }];
  images.forEach(function (im) {
    parts.push({ inline_data: { mime_type: im.blob.getContentType(), data: Utilities.base64Encode(im.blob.getBytes()) } });
  });
  pdfs.forEach(function (p) {
    parts.push({ inline_data: { mime_type: 'application/pdf', data: Utilities.base64Encode(p.blob.getBytes()) } });
  });

  // Modellsorrend: legutóbb működő → beállított → tartalékok
  const models = [];
  const pushUnique = function (m) { m = (m || '').trim(); if (m && models.indexOf(m) < 0) models.push(m); };
  pushUnique(props.getProperty('GEMINI_ACTIVE_MODEL'));
  pushUnique(cfg_('GEMINI_MODEL'));
  cfg_('GEMINI_FALLBACK_MODELS').split(',').forEach(pushUnique);

  let lastErr = null;
  for (let mi = 0; mi < models.length; mi++) {
    const model = models[mi];
    let useSchema = true;
    try {
      let res;
      try {
        res = geminiRequest_(model, apiKey, parts, useSchema);
      } catch (e) {
        // Ha a modell nem fogadja el a sémát (400 + schema), séma nélkül, csak JSON módban próbáljuk.
        if (e.status === 400 && /schema|responseSchema|response_schema/i.test(e.message)) {
          useSchema = false;
          res = geminiRequest_(model, apiKey, parts, useSchema);
        } else { throw e; }
      }
      if (props.getProperty('GEMINI_ACTIVE_MODEL') !== model) props.setProperty('GEMINI_ACTIVE_MODEL', model);
      return res;
    } catch (e) {
      lastErr = e;
      if (e.status === 404 || (e.status === 400 && /model/i.test(e.message) && /not found|not supported|no longer/i.test(e.message))) {
        Logger.log('Modell nem elérhető: ' + model + ' → következő próbálkozás.');
        if (props.getProperty('GEMINI_ACTIVE_MODEL') === model) props.deleteProperty('GEMINI_ACTIVE_MODEL');
        continue;
      }
      throw e; // nem modellhiba – nincs értelme másik modellel próbálni
    }
  }
  throw lastErr || new Error('Egyik Gemini modell sem érhető el.');
}

function geminiRequest_(model, apiKey, parts, useSchema) {
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
  const generationConfig = { temperature: 0, responseMimeType: 'application/json', maxOutputTokens: 8192 };
  if (useSchema) generationConfig.responseSchema = geminiSchema_();
  const payload = { contents: [{ role: 'user', parts: parts }], generationConfig: generationConfig };

  const maxRetries = cfgInt_('GEMINI_MAX_RETRIES');
  let attempt = 0;
  while (true) {
    attempt++;
    let resp;
    try {
      resp = UrlFetchApp.fetch(url, {
        method: 'post',
        contentType: 'application/json',
        headers: { 'x-goog-api-key': apiKey },
        payload: JSON.stringify(payload),
        muteHttpExceptions: true
      });
    } catch (netErr) {
      if (attempt <= maxRetries) { Utilities.sleep(backoffMs_(attempt)); continue; }
      const e = new Error('Hálózati hiba a Gemini felé: ' + netErr); e.status = 0; throw e;
    }

    const code = resp.getResponseCode();
    const text = resp.getContentText();

    if (code === 200) {
      const data = safeJsonParse_(text);
      const cand = data && data.candidates && data.candidates[0];
      if (!cand) {
        const reason = data && data.promptFeedback && data.promptFeedback.blockReason;
        const e = new Error('Üres Gemini válasz' + (reason ? ' (blokkolva: ' + reason + ')' : ''));
        e.permanent = true; throw e;
      }
      const out = (cand.content && cand.content.parts || []).map(function (p) { return p.text || ''; }).join('');
      const parsed = cleanAndParseJson_(out);
      if (!parsed) {
        if (attempt <= maxRetries) { Utilities.sleep(backoffMs_(attempt)); continue; }
        const e = new Error('Nem értelmezhető JSON a Gemini válaszban: ' + truncate_(out, 200)); e.permanent = true; throw e;
      }
      return parsed;
    }

    const errMsg = extractApiError_(text) || ('HTTP ' + code);
    if ((code === 429 || code >= 500) && attempt <= maxRetries) {
      Utilities.sleep(backoffMs_(attempt, code === 429));
      continue;
    }
    const e = new Error('Gemini hiba (' + model + ', ' + code + '): ' + errMsg);
    e.status = code;
    if (code === 429) e.rateLimited = true;
    if (code >= 400 && code < 500 && code !== 429 && code !== 404 && code !== 401 && code !== 403) e.permanent = true;
    throw e;
  }
}

function backoffMs_(attempt, rateLimited) {
  const base = rateLimited ? 4000 : 1500;
  return Math.min(base * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 500), 30000);
}

function extractApiError_(text) {
  const d = safeJsonParse_(text);
  return d && d.error && d.error.message ? d.error.message : truncate_(text, 300);
}

function safeJsonParse_(s) { try { return JSON.parse(s); } catch (e) { return null; } }

/** JSON tisztítás: ```json kerítés, BOM, szöveg a JSON körül, záró vesszők. */
function cleanAndParseJson_(raw) {
  if (!raw) return null;
  let s = String(raw).replace(/^﻿/, '').trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  let obj = safeJsonParse_(s);
  if (obj) return Array.isArray(obj) ? obj[0] : obj;
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start >= 0 && end > start) {
    let inner = s.slice(start, end + 1).replace(/,\s*([}\]])/g, '$1');
    obj = safeJsonParse_(inner);
    if (obj) return obj;
  }
  return null;
}

/* ------------------------------------------------------------------------ */
/*  7. NORMALIZÁLÁS ÉS UPSERT                                                */
/* ------------------------------------------------------------------------ */

function normalizeAiResult_(ai, subject, threadId) {
  const clean = function (v, max) {
    if (v === null || v === undefined) return '';
    const s = String(v).trim();
    if (!s || /^(null|n\/a|none|ismeretlen|-)$/i.test(s)) return '';
    return truncate_(s, max || 500);
  };
  const normId = function (v) { return clean(v, 80).replace(/^#/, '').replace(/\s+/g, ''); };

  const category = CATEGORIES.indexOf(ai.category) >= 0 ? ai.category : 'Csomag';
  const isTicket = category !== 'Csomag';
  let status = STATUSES.indexOf(ai.status) >= 0 ? ai.status : '';
  let dtype = DELIVERY_TYPES.indexOf(ai.delivery_type) >= 0 ? ai.delivery_type : '';
  const pickup = clean(ai.pickup_code, 60);
  if (!status && pickup && !isTicket) status = 'Átvehető';
  if (isTicket) { status = TICKET_STATUS; dtype = ''; }

  const webshop = clean(ai.webshop, 80) || clean(ai.carrier, 80) || 'Ismeretlen';
  const orderIdRaw = normId(ai.order_id);
  const tracking = normId(ai.tracking_number);
  const item = clean(ai.item_summary, 120);

  let orderId = orderIdRaw || tracking;
  let generated = false;
  if (!orderId) {
    // Determinisztikus azonosító: ugyanabból a szálból / webshopból mindig ugyanaz.
    orderId = 'GEN-' + shortHash_(webshop.toLowerCase() + '|' + threadId);
    generated = true;
  }

  return {
    orderId: orderId,
    orderIdFromShop: orderIdRaw,
    tracking: tracking,
    generatedId: generated,
    webshop: webshop,
    carrier: clean(ai.carrier, 60),
    item: item,
    status: status,
    deliveryDate: clean(ai.delivery_date, 60),
    pickupDeadline: clean(ai.pickup_deadline, 60),
    deliveryType: dtype,
    address: clean(ai.address, 300),
    pickupCode: pickup,
    hasQr: ai.has_qr === true,
    qrText: clean(ai.qr_data, 2000),
    qrImage: '',
    category: category,
    ticketType: isTicket && TICKET_TYPES.indexOf(ai.ticket_type) >= 0 ? ai.ticket_type : (isTicket ? 'Egyéb' : ''),
    start: isTicket ? clean(ai.start_datetime, 40) : '',
    end: isTicket ? clean(ai.end_datetime, 40) : '',
    origin: isTicket ? clean(ai.origin, 200) : '',
    destination: isTicket ? clean(ai.destination, 300) : '',
    seat: isTicket ? clean(ai.seat_info, 120) : ''
  };
}

function cleanStr_(v, max) {
  if (v === null || v === undefined) return '';
  const s = String(v).trim();
  return /^(null|n\/a|none|-)$/i.test(s) ? '' : truncate_(s, max || 200);
}

function shortHash_(s) {
  const d = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, s, Utilities.Charset.UTF_8);
  return d.slice(0, 5).map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('').toUpperCase();
}

/**
 * Meglévő sor frissítése vagy új beszúrása.
 * Illesztés sorrendje: rendelésszám ↔ RendelesID/Csomagszam, csomagszám ↔ RendelesID/Csomagszam,
 * végül ugyanaz a Gmail-szál (ThreadIDs).
 * Szabályok:
 *  - státusz nem léphet vissza (pl. Átvehető → Úton van), kivéve üres/ismeretlen esetén
 *  - kézzel átvettre pipált sort az automatika nem pipálja vissza
 *  - üres új érték nem írja felül a meglévőt
 */
function updateOrInsertOrder(order) {
  const hadLock = HOLDS_SCRIPT_LOCK_;
  const lock = LockService.getScriptLock();
  if (!hadLock && !lock.tryLock(20000)) throw new Error('Nem sikerült zárolni a táblázatot.');
  try {
    const sh = getOrdersSheet_();
    const data = readOrders_(sh);
    const map = data.map;
    const now = new Date();

    const keys = [order.orderIdFromShop, order.tracking, order.orderId]
      .filter(function (k) { return k; })
      .map(function (k) { return String(k).toUpperCase(); });

    let existing = null;
    for (let i = 0; i < data.rows.length && !existing; i++) {
      const r = data.rows[i];
      const rid = String(r.RendelesID || '').toUpperCase();
      const trk = String(r.Csomagszam || '').toUpperCase();
      if (keys.some(function (k) { return k === rid || (trk && k === trk); })) existing = r;
    }
    if (!existing && order.threadId) {
      // Ugyanabban a szálban érkező frissítés (pl. azonosító nélküli „átvehető” értesítő)
      existing = data.rows.filter(function (r) {
        return String(r.ThreadIDs || '').split(',').indexOf(order.threadId) >= 0 &&
          String(r.Webshop || '').toLowerCase() === order.webshop.toLowerCase();
      })[0] || null;
    }

    const qrValue = order.qrImage || order.qrText || '';

    if (!existing) {
      const row = {
        RendelesID: order.orderId,
        Webshop: order.webshop,
        Termek: order.item,
        Statusz: order.status || (order.category && order.category !== 'Csomag' ? TICKET_STATUS : 'Megrendelve'),
        Erkezes: order.deliveryDate,
        Helyszin: order.deliveryType,
        Cim: order.address,
        Nyitokod: order.pickupCode,
        QR_Adat: qrValue,
        Atveve_Pipalva: (order.status === 'Átvéve'),
        UtolsoFrissites: now,
        ForrasEmailSubject: truncate_(order.subject, 250),
        Csomagszam: order.tracking,
        Futar: order.carrier,
        AtvetelHatarido: order.pickupDeadline,
        KeziModositas: false,
        ElozoStatusz: '',
        ForrasFiok: order.account,
        ThreadIDs: order.threadId,
        Letrehozva: now,
        Kategoria: order.category || 'Csomag',
        JegyTipus: order.ticketType,
        Kezdes: order.start,
        Vege: order.end,
        Honnan: order.origin,
        Hova: order.destination,
        Ules: order.seat
      };
      const rowNum = sh.getLastRow() + 1;
      writeOrderRow_(sh, map, rowNum, row);
      // Az azonosítók szövegként maradjanak (vezető nullák, hosszú számok)
      sh.getRange(rowNum, map.RendelesID + 1).setNumberFormat('@').setValue(order.orderId);
      if (order.tracking) sh.getRange(rowNum, map.Csomagszam + 1).setNumberFormat('@').setValue(order.tracking);
      if (order.pickupCode) sh.getRange(rowNum, map.Nyitokod + 1).setNumberFormat('@').setValue(order.pickupCode);
      // a dátumokat a Sheets ne alakítsa át saját dátumformátumra
      ['Kezdes', 'Vege', 'Erkezes', 'AtvetelHatarido'].forEach(function (h) {
        if (row[h]) sh.getRange(rowNum, map[h] + 1).setNumberFormat('@').setValue(row[h]);
      });
      return { action: 'új', orderId: order.orderId };
    }

    // --- frissítés ---
    const r = existing;
    const set = function (h, v) { if (v !== undefined && v !== null && v !== '') r[h] = v; };

    // Ha eddig generált ID volt, és most jött valódi, cseréljük
    if (String(r.RendelesID).indexOf('GEN-') === 0 && order.orderIdFromShop) r.RendelesID = order.orderIdFromShop;
    if (String(r.Webshop) === 'Ismeretlen' || (r.Webshop === r.Futar && order.webshop !== order.carrier)) set('Webshop', order.webshop);
    if (!r.Termek || (order.item && order.item.length > String(r.Termek).length && order.status !== 'Átvéve')) set('Termek', order.item);
    set('Erkezes', order.deliveryDate);
    set('Helyszin', order.deliveryType);
    set('Cim', order.address);
    set('Nyitokod', order.pickupCode);
    if (!r.Csomagszam) set('Csomagszam', order.tracking); // az első ismert alak marad
    set('Futar', order.carrier);
    set('AtvetelHatarido', order.pickupDeadline);
    // QR: kép felülírja a szöveget; szöveg csak ha nincs kép
    if (order.qrImage) r.QR_Adat = order.qrImage;
    else if (order.qrText && !/^(data:|drive:)/.test(String(r.QR_Adat || ''))) r.QR_Adat = order.qrText;

    // Jegyadatok: az újabb levél (pl. módosított indulás) felülírja
    if (order.category && order.category !== 'Csomag') {
      r.Kategoria = order.category;
      r.Statusz = TICKET_STATUS;
      set('JegyTipus', order.ticketType);
      set('Kezdes', order.start);
      set('Vege', order.end);
      set('Honnan', order.origin);
      set('Hova', order.destination);
      set('Ules', order.seat);
      if (order.item) r.Termek = order.item;
    } else if (!r.Kategoria) {
      r.Kategoria = 'Csomag';
    }

    const manual = r.KeziModositas === true || String(r.KeziModositas).toUpperCase() === 'TRUE';
    const curRank = STATUS_RANK[r.Statusz] || 0;
    const newRank = STATUS_RANK[order.status] || 0;
    if (newRank > curRank && !(manual && r.Statusz === 'Átvéve')) {
      r.Statusz = order.status;
    }
    if (r.Statusz === 'Átvéve') r.Atveve_Pipalva = true;
    else if (!manual && r.Statusz !== TICKET_STATUS) r.Atveve_Pipalva = false;

    const threads = String(r.ThreadIDs || '').split(',').filter(String);
    if (order.threadId && threads.indexOf(order.threadId) < 0) threads.push(order.threadId);
    r.ThreadIDs = threads.join(',');
    r.ForrasEmailSubject = truncate_(order.subject, 250);
    if (order.account && String(r.ForrasFiok || '').indexOf(order.account) < 0) {
      r.ForrasFiok = r.ForrasFiok ? truncate_(r.ForrasFiok + ', ' + order.account, 250) : order.account;
    }
    r.UtolsoFrissites = now;

    writeOrderRow_(sh, map, r._row, r);
    return { action: 'frissítve', orderId: r.RendelesID };
  } finally {
    if (!hadLock) lock.releaseLock();
  }
}

/* ------------------------------------------------------------------------ */
/*  8. WEB APP VÉGPONTOK (PWA)                                               */
/* ------------------------------------------------------------------------ */

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function checkToken_(token) {
  const expected = PropertiesService.getScriptProperties().getProperty('API_TOKEN');
  if (!expected) return false;
  const a = String(token || '');
  if (a.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

/**
 * GET ?token=...&action=list          → rendelések JSON-ben
 * GET ?token=...&action=qr&id=<fileId> → Drive-ban tárolt QR-kép data URL-ként
 * GET ?action=ping                     → életjel (token nélkül)
 */
function doGet(e) {
  const p = (e && e.parameter) || {};
  const action = p.action || 'list';
  try {
    if (action === 'ping') return jsonOut_({ ok: true, service: 'csomagkoveto', time: new Date().toISOString() });
    if (!checkToken_(p.token)) return jsonOut_({ ok: false, error: 'unauthorized' });

    if (action === 'qr') {
      const id = String(p.id || '');
      if (!/^[\w-]{10,}$/.test(id)) return jsonOut_({ ok: false, error: 'bad_id' });
      // Csak a QR-mappából szolgálunk ki fájlt
      const file = DriveApp.getFileById(id);
      const folderId = PropertiesService.getScriptProperties().getProperty('QR_FOLDER_ID');
      const parents = file.getParents();
      let inFolder = false;
      while (parents.hasNext()) { if (parents.next().getId() === folderId) inFolder = true; }
      if (!inFolder) return jsonOut_({ ok: false, error: 'forbidden' });
      const blob = file.getBlob();
      return jsonOut_({ ok: true, dataUrl: 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes()) });
    }

    // list
    const sh = getOrdersSheet_();
    const rows = readOrders_(sh).rows;
    const files = readTicketFiles_();
    const orders = rows.filter(function (r) { return r.RendelesID; }).map(function (r) {
      const o = toApiOrder_(r);
      o.ticketFiles = files[o.id] || [];
      return o;
    });
    return jsonOut_({ ok: true, updated: new Date().toISOString(), count: orders.length, orders: orders });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err && err.message || err) });
  }
}

function toApiOrder_(r) {
  const fmt = function (v) {
    if (v instanceof Date) return Utilities.formatDate(v, 'Europe/Budapest', "yyyy-MM-dd'T'HH:mm:ss");
    return v === null || v === undefined ? '' : String(v);
  };
  const qr = String(r.QR_Adat || '');
  const received = r.Atveve_Pipalva === true || String(r.Atveve_Pipalva).toUpperCase() === 'TRUE';
  return {
    id: fmt(r.RendelesID),
    webshop: fmt(r.Webshop),
    item: fmt(r.Termek),
    status: (received && r.Statusz !== TICKET_STATUS) ? 'Átvéve' : fmt(r.Statusz),
    eta: fmt(r.Erkezes),
    deliveryType: fmt(r.Helyszin),
    address: fmt(r.Cim),
    pickupCode: fmt(r.Nyitokod),
    qrText: /^(data:|drive:)/.test(qr) ? '' : qr,
    qrImage: qr.indexOf('data:') === 0 ? qr : '',
    qrRef: qr.indexOf('drive:') === 0 ? qr.slice(6) : '',
    received: received,
    manual: r.KeziModositas === true || String(r.KeziModositas).toUpperCase() === 'TRUE',
    updatedAt: fmt(r.UtolsoFrissites),
    createdAt: fmt(r.Letrehozva),
    subject: fmt(r.ForrasEmailSubject),
    tracking: fmt(r.Csomagszam),
    carrier: fmt(r.Futar),
    pickupDeadline: fmt(r.AtvetelHatarido),
    account: fmt(r.ForrasFiok),
    category: fmt(r.Kategoria) || (r.Statusz === TICKET_STATUS ? 'Utazás' : 'Csomag'),
    ticketType: fmt(r.JegyTipus),
    start: fmt(r.Kezdes),
    end: fmt(r.Vege),
    origin: fmt(r.Honnan),
    destination: fmt(r.Hova),
    seat: fmt(r.Ules)
  };
}

/**
 * POST (Content-Type: text/plain, hogy ne legyen CORS preflight), törzs JSON:
 *  { token, action: 'setReceived', id, value: true|false }
 *  { token, action: 'setStatus',   id, status: 'Úton van' }
 *  { token, action: 'runNow' }      → azonnali Gmail-feldolgozás
 */
function doPost(e) {
  try {
    const body = cleanAndParseJson_(e && e.postData && e.postData.contents) || {};
    if (!checkToken_(body.token)) return jsonOut_({ ok: false, error: 'unauthorized' });

    if (body.action === 'runNow') {
      const stats = processNewEmails();
      return jsonOut_({ ok: true, stats: stats || null });
    }

    if (body.action !== 'setReceived' && body.action !== 'setStatus') {
      return jsonOut_({ ok: false, error: 'unknown_action' });
    }
    const id = String(body.id || '');
    if (!id) return jsonOut_({ ok: false, error: 'missing_id' });

    const lock = LockService.getScriptLock();
    if (!lock.tryLock(15000)) return jsonOut_({ ok: false, error: 'busy' });
    try {
      const sh = getOrdersSheet_();
      const data = readOrders_(sh);
      const r = data.rows.filter(function (x) { return String(x.RendelesID) === id; })[0];
      if (!r) return jsonOut_({ ok: false, error: 'not_found' });

      if (body.action === 'setReceived') {
        const val = body.value === true || String(body.value).toLowerCase() === 'true';
        if (val) {
          if (r.Statusz !== 'Átvéve') r.ElozoStatusz = r.Statusz;
          r.Statusz = 'Átvéve';
          r.Atveve_Pipalva = true;
        } else {
          r.Statusz = STATUSES.indexOf(r.ElozoStatusz) >= 0 && r.ElozoStatusz !== 'Átvéve'
            ? r.ElozoStatusz : (r.Nyitokod ? 'Átvehető' : 'Úton van');
          r.Atveve_Pipalva = false;
        }
      } else {
        if (STATUSES.indexOf(body.status) < 0) return jsonOut_({ ok: false, error: 'bad_status' });
        if (r.Statusz !== body.status) r.ElozoStatusz = r.Statusz;
        r.Statusz = body.status;
        r.Atveve_Pipalva = body.status === 'Átvéve';
      }
      r.KeziModositas = true;
      r.UtolsoFrissites = new Date();
      writeOrderRow_(sh, data.map, r._row, r);
      return jsonOut_({ ok: true, order: toApiOrder_(r) });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err && err.message || err) });
  }
}

/* ------------------------------------------------------------------------ */
/*  9. TESZT ÉS SEGÉD                                                        */
/* ------------------------------------------------------------------------ */

/** Gemini próba egy kitalált Foxpost-levéllel – az eredményt a naplóba írja, táblázatot nem módosít. */
function testGeminiWithSample() {
  const body = [
    'Kedves Vásárlónk!',
    'A(z) eMAG webáruházból rendelt csomagod (csomagszám: 1234567890123) megérkezett',
    'a kiválasztott Foxpost automatába: Budapest Allee automata, 1117 Budapest, Október huszonharmadika u. 8-10.',
    'Nyitókód: 482913',
    'A csomag 3 munkanapig vehető át: 2026-12-08 23:59-ig.',
    'Rendelésszám: 456789012'
  ].join('\n');
  const res = callGemini_('Csomagod átvehető a Foxpost automatában', 'Foxpost <info@foxpost.hu>', new Date(), body, []);
  Logger.log(JSON.stringify(res, null, 2));
  Logger.log('Normalizálva: ' + JSON.stringify(normalizeAiResult_(res, 'teszt', 'TESZT-THREAD'), null, 2));
}

/** Gemini próba egy kitalált vonatjegy-levéllel. */
function testGeminiTicket() {
  const body = [
    'Köszönjük vásárlását! Jegyazonosító: 2406940939',
    'Budapest-Kelenföld → Wien Hbf, Railjet 48',
    'Indulás: 2026. december 27. 06:40, érkezés: 09:22',
    '2 felnőtt, 21. kocsi, 45-46. ülés'
  ].join('\n');
  const res = callGemini_('Sikeres megrendelés – START Europa jegy', 'MÁV <noreply@mav.hu>', new Date(), body, []);
  Logger.log(JSON.stringify(res, null, 2));
  Logger.log('Normalizálva: ' + JSON.stringify(normalizeAiResult_(res, 'teszt', 'TESZT-THREAD'), null, 2));
}

/** A három bécsi MÁV-vásárlás azonnali feldolgozása (egyszeri segédfüggvény). */
function feldolgozMavJegyek() {
  ['1a22bc433ce324f1', '1a237c63a9b8a5a2', '1a240590ee540c38'].forEach(function (id) {
    try { processSingleThread(id); } catch (e) { Logger.log(id + ' HIBA: ' + e.message); }
  });
}

/** Egy konkrét Gmail-szál (URL végéből vagy getId()) feldolgozása – hibakereséshez. */
function processSingleThread(threadId) {
  const th = GmailApp.getThreadById(threadId);
  th.getMessages().forEach(function (m) {
    const r = processMessage_(m, th);
    Logger.log(m.getSubject() + ' → ' + JSON.stringify(r));
  });
}

function truncate_(s, n) {
  s = s === null || s === undefined ? '' : String(s);
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}
