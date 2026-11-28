// Unit tests for the pure logic in js/core.js. Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const WT = require('../js/core.js');

test('date helpers', () => {
  assert.equal(WT.isValidDate('2026-02-28'), true);
  assert.equal(WT.isValidDate('2026-02-31'), false);
  assert.equal(WT.isValidDate('26-1-1'), false);
  assert.equal(WT.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(WT.weekStart('2026-11-29'), '2026-11-23'); // Sunday -> Monday before
  assert.equal(WT.weekStart('2026-11-23'), '2026-11-23');
});

test('unit conversion round-trips', () => {
  const kg = WT.unitToKg(150, 'lb');
  assert.ok(Math.abs(kg - 68.0389) < 0.001);
  assert.equal(WT.round(WT.kgToUnit(kg, 'lb'), 1), 150);
});

test('normalize sorts, dedupes and drops invalid rows', () => {
  const out = WT.normalize([
    { date: '2026-01-02', kg: 70 }, { date: '2026-01-01', kg: 71 }, { date: '2026-01-02', kg: 69.5 },
    { date: 'nope', kg: 70 }, { date: '2026-01-03', kg: 5 }, { date: '2026-01-04', kg: NaN }
  ]);
  assert.deepEqual(out.map(e => [e.date, e.kg]), [['2026-01-01', 71], ['2026-01-02', 69.5]]);
});

test('moving average uses a trailing calendar window', () => {
  const e = [
    { date: '2026-01-01', kg: 80 }, { date: '2026-01-02', kg: 78 }, { date: '2026-01-10', kg: 70 }
  ];
  const ma = WT.movingAverage(e, 7);
  assert.equal(ma[0].kg, 80);
  assert.equal(ma[1].kg, 79);
  assert.equal(ma[2].kg, 70); // earlier points are outside the 7-day window
});

test('weekly changes compare week averages', () => {
  const e = WT.normalize([
    { date: '2026-11-16', kg: 80 }, { date: '2026-11-18', kg: 80 },
    { date: '2026-11-23', kg: 79 }, { date: '2026-11-25', kg: 78 },
    { date: '2026-11-30', kg: 78.5 }
  ]);
  const w = WT.weeklyChanges(e);
  assert.equal(w.length, 2);
  assert.equal(w[0].week, '2026-11-23');
  assert.ok(Math.abs(w[0].changeKg - -1.5) < 1e-9);
  assert.ok(Math.abs(w[1].changeKg - 0) < 1e-9);
});

test('weekly rate needs enough data and finds the slope', () => {
  assert.equal(WT.weeklyRate([{ date: '2026-01-01', kg: 70 }], 28), null);
  const e = [];
  for (let i = 0; i < 15; i++) e.push({ date: WT.addDays('2026-01-01', i), kg: 80 - i * 0.1 });
  assert.ok(Math.abs(WT.weeklyRate(e, 28) - -0.7) < 1e-9);
});

test('CSV round trip keeps commas, quotes and units', () => {
  const entries = WT.normalize([{ date: '2026-03-01', kg: 70.25, note: 'said "hi", then left' }, { date: '2026-03-02', kg: 70 }]);
  const csvLb = WT.toCSV(entries, 'lb');
  assert.match(csvLb, /^date,weight,unit,note\n/);
  const back = WT.fromCSV(csvLb, 'kg');
  assert.equal(back.skipped.length, 0);
  assert.equal(back.entries[0].note, 'said "hi", then left');
  assert.ok(Math.abs(back.entries[0].kg - 70.25) < 0.01);
});

test('CSV import is forgiving and reports bad rows', () => {
  const r = WT.fromCSV('\uFEFFDate,Weight_kg,Notes\r\n2026-03-01,70.5,ok\r\n2026-13-01,70,bad date\r\n2026-03-03,abc,bad weight\r\n2026-03-04,900,too big\r\n', 'lb');
  assert.equal(r.entries.length, 1);
  assert.equal(r.entries[0].kg, 70.5);
  assert.equal(r.skipped.length, 3);
  assert.equal(WT.fromCSV('foo,bar\n1,2', 'kg').skipped[0].line, 1);
  // plain "weight" column uses the default unit
  assert.ok(Math.abs(WT.fromCSV('date,weight\n2026-03-01,154', 'lb').entries[0].kg - 69.85) < 0.01);
});

test('demo data is deterministic, recent and plausible', () => {
  const a = WT.demoEntries('2026-11-28'), b = WT.demoEntries('2026-11-28');
  assert.deepEqual(a, b);
  assert.equal(a[a.length - 1].date, '2026-11-28');
  assert.ok(a.length > 80);
  assert.ok(a.every(e => e.kg > 70 && e.kg < 80));
});
