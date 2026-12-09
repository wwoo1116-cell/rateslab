/**
 * **수가 하나도 안 바뀌었다는 증거** — `node measure/numbers.mjs <나갈 폴더>`.
 *
 * 오너 지시 [2026-12-09]: 「모든 수는 그대로다. 그것을 증명하라 — 카드마다
 * 렌더하는 적재물이 before/after 동일하고, 백엔드 산출물은 바이트 동일이다.」
 *
 * ## 왜 스크린샷으로는 증명이 안 되나
 *
 * 레이아웃을 고치면 그림은 **반드시** 바뀐다. 그러니 그림 비교는 「수가 같은가」를
 * 못 말한다. 반대로 수만 뽑아 두면 글자·배치·색이 다 바뀌어도 그 집합은 같아야
 * 하고, 다르면 **어느 카드의 어느 수**인지 바로 나온다.
 *
 * ## 뽑는 꼴
 *
 *   surface → mode → { cards: { <카드 이름>: [수…] }, loose: [수…], all: [수…] }
 *
 * - `cards` 는 카드 안의 수. 열쇠는 **카드 제목 글자**다 — 내 고침이 제목을
 *   바꾸지 않으므로 before/after 를 짝지을 수 있다. 제목이 없으면 `#n` 순번.
 * - `loose` 는 카드 밖(머리 띠·탭 줄·바닥 띠)의 수.
 * - `all` 은 **정렬한 전체 다중집합**. 카드가 쪼개지거나 합쳐져도 이 줄은
 *   같아야 한다 — 가장 거친, 그래서 가장 속이기 어려운 비교다.
 *
 * 수 토큰은 「부호 + 자릿수(쉼표 허용) + 소수」다. **쉼표와 자릿수까지 그대로**
 * 뽑으므로 「한 수량에 한 꼴」(오너 기준 4)도 이 출력으로 센다 — 같은 값이 두
 * 꼴로 서 있으면 두 토큰으로 나온다.
 *
 * ⚠**관문이 아니다.** `scripts/gate.mjs` 에 넣지 않는다 — 이것은 판정이 아니라
 *  증거 수집기이고, 판정하려면 「무엇이 같아야 하는가」를 사람이 먼저 정해야 한다.
 *  비교는 `node measure/numbers.mjs --diff <before> <after>` 가 한다.
 *
 * 쓰는 법 (하네스와 같은 전제):
 *   CDP_PORT=9234 SAURON_URL=http://localhost:3100 node measure/numbers.mjs out/
 *   node measure/numbers.mjs --diff out-before out-after
 */
import fs from 'node:fs';
import path from 'node:path';

import { Session, newTab, sleep, until } from './cdp.mjs';
import { CLOSE_HELP, HIDE_DEV_BADGE, SURFACES, reach } from './surfaces.mjs';

/* ── 비교 모드 — 브라우저가 필요 없다 ──────────────────────────────────── */
if (process.argv[2] === '--diff') {
  const [a, b] = [process.argv[3], process.argv[4]];
  if (!a || !b) { console.error('쓰는 법: --diff <before 폴더> <after 폴더>'); process.exit(2); }
  const load = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'NUMBERS.json'), 'utf8'));
  const A = load(a);
  const B = load(b);
  let diffs = 0;
  const keys = [...new Set([...Object.keys(A), ...Object.keys(B)])].sort();
  for (const k of keys) {
    if (!A[k]) { console.log(`  NEW  ${k} — before 에 없던 표면·배색`); diffs += 1; continue; }
    if (!B[k]) { console.log(`  GONE ${k} — after 에서 사라졌어요`); diffs += 1; continue; }
    /* 가장 거친 비교부터 — 전체 다중집합이 같으면 수는 안 바뀌었다. */
    const sa = JSON.stringify(A[k].all);
    const sb = JSON.stringify(B[k].all);
    if (sa === sb) { console.log(`  SAME ${k} — 수 ${A[k].all.length}개 동일`); continue; }
    diffs += 1;
    /* 어느 수가 갈렸나 — 다중집합의 차를 양쪽으로 적는다. */
    const count = (xs) => xs.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map());
    const ca = count(A[k].all);
    const cb = count(B[k].all);
    const only = (x, y) => [...x].filter(([v, n]) => (y.get(v) || 0) !== n)
      .map(([v, n]) => `${v}×${n}`).slice(0, 12).join(' · ');
    console.log(`  DIFF ${k}\n        before만/다름: ${only(ca, cb) || '—'}`
      + `\n        after만/다름 : ${only(cb, ca) || '—'}`);
    /* 카드까지 짚어 준다 — 어디를 볼지 알려주는 것이 이 자의 쓸모다. */
    const cards = [...new Set([...Object.keys(A[k].cards), ...Object.keys(B[k].cards)])];
    for (const c of cards) {
      const x = JSON.stringify(A[k].cards[c] ?? null);
      const y = JSON.stringify(B[k].cards[c] ?? null);
      if (x !== y) console.log(`        카드 「${c}」 가 다릅니다`);
    }
  }
  console.log(diffs ? `\n갈린 표면 ${diffs}개.` : `\n표면 ${keys.length}개 전부 수가 같습니다.`);
  process.exit(diffs ? 1 : 0);
}

const BASE = process.env.SAURON_URL || 'http://localhost:3200';
const OUT = process.argv[2] || path.resolve(import.meta.dirname, '..', 'numbers-out');
const W = Number(process.env.SAURON_W || 1920);
const H = Number(process.env.SAURON_H || 911);
const MODES = (process.env.SAURON_MODE || 'light,dark')
  .split(',').map((x) => x.trim()).filter((x) => x === 'light' || x === 'dark');
const only = (process.env.SAURON_ONLY || '').split(',').map((s) => s.trim()).filter(Boolean);
const want = only.length ? SURFACES.filter((s) => only.some((o) => s.name.includes(o))) : SURFACES;

/** 브라우저 안에서 수를 긁는다. 카드 묶음은 DOM 조상으로 가른다. */
const SCRAPE = String.raw`
const CARD_SEL = '.sr-card, .sr-simcard, .sr-term-col, [data-sr-card]';
/* 수 토큰 — 부호(−/-/+) + 자릿수(쉼표 허용) + 소수. **꼴을 그대로** 둔다:
   1,000 과 1000 은 다른 토큰이고, 그 차이가 「한 수량에 한 꼴」의 위반이다. */
const NUM = /[−\-+]?\d[\d,]*(?:\.\d+)?/g;

const visible = (e) => {
  const cs = getComputedStyle(e);
  if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
  if (e.closest('.sr-a11y-only')) return false;
  return true;
};

/* 카드 이름 — 머리의 첫 글자 뭉치. 제목이 카드를 짝지어 주는 열쇠다. */
const nameOf = (card, i) => {
  const h = card.querySelector('h1, h2, h3, h4, [role="heading"]');
  const t = (h && h.textContent || '').trim();
  if (t) return t.slice(0, 40);
  const first = [...card.querySelectorAll('*')].find(
    (x) => x.children.length === 0 && (x.textContent || '').trim().length > 1);
  const f = (first && first.textContent || '').trim();
  return f ? f.slice(0, 40) : ('#' + i);
};

const cards = [...document.querySelectorAll(CARD_SEL)].filter(visible);
/* 카드 안의 카드는 바깥 카드에만 센다 — 두 번 세면 다중집합이 거짓이 된다. */
const outer = cards.filter((c) => !cards.some((o) => o !== c && o.contains(c)));

const grab = (root, stopIn) => {
  const out = [];
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = w.nextNode())) {
    const p = n.parentElement;
    if (!p || !visible(p)) continue;
    if (stopIn && outer.some((c) => c.contains(p))) continue;
    const s = (n.nodeValue || '');
    const m = s.match(NUM);
    if (m) out.push(...m);
  }
  return out;
};

const byCard = {};
const all = [];
outer.forEach((c, i) => {
  const nums = grab(c, false);
  const key = nameOf(c, i);
  /* 같은 제목의 카드가 둘이면 순번을 붙인다 — 조용히 덮으면 수가 사라진다. */
  let k = key; let j = 2;
  while (byCard[k] !== undefined) { k = key + ' #' + j; j += 1; }
  byCard[k] = nums;
  all.push(...nums);
});
const loose = grab(document.body, true);
all.push(...loose);
return { cards: byCard, loose, all: all.slice().sort() };
`;

fs.mkdirSync(OUT, { recursive: true });
const table = {};
let failed = 0;
console.log(`== 수 긁기 ${W}×${H} : ${BASE} → ${OUT} ==`);
for (const sc of want) {
  for (const MODE of MODES) {
    const key = `${sc.name}·${MODE}`;
    const tab = await newTab(`${BASE}${sc.url}`);
    const s = await Session.open(tab.webSocketDebuggerUrl, tab.id);
    try {
      await s.send('Runtime.enable');
      await s.send('Page.enable');
      await s.send('Emulation.setDeviceMetricsOverride',
        { width: W, height: H, deviceScaleFactor: 1, mobile: false });
      /* 배색을 심는 절차는 `shoot.mjs`·`viewport911.mjs` 와 **같다** — 빈 문서에
         심으면 다른 출처에 심긴다는 그 함정 때문에 세 파일이 같은 기다림을 쓴다. */
      await until(
        s,
        `location.origin === ${JSON.stringify(new URL(BASE).origin)}`
          + ` && document.readyState === 'complete' && !!document.body`
          + ` && document.body.children.length > 0`,
        { timeout: 120000 },
      );
      await s.evaluate('return (() => { try { localStorage.setItem("sr-scheme", '
        + JSON.stringify(MODE) + '); return true; } catch { return false; } })()');
      await s.send('Page.reload', { ignoreCache: false });
      await until(s, 'document.readyState === "complete"', { timeout: 90000 });
      const schemeOk = await until(
        s,
        `(() => { const e = document.querySelector('[data-sr-scheme]');`
          + ` return !!e && e.getAttribute('data-sr-scheme') === ${JSON.stringify(MODE)}; })()`,
        { timeout: 30000 });
      await sleep(4000);
      const got = await reach(s, sc.clicks, sleep,
        { expectWindow: sc.expectWindow, expectPanel: sc.expectPanel });
      await s.evaluate(HIDE_DEV_BADGE);
      /* 열린 도움 패널은 **자가 만든 상태**다 — 재기 전에 닫는다(그 상수의 머리 주석). */
      await s.evaluate(CLOSE_HELP);
      await sleep(400);
      const r = await s.evaluate(SCRAPE);
      /* 못 도달했거나 배색이 안 걸렸으면 **그렇게 적는다**. 조용히 통과시키면
         빈 화면의 「수 0개」가 「수가 같다」로 읽힌다(이 리포에서 가장 비싼
         거짓말의 꼴 — `viewport911.mjs::HAS_CONTENT` 의 그 사건). */
      const note = [schemeOk ? null : `배색 ${MODE} 안 걸림`,
        got.ok ? null : `도달 실패: ${got.missed.join(' · ')}`].filter(Boolean).join(' · ');
      if (note) failed += 1;
      table[key] = { ...r, note: note || '' };
      console.log(`  ${note ? 'WARN' : ' ok '} ${key} — 카드 ${Object.keys(r.cards).length}장 ·`
        + ` 수 ${r.all.length}개${note ? '  — ' + note : ''}`);
    } catch (e) {
      failed += 1;
      table[key] = { cards: {}, loose: [], all: [], note: `터짐: ${e.message}` };
      console.log(`  FAIL ${key} — ${e.message}`);
    } finally {
      s.close();
    }
  }
}
fs.writeFileSync(path.join(OUT, 'NUMBERS.json'), JSON.stringify(table, null, 2));
console.log(`\n표면 ${Object.keys(table).length}개 · 흠 ${failed}건 → ${path.join(OUT, 'NUMBERS.json')}`);
process.exit(0);
