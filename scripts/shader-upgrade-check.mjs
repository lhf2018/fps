// Loads play.html with each shader-upgrade A/B variant, fails on any shader compile or
// page error, and saves a screenshot per variant for side-by-side comparison.
//   node scripts/shader-upgrade-check.mjs   (dev server on RANGE_URL, default :5173)
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const base = process.env.RANGE_URL || 'http://127.0.0.1:5173/';
const output = process.env.RANGE_SCREENSHOTS || 'artifacts/shader-upgrades';
await mkdir(output, { recursive: true });
const variants = (process.env.VARIANTS || 'base:hfog=0&saa=0;upgraded:;agx:tm=agx;night-base:light=night&hfog=0&saa=0;night-upgraded:light=night')
  .split(';').map(entry => entry.split(':'));
const browser = await chromium.launch({
  channel: process.env.RANGE_CHANNEL || 'chrome',
  headless: process.env.RANGE_HEADLESS === '1',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'],
});
let failed = false;
for (const [name, query] of variants) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' || /Shader Error|VALIDATE_STATUS/.test(message.text())) errors.push(message.text());
  });
  await page.goto(new URL('./play.html?quality=high&' + query + '&debug=1&fullscreen=0', base).href);
  try {
    await page.locator('#action:enabled').waitFor({ timeout: 240000 });
    await page.waitForFunction(() => !!window.rangeDebug, undefined, { timeout: 240000 });
    await page.waitForTimeout(2500);
    // The paused menu blurs and dims the canvas; strip it so only the 3D frame is compared.
    await page.addStyleTag({ content: '#overlay{display:none!important} *{filter:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important}' });
    await page.waitForTimeout(600);
    await page.locator('canvas').first().screenshot({ path: join(output, name + '.png') });
  } catch (error) { errors.push(error.message); }
  const shaderErrors = errors.filter(text => !/favicon/.test(text));
  console.log(name.padEnd(16), shaderErrors.length ? 'FAIL\n  ' + shaderErrors.join('\n  ').slice(0, 1800) : 'ok');
  failed ||= shaderErrors.length > 0;
  await page.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
