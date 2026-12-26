/* Wealth Trader Journal — screens, navigation, sign-in, live refresh. */
(function () {
  'use strict';
  var WT = window.WT, CFG = window.WT_CONFIG, esc = WT.esc, money = WT.money;
  var $ = function (id) { return document.getElementById(id); };

  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage full or blocked */ } },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  };
  var session = {
    get: function (k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { sessionStorage.setItem(k, v); } catch (e) { /* ignore */ } },
    del: function (k) { try { sessionStorage.removeItem(k); } catch (e) { /* ignore */ } }
  };

  var PAGES = {
    dashboard: { title: 'Dashboard', sub: 'Both books together', books: ['indian', 'vwap'], tabs: null },
    indian: { title: CFG.tabs.indian.label, sub: 'Index and option sessions', books: ['indian'], tabs: ['overview', 'calendar', 'trades'] },
    vwap: { title: CFG.tabs.vwap.label, sub: 'Intraday VWAP trades', books: ['vwap'], tabs: ['overview', 'calendar', 'trades'] }
  };
  var TAB_LABEL = { overview: 'Overview', calendar: 'Calendar', trades: 'Trades' };
  var RANGES = [['all', 'All time'], ['month', 'This month'], ['lastMonth', 'Last month'], ['d30', 'Last 30 days'], ['d90', 'Last 90 days'], ['ytd', 'This year'], ['custom', 'Custom range']];
  var ICON = {
    dashboard: '<path d="M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z"/>',
    indian: '<path d="M3 17l5-5 4 4 8-9"/><path d="M15 7h5v5"/>',
    vwap: '<path d="M3 12c3-7 6-7 9 0s6 7 9 0"/><path d="M3 20h18"/>',
    prev: '<path d="M15 6l-6 6 6 6"/>', next: '<path d="M9 6l6 6-6 6"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>',
    link: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    play: '<path d="M8 5v14l11-7z"/>', clip: '<path d="M21 11l-9 9a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8"/>'
  };
  var icon = function (name, size) {
    return '<svg viewBox="0 0 24 24" width="' + (size || 18) + '" height="' + (size || 18) + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[name] + '</svg>';
  };

  var state = {
    page: 'dashboard', tab: 'overview',
    range: 'all', from: '', to: '', symbol: '',
    data: { indian: [], vwap: [] }, sample: false,
    status: 'loading', error: '', lastSync: null, rawKey: null, loadedOnce: false,
    calMonth: null,
    table: { indian: { sort: 'date', dir: -1, page: 0, q: '' }, vwap: { sort: 'date', dir: -1, page: 0, q: '' } },
    drawer: null
  };
  var mounts = [];

  /* ================================================================== sign in */
  function token() { return session.get('wt.auth') || store.get('wt.auth'); }
  function isAuthed() {
    var t = token();
    return !!t && CFG.users.some(function (u) { return u.hash === t; });
  }
  function initLogin() {
    var form = $('loginForm'), err = $('loginError'), pass = $('loginPass'), user = $('loginUser');
    $('login').hidden = false;
    $('app').hidden = true;
    setTimeout(function () { user.focus(); }, 30);
    $('togglePass').addEventListener('click', function () {
      var show = pass.type === 'password';
      pass.type = show ? 'text' : 'password';
      this.textContent = show ? 'Hide' : 'Show';
      this.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    });
    var caps = function (ev) { if (ev.getModifierState) $('capsHint').hidden = !ev.getModifierState('CapsLock'); };
    pass.addEventListener('keyup', caps);
    pass.addEventListener('keydown', caps);
    pass.addEventListener('blur', function () { $('capsHint').hidden = true; });
    [user, pass].forEach(function (el) { el.addEventListener('input', function () { el.classList.remove('invalid'); err.hidden = true; }); });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      user.classList.toggle('invalid', !user.value.trim());
      pass.classList.toggle('invalid', !pass.value);
      var lockedUntil = +(session.get('wt.lock') || 0), now = Date.now();
      if (lockedUntil > now) return fail('Too many attempts. Try again in ' + Math.ceil((lockedUntil - now) / 1000) + ' seconds.');
      var name = user.value.trim().toLowerCase();
      if (!name || !pass.value) return fail('Enter your username and password.');
      var hash = WT.credentialHash(name, pass.value);
      var ok = CFG.users.some(function (u) { return u.username.toLowerCase() === name && u.hash === hash; });
      if (!ok) {
        var tries = +(session.get('wt.tries') || 0) + 1;
        session.set('wt.tries', tries);
        if (tries >= 5) { session.set('wt.lock', Date.now() + 30000); session.set('wt.tries', 0); }
        pass.value = '';
        pass.classList.add('invalid');
        pass.focus();
        var left = 5 - tries;
        return fail('Username or password is not correct.' + (left > 0 && left <= 2 ? ' ' + left + (left === 1 ? ' try' : ' tries') + ' left before a short lock.' : ''));
      }
      session.del('wt.tries'); session.del('wt.lock');
      session.set('wt.auth', hash);
      if ($('loginRemember').checked) store.set('wt.auth', hash); else store.del('wt.auth');
      pass.value = '';
      $('login').hidden = true;
      startApp();
    });
    function fail(msg) {
      err.textContent = msg; err.hidden = false;
      form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake');
    }
  }
  function logout() {
    session.del('wt.auth'); store.del('wt.auth'); store.del('wt.cache');
    location.hash = '';
    location.reload();
  }

  /* ================================================================== data */
  function applyRows(rows) {
    var indian = WT.parseIndian(rows.indian, CFG.dateOrder, CFG.indianResultIn);
    var vwap = WT.parseVwap(rows.vwap, CFG.dateOrder);
    if (!indian.length && !vwap.length && CFG.sampleWhenEmpty) {
      state.data = WT.sampleData(); state.sample = true;
    } else {
      state.data = { indian: indian, vwap: vwap }; state.sample = false;
    }
    state.loadedOnce = true;
  }
  var loading = false;
  function load(manual) {
    if (loading) return;
    loading = true;
    document.body.classList.add('is-syncing');
    Promise.all([WT.loadTab(CFG, CFG.tabs.indian), WT.loadTab(CFG, CFG.tabs.vwap)])
      .then(function (res) {
        var rows = { indian: res[0].rows, vwap: res[1].rows }, key = JSON.stringify(rows);
        state.limited = res[0].limited || res[1].limited;
        state.lastSync = new Date();
        var changed = key !== state.rawKey || state.status !== 'live';
        state.status = 'live'; state.error = '';
        if (key !== state.rawKey) {
          state.rawKey = key;
          applyRows(rows);
          store.set('wt.cache', JSON.stringify({ t: Date.now(), rows: rows }));
        }
        if (changed) render(); else renderSync();
      })
      .catch(function (e) {
        state.error = e && e.name === 'AbortError' ? 'Google Sheets took too long to answer.' : (e && e.message) || 'Could not reach Google Sheets.';
        state.status = state.loadedOnce ? 'offline' : 'error';
        if (state.loadedOnce && !manual) renderSync(); else render();
      })
      .then(function () { loading = false; document.body.classList.remove('is-syncing'); });
  }
  function restoreCache() {
    try {
      var c = JSON.parse(store.get('wt.cache') || 'null');
      if (c && c.rows) { applyRows(c.rows); state.rawKey = JSON.stringify(c.rows); state.lastSync = new Date(c.t); state.status = 'cached'; }
    } catch (e) { /* corrupt cache: ignore */ }
  }

  function pageRecords(page) {
    return PAGES[page || state.page].books.reduce(function (all, b) { return all.concat(state.data[b]); }, []);
  }
  function rangeBounds() {
    var now = new Date(), y = now.getFullYear(), m = now.getMonth(), today = WT.isoOf(now);
    var ago = function (n) { var d = new Date(y, m, now.getDate() - n); return WT.isoOf(d); };
    switch (state.range) {
      case 'month': return [WT.isoOf(new Date(y, m, 1)), today];
      case 'lastMonth': return [WT.isoOf(new Date(y, m - 1, 1)), WT.isoOf(new Date(y, m, 0))];
      case 'd30': return [ago(29), today];
      case 'd90': return [ago(89), today];
      case 'ytd': return [y + '-01-01', today];
      case 'custom': return [state.from || null, state.to || null];
      default: return [null, null];
    }
  }
  function bySymbol(recs) { return state.symbol ? recs.filter(function (r) { return r.symbol === state.symbol; }) : recs; }
  function filtered() {
    var b = rangeBounds();
    return bySymbol(pageRecords()).filter(function (r) { return (!b[0] || r.date >= b[0]) && (!b[1] || r.date <= b[1]); });
  }

  /* ================================================================== shell */
  function parseHash() {
    var p = location.hash.replace(/^#\/?/, '').split('/');
    var page = PAGES[p[0]] ? p[0] : 'dashboard';
    var tabs = PAGES[page].tabs;
    var tab = tabs ? (tabs.indexOf(p[1]) !== -1 ? p[1] : 'overview') : 'overview';
    if (page !== state.page) { state.symbol = ''; state.calMonth = null; }
    state.page = page; state.tab = tab;
  }
  function go(page, tab) {
    var target = '#/' + page + (PAGES[page].tabs ? '/' + (tab || 'overview') : '');
    if (location.hash === target) render(); else location.hash = target;
  }

  function renderNav() {
    $('nav').innerHTML = Object.keys(PAGES).map(function (k) {
      return '<button type="button" class="nav-item' + (k === state.page ? ' active' : '') + '" data-action="nav" data-page="' + k + '"' +
        (k === state.page ? ' aria-current="page"' : '') + '>' + icon(k, 20) + '<span>' + esc(PAGES[k].title) + '</span></button>';
    }).join('');
  }
  function renderSync() {
    var el = $('sync'), cls = 'live', text;
    var time = state.lastSync ? state.lastSync.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '';
    if (state.status === 'loading' || state.status === 'cached') { cls = 'wait'; text = 'Connecting to Google Sheets…'; }
    else if (state.status === 'error') { cls = 'bad'; text = 'Not connected'; }
    else if (state.status === 'offline') { cls = 'bad'; text = 'Offline — showing data from ' + time; }
    else if (state.sample) { cls = 'warn'; text = 'Connected · sheet is empty, sample data shown'; }
    else text = 'Live · updated ' + time;
    el.className = 'sync ' + cls;
    el.innerHTML = '<i></i><span>' + esc(text) + '</span>';
    var mini = $('syncMini');
    mini.className = 'sync sync-mini ' + cls;
    mini.innerHTML = el.innerHTML;
  }
  function renderHeader() {
    var page = PAGES[state.page], recs = pageRecords();
    $('pageTitle').textContent = page.title;
    document.title = page.title + (PAGES[state.page].tabs ? ' · ' + TAB_LABEL[state.tab] : '') + ' — Wealth Trader Journal';
    var b = rangeBounds(), span = '';
    if (state.tab !== 'calendar') {
      var label = RANGES.filter(function (r) { return r[0] === state.range; })[0][1];
      span = state.range === 'custom' ? (b[0] ? WT.fmtDate(b[0]) : 'Start') + ' → ' + (b[1] ? WT.fmtDate(b[1]) : 'Today') : label;
    }
    $('pageSub').textContent = page.sub + (span ? ' · ' + span : '') + (state.symbol ? ' · ' + state.symbol : '');

    var symbols = {};
    recs.forEach(function (r) { symbols[r.symbol] = 1; });
    var html = '';
    if (state.tab !== 'calendar') {
      html += '<label class="select"><span class="sr">Date range</span><select id="fRange">' + RANGES.map(function (r) {
        return '<option value="' + r[0] + '"' + (r[0] === state.range ? ' selected' : '') + '>' + r[1] + '</option>';
      }).join('') + '</select></label>';
      if (state.range === 'custom') {
        html += '<label class="select date"><span class="sr">From</span><input id="fFrom" type="date" value="' + esc(state.from) + '"></label>' +
          '<label class="select date"><span class="sr">To</span><input id="fTo" type="date" value="' + esc(state.to) + '"></label>';
      }
    }
    html += '<label class="select"><span class="sr">Instrument</span><select id="fSymbol"><option value="">All instruments</option>' +
      Object.keys(symbols).sort().map(function (s) {
        return '<option value="' + esc(s) + '"' + (s === state.symbol ? ' selected' : '') + '>' + esc(s) + '</option>';
      }).join('') + '</select></label>';
    $('filters').innerHTML = html;
  }
  function renderNotice() {
    var html = '';
    var sheet = 'https://docs.google.com/spreadsheets/d/' + CFG.sheetId + '/edit';
    if (state.sample) {
      html = '<div class="notice warn"><b>Sample data.</b> Your Google Sheet has no trades yet, so these numbers are examples. ' +
        'They disappear by themselves as soon as you enter your first row. <a href="' + sheet + '" target="_blank" rel="noopener">Open the sheet</a></div>';
    } else if (state.status === 'offline') {
      html = '<div class="notice bad"><b>Could not refresh.</b> ' + esc(state.error) + ' Showing the last data that loaded. ' +
        '<button type="button" class="link" data-action="refresh">Try again</button></div>';
    }
    if (state.limited && state.status === 'live' && location.protocol === 'file:') {
      html += '<div class="notice"><b>Opened as a file.</b> It works, but for the most reliable reading of your sheet open it with <b>start-dashboard.bat</b> or from the hosted link.</div>';
    }
    $('notice').innerHTML = html;
  }
  function renderTabs() {
    var tabs = PAGES[state.page].tabs, el = $('tabs');
    el.hidden = !tabs;
    if (!tabs) return;
    el.innerHTML = tabs.map(function (t) {
      return '<button type="button" role="tab" class="tab' + (t === state.tab ? ' active' : '') + '" aria-selected="' + (t === state.tab) +
        '" data-action="tab" data-tab="' + t + '">' + TAB_LABEL[t] + '</button>';
    }).join('');
  }

  function render() {
    renderNav(); renderSync(); renderHeader(); renderNotice(); renderTabs();
    var view = $('view');
    mounts = [];
    if (!state.loadedOnce) {
      view.innerHTML = state.status === 'error' ? errorHTML() : '<div class="loading"><i class="spinner"></i><p>Reading your Google Sheet…</p></div>';
    } else if (state.page === 'dashboard') view.innerHTML = viewDashboard();
    else if (state.tab === 'calendar') view.innerHTML = viewCalendar();
    else if (state.tab === 'trades') view.innerHTML = viewTrades();
    else view.innerHTML = viewOverview();
    runMounts();
    if (state.drawer) renderDrawer();
  }
  function runMounts() { mounts.forEach(function (fn) { fn(); }); }
  function errorHTML() {
    var local = location.protocol === 'file:';
    return '<div class="card error-card"><h2>Could not read the Google Sheet</h2><p>' + esc(state.error) + '</p>' +
      '<p>Check your internet connection and that the sheet is still shared as “Anyone with the link can view”.</p>' +
      (local ? '<p>If it keeps failing, double-click <b>start-dashboard.bat</b> in the project folder instead of opening index.html.</p>' : '') +
      '<button type="button" class="btn primary" data-action="refresh">Try again</button></div>';
  }

  /* ================================================================== building blocks */
  function card(title, sub, body, cls) {
    return '<section class="card ' + (cls || '') + '"><header class="card-head"><h2>' + esc(title) + '</h2>' +
      (sub ? '<p>' + esc(sub) + '</p>' : '') + '</header>' + body + '</section>';
  }
  var slotId = 0;
  function chartSlot(fn, cls) {
    var id = 'slot' + ++slotId;
    mounts.push(function () { var el = $(id); if (el) fn(el); });
    return '<div id="' + id + '" class="chart-slot ' + (cls || '') + '"></div>';
  }
  function sparkline(values, tone) {
    if (!values || values.length < 2) return '';
    var min = Math.min.apply(null, values.concat([0])), max = Math.max.apply(null, values.concat([0])), span = max - min || 1;
    var W = 240, H = 70, n = values.length;
    var pts = values.map(function (v, i) { return ((i / (n - 1)) * W).toFixed(1) + ',' + (4 + (1 - (v - min) / span) * (H - 8)).toFixed(1); });
    return '<svg class="spark ' + tone + '" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<polygon points="0,' + H + ' ' + pts.join(' ') + ' ' + W + ',' + H + '"/><path d="M' + pts.join('L') + '"/></svg>';
  }
  function kpi(o) {
    return '<div class="kpi' + (o.hero ? ' hero ' + (o.tone || '') : '') + '"><span class="kpi-label">' + esc(o.label) + '</span>' +
      '<strong class="kpi-value ' + (o.tone || '') + '">' + esc(o.value) + '</strong>' +
      '<span class="kpi-sub">' + esc(o.sub || '') + '</span>' + (o.spark || '') + '</div>';
  }
  function ratio(v) { return v == null || !isFinite(v) ? '—' : v.toFixed(2); }
  function plural(n, one, many) { return WT.num(n, 0) + ' ' + (n === 1 ? one : many || one + 's'); }

  function kpis(s, book) {
    var isIndian = book === 'indian';
    var streak = s.streak > 0 ? plural(s.streak, 'green day') : s.streak < 0 ? plural(-s.streak, 'red day') : 'Flat';
    return '<section class="kpis">' +
      kpi({ hero: true, label: 'Net profit and loss', value: money(s.net, { signed: true }), tone: WT.tone(s.net),
        sub: (isIndian && s.hasPts ? WT.fmtPts(s.pts) + ' · ' : '') + plural(s.tradingDays, 'trading day') + ' · ' + plural(s.trades, 'trade'),
        spark: sparkline([0].concat(s.equity.map(function (e) { return e.value; })), WT.tone(s.net)) }) +
      kpi({ label: 'Win rate', value: WT.pct(s.winRate),
        sub: isIndian ? plural(s.wins, 'target hit') + ' · ' + plural(s.losses, 'stop-loss', 'stop-losses') : WT.num(s.wins, 0) + ' wins · ' + WT.num(s.losses, 0) + ' losses' }) +
      kpi({ label: 'Profit factor', value: s.profitFactor == null ? (s.gp > 0 ? 'No losses' : '—') : ratio(s.profitFactor), sub: 'Gross profit ÷ gross loss' }) +
      kpi({ label: 'Expectancy', value: money(s.expectancy, { signed: true }), tone: WT.tone(s.expectancy || 0), sub: 'Average result per trade' }) +
      kpi({ label: 'Max drawdown', value: s.maxDrawdown ? money(-s.maxDrawdown) : '₹0', tone: s.maxDrawdown ? 'down' : '', sub: 'Biggest fall from a peak' }) +
      kpi({ label: 'Payoff ratio', value: ratio(s.payoff),
        sub: 'Win ' + money(s.avgWin, { compact: true }) + ' · loss ' + money(s.avgLoss, { compact: true }) }) +
      kpi({ label: 'Average day', value: money(s.avgDay, { signed: true }), tone: WT.tone(s.avgDay || 0), sub: 'Net result per trading day' }) +
      kpi({ label: 'Green days', value: s.greenDays + ' / ' + s.tradingDays, sub: WT.pct(s.dayWinRate) + ' of days profitable' }) +
      kpi({ label: 'Current streak', value: streak, tone: s.streak > 0 ? 'up' : s.streak < 0 ? 'down' : '',
        sub: 'Longest: ' + s.bestStreak + ' green · ' + s.worstStreak + ' red' }) +
      '</section>';
  }

  function winLossText(g) { var t = g.wins + g.losses; return t ? WT.pct(g.wins / t) + ' win rate' : 'No closed trades'; }
  function pnlRows(g, unit) {
    return [['Net', money(g.net, { signed: true }), WT.tone(g.net)]].concat(
      g.hasPts && state.page === 'indian' ? [['Points', WT.fmtPts(g.pts), WT.tone(g.pts)]] : [], [[unit || 'Trades', WT.num(g.trades, 0)], ['Wins / losses', g.wins + ' / ' + g.losses]]);
  }

  function equityCard(s, height) {
    return card('Equity curve', 'Running total of net profit and loss, day by day', chartSlot(function (el) {
      WT.lineChart(el, {
        label: 'Equity curve', height: height || 300,
        // the curve starts from zero, before the first trading day
        points: (s.equity.length ? [{ label: 'Start', value: 0, day: 0, date: null }] : []).concat(
          s.equity.map(function (e) { return { label: WT.fmtDate(e.date, 'short'), value: e.value, day: e.day, date: e.date }; })),
        tooltip: function (p) {
          if (!p.date) return WT.tipHTML('Start', [['Equity', '₹0']]);
          return WT.tipHTML(WT.fmtDate(p.date), [['Equity', money(p.value, { signed: true }), WT.tone(p.value)], ['That day', money(p.day, { signed: true }), WT.tone(p.day)]]);
        },
        onClick: function (p) { if (p.date) openDay(p.date); }
      });
    }));
  }
  function dailyCard(s) {
    return card('Daily profit and loss', 'Each bar is one trading day. Click a bar to open that day.', chartSlot(function (el) {
      WT.columnChart(el, {
        label: 'Daily profit and loss', height: 240, labelGap: 60,
        items: s.days.map(function (d) { return { label: WT.fmtDate(d.date, 'short'), value: d.net, d: d }; }),
        tooltip: function (it) { return WT.tipHTML(WT.fmtDate(it.d.date), pnlRows(it.d)); },
        onClick: function (it) { openDay(it.d.date); }
      });
    }));
  }
  function instrumentCard(recs) {
    var groups = WT.groupSum(recs, function (r) { return r.symbol; }).sort(function (a, b) { return b.net - a.net; });
    if (groups.length > 12) { // keep the best and worst, fold the middle
      var keep = groups.slice(0, 7).concat(groups.slice(-4)), mid = groups.slice(7, -4);
      var other = mid.reduce(function (o, g) { o.net += g.net; o.trades += g.trades; o.wins += g.wins; o.losses += g.losses; return o; },
        { key: 'Other (' + mid.length + ')', net: 0, trades: 0, wins: 0, losses: 0 });
      groups = keep.concat([other]);
    }
    return card('By instrument', 'Where the money is made and lost', chartSlot(function (el) {
      WT.barList(el, {
        items: groups.map(function (g) { return { label: g.key, value: g.net, g: g }; }),
        tooltip: function (it) { return WT.tipHTML(it.label, pnlRows(it.g).concat([['Win rate', winLossText(it.g).replace(' win rate', '')]])); }
      });
    }));
  }
  function weekdayCard(recs) {
    var groups = {}, order = [1, 2, 3, 4, 5, 6, 0];
    WT.groupSum(recs, function (r) { return WT.dateOf(r.date).getDay(); }).forEach(function (g) { groups[g.key] = g; });
    var items = order.filter(function (d) { return d >= 1 && d <= 5 || groups[d]; }).map(function (d) {
      var g = groups[d] || { net: 0, trades: 0, wins: 0, losses: 0 };
      return { label: WT.DOW[d], value: g.net, g: g };
    });
    return card('By weekday', 'Which days of the week work for you', chartSlot(function (el) {
      WT.columnChart(el, { label: 'Profit and loss by weekday', height: 220, items: recs.length ? items : [],
        tooltip: function (it) { return WT.tipHTML(it.label, pnlRows(it.g)); } });
    }));
  }
  function monthlyCard(recs) {
    var groups = WT.groupSum(recs, function (r) { return r.date.slice(0, 7); }).sort(function (a, b) { return a.key < b.key ? -1 : 1; });
    return card('Month by month', 'Net result of each month', chartSlot(function (el) {
      WT.columnChart(el, { label: 'Profit and loss by month', height: 220,
        items: groups.map(function (g) { return { label: WT.MON[+g.key.slice(5) - 1] + ' ' + g.key.slice(2, 4), value: g.net, g: g, full: WT.MONTH_FULL[+g.key.slice(5) - 1] + ' ' + g.key.slice(0, 4) }; }),
        tooltip: function (it) { return WT.tipHTML(it.full, pnlRows(it.g)); } });
    }));
  }
  function splitCard(s, book) {
    var isIndian = book === 'indian';
    var rows = [
      ['Average win', money(s.avgWin)], ['Average loss', money(s.avgLoss)], ['Payoff ratio', ratio(s.payoff)],
      ['Average day', money(s.avgDay, { signed: true }), WT.tone(s.avgDay || 0)],
      ['Best day', s.best ? money(s.best.net, { signed: true }) : '—', s.best ? WT.tone(s.best.net) : '', s.best && s.best.date],
      ['Worst day', s.worst ? money(s.worst.net, { signed: true }) : '—', s.worst ? WT.tone(s.worst.net) : '', s.worst && s.worst.date]
    ];
    if (isIndian && s.hasPts) {
      rows.unshift(['Net points', WT.fmtPts(s.pts), WT.tone(s.pts)], ['Points per trade', s.trades ? WT.fmtPts(s.pts / s.trades) : '—', WT.tone(s.pts)]);
    }
    if (book === 'vwap') {
      var recs = [].concat.apply([], s.days.map(function (d) { return d.entries; }));
      var rs = recs.filter(function (r) { return r.r != null; }), holds = recs.filter(function (r) { return r.hold != null; });
      var avgR = rs.length ? rs.reduce(function (a, r) { return a + r.r; }, 0) / rs.length : null;
      rows.push(['Average R multiple', WT.fmtR(avgR), avgR == null ? '' : WT.tone(avgR)]);
      rows.push(['Average holding time', holds.length ? WT.fmtDuration(Math.round(holds.reduce(function (a, r) { return a + r.hold; }, 0) / holds.length)) : '—']);
    }
    var body = chartSlot(function (el) {
      WT.segmentBar(el, [{ label: isIndian ? 'Target hits' : 'Wins', value: s.wins, cls: 'up' }, { label: isIndian ? 'Stop-loss hits' : 'Losses', value: s.losses, cls: 'down' }]);
    }, 'tight') + '<dl class="stat-list">' + rows.map(function (r) {
      var val = '<b class="' + (r[2] || '') + '">' + esc(r[1]) + '</b>';
      return '<div><dt>' + esc(r[0]) + (r[3] ? ' <span>' + esc(WT.fmtDate(r[3], 'short')) + '</span>' : '') + '</dt><dd>' +
        (r[3] ? '<button type="button" class="link" data-action="day" data-date="' + r[3] + '">' + val + '</button>' : val) + '</dd></div>';
    }).join('') + '</dl>';
    return card(isIndian ? 'Targets vs stop-losses' : 'Wins vs losses', 'Your edge at a glance', body);
  }

  /* ================================================================== dashboard */
  function viewDashboard() {
    var recs = filtered(), s = WT.computeStats(recs);
    if (!pageRecords().length) return emptyBook();
    var books = ['indian', 'vwap'].map(function (b) {
      var bs = WT.computeStats(recs.filter(function (r) { return r.book === b; }));
      return '<button type="button" class="book-row" data-action="nav" data-page="' + b + '">' +
        '<span class="book-icon">' + icon(b, 20) + '</span>' +
        '<span class="book-name"><b>' + esc(CFG.tabs[b].label) + '</b><small>' + plural(bs.count, b === 'indian' ? 'session' : 'trade') + ' · ' + WT.pct(bs.winRate) + ' win rate · PF ' + ratio(bs.profitFactor) + '</small></span>' +
        '<strong class="' + WT.tone(bs.net) + '">' + money(bs.net, { signed: true, compact: true }) + '</strong></button>';
    }).join('');
    var recent = s.days.slice(-8).reverse().map(function (d) {
      return '<button type="button" class="day-row" data-action="day" data-date="' + d.date + '">' +
        '<span class="day-date"><b>' + WT.fmtDate(d.date, 'short') + '</b><small>' + WT.fmtDate(d.date, 'dow') + '</small></span>' +
        '<span class="day-info">' + plural(d.trades, 'trade') + ' · ' + d.wins + 'W / ' + d.losses + 'L</span>' +
        '<strong class="' + WT.tone(d.net) + '">' + money(d.net, { signed: true }) + '</strong></button>';
    }).join('') || '<div class="chart-empty">No trades in this range</div>';

    return kpis(s, 'all') +
      '<div class="grid two-one">' + equityCard(s, 420) +
      '<div class="stack">' + card('Books', 'Open a book for its full breakdown', '<div class="rows">' + books + '</div>') + monthlyCard(recs) + '</div></div>' +
      '<div class="grid two-one">' + calendarCard(bySymbol(pageRecords()), true) +
      card('Recent days', 'Click a day to see what you did', '<div class="rows">' + recent + '</div>') + '</div>';
  }
  function emptyBook() {
    return '<div class="card error-card"><h2>No trades here yet</h2><p>Enter a row in this tab of your Google Sheet (with a date) and it will appear here within about a minute.</p></div>';
  }

  /* ================================================================== book overview */
  function viewOverview() {
    var book = state.page, recs = filtered(), s = WT.computeStats(recs);
    if (!pageRecords().length) return emptyBook();
    var extra;
    if (book === 'indian') {
      var opt = WT.groupSum(recs, function (r) { return r.option || 'Not tagged'; }).sort(function (a, b) { return b.net - a.net; });
      extra = card('Calls vs puts', 'Result by the option side you traded', chartSlot(function (el) {
        WT.barList(el, { items: opt.map(function (g) { return { label: g.key, value: g.net, g: g }; }),
          tooltip: function (it) { return WT.tipHTML(it.label, pnlRows(it.g).concat([['Sessions', String(it.g.count)]])); } });
      })) + monthlyCard(recs);
    } else {
      var setup = WT.groupSum(recs, function (r) {
        return r.side && r.vwapPos ? r.side + (r.vwapPos === 'At VWAP' ? ' at VWAP' : ' ' + r.vwapPos.toLowerCase() + ' VWAP') : '';
      }).sort(function (a, b) { return b.net - a.net; });
      var hours = {};
      WT.groupSum(recs, function (r) { return r.entryTime == null ? '' : Math.floor(r.entryTime / 60); }).forEach(function (g) { hours[g.key] = g; });
      var hourKeys = Object.keys(hours).map(Number).sort(function (a, b) { return a - b; });
      extra = card('By VWAP setup', 'Trading with or against VWAP', chartSlot(function (el) {
        WT.barList(el, { items: setup.map(function (g) { return { label: g.key, value: g.net, g: g }; }), emptyText: 'Fill in Side and Price vs VWAP to see this',
          tooltip: function (it) { return WT.tipHTML(it.label, pnlRows(it.g).concat([['Win rate', winLossText(it.g).replace(' win rate', '')]])); } });
      })) + card('By entry hour', 'When your entries pay', chartSlot(function (el) {
        WT.columnChart(el, { label: 'Profit and loss by entry hour', height: 220, emptyText: 'Fill in Entry Time to see this',
          items: hourKeys.map(function (h) { return { label: ((h + 11) % 12 + 1) + (h >= 12 ? ' PM' : ' AM'), value: hours[h].net, g: hours[h] }; }),
          tooltip: function (it) { return WT.tipHTML('Entries at ' + it.label, pnlRows(it.g)); } });
      }));
    }
    return kpis(s, book) +
      '<div class="grid two-one">' + equityCard(s) + splitCard(s, book) + '</div>' +
      dailyCard(s) +
      '<div class="grid two">' + instrumentCard(recs) + weekdayCard(recs) + '</div>' +
      '<div class="grid two">' + extra + '</div>';
  }

  /* ================================================================== calendar */
  function defaultMonth(recs) {
    var latest = recs.reduce(function (m, r) { return r.date > m ? r.date : m; }, '');
    return (latest || WT.todayIso()).slice(0, 7);
  }
  function calendarCard(recs, compact) {
    if (!state.calMonth) state.calMonth = defaultMonth(recs);
    var key = state.calMonth, y = +key.slice(0, 4), m = +key.slice(5) - 1;
    var byDay = WT.groupByDay(recs.filter(function (r) { return r.date.slice(0, 7) === key; }));
    var days = Object.keys(byDay).map(function (k) { return byDay[k]; });
    var maxAbs = days.reduce(function (mx, d) { return Math.max(mx, Math.abs(d.net)); }, 0) || 1;
    var monthNet = days.reduce(function (a, d) { return a + d.net; }, 0);
    var today = WT.todayIso();
    var first = new Date(y, m, 1), offset = (first.getDay() + 6) % 7, total = new Date(y, m + 1, 0).getDate();
    var html = '<div class="cal' + (compact ? ' compact' : '') + '"><div class="cal-head">' +
      ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(function (d) { return '<span>' + d + '</span>'; }).join('') + '<span class="cal-weekhead">Week</span></div>';
    var cells = offset + total, weeks = Math.ceil(cells / 7), wk = 0;
    for (var w = 0; w < weeks; w++) {
      var weekNet = 0, weekDays = 0, row = '';
      for (var c = 0; c < 7; c++) {
        var dayNum = w * 7 + c - offset + 1;
        if (dayNum < 1 || dayNum > total) { row += '<div class="cal-cell out"></div>'; continue; }
        var iso = y + '-' + WT.pad2(m + 1) + '-' + WT.pad2(dayNum), d = byDay[iso];
        var cls = (iso === today ? ' today' : '') + (c > 4 ? ' weekend' : '');
        if (d) {
          weekNet += d.net; weekDays++;
          var a = (0.14 + 0.34 * Math.sqrt(Math.abs(d.net) / maxAbs)).toFixed(2);
          row += '<button type="button" class="cal-cell has ' + WT.tone(d.net) + cls + '" style="--a:' + a + '" data-action="day" data-date="' + iso + '"' +
            ' aria-label="' + esc(WT.fmtDate(iso, 'long') + ': ' + money(d.net, { signed: true }) + (d.hasPts && state.page === 'indian' ? ', ' + WT.fmtPts(d.pts) : '') + ', ' + plural(d.trades, 'trade')) + '">' +
            '<span class="cal-num">' + dayNum + '</span><span class="cal-net">' + money(d.net, { signed: true, compact: true }) + '</span>' +
            '<span class="cal-meta">' + (d.hasPts && state.page === 'indian' ? WT.fmtPts(d.pts) : plural(d.trades, 'trade')) + '</span></button>';
        } else row += '<div class="cal-cell' + cls + '"><span class="cal-num">' + dayNum + '</span></div>';
      }
      wk++;
      row += '<div class="cal-week">' + (weekDays ? '<span>Week ' + wk + '</span><b class="' + WT.tone(weekNet) + '">' + money(weekNet, { signed: true, compact: true }) + '</b><small>' + plural(weekDays, 'day') + '</small>'
        : '<span>Week ' + wk + '</span><small>—</small>') + '</div>';
      html += '<div class="cal-row">' + row + '</div>';
    }
    html += '</div><div class="legend cal-legend"><span class="legend-item"><i class="swatch up"></i>Profit day</span><span class="legend-item"><i class="swatch down"></i>Loss day</span><span class="legend-item muted">Darker = bigger. Click a day for details.</span></div>';

    var head = '<header class="card-head cal-top"><div><h2>' + WT.MONTH_FULL[m] + ' ' + y + '</h2><p>' +
      (days.length ? plural(days.length, 'trading day') + ' · <b class="' + WT.tone(monthNet) + '">' + money(monthNet, { signed: true }) + '</b>' : 'No trades this month') + '</p></div>' +
      '<div class="cal-nav"><button type="button" class="btn icon" data-action="cal" data-step="-1" aria-label="Previous month">' + icon('prev') + '</button>' +
      '<button type="button" class="btn small" data-action="cal" data-step="0">Today</button>' +
      '<button type="button" class="btn icon" data-action="cal" data-step="1" aria-label="Next month">' + icon('next') + '</button></div></header>';
    return '<section class="card cal-card">' + head + html + '</section>';
  }
  function viewCalendar() {
    var recs = bySymbol(pageRecords());
    if (!pageRecords().length) return emptyBook();
    var cal = calendarCard(recs, false), key = state.calMonth;
    var monthRecs = recs.filter(function (r) { return r.date.slice(0, 7) === key; }), s = WT.computeStats(monthRecs);
    var rows = [
      ['Net result', money(s.net, { signed: true }), WT.tone(s.net)], ['Trading days', String(s.tradingDays)],
      ['Green / red days', s.greenDays + ' / ' + s.redDays], ['Win rate', WT.pct(s.winRate)], ['Profit factor', ratio(s.profitFactor)],
      ['Average day', money(s.avgDay, { signed: true }), WT.tone(s.avgDay || 0)],
      ['Best day', s.best ? money(s.best.net, { signed: true }) : '—', s.best ? WT.tone(s.best.net) : '', s.best && s.best.date],
      ['Worst day', s.worst ? money(s.worst.net, { signed: true }) : '—', s.worst ? WT.tone(s.worst.net) : '', s.worst && s.worst.date]
    ];
    var summary = '<dl class="stat-list">' + rows.map(function (r) {
      var val = '<b class="' + (r[2] || '') + '">' + esc(r[1]) + '</b>';
      return '<div><dt>' + esc(r[0]) + (r[3] ? ' <span>' + esc(WT.fmtDate(r[3], 'short')) + '</span>' : '') + '</dt><dd>' +
        (r[3] ? '<button type="button" class="link" data-action="day" data-date="' + r[3] + '">' + val + '</button>' : val) + '</dd></div>';
    }).join('') + '</dl>';
    var list = s.days.slice().reverse().map(function (d) {
      return '<button type="button" class="day-row" data-action="day" data-date="' + d.date + '">' +
        '<span class="day-date"><b>' + WT.fmtDate(d.date, 'short') + '</b><small>' + WT.fmtDate(d.date, 'dow') + '</small></span>' +
        '<span class="day-info">' + esc(d.entries.map(function (e) { return e.symbol; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).slice(0, 3).join(', ')) + '</span>' +
        '<strong class="' + WT.tone(d.net) + '">' + money(d.net, { signed: true }) + '</strong></button>';
    }).join('') || '<div class="chart-empty">No trades this month</div>';
    return '<div class="grid two-one">' + cal + '<div class="stack">' +
      card('Month summary', WT.MONTH_FULL[+key.slice(5) - 1] + ' ' + key.slice(0, 4), summary) +
      card('Days traded', 'Newest first', '<div class="rows scroll">' + list + '</div>') + '</div></div>';
  }

  /* ================================================================== trades table */
  var price = function (v) { return v == null ? '—' : WT.num(v); };
  var dash = function (v) { return v == null || v === '' ? '—' : esc(v); };
  var COLS = {
    indian: [
      { k: 'date', label: 'Date', val: function (r) { return r.date; }, html: function (r) { return WT.fmtDate(r.date); } },
      { k: 'symbol', label: 'Instrument', val: function (r) { return r.symbol; }, html: function (r) { return '<b>' + esc(r.symbol) + '</b>'; } },
      { k: 'option', label: 'Side', val: function (r) { return r.option; }, html: function (r) { return r.option ? '<span class="badge">' + esc(r.option) + '</span>' : '—'; } },
      { k: 'lots', label: 'Lots', num: 1, val: function (r) { return r.lots || 0; }, html: function (r) { return r.lots == null ? '—' : WT.num(r.lots) + (r.lotSize ? ' × ' + WT.num(r.lotSize) : ''); } },
      { k: 'trades', label: 'Trades', num: 1, val: function (r) { return r.trades; }, html: function (r) { return WT.num(r.trades, 0); } },
      { k: 'tp', label: 'Target', num: 1, val: function (r) { return r.tp || 0; }, html: function (r) { return dash(r.tp); } },
      { k: 'sl', label: 'Stop', num: 1, val: function (r) { return r.sl || 0; }, html: function (r) { return dash(r.sl); } },
      { k: 'entry', label: 'Entry', num: 1, val: function (r) { return parseFloat(r.entry) || 0; }, html: function (r) { return dash(r.entry); } },
      { k: 'exit', label: 'Exit', num: 1, val: function (r) { return parseFloat(r.exit) || 0; }, html: function (r) { return dash(r.exit); } },
      { k: 'pts', label: 'Points', num: 1, val: function (r) { return r.pts == null ? -1e12 : r.pts; }, html: function (r) { return r.pts == null ? '—' : '<span class="' + WT.tone(r.pts) + '">' + WT.fmtPts(r.pts, false) + '</span>'; } },
      { k: 'profit', label: 'Profit ₹', num: 1, val: function (r) { return r.profit || 0; }, html: function (r) { return r.profit ? money(r.profit) : '—'; } },
      { k: 'loss', label: 'Loss ₹', num: 1, val: function (r) { return r.loss || 0; }, html: function (r) { return r.loss ? money(r.loss) : '—'; } },
      { k: 'net', label: 'Net ₹', num: 1, val: function (r) { return r.net; }, html: function (r) { return '<b class="' + WT.tone(r.net) + '">' + money(r.net, { signed: true }) + '</b>'; } },
      { k: 'links', label: 'Media', val: function (r) { return r.links.length; }, html: function (r) { return r.links.length ? '<span class="media-flag" title="Recording attached">' + icon('clip', 15) + r.links.length + '</span>' : ''; } },
      { k: 'remarks', label: 'Remarks', val: function (r) { return r.remarks; }, html: function (r) { return '<span class="clip" title="' + esc(r.remarks) + '">' + esc(r.remarks) + '</span>'; } }
    ],
    vwap: [
      { k: 'date', label: 'Date', val: function (r) { return r.date + WT.pad2(Math.floor((r.entryTime || 0) / 60)) + WT.pad2((r.entryTime || 0) % 60); }, html: function (r) { return WT.fmtDate(r.date); } },
      { k: 'symbol', label: 'Symbol', val: function (r) { return r.symbol; }, html: function (r) { return '<b>' + esc(r.symbol) + '</b>'; } },
      { k: 'side', label: 'Side', val: function (r) { return r.side; }, html: function (r) { return r.side ? '<span class="badge ' + (r.side === 'Buy' ? 'buy' : 'sell') + '">' + r.side + '</span>' : '—'; } },
      { k: 'entryTime', label: 'In', num: 1, val: function (r) { return r.entryTime || 0; }, html: function (r) { return WT.fmtMinutes(r.entryTime); } },
      { k: 'entry', label: 'Entry', num: 1, val: function (r) { return r.entry || 0; }, html: function (r) { return price(r.entry); } },
      { k: 'qty', label: 'Qty', num: 1, val: function (r) { return r.qty || 0; }, html: function (r) { return r.qty == null ? '—' : WT.num(r.qty); } },
      { k: 'sl', label: 'Stop', num: 1, val: function (r) { return r.sl || 0; }, html: function (r) { return price(r.sl); } },
      { k: 'exitTime', label: 'Out', num: 1, val: function (r) { return r.exitTime || 0; }, html: function (r) { return WT.fmtMinutes(r.exitTime); } },
      { k: 'exit', label: 'Exit', num: 1, val: function (r) { return r.exit || 0; }, html: function (r) { return price(r.exit); } },
      { k: 'net', label: 'Net', num: 1, val: function (r) { return r.net; }, html: function (r) { return r.open ? '<span class="badge">Open</span>' : '<b class="' + WT.tone(r.net) + '">' + money(r.net, { signed: true }) + '</b>'; } },
      { k: 'r', label: 'R', num: 1, val: function (r) { return r.r == null ? -999 : r.r; }, html: function (r) { return WT.fmtR(r.r); } },
      { k: 'vwapPos', label: 'vs VWAP', val: function (r) { return r.vwapPos; }, html: function (r) { return dash(r.vwapPos); } },
      { k: 'remarks', label: 'Remarks', val: function (r) { return r.remarks; }, html: function (r) { return '<span class="clip" title="' + esc(r.remarks) + '">' + esc(r.remarks) + '</span>'; } }
    ]
  };
  var PAGE_SIZE = 25;
  function tableRows(book) {
    var t = state.table[book], cols = COLS[book], q = t.q.trim().toLowerCase();
    var recs = filtered();
    if (q) recs = recs.filter(function (r) {
      return (r.symbol + ' ' + r.remarks + ' ' + WT.fmtDate(r.date) + ' ' + (r.option || '') + ' ' + (r.side || '') + ' ' + (r.vwapPos || '')).toLowerCase().indexOf(q) !== -1;
    });
    var c = cols.filter(function (x) { return x.k === t.sort; })[0] || cols[0];
    recs = recs.slice().sort(function (a, b) {
      var x = c.val(a), y = c.val(b);
      return (x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : 1) * t.dir;
    });
    return recs;
  }
  function viewTrades() {
    var book = state.page;
    if (!pageRecords().length) return emptyBook();
    var t = state.table[book];
    return '<section class="card table-card"><div class="table-tools">' +
      '<label class="search"><span class="sr">Search trades</span><input id="tableSearch" type="search" placeholder="Search instrument, remarks, date…" value="' + esc(t.q) + '"></label>' +
      '<button type="button" class="btn small" data-action="export">Download CSV</button></div>' +
      '<div id="tableBody">' + tableHTML(book) + '</div></section>';
  }
  function visibleCols(book) {
    var hasMedia = state.data[book].some(function (r) { return r.links.length; });
    var hasPts = state.data[book].some(function (r) { return r.pts != null; });
    return COLS[book].filter(function (c) { return (c.k !== 'links' || hasMedia) && (c.k !== 'pts' || hasPts); });
  }
  function tableHTML(book) {
    var t = state.table[book], cols = visibleCols(book), recs = tableRows(book);
    var pages = Math.max(1, Math.ceil(recs.length / PAGE_SIZE));
    if (t.page >= pages) t.page = pages - 1;
    var slice = recs.slice(t.page * PAGE_SIZE, (t.page + 1) * PAGE_SIZE);
    var net = recs.reduce(function (a, r) { return a + r.net; }, 0);
    if (!recs.length) return '<div class="chart-empty">No trades match</div>';
    return '<div class="table-wrap"><table class="table"><thead><tr>' + cols.map(function (c) {
      var on = c.k === t.sort;
      return '<th class="' + (c.num ? 'num' : '') + '" aria-sort="' + (on ? (t.dir > 0 ? 'ascending' : 'descending') : 'none') + '">' +
        '<button type="button" data-action="sort" data-key="' + c.k + '">' + c.label + '<i>' + (on ? (t.dir > 0 ? '▲' : '▼') : '') + '</i></button></th>';
    }).join('') + '</tr></thead><tbody>' + slice.map(function (r) {
      return '<tr data-action="day" data-date="' + r.date + '" data-focus="' + r.id + '" tabindex="0">' + cols.map(function (c) {
        return '<td class="' + (c.num ? 'num' : '') + '">' + c.html(r) + '</td>';
      }).join('') + '</tr>';
    }).join('') + '</tbody></table></div>' +
      '<div class="table-foot"><span>' + plural(recs.length, 'row') + ' · net <b class="' + WT.tone(net) + '">' + money(net, { signed: true }) + '</b></span>' +
      '<span class="pager"><button type="button" class="btn icon" data-action="page" data-step="-1"' + (t.page === 0 ? ' disabled' : '') + ' aria-label="Previous page">' + icon('prev') + '</button>' +
      '<span>Page ' + (t.page + 1) + ' of ' + pages + '</span>' +
      '<button type="button" class="btn icon" data-action="page" data-step="1"' + (t.page >= pages - 1 ? ' disabled' : '') + ' aria-label="Next page">' + icon('next') + '</button></span></div>';
  }
  function exportCsv() {
    var book = state.page, cols = COLS[book], recs = tableRows(book);
    var strip = function (h) { var d = document.createElement('div'); d.innerHTML = h; return d.textContent.replace(/−/g, '-'); };
    var q = function (s) { s = String(s); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    var lines = [cols.map(function (c) { return q(c.label); }).join(',')].concat(recs.map(function (r) {
      return cols.map(function (c) { return q(c.k === 'links' ? r.links.join(' ') : c.k === 'remarks' ? r.remarks : strip(c.html(r))); }).join(',');
    }));
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv' }));
    a.download = 'wealth-trader-' + book + '-' + WT.todayIso() + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  /* ================================================================== day details */
  var lastFocus = null;
  function openDay(date, focusId) {
    WT.tip.hide();
    if (!state.drawer) lastFocus = document.activeElement;
    state.drawer = { date: date, focus: focusId || null };
    renderDrawer();
    $('drawer').hidden = false; $('scrim').hidden = false;
    document.body.classList.add('drawer-open');
    var target = focusId && $('entry-' + focusId);
    if (target) { target.scrollIntoView({ block: 'center' }); target.classList.add('flash'); }
    else $('drawer').querySelector('.drawer-body').scrollTop = 0;
    $('drawer').querySelector('[data-action="close-drawer"]').focus({ preventScroll: true });
  }
  function closeDrawer() {
    if (!state.drawer) return;
    state.drawer = null;
    $('drawer').hidden = true; $('scrim').hidden = true;
    $('drawer').innerHTML = '';
    document.body.classList.remove('drawer-open');
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
  }
  function fact(label, value) { return '<div><dt>' + esc(label) + '</dt><dd>' + value + '</dd></div>'; }
  function mediaHTML(r) {
    if (!r.links.length) return '';
    return '<div class="media">' + r.links.map(function (u) {
      var info = WT.describeLink(u);
      if (!info) return '';
      return '<div class="media-item"><span class="media-name">' + icon('clip', 15) + esc(info.label) + '</span>' +
        (info.embed ? '<button type="button" class="btn small" data-action="preview" data-kind="' + info.kind + '" data-embed="' + esc(info.embed) + '">' + icon('play', 13) + 'Preview here</button>' : '') +
        '<a class="btn small" href="' + esc(info.url) + '" target="_blank" rel="noopener noreferrer">' + icon('link', 13) + 'Open</a>' +
        '<div class="media-frame" hidden></div></div>';
    }).join('') + '</div>';
  }
  function flag(v) { return /^(1|y|yes|true|✓)$/i.test(String(v).trim()) ? 'Yes' : dash(v); }
  function both(ptsV, inr, cls) { // "23 pts · ₹1,495"
    if (!inr && !ptsV) return '—';
    return '<span class="' + cls + '">' + (ptsV != null ? esc(WT.num(ptsV)) + ' pts <small>·</small> ' : '') + money(inr) + '</span>';
  }
  function entryIndian(r) {
    var qty = r.lots != null && r.lotSize != null ? r.lots * r.lotSize : null;
    return '<article class="entry" id="entry-' + r.id + '"><header><div class="entry-name"><strong>' + esc(r.symbol) + '</strong>' +
      (r.option ? '<span class="badge">' + esc(r.option) + '</span>' : '') + '</div>' +
      '<b class="entry-net ' + WT.tone(r.net) + '">' + money(r.net, { signed: true }) +
      (r.pts != null ? '<small>' + WT.fmtPts(r.pts) + '</small>' : '') + '</b></header>' +
      (r.pts != null && !r.noQty ? '<p class="calc">' + esc(WT.fmtPts(r.pts)) + ' × ' + WT.num(r.lotSize) + ' lot size × ' + WT.num(r.lots) + (r.lots === 1 ? ' lot' : ' lots') + ' = <b class="' + WT.tone(r.net) + '">' + money(r.net, { signed: true }) + '</b></p>' : '') +
      (r.noQty ? '<p class="calc warn">Lot Size or No. of Lots is missing in the sheet, so the rupee value could not be worked out from the points.</p>' : '') +
      '<dl class="facts">' +
      fact('Lots', r.lots == null ? '—' : WT.num(r.lots) + (r.lotSize ? ' × ' + WT.num(r.lotSize) + (qty ? ' = ' + WT.num(qty) + ' qty' : '') : '')) +
      fact('Trades taken', WT.num(r.trades, 0) + (r.buys != null || r.sells != null ? ' <small>(' + (r.buys || 0) + ' buy · ' + (r.sells || 0) + ' sell)</small>' : '')) +
      fact('Target hits', dash(r.tp)) + fact('Stop-loss hits', dash(r.sl)) +
      fact('Call', flag(r.call)) + fact('Put', flag(r.put)) +
      fact('Entry level', dash(r.entry)) + fact('Exit level', dash(r.exit)) +
      fact('Profit', both(r.ptsProfit, r.profit, 'up')) +
      fact('Loss', both(r.ptsLoss, r.loss, 'down')) +
      '</dl>' + (r.remarks ? '<p class="remarks">' + esc(r.remarks) + '</p>' : '') + mediaHTML(r) + '</article>';
  }
  function entryVwap(r) {
    var risk = r.entry != null && r.sl != null && r.qty ? Math.abs(r.entry - r.sl) * r.qty : null;
    return '<article class="entry" id="entry-' + r.id + '"><header><div class="entry-name"><strong>' + esc(r.symbol) + '</strong>' +
      (r.side ? '<span class="badge ' + (r.side === 'Buy' ? 'buy' : 'sell') + '">' + r.side + '</span>' : '') +
      (r.vwapPos ? '<span class="badge">' + esc(r.vwapPos === 'At VWAP' ? 'At VWAP' : r.vwapPos + ' VWAP') + '</span>' : '') + '</div>' +
      (r.open ? '<span class="badge">Open</span>' : '<b class="entry-net ' + WT.tone(r.net) + '">' + money(r.net, { signed: true }) + '</b>') + '</header>' +
      '<div class="path"><div><small>Entry</small><b>' + price(r.entry) + '</b><span>' + WT.fmtMinutes(r.entryTime) + '</span></div>' +
      '<i aria-hidden="true">→</i><div><small>Exit</small><b>' + price(r.exit) + '</b><span>' + WT.fmtMinutes(r.exitTime) + '</span></div>' +
      '<div class="path-hold"><small>Held</small><b>' + WT.fmtDuration(r.hold) + '</b></div></div>' +
      '<dl class="facts">' + fact('Quantity', r.qty == null ? '—' : WT.num(r.qty)) + fact('Stop loss', price(r.sl)) +
      fact('Risk taken', risk == null ? '—' : money(risk)) +
      fact('Result in R', r.r == null ? '—' : '<span class="' + WT.tone(r.r) + '">' + WT.fmtR(r.r) + '</span>') +
      '</dl>' + (r.remarks ? '<p class="remarks">' + esc(r.remarks) + '</p>' : '') + mediaHTML(r) + '</article>';
  }
  function renderDrawer() {
    var date = state.drawer.date, books = PAGES[state.page].books;
    var scope = pageRecords();
    var dates = Object.keys(WT.groupByDay(scope)).sort(), at = dates.indexOf(date);
    var recs = scope.filter(function (r) { return r.date === date; });
    var s = WT.computeStats(recs);
    var prev = at > 0 ? dates[at - 1] : (at === -1 ? dates.filter(function (d) { return d < date; }).pop() : null);
    var next = at !== -1 && at < dates.length - 1 ? dates[at + 1] : (at === -1 ? dates.filter(function (d) { return d > date; })[0] : null);
    var chip = function (l, v, tone) { return '<div class="chip"><small>' + l + '</small><b class="' + (tone || '') + '">' + v + '</b></div>'; };

    var sections = books.map(function (b) {
      var list = recs.filter(function (r) { return r.book === b; });
      if (!list.length) return '';
      if (b === 'vwap') list.sort(function (x, y) { return (x.entryTime || 0) - (y.entryTime || 0); });
      var net = list.reduce(function (a, r) { return a + r.net; }, 0);
      return '<section class="day-section"><h3>' + esc(CFG.tabs[b].label) + '<span>' + plural(list.length, b === 'indian' ? 'session' : 'trade') +
        ' · <b class="' + WT.tone(net) + '">' + money(net, { signed: true }) + '</b></span></h3>' +
        list.map(b === 'indian' ? entryIndian : entryVwap).join('') + '</section>';
    }).join('');

    var other = '';
    if (books.length === 1) {
      var ob = books[0] === 'indian' ? 'vwap' : 'indian';
      var n = state.data[ob].filter(function (r) { return r.date === date; }).length;
      if (n) other = '<button type="button" class="other-book" data-action="other-book" data-page="' + ob + '" data-date="' + date + '">' +
        'You also logged ' + plural(n, ob === 'indian' ? 'session' : 'trade') + ' in ' + esc(CFG.tabs[ob].label) + ' this day →</button>';
    }

    $('drawer').innerHTML =
      '<header class="drawer-head"><div><p class="eyebrow">' + esc(WT.fmtDate(date, 'long').split(',')[0]) + '</p>' +
      '<h2 id="drawerTitle">' + esc(WT.fmtDate(date, 'long').split(', ')[1]) + '</h2></div>' +
      '<div class="drawer-nav">' +
      '<button type="button" class="btn icon" data-action="day" data-date="' + (prev || '') + '"' + (prev ? '' : ' disabled') + ' aria-label="Previous trading day" title="Previous trading day">' + icon('prev') + '</button>' +
      '<button type="button" class="btn icon" data-action="day" data-date="' + (next || '') + '"' + (next ? '' : ' disabled') + ' aria-label="Next trading day" title="Next trading day">' + icon('next') + '</button>' +
      '<button type="button" class="btn icon" data-action="close-drawer" aria-label="Close">' + icon('close') + '</button></div></header>' +
      '<div class="drawer-body">' +
      (recs.length ? '<div class="day-hero ' + WT.tone(s.net) + '"><small>Net result for the day</small><strong>' + money(s.net, { signed: true }) + '</strong>' +
        '<p>' + (s.net > 0 ? 'Profit day' : s.net < 0 ? 'Loss day' : 'Flat day') + ' · ' + plural(s.trades, 'trade') + (s.hasPts ? ' · ' + WT.fmtPts(s.pts) : '') + '</p></div>' +
        '<div class="chips">' + chip('Wins', s.wins, 'up') + chip('Losses', s.losses, 'down') + chip('Win rate', WT.pct(s.winRate)) +
        chip('Gross profit', money(s.gp, { compact: true })) + chip('Gross loss', money(s.gl, { compact: true })) + chip('Profit factor', ratio(s.profitFactor)) + '</div>' +
        sections : '<div class="chart-empty">No trades were logged on this day.</div>') + other + '</div>';
  }

  /* ================================================================== events */
  function onClick(ev) {
    var el = ev.target.closest('[data-action]');
    if (!el || el.disabled) return;
    var a = el.getAttribute('data-action');
    if (a === 'nav') { closeDrawer(); go(el.getAttribute('data-page'), 'overview'); window.scrollTo(0, 0); }
    else if (a === 'tab') go(state.page, el.getAttribute('data-tab'));
    else if (a === 'day') { if (ev.target.closest('a')) return; var d = el.getAttribute('data-date'); if (d) openDay(d, el.getAttribute('data-focus')); }
    else if (a === 'close-drawer') closeDrawer();
    else if (a === 'other-book') { state.pendingDay = el.getAttribute('data-date'); go(el.getAttribute('data-page'), 'calendar'); }
    else if (a === 'cal') {
      var step = +el.getAttribute('data-step');
      if (!step) state.calMonth = WT.todayIso().slice(0, 7);
      else { var y = +state.calMonth.slice(0, 4), m = +state.calMonth.slice(5) - 1 + step, nd = new Date(y, m, 1); state.calMonth = nd.getFullYear() + '-' + WT.pad2(nd.getMonth() + 1); }
      render();
    }
    else if (a === 'sort') {
      var t = state.table[state.page], k = el.getAttribute('data-key');
      if (t.sort === k) t.dir = -t.dir; else { t.sort = k; t.dir = k === 'symbol' || k === 'remarks' ? 1 : -1; }
      t.page = 0; $('tableBody').innerHTML = tableHTML(state.page);
    }
    else if (a === 'page') { state.table[state.page].page += +el.getAttribute('data-step'); $('tableBody').innerHTML = tableHTML(state.page); }
    else if (a === 'export') exportCsv();
    else if (a === 'refresh') { if (!state.loadedOnce) { state.status = 'loading'; render(); } load(true); }
    else if (a === 'theme') {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next); store.set('wt.theme', next);
    }
    else if (a === 'logout') logout();
    else if (a === 'preview') {
      var frame = el.parentNode.querySelector('.media-frame'), kind = el.getAttribute('data-kind'), src = el.getAttribute('data-embed');
      if (!frame.hidden) { frame.hidden = true; frame.innerHTML = ''; el.lastChild.textContent = 'Preview here'; return; }
      if (!/^https:\/\//.test(src)) return;
      frame.innerHTML = kind === 'image' ? '<img src="' + esc(src) + '" alt="Attached image" loading="lazy">'
        : '<iframe src="' + esc(src) + '" title="Attached recording" loading="lazy" allow="autoplay; fullscreen" allowfullscreen referrerpolicy="no-referrer"></iframe>' +
          '<p class="media-hint">Blank or asking to sign in? Set the Drive file to “Anyone with the link”.</p>';
      frame.hidden = false; el.lastChild.textContent = 'Hide preview';
    }
  }
  function onChange(ev) {
    var id = ev.target.id;
    if (id === 'fRange') { state.range = ev.target.value; render(); }
    else if (id === 'fFrom') { state.from = ev.target.value; render(); }
    else if (id === 'fTo') { state.to = ev.target.value; render(); }
    else if (id === 'fSymbol') { state.symbol = ev.target.value; state.table.indian.page = 0; state.table.vwap.page = 0; render(); }
  }
  var searchTimer;
  function onInput(ev) {
    if (ev.target.id !== 'tableSearch') return;
    var v = ev.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      var t = state.table[state.page]; t.q = v; t.page = 0;
      var body = $('tableBody'); if (body) body.innerHTML = tableHTML(state.page);
    }, 120);
  }
  function onKey(ev) {
    if (ev.key === 'Escape' && state.drawer) return closeDrawer();
    if (ev.key === 'Tab' && state.drawer) { // keep keyboard focus inside the open day panel
      var f = $('drawer').querySelectorAll('button:not(:disabled), a[href], iframe');
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (!$('drawer').contains(document.activeElement)) { ev.preventDefault(); first.focus(); }
      else if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
      else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
      return;
    }
    if (state.drawer && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && !/INPUT|SELECT|TEXTAREA/.test(ev.target.tagName)) {
      var btn = $('drawer').querySelectorAll('.drawer-nav [data-action="day"]')[ev.key === 'ArrowLeft' ? 0 : 1];
      if (btn && !btn.disabled) openDay(btn.getAttribute('data-date'));
      return;
    }
    if (ev.key === 'Enter' && ev.target.tagName === 'TR' && ev.target.getAttribute('data-action') === 'day') {
      openDay(ev.target.getAttribute('data-date'), ev.target.getAttribute('data-focus'));
    }
  }

  /* ================================================================== start */
  function startApp() {
    $('app').hidden = false;
    $('sheetLink').href = 'https://docs.google.com/spreadsheets/d/' + CFG.sheetId + '/edit';
    parseHash();
    restoreCache();
    render();
    $('view').classList.add('enter');
    load();

    window.addEventListener('hashchange', function () {
      parseHash(); closeDrawer();
      var pending = state.pendingDay; state.pendingDay = null;
      if (pending) state.calMonth = pending.slice(0, 7);
      render();
      var v = $('view'); v.classList.remove('enter'); void v.offsetWidth; v.classList.add('enter');
      if (pending) openDay(pending);
    });
    document.addEventListener('click', onClick);
    document.addEventListener('change', onChange);
    document.addEventListener('input', onInput);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', WT.tip.hide, { passive: true });

    var every = Math.max(20, +CFG.refreshSeconds || 60) * 1000;
    setInterval(function () { if (!document.hidden) load(); }, every);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && (!state.lastSync || Date.now() - state.lastSync.getTime() > every)) load();
    });

    var lastWidth = $('view').clientWidth, resizeTimer;
    new ResizeObserver(function () {
      var w = $('view').clientWidth;
      if (w === lastWidth) return;
      lastWidth = w;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(runMounts, 120);
    }).observe($('view'));
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (isAuthed()) { $('login').hidden = true; startApp(); } else initLogin();
  });
})();
