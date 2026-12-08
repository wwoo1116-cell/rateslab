/* 패널마다 **몸통 밖으로 나간 글자**가 몇 px 인가 (overflow:hidden 이라 조용히 잘린다). */
import { Session, newTab, sleep, until } from '../../measure/cdp.mjs';
const BASE = process.argv[2] || 'http://localhost:3201';
const EXPR = String.raw`
const out = [];
for (const card of document.querySelectorAll('div')) {
  const cs = getComputedStyle(card);
  if (cs.borderTopLeftRadius !== '8px' || cs.flexDirection !== 'column') continue;
  const cr = card.getBoundingClientRect();
  if (cr.height < 80) continue;
  const head = card.querySelector('span');
  const body = card.lastElementChild;
  if (!body) continue;
  const br = body.getBoundingClientRect();
  const scrolls = getComputedStyle(body).overflowY === 'auto';
  let low = -1e9, who = '';
  for (const e of body.querySelectorAll('*')) {
    if (!Array.from(e.childNodes).some((n) => n.nodeType === 3 && n.nodeValue.trim())) continue;
    const r = e.getBoundingClientRect();
    if (r.height === 0) continue;
    if (r.bottom > low) { low = r.bottom; who = (e.textContent||'').trim().slice(0,22); }
  }
  const over = Math.round(low - br.bottom);
  if (!scrolls && over > 1) out.push({ panel: (head&&head.textContent||'').trim().slice(0,16), over, last: who });
}
return out;`;
for (const t of ['Backtest', 'RV', 'MR', 'Momentum']) {
  const tab = await newTab(`${BASE}/?g=portfolio`);
  const s = await Session.open(tab.webSocketDebuggerUrl, tab.id);
  try {
    await s.send('Runtime.enable'); await s.send('Page.enable');
    await s.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 911, deviceScaleFactor: 1, mobile: false });
    await until(s, 'document.readyState === "complete"', { timeout: 90000 });
    await sleep(6000);
    if ((await s.evaluate(`const h=Array.from(document.querySelectorAll('[role="tab"]')).find(e=>(e.textContent||'').trim()===${JSON.stringify(t)});if(!h)return 'X';h.click();return 'OK';`)) !== 'OK') { console.log(t,'X'); continue; }
    await sleep(6000);
    console.log(t, JSON.stringify(await s.evaluate(EXPR)));
  } finally { s.close(); }
}
process.exit(0);
