# Weight Tracker

A small, private weight tracker that runs entirely in your browser. No account, no backend, no tracking. Log your weigh-ins, see the trend through the noise, and keep your data on your own device.

**Live demo:** https://alicianaruse.github.io/weight-tracker/ (it opens with clearly fictional sample data so you can see how it looks)

![Weight Tracker on desktop, showing the trend chart with a 7-day moving average, goal line and weekly change](screenshots/desktop-light.png)

<p>
  <img src="screenshots/desktop-dark.png" alt="Dark theme" width="49%">
  <img src="screenshots/mobile.png" alt="Phone layout" width="24%">
</p>

## Why I built it

I wanted a tracker that was simple and mine. The first version was a personal tool I built for myself and kept improving with AI: I'd describe what I wanted, try it, then ask for the next change. It grew into a single large page tied to my own Google Sheet and a plan that only made sense for me.

This repo is the cleaned-up rebuild. It keeps what I actually used (fast daily logging, a trend I can trust, a goal line, optional Sheets sync) and drops everything personal. It now works for anyone, and it's small enough to read in one sitting.

## Features

- **Fast logging:** add, edit and delete weigh-ins, each with an optional note.
- **Trend chart:** daily points plus a moving average (7, 14 or 30 days) so one heavy day doesn't hide the real direction. Hover or tap for details.
- **Goal line:** set a goal and see how far away you are.
- **Weekly change:** a bar chart comparing each week's average with the week before.
- **Summary cards:** current weight, change since you started, distance to goal, smoothed trend and weekly rate.
- **kg / lb:** switch any time. Data is stored in kilograms, so nothing is lost to rounding.
- **CSV import and export:** back up your data or bring it in from a spreadsheet.
- **Demo mode:** a first visit shows fictional sample data so the charts aren't empty. Nothing from demo mode is saved.
- **Private by default:** everything is stored in your browser's localStorage. Nothing is sent anywhere unless you turn on the optional Sheets sync.
- **Light and dark themes**, responsive layout, keyboard-friendly, and no runtime dependencies (the charts are plain SVG).

## How to use it

1. Open the app. On a first visit you'll see the demo. Click **Start with my own data**.
2. Pick your unit (kg or lb) and optionally set a goal weight in **Settings**.
3. Enter the date and weight, then **Save entry**. Click **Edit** or **Delete** on any row of the history to change it.
4. Use **Export CSV** now and then. Browsers can clear site data, and a CSV is your backup.

### CSV format

```csv
date,weight,unit,note
2026-03-01,72.4,kg,Starting point
2026-03-02,159.6,lb,Units can be mixed per row
```

- `date` must be `YYYY-MM-DD`.
- `unit` is optional (`kg` or `lb`). Without it, your currently selected unit is assumed.
- Columns named `weight_kg` or `weight_lb` also work, and `note` is optional.
- Importing merges with your existing data. A row for a date you already have replaces it.
- Rows that can't be read are skipped, and the app tells you how many.

[`docs/sample-fictional-data.csv`](docs/sample-fictional-data.csv) is a made-up file you can use to try an import.

## Run it yourself

It's plain HTML, CSS and JavaScript, so there's no build step.

```bash
git clone https://github.com/alicianaruse/weight-tracker.git
cd weight-tracker
npm start        # serves http://localhost:8080 (or just open index.html)
```

### Host it on GitHub Pages

1. Push the repo to GitHub.
2. Go to **Settings → Pages**, choose **Deploy from a branch**, then `main` and `/ (root)`.
3. After a minute it's live at `https://<your-username>.github.io/weight-tracker/`.

Your entries are stored per browser and per site address, so they stay on the device you used.

## Optional: sync with Google Sheets

If you want a copy of your data in a Google Sheet, you can deploy the small script in [`sync/Code.gs`](sync/Code.gs) to your own Google account. The app works fully without it, and nothing is configured by default.

Follow [`sync/README.md`](sync/README.md). In short: create a Sheet, paste in the script, set a `SYNC_SECRET`, deploy it as a web app, then paste the URL and secret into the app. They're stored only in your browser. Sync is manual (**Push** and **Pull** buttons), merges by date with the newest edit winning, and doesn't sync deletions.

## Tests

```bash
npm install            # only needed for the browser test (puppeteer-core)
npm run test:unit      # moving average, weekly change, CSV parsing, conversions, demo data
npm run test:e2e       # headless Chrome: add/edit/delete, import/export, units, sync (mocked), console errors
npm run screenshots    # regenerate the images above from the demo data
```

The end-to-end test needs Chrome or Chromium. Set `CHROME_PATH` if it isn't found automatically.

## Project layout

```
index.html        the app shell
css/style.css     styles, light and dark themes
js/core.js        pure logic: dates, units, stats, CSV, demo data (unit tested)
js/charts.js      dependency-free SVG charts
js/app.js         UI and storage
sync/             optional Google Sheets sync (Apps Script + setup guide)
tests/            unit tests, end-to-end test, screenshot script
docs/             a fictional sample CSV
```

## Privacy and limits

- Your data stays in your browser unless you set up Sheets sync yourself.
- If you clear your browser data, your entries go with it. Export a CSV to be safe.
- This is a personal logging tool. It isn't medical software and doesn't give health advice.

## License

MIT, copyright 2026 Alicia Naruse. See [LICENSE](LICENSE).
