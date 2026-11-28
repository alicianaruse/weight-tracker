/*
 * charts.js — small dependency-free SVG charts.
 *   WTCharts.trend(el, opts)   weight dots + moving average + goal line, with hover tooltip
 *   WTCharts.weekly(el, opts)  bar chart of week-over-week change
 */
(function (root) {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function niceTicks(min, max, target) {
    var span = Math.max(max - min, 1e-6);
    var raw = span / target;
    var mag = Math.pow(10, Math.floor(Math.log10(raw)));
    var step = [1, 2, 2.5, 5, 10].map(function (m) { return m * mag; }).find(function (s) { return s >= raw; });
    var ticks = [];
    for (var v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) ticks.push(+v.toFixed(6));
    return { ticks: ticks, step: step };
  }

  function dp(step) { return step >= 1 ? 0 : step >= 0.1 ? 1 : 2; }

  function empty(el, msg) {
    el.innerHTML = '<div class="chart-empty">' + esc(msg) + '</div>';
  }

  /**
   * opts: { entries:[{date,kg}], ma:[{date,kg}], goalKg, unit, toUnit(kg), toDay(date), fromDay(n), formatDate(date,withYear), maLabel }
   * Both series are already filtered to the visible range.
   */
  function trend(el, o) {
    if (!o.entries.length) return empty(el, 'No entries in this range yet.');
    var W = Math.max(el.clientWidth || 640, 280);
    var H = W < 480 ? 250 : 310;
    var m = { l: 46, r: 14, t: 14, b: 30 };
    var iw = W - m.l - m.r, ih = H - m.t - m.b;

    var pts = o.entries.map(function (e) { return { d: e.date, t: o.toDay(e.date), v: o.toUnit(e.kg), note: e.note }; });
    var ma = o.ma.map(function (e) { return { d: e.date, t: o.toDay(e.date), v: o.toUnit(e.kg) }; });
    var goal = o.goalKg == null ? null : o.toUnit(o.goalKg);

    var vals = pts.map(function (p) { return p.v; }).concat(ma.map(function (p) { return p.v; }));
    if (goal != null) vals.push(goal);
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    if (hi - lo < 2) { var c = (hi + lo) / 2; lo = c - 1; hi = c + 1; }
    var pad = (hi - lo) * 0.1; lo -= pad; hi += pad;
    var yt = niceTicks(lo, hi, 5);

    var t0 = pts[0].t, t1 = pts[pts.length - 1].t;
    if (t1 === t0) { t0 -= 3; t1 += 3; }
    var X = function (t) { return m.l + (t - t0) / (t1 - t0) * iw; };
    var Y = function (v) { return m.t + (1 - (v - lo) / (hi - lo)) * ih; };

    var g = '';
    yt.ticks.forEach(function (v) {
      g += '<line class="grid" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/>' +
           '<text class="axis" x="' + (m.l - 8) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + v.toFixed(dp(yt.step)) + '</text>';
    });
    var nx = W < 480 ? 4 : 6;
    for (var i = 0; i < nx; i++) {
      var t = Math.round(t0 + (t1 - t0) * i / (nx - 1));
      var anchor = i === 0 ? 'start' : i === nx - 1 ? 'end' : 'middle';
      g += '<text class="axis" x="' + X(t) + '" y="' + (H - 8) + '" text-anchor="' + anchor + '">' + esc(o.formatDate(o.fromDay(t))) + '</text>';
    }
    if (goal != null) {
      g += '<line class="goal" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + Y(goal) + '" y2="' + Y(goal) + '"/>' +
           '<text class="goal-label" x="' + (W - m.r - 4) + '" y="' + (Y(goal) - 6) + '" text-anchor="end">Goal ' + goal.toFixed(1) + ' ' + o.unit + '</text>';
    }
    if (ma.length > 1) {
      g += '<path class="ma" d="' + ma.map(function (p, i) { return (i ? 'L' : 'M') + X(p.t).toFixed(1) + ' ' + Y(p.v).toFixed(1); }).join('') + '"/>';
    }
    var r = pts.length > 90 ? 2 : pts.length > 45 ? 2.8 : 3.6;
    pts.forEach(function (p) {
      g += '<circle class="dot" cx="' + X(p.t).toFixed(1) + '" cy="' + Y(p.v).toFixed(1) + '" r="' + r + '"/>';
    });
    g += '<line class="cursor" id="wt-cursor" y1="' + m.t + '" y2="' + (H - m.b) + '" x1="0" x2="0" style="display:none"/>' +
         '<circle class="dot-active" id="wt-active" r="6" style="display:none"/>' +
         '<rect class="hit" x="' + m.l + '" y="' + m.t + '" width="' + iw + '" height="' + ih + '"/>';

    var label = 'Weight chart: ' + pts.length + ' entries from ' + o.formatDate(pts[0].d, true) + ' to ' + o.formatDate(pts[pts.length - 1].d, true) + ', in ' + o.unit;
    el.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="' + esc(label) + '">' + g + '</svg><div class="tooltip" role="status" hidden></div>';

    var svg = el.querySelector('svg'), tip = el.querySelector('.tooltip');
    var cursor = svg.querySelector('#wt-cursor'), active = svg.querySelector('#wt-active');
    var maByDate = {}; ma.forEach(function (p) { maByDate[p.d] = p.v; });

    function show(evt) {
      var rect = svg.getBoundingClientRect();
      var x = (evt.clientX - rect.left) * (W / rect.width);
      var best = pts[0], bd = Infinity;
      pts.forEach(function (p) { var d = Math.abs(X(p.t) - x); if (d < bd) { bd = d; best = p; } });
      var cx = X(best.t), cy = Y(best.v);
      cursor.setAttribute('x1', cx); cursor.setAttribute('x2', cx); cursor.style.display = '';
      active.setAttribute('cx', cx); active.setAttribute('cy', cy); active.style.display = '';
      tip.hidden = false;
      tip.innerHTML = '<strong>' + esc(o.formatDate(best.d, true)) + '</strong><br>' + best.v.toFixed(1) + ' ' + o.unit +
        (maByDate[best.d] != null ? '<br><span class="muted">' + esc(o.maLabel) + ': ' + maByDate[best.d].toFixed(1) + '</span>' : '') +
        (best.note ? '<br><span class="muted">' + esc(best.note) + '</span>' : '');
      var tw = tip.offsetWidth, left = cx * (rect.width / W) - tw / 2;
      left = Math.max(0, Math.min(left, rect.width - tw));
      tip.style.left = left + 'px';
      tip.style.top = Math.max(0, cy * (rect.height / H) - tip.offsetHeight - 14) + 'px';
    }
    function hide() { cursor.style.display = 'none'; active.style.display = 'none'; tip.hidden = true; }
    svg.addEventListener('pointermove', show);
    svg.addEventListener('pointerdown', show);
    svg.addEventListener('pointerleave', hide);
  }

  /** opts: { weeks:[{week,changeKg}], unit, toUnitDelta(kg), formatDate, goodDirection: -1|1|0 } */
  function weekly(el, o) {
    if (!o.weeks.length) return empty(el, 'Weekly change appears once you have entries in two different weeks.');
    var W = Math.max(el.clientWidth || 640, 280);
    var H = W < 480 ? 190 : 220;
    var m = { l: 46, r: 14, t: 14, b: 30 };
    var iw = W - m.l - m.r, ih = H - m.t - m.b;
    var data = o.weeks.map(function (w) { return { w: w.week, v: o.toUnitDelta(w.changeKg) }; });
    var maxAbs = Math.max(0.5, Math.max.apply(null, data.map(function (d) { return Math.abs(d.v); })));
    var yt = niceTicks(-maxAbs * 1.1, maxAbs * 1.1, 4);
    var lo = yt.ticks[0] - yt.step * 0.0, hi = yt.ticks[yt.ticks.length - 1];
    lo = Math.min(lo, -maxAbs * 1.1); hi = Math.max(hi, maxAbs * 1.1);
    var Y = function (v) { return m.t + (1 - (v - lo) / (hi - lo)) * ih; };
    var slot = iw / data.length, bw = Math.max(3, Math.min(34, slot * 0.66));

    var g = '';
    yt.ticks.forEach(function (v) {
      g += '<line class="grid' + (Math.abs(v) < 1e-9 ? ' zero' : '') + '" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/>' +
           '<text class="axis" x="' + (m.l - 8) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + (v > 0 ? '+' : '') + v.toFixed(dp(yt.step)) + '</text>';
    });
    var every = Math.ceil(data.length / (W < 480 ? 4 : 8));
    data.forEach(function (d, i) {
      var cx = m.l + slot * (i + 0.5);
      var y0 = Y(0), y1 = Y(d.v);
      var good = o.goodDirection === 0 ? null : (d.v * o.goodDirection > 0);
      var cls = good == null ? 'bar-neutral' : good ? 'bar-good' : 'bar-bad';
      g += '<rect class="bar ' + cls + '" x="' + (cx - bw / 2).toFixed(1) + '" y="' + Math.min(y0, y1).toFixed(1) + '" width="' + bw.toFixed(1) +
           '" height="' + Math.max(1, Math.abs(y1 - y0)).toFixed(1) + '" rx="3"><title>Week of ' + esc(o.formatDate(d.w)) + ': ' +
           (d.v > 0 ? '+' : '') + d.v.toFixed(1) + ' ' + o.unit + '</title></rect>';
      if (i % every === 0) g += '<text class="axis" x="' + cx + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(o.formatDate(d.w)) + '</text>';
    });
    var label = 'Weekly change chart in ' + o.unit + ', ' + data.length + ' weeks';
    el.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="' + esc(label) + '">' + g + '</svg>';
  }

  root.WTCharts = { trend: trend, weekly: weekly };
})(window);
