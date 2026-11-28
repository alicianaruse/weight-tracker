// End-to-end test in headless Chrome. Needs: npm install, and Chrome/Chromium (set CHROME_PATH if not auto-found).
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { serve } from './serve.mjs';

const chrome = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
assert.ok(chrome, 'Chrome not found. Set CHROME_PATH.');

const server = await serve(0).catch(() => serve(8123));
const url = 'http://127.0.0.1:' + server.address().port + '/index.html';
const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 1200, height: 900 });

const problems = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push('console.' + m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('requestfailed', (r) => problems.push('requestfailed: ' + r.url()));

const downloads = await mkdtemp(join(tmpdir(), 'wt-dl-'));
const cdp = await page.createCDPSession();
await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads, eventsEnabled: true });

let step = 0;
const ok = (msg) => console.log('  ✓ ' + msg);
const text = (sel) => page.$eval(sel, (n) => n.textContent.trim());
const rows = () => page.$$eval('#history-body tr', (trs) => trs.map((tr) => [...tr.children].slice(0, 4).map((td) => td.textContent.trim())));
async function addEntry(date, weight, note = '') {
  await page.$eval('#f-date', (n, v) => { n.value = v; }, date);
  await page.$eval('#f-weight', (n) => { n.value = ''; });
  await page.type('#f-weight', String(weight));
  await page.$eval('#f-note', (n, v) => { n.value = v; }, note);
  await page.click('#save-btn');
}
const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('wt.v1.entries') || '[]'));

try {
  console.log('1. Demo mode on first visit');
  await page.goto(url, { waitUntil: 'networkidle0' });
  assert.equal(await page.$eval('#demo-banner', (n) => !n.hidden), true);
  assert.ok((await page.$$('#trend-chart circle.dot')).length > 20, 'dots drawn');
  assert.ok(await page.$('#trend-chart path.ma'), 'moving average drawn');
  assert.ok(await page.$('#trend-chart line.goal'), 'goal line drawn');
  assert.ok((await page.$$('#weekly-chart rect.bar')).length >= 8, 'weekly bars drawn');
  assert.deepEqual(await stored(), [], 'demo does not write to localStorage');
  ok('banner, dots, moving average, goal line and weekly bars render; nothing stored');

  await page.hover('#trend-chart svg rect.hit');
  const box = await (await page.$('#trend-chart svg rect.hit')).boundingBox();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2);
  assert.equal(await page.$eval('#trend-chart .tooltip', (n) => !n.hidden), true, 'tooltip shows on hover');
  ok('hover tooltip works');

  console.log('2. Leave demo, start empty');
  await page.click('#exit-demo');
  assert.equal(await page.$eval('#demo-banner', (n) => n.hidden), true);
  assert.equal((await rows()).length, 0);
  assert.equal(await text('#history-empty').then((t) => t.startsWith('No entries')), true);
  ok('empty state shown');

  console.log('3. Add, edit, delete');
  await addEntry('2026-11-01', 72.4, 'first');
  await addEntry('2026-11-08', 71.9);
  await addEntry('2026-11-15', 71.2, 'with a "quote", and comma');
  assert.deepEqual((await rows()).map((r) => r[0] + '|' + r[1]), ['Nov 15, 2026|71.2 kg', 'Nov 8, 2026|71.9 kg', 'Nov 1, 2026|72.4 kg']);
  assert.equal((await stored()).length, 3);
  ok('3 entries added and persisted');

  await page.click('button[data-act="edit"][data-date="2026-11-08"]');
  assert.equal(await page.$eval('#f-weight', (n) => n.value), '71.9');
  assert.equal(await text('#save-btn'), 'Update entry');
  await page.$eval('#f-weight', (n) => { n.value = ''; });
  await page.type('#f-weight', '71.5');
  await page.click('#save-btn');
  assert.equal((await rows())[1][1], '71.5 kg');
  assert.equal((await stored()).length, 3, 'edit does not duplicate');
  ok('edit updates the entry in place');

  await page.click('button[data-act="delete"][data-date="2026-11-01"]');
  assert.equal((await rows()).length, 3, 'first click only arms delete');
  await page.click('button[data-act="delete"][data-date="2026-11-01"]');
  assert.equal((await rows()).length, 2);
  assert.ok(!(await stored()).some((e) => e.date === '2026-11-01'));
  ok('delete needs a second click, then removes the entry');

  await addEntry('2999-01-01', 70);
  assert.match(await text('#form-error'), /future/);
  await addEntry('2026-11-02', 5);
  assert.match(await text('#form-error'), /out of range/);
  await page.$eval('#f-date', (n) => { n.value = ''; }); // reset happens on success only
  ok('validation rejects future dates and implausible weights');
  await page.reload({ waitUntil: 'networkidle0' });

  console.log('4. Units');
  await page.click('#unit-lb');
  const lbRow = (await rows())[0];
  assert.equal(lbRow[1], '157.0 lb'); // 71.2 kg
  await page.click('#unit-kg');
  assert.equal((await rows())[0][1], '71.2 kg');
  assert.equal((await stored()).find((e) => e.date === '2026-11-15').kg, 71.2, 'storage stays in kg');
  ok('kg/lb toggle converts display only');

  console.log('5. Goal and settings');
  await page.type('#s-goal', '70');
  await page.$eval('#s-goal', (n) => n.dispatchEvent(new Event('change', { bubbles: true })));
  assert.ok(await page.$('#trend-chart line.goal'));
  assert.match(await page.$eval('#stats', (n) => n.textContent), /1\.2\s*kg\s*above goal of 70\.0/);
  ok('goal line and "to goal" update');

  console.log('6. Export CSV');
  await page.click('#export-btn');
  let files = [];
  for (let i = 0; i < 40 && !files.some((f) => f.endsWith('.csv')); i++) { await new Promise((r) => setTimeout(r, 100)); files = await readdir(downloads); }
  const csvName = files.find((f) => f.endsWith('.csv'));
  assert.ok(csvName, 'a CSV was downloaded');
  const csv = await readFile(join(downloads, csvName), 'utf8');
  assert.equal(csv.split('\n')[0], 'date,weight,unit,note');
  assert.ok(csv.includes('2026-11-15,71.2,kg,"with a ""quote"", and comma"'), csv);
  ok('exported ' + csvName);

  console.log('7. Import CSV');
  const imp = join(downloads, 'import.csv');
  await writeFile(imp, 'date,weight,unit,note\n2026-11-15,155,lb,replaced\n2026-11-20,70.8,kg,new row\nnot-a-date,70,kg,bad\n2026-11-22,abc,kg,bad\n');
  await (await page.$('#import-file')).uploadFile(imp);
  await page.waitForFunction(() => /Imported/.test(document.getElementById('toast').textContent));
  assert.match(await text('#toast'), /Imported 2 entries \(1 replaced existing dates\), skipped 2/);
  const list = await stored();
  assert.equal(list.length, 3);
  assert.equal(list.find((e) => e.date === '2026-11-15').note, 'replaced');
  assert.ok(Math.abs(list.find((e) => e.date === '2026-11-15').kg - 70.307) < 0.01, 'lb converted to kg');
  ok('import merged, converted lb to kg, and skipped invalid rows');

  console.log('8. Persistence');
  await page.reload({ waitUntil: 'networkidle0' });
  assert.equal((await rows()).length, 3);
  assert.equal(await page.$eval('#demo-banner', (n) => n.hidden), true, 'demo does not return');
  ok('data survives reload');

  console.log('9. Optional Sheets sync (mocked endpoint)');
  const sheet = [{ date: '2026-12-01', kg: 69.9, note: 'from sheet', updatedAt: '2030-01-01T00:00:00.000Z' }];
  const seen = [];
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    if (!r.url().startsWith('https://script.google.com/')) return r.continue();
    const body = JSON.parse(r.postData());
    seen.push(body);
    const payload = body.secret !== 'shh' ? { ok: false, error: 'Unauthorized' }
      : body.action === 'pull' ? { ok: true, entries: sheet } : { ok: true, total: body.entries.length };
    r.respond({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(payload) });
  });
  await page.$eval('#sync', (n) => { n.open = true; });
  await page.type('#sync-url', 'https://script.google.com/macros/s/TEST/exec');
  await page.type('#sync-token', 'wrong');
  await page.click('#sync-push');
  await page.waitForFunction(() => /Push failed/.test(document.getElementById('sync-status').textContent));
  await page.$eval('#sync-token', (n) => { n.value = ''; });
  await page.type('#sync-token', 'shh');
  await page.click('#sync-push');
  await page.waitForFunction(() => /Pushed 3 entries/.test(document.getElementById('sync-status').textContent));
  await page.click('#sync-pull');
  await page.waitForFunction(() => /1 new or newer/.test(document.getElementById('sync-status').textContent));
  assert.equal((await stored()).length, 4);
  assert.equal(seen[1].entries.length, 3);
  ok('push/pull work, wrong secret is reported');

  console.log('10. Delete all data');
  await page.click('#clear-btn');
  await page.click('#clear-btn');
  assert.equal((await stored()).length, 0);
  ok('delete-all needs two clicks and empties storage');

  console.log('11. Dark theme and narrow screens');
  await page.click('#theme-btn');
  assert.ok(['dark', 'light'].includes(await page.evaluate(() => document.documentElement.dataset.theme)));
  await page.setViewport({ width: 360, height: 800 });
  await page.reload({ waitUntil: 'networkidle0' });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflow <= 0, 'no horizontal page scroll at 360px (was ' + overflow + ')');
  ok('theme toggle works; no horizontal overflow at 360px');

  assert.deepEqual(problems, [], 'console/page errors:\n' + problems.join('\n'));
  ok('no console errors or warnings, no failed requests');
  console.log('\nAll end-to-end checks passed.');
} catch (e) {
  console.error('\nFAILED:', e.message);
  if (problems.length) console.error('Browser problems:\n' + problems.join('\n'));
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
