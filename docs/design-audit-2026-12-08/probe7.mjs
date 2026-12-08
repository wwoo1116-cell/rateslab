/* 패널 카드들의 바닥 좌표 vs 바닥 띠 꼭대기. 탭마다. */
import { Session, newTab, sleep, until } from '../../measure/cdp.mjs';
const BASE = process.argv[2] || 'http://localhost:3201';
const EXPR = String.raw`
const sr = document.querySelector('.sr-strip').getBoundingClientRect();
const cards = [];
for (const e of document.querySelectorAll('div')) {
  const cs = getComputedStyle(e);
  if (cs.borderTopLeftRadius !== '8px' || cs.flexDirection !== 'column') continue;
  const b = e.getBoundingClientRect();
  if (b.height < 80) continue;
  const head = e.querySelector('span');
  cards.push({ t: (head && head.textContent || '').trim().slice(0,14),
    top: Math.round(b.top), bottom: Math.round(b.bottom), under: Math.round(b.bottom - sr.top) });
}
return { win: innerHeight, stripTop: Math.round(sr.top), cards };`;
for (const t of ['Backtest', 'RV', 'MR', 'Momentum']) {
  const tab = await newTab(`${BASE}/?g=portfolio`);
  const s = await Session.open(tab.webSocketDebuggerUrl, tab.id);
  try {
    await s.send('Runtime.enable'); await s.send('Page.enable');
    await s.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 911, deviceScaleFactor: 1, mobile: false });
    await until(s, 'document.readyState === "complete"', { timeout: 90000 });
    await sleep(6000);
    if ((await s.evaluate(`const h=Array.from(document.querySelectorAll('[role="tab"]')).find(e=>(e.textContent||'').trim()===${JSON.stringify(t)});if(!h)return 'X';h.click();return 'OK';`)) !== 'OK') { console.log(t, 'X'); continue; }
    await sleep(6000);
    console.log(t, JSON.stringify(await s.evaluate(EXPR)));
  } finally { s.close(); }
}
process.exit(0);
