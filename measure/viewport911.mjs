/**
 * **1920×911 에서 셋만 잰다** — `node measure/viewport911.mjs`.
 *
 * 오너의 실제 창은 1920×911 이다(실측). 2026-12-04 의 실측은 전부 1440×900 이었고,
 * 다른 자로 통과한 가드는 그 화면을 증명하지 않는다. 그래서 자를 못 박았다.
 *
 * 재는 것은 셋이고, 셋 다 **소스 글자로는 못 본다**:
 *   ① 창이 구르나          — document 가 뷰포트보다 큰가 (세로·가로)
 *   ② 패널 안이 가로로 구르나 — `scrollWidth > clientWidth` 인 상자. 구를 수 있는
 *      것(`auto|scroll`)이 빨강이고, 잘려 나가는 것(`hidden|clip`)은 참고로 센다.
 *   ③ 낱말 중간에서 접히나   — 낱말 하나를 `Range` 로 감싸 **줄상자가 둘 이상**인가.
 *      `word-break: break-all` 류의 **선언**도 참고로 센다.
 *
 * **고치지 않는다 — 재고 적는다.** 이 하네스의 일은 판정이다.
 *
 * 쓰는 법:
 *   1) pnpm dev                                  (포트 3200)
 *   2) chrome --headless=new --remote-debugging-port=9222 --user-data-dir=%TEMP%\sauron-cdp
 *   3) node measure/viewport911.mjs
 *
 *   SAURON_ONLY="Backtest,Main"   이름 조각으로 추려서
 *   SAURON_W / SAURON_H           자를 바꿔서 (기본 1920×911)
 */
import { Session, newTab, sleep, until } from './cdp.mjs';
import { glanceProbe } from './probes/glance.mjs';
import { CLOSE_HELP, HIDE_DEV_BADGE, SURFACES, reach } from './surfaces.mjs';

const BASE = process.env.SAURON_URL || 'http://localhost:3200';
const W = Number(process.env.SAURON_W || 1920);
const H = Number(process.env.SAURON_H || 911);

/**
 * ★★★ 재는 **배색**. 기본은 라이트와 다크 둘 다 [2026-12-08].
 *
 * 이 자는 배색을 **아예 안 정하고 있었다.** 캐논 §하네스가 지시하는 크롬은
 * `--user-data-dir=%TEMP%\sauron-cdp` 로 **프로필이 남는** 크롬이고, 이 파일의
 * `turnOnSeries` 주석이 이미 "크롬 프로필이 토글 상태를 기억한다" 고 적어 두었다.
 * 배색도 같은 프로필의 `localStorage['sr-scheme']` 에 산다 — 그래서 「여덟 화면
 * 전부 통과」는 **앞 세션이 남겨 둔 쪽**을 잰 수였고, 어느 쪽인지 적혀 있지도
 * 않았다. `measure.mjs` 는 같은 구멍을 2026-10-28 에 메우고 그 까닭을 적어
 * 두었다: "값이 둘인데 한쪽만 재면, 다른 쪽이 깨져도 초록이 난다."
 *
 * 방향색은 라이트·다크가 **다른 값**이다(`theme/direction.css` 가 다크 쪽
 * 실측까지 따로 적어 둔다) — 두 배색은 같은 화면의 두 상태다.
 */
const MODES = (process.env.SAURON_MODE || 'light,dark')
  .split(',')
  .map((x) => x.trim())
  .filter((x) => x === 'light' || x === 'dark');

/** 배색을 심고 **다시 들어간다.** `providers.tsx` 는 페인트 전 스크립트가 없어
 *  첫 렌더가 라이트로 섰다가 effect 에서 바뀐다 — 심기만 하고 안 돌아가면
 *  라이트를 재고 「다크 통과」라 적는다(`measure.mjs::applyMode` 와 같은 이유). */
async function applyMode(s, mode) {
  await s.evaluate(
    'return (() => { try { localStorage.setItem("sr-scheme", ' +
      JSON.stringify(mode) + '); return true; } catch { return false; } })()',
  );
}

/** 심은 배색이 **정말 걸렸나**. 안 걸린 채로 재면 그 줄은 거짓말이다. */
const SCHEME_NOW = String.raw`
const el = document.querySelector('[data-sr-scheme]');
return el ? el.getAttribute('data-sr-scheme') : 'NONE';
`;

/**
 * ★★★ **빈 화면은 모든 잣대를 통과한다** [2026-12-08 · 이 자가 나를 속인 실측].
 *
 * 잘림·구름·가림·낱말중간 줄바꿈은 전부 「내용이 상자를 넘나」를 묻는다. 그래서
 * **내용이 없으면 다 0 이고 전부 PASS** 다. `measure.mjs` 는 그 구멍을 알고
 * `judge()` 에서 빈 표면을 실패로 세는데, 이 자에는 그 조항이 없었다.
 *
 * 실측: 이 패스에서 작업트리 dev 를 :3210 에 띄워 표 잘림 수리를 재고 「여덟 탭
 * 전부 고쳐졌다」를 받았다. 그런데 그 화면들은 **「시장 데이터를 불러오지
 * 못했어요」** 였다 — 백엔드(:8200)의 CORS 허용 오리진이 `http://localhost:3200`
 * 하나로 박혀 있어서(실측: `:3210` 오리진에는 `access-control-allow-origin`
 * 머리가 아예 안 온다) 작업트리 서버의 화면은 **원리상 자료를 못 받는다.**
 * 표가 아예 없으니 잘릴 것도 없어서, 자가 초록을 냈다. 가장 비싼 거짓말의
 * 또 다른 얼굴이다.
 *
 * ⇒ 재기 전에 **잴 것이 있는지** 묻는다. 둘을 본다:
 *   ① 본문 노드가 최소 수 이상인가
 *   ② 되돌림 단추가 달린 실패 면(`ui/DataState::ErrorState`)이 서 있지 않은가
 *
 * ★이 조항이 캐논 §이 PC 의 함정에 한 줄 더할 일이다 — 거기 적힌 함정은
 *  「작업트리에 백엔드 캐시가 없다」이고, 이것은 **다른** 함정이다.
 */
const HAS_CONTENT = String.raw`
const nodes = document.querySelectorAll('main *, body > div *').length;
const err = [...document.querySelectorAll('p, span, div')]
  .some((e) => /불러오지 못했어요|응답하지 않았어요|백엔드가 필요한 화면/.test(e.textContent || ''));
return { nodes, err };
`;

/** 「잴 것이 있다」의 바닥. 가장 가벼운 제품 화면(`/chart` 벤치)이 24 노드라
 *  그보다 낮게 두면 아무 의미가 없고, 높게 두면 그 벤치를 못 잰다. */
const MIN_NODES = 20;

/** 화면 목록은 `measure/surfaces.mjs` **한 곳**이다 [2026-12-08].
 *
 * 여기에는 여덟 줄이 손으로 적혀 있었고, `measure.mjs` 에는 서른다섯 줄이 따로
 * 적혀 있었다. 둘이 서로를 몰라서 양쪽에 **반대 방향의 구멍**이 났다(그 파일
 * 머리에 실측이 적혀 있다). 목록이 하나면 구멍도 하나다. */
const SCREENS = SURFACES;

/* 브라우저 안에서 도는 잣대. `evaluate` 가 `(()=>{ … })()` 로 감싸므로 `return` 이다. */
const PROBE = String.raw`
const out = { win: {}, xscroll: [], xclip: [], yclip: [], midword: [], decl: [] };
const de = document.scrollingElement || document.documentElement;
out.win = {
  innerW: innerWidth, innerH: innerHeight,
  scrollW: de.scrollWidth, scrollH: de.scrollHeight,
  overflowY: Math.max(0, de.scrollHeight - innerHeight),
  overflowX: Math.max(0, de.scrollWidth - innerWidth),
};

const label = (e) => {
  const cls = (typeof e.className === 'string' && e.className) ? e.className : '';
  const al = (e.getAttribute && e.getAttribute('aria-label')) || '';
  return e.tagName.toLowerCase()
    + (cls ? '.' + cls.trim().split(/\s+/).slice(0, 2).join('.') : '')
    + (al ? '[' + al.slice(0, 24) + ']' : '');
};

/* 스크린리더 전용 상자(.sr-a11y-only)는 **일부러** 1px 로 잘려 있다 — 눈으로 보는
   화면이 아니므로 구름·잘림의 대상이 아니다. 2026-12-07 에 그 13개가 빨강으로
   나와서 끼웠다(차트의 aria-live 줄이 전부 그 모양이다). */
const srOnly = (e) => !!(e.closest && e.closest('.sr-a11y-only'));
/* lightweight-charts 의 **내부 캔버스 상자**도 빼 둔다. 그 라이브러리는 캔버스를
   장치 픽셀로 잡아 32px 캔버스를 28px 칸에 담는다(실측 4px x 4곳) — 남의 집
   구조이고 우리 패널이 아니다. 우리 것만 재야 신호가 신호다. */
const vendorChart = (e) => !!(e.closest && e.closest('.tv-lightweight-charts'));

for (const e of document.querySelectorAll('*')) {
  const cs = getComputedStyle(e);
  if (cs.display === 'none' || cs.visibility === 'hidden') continue;
  if (srOnly(e) || vendorChart(e)) continue;
  const over = e.scrollWidth - e.clientWidth;
  if (over > 1 && e.clientWidth > 0) {
    const row = { el: label(e), over, clientW: e.clientWidth, overflowX: cs.overflowX };
    if (cs.overflowX === 'auto' || cs.overflowX === 'scroll') out.xscroll.push(row);
    else if (cs.overflowX === 'hidden' || cs.overflowX === 'clip') out.xclip.push(row);
  }
  /* ★세로로 **잘린** 상자 [2026-12-07]. 가로 구름만 재다가 거짓 초록을 한 번
     줬다: 계열 칸이 두 줄로 접혔는데 상자가 한 줄 높이라 둘째 줄이 조용히
     잘려 있었고(scrollHeight 50 · clientHeight 24), 구르지는 않으니 내
     잣대는 통과를 적었다. 잘림은 이 리포에서 구름과 같은 등급의 결함이다.
     (이 주석에 백틱을 쓰면 안 된다 — 이 블록 자체가 템플릿 문자열이다.) */
  const overY = e.scrollHeight - e.clientHeight;
  if (overY > 1 && e.clientHeight > 0 && (cs.overflowY === 'hidden' || cs.overflowY === 'clip')) {
    out.yclip.push({ el: label(e), over: overY, clientH: e.clientHeight });
  }
  if (/break-all|anywhere/.test(cs.wordBreak + ' ' + cs.overflowWrap)) {
    out.decl.push({ el: label(e), wordBreak: cs.wordBreak, overflowWrap: cs.overflowWrap });
  }
}

/* ③ 낱말을 Range 로 감싸 줄상자를 센다. 두 줄이면 그 낱말이 쪼개진 것이다.
   끊을 자리가 없는 긴 토큰(URL·id)은 캐논이 허용하므로 40자 넘는 조각은 뺀다. */
const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
let node;
while ((node = walker.nextNode())) {
  const raw = node.nodeValue;
  if (!raw || !raw.trim()) continue;
  const p = node.parentElement;
  if (!p) continue;
  const cs = getComputedStyle(p);
  if (cs.display === 'none' || cs.visibility === 'hidden') continue;
  let i = 0;
  for (const piece of raw.split(/(\s+)/)) {
    const start = i;
    i += piece.length;
    const word = piece.trim();
    if (!word || word.length > 40) continue;
    const r = document.createRange();
    try {
      r.setStart(node, start);
      r.setEnd(node, start + piece.length);
    } catch (err) { continue; }
    const rects = Array.from(r.getClientRects()).filter((x) => x.width > 0 && x.height > 0);
    const tops = new Set(rects.map((x) => Math.round(x.top)));
    if (tops.size > 1) out.midword.push({ word, el: label(p), lines: tops.size });
  }
}
/* ★자가 **제 찾은 것을 숨기지 않는다** [OWNER 2026-12-09 D7].
 *
 * 종전 slice(0, 20) 이었다. 판정(midword.length > 0)에는 영향이 없지만
 * **보고**가 스물에서 잘렸고, 그건 D7 이 화면에 금지한 것(「말줄임으로 내용을
 * 감추지 않는다」)을 자가 제 출력에서 하고 있던 것이다. 지금 전수 실측은
 * 표면마다 최대 **1건**이라(110회 중 0건 106 · 1건 4) 이 숫자는 오늘 아무것도
 * 바꾸지 않는다 — 한 화면이 스물을 넘는 날 **그 사실이 보이게** 하려고 올린다.
 *
 * ⬜word.length > 40 면제는 **그대로 둔다**. 40자가 넘는 공백 없는 토큰은
 *   URL·id 이고, 캐논 §낱말 중간 줄바꿈 3 이 그 경우만은 overflow-wrap:
 *   break-word 로 **끊어도 된다**고 적어 뒀다 — 구멍이 아니라 그 규칙이다.
 *
 * ⚠이 블록은 **템플릿 문자열**이다 — 주석에 백틱을 쓰면 거기서 끝난다
 *  (surfaces.mjs::focusOne 이 같은 경고를 적어 뒀고, 나는 그걸 읽고도 밟았다). */
out.midword = out.midword.slice(0, 500);
return out;
`;

/* ── 가림 잣대 ─────────────────────────────────────────────────────────────
   「이 글자가 **정말** 바닥 띠에 덮였나」를 브라우저에게 묻는다. 상자 비교가
   아니라 `elementFromPoint` 다 — 겹침은 상자의 성질이 아니라 **그 점에서 무엇이
   보이나**의 문제다.

   거짓 빨강을 막는 걸러내기 넷:
     ① 잎 노드의 글자만 센다(자식이 있는 상자는 제 글자가 아니다).
     ② 화면 밖(`top > innerHeight` 또는 `bottom < 0`)은 뺀다 — 스크롤 통 안에서
        접힌 것은 「덮임」이 아니라 「아래로 내려간 것」이고, 그건 기존 세로 잘림
        잣대의 일이다.
     ③ 가장 가까운 **자르는 조상**(overflow hidden/auto/scroll) 밖이면 뺀다 —
        이미 안 보이는 글자를 띠가 덮었다고 셈하면 두 번 센다.
     ④ 스크린리더 전용 상자와 남의 차트 캔버스는 기존 잣대와 같은 이유로 뺀다.

   샘플 점은 글자 상자 **아래 변**의 왼·가운데·오른 셋이다(한 점만 보면 좁은
   글자가 띠의 투명한 틈으로 빠져나간다). */
/** 아래 줄 패널이 바닥 띠까지 남겨야 하는 **최소 여유**(px).
 *
 *  실측(2026-12-08 · 1920×911): 북 네 화면 모두 **10px**, 시뮬레이션 35px.
 *  그래서 8px 을 바닥으로 삼는다 — 지금 코드가 2px 여유로 통과하고, 캐논 간격
 *  계단의 한 칸이다. 이 수를 **낮추는 것은 가드가 막는다**
 *  (`guards/book-height-strip.test.ts`) — 「한 줄만 더하면 잘리는데 아무도
 *  모르는」 상태로 돌아가지 않으려고 둔 수다.
 *
 *  ★여유를 `clientHeight - scrollHeight` 로 재지 않는 까닭: 패널 본문은 flex
 *   자식이라 늘 제 통을 꽉 채워서 그 값이 **항상 0**이다(실측). 뜻이 있는 수는
 *   「패널 바닥에서 띠 꼭대기까지」다. */
const MIN_BOTTOM_MARGIN = 8;

/** 아래 줄 패널의 바닥 여유를 잰다. 패널만 고르려고 높이를 80~500px 로 묶는다 —
 *  그 위는 페이지 통(740·911px)이고 패널이 아니다. */
const BOTTOM_MARGIN = String.raw`
const strip = document.querySelector('.sr-strip');
if (!strip) return { noStrip: true };
const top = strip.getBoundingClientRect().top;
let worst = null;
for (const e of document.querySelectorAll('div')) {
  const cs = getComputedStyle(e);
  if (cs.overflowY !== 'hidden') continue;
  const r = e.getBoundingClientRect();
  if (r.width < 200 || r.height < 80 || r.height > 500) continue;
  const m = Math.round(top - r.bottom);
  if (worst === null || m < worst) worst = m;
}
return { margin: worst, stripTop: Math.round(top) };
`;

const OCCLUSION = String.raw`
const strip = document.querySelector('.sr-strip');
if (!strip) return { noStrip: true, covered: [] };
const sr = strip.getBoundingClientRect();

/* 자르는 조상을 **전부** 모은다. RV 의 「최근 거래」는 스크롤 통이 겹쳐 있어서
   (안쪽 444px 통이 바깥 236px 통 안) 가까운 하나만 보면 바깥이 이미 자른 글자를
   덮였다고 센다 — 실측으로 거짓 빨강 3곳이 났다. */
const clippers = (e) => {
  const out = [];
  for (let p = e.parentElement; p; p = p.parentElement) {
    const cs = getComputedStyle(p);
    if (/(hidden|auto|scroll)/.test(cs.overflowY + cs.overflowX)) out.push(p);
  }
  return out;
};

/* **보이는 사각형** = 글자 상자 ∩ 모든 자르는 조상 ∩ 창. 「조상이 자르면 건너뛴다」
   로 두면 아래 3px 만 잘린 글자를 통째로 면제해 버린다(반대 방향의 거짓 초록).
   눈에 남는 부분만 남겨서 그게 띠 밑인지 묻는 것이 맞다. */
const covered = [];
for (const e of document.querySelectorAll('*')) {
  if (e.closest('.sr-strip') || e.closest('.sr-a11y-only')) continue;
  if (e.closest('.tv-lightweight-charts')) continue;
  if (e.children.length) continue;
  const txt = (e.textContent || '').trim();
  if (!txt) continue;
  const cs = getComputedStyle(e);
  if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue;
  const r = e.getBoundingClientRect();
  if (r.height === 0 || r.width === 0) continue;
  let top = Math.max(r.top, 0), bottom = Math.min(r.bottom, innerHeight);
  let left = Math.max(r.left, 0), right = Math.min(r.right, innerWidth);
  for (const cl of clippers(e)) {
    const cr = cl.getBoundingClientRect();
    top = Math.max(top, cr.top); bottom = Math.min(bottom, cr.bottom);
    left = Math.max(left, cr.left); right = Math.min(right, cr.right);
  }
  if (bottom - top < 1 || right - left < 1) continue;   // 이미 안 보이는 글자
  if (bottom <= sr.top) continue;                       // 띠 위에 있다
  const y = Math.min(bottom - 1, innerHeight - 1);
  const xs = [left + 1, (left + right) / 2, right - 1];
  let hid = false;
  for (const x of xs) {
    const hit = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, x)), y);
    if (hit && hit.closest('.sr-strip')) { hid = true; break; }
  }
  if (hid) covered.push({ txt: txt.slice(0, 24), over: Math.round(bottom - sr.top) });
}
return { stripTop: Math.round(sr.top), stripH: Math.round(sr.height),
         covered: covered.sort((a, b) => b.over - a.over) };
`;

/** 띠가 지금 접혔나 — 높이로 판정한다(STRIP_H = {open:34, collapsed:12}). */
const STRIP_STATE = String.raw`
const strip = document.querySelector('.sr-strip');
if (!strip) return 'NONE';
return Math.round(strip.getBoundingClientRect().height) <= 20 ? 'collapsed' : 'open';
`;

/** 사람이 누르는 그 단추로 접고 펼친다 — localStorage 를 비틀지 않는다.
 *
 *  단추가 **둘**이고 상태마다 다른 쪽만 산다(`BottomStrip.tsx`):
 *    펼침 → `.sr-strip-collapse`(「▾」)
 *    접힘 → `.sr-strip-handle`(접힌 띠 **전체**가 펼치기 단추다)
 *  반대쪽을 누르면 `inert`·`tabIndex -1` 이라 아무 일도 안 난다 — 2026-12-08 에
 *  그걸로 「상태가 안 바뀌었어요」를 봤다. */
const setStrip = (wantCollapsed) => `
const strip = document.querySelector('.sr-strip');
if (!strip) return 'NO_STRIP';
const want = ${wantCollapsed ? 'true' : 'false'};
const isCollapsed = Math.round(strip.getBoundingClientRect().height) <= 20;
if (isCollapsed === want) return 'ALREADY';
const btn = want ? strip.querySelector('.sr-strip-collapse')
                 : strip.querySelector('.sr-strip-handle');
if (!btn) return 'NO_CONTROL';
btn.click();
return 'CLICKED';
`;



const pad = (s, n) => s + ' '.repeat(Math.max(0, n - [...s].length));

function report(name, p) {
  const rows = [];
  const winBad = p.win.overflowY > 1 || p.win.overflowX > 1;
  rows.push([!winBad, pad(name, 24), '창 스크롤',
    `세로 ${p.win.overflowY}px · 가로 ${p.win.overflowX}px  (문서 ${p.win.scrollW}×${p.win.scrollH} / 창 ${p.win.innerW}×${p.win.innerH})`]);
  rows.push([p.xscroll.length === 0, pad('', 24), '패널 가로구름',
    p.xscroll.length
      ? `${p.xscroll.length}곳 — ` + p.xscroll.slice(0, 3).map((r) => `${r.el} +${r.over}px`).join(' · ')
      : '0곳']);
  /* 잘림은 구름과 같은 등급 — 계열 칸 띠가 잘린 것을 한 번 놓쳤다(2026-12-07). */
  rows.push([p.yclip.length === 0, pad('', 24), '세로 잘림',
    p.yclip.length
      ? `${p.yclip.length}곳 — ` + p.yclip.slice(0, 3).map((r) => `${r.el} +${r.over}px(상자 ${r.clientH}px)`).join(' · ')
      : '0곳']);
  rows.push([p.midword.length === 0, pad('', 24), '낱말중간 줄바꿈',
    p.midword.length
      ? `${p.midword.length}건 — ` + p.midword.slice(0, 3).map((r) => `「${r.word}」 ${r.el}`).join(' · ')
      : '0건']);
  const lines = rows.map(([ok, nm, what, detail]) => `  ${ok ? 'PASS' : 'FAIL'} ${nm} ${pad(what, 16)} ${detail}`);
  if (p.xclip.length) {
    lines.push(`       ${pad('', 24)} ${pad('(참고) 가로 잘림', 16)} ${p.xclip.length}곳 — `
      + p.xclip.slice(0, 2).map((r) => `${r.el} +${r.over}px`).join(' · '));
  }
  if (p.decl.length) {
    lines.push(`       ${pad('', 24)} ${pad('(참고) break-all', 16)} ${p.decl.length}곳`);
  }
  return { text: lines.join('\n'), bad: rows.filter(([ok]) => !ok).length };
}

/** 띠를 원하는 상태로 **확실히** 맞춘다 — 한 번 눌러 안 바뀌면 다시 누른다.
 *  무거운 화면(Main·시뮬레이션)은 900ms 한 번으로는 리렌더가 안 끝난다(실측). */
async function ensureStrip(s, wantCollapsed) {
  for (let i = 0; i < 5; i += 1) {
    const how = await s.evaluate(setStrip(wantCollapsed));
    if (how === 'NO_STRIP' || how === 'NO_CONTROL') return false;
    if (how === 'ALREADY') return true;
    await sleep(800);
  }
  return ((await s.evaluate(STRIP_STATE)) === 'collapsed') === wantCollapsed;
}

const only = (process.env.SAURON_ONLY || '').split(',').map((s) => s.trim()).filter(Boolean);
const want = only.length ? SCREENS.filter((s) => only.some((o) => s.name.includes(o))) : SCREENS;

let bad = 0;
console.log(`== ${W}×${H} 실측 : ${BASE} ==`);
for (const sc of want) {
 for (const MODE of MODES) {
  /* 줄머리에 배색을 적는다 — 어느 쪽을 잰 수인지 적혀 있지 않으면, 통과든
     실패든 다음 사람이 재현할 수 없다. */
  const nm = MODES.length > 1 ? `${sc.name}·${MODE === 'dark' ? '다크' : '라이트'}` : sc.name;
  const tab = await newTab(`${BASE}${sc.url}`);
  const s = await Session.open(tab.webSocketDebuggerUrl, tab.id);
  try {
    await s.send('Runtime.enable');
    await s.send('Page.enable');
    await s.send('Emulation.setDeviceMetricsOverride', {
      width: W, height: H, deviceScaleFactor: 1, mobile: false,
    });
    await until(s, 'document.readyState === "complete"', { timeout: 90000 });
    /* 배색을 심고 **다시 들어간다**(위 `applyMode` 의 까닭).
     *
     * ★`Page.navigate` 를 **같은 주소로 곧바로** 쏘면 Chrome 이 앞 항해가 끝나기
     *  전이라 그것을 흘린다 — 그러면 `readyState` 는 이미 complete 이므로 자는
     *  **앞 문서(라이트)를 재고 「다크」라 적는다**. 실측 2026-12-08: 그 꼴로
     *  다크 패스가 "지금 light" 로 떨어졌다. 그래서 ① 한 숨 두고 ② `Page.reload`
     *  로 돌리고 ③ **글자가 정말 바뀔 때까지 기다린다**. 못 바뀌면 재지 않는다. */
    /* ★★★ **빈 문서에 심으면 아무 데도 안 심긴다** [2026-12-08 실측].
     *
     * `newTab(url)` 은 대상을 만들자마자 돌아오고, 그 순간의 문서는 아직
     * `about:blank` 일 수 있다. 그런데 `document.readyState` 는 그 빈 문서에서도
     * 곧바로 `complete` 라서, 첫 기다림이 **항해 전에** 풀린다. 그 자리에서
     * `localStorage` 에 배색을 적으면 **다른 출처의 저장소**에 적는 것이고,
     * 이어지는 새로고침은 그 값을 못 본다.
     *
     * 그래서 Next 가 라우트를 **처음 컴파일하는 느린 화면에서만** 터졌다 —
     * 실측으로 `/chart`·`/scale`·`/terminal`·`아웃라이트 · 행 고름`·`Setting` 이
     * 「배색을 light 로 못 맞췄어요(지금 dark)」로 떨어졌고, 같은 코드를 손으로
     * 한 단계씩 돌리면 500ms 만에 멀쩡히 걸렸다. 「가끔 실패하는 자」의 정체다.
     *
     * ⇒ 심기 전에 **진짜 그 문서에 와 있는지**를 묻는다(출처가 맞고 본문이 있다).
     */
    await until(
      s,
      `location.origin === ${JSON.stringify(new URL(BASE).origin)}`
        + ` && document.readyState === 'complete' && !!document.body`
        + ` && document.body.children.length > 0`,
      { timeout: 120000 },
    );
    await applyMode(s, MODE);
    await s.send('Page.reload', { ignoreCache: false });
    await until(s, 'document.readyState === "complete"', { timeout: 90000 });
    const schemeOk = await until(
      s,
      `(() => { const e = document.querySelector('[data-sr-scheme]');`
        + ` return !!e && e.getAttribute('data-sr-scheme') === ${JSON.stringify(MODE)}; })()`,
      { timeout: 30000 },
    );
    if (!schemeOk) {
      const got = await s.evaluate(SCHEME_NOW);
      console.log(`  FAIL ${pad(nm, 24)} 배색을 ${MODE} 로 못 맞췄어요(지금 ${got}) — 재지 못했습니다`);
      bad += 1;
      continue;
    }
    await sleep(4000);   // 적재물·차트가 설 틈. 빈 화면을 재면 거짓 초록이다.
    /* 도달 절차는 공용이다(`surfaces.mjs::reach`) — 탭·계열 토글·선택자·글자가
       한 어휘로 들어온다. 못 도달하면 **재지 않고 빨강**이다. */
    const got2 = await reach(s, sc.clicks, sleep, { expectWindow: sc.expectWindow, expectPanel: sc.expectPanel });
    if (!got2.ok) {
      console.log(`  FAIL ${pad(nm, 24)} 도달 못 했어요 — ${got2.missed.join(' · ')}`);
      bad += 1;
      continue;
    }

    /* 개발 배지를 먼저 걷는다 — 제품에 없는 상자가 가림 잣대의 입력이 되면 안 된다. */
    await s.evaluate(HIDE_DEV_BADGE);
    /* 열린 도움 패널은 **자가 만든 상태**다 — 재기 전에 닫는다(그 상수의 머리 주석). */
    await s.evaluate(CLOSE_HELP);

    /* ★재기 **전에** 잴 것이 있는지 본다(위 `HAS_CONTENT` 의 까닭).
       빈 화면·실패 면은 모든 잣대를 0 으로 통과시킨다. */
    const content = await s.evaluate(HAS_CONTENT);
    if (content.err || content.nodes < MIN_NODES) {
      console.log(`  FAIL ${pad(nm, 24)} 잴 것이 없어요` + ` — ${content.err ? '실패 면이 서 있어요' : `본문 노드 ${content.nodes}개`}` + ' (빈 화면은 모든 잣대를 통과하므로 재지 않습니다)');
      bad += 1;
      continue;
    }
    if (got2.turnedOn) {
      console.log(`       ${pad(nm, 24)} ${pad('켠 계열', 16)} ${got2.turnedOn}개`);
    }

    /* ★재기 **전에** 띠를 펼침으로 맞춘다. 접힘은 `localStorage` 에 남으므로
       브라우저가 접힌 채로 띄울 수 있고, 그러면 기존 넘침 잣대가 접힌 띠 자신의
       23px(안쪽 줄이 absolute — 설계)을 「세로 잘림」으로 적는다(실측). */
    const hasStrip = (await s.evaluate(STRIP_STATE)) !== 'NONE';
    if (hasStrip) {
      await ensureStrip(s, false);
      await sleep(400);
    }

    const p = await s.evaluate(PROBE);
    const r = report(nm, p);
    bad += r.bad;
    console.log(r.text);

    /* ★★★ **한눈에 읽히나 — 결함 셋을 더한다** [OWNER 2026-12-09].
     *
     * 오너가 1920×911 에서 결함으로 선언한 셋: 카드 안의 스크롤 통 · 겹친
     * 스크롤바 · 내용이 창을 가로로 넘어감. 기존 잣대 다섯은 셋 다 못 본다 —
     * 「구름」은 **패널의 가로**만 보고, 「잘림」은 `overflow: hidden` 만 보고,
     * 창 스크롤은 바깥이 `hidden` 이면 0 을 적는다.
     *
     * 프로브는 **함수**다(`probes/glance.mjs`) — 이 파일의 다른 프로브들처럼
     * 템플릿 문자열로 두면 시험할 수 없고, 이 리포의 자는 시험이 없어서 두
     * 방향으로 틀린 적이 있다(이 파일 머리의 그 두 사건).
     * `guards/ruler-glance.test.ts` 가 **심은 결함 다섯 · 깨끗한 꼴 여섯**으로
     * 양방향을 못박는다.
     *
     * 기존 잣대·문턱·출구 코드는 **한 글자도 안 고쳤다**. 더하기만 한다. */
    const g = await s.evaluate(`return (${glanceProbe.toString()})();`);
    const glanceRows = [
      ['카드 안 스크롤', g.cardScroll,
        (x) => `${x.el} ${x.where === 'inside' ? '(카드 안)' : '(카드를 담음)'}`
          + ` +${x.overY || x.overX}px(칸 ${x.clientH}px)`],
      ['겹친 스크롤바', g.nestedScroll, (x) => `${x.inner} ⊂ ${x.outer}`],
      ['창 밖 가로', g.viewportX,
        (x) => `${x.el}${x.txt ? ` 「${x.txt}」` : ''} ${x.over}px 밖(오른끝 ${x.right} / 창 ${x.innerW})`],
    ];
    for (const [what, rows, fmt] of glanceRows) {
      if (rows.length) {
        console.log(`  FAIL ${pad(nm, 24)} ${pad(what, 16)} ${rows.length}곳 — `
          + rows.slice(0, 3).map(fmt).join(' · '));
        bad += 1;
      } else {
        console.log(`  PASS ${pad(nm, 24)} ${pad(what, 16)} 0곳`);
      }
    }

    /* ★가림은 **띠의 두 상태 다** 잰다 — 접히면 22px 이 풀려서, 펼침에서만 재면
       「접었을 때만 깔리는」 결함을 통째로 놓친다(그 반대도 같다). */
    if (!hasStrip) {
      console.log(`  PASS ${pad(nm, 24)} ${pad('가림', 16)} 바닥 띠가 없는 화면이에요`);
    } else {
      for (const wantCollapsed of [false, true]) {
        if (!await ensureStrip(s, wantCollapsed)) {
          console.log(`  FAIL ${pad(nm, 24)} ${pad('가림', 16)} 띠를 ${wantCollapsed ? '접' : '펼치'}지 못했어요`);
          bad += 1;
          break;
        }
        const occ = await s.evaluate(OCCLUSION);
        const label = wantCollapsed ? '가림(접힘)' : '가림(펼침)';
        const n = (occ.covered || []).length;
        if (n) {
          const w = occ.covered[0];
          console.log(`  FAIL ${pad(nm, 24)} ${pad(label, 16)} ${n}곳 — 최악 「${w.txt}」 가 띠 위로 ${w.over}px`);
          bad += 1;
        } else {
          console.log(`  PASS ${pad(nm, 24)} ${pad(label, 16)} 0곳 (띠 높이 ${occ.stripH}px)`);
        }
      }
      await ensureStrip(s, false);

      /* ★바닥 여유 — 「한 줄만 더하면 잘리는데 아무도 모르는」 상태를 막는 자
         [OWNER 2026-12-08 · 기준 3]. 가림이 **0인데도** 여유가 1px 이면 그 화면은
         다음 한 줄에서 깨진다. 그 거리를 수로 찍고 문턱을 건다. */
      const bm = await s.evaluate(BOTTOM_MARGIN);
      if (bm.margin === null || bm.margin === undefined) {
        console.log(`       ${pad(nm, 24)} ${pad('바닥 여유', 16)} 잴 패널이 없어요`);
      } else if (bm.margin < MIN_BOTTOM_MARGIN) {
        console.log(`  FAIL ${pad(nm, 24)} ${pad('바닥 여유', 16)} ${bm.margin}px — 최소 ${MIN_BOTTOM_MARGIN}px 보다 얇아요`);
        bad += 1;
      } else {
        console.log(`  PASS ${pad(nm, 24)} ${pad('바닥 여유', 16)} ${bm.margin}px (최소 ${MIN_BOTTOM_MARGIN}px)`);
      }
    }
  } finally {
    s.close();
  }
 }
}
console.log(bad
  ? `\n빨강 ${bad} 줄.`
  : `\n${want.length} 화면 전부 통과.`);

/**
 * ★★★ **빨강이면 1 로 죽는다** [OWNER 2026-12-08].
 *
 * 이 자는 2026-12-08 까지 빨강을 **세어서 찍고 그냥 0 으로 끝냈다.** 머리글의
 * 「고치지 않는다 — 재고 적는다」가 출구 코드까지 번진 것인데, 둘은 다른 일이다:
 * 고치는 것이 이 자의 일이 아닌 것은 맞고, **실패를 성공이라고 보고하는 것**은
 * 그것과 아무 상관이 없다. 그래서 어떤 관문도 이 자를 막을 수 없었다 —
 * 「빨강 62 줄」을 찍고 exit 0 이면 그 위에 세운 모든 초록이 거짓이다.
 *
 * 같은 층의 `measure.mjs` 는 처음부터 `process.exitCode = 1` 로 정직했다.
 * 이제 둘 다 정직하고, `npm run gate` 가 다섯을 **출구 코드로만** 읽는다.
 */
process.exit(bad ? 1 : 0);
