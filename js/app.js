/* app.js — UI wiring for Weight Tracker. Depends on core.js (WT) and charts.js (WTCharts). */
(function () {
  'use strict';

  var KEY_ENTRIES = 'wt.v1.entries';
  var KEY_SETTINGS = 'wt.v1.settings';
  var DEFAULTS = { unit: 'kg', goalKg: null, window: 7, theme: null, demoDismissed: false, syncUrl: '', syncSecret: '' };

  /* ---------- storage (falls back to memory if localStorage is blocked) ---------- */
  var memory = {};
  function readJSON(key, fallback) {
    try { var raw = localStorage.getItem(key); return raw == null ? fallback : JSON.parse(raw); }
    catch (e) { return key in memory ? memory[key] : fallback; }
  }
  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch (e) { memory[key] = value; }
  }

  var $ = function (id) { return document.getElementById(id); };

  /* ---------- state ---------- */
  var state = {
    settings: Object.assign({}, DEFAULTS, readJSON(KEY_SETTINGS, {})),
    entries: WT.normalize(readJSON(KEY_ENTRIES, [])),
    demo: false,
    demoEntries: [],
    range: '90',
    editing: null,
    armedDelete: null,
    showAll: false
  };
  if (!state.entries.length && !state.settings.demoDismissed) enterDemo(true);

  var unit = function () { return state.settings.unit; };
  var data = function () { return state.demo ? state.demoEntries : state.entries; };
  var goalKg = function () { return state.demo ? WT.DEMO_GOAL_KG : state.settings.goalKg; };

  function saveSettings() { writeJSON(KEY_SETTINGS, state.settings); }
  function saveEntries() { if (!state.demo) writeJSON(KEY_ENTRIES, state.entries); }
  function setData(list) { if (state.demo) state.demoEntries = list; else { state.entries = list; saveEntries(); } }

  function enterDemo(silent) {
    state.demo = true;
    state.demoEntries = WT.demoEntries(WT.todayStr());
    resetForm();
    if (!silent) render();
  }
  function exitDemo() {
    state.demo = false;
    state.demoEntries = [];
    state.settings.demoDismissed = true;
    saveSettings();
    resetForm();
    render();
  }

  /* ---------- helpers ---------- */
  var toastTimer;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 3500);
  }
  function el(tag, props, children) {
    var n = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      if (k === 'text') n.textContent = props[k];
      else if (k === 'class') n.className = props[k];
      else n.setAttribute(k, props[k]);
    });
    (children || []).forEach(function (c) { n.appendChild(c); });
    return n;
  }
  function signed(v, dp) { var s = v.toFixed(dp == null ? 1 : dp); return (v > 0 ? '+' : '') + s; }
  function isUnitGood(deltaKg) {
    // "Good" means moving toward the goal. With no goal, color is neutral.
    var g = goalKg(), d = data();
    if (g == null || !d.length) return null;
    var cur = d[d.length - 1].kg;
    return (g < cur) ? deltaKg < 0 : (g > cur) ? deltaKg > 0 : null;
  }

  /* ---------- rendering ---------- */
  function render() {
    var u = unit();
    document.documentElement.dataset.demo = state.demo ? 'true' : 'false';
    $('demo-banner').hidden = !state.demo;
    $('unit-kg').setAttribute('aria-pressed', u === 'kg');
    $('unit-lb').setAttribute('aria-pressed', u === 'lb');
    document.querySelectorAll('.unit-label').forEach(function (n) { n.textContent = u; });
    $('f-weight').placeholder = u === 'kg' ? 'e.g. 70.5' : 'e.g. 155.5';
    $('ma-legend').textContent = state.settings.window + '-day average';
    document.querySelectorAll('#range button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.range === state.range); });

    renderSettings();
    renderStats();
    renderCharts();
    renderHistory();
    renderDataButtons();
  }

  function renderSettings() {
    var u = unit(), g = goalKg();
    var input = $('s-goal');
    if (document.activeElement !== input) input.value = g == null ? '' : WT.round(WT.kgToUnit(g, u), 1);
    input.disabled = state.demo;
    $('s-window').value = String(state.settings.window);
    $('goal-hint').textContent = state.demo ? 'Demo mode uses a fictional goal. Exit demo mode to set your own.' : '';
  }

  function renderStats() {
    var u = unit(), s = WT.summary(data(), goalKg(), state.settings.window);
    var box = $('stats');
    box.textContent = '';
    function card(label, value, unitText, sub, cls) {
      var v = el('div', { class: 'value' + (cls ? ' ' + cls : '') });
      v.appendChild(document.createTextNode(value));
      if (unitText) v.appendChild(el('small', { text: ' ' + unitText }));
      box.appendChild(el('div', { class: 'stat' }, [el('div', { class: 'label', text: label }), v, el('div', { class: 'sub', text: sub || '\u00a0' })]));
    }
    if (!s) {
      card('Current', '—', '', 'No entries yet');
      card('Change since start', '—');
      card('To goal', '—');
      card('Trend', '—');
      card('Weekly rate', '—');
      return;
    }
    var d = function (kg) { return WT.kgToUnit(kg, u); };
    var dd = function (kg) { return u === 'lb' ? kg / WT.KG_PER_LB : kg; };
    card('Current', d(s.currentKg).toFixed(1), u, WT.formatDate(s.currentDate, true));
    var ch = dd(s.changeKg), chGood = isUnitGood(s.changeKg);
    card('Change since start', signed(ch), u, 'Since ' + WT.formatDate(s.startDate, true), chGood == null ? '' : chGood ? 'good' : 'bad');
    if (s.toGoalKg == null) card('To goal', '—', '', 'Set a goal in Settings');
    else if (Math.abs(s.toGoalKg) < 0.05) card('To goal', 'Reached', '', 'Goal ' + d(goalKg()).toFixed(1) + ' ' + u, 'good');
    else card('To goal', Math.abs(dd(s.toGoalKg)).toFixed(1), u, (s.toGoalKg > 0 ? 'above' : 'below') + ' goal of ' + d(goalKg()).toFixed(1));
    card(state.settings.window + '-day average', d(s.trendKg).toFixed(1), u, 'Smoothed trend');
    if (s.rateKgPerWeek == null) card('Weekly rate', '—', '', 'Needs 1+ week of data');
    else card('Weekly rate', signed(dd(s.rateKgPerWeek), 2), u + '/wk', 'Last 4 weeks, best-fit line');
  }

  function visibleRange(list) {
    if (state.range === 'all' || !list.length) return list;
    var cutoff = WT.toDay(list[list.length - 1].date) - (+state.range - 1);
    return list.filter(function (e) { return WT.toDay(e.date) >= cutoff; });
  }

  function renderCharts() {
    var all = data(), u = unit(), w = state.settings.window;
    var ma = WT.movingAverage(all, w);
    var shown = visibleRange(all);
    var first = shown.length ? shown[0].date : null;
    WTCharts.trend($('trend-chart'), {
      entries: shown,
      ma: ma.filter(function (p) { return first && p.date >= first; }),
      goalKg: goalKg(), unit: u, maLabel: w + '-day avg',
      toUnit: function (kg) { return WT.kgToUnit(kg, u); },
      toDay: WT.toDay, fromDay: WT.fromDay, formatDate: WT.formatDate
    });
    var weeks = WT.weeklyChanges(all);
    var maxWeeks = state.range === '30' ? 5 : state.range === '90' ? 13 : state.range === '365' ? 53 : weeks.length;
    var g = goalKg(), cur = all.length ? all[all.length - 1].kg : null;
    WTCharts.weekly($('weekly-chart'), {
      weeks: weeks.slice(-maxWeeks), unit: u, formatDate: WT.formatDate,
      toUnitDelta: function (kg) { return u === 'lb' ? kg / WT.KG_PER_LB : kg; },
      goodDirection: (g == null || cur == null || g === cur) ? 0 : (g < cur ? -1 : 1)
    });
  }

  function renderHistory() {
    var u = unit(), list = data(), body = $('history-body');
    body.textContent = '';
    $('history-empty').hidden = list.length > 0;
    $('history').hidden = list.length === 0;
    $('hist-count').textContent = list.length ? '(' + list.length + ')' : '';
    var PAGE = 30, stop = state.showAll ? 0 : Math.max(0, list.length - PAGE);
    for (var i = list.length - 1; i >= stop; i--) {
      var e = list[i], prev = i > 0 ? list[i - 1] : null;
      var chg = prev ? (u === 'lb' ? (e.kg - prev.kg) / WT.KG_PER_LB : e.kg - prev.kg) : null;
      var chgGood = prev ? isUnitGood(e.kg - prev.kg) : null;
      var armed = state.armedDelete === e.date;
      var edit = el('button', { type: 'button', class: 'btn small', 'data-act': 'edit', 'data-date': e.date, 'aria-label': 'Edit entry for ' + WT.formatDate(e.date, true), text: 'Edit' });
      var del = el('button', { type: 'button', class: 'btn small danger' + (armed ? ' armed' : ''), 'data-act': 'delete', 'data-date': e.date,
        'aria-label': (armed ? 'Confirm delete entry for ' : 'Delete entry for ') + WT.formatDate(e.date, true), text: armed ? 'Confirm?' : 'Delete' });
      var tr = el('tr', state.editing === e.date ? { class: 'editing' } : {}, [
        el('td', { text: WT.formatDate(e.date, true) }),
        el('td', { class: 'num', text: WT.fmt(e.kg, u) + ' ' + u }),
        el('td', { class: 'num' + (chgGood == null ? '' : chgGood ? ' good' : ' bad'), text: chg == null ? '—' : signed(chg) }),
        el('td', { class: 'note', text: e.note }),
        el('td', { class: 'row-actions' }, [edit, del])
      ]);
      body.appendChild(tr);
    }
    var more = $('history-more');
    more.hidden = list.length <= PAGE;
    more.textContent = state.showAll ? 'Show latest ' + PAGE + ' only' : 'Show all ' + list.length + ' entries';
  }

  function renderDataButtons() {
    $('clear-btn').disabled = state.demo || !state.entries.length;
    $('import-file').disabled = state.demo;
    $('import-label').style.opacity = state.demo ? .5 : '';
    $('import-label').title = state.demo ? 'Exit demo mode to import your own data' : '';
    $('demo-btn').textContent = state.demo ? 'Exit demo' : 'View demo data';
    $('demo-btn').disabled = false;
    $('sync-push').disabled = state.demo; $('sync-pull').disabled = state.demo;
    if (document.activeElement !== $('sync-url')) $('sync-url').value = state.settings.syncUrl || '';
    if (document.activeElement !== $('sync-token')) $('sync-token').value = state.settings.syncSecret || '';
  }

  /* ---------- entry form ---------- */
  function showError(msg) { var n = $('form-error'); n.textContent = msg || ''; n.hidden = !msg; }

  function resetForm() {
    state.editing = null;
    $('f-date').value = WT.todayStr();
    $('f-weight').value = '';
    $('f-note').value = '';
    $('form-title').textContent = 'Log a weigh-in';
    $('save-btn').textContent = 'Save entry';
    $('cancel-edit').hidden = true;
    showError('');
  }

  function onSubmit(ev) {
    ev.preventDefault();
    var date = $('f-date').value, raw = $('f-weight').value.replace(',', '.');
    var v = parseFloat(raw);
    if (!WT.isValidDate(date)) return showError('Please choose a valid date.');
    if (date > WT.todayStr()) return showError('That date is in the future.');
    if (!isFinite(v)) return showError('Please enter your weight.');
    var kg = WT.round(WT.unitToKg(v, unit()), 3);
    if (kg < WT.MIN_KG || kg > WT.MAX_KG) return showError('That weight looks out of range (' + Math.ceil(WT.kgToUnit(WT.MIN_KG, unit())) + '–' + Math.floor(WT.kgToUnit(WT.MAX_KG, unit())) + ' ' + unit() + ').');
    var existed = data().some(function (e) { return e.date === date; });
    var editedFrom = state.editing;
    var list = data();
    if (editedFrom && editedFrom !== date) list = WT.remove(list, editedFrom); // date was changed while editing
    setData(WT.upsert(list, { date: date, kg: kg, note: $('f-note').value.trim(), updatedAt: new Date().toISOString() }));
    toast((editedFrom || existed) ? 'Entry updated.' : 'Entry saved.' + (state.demo ? ' (Demo only, not stored.)' : ''));
    resetForm();
    render();
  }

  function startEdit(date) {
    var e = data().find(function (x) { return x.date === date; });
    if (!e) return;
    state.editing = date; state.armedDelete = null;
    $('f-date').value = e.date;
    $('f-weight').value = WT.round(WT.kgToUnit(e.kg, unit()), 1);
    $('f-note').value = e.note || '';
    $('form-title').textContent = 'Edit entry';
    $('save-btn').textContent = 'Update entry';
    $('cancel-edit').hidden = false;
    showError('');
    render();
    $('f-weight').focus();
    $('entry-form').scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  function onHistoryClick(ev) {
    var b = ev.target.closest('button[data-act]');
    if (!b) return;
    var date = b.dataset.date;
    if (b.dataset.act === 'edit') return startEdit(date);
    if (state.armedDelete === date) {
      state.armedDelete = null;
      if (state.editing === date) resetForm();
      setData(WT.remove(data(), date));
      toast('Entry deleted.');
    } else {
      state.armedDelete = date;
    }
    render();
    var again = document.querySelector('button[data-act="delete"][data-date="' + date + '"]');
    if (again) again.focus();
  }

  /* ---------- CSV ---------- */
  function download(name, text, type) {
    var url = URL.createObjectURL(new Blob([text], { type: type }));
    var a = el('a', { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function onExport() {
    if (!data().length) return toast('Nothing to export yet.');
    download('weight-tracker-' + WT.todayStr() + '.csv', WT.toCSV(data(), unit()), 'text/csv;charset=utf-8');
    toast('Exported ' + data().length + ' entries as CSV.');
  }

  function onImport(ev) {
    var file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return toast('That file is too large for a weight CSV.');
    file.text().then(function (text) {
      var res = WT.fromCSV(text, unit());
      if (!res.entries.length) {
        return toast(res.skipped.length ? 'Nothing imported: ' + res.skipped[0].reason + ' (line ' + res.skipped[0].line + ').' : 'The file is empty.');
      }
      var have = {}; state.entries.forEach(function (e) { have[e.date] = true; });
      var updated = res.entries.filter(function (e) { return have[e.date]; }).length;
      var stamp = new Date().toISOString();
      state.entries = WT.normalize(state.entries.concat(res.entries.map(function (e) { e.updatedAt = stamp; return e; })));
      saveEntries();
      var msg = 'Imported ' + res.entries.length + ' entries' + (updated ? ' (' + updated + ' replaced existing dates)' : '') + (res.skipped.length ? ', skipped ' + res.skipped.length + ' invalid row(s)' : '') + '.';
      toast(msg);
      render();
    }, function () { toast('Could not read that file.'); });
  }

  /* ---------- optional Google Sheets sync ---------- */
  function syncStatus(msg) { $('sync-status').textContent = msg; }

  function syncCall(payload) {
    var url = (state.settings.syncUrl || '').trim();
    if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) return Promise.reject(new Error('Enter your Apps Script web app URL first (it starts with https://script.google.com/).'));
    if (!state.settings.syncSecret) return Promise.reject(new Error('Enter your secret first.'));
    payload.secret = state.settings.syncSecret;
    // text/plain avoids a CORS preflight, which Apps Script web apps do not answer.
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload), redirect: 'follow' })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (!j.ok) throw new Error(j.error || 'The script returned an error.'); return j; });
  }

  function onPush() {
    syncStatus('Pushing…');
    syncCall({ action: 'push', entries: state.entries.map(function (e) { return { date: e.date, kg: e.kg, note: e.note, updatedAt: e.updatedAt || '' }; }) })
      .then(function (j) { syncStatus('Pushed ' + state.entries.length + ' entries. The sheet now has ' + j.total + ' rows.'); })
      .catch(function (e) { syncStatus('Push failed: ' + e.message); });
  }

  function onPull() {
    syncStatus('Pulling…');
    syncCall({ action: 'pull' }).then(function (j) {
      var local = {}; state.entries.forEach(function (e) { local[e.date] = e; });
      var changed = 0;
      WT.normalize(j.entries || []).forEach(function (r) {
        var l = local[r.date];
        if (!l || (r.updatedAt || '') > (l.updatedAt || '')) { local[r.date] = r; changed++; }
      });
      state.entries = WT.normalize(Object.keys(local).map(function (d) { return local[d]; }));
      saveEntries(); render();
      syncStatus('Pulled from the sheet: ' + changed + ' new or newer entries merged.');
    }).catch(function (e) { syncStatus('Pull failed: ' + e.message); });
  }

  /* ---------- wiring ---------- */
  function init() {
    resetForm();
    $('entry-form').addEventListener('submit', onSubmit);
    $('cancel-edit').addEventListener('click', function () { resetForm(); render(); });
    $('history-more').addEventListener('click', function () { state.showAll = !state.showAll; render(); });
    $('history-body').addEventListener('click', onHistoryClick);
    $('export-btn').addEventListener('click', onExport);
    $('import-file').addEventListener('change', onImport);
    $('exit-demo').addEventListener('click', exitDemo);
    $('demo-btn').addEventListener('click', function () { if (state.demo) exitDemo(); else { enterDemo(); } });

    var clearBtn = $('clear-btn'), clearTimer;
    clearBtn.addEventListener('click', function () {
      if (!clearBtn.classList.contains('armed')) {
        clearBtn.classList.add('armed'); clearBtn.textContent = 'Click again to delete everything';
        clearTimer = setTimeout(disarm, 4000); return;
      }
      disarm();
      state.entries = []; saveEntries(); resetForm(); render(); toast('All entries deleted.');
    });
    function disarm() { clearTimeout(clearTimer); clearBtn.classList.remove('armed'); clearBtn.textContent = 'Delete all my data'; }

    document.querySelectorAll('[data-unit]').forEach(function (b) {
      b.addEventListener('click', function () {
        var fv = parseFloat($('f-weight').value);
        if (isFinite(fv)) $('f-weight').value = WT.round(WT.kgToUnit(WT.unitToKg(fv, unit()), b.dataset.unit), 1);
        state.settings.unit = b.dataset.unit; saveSettings(); render();
      });
    });
    document.querySelectorAll('#range button').forEach(function (b) {
      b.addEventListener('click', function () { state.range = b.dataset.range; render(); });
    });
    $('theme-btn').addEventListener('click', function () {
      var dark = document.documentElement.dataset.theme === 'dark' ||
        (!document.documentElement.dataset.theme && window.matchMedia('(prefers-color-scheme: dark)').matches);
      state.settings.theme = dark ? 'light' : 'dark';
      document.documentElement.dataset.theme = state.settings.theme;
      saveSettings(); render();
    });
    $('s-goal').addEventListener('change', function () {
      var v = parseFloat($('s-goal').value.replace(',', '.'));
      if (!$('s-goal').value.trim()) state.settings.goalKg = null;
      else if (isFinite(v)) {
        var kg = WT.round(WT.unitToKg(v, unit()), 3);
        if (kg < WT.MIN_KG || kg > WT.MAX_KG) { toast('That goal looks out of range.'); return render(); }
        state.settings.goalKg = kg;
      }
      saveSettings(); render();
    });
    $('s-window').addEventListener('change', function () { state.settings.window = +$('s-window').value; saveSettings(); render(); });
    $('sync-url').addEventListener('change', function () { state.settings.syncUrl = $('sync-url').value.trim(); saveSettings(); });
    $('sync-token').addEventListener('change', function () { state.settings.syncSecret = $('sync-token').value; saveSettings(); });
    $('sync-push').addEventListener('click', function () { state.settings.syncUrl = $('sync-url').value.trim(); state.settings.syncSecret = $('sync-token').value; saveSettings(); onPush(); });
    $('sync-pull').addEventListener('click', function () { state.settings.syncUrl = $('sync-url').value.trim(); state.settings.syncSecret = $('sync-token').value; saveSettings(); onPull(); });

    var resizeTimer, lastW = document.documentElement.clientWidth;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        if (document.documentElement.clientWidth !== lastW) { lastW = document.documentElement.clientWidth; renderCharts(); }
      }, 120);
    });
    render();
  }

  init();
})();
