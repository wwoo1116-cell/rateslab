/* 한 탭의 **잘라낸 구역**만 크게 찍는다 — 눈으로 재는 마지막 자. */
import { Session, newTab, sleep, until } from '../../measure/cdp.mjs';

const [, , BASE = 'http://localhost:3201', TAB = 'Backtest', X = 0, Y = 840, W = 1920, H = 71, SCALE = 3, OUT = 'crop.png'] = process.argv;
const click = `
const hit = Array.from(document.querySelectorAll('[role="tab"]'))
  .find((e) => (e.textContent||'').trim() === ${JSON.stringify(TAB)});
if (!hit) return 'NOT_FOUND'; hit.click(); return 'OK';`;

const tab = await newTab(`${BASE}/?g=portfolio`);
const s = await Session.open(tab.webSocketDebuggerUrl, tab.id);
await s.send('Runtime.enable'); await s.send('Page.enable');
await s.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 911, deviceScaleFactor: 1, mobile: false });
await until(s, 'document.readyState === "complete"', { timeout: 90000 });
await sleep(5000);
console.log(await s.evaluate(click));
await sleep(6000);
const r = await s.send('Page.captureScreenshot', {
  format: 'png',
  clip: { x: +X, y: +Y, width: +W, height: +H, scale: +SCALE },
});
const { writeFileSync } = await import('node:fs');
writeFileSync(`docs/design-audit-2026-12-08/${OUT}`, Buffer.from(r.data, 'base64'));
console.log('wrote', OUT);
s.close();
process.exit(0);
