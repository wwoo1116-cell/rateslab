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
  /* 도움 단추의 접근성 이름은 "{제목} 설명" 이다 (ui/CardHelp 의 label).
     ★그 이름으로 문서 전체를 세면 **상단 네비의 설명 탭**이 같이 잡힌다
     (실측 2026-12-10: 카드 0장인 화면에서 "단추 1"이 나왔다). 그래서
     **카드 안에서만** 센다 — 네비는 카드 밖이라 저절로 빠진다.
     ★data-sr-cardhelp 는 **열린 패널**의 표식이라 닫힌 상태에서 0 이다.
     그것으로 세면 붙은 카드를 못 본다. */
  const SEL = 'button[aria-label$="\u0020설명"]';
  /* Portfolio 의 Panel 은 .sr-card 를 안 쓴다(인라인 색) — glance 리뷰가
     그 사고를 적어 뒀고 data-sr-card 표식이 그래서 생겼다. 셋 다 센다. */
  const cards = Array.from(document.querySelectorAll('.sr-card, .sr-simcard, [data-sr-card]'));
  const withBtn = cards.filter((c) => c.querySelector(SEL));
  const inCards = cards.reduce((n, c) => n + c.querySelectorAll(SEL).length, 0);
  return {
    helpButtons: inCards,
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
