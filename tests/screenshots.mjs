// Renders the README screenshots from the built-in demo data (fictional). Run: npm run screenshots
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';
import { serve } from './serve.mjs';

const chrome = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
const server = await serve(0);
const url = 'http://127.0.0.1:' + server.address().port + '/index.html';
const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox'] });

async function shot(file, { width, height, dark, mobile, fullPage }) {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 2, isMobile: !!mobile, hasTouch: !!mobile });
  await page.evaluateOnNewDocument((d) => { localStorage.setItem('wt.v1.settings', JSON.stringify({ theme: d ? 'dark' : 'light' })); }, !!dark);
  await page.goto(url, { waitUntil: 'networkidle0' });
  await page.screenshot({ path: 'screenshots/' + file, clip: mobile ? { x: 0, y: 0, width, height: 1700 } : undefined, captureBeyondViewport: !!mobile });
  await page.close();
}

await shot('desktop-light.png', { width: 1100, height: 1180 });
await shot('desktop-dark.png', { width: 1100, height: 1180, dark: true });
await shot('mobile.png', { width: 390, height: 844, mobile: true, fullPage: true });
await browser.close();
server.close();
console.log('Screenshots written to screenshots/');
