# Optional: Google Sheets sync

The tracker works fully on its own. Your entries live in your browser's localStorage. If you also want a copy in a Google Sheet (for example to use it on two devices or to keep a backup you can open in Sheets), you can deploy the small script in [`Code.gs`](Code.gs) to **your own** Google account.

Nothing here is pre-configured. There is no shared server, and no Sheet ID or URL is baked into the app. You create the Sheet, the script and the secret yourself.

## Set it up

1. Create a new Google Sheet. Name it whatever you like.
2. Open **Extensions → Apps Script**, delete the sample code and paste in the contents of [`Code.gs`](Code.gs). Save.
3. Open **Project Settings → Script Properties → Add script property**:
   - Property: `SYNC_SECRET`
   - Value: a long random string (a password manager can generate one)
4. Click **Deploy → New deployment → Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone** (the secret is what protects it; requests without it are rejected)
5. Authorise when Google asks, then copy the **Web app URL** (it ends in `/exec`).
6. In the tracker, open **Your data → Optional: Google Sheets sync**, paste the URL and the secret. They are stored only in your browser.

## How it works

- The script keeps one row per date in a tab called `Weights`: `date | weight_kg | note | updated_at`.
- **Push to Sheet** sends your local entries. A row only replaces an existing one if it is at least as new (by `updated_at`).
- **Pull from Sheet** merges the sheet into your browser: dates you don't have are added, and newer rows win.
- Weights are always stored in kilograms, whichever unit you display.
- Deleting an entry is **not** synced. Delete it in both places if you want it gone.

## Security notes

- Anyone who has both the URL and the secret can read and write the sheet, so treat them like a password.
- The secret is saved in the browser's localStorage. Don't paste it on a shared computer.
- If you change `SYNC_SECRET` in Script Properties, update it in the app too.
- After editing `Code.gs` you must create a **new deployment version** (Deploy → Manage deployments → Edit → New version) for changes to take effect.
