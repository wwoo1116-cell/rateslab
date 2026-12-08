/* 다섯 화면을 1920×911 에서 찍는다 — 오너 결정의 before/after 증거.
 *
 *   node docs/screens-2026-12-08/shoot.mjs after
 *
 * dev :3200 과 `chrome --headless=new --remote-debugging-port=9222` 가 떠 있어야
 * 한다(하네스와 같은 전제). 띠는 **펼침으로 맞춰** 찍는다 — 접힘/펼침이 섞이면
 * before/after 를 나란히 못 본다.
 */
import fs from 'node:fs';
import path from 'node:path';

import { newTab, Session, until, sleep } from '../../measure/cdp.mjs';

const TAG = process.argv[2] || 'shot';
const OUT = path.resolve(import.meta.dirname);
const BASE = process.env.SAURON_URL || 'http://localhost:3200';
const SCREENS = ['Backtest', 'RV', 'MR', 'Momentum', '시뮬레이션'];

const SET_STRIP_OPEN = `
const strip = document.querySelector('.sr-strip');
if (!strip) return 'NO_STRIP';
if (Math.round(strip.getBoundingClientRect().height) > 20) return 'ALREADY';
const b = strip.querySelector('.sr-strip-handle');
if (b) { b.click(); return 'CLICKED'; }
return 'NO_CONTROL';
`;

const tab = await newTab(`${BASE}/?g=portfolio`);
const s = await Session.open(tab.webSocketDebuggerUrl, tab.id);
await s.send('Runtime.enable');
await s.send('Page.enable');
await s.send('Emulation.setDeviceMetricsOverride',
  { width: 1920, height: 911, deviceScaleFactor: 1, mobile: false });
await until(s, 'document.readyState === "complete"', { timeout: 90000 });
await sleep(5000);

for (const name of SCREENS) {
  const ok = await s.evaluate(`
    const a = Array.from(document.querySelectorAll('[role="tab"]'));
    const h = a.find((e) => (e.textContent || '').trim() === ${JSON.stringify(name)});
    if (h) h.click();
    return !!h;`);
  if (!ok) {
    console.log(`  SKIP ${name} — 탭을 못 찾았어요`);
    continue;
  }
  await sleep(2600);
  await s.evaluate(SET_STRIP_OPEN);
  await sleep(700);
  const r = await s.send('Page.captureScreenshot', { format: 'png' });
  const file = path.join(OUT, `${name}-${TAG}.png`);
  fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  console.log(`  ${path.basename(file)}  ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
}
await s.close();
