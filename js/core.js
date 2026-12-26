/* Wealth Trader Journal — core: utilities, sheet loading, parsing, statistics, sample data.
   Plain script (no modules) so the page also works when opened without a build step. */
(function () {
  'use strict';
  var WT = (window.WT = window.WT || {});

  /* ------------------------------------------------------------------ SHA-256 */
  var K = [];
  (function () {
    var n = 2;
    while (K.length < 64) {
      var prime = true;
      for (var i = 2; i * i <= n; i++) if (n % i === 0) { prime = false; break; }
      if (prime) K.push(Math.floor((Math.cbrt(n) % 1) * 4294967296) | 0);
      n++;
    }
  })();

  WT.sha256 = function (msg) {
    var bytes = new TextEncoder().encode(String(msg));
    var l = bytes.length;
    var padLen = ((l + 9 + 63) >> 6) << 6;
    var buf = new Uint8Array(padLen);
    buf.set(bytes);
    buf[l] = 0x80;
    var dv = new DataView(buf.buffer);
    dv.setUint32(padLen - 8, Math.floor((l * 8) / 4294967296));
    dv.setUint32(padLen - 4, (l * 8) >>> 0);
    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var w = new Int32Array(64);
    for (var i = 0; i < padLen; i += 64) {
      var t;
      for (t = 0; t < 16; t++) w[t] = dv.getInt32(i + t * 4);
      for (t = 16; t < 64; t++) {
        var x = w[t - 15], y = w[t - 2];
        var s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        var s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (t = 0; t < 64; t++) {
        var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        var ch = (e & f) ^ (~e & g);
        var t1 = (hh + S1 + ch + K[t] + w[t]) | 0;
        var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        var mj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + mj) | 0;
        hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
      h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
    }
    return h.map(function (v) { return (v >>> 0).toString(16).padStart(8, '0'); }).join('');
  };

  /** Hash stored in config.js for a username + password pair. */
  WT.credentialHash = function (username, password) {
    return WT.sha256(String(username).trim().toLowerCase() + ':' + String(password) + ':wealth-trader-journal');
  };

  /* ------------------------------------------------------------------ small utils */
  WT.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  var pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
  WT.pad2 = pad2;

  WT.isoOf = function (d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };
  WT.dateOf = function (iso) { var p = iso.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); };
  WT.todayIso = function () { return WT.isoOf(new Date()); };

  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MONTH_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var DOW_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  WT.MON = MON; WT.MONTH_FULL = MONTH_FULL; WT.DOW = DOW;

  WT.fmtDate = function (iso, style) {
    var d = WT.dateOf(iso);
    if (style === 'short') return d.getDate() + ' ' + MON[d.getMonth()];
    if (style === 'long') return DOW_FULL[d.getDay()] + ', ' + d.getDate() + ' ' + MONTH_FULL[d.getMonth()] + ' ' + d.getFullYear();
    if (style === 'dow') return DOW[d.getDay()];
    return pad2(d.getDate()) + ' ' + MON[d.getMonth()] + ' ' + d.getFullYear();
  };

  var nfInt = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
  var nf2 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
  WT.num = function (n, digits) {
    if (n == null || !isFinite(n)) return '—';
    return digits === 0 ? nfInt.format(n) : nf2.format(n);
  };
  /** ₹ amount. opts.signed adds +/−, opts.compact shortens to K / L / Cr. */
  WT.money = function (n, opts) {
    if (n == null || !isFinite(n)) return '—';
    opts = opts || {};
    var abs = Math.abs(n), body;
    if (opts.compact && abs >= 1000) {
      if (abs >= 1e7) body = trim(abs / 1e7, 2) + 'Cr';
      else if (abs >= 1e5) body = trim(abs / 1e5, 2) + 'L';
      else body = trim(abs / 1e3, abs >= 1e4 ? 1 : 2) + 'K';
    } else {
      // paise only matter on small amounts
      body = abs % 1 === 0 || abs >= 100 || opts.compact ? nfInt.format(Math.round(abs)) : nf2.format(abs);
    }
    var sign = n < 0 ? '−' : opts.signed && n > 0 ? '+' : '';
    return sign + '₹' + body;
  };
  function trim(v, d) { return String(+v.toFixed(d)); }
  WT.pct = function (v) { return v == null || !isFinite(v) ? '—' : Math.round(v * 100) + '%'; };
  WT.tone = function (n) { return n > 0 ? 'up' : n < 0 ? 'down' : 'flat'; };
  /** Points with a sign, e.g. +23, −80.5 */
  WT.fmtPts = function (p, unit) {
    if (p == null || !isFinite(p)) return '—';
    return (p > 0 ? '+' : p < 0 ? '−' : '') + nf2.format(Math.abs(p)) + (unit === false ? '' : ' pts');
  };
  WT.fmtR = function (r) { return r == null || !isFinite(r) ? '—' : (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r).toFixed(2) + 'R'; };

  WT.fmtMinutes = function (m) {
    if (m == null) return '—';
    var h = Math.floor(m / 60), mm = m % 60, ap = h >= 12 ? 'PM' : 'AM';
    return ((h + 11) % 12 + 1) + ':' + pad2(mm) + ' ' + ap;
  };
  WT.fmtDuration = function (m) {
    if (m == null || m < 0) return '—';
    if (m < 60) return m + 'm';
    return Math.floor(m / 60) + 'h ' + pad2(m % 60) + 'm';
  };

  /* ------------------------------------------------------------------ CSV */
  WT.parseCSV = function (text) {
    var rows = [], row = [], cell = '', q = false, i = 0, n = text.length, c;
    if (text.charCodeAt(0) === 0xfeff) i = 1;
    for (; i < n; i++) {
      c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else if (c !== '\r') cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  };

  /* ------------------------------------------------------------------ value parsing */
  function toNum(s) {
    if (s == null) return null;
    s = String(s).trim();
    if (!s) return null;
    var neg = /^\(.*\)$/.test(s);
    s = s.replace(/\/-$/, '').replace(/₹|rs\.?|inr|[,\s()]/gi, '').replace(/[−–]/g, '-');
    if (!s || s === '-') return null;
    var v = Number(s);
    if (!isFinite(v)) return null;
    return neg ? -v : v;
  }
  WT.toNum = toNum;

  var MONTH_IDX = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  function mkIso(y, m, d) {
    if (y < 100) y += 2000;
    if (!(y >= 1990 && y <= 2100) || !(m >= 1 && m <= 12) || !(d >= 1 && d <= 31)) return null;
    var dt = new Date(y, m - 1, d);
    if (dt.getMonth() !== m - 1) return null;
    return y + '-' + pad2(m) + '-' + pad2(d);
  }
  var RE_NUMERIC_DATE = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})(?!\d)/;

  /** Parse a date cell. dayFirst decides 05/06/2026 → 5 June (true) or 6 May (false). */
  function parseDate(s, dayFirst) {
    s = String(s == null ? '' : s).trim();
    if (!s) return null;
    var m;
    if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/))) return mkIso(+m[1], +m[2], +m[3]);
    if ((m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?[-\/. ]+([A-Za-z]{3,9})[-\/., ]+(\d{2,4})/))) {
      return mkIso(+m[3], MONTH_IDX[m[2].slice(0, 3).toLowerCase()], +m[1]);
    }
    if ((m = s.match(/^([A-Za-z]{3,9})[-\/. ]+(\d{1,2})(?:st|nd|rd|th)?[-\/., ]+(\d{2,4})/))) {
      return mkIso(+m[3], MONTH_IDX[m[1].slice(0, 3).toLowerCase()], +m[2]);
    }
    if ((m = s.match(RE_NUMERIC_DATE))) {
      var a = +m[1], b = +m[2];
      var d = dayFirst ? a : b, mo = dayFirst ? b : a;
      if (mo > 12 && d <= 12) { var t = d; d = mo; mo = t; }
      return mkIso(+m[3], mo, d);
    }
    if (/^\d{5}$/.test(s)) { // spreadsheet serial number
      var serial = +s;
      if (serial > 32000 && serial < 73000) return WT.isoOf(new Date(1899, 11, 30 + serial));
    }
    return null;
  }
  WT.parseDate = parseDate;

  /** Decide day-first vs month-first from every date in a column (India default: day first). */
  function detectDayFirst(values, pref) {
    if (pref === 'dmy') return true;
    if (pref === 'mdy') return false;
    var monthFirstEvidence = false;
    for (var i = 0; i < values.length; i++) {
      var m = String(values[i] || '').trim().match(RE_NUMERIC_DATE);
      if (!m) continue;
      if (+m[1] > 12) return true;
      if (+m[2] > 12) monthFirstEvidence = true;
    }
    return !monthFirstEvidence;
  }

  function parseTime(s) {
    s = String(s == null ? '' : s).trim();
    var m = s.match(/^(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*([ap])?\.?m?\.?/i);
    if (!m) return null;
    var h = +m[1], mi = +m[2];
    if (m[3]) { var pm = m[3].toLowerCase() === 'p'; if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0; }
    if (h > 23 || mi > 59) return null;
    return h * 60 + mi;
  }
  WT.parseTime = parseTime;

  var RE_URL = /https?:\/\/[^\s,;"'<>]+/gi;
  function findLinks() {
    var out = [], seen = {};
    for (var i = 0; i < arguments.length; i++) {
      var found = String(arguments[i] || '').match(RE_URL);
      if (!found) continue;
      found.forEach(function (u) { u = u.replace(/[).]+$/, ''); if (!seen[u]) { seen[u] = 1; out.push(u); } });
    }
    return out;
  }

  /** Turn a pasted link into something we can open and (when possible) preview inline. */
  WT.describeLink = function (url) {
    var m, info = { url: url, label: 'Open link', kind: 'link', embed: null };
    try { var host = new URL(url).hostname.replace(/^www\./, ''); info.host = host; } catch (e) { return null; }
    if (/drive\.google\.com|docs\.google\.com/.test(info.host)) {
      if ((m = url.match(/\/folders\/([\w-]{10,})/))) {
        info.kind = 'folder'; info.label = 'Drive folder';
        info.embed = 'https://drive.google.com/embeddedfolderview?id=' + m[1] + '#grid';
      } else if ((m = url.match(/\/file\/d\/([\w-]{10,})/) || url.match(/[?&]id=([\w-]{10,})/))) {
        info.kind = 'drive'; info.label = 'Drive file';
        info.embed = 'https://drive.google.com/file/d/' + m[1] + '/preview';
      } else { info.kind = 'drive'; info.label = 'Google Drive'; }
    } else if ((m = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/)|youtu\.be\/)([\w-]{6,})/))) {
      info.kind = 'video'; info.label = 'YouTube';
      info.embed = 'https://www.youtube-nocookie.com/embed/' + m[1];
    } else if (/\.(png|jpe?g|gif|webp)(\?|$)/i.test(url)) {
      info.kind = 'image'; info.label = 'Image'; info.embed = url;
    }
    return info;
  };

  /* ------------------------------------------------------------------ sheet → records */
  var norm = function (s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
  var meaningful = function (v) { v = String(v || '').trim(); return v && !/^(no|n|0|-|—|nil|na|n\/a|none)$/i.test(v) ? v : ''; };

  function findHeader(rows, mustHave) {
    for (var r = 0; r < Math.min(rows.length, 15); r++) {
      var keys = rows[r].map(norm);
      if (mustHave.every(function (k) { return keys.some(function (h) { return h.indexOf(k) !== -1; }); })) return { index: r, keys: keys };
    }
    return null;
  }
  function col(keys, tests, exclude) {
    for (var t = 0; t < tests.length; t++) {
      for (var i = 0; i < keys.length; i++) {
        if (exclude && exclude.indexOf(i) !== -1) continue;
        if (typeof tests[t] === 'string' ? keys[i] === tests[t] : tests[t].test(keys[i])) return i;
      }
    }
    return -1;
  }
  var cellAt = function (row, i) { return i < 0 || i >= row.length ? '' : String(row[i]).trim(); };

  /** "Indian market" tab: one row = one instrument session on a day. */
  WT.parseIndian = function (rows, dateOrder, resultIn) {
    var inPoints = resultIn === 'points';
    var head = findHeader(rows, ['date', 'profit']) || findHeader(rows, ['date']);
    if (!head) return [];
    var k = head.keys, c = {};
    c.date = col(k, ['date', /date/]);
    c.symbol = col(k, [/stock|index|symbol|instrument|script|scrip/]);
    c.lotSize = col(k, [/lotsize/]);
    c.lots = col(k, [/nooflots|numberoflots|^lots$/]);
    c.buys = col(k, [/nobuy|buys?$/]);
    c.sells = col(k, [/nosell|sells?$/]);
    c.trades = col(k, [/totaltrades|trades/]);
    c.tp = col(k, [/hittp|^tp|target/]);
    c.sl = col(k, [/^nosl|^sl|stoploss|sl$/], [c.sells]);
    c.call = col(k, [/call$/, /^ce$/]);
    c.put = col(k, [/put$/, /^pe$/]);
    c.entry = col(k, [/enterlevel|entrylevel|^entry|^enter/]);
    c.exit = col(k, [/exitlevel|^exit/]);
    c.profit = col(k, [/^profit/]);
    c.loss = col(k, [/^loss/]);
    c.total = col(k, ['total', /^net|^total(pts|points)?$|totalpl|pnl/], [c.trades]);
    c.amount = col(k, [/^amount|inr$|rupee/]);
    c.link = col(k, [/link|drive|video|image|screenshot|url/]);
    c.remarks = col(k, [/remark|note|comment/]);
    // ENTER.LEVEL / EXIT.LEVEL each span two columns in the sheet (second header cell is blank)
    // ...or is a numbered twin such as "Entry Level 2"
    var twin = function (i, re) { return i >= 0 && i + 1 < k.length && (k[i + 1] === '' || re.test(k[i + 1])) ? i + 1 : -1; };
    var entry2 = twin(c.entry, /^(enter|entry)/), exit2 = twin(c.exit, /^exit/);

    var body = rows.slice(head.index + 1);
    var dayFirst = detectDayFirst(body.map(function (r) { return r[c.date]; }), dateOrder);
    var out = [];
    body.forEach(function (row, i) {
      var date = parseDate(cellAt(row, c.date), dayFirst);
      if (!date) return; // blank rows and the sheet's own subtotal rows have no date
      var symbol = cellAt(row, c.symbol).toUpperCase();
      var profit = toNum(cellAt(row, c.profit)), loss = toNum(cellAt(row, c.loss)), total = toNum(cellAt(row, c.total));
      var tp = toNum(cellAt(row, c.tp)), sl = toNum(cellAt(row, c.sl)), trades = toNum(cellAt(row, c.trades));
      var net, gp, gl;
      if (profit != null || loss != null) {
        gp = Math.max(profit || 0, 0);
        gl = Math.abs(loss || 0) + Math.max(-(profit || 0), 0);
        net = gp - gl;
      } else if (total != null) { net = total; gp = Math.max(net, 0); gl = Math.max(-net, 0); }
      else { net = null; gp = 0; gl = 0; }
      if (!symbol && net == null && trades == null && tp == null && sl == null) return;
      // points -> rupees: points x lot size x number of lots
      var lotSize = toNum(cellAt(row, c.lotSize)), lots = toNum(cellAt(row, c.lots));
      var pts = null, ptsProfit = null, ptsLoss = null, noQty = false;
      if (inPoints) {
        noQty = !(lotSize > 0 && lots > 0);
        var mult = (lotSize > 0 ? lotSize : 1) * (lots > 0 ? lots : 1);
        pts = net; ptsProfit = gp; ptsLoss = gl;
        var amount = toNum(cellAt(row, c.amount));
        if (noQty && amount != null && net) mult = Math.abs(amount / net); // a typed rupee amount rescues a row with no lot details
        gp *= mult; gl *= mult;
        if (net != null) net *= mult;
        if (profit != null) profit = gp;
        if (loss != null) loss = gl;
      }
      var wins, losses;
      if (tp != null || sl != null) { wins = Math.max(tp || 0, 0); losses = Math.max(sl || 0, 0); }
      else { wins = net > 0 ? 1 : 0; losses = net < 0 ? 1 : 0; }
      var call = meaningful(cellAt(row, c.call)), put = meaningful(cellAt(row, c.put));
      var join = function (a, b) { return [cellAt(row, a), cellAt(row, b)].filter(Boolean).join(' / '); };
      var remarks = cellAt(row, c.remarks);
      out.push({
        book: 'indian', id: 'i' + (head.index + 2 + i), date: date, symbol: symbol || 'UNSPECIFIED',
        lotSize: lotSize, lots: lots, pts: pts, ptsProfit: ptsProfit, ptsLoss: ptsLoss, noQty: noQty,
        buys: toNum(cellAt(row, c.buys)), sells: toNum(cellAt(row, c.sells)),
        trades: trades != null ? trades : (wins + losses) || 1, tp: tp, sl: sl, wins: wins, losses: losses,
        call: call, put: put, option: call && put ? 'CALL + PUT' : call ? 'CALL' : put ? 'PUT' : '',
        entry: join(c.entry, entry2), exit: join(c.exit, exit2),
        profit: profit, loss: loss == null ? null : Math.abs(loss), net: net || 0, gp: gp, gl: gl, open: net == null,
        links: findLinks(cellAt(row, c.link), remarks), remarks: remarks.replace(RE_URL, '').trim()
      });
    });
    return out;
  };

  /** "VWAP" tab: one row = one trade. */
  WT.parseVwap = function (rows, dateOrder) {
    var head = findHeader(rows, ['date', 'entryprice']) || findHeader(rows, ['date', 'side']) || findHeader(rows, ['date']);
    if (!head) return [];
    var k = head.keys, c = {};
    c.date = col(k, ['date', /date/]);
    c.symbol = col(k, [/stock|symbol|instrument|script|scrip/]);
    c.side = col(k, [/^side|buysell|direction/]);
    c.entryTime = col(k, [/entrytime|timein/]);
    c.entry = col(k, [/entryprice|^entry$|buyprice/]);
    c.qty = col(k, [/quantity|^qty/]);
    c.sl = col(k, [/stoploss|^sl$/]);
    c.exitTime = col(k, [/exittime|timeout/]);
    c.exit = col(k, [/exitprice|^exit$|sellprice/]);
    c.pnl = col(k, [/^pl|pnl|profitloss|^profit/]);
    c.vwap = col(k, [/vwap/]);
    c.link = col(k, [/link|drive|video|image|screenshot|url/]);
    c.remarks = col(k, [/remark|note|comment/]);

    var body = rows.slice(head.index + 1);
    var dayFirst = detectDayFirst(body.map(function (r) { return r[c.date]; }), dateOrder);
    var out = [];
    body.forEach(function (row, i) {
      var date = parseDate(cellAt(row, c.date), dayFirst);
      if (!date) return; // skips blanks and the "Totals" row
      var symbol = cellAt(row, c.symbol).toUpperCase();
      var sideRaw = cellAt(row, c.side);
      var side = /^(b|long)/i.test(sideRaw) ? 'Buy' : /^(s|short)/i.test(sideRaw) ? 'Sell' : '';
      var entry = toNum(cellAt(row, c.entry)), exit = toNum(cellAt(row, c.exit));
      var qty = toNum(cellAt(row, c.qty)), sl = toNum(cellAt(row, c.sl));
      var pnl = toNum(cellAt(row, c.pnl));
      if (pnl == null && entry != null && exit != null && qty > 0 && side) pnl = (side === 'Buy' ? exit - entry : entry - exit) * qty;
      if (!symbol && pnl == null && entry == null) return;
      var eT = parseTime(cellAt(row, c.entryTime)), xT = parseTime(cellAt(row, c.exitTime));
      var risk = entry != null && sl != null && qty > 0 ? Math.abs(entry - sl) * qty : null;
      var remarks = cellAt(row, c.remarks);
      var vw = cellAt(row, c.vwap);
      out.push({
        book: 'vwap', id: 'v' + (head.index + 2 + i), date: date, symbol: symbol || 'UNSPECIFIED', side: side,
        entryTime: eT, exitTime: xT, hold: eT != null && xT != null && xT >= eT ? xT - eT : null,
        entry: entry, exit: exit, qty: qty, sl: sl,
        vwapPos: /above/i.test(vw) ? 'Above' : /below/i.test(vw) ? 'Below' : /at/i.test(vw) ? 'At VWAP' : '',
        r: pnl != null && risk ? pnl / risk : null,
        // a trade with no exit yet is shown, but not counted as a completed trade
        trades: pnl == null ? 0 : 1, wins: pnl > 0 ? 1 : 0, losses: pnl < 0 ? 1 : 0,
        net: pnl || 0, gp: Math.max(pnl || 0, 0), gl: Math.max(-(pnl || 0), 0), open: pnl == null,
        links: findLinks(cellAt(row, c.link), remarks), remarks: remarks.replace(RE_URL, '').trim()
      });
    });
    return out;
  };

  /* ------------------------------------------------------------------ loading */
  WT.sheetUrl = function (cfg, gid) {
    return 'https://docs.google.com/spreadsheets/d/' + cfg.sheetId + '/export?format=csv&gid=' + gid + '&cb=' + Date.now();
  };
  WT.fetchTab = function (cfg, gid) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 20000);
    return fetch(WT.sheetUrl(cfg, gid), { cache: 'no-store', signal: ctrl.signal })
      .then(function (res) {
        if (!res.ok) throw new Error('Sheet responded ' + res.status);
        return res.text();
      })
      .then(function (text) {
        if (/^\s*<(!doctype|html)/i.test(text)) throw new Error('Sheet is not shared publicly');
        return text;
      })
      .finally(function () { clearTimeout(timer); });
  };

  /* Fallback for when the page is opened straight from a file (file://): Google refuses
     the normal request there, but still answers a script request. Returns the same
     rows-of-cells shape as the CSV route. */
  var jsonpSeq = 0;
  WT.fetchTabScript = function (cfg, tab, headerRows, byName) {
    return new Promise(function (resolve, reject) {
      var name = '__wtSheet' + Date.now() + '_' + ++jsonpSeq, script = document.createElement('script');
      var done = function (fn, arg) { clearTimeout(timer); delete window[name]; script.remove(); fn(arg); };
      var timer = setTimeout(function () { done(reject, new Error('Google Sheets took too long to answer.')); }, 20000);
      window[name] = function (res) {
        if (!res || res.status !== 'ok' || !res.table) return done(reject, new Error('Sheet is not shared publicly'));
        var cols = res.table.cols || [];
        var text = function (cell, type) {
          if (!cell || cell.v == null) return '';
          var m;
          if (typeof cell.v === 'string' && (m = cell.v.match(/^Date\((\d+),(\d+),(\d+)(?:,(\d+),(\d+))?/))) {
            return type === 'date' || !m[4] ? m[1] + '-' + pad2(+m[2] + 1) + '-' + pad2(+m[3]) : m[4] + ':' + pad2(+m[5]);
          }
          if (Array.isArray(cell.v)) return cell.v[0] + ':' + pad2(cell.v[1]); // time of day
          return typeof cell.v === 'number' ? String(cell.v) : String(cell.f != null ? cell.f : cell.v);
        };
        var rows = [cols.map(function (c) { return c.label || ''; })];
        (res.table.rows || []).forEach(function (r) {
          rows.push(cols.map(function (c, i) { return text(r.c && r.c[i], c.type); }));
        });
        done(resolve, rows);
      };
      script.onerror = function () { done(reject, new Error('Could not reach Google Sheets.')); };
      script.src = 'https://docs.google.com/spreadsheets/d/' + cfg.sheetId + '/gviz/tq?' + (byName ? 'sheet=' + encodeURIComponent(tab.name) : 'gid=' + tab.gid) +
        '&headers=' + headerRows + '&tqx=out:json;responseHandler:' + name + '&cb=' + Date.now();
      document.head.appendChild(script);
    });
  };

  /** Rows of one tab. Tries, in order: the normal download by tab id, the script route by tab id,
      the script route by tab name (so the dashboard survives the tab id changing). Each answer
      must contain that tab's own header row, otherwise the next route is tried. */
  WT.loadTab = function (cfg, tab) {
    var good = function (rows) { return !!findHeader(rows, tab.must || ['date']); };
    var fail = function () { throw new Error('Could not find the "' + (tab.name || tab.label) + '" tab in the sheet.'); };
    var viaScript = function (byName) {
      return WT.fetchTabScript(cfg, tab, 1, byName).then(function (rows) {
        return good(rows) ? rows : WT.fetchTabScript(cfg, tab, 2, byName).then(function (r2) { return good(r2) ? r2 : fail(); });
      });
    };
    return WT.fetchTab(cfg, tab.gid).then(function (text) {
      var rows = WT.parseCSV(text);
      return good(rows) ? { rows: rows, limited: false } : fail();
    }).catch(function (firstError) {
      return viaScript(false).catch(function () { return tab.name ? viaScript(true) : fail(); })
        .then(function (rows) { return { rows: rows, limited: true }; }, function () { throw firstError; });
    });
  };

  /* ------------------------------------------------------------------ statistics */
  WT.groupByDay = function (records) {
    var map = {};
    records.forEach(function (r) {
      var d = map[r.date] || (map[r.date] = { date: r.date, net: 0, gp: 0, gl: 0, trades: 0, wins: 0, losses: 0, pts: 0, hasPts: false, entries: [] });
      if (r.pts != null) { d.pts += r.pts; d.hasPts = true; }
      d.net += r.net; d.gp += r.gp; d.gl += r.gl; d.trades += r.trades; d.wins += r.wins; d.losses += r.losses; d.entries.push(r);
    });
    return map;
  };

  WT.computeStats = function (records) {
    var s = { count: records.length, net: 0, gp: 0, gl: 0, trades: 0, wins: 0, losses: 0, pts: 0, hasPts: false };
    records.forEach(function (r) { if (r.pts != null) { s.pts += r.pts; s.hasPts = true; } s.net += r.net; s.gp += r.gp; s.gl += r.gl; s.trades += r.trades; s.wins += r.wins; s.losses += r.losses; });
    var byDay = WT.groupByDay(records);
    var days = Object.keys(byDay).sort().map(function (k) { return byDay[k]; });
    s.byDay = byDay; s.days = days;
    s.tradingDays = days.length;
    s.greenDays = days.filter(function (d) { return d.net > 0; }).length;
    s.redDays = days.filter(function (d) { return d.net < 0; }).length;
    s.winRate = s.wins + s.losses ? s.wins / (s.wins + s.losses) : null;
    s.dayWinRate = days.length ? s.greenDays / days.length : null;
    s.profitFactor = s.gl > 0 ? s.gp / s.gl : null;
    s.avgWin = s.wins ? s.gp / s.wins : null;
    s.avgLoss = s.losses ? s.gl / s.losses : null;
    s.payoff = s.avgWin != null && s.avgLoss ? s.avgWin / s.avgLoss : null;
    s.expectancy = s.trades ? s.net / s.trades : null;
    s.avgDay = days.length ? s.net / days.length : null;
    // equity curve, drawdown, streaks
    var eq = 0, peak = 0, maxDD = 0, run = 0, bestRun = 0, worstRun = 0;
    s.best = null; s.worst = null;
    s.equity = days.map(function (d) {
      eq += d.net;
      if (eq > peak) peak = eq;
      if (peak - eq > maxDD) maxDD = peak - eq;
      if (!s.best || d.net > s.best.net) s.best = d;
      if (!s.worst || d.net < s.worst.net) s.worst = d;
      if (d.net > 0) run = run > 0 ? run + 1 : 1; else if (d.net < 0) run = run < 0 ? run - 1 : -1; else run = 0;
      if (run > bestRun) bestRun = run;
      if (run < worstRun) worstRun = run;
      return { date: d.date, value: eq, day: d.net };
    });
    s.maxDrawdown = maxDD; s.streak = run; s.bestStreak = bestRun; s.worstStreak = -worstRun;
    return s;
  };

  /** Sum net P&L by a key function. Returns [{key, net, count, wins, losses}] */
  WT.groupSum = function (records, keyFn) {
    var map = {}, order = [];
    records.forEach(function (r) {
      var key = keyFn(r);
      if (key == null || key === '') return;
      if (!map[key]) { map[key] = { key: key, net: 0, count: 0, wins: 0, losses: 0, trades: 0, pts: 0, hasPts: false }; order.push(key); }
      var g = map[key];
      if (r.pts != null) { g.pts += r.pts; g.hasPts = true; }
      g.net += r.net; g.count++; g.wins += r.wins; g.losses += r.losses; g.trades += r.trades;
    });
    return order.map(function (key) { return map[key]; });
  };

  /* ------------------------------------------------------------------ sample data */
  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Believable sample trades for the last ~4 months, ending today. Same output every load. */
  WT.sampleData = function () {
    var rand = rng(20261226);
    var pick = function (a) { return a[Math.floor(rand() * a.length)]; };
    var between = function (lo, hi) { return lo + rand() * (hi - lo); };
    var indices = [
      { s: 'NIFTY', lot: 75, spot: 24600, step: 50, w: 5 },
      { s: 'BANKNIFTY', lot: 35, spot: 52400, step: 100, w: 4 },
      { s: 'SENSEX', lot: 20, spot: 81200, step: 100, w: 2 },
      { s: 'FINNIFTY', lot: 65, spot: 24100, step: 50, w: 1 },
      { s: 'MIDCPNIFTY', lot: 140, spot: 12850, step: 25, w: 1 }
    ];
    var bag = [];
    indices.forEach(function (x) { for (var i = 0; i < x.w; i++) bag.push(x); });
    var stocks = [
      ['RELIANCE', 1290], ['HDFCBANK', 1745], ['ICICIBANK', 1310], ['SBIN', 812], ['INFY', 1880],
      ['TCS', 4120], ['TATAMOTORS', 765], ['AXISBANK', 1135], ['LT', 3610], ['BAJFINANCE', 7150]
    ];
    var indianNotes = {
      win: ['Waited for the first 15-minute candle to close before entering.', 'Trend day — trailed the stop behind every swing.',
        'Booked at the target, did not get greedy.', 'Gap-up open, bought the first pullback.', 'Followed the plan. No revenge trades.', ''],
      loss: ['Choppy range. Should have stopped after the second stop-loss.', 'Entered late after the breakout and got trapped.',
        'Expiry day — premiums decayed fast, held too long.', 'Overtraded after the first loss.', 'Ignored the trend on the higher timeframe.', '']
    };
    var vwapNotes = {
      trendWin: ['Clean VWAP retest with volume.', 'Entered with the trend on the pullback to VWAP.', 'Held to target as planned.', ''],
      trendLoss: ['Stop hit on a wick, the setup was valid.', 'Right side of VWAP, but entered too early.', ''],
      counterWin: ['Counter-trend scalp worked, but it was a low-quality setup.', 'Exited early. Lucky against VWAP.', ''],
      counterLoss: ['Counter-trend entry against VWAP. Avoid.', 'Faded the move away from VWAP and got stopped.', 'Revenge trade after the first loss.']
    };
    var indian = [], vwap = [];
    var day = new Date(); day.setHours(0, 0, 0, 0);
    var start = new Date(day); start.setDate(start.getDate() - 125);
    for (var d = new Date(start); d <= day; d.setDate(d.getDate() + 1)) {
      var dow = d.getDay();
      if (dow === 0 || dow === 6) continue;
      var iso = WT.isoOf(d);
      var mood = between(-0.2, 0.15); // some days simply go better than others

      if (rand() < 0.78) {
        var sessions = rand() < 0.3 ? 2 : 1, used = {};
        for (var n = 0; n < sessions; n++) {
          var ix = pick(bag);
          if (used[ix.s]) continue;
          used[ix.s] = 1;
          var lots = 1 + Math.floor(rand() * 4), trades = 2 + Math.floor(rand() * 5), tp = 0;
          for (var t = 0; t < trades; t++) if (rand() < 0.5 + mood) tp++;
          var sl = trades - tp, qty = lots * ix.lot;
          var profit = 0, loss = 0, j;
          for (j = 0; j < tp; j++) profit += between(12, 30) * qty * (ix.s === 'NIFTY' ? 1 : 0.9);
          for (j = 0; j < sl; j++) loss += between(12, 23) * qty * (ix.s === 'NIFTY' ? 1 : 0.9);
          profit = Math.round(profit / 5) * 5; loss = Math.round(loss / 5) * 5;
          var buys = Math.max(0, Math.min(trades, Math.round(trades * between(0.3, 0.8))));
          var strike = Math.round((ix.spot + between(-600, 600)) / ix.step) * ix.step;
          var isCall = rand() < 0.55, both = rand() < 0.18;
          var prem = Math.round(between(70, 260) * 2) / 2;
          var exitPrem = Math.max(5, Math.round((prem + (profit - loss) / qty) * 2) / 2);
          indian.push({
            book: 'indian', id: 'i' + indian.length, date: iso, symbol: ix.s, lotSize: ix.lot, lots: lots,
            buys: buys, sells: trades - buys, trades: trades, tp: tp, sl: sl, wins: tp, losses: sl,
            call: isCall || both ? strike + ' CE' : '', put: !isCall || both ? (strike - (both ? ix.step * 2 : 0)) + ' PE' : '',
            option: both ? 'CALL + PUT' : isCall ? 'CALL' : 'PUT',
            entry: String(prem), exit: String(exitPrem), profit: profit, loss: loss, net: profit - loss, gp: profit, gl: loss,
            pts: (profit - loss) / qty, ptsProfit: profit / qty, ptsLoss: loss / qty, noQty: false,
            open: false, links: [], remarks: pick(profit >= loss ? indianNotes.win : indianNotes.loss)
          });
        }
      }

      if (rand() < 0.66) {
        var count = 1 + Math.floor(rand() * 3);
        for (var v = 0; v < count; v++) {
          var st = pick(stocks), side = rand() < 0.58 ? 'Buy' : 'Sell';
          var entry = Math.round(st[1] * between(0.96, 1.04) * 20) / 20;
          var q = Math.max(5, Math.round(between(60000, 180000) / entry / 5) * 5);
          var riskPer = entry * between(0.0035, 0.007);
          var stop = Math.round((side === 'Buy' ? entry - riskPer : entry + riskPer) * 20) / 20;
          var pos = rand() < 0.62 ? (side === 'Buy' ? 'Above' : 'Below') : rand() < 0.75 ? (side === 'Buy' ? 'Below' : 'Above') : 'At VWAP';
          var withTrend = (side === 'Buy' && pos === 'Above') || (side === 'Sell' && pos === 'Below');
          var win = rand() < (withTrend ? 0.57 : pos === 'At VWAP' ? 0.45 : 0.3) + mood * 0.5;
          var rMult = win ? between(0.6, 2.6) : rand() < 0.75 ? -1 : -between(0.2, 0.9);
          var move = rMult * Math.abs(entry - stop);
          var exit = Math.round((side === 'Buy' ? entry + move : entry - move) * 20) / 20;
          var eT = 9 * 60 + 20 + Math.floor(rand() * 290), hold = 6 + Math.floor(rand() * 95);
          var pnl = Math.round((side === 'Buy' ? exit - entry : entry - exit) * q * 100) / 100;
          var risk = Math.abs(entry - stop) * q;
          vwap.push({
            book: 'vwap', id: 'v' + vwap.length, date: iso, symbol: st[0], side: side,
            entryTime: eT, exitTime: Math.min(eT + hold, 15 * 60 + 20), hold: Math.min(eT + hold, 15 * 60 + 20) - eT,
            entry: entry, exit: exit, qty: q, sl: stop, vwapPos: pos, r: risk ? pnl / risk : null,
            trades: 1, wins: pnl > 0 ? 1 : 0, losses: pnl < 0 ? 1 : 0, net: pnl, gp: Math.max(pnl, 0), gl: Math.max(-pnl, 0),
            open: false, links: [], remarks: pick(vwapNotes[(withTrend ? 'trend' : 'counter') + (pnl > 0 ? 'Win' : 'Loss')])
          });
        }
      }
    }
    return { indian: indian, vwap: vwap };
  };
})();
