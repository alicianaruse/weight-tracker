/*
 * core.js — pure logic for Weight Tracker (no DOM access).
 * Works in the browser (as window.WT) and in Node (module.exports) so it can be unit tested.
 */
(function (root) {
  'use strict';

  var KG_PER_LB = 0.45359237;
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MIN_KG = 20;
  var MAX_KG = 500;
  var DAY_MS = 86400000;

  /* ---------- dates (all dates are plain "YYYY-MM-DD" strings, no time zones involved) ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function todayStr(now) {
    var d = now || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function isValidDate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var t = Date.parse(s + 'T00:00:00Z');
    if (isNaN(t)) return false;
    return new Date(t).toISOString().slice(0, 10) === s; // rejects 2026-02-31 etc.
  }

  function toDay(s) { return Math.round(Date.parse(s + 'T00:00:00Z') / DAY_MS); }
  function fromDay(n) { return new Date(n * DAY_MS).toISOString().slice(0, 10); }
  function addDays(s, n) { return fromDay(toDay(s) + n); }

  function formatDate(s, withYear) {
    var p = s.split('-');
    var out = MONTHS[+p[1] - 1] + ' ' + (+p[2]);
    return withYear ? out + ', ' + p[0] : out;
  }

  /** Monday of the week containing the date. */
  function weekStart(s) {
    var day = toDay(s);
    var dow = (day + 3) % 7; // 1970-01-01 was a Thursday; 0 = Monday
    return fromDay(day - dow);
  }

  /* ---------- units ---------- */
  function kgToUnit(kg, unit) { return unit === 'lb' ? kg / KG_PER_LB : kg; }
  function unitToKg(v, unit) { return unit === 'lb' ? v * KG_PER_LB : v; }
  function round(v, dp) { var m = Math.pow(10, dp); return Math.round(v * m) / m; }
  function fmt(kg, unit, dp) { return kgToUnit(kg, unit).toFixed(dp == null ? 1 : dp); }

  /* ---------- entries ---------- */
  /** Return a new array sorted by date ascending, one entry per date (the last one wins). */
  function normalize(entries) {
    var byDate = {};
    entries.forEach(function (e) {
      if (e && isValidDate(e.date) && isFinite(e.kg) && e.kg >= MIN_KG && e.kg <= MAX_KG) {
        byDate[e.date] = {
          date: e.date,
          kg: round(+e.kg, 3),
          note: String(e.note || '').slice(0, 280),
          updatedAt: e.updatedAt || ''
        };
      }
    });
    return Object.keys(byDate).sort().map(function (d) { return byDate[d]; });
  }

  function upsert(entries, entry) {
    var rest = entries.filter(function (e) { return e.date !== entry.date; });
    rest.push(entry);
    return normalize(rest);
  }

  function remove(entries, date) {
    return entries.filter(function (e) { return e.date !== date; });
  }

  /* ---------- statistics ---------- */
  /** Trailing moving average over `windowDays` calendar days (entries inside the window are averaged). */
  function movingAverage(entries, windowDays) {
    var out = [];
    var lo = 0;
    var sum = 0;
    for (var i = 0; i < entries.length; i++) {
      sum += entries[i].kg;
      while (toDay(entries[i].date) - toDay(entries[lo].date) >= windowDays) { sum -= entries[lo].kg; lo++; }
      out.push({ date: entries[i].date, kg: sum / (i - lo + 1) });
    }
    return out;
  }

  /** Average weight per Monday-start week, then the change from the previous week with data. */
  function weeklyChanges(entries) {
    var weeks = {};
    entries.forEach(function (e) {
      var w = weekStart(e.date);
      (weeks[w] = weeks[w] || []).push(e.kg);
    });
    var keys = Object.keys(weeks).sort();
    var out = [];
    for (var i = 1; i < keys.length; i++) {
      var avg = mean(weeks[keys[i]]);
      var prev = mean(weeks[keys[i - 1]]);
      out.push({ week: keys[i], avgKg: avg, changeKg: avg - prev });
    }
    return out;
  }

  function mean(a) { return a.reduce(function (s, v) { return s + v; }, 0) / a.length; }

  /** Weekly rate (kg/week) from a least-squares line through the last `days` days. Null if too little data. */
  function weeklyRate(entries, days) {
    if (!entries.length) return null;
    var last = toDay(entries[entries.length - 1].date);
    var pts = entries.filter(function (e) { return last - toDay(e.date) < days; });
    if (pts.length < 3) return null;
    var x0 = toDay(pts[0].date);
    if (last - x0 < 6) return null;
    var xs = pts.map(function (e) { return toDay(e.date) - x0; });
    var ys = pts.map(function (e) { return e.kg; });
    var mx = mean(xs), my = mean(ys), num = 0, den = 0;
    for (var i = 0; i < xs.length; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) * (xs[i] - mx); }
    return den === 0 ? null : (num / den) * 7;
  }

  function summary(entries, goalKg, windowDays) {
    if (!entries.length) return null;
    var first = entries[0], last = entries[entries.length - 1];
    var ma = movingAverage(entries, windowDays);
    return {
      count: entries.length,
      startKg: first.kg,
      startDate: first.date,
      currentKg: last.kg,
      currentDate: last.date,
      changeKg: last.kg - first.kg,
      trendKg: ma[ma.length - 1].kg,
      toGoalKg: goalKg == null ? null : last.kg - goalKg,
      rateKgPerWeek: weeklyRate(entries, 28)
    };
  }

  /* ---------- CSV ---------- */
  function csvEscape(v) {
    var s = String(v == null ? '' : v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  /** Columns: date, weight, unit, note. Weight is written in the unit given (default kg). */
  function toCSV(entries, unit) {
    unit = unit === 'lb' ? 'lb' : 'kg';
    var lines = ['date,weight,unit,note'];
    entries.forEach(function (e) {
      lines.push([e.date, round(kgToUnit(e.kg, unit), 2), unit, e.note].map(csvEscape).join(','));
    });
    return lines.join('\n') + '\n';
  }

  function parseCSVRows(text) {
    var rows = [], row = [], field = '', inQ = false;
    text = String(text).replace(/^\uFEFF/, '');
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (inQ) {
        if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
        else field += c;
      } else if (c === '"') inQ = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); field = '';
        if (row.length > 1 || row[0] !== '') rows.push(row);
        row = [];
      } else field += c;
    }
    row.push(field);
    if (row.length > 1 || row[0] !== '') rows.push(row);
    return rows;
  }

  /**
   * Parse CSV text into entries.
   * Accepts a header row with: date, weight (or weight_kg / weight_lb / kg / lb), unit (optional), note (optional).
   * `defaultUnit` is used when the file has a plain "weight" column and no "unit" column.
   * Returns { entries, skipped: [{line, reason}] }.
   */
  function fromCSV(text, defaultUnit) {
    var rows = parseCSVRows(text);
    var result = { entries: [], skipped: [] };
    if (!rows.length) return result;
    var header = rows[0].map(function (h) { return h.trim().toLowerCase(); });
    var iDate = header.indexOf('date');
    var iUnit = header.indexOf('unit');
    var iNote = header.indexOf('note') >= 0 ? header.indexOf('note') : header.indexOf('notes');
    var iW = -1, fixedUnit = null;
    ['weight', 'weight_kg', 'kg', 'weight_lb', 'lb', 'lbs'].some(function (name) {
      var idx = header.indexOf(name);
      if (idx < 0) return false;
      iW = idx;
      if (/kg$/.test(name)) fixedUnit = 'kg';
      if (/lbs?$/.test(name)) fixedUnit = 'lb';
      return true;
    });
    if (iDate < 0 || iW < 0) {
      result.skipped.push({ line: 1, reason: 'Header must include "date" and "weight" columns' });
      return result;
    }
    for (var r = 1; r < rows.length; r++) {
      var row = rows[r];
      var date = (row[iDate] || '').trim();
      var w = parseFloat((row[iW] || '').replace(',', '.'));
      var unit = fixedUnit || (iUnit >= 0 ? (row[iUnit] || '').trim().toLowerCase() : '') || defaultUnit || 'kg';
      unit = /^lb/.test(unit) ? 'lb' : 'kg';
      if (!isValidDate(date)) { result.skipped.push({ line: r + 1, reason: 'Invalid date' }); continue; }
      if (!isFinite(w)) { result.skipped.push({ line: r + 1, reason: 'Invalid weight' }); continue; }
      var kg = unitToKg(w, unit);
      if (kg < MIN_KG || kg > MAX_KG) { result.skipped.push({ line: r + 1, reason: 'Weight out of range' }); continue; }
      result.entries.push({ date: date, kg: round(kg, 3), note: iNote >= 0 ? (row[iNote] || '').trim() : '' });
    }
    return result;
  }

  /* ---------- demo data (entirely fictional) ---------- */
  /** Deterministic pseudo-random numbers so the demo looks the same every time. */
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var DEMO_GOAL_KG = 72;

  /** ~16 weeks of made-up data ending today: a slow, noisy downward trend with a plateau. */
  function demoEntries(today) {
    var rnd = mulberry32(2026);
    var end = toDay(today || todayStr());
    var days = 112, out = [];
    var notes = { 9: 'Started the sample plan', 31: 'Travel week', 52: 'Back to routine', 77: 'Plateau, staying patient', 100: 'New low' };
    for (var i = 0; i <= days; i++) {
      if (rnd() < 0.14 && i !== 0 && i !== days) continue; // some missed days
      var progress = i / days;
      var trend = 78.4 - 5.6 * (progress < 0.65 ? progress / 0.65 * 0.82 : 0.82 + (progress - 0.65) / 0.35 * 0.18);
      var noise = (rnd() - 0.5) * 1.3;
      out.push({
        date: fromDay(end - days + i),
        kg: round(trend + noise, 1),
        note: notes[i] || ''
      });
    }
    return normalize(out);
  }

  var WT = {
    KG_PER_LB: KG_PER_LB, MIN_KG: MIN_KG, MAX_KG: MAX_KG, DEMO_GOAL_KG: DEMO_GOAL_KG,
    todayStr: todayStr, isValidDate: isValidDate, toDay: toDay, fromDay: fromDay, addDays: addDays,
    formatDate: formatDate, weekStart: weekStart,
    kgToUnit: kgToUnit, unitToKg: unitToKg, round: round, fmt: fmt,
    normalize: normalize, upsert: upsert, remove: remove,
    movingAverage: movingAverage, weeklyChanges: weeklyChanges, weeklyRate: weeklyRate, summary: summary,
    toCSV: toCSV, fromCSV: fromCSV, demoEntries: demoEntries
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = WT;
  else root.WT = WT;
})(typeof window !== 'undefined' ? window : this);
