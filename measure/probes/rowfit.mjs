/**
 * Portfolio 결합 북의 **두 행 높이와 성과 표의 필요 높이**를 잰다.
 *
 *   SAURON_URL=http://localhost:3100 CDP_PORT=9234 node measure/probes/rowfit.mjs
 *
 * 왜: 「성과」 표가 125px 상자에 159px 을 담아 **마지막 줄이 잘렸다**(오너 지적).
 * 고치려면 `CombinedView.tsx::rows = [1, 1.14]` 의 비를 바꿔야 하는데, 그 비를
 * **짐작하지 않고** 실측에서 유도한다.
 */
import { Session, newTab, sleep } from '../cdp.mjs';

const BASE = process.env.SAURON_URL || 'http://localhost:3200';

/* ★`querySelector` 는 **첫** 줄자 표를 준다 — 그것은 행1 의 「배분」이고
   (실측 2026-12-15: 126/126, 잘림 0), 그래서 이 탐침은 오너가 지적한 잘림을
   **못 보고 있었다**. 재야 할 것은 `aria-label="성과"` 인 표다. */
const JS = `return (() => {
  const t = Array.from(document.querySelectorAll('table'))
    .find((x) => (x.getAttribute('aria-label') || '') === '성과');
  const tbl = t && t.closest('div[class*="tableVariantRuledCss"]');
  if (!tbl) return { err: '성과 표를 못 찾았어요' };
  const need = tbl.scrollHeight;
  const got = tbl.clientHeight;
  // 그 표를 담은 «행» 상자 — 형제가 셋인 고정높이 Box 를 위로 찾는다.
  let row = tbl;
  while (row && !(row.style && row.style.height && row.children.length === 3)) row = row.parentElement;
  const rows = [];
  if (row && row.parentElement) {
    for (const ch of row.parentElement.children) {
      rows.push({ h: Math.round(ch.getBoundingClientRect().height), kids: ch.children.length });
    }
  }
  return { need, got, short: need - got, rowH: row ? Math.round(row.getBoundingClientRect().height) : null, siblings: rows };
})()`;

const tab = await newTab(`${BASE}/?g=portfolio`);
const s = await Session.open(tab.webSocketDebuggerUrl, tab.id);
await s.send('Emulation.setDeviceMetricsOverride',
  { width: 1920, height: 911, deviceScaleFactor: 1, mobile: false });
await sleep(5000);
const r = await s.evaluate(JS);
console.log(JSON.stringify(r, null, 1));
if (r.siblings?.length) {
  const [kpi, strip, r1, r2] = r.siblings.map((x) => x.h);
  console.log(`\n   kpi ${kpi}  strip ${strip}  row1 ${r1}  row2 ${r2}`);
  const GAP = 8;
  const body = r1 + r2 + GAP;
  const need2 = r2 + r.short;
  const ratio = need2 + GAP > body ? null : (need2 + GAP) / (body - need2 - GAP);
  console.log(`   body ${body}  성과가 필요한 row2 = ${need2}`);
  console.log(`   ⇒ rows = [1, ${ratio ? ratio.toFixed(3) : 'row1 이 너무 줄어요'}]`);
}
await s.close();
