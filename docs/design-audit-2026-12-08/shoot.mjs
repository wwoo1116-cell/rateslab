/* 디자인 감사용 — 북 탭 다섯을 1920×911 로 찍고, 패널 머리/부제 목록을 뜬다.
 * `node docs/design-audit-2026-12-08/shoot.mjs [기준주소] [꼬리표]`
 * 재는 자와 탭 누르는 법은 `measure/viewport911.mjs` 와 같다(그 파일은 안 건드렸다).
 */
import { Session, newTab, sleep, until } from '../../measure/cdp.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';

const BASE = process.argv[2] || 'http://localhost:3201';
const SUFFIX = process.argv[3] || 'before';
const DIR = 'docs/design-audit-2026-12-08';
const [W, H] = [1920, 911];

const TABS = ['Backtest', 'RV', 'MR', 'Momentum', '시뮬레이션'];
const SLUG = { Backtest: 'backtest', RV: 'rv', MR: 'mr', Momentum: 'momentum', '시뮬레이션': 'simulation' };

const clickByText = (text) => `
const t = ${JSON.stringify(text)};
const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
if (tabs.length === 0) return 'NO_TABLIST';
const hit = tabs.find((e) => (e.textContent || '').trim() === t)
         || tabs.find((e) => (e.textContent || '').trim().includes(t));
if (!hit) return 'NOT_FOUND';
hit.click();
return 'OK';
`;

/* 패널마다 「왜 이것인가」 한 줄이 있나 — 머리글과 그 바로 아래 부제를 뜬다. */
const PROBE = String.raw`
const out = { panels: [], marks: {}, radii: {}, fonts: {} };
for (const h of document.querySelectorAll('.sr-bk-h, .sr-bk-head, h2, h3, [class*="panelHead"]')) {
  const cs = getComputedStyle(h);
  if (cs.display === 'none') continue;
  const txt = (h.textContent || '').trim().replace(/\s+/g, ' ');
  if (!txt) continue;
  out.panels.push({ cls: (typeof h.className === 'string' ? h.className : '').slice(0, 60), txt: txt.slice(0, 160) });
}
const body = document.body.innerText;
for (const k of ['기준일', '잠정 다음 선택', '비용 비중 = 총비용 ÷ 총이익', '신호 셋', '미검증'])
  out.marks[k] = body.includes(k);
for (const e of document.querySelectorAll('*')) {
  const cs = getComputedStyle(e);
  if (cs.display === 'none') continue;
  for (const r of new Set([cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomLeftRadius, cs.borderBottomRightRadius])) {
    const n = parseFloat(r);
    if (n > 0) out.radii[n] = (out.radii[n] || 0) + 1;
  }
  const f = Math.round(parseFloat(cs.fontSize) * 10) / 10;
  if (f) out.fonts[f] = (out.fonts[f] || 0) + 1;
}
return out;
`;

mkdirSync(DIR, { recursive: true });
const all = {};
for (const t of TABS) {
  const tab = await newTab(`${BASE}/?g=portfolio`);
  const s = await Session.open(tab.webSocketDebuggerUrl, tab.id);
  try {
    await s.send('Runtime.enable');
    await s.send('Page.enable');
    await s.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    await until(s, 'document.readyState === "complete"', { timeout: 90000 });
    await sleep(5000);
    const r = await s.evaluate(clickByText(t));
    if (r !== 'OK') { console.log(`FAIL ${t} — ${r}`); all[t] = { error: r }; continue; }
    await sleep(5000);
    const f = `${DIR}/${SLUG[t]}-1920x911-${SUFFIX}.png`;
    await s.shot(f);
    all[t] = await s.evaluate(PROBE);
    console.log(`OK ${t} -> ${f}`);
  } finally { s.close(); }
}
writeFileSync(`${DIR}/probe-${SUFFIX}.json`, JSON.stringify(all, null, 1));
process.exit(0);
