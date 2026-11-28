/**
 * Weight Tracker — optional Google Sheets sync (Google Apps Script).
 *
 * This script is bound to a Google Sheet that YOU own. It stores one row per date:
 *   date | weight_kg | note | updated_at
 *
 * Setup (details in sync/README.md):
 *   1. Create a Google Sheet, then Extensions > Apps Script, and paste this file in.
 *   2. Project Settings > Script Properties > add  SYNC_SECRET = a long random string.
 *   3. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
 *   4. Paste the web app URL and the same secret into the app's "Google Sheets sync" panel.
 *
 * Requests are JSON sent as text/plain via POST: { action: 'push' | 'pull', secret: '...', entries?: [...] }
 * Nothing in this file is specific to any one sheet; it uses the sheet the script is bound to.
 */

var SHEET_NAME = 'Weights';
var HEADER = ['date', 'weight_kg', 'note', 'updated_at'];

function doPost(e) {
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!isAuthorized_(req.secret)) return respond_({ ok: false, error: 'Unauthorized' });

    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      if (req.action === 'pull') return respond_({ ok: true, entries: readAll_() });
      if (req.action === 'push') return respond_({ ok: true, total: pushEntries_(req.entries || []) });
      return respond_({ ok: false, error: 'Unknown action' });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return respond_({ ok: false, error: String(err && err.message || err) });
  }
}

/** Open the web app URL in a browser to confirm it is deployed. It never returns data. */
function doGet() {
  return respond_({ ok: true, message: 'Weight Tracker sync is running. Use the app to push or pull.' });
}

function isAuthorized_(secret) {
  var expected = PropertiesService.getScriptProperties().getProperty('SYNC_SECRET');
  return !!expected && typeof secret === 'string' && secret.length === expected.length && secret === expected;
}

function getSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(HEADER);
    sheet.setFrozenRows(1);
    sheet.getRange('A:A').setNumberFormat('@'); // keep dates as plain text, not Date objects
  }
  return sheet;
}

/** Cells may come back as Date objects if the column was auto-formatted; normalise to yyyy-MM-dd. */
function dateKey_(cell) {
  return cell instanceof Date
    ? Utilities.formatDate(cell, Session.getScriptTimeZone(), 'yyyy-MM-dd')
    : String(cell).trim();
}

function readAll_() {
  var values = getSheet_().getDataRange().getValues();
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var date = dateKey_(values[i][0]);
    var kg = Number(values[i][1]);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isFinite(kg)) continue;
    out.push({ date: date, kg: kg, note: String(values[i][2] || ''), updatedAt: String(values[i][3] || '') });
  }
  return out;
}

/** Upsert by date. An incoming row only replaces an existing one if it is at least as new. Returns total rows. */
function pushEntries_(entries) {
  var sheet = getSheet_();
  var values = sheet.getDataRange().getValues();
  var rowByDate = {};
  for (var i = 1; i < values.length; i++) rowByDate[dateKey_(values[i][0])] = i + 1;

  var append = [];
  entries.forEach(function (e) {
    if (!e || !/^\d{4}-\d{2}-\d{2}$/.test(e.date) || !isFinite(e.kg)) return;
    var row = [e.date, Number(e.kg), String(e.note || '').slice(0, 280), String(e.updatedAt || '')];
    var existing = rowByDate[e.date];
    if (!existing) {
      append.push(row);
    } else {
      var existingUpdated = String(values[existing - 1][3] || '');
      if (row[3] >= existingUpdated) sheet.getRange(existing, 1, 1, 4).setValues([row]);
    }
  });
  if (append.length) sheet.getRange(sheet.getLastRow() + 1, 1, append.length, 4).setValues(append);
  return sheet.getLastRow() - 1;
}

function respond_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
