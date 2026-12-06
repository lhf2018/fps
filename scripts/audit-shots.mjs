import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const output = process.env.RANGE_SCREENSHOTS || 'artifacts/audit';
await mkdir(output, { recursive: true });
const base = process.env.RANGE_URL || 'http://127.0.0.1:5173/';
const browser = await chromium.launch({
  headless: process.env.RANGE_HEADLESS === '1',
  args: ['--enable-unsafe-swiftshader'],
});
const shot = (page, name) => page.screenshot({ path: join(output, name + '.png') });
try {
  // Launcher profile and records.
  const menu = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await menu.goto(base + '?quality=performance&light=day&fullscreen=0');
  await menu.waitForTimeout(600);
  await shot(menu, '01-home');
  await menu.getByRole('button', { name: /战绩与档案/ }).click();
  await menu.waitForTimeout(300);
  await shot(menu, '02-records');
  await menu.close();

  // Night storm battle, HUD, ADS, scoreboard, pause settings.
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', error => console.error('pageerror', error.message));
  await page.goto(base + 'play.html?mode=battle&debug=1&quality=performance&light=night&weather=storm&fullscreen=0&uiScale=1');
  await page.locator('#action:enabled').waitFor({ timeout: 180000 });
  await page.waitForFunction(() => !!window.rangeDebug, undefined, { timeout: 180000 });
  await page.locator('#action').click();
  await page.waitForTimeout(500);
  await shot(page, '03-countdown');
  await page.waitForTimeout(3600);
  await shot(page, '04-battle-hud');
  await page.keyboard.down('Tab');
  await page.waitForTimeout(500);
  await shot(page, '05-scoreboard');
  await page.keyboard.up('Tab');
  await page.evaluate(() => rangeDebug.ads(true));
  await page.waitForTimeout(900);
  await shot(page, '06-ads');
  await page.evaluate(() => rangeDebug.ads(false));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.locator('#pause-settings summary').click();
  await page.waitForTimeout(200);
  await shot(page, '07-pause-settings');
  await page.close();
} finally {
  await browser.close();
}
console.log('audit screenshots written to', output);
