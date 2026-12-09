/**
 * **카드가 제 상자를 채우나** — `node measure/fill.mjs <나갈 폴더>`.
 *
 * 오너 지시 [2026-12-09 기준 4]: 「카드마다 내용이 카드를 채운다 — 큰 빈 자리가
 * 없다. 카드별 채운 비율을 before/after 로 보고하라.」
 *
 * ## 비율을 **둘** 적는다 — 하나로는 거짓말을 한다
 *
 *   bbox  내용 **바운딩박스** 면적 ÷ 카드 안쪽 면적
 *         → 「아래쪽이 비었나」를 잘 잡는다. 반대로 띄엄띄엄한 내용(도넛 하나 +
 *           표 한 줄)도 박스가 넓으면 1.0 에 가깝게 나와 **빈 자리를 숨긴다**.
 *   grid  카드를 24×24 칸으로 나눠 **글자·그림이 닿은 칸의 비율**
 *         → 띄엄띄엄함을 잡는다. 반대로 촘촘한 표는 1.0 이 안 나오는데(줄 사이
 *           여백이 설계다) 그건 결함이 아니다.
 *
 * 그래서 **판정하지 않는다**(관문이 아니다). 두 수를 before/after 로 나란히 놓고
 * **사람이** 「반이 비었다」를 가른다 — 오너가 요구한 것이 그 비교다.
 * 문턱을 하나 정해 자동 판정하게 만들면, 촘촘한 표와 빈 도넛이 같은 수로 선다.
 *
 * ★`sr-a11y-only`·남의 차트 캔버스는 기존 잣대와 **같은 이유**로 면제다.
 *  캔버스(`canvas`)는 **면으로 센다** — 그림이 칸을 채우는 것이 맞다.
 *
 * 쓰는 법:
 *   CDP_PORT=9234 SAURON_URL=http://localhost:3100 node measure/fill.mjs out/
 *   node measure/fill.mjs --diff out-before out-after
 */
import fs from 'node:fs';
import path from 'node:path';

import { Session, newTab, sleep, until } from './cdp.mjs';
import { CLOSE_HELP, HIDE_DEV_BADGE, SURFACES, reach } from './surfaces.mjs';

if (process.argv[2] === '--diff') {
  const [a, b] = [process.argv[3], process.argv[4]];
  if (!a || !b) { console.error('쓰는 법: --diff <before> <after>'); process.exit(2); }
  const load = (d) => JSON.parse(fs.readFileSync(path.join(d, 'FILL.json'), 'utf8'));
  const A = load(a);
  const B = load(b);
  const keys = [...new Set([...Object.keys(A), ...Object.keys(B)])].sort();
  console.log('표면 · 카드'.padEnd(52) + 'bbox  before→after    grid  before→after');
  for (const k of keys) {
    const ca = (A[k]?.cards ?? []);
    const cb = (B[k]?.cards ?? []);
    const names = [...new Set([...ca.map((c) => c.name), ...cb.map((c) => c.name)])];
    for (const n of names) {
      const x = ca.find((c) => c.name === n);
      const y = cb.find((c) => c.name === n);
      const f = (v) => (v == null ? '  — ' : v.toFixed(2));
      console.log(`${(k + ' · ' + n).slice(0, 50).padEnd(52)}`
        + `${f(x?.bbox)} → ${f(y?.bbox)}        ${f(x?.grid)} → ${f(y?.grid)}`);
    }
  }
  process.exit(0);
}

const BASE = process.env.SAURON_URL || 'http://localhost:3200';
const OUT = process.argv[2] || path.resolve(import.meta.dirname, '..', 'fill-out');
const W = Number(process.env.SAURON_W || 1920);
const H = Number(process.env.SAURON_H || 911);
const MODES = (process.env.SAURON_MODE || 'light').split(',').map((x) => x.trim())
  .filter((x) => x === 'light' || x === 'dark');
const only = (process.env.SAURON_ONLY || '').split(',').map((s) => s.trim()).filter(Boolean);
const want = only.length ? SURFACES.filter((s) => only.some((o) => s.name.includes(o))) : SURFACES;

const SCRAPE = String.raw`
const CARD_SEL = '.sr-card, .sr-simcard, .sr-term-col, [data-sr-card]';
const N = 24;

const visible = (e) => {
  const cs = getComputedStyle(e);
  if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
  if (e.closest('.sr-a11y-only')) return false;
  return true;
};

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
const outer = cards.filter((c) => !cards.some((o) => o !== c && o.contains(c)));

const out = [];
outer.forEach((card, idx) => {
  const cs = getComputedStyle(card);
  const r = card.getBoundingClientRect();
  /* **안쪽** 상자 — 패딩과 테두리는 카드의 설계이고 「빈 자리」가 아니다. */
  const px = (v) => parseFloat(v) || 0;
  const box = {
    left: r.left + px(cs.paddingLeft) + px(cs.borderLeftWidth),
    right: r.right - px(cs.paddingRight) - px(cs.borderRightWidth),
    top: r.top + px(cs.paddingTop) + px(cs.borderTopWidth),
    bottom: r.bottom - px(cs.paddingBottom) - px(cs.borderBottomWidth),
  };
  const bw = box.right - box.left;
  const bh = box.bottom - box.top;
  if (bw <= 1 || bh <= 1) return;

  /* 내용으로 세는 것 — **잎 글자**와 **면을 그리는 것**(캔버스·svg·img).
     중간 상자는 제 내용이 없어서 세면 늘 100% 가 된다. */
  const marks = [];
  for (const e of card.querySelectorAll('*')) {
    if (!visible(e)) continue;
    const tag = e.tagName.toLowerCase();
    const paints = tag === 'canvas' || tag === 'svg' || tag === 'img';
    const leafText = e.children.length === 0 && (e.textContent || '').trim() !== '';
    if (!paints && !leafText) continue;
    if (!paints && e.closest('.tv-lightweight-charts')) continue;
    const q = e.getBoundingClientRect();
    if (q.width <= 0 || q.height <= 0) continue;
    /* 카드 안쪽으로 잘라서 센다 — 넘친 부분은 안 보이므로 채운 것이 아니다. */
    const m = {
      left: Math.max(q.left, box.left), right: Math.min(q.right, box.right),
      top: Math.max(q.top, box.top), bottom: Math.min(q.bottom, box.bottom),
    };
    if (m.right - m.left <= 0 || m.bottom - m.top <= 0) continue;
    marks.push(m);
  }
  if (!marks.length) { out.push({ name: nameOf(card, idx), bbox: 0, grid: 0,
    w: Math.round(bw), h: Math.round(bh), deadBottom: Math.round(bh), marks: 0 }); return; }

  const bb = marks.reduce((a, m) => ({
    left: Math.min(a.left, m.left), right: Math.max(a.right, m.right),
    top: Math.min(a.top, m.top), bottom: Math.max(a.bottom, m.bottom),
  }), { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity });

  const cw = bw / N;
  const ch = bh / N;
  let hit = 0;
  for (let i = 0; i < N; i += 1) {
    for (let j = 0; j < N; j += 1) {
      const cl = box.left + i * cw, cr = cl + cw;
      const ct = box.top + j * ch, cb = ct + ch;
      if (marks.some((m) => m.left < cr && m.right > cl && m.top < cb && m.bottom > ct)) hit += 1;
    }
  }

  out.push({
    name: nameOf(card, idx),
    bbox: Math.round(((bb.right - bb.left) * (bb.bottom - bb.top)) / (bw * bh) * 1000) / 1000,
    grid: Math.round((hit / (N * N)) * 1000) / 1000,
    w: Math.round(bw), h: Math.round(bh),
    /* 「아래가 비었다」는 가장 흔한 꼴이라 픽셀로도 적는다. */
    deadBottom: Math.round(box.bottom - bb.bottom),
    marks: marks.length,
  });
});
return out;
`;

fs.mkdirSync(OUT, { recursive: true });
const table = {};
console.log(`== 채움 ${W}×${H} : ${BASE} → ${OUT} ==`);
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
      await sleep(4000);
      const got = await reach(s, sc.clicks, sleep,
        { expectWindow: sc.expectWindow, expectPanel: sc.expectPanel });
      await s.evaluate(HIDE_DEV_BADGE);
      /* 열린 도움 패널은 **자가 만든 상태**다 — 재기 전에 닫는다(그 상수의 머리 주석). */
      await s.evaluate(CLOSE_HELP);
      await sleep(400);
      const cards = await s.evaluate(SCRAPE);
      table[key] = { cards, note: got.ok ? '' : `도달 실패: ${got.missed.join(' · ')}` };
      const worst = cards.slice().sort((a, b) => a.grid - b.grid)[0];
      console.log(`   ok  ${key} — 카드 ${cards.length}장`
        + (worst ? ` · 가장 빈 칸 「${worst.name}」 grid ${worst.grid} · 아래 빔 ${worst.deadBottom}px` : ''));
    } catch (e) {
      table[key] = { cards: [], note: `터짐: ${e.message}` };
      console.log(`  FAIL ${key} — ${e.message}`);
    } finally {
      s.close();
    }
  }
}
fs.writeFileSync(path.join(OUT, 'FILL.json'), JSON.stringify(table, null, 2));
console.log(`\n표면 ${Object.keys(table).length}개 → ${path.join(OUT, 'FILL.json')}`);
process.exit(0);
