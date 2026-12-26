/* Wealth Trader Journal — lightweight SVG/HTML charts (no libraries). */
(function () {
  'use strict';
  var WT = window.WT, esc = WT.esc;

  /* ------------------------------------------------------------------ tooltip */
  var tipEl = null;
  var tip = (WT.tip = {
    show: function (html, x, y) {
      if (!tipEl) tipEl = document.getElementById('tip');
      tipEl.innerHTML = html;
      tipEl.hidden = false;
      var w = tipEl.offsetWidth, h = tipEl.offsetHeight, vw = window.innerWidth;
      var left = x + 14, top = y - h - 12;
      if (left + w > vw - 8) left = x - w - 14;
      if (left < 8) left = 8;
      if (top < 8) top = y + 18;
      tipEl.style.transform = 'translate(' + Math.round(left) + 'px,' + Math.round(top) + 'px)';
    },
    hide: function () { if (tipEl) tipEl.hidden = true; }
  });
  function tipHTML(title, rows) {
    return '<div class="tip-title">' + esc(title) + '</div>' + rows.map(function (r) {
      return '<div class="tip-row"><span>' + esc(r[0]) + '</span><b class="' + (r[2] || '') + '">' + esc(r[1]) + '</b></div>';
    }).join('');
  }
  WT.tipHTML = tipHTML;

  /* ------------------------------------------------------------------ helpers */
  function niceTicks(min, max, count) {
    if (min === max) { min -= 1; max += 1; }
    var raw = (max - min) / count, mag = Math.pow(10, Math.floor(Math.log10(raw))), n = raw / mag;
    var step = (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
    var lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step, out = [];
    for (var v = lo; v <= hi + step / 2; v += step) out.push(+v.toFixed(6));
    return out;
  }
  function empty(el, msg) { el.innerHTML = '<div class="chart-empty">' + esc(msg || 'No trades in this range') + '</div>'; }
  var axisMoney = function (v) { return v === 0 ? '₹0' : WT.money(v, { compact: true }); };
  var f1 = function (n) { return (Math.round(n * 10) / 10).toString(); };

  function frame(el, height, values, padLeftFor) {
    var W = Math.max(el.clientWidth, 240), H = height;
    var min = Math.min.apply(null, values.concat([0])), max = Math.max.apply(null, values.concat([0]));
    var ticks = niceTicks(min, max, H < 200 ? 3 : 4);
    var longest = ticks.reduce(function (m, t) { return Math.max(m, padLeftFor(t).length); }, 0);
    var m = { l: Math.max(40, longest * 6.6 + 14), r: 14, t: 12, b: 26 };
    var lo = ticks[0], hi = ticks[ticks.length - 1];
    var pw = W - m.l - m.r, ph = H - m.t - m.b;
    var y = function (v) { return m.t + ph - ((v - lo) / (hi - lo)) * ph; };
    var grid = ticks.map(function (t) {
      var yy = f1(y(t));
      return '<line class="' + (t === 0 ? 'axis' : 'grid') + '" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + yy + '" y2="' + yy + '"/>' +
        '<text class="tick" x="' + (m.l - 8) + '" y="' + yy + '" dy="0.32em" text-anchor="end">' + esc(padLeftFor(t)) + '</text>';
    }).join('');
    return { W: W, H: H, m: m, pw: pw, ph: ph, y: y, grid: grid };
  }

  function xLabels(labels, xAt, W, m, minGap, y) {
    var n = labels.length, out = '', lastRight = -1e9;
    var stepPx = n > 1 ? Math.abs(xAt(1) - xAt(0)) : 1e9;
    var every = Math.max(1, Math.ceil(minGap / stepPx));
    for (var i = 0; i < n; i += every) {
      var x = xAt(i), anchor = 'middle', w = String(labels[i]).length * 6.2;
      if (x - w / 2 < m.l - 6) anchor = 'start'; else if (x + w / 2 > W - 2) anchor = 'end';
      var left = anchor === 'middle' ? x - w / 2 : anchor === 'start' ? x : x - w;
      if (left < lastRight + 10) continue;
      lastRight = left + w;
      out += '<text class="tick" x="' + f1(x) + '" y="' + y + '" text-anchor="' + anchor + '">' + esc(labels[i]) + '</text>';
    }
    return out;
  }

  /* ------------------------------------------------------------------ line (equity curve) */
  var gradSeq = 0;
  WT.lineChart = function (el, o) {
    var pts = o.points || [];
    if (!pts.length) return empty(el, o.emptyText);
    var height = o.height || 280, fmt = o.format || axisMoney;
    var fr = frame(el, height, pts.map(function (p) { return p.value; }), fmt);
    var n = pts.length, m = fr.m;
    var xAt = function (i) { return n === 1 ? m.l + fr.pw / 2 : m.l + (i / (n - 1)) * fr.pw; };
    var d = '', i;
    for (i = 0; i < n; i++) d += (i ? 'L' : 'M') + f1(xAt(i)) + ',' + f1(fr.y(pts[i].value));
    var y0 = f1(fr.y(0));
    var area = n > 1 ? d + 'L' + f1(xAt(n - 1)) + ',' + y0 + 'L' + f1(xAt(0)) + ',' + y0 + 'Z' : '';
    var last = pts[n - 1], gid = 'wtg' + ++gradSeq;
    var labels = xLabels(pts.map(function (p) { return p.label; }), xAt, fr.W, m, 78, fr.H - 7);
    el.innerHTML =
      '<svg class="chart" width="' + fr.W + '" height="' + fr.H + '" viewBox="0 0 ' + fr.W + ' ' + fr.H + '" role="img" aria-label="' + esc(o.label || 'Line chart') + '">' +
      '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1"><stop class="stop-a" offset="0"/><stop class="stop-b" offset="1"/></linearGradient></defs>' +
      fr.grid + labels +
      (area ? '<path class="area" fill="url(#' + gid + ')" d="' + area + '"/>' : '') +
      '<path class="line" d="' + d + '"/>' +
      '<line class="cross" y1="' + m.t + '" y2="' + (m.t + fr.ph) + '" x1="0" x2="0" visibility="hidden"/>' +
      '<circle class="dot end" r="4" cx="' + f1(xAt(n - 1)) + '" cy="' + f1(fr.y(last.value)) + '"/>' +
      '<circle class="dot hover" r="4.5" cx="0" cy="0" visibility="hidden"/>' +
      '<rect class="hit" x="' + m.l + '" y="' + m.t + '" width="' + fr.pw + '" height="' + fr.ph + '"/>' +
      '</svg>';
    var svg = el.firstChild, cross = svg.querySelector('.cross'), dot = svg.querySelector('.dot.hover'), hit = svg.querySelector('.hit');
    function move(ev) {
      var box = svg.getBoundingClientRect();
      var idx = n === 1 ? 0 : Math.round(((ev.clientX - box.left - m.l) / fr.pw) * (n - 1));
      idx = Math.max(0, Math.min(n - 1, idx));
      var p = pts[idx], x = xAt(idx), y = fr.y(p.value);
      cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.setAttribute('visibility', 'visible');
      dot.setAttribute('cx', x); dot.setAttribute('cy', y); dot.setAttribute('visibility', 'visible');
      tip.show(o.tooltip(p), box.left + x, box.top + y);
    }
    hit.addEventListener('pointermove', move);
    hit.addEventListener('pointerdown', move);
    hit.addEventListener('pointerleave', function () {
      cross.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); tip.hide();
    });
    if (o.onClick) hit.addEventListener('click', function (ev) {
      var box = svg.getBoundingClientRect();
      var idx = n === 1 ? 0 : Math.round(((ev.clientX - box.left - m.l) / fr.pw) * (n - 1));
      o.onClick(pts[Math.max(0, Math.min(n - 1, idx))]);
    });
  };

  /* ------------------------------------------------------------------ columns (profit up, loss down) */
  WT.columnChart = function (el, o) {
    var items = o.items || [];
    if (!items.length) return empty(el, o.emptyText);
    var height = o.height || 230, fmt = o.format || axisMoney;
    var fr = frame(el, height, items.map(function (p) { return p.value; }), fmt);
    var n = items.length, m = fr.m, band = fr.pw / n, bw = Math.max(1.5, Math.min(24, band - 2));
    var xAt = function (i) { return m.l + band * i + band / 2; };
    var y0 = fr.y(0), bars = '';
    items.forEach(function (it, i) {
      if (!it.value) return;
      var x = xAt(i) - bw / 2, y = fr.y(it.value), h = Math.abs(y - y0), r = Math.min(4, bw / 2, h);
      var up = it.value > 0, s = up ? 1 : -1;
      // square at the zero baseline, rounded at the data end
      bars += '<path class="' + (up ? 'c-up' : 'c-down') + '" d="M' + f1(x) + ',' + f1(y0) + 'V' + f1(y + s * r) +
        'Q' + f1(x) + ',' + f1(y) + ' ' + f1(x + r) + ',' + f1(y) + 'H' + f1(x + bw - r) +
        'Q' + f1(x + bw) + ',' + f1(y) + ' ' + f1(x + bw) + ',' + f1(y + s * r) + 'V' + f1(y0) + 'Z"/>';
    });
    var labels = xLabels(items.map(function (p) { return p.label; }), xAt, fr.W, m, o.labelGap || 44, fr.H - 7);
    el.innerHTML =
      '<svg class="chart" width="' + fr.W + '" height="' + fr.H + '" viewBox="0 0 ' + fr.W + ' ' + fr.H + '" role="img" aria-label="' + esc(o.label || 'Column chart') + '">' +
      fr.grid + labels +
      '<rect class="band" x="0" y="' + m.t + '" width="' + f1(Math.max(band, 6)) + '" height="' + fr.ph + '" visibility="hidden"/>' +
      bars +
      '<rect class="hit' + (o.onClick ? ' clickable' : '') + '" x="' + m.l + '" y="' + m.t + '" width="' + fr.pw + '" height="' + fr.ph + '"/>' +
      '</svg>';
    var svg = el.firstChild, bandEl = svg.querySelector('.band'), hit = svg.querySelector('.hit');
    function idxOf(ev) {
      var box = svg.getBoundingClientRect();
      return { i: Math.max(0, Math.min(n - 1, Math.floor((ev.clientX - box.left - m.l) / band))), box: box };
    }
    function move(ev) {
      var q = idxOf(ev), it = items[q.i];
      bandEl.setAttribute('x', f1(xAt(q.i) - Math.max(band, 6) / 2)); bandEl.setAttribute('visibility', 'visible');
      tip.show(o.tooltip(it), q.box.left + xAt(q.i), q.box.top + Math.min(fr.y(it.value), y0));
    }
    hit.addEventListener('pointermove', move);
    hit.addEventListener('pointerdown', move);
    hit.addEventListener('pointerleave', function () { bandEl.setAttribute('visibility', 'hidden'); tip.hide(); });
    if (o.onClick) hit.addEventListener('click', function (ev) { o.onClick(items[idxOf(ev).i]); });
  };

  /* ------------------------------------------------------------------ horizontal bars around zero */
  WT.barList = function (el, o) {
    var items = o.items || [];
    if (!items.length) return empty(el, o.emptyText);
    var min = Math.min.apply(null, items.map(function (i) { return i.value; }).concat([0]));
    var max = Math.max.apply(null, items.map(function (i) { return i.value; }).concat([0]));
    var span = max - min || 1, zero = ((0 - min) / span) * 100;
    el.innerHTML = '<div class="barlist" role="list">' + items.map(function (it, i) {
      var pos = ((it.value - min) / span) * 100, left = Math.min(zero, pos), width = Math.max(Math.abs(pos - zero), it.value ? 0.8 : 0);
      var tone = WT.tone(it.value);
      return '<div class="bar-row" role="listitem" data-i="' + i + '" tabindex="0">' +
        '<div class="bar-label" title="' + esc(it.label) + '">' + esc(it.label) + '</div>' +
        '<div class="bar-track"><i class="bar-zero" style="left:' + f1(zero) + '%"></i>' +
        '<i class="bar-fill ' + tone + '" style="left:' + f1(left) + '%;width:' + f1(width) + '%"></i></div>' +
        '<div class="bar-value ' + tone + '">' + esc(WT.money(it.value, { signed: true, compact: true })) + '</div></div>';
    }).join('') + '</div>';
    var rows = el.querySelectorAll('.bar-row');
    Array.prototype.forEach.call(rows, function (row) {
      var it = items[+row.getAttribute('data-i')];
      var show = function (ev) {
        var b = row.getBoundingClientRect();
        tip.show(o.tooltip(it), ev && ev.clientX ? ev.clientX : b.left + b.width / 2, b.top);
      };
      row.addEventListener('pointermove', show);
      row.addEventListener('focus', show);
      row.addEventListener('pointerleave', tip.hide);
      row.addEventListener('blur', tip.hide);
    });
  };

  /* ------------------------------------------------------------------ segmented bar (one whole, split) */
  WT.segmentBar = function (el, parts) {
    var total = parts.reduce(function (s, p) { return s + p.value; }, 0);
    if (!total) return empty(el, 'No closed trades yet');
    el.innerHTML = '<div class="seg" role="img" aria-label="' + esc(parts.map(function (p) { return p.label + ' ' + p.value; }).join(', ')) + '">' +
      parts.filter(function (p) { return p.value > 0; }).map(function (p) {
        var share = p.value / total;
        return '<span class="seg-part ' + p.cls + '" style="flex:' + p.value + '" title="' + esc(p.label + ': ' + p.value + ' (' + WT.pct(share) + ')') + '">' +
          (share >= 0.14 ? WT.pct(share) : '') + '</span>';
      }).join('') + '</div><div class="legend">' + parts.map(function (p) {
        return '<span class="legend-item"><i class="swatch ' + p.cls + '"></i>' + esc(p.label) + ' <b>' + WT.num(p.value, 0) + '</b></span>';
      }).join('') + '</div>';
  };
})();
