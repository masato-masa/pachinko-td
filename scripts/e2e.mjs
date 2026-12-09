// 実ブラウザ（Chrome）で最後まで自動プレイして、画面ごとのスクショと数値を出す。必ず ?mute 付き。
// 使い方: node scripts/e2e.mjs [URL] [出力フォルダ]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const url = process.argv[2] ?? 'http://localhost:5191/pachinko-td/?mute&ads=sim';
const out = process.argv[3] ?? 'shots';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.addInitScript(() => localStorage.setItem('pachinko-td.save', JSON.stringify({ v: 1, gold: 3000, levels: { power: 6, speed: 4, reload: 4, multi: 1, aim: 2, baseHp: 4, gold: 2 }, balls: ['yarn', 'bell', 'iron', 'ice'], loadout: ['yarn', 'bell', 'iron'], stars: new Array(50).fill(0), settings: { sound: true, haptics: true, shake: true }, clears: 0 })));
await page.goto(url);
await page.waitForSelector('text=あそぶ');
await page.screenshot({ path: `${out}/1-title.png` });
await page.click('text=あそぶ');
await page.waitForSelector('.cell');
await page.screenshot({ path: `${out}/2-stages.png` });
await page.locator('.cell').nth(0).click({ force: true });
await page.waitForSelector('canvas');
await page.waitForTimeout(1500);
const box = await page.locator('canvas').boundingBox();
// fps 計測（実ブラウザの rAF）
await page.evaluate(() => { window.__f = []; let l = performance.now(); const f = (n) => { window.__f.push(n - l); l = n; requestAnimationFrame(f); }; requestAnimationFrame(f); });
const t0 = Date.now();
let shots = 0;
while (Date.now() - t0 < 90000 && !(await page.locator('.result').count())) {
  const sx = box.x + box.width * 0.5, sy = box.y + box.height * 0.8;
  const dx = (Math.random() - 0.5) * 100;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx + dx * 0.5, sy + 45, { steps: 3 });
  await page.mouse.move(sx + dx, sy + 90, { steps: 3 });
  if (shots === 12) await page.screenshot({ path: `${out}/3-battle.png` });
  await page.mouse.up();
  shots++;
  await page.waitForTimeout(350);
}
await page.waitForSelector('.result', { timeout: 20000 });
await page.waitForTimeout(2600);
await page.screenshot({ path: `${out}/4-result.png` });
const fps = await page.evaluate(() => { const a = window.__f.slice(10); a.sort((x, y) => x - y); return { avg: (a.reduce((s, v) => s + v, 0) / a.length).toFixed(1), p95: a[Math.floor(a.length * 0.95)].toFixed(1), max: a[a.length - 1].toFixed(1), n: a.length }; });
console.log(JSON.stringify({ shots, seconds: ((Date.now() - t0) / 1000) | 0, fps, result: await page.locator('.result').innerText(), errors }, null, 1));
await browser.close();
