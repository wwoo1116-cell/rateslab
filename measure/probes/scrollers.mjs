/**
 * **안에서 구르는 자리와 그 값을 잰다** — 고치기 전에 숫자를 본다.
 *
 *   SAURON_URL=http://localhost:3100 CDP_PORT=9234 node measure/probes/scrollers.mjs '/?g=sim'
 *
 * 오너 기준: 「카드 안 스크롤 0 · 중첩 스크롤 0 · 가로 넘침 0 · 잘린 것 0」.
 * 그런데 **검사 둘이 카드 안 스크롤을 «요구»**하므로(`rv-analysis`·`mr-book`)
 * 「구를 수 있다」를 결함으로 세면 양립하지 않는다. 그래서 이 프로브는
 * **「정말 넘친다」**만 센다(`scrollHeight > clientHeight + 1`), 그리고 중첩을
 * 따로 적는다 — 구를 수 있는 것 안에서 또 구르는 자리.
 *
 * 돌려주는 줄마다: 선택자 · client · scroll · 넘침 px · 조상 중 구르는 수.
 */
import { Session, newTab, sleep } from '../cdp.mjs';

const BASE = process.env.SAURON_URL || 'http://localhost:3200';
const W = 1920;
const H = 911;

const JS = `return (() => {
  const out = [];
  const all = Array.from(document.querySelectorAll('*'));
  const scrollable = (el) => {
    const cs = getComputedStyle(el);
    return /(auto|scroll)/.test(cs.overflowY) || /(auto|scroll)/.test(cs.overflowX);
  };
  const label = (el) => {
    const id = el.id ? '#' + el.id : '';
    const cls = (el.className && typeof el.className === 'string')
      ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : '';
    return el.tagName.toLowerCase() + id + cls;
  };
  for (const el of all) {
    if (!scrollable(el)) continue;
    const oy = el.scrollHeight - el.clientHeight;
    const ox = el.scrollWidth - el.clientWidth;
    if (oy <= 1 && ox <= 1) continue;          // 안 넘치면 결함이 아니다
    let nest = 0;
    for (let p = el.parentElement; p; p = p.parentElement) {
      if (scrollable(p) && (p.scrollHeight - p.clientHeight > 1 || p.scrollWidth - p.clientWidth > 1)) nest += 1;
    }
    const r = el.getBoundingClientRect();
    out.push({
      sel: label(el),
      clientH: el.clientHeight, scrollH: el.scrollHeight, overY: oy,
      clientW: el.clientWidth, scrollW: el.scrollWidth, overX: ox,
      nest, top: Math.round(r.top), height: Math.round(r.height),
      text: (el.textContent || '').trim().slice(0, 40),
    });
  }
  const de = document.documentElement;
  return {
    pageScrollY: de.scrollHeight - de.clientHeight,
    pageScrollX: de.scrollWidth - de.clientWidth,
    items: out.sort((a, b) => b.overY - a.overY),
  };
})()`;

const url = process.argv[2] || '/?g=sim';

const tab = await newTab(`${BASE}${url}`);
const s = await Session.open(tab.webSocketDebuggerUrl, tab.id);
await s.send('Emulation.setDeviceMetricsOverride',
  { width: W, height: H, deviceScaleFactor: 1, mobile: false });
await sleep(4500);
const r = await s.evaluate(JS);
console.log(`== ${BASE}${url}  @ ${W}x${H}`);
console.log(`   page scroll  y=${r.pageScrollY}  x=${r.pageScrollX}`);
if (!r.items.length) console.log('   넘치는 스크롤러 없음');
for (const it of r.items) {
  console.log(`   ${it.sel}`);
  console.log(`      y ${it.clientH}/${it.scrollH} (+${it.overY})   x ${it.clientW}/${it.scrollW} (+${it.overX})`
    + `   중첩조상 ${it.nest}   top ${it.top} h ${it.height}`);
  if (it.text) console.log(`      «${it.text}»`);
}
await s.close();
