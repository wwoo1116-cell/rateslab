/**
 * **도움 단추가 화면에 몇 개 서 있나** — 정적으로는 못 세는 것을 브라우저로 센다.
 *
 *   SAURON_URL=http://localhost:3100 CDP_PORT=9234 node measure/probes/helpcount.mjs '/?g=portfolio' 'tab:시뮬레이션'
 *
 * `guards/card-help.test.ts` 가 제 머리에 적어 둔 한계가 이것이다 — 「카드마다
 * 단추가 있다」는 소스로 못 센다(카드가 부품 아홉에서 나고 일부는 `map` 안이다).
 * 그래서 붙은 수는 **래칫**으로 지키고, 「전부 붙었다」는 여기서 본다.
 *
 * 같이 재는 것: 카드 머리 수 — 단추 없는 머리가 몇 개인지 바로 나온다.
 */
import { Session, newTab, sleep } from '../cdp.mjs';

const BASE = process.env.SAURON_URL || 'http://localhost:3200';
const url = process.argv[2] || '/?g=portfolio';
const clickText = process.argv[3] || '';

const CLICK = (t) => `return (() => {
  const want = ${JSON.stringify(t.replace(/^tab:/, ''))};
  const els = Array.from(document.querySelectorAll('button,[role="tab"],a'));
  const hit = els.find((e) => (e.textContent || '').trim() === want);
  if (!hit) return 'not found: ' + want;
  hit.click();
  return 'clicked';
})()`;

const COUNT = `return (() => {
  const btns = Array.from(document.querySelectorAll('[data-sr-cardhelp], button[aria-label*="설명"]'));
  const cards = Array.from(document.querySelectorAll('.sr-card, .sr-simcard'));
  const withBtn = cards.filter((c) => c.querySelector('[data-sr-cardhelp], button[aria-label*="설명"]'));
  return {
    helpButtons: btns.length,
    cards: cards.length,
    cardsWithHelp: withBtn.length,
    cardsWithout: cards.length - withBtn.length,
    titles: cards.map((c) => (c.textContent || '').trim().slice(0, 18)),
  };
})()`;

const tab = await newTab(`${BASE}${url}`);
const s = await Session.open(tab.webSocketDebuggerUrl, tab.id);
await s.send('Emulation.setDeviceMetricsOverride',
  { width: 1920, height: 911, deviceScaleFactor: 1, mobile: false });
await sleep(5000);
if (clickText) {
  console.log('   click:', await s.evaluate(CLICK(clickText)));
  await sleep(2500);
}
const r = await s.evaluate(COUNT);
console.log(`== ${BASE}${url}${clickText ? '  [' + clickText + ']' : ''}`);
console.log(`   도움 단추 ${r.helpButtons} · 카드 ${r.cards} · 단추 있는 카드 ${r.cardsWithHelp} · 없는 카드 ${r.cardsWithout}`);
for (const t of r.titles) console.log(`      «${t}»`);
await s.close();
