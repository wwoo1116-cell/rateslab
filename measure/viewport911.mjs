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

const BASE = process.env.SAURON_URL || 'http://localhost:3200';
const W = Number(process.env.SAURON_W || 1920);
const H = Number(process.env.SAURON_H || 911);

/** 오너가 이름으로 부른 일곱 화면. 북 탭은 주소에 없어 **글자를 눌러** 연다. */
const SCREENS = [
  { name: 'Portfolio · Backtest', url: '/?g=portfolio', tab: 'Backtest' },
  { name: 'Portfolio · RV', url: '/?g=portfolio', tab: 'RV' },
  { name: 'Portfolio · MR', url: '/?g=portfolio', tab: 'MR' },
  { name: 'Portfolio · Momentum', url: '/?g=portfolio', tab: 'Momentum' },
  { name: 'Portfolio · 시뮬레이션', url: '/?g=portfolio', tab: '시뮬레이션' },
  /* ★Main 은 **MA 다섯을 다 켠 상태**로 잰다 [OWNER 2026-12-07]. 기본값(다 꺼짐)
     으로 재면 칸이 적어 넘치지 않고, 그 초록은 넘치는 화면을 증명하지 않는다 —
     2026-12-07 에 가로 구름이 바로 이 상태에서 나왔다. */
  { name: 'Main (MA 다섯 켬)', url: '/?g=all', turnOn: 'MA' },
  { name: 'Main (기본)', url: '/?g=all' },
  { name: 'Lab', url: '/?g=lab' },
];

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
out.midword = out.midword.slice(0, 20);
return out;
`;

const clickByText = (text) => `
const t = ${JSON.stringify(text)};
/* ★북 탭만 누른다 — 앱 상단 내비에도 「Backtest」가 있어서, 아무 button 이나
   집으면 **딴 화면을 재고 PASS 를 적는다**(2026-12-07 에 한 번 밟았다). */
const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
if (tabs.length === 0) return 'NO_TABLIST';
const hit = tabs.find((e) => (e.textContent || '').trim() === t)
         || tabs.find((e) => (e.textContent || '').trim().includes(t));
if (!hit) return 'NOT_FOUND';
hit.click();
return 'OK';
`;

/** 이름이 `want` 로 시작하는 **꺼진** 계열 칸을 전부 켠다. 켠 수를 돌려준다.
 *  칸의 `aria-label` 이 「MA5 켜기」/「MA5 끄기」라 그 꼬리가 상태를 말한다. */
const turnOnSeries = (want) => `
const want = ${JSON.stringify(want)};
/* ★이미 켜져 있을 수 있다 — 크롬 프로필이 토글 상태를 기억한다. 그때
   「재지 못했다」로 적으면 멀쩡한 화면을 빨강으로 보고한다(2026-12-07 실측). */
const off = Array.from(document.querySelectorAll('button[aria-label$="켜기"]'))
  .filter((b) => (b.getAttribute('aria-label') || '').startsWith(want));
const on = Array.from(document.querySelectorAll('button[aria-label$="끄기"]'))
  .filter((b) => (b.getAttribute('aria-label') || '').startsWith(want));
off.forEach((b) => b.click());
return off.length + on.length;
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

const only = (process.env.SAURON_ONLY || '').split(',').map((s) => s.trim()).filter(Boolean);
const want = only.length ? SCREENS.filter((s) => only.some((o) => s.name.includes(o))) : SCREENS;

let bad = 0;
console.log(`== ${W}×${H} 실측 : ${BASE} ==`);
for (const sc of want) {
  const tab = await newTab(`${BASE}${sc.url}`);
  const s = await Session.open(tab.webSocketDebuggerUrl, tab.id);
  try {
    await s.send('Runtime.enable');
    await s.send('Page.enable');
    await s.send('Emulation.setDeviceMetricsOverride', {
      width: W, height: H, deviceScaleFactor: 1, mobile: false,
    });
    await until(s, 'document.readyState === "complete"', { timeout: 90000 });
    await sleep(4000);   // 적재물·차트가 설 틈. 빈 화면을 재면 거짓 초록이다.
    if (sc.tab) {
      const r = await s.evaluate(clickByText(sc.tab));
      if (r !== 'OK') {
        const why = r === 'NO_TABLIST'
          ? '북 탭 띠(role="tablist")가 없어요 — 데모 깃발이 꺼진 화면입니다'
          : `탭 「${sc.tab}」 을 못 찾았어요`;
        console.log(`  FAIL ${pad(sc.name, 24)} ${why} — 재지 못했습니다`);
        bad += 1;
        continue;
      }
      await sleep(4000);
    }
    if (sc.turnOn) {
      const n = await s.evaluate(turnOnSeries(sc.turnOn));
      if (!n) {
        console.log(`  FAIL ${pad(sc.name, 24)} 「${sc.turnOn}」 로 시작하는 꺼진 계열 칸이 없어요 — 재지 못했습니다`);
        bad += 1;
        continue;
      }
      await sleep(2500);
      console.log(`       ${pad(sc.name, 24)} ${pad('켠 계열', 16)} ${n}개`);
    }
    const p = await s.evaluate(PROBE);
    const r = report(sc.name, p);
    bad += r.bad;
    console.log(r.text);
  } finally {
    s.close();
  }
}
console.log(bad
  ? `\n빨강 ${bad} 줄 — **고치는 것은 이 패스의 일이 아니다**(재는 것이 일).`
  : `\n${want.length} 화면 전부 통과.`);
process.exit(0);
