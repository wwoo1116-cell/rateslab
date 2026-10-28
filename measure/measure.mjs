/**
 * 화면을 **자로 잰다**. `pnpm measure`.
 *
 * ## 왜 이것이 가드와 따로 있나
 *
 * 이 리포에는 가드가 **126 파일 · 2,145 검사** 있고 전부 통과한다. 그런데 그
 * 전부가 소스 «글자»를 본다. 다음은 글자로 못 본다:
 *
 *   · 한 행에 선 컨트롤이 **실제로** 32px 로 섰나 (얼라인 §1)
 *   · nowrap 라벨이 이웃 칸을 **덮나** — 캐논이 「잘림의 사촌」이라 부른 것 (말줄임 §3)
 *   · 틴트 위·선택된 줄 위에서 방향색 대비가 4.5 를 넘나 (규칙 8 → WCAG §1.4.3)
 *   · `keep-all` 이 **상속돼 살아 있나** (낱말 §1) — 소스에 있어도 덮이면 소용없다
 *
 * ★★ 캐논이 **실측을 직접 요구하는 자리가 셋**인데 지금껏 사람 눈이 전부였다:
 *   얼라인 §6「눈이 마지막 가드다」· 얼라인 §7「상자 폭과 컨트롤 폭을 따로 재라
 *   — 같을 것이라 믿지 말 것」· 말줄임 §3「최장 라벨이 들어가는지 실측하고」.
 *   이 하네스는 그 셋을 기계가 대신 하는 자리다.
 *
 * jsdom 으로는 대신할 수 없다 — **배치 엔진이 없어** 모든 치수가 0 이다.
 * 그래서 진짜 크롬을 CDP 로 몬다(`desk/measure` · `sauron-v3/docs` 와 같은 방법 · 의존성 0).
 *
 * ## 쓰는 법
 *
 *   1) dev 서버:  pnpm dev                       (포트 3200)
 *   2) 디버그 크롬: chrome --headless=new --remote-debugging-port=9222
 *                          --user-data-dir=%TEMP%\sauron-cdp
 *   3) pnpm measure
 *
 *   SAURON_PATHS="Main,평균회귀"   표면을 추려서 (이름·주소 조각으로 고른다)
 *   SAURON_W="1600,1280,1152"      폭을 바꿔서 (기본 1600,1280)
 *
 * ⚠ dev 서버의 CSS 는 조용히 낡는다(`pnpm build` 가 `.next` 를 덮으면 그 뒤 HMR 이
 *   어긋난다 — desk 레인에서 세 번 밟았다). 재기 전에 `.next` 를 지우고 다시 띄울 것.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Session, newTab, closeTab, until } from './cdp.mjs';

const BASE = process.env.SAURON_URL || 'http://localhost:3200';
const PORT = process.env.CDP_PORT || 9222;
/**
 * ## 표면 목록 — 라우트가 아니라 «화면»을 센다
 *
 * 이 앱의 라우트는 넷뿐인데(`/`·`/chart`·`/scale`·`/terminal`) 실제로 사람이 보는
 * 화면은 그보다 훨씬 많다. 섹션이 **주소 하나에 산다** — `page.tsx` 가 적어 둔
 * 그대로 「ONE value in the URL, and the section is derived from it」(`?g=`),
 * 세입자는 `?lab=`·`?s=`. 그래서 클릭 없이 주소만으로 몰 수 있다.
 *
 * 넷만 재면 **열아홉을 안 보고 통과**한다. 그것이 이 코퍼스의 「가드가 그 자리를
 * 안 본다」의 하네스 판이라, 여기서 범위를 먼저 넓혀 둔다.
 *
 * ⚠ 떠 있는 창은 주소에 없다 — `labOpen`·`stratOpen` 같은 **지역 상태**로 열린다
 *   (`?w=` 는 windowKey 가 아니라 **행 id**, 확대 차트였다). 그래서 `clicks` 로
 *   연다. 지금 재는 것은 둘(`flow-lab`·`mrstrategy`)이고, **일곱이 남았다** —
 *   `mrbook`(북 모드라야 선다) · `rvpick` · `paperadd` · `papertrace` ·
 *   `simulation` · `flow-cell`(칸을 먼저 골라야 한다) · `flow-rank`.
 *   전부 **먼저 무언가를 고른 뒤에만** 열리는 것들이라 클릭 한 번으로는 안 되고,
 *   「행 고르기 → 창 열기」 두 단계가 필요하다. 숨기지 않으려고 적는다.
 */
const SURFACES = [
  { name: 'Main', url: '/?g=all' },
  { name: '아웃라이트', url: '/?g=outright' },
  { name: '스프레드', url: '/?g=spread' },
  { name: '플라이', url: '/?g=fly' },
  { name: '포워드', url: '/?g=forward' },
  { name: '변동성', url: '/?g=vol' },
  { name: '현금채권', url: '/?g=cashbond' },
  { name: 'ASW', url: '/?g=asw' },
  { name: '국채선물', url: '/?g=futures' },
  { name: '퓨처스왑', url: '/?g=futuresswap' },
  { name: 'Simulation', url: '/?g=sim' },
  /* ★ 세입자 넷이 **서로 다른 페이지**다(`nav.ts::StrategyId`) — credit-rv→RvPage ·
     mean-reversion→MrPage · flow→FlowPage · momentum→MomentumPage.
     첫 판에서 `credit-rv` 하나만 재고 「Strategy 통과」라 적었다. 기본값이
     credit-rv 라 `?s=` 없는 것과 같은 화면이었고, **페이지 셋을 통째로 안 보고
     초록을 냈다.** 「없어서 통과」가 표면 목록에서 나는 모양이 이것이다. */
  { name: 'Strategy', url: '/?g=strategy' },
  { name: 'Strategy · credit-rv', url: '/?g=strategy&s=credit-rv' },
  { name: 'Strategy · 평균회귀', url: '/?g=strategy&s=mean-reversion' },
  { name: 'Strategy · 모멘텀', url: '/?g=strategy&s=momentum' },
  { name: 'Strategy · 수급', url: '/?g=strategy&s=flow' },
  { name: 'Portfolio', url: '/?g=portfolio' },
  { name: 'Setting', url: '/?g=setting' },
  { name: 'Lab', url: '/?g=lab' },
  { name: 'Lab · 커브표면', url: '/?g=lab&lab=surface' },
  { name: 'Lab · 발행', url: '/?g=lab&lab=issuance' },
  { name: 'Lab · 모델', url: '/?g=lab&lab=model' },
  { name: 'Lab · IRS', url: '/?g=lab&lab=irs' },
  { name: 'Lab · creditdts', url: '/?g=lab&lab=creditdts' },
  { name: '/chart', url: '/chart' },
  { name: '/scale', url: '/scale' },
  { name: '/terminal', url: '/terminal' },

  /* ── 떠 있는 창 — 눌러서 연다 ────────────────────────────────────────
     주소에 없으므로(위 ⚠) 여는 단추의 **글자**로 연다. 못 열면 실패로 센다 —
     창이 안 열린 화면을 재고 「통과」라 적는 것이 제일 비싼 거짓말이다. */
  { name: '창 · 수급 재보기', url: '/?g=strategy&s=flow', clicks: ['이 칸 재보기'] },
  { name: '창 · 수급 순위', url: '/?g=strategy&s=flow', clicks: ['주체별 순위'] },
  /* 칸을 먼저 골라야 「이 칸 자세히」가 선다 — 고르면 자료를 받아 오고,
     그 자료가 와야 단추가 생긴다. 두 단계인 까닭이 그것이다. */
  { name: '창 · 수급 칸', url: '/?g=strategy&s=flow', clicks: ['css:table td button', '이 칸 자세히'] },
  { name: '창 · 전략 실험', url: '/?g=strategy&s=mean-reversion', clicks: ['전략 실험 창 열기'] },
  { name: '창 · RV 후보', url: '/?g=strategy&s=credit-rv', clicks: ['이 종목을 후보로 담기'] },
  { name: '창 · 포트 다리추가', url: '/?g=portfolio', clicks: ['다리 추가'] },
  { name: '창 · 포트 추적', url: '/?g=portfolio', clicks: ['추적'] },
  { name: '창 · 시뮬 결과', url: '/?g=sim', clicks: ['css:.sr-simcard-head'] },
];

/**
 * ★ Windows 의 Git Bash 가 **선행 `/` 를 윈도 경로로 바꾼다**(MSYS 경로 변환).
 *   `SAURON_PATHS="/,/chart"` 가 `["C:/Program Files/Git/", "/chart"]` 로 들어와
 *   「Cannot navigate to invalid URL」로 죽었다(2026-10-28 실측). 환경을 고치라고
 *   적어 두는 대신(다음 사람이 그 줄을 안 읽는다) **도구가 받아 준다**.
 */
function pick(raw) {
  if (!raw) return SURFACES;
  const want = raw
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => (/^[A-Za-z]:/.test(p) ? '/' : p)) // MSYS 가 바꿔 놓은 루트를 되돌린다
    .map((p) => (p === 'home' ? '/' : p));
  const out = [];
  for (const w of want) {
    const hit = SURFACES.filter((s) => s.name.includes(w) || s.url.includes(w));
    if (hit.length) out.push(...hit);
    else out.push({ name: w, url: w.startsWith('/') ? w : '/' + w });
  }
  /* ★ 중복은 **주소 + 클릭**으로 거른다. 주소만으로 거르면 같은 주소에서
     창을 여는 표면들(`창 · 전략 실험` 등)이 **조용히 빠진다** — 필터를 걸었을 뿐인데
     창을 안 재고 「통과」가 되는 자리라 2026-10-28 에 고쳤다. */
  const key = (x) => `${x.url}|${(x.clicks ?? []).join('>')}`;
  return out.filter((s, i, a) => a.findIndex((x) => key(x) === key(s)) === i);
}
const PATHS = pick(process.env.SAURON_PATHS);

/**
 * 재는 폭들. 1600(데스크) · 1280(흔한 노트북) · 1152(13" 의 실유효폭) — 캐논의
 * 말줄임·겹침 규칙은 셋 다 «폭이 모자랄 때» 터진다. `SAURON_W=1440` 으로 다르게.
 *
 * ★★ **1152 를 기본에 넣는 까닭**: 첫 판의 기본이 `1600,1280` 이어서 §5 가
 *   「폭을 넓혔다」고 적은 범위 밖에 1152 가 있었고, 거기서 §2.5.8 과녁 둘이
 *   **더 뜬다**(실측 2026-10-28 오후 · 전수 실패 8건). 「폭을 넓혔다」는 말에도
 *   범위가 있었다는 뜻이고, 그 범위를 말이 아니라 **기본값**으로 박아 둔다 —
 *   옵션으로 두면 다음 사람도 기본만 돌리고 「폭 통과」라 적는다. §5 가 센 세 겹의
 *   「안 재고 통과」와 같은 종류라, 같은 자리에서 네 번째가 되지 않게 한다.
 */
const WIDTHS = (process.env.SAURON_W || '1600,1280,1152')
  .split(',')
  .map((x) => Number(x.trim()))
  .filter((x) => Number.isFinite(x) && x > 320);

/**
 * ★★★ 재는 **모드**. 기본은 라이트와 다크 둘 다.
 *
 * 폭과 **같은 종류의 구멍**이었다 — 첫 판은 라이트만 재고 「대비 AA」라 적었다.
 * 그런데 `theme/direction.css` 는 다크용 방향색을 **따로** 두고 거기에
 * 「#de2b39 을 밝기만 올림 — 다크 표면 worst 5.31」처럼 실측까지 적어 두었다.
 * 값이 둘인데 한쪽만 재면, 다른 쪽이 깨져도 초록이 난다.
 *
 * 모드는 `localStorage['sr-scheme']` 이 정한다(`app/providers.tsx`) — 페인트 전
 * 스크립트가 없어 첫 렌더는 light 로 섰다가 effect 에서 바뀐다. 그래서 **심고
 * 다시 들어간다**(설정 → reload). 심기만 하고 안 돌아가면 라이트를 재고
 * 「다크 통과」라 적게 된다.
 */
const MODES = (process.env.SAURON_MODE || 'light,dark')
  .split(',')
  .map((x) => x.trim())
  .filter((x) => x === 'light' || x === 'dark');

/** AA 바닥. 캐논 규칙 8 이 인용하는 WCAG 2.2 §1.4.3. */
const AA = 4.5;

function judge(out) {
  const fail = [];

  /* ⓪ 재는 쪽이 멀쩡한지 «먼저» 본다. 여기가 틀리면 아래는 전부 못 믿는다. */
  for (const [k, v] of Object.entries(out.selfTest ?? {}))
    if (Math.abs(v - 21) > 0.05)
      fail.push(`★하네스 자기검사 실패 (${k}=${v}, 21 이어야) — 아래 대비값을 믿지 말 것`);

  /* ★ 말줄임 «선언»은 실패로 올리지 않는다 — 걸리는 것이 CDS 가 생성한 CSS 이고
     앱 소스 쪽은 `guards/no-ellipsis.test.ts` 가 범주적으로 막는다. 실패는
     «실제로 잘린 글자»다. 선언은 꼬리에 보고만 한다(아래 vendorEllipsis). */
  if (out.clipped?.length) fail.push(`실제로 잘린 글자 ${out.clipped.length}곳: ${out.clipped.join(' · ')}`);
  if (out.overlap?.length) fail.push(`글자 겹침 ${out.overlap.length}곳: ${out.overlap.join(' · ')}`);
  if (out.smallTargets?.length) fail.push(`24px 미달 과녁 ${out.smallTargets.length}곳: ${out.smallTargets.join(' · ')}`);
  /* ⛔ `coveredSameLayer` 는 **실패로 올리지 않는다** — 까닭이 probe 의 그 머리에
     있다(sticky 를 면제한 뒤 남는 둘을 결함이라 말할 근거가 없었다). 꼬리에
     보고만 하고, 눈으로 가린 뒤에 게이트로 올린다. */
  if (out.badBreak?.length) fail.push(`낱말 쪼개는 선언 ${out.badBreak.length}곳: ${out.badBreak.join(' · ')}`);
  if (out.rootWordBreak !== 'keep-all') fail.push(`body 의 word-break 가 keep-all 이 아니다: ${out.rootWordBreak}`);
  if (out.offscreen?.length) fail.push(`화면 밖으로 샌 것 ${out.offscreen.length}곳: ${out.offscreen.join(' · ')}`);
  if (out.directionMin != null && out.directionMin < AA)
    fail.push(`방향색 대비 최저 ${out.directionMin} < ${AA} (WCAG 2.2 §1.4.3)`);

  /* ★ 「없어서 통과」를 막는다. 표면을 스물넷으로 늘리면 그중 몇이 조용히 비어도
     전부 초록이 된다 — 재지 않은 것과 결함이 없는 것은 다른 사실이다.
     다만 「아직 화면이 없다」고 **스스로 말하는** 섹션은 비어 있는 것이 설계다. */
  if (out.missedClicks?.length)
    fail.push(`열지 못한 창: ${out.missedClicks.join(' · ')} — 여는 단추 글자가 바뀜었나`);
  if (out.settled === false)
    fail.push(`화면이 ${out.settleMs}ms 안에 안 앉았다 — 덜 그려진 화면을 재고 있을 수 있다`);
  /* ★ 이 검사는 **예열한 폭에서만** 뜻이 있다. 기대치를 1600 에서 잡아 놓고
     1024 에 들이대면 「헐하다」가 되는데, 좁으면 열이 빠져 요소가 주는 것이
     **정상**이다(Main 1546 → 880). 껍데기를 잡으려던 검사가 반응형을 결함이라
     부르는 자리라, 폭이 다르면 끈다 — 좁은 폭에서 볼 것은 잘림·겹침·과녁이다. */
  if (out.sameWidthAsWarmup && out.expected > 80 && out.nodes < out.expected * 0.6)
    fail.push(`예열 때보다 헐하다 (${out.nodes} < 기대 ${out.expected}) — 껍데기를 재고 있다`);
  if (out.nodes < 20 && !out.saysEmpty)
    fail.push(`표면이 비어 있다 (보이는 요소 ${out.nodes} · 글자 ${out.textLen}) — 안 뜬 것인지 본다`);

  /* ★ 컨트롤 등고는 «한 수»여야 한다(얼라인 §1). 다만 32 가 아닌 수가 섞여 있어도
     그것이 컨트롤이 아닌 것(아이콘 버튼·숨은 것)일 수 있으므로 **보고만** 하고
     판정하지 않는다 — 이 하네스의 첫 판에서 무엇이 섞이는지 먼저 본다.
     판정으로 올리는 것은 사람이 한 번 읽은 뒤다. */

  return fail;
}

/**
 * ★★ 고정 시간으로 기다리면 **재는 날마다 값이 달라진다** — 이 파일 머리가
 *   경고해 둔 바로 그것을 첫 판이 저질렀다. 1200ms 에서 Main 은 표가 **3개**,
 *   6000ms 에서 **6개**였고, 표 여섯일 때만 나오는 배치를 어떤 날은 보고 어떤
 *   날은 못 봤다(2026-10-28 실측).
 *
 *   그래서 시간이 아니라 **멈춤**을 기다린다: 보이는 요소 수가 두 번 연속
 *   같으면 앉은 것으로 본다. 끝내 안 멈추면 상한에서 끊고 그 사실을 돌려준다 —
 *   조용히 덜 그려진 화면을 재는 것보다 「못 앉았다」고 말하는 쪽이 낫다.
 */
async function settle(s, { cap = 25000, every = 400, floor = 1800, stable = 3 } = {}) {
  const count = async () =>
    s.evaluate('return document.querySelectorAll("*").length + ":" + document.querySelectorAll("table").length');
  let prev = null;
  let same = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < cap) {
    await new Promise((r) => setTimeout(r, every));
    const now = await count();
    same = now === prev ? same + 1 : 0;
    prev = now;
    /* ★★ 바닥 시간이 «없으면» 아직 가져오기도 시작 안 한 화면이 400·800ms 에 같아
       보여 「앉았다」가 된다 — 첫 판이 그렇게 /terminal 을 요소 4 로, creditdts 를
       1542 → 48 로 재고 초록을 냈다. 덜 그려진 화면을 재는 것은 **안 재는 것보다
       나쁘다**: 통과했다고 말하기 때문이다. 그래서 바닥 + 연속 일치 둘 다 건다. */
    if (same >= stable - 1 && Date.now() - t0 >= floor) return { settled: true, ms: Date.now() - t0 };
  }
  return { settled: false, ms: cap };
}

/**
 * 떠 있는 창은 **주소에 없다** — `labOpen`·`stratOpen`·`compareOpen` 같은 지역
 * 상태로 열린다(`?w=` 는 windowKey 가 아니라 행 id 였다). 그래서 이것들만은
 * 눌러서 연다. 누르는 것은 **화면에 보이는 글자**로 고른다 — 선택자는 CDS 의
 * 원자 클래스라 다음 빌드에 바뀌지만 버튼 글자는 캐논이 지키는 것이다.
 *
 * 못 열면 **조용히 지나가지 않는다**: 창이 안 열린 화면을 재고 「통과」라 적는
 * 것이 이 하네스에서 가장 비싼 거짓말이다.
 */
async function clickByText(s, want) {
  /* `css:` 로 시작하면 선택자로, 아니면 **보이는 글자**로 고른다.
     글자를 기본으로 두는 까닭: CDS 의 원자 클래스는 빌드마다 바뀌지만 버튼
     글자는 캐논이 지키는 것이다. 다만 글자가 자료에 따라 달라지는 자리
     (시뮬 케이스 머리·수급 행렬 칸)는 선택자 말고 길이 없다. */
  const hit = await s.evaluate(`return (() => {
    const want = ${JSON.stringify(want)};
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    let el = null;
    if (want.startsWith('css:')) {
      el = [...document.querySelectorAll(want.slice(4))].find(vis) ?? null;
    } else {
      el = [...document.querySelectorAll('button, [role="button"], a, [tabindex]:not([tabindex="-1"])')]
        .find((e) => {
          const t = (e.textContent || '').trim();
          const a = e.getAttribute('aria-label') || e.getAttribute('accessibilityLabel') || '';
          return (t.includes(want) || a.includes(want)) && vis(e);
        }) ?? null;
    }
    if (!el) return false;
    el.click();
    return true;
  })()`);
  return hit === true;
}

/**
 * ★ 상한을 20s → 35s 로 올렸다 (2026-10-28). 모드를 둘로 늘리자 표면을 70번
 *   드나들게 되고, dev 서버가 밀리면서 수급 화면 셋이 20s 안에 못 찼다 —
 *   다크 패스에서는 같은 화면이 멀쩡히 섰으니 **깨진 게 아니라 느린 것**이다.
 *   하네스가 「조용히 통과」 대신 실패로 말한 것은 설계대로지만, 흔들리는 가드는
 *   결국 꺼진다. 느린 것은 기다려 주고, 그래도 안 차면 그때 실패다.
 */
async function waitForFill(s, want, { cap = 35000, every = 400 } = {}) {
  if (!want) return true;
  const t0 = Date.now();
  while (Date.now() - t0 < cap) {
    const n = Number(await s.evaluate('return document.querySelectorAll("main *, body > div *").length'));
    if (n >= want * 0.8) return true;
    await new Promise((r) => setTimeout(r, every));
  }
  return false;
}

/**
 * 모드를 심고 **다시 들어간다.** 심기만 하고 안 돌아가면 첫 렌더의
 * 라이트를 재고 「다크 통과」라 적게 된다(`providers.tsx` 가 effect 에서 바꿈).
 */
async function applyMode(s, mode) {
  await s.evaluate(
    'return (() => { try { localStorage.setItem("sr-scheme", ' +
      JSON.stringify(mode) + '); return true; } catch { return false; } })()',
  );
}

async function measureOne(s, pathname, clicks = [], want = 0) {
  await s.send('Page.navigate', { url: BASE + pathname });
  const ready = await until(s, 'document.readyState === "complete" && document.body.children.length > 0');
  if (!ready) throw new Error(`화면이 안 떴다 — dev 서버가 도는지 본다: ${BASE}${pathname}`);
  let rest = await settle(s);
  const filled = await waitForFill(s, want);
  if (!filled) rest = await settle(s, { floor: 2500 });

  /**
   * ★★ 누를 것이 **아직 없을 수 있다.** 「다리 추가」·「추적」·「주체별 순위」는
   *   자료가 와야 서는 단추고, settle 직후에 누르면 없다고 나온다 — 첫 판에서
   *   창 넷이 그렇게 「단추 글자가 바뀌었나」로 떨어졌는데 글자는 멀쩡했고
   *   **아직 안 생긴 것**이었다(2026-10-28). 그래서 눌러 보고 없으면 기다렸다
   *   다시 본다. 끝내 없으면 그때 실패다.
   */
  const missed = [];
  for (const text of clicks) {
    let ok = false;
    const t0 = Date.now();
    while (!ok && Date.now() - t0 < 15000) {
      ok = await clickByText(s, text);
      if (!ok) await new Promise((r) => setTimeout(r, 700));
    }
    if (!ok) missed.push(text);
    rest = await settle(s, { floor: 900 });
  }
  const probe = readFileSync(path.resolve(import.meta.dirname, 'probe.js'), 'utf8');
  await s.evaluate(probe + '\nreturn 1;');
  const out = await s.evaluate('return globalThis.__sauronProbe();');
  return { ...out, settled: rest.settled, settleMs: rest.ms, missedClicks: missed };
}

async function main() {
  let tab;
  try {
    tab = await newTab(BASE + PATHS[0]);
  } catch {
    console.error(
      `\n크롬의 디버그 포트에 못 붙었다 (${PORT}).\n` +
        `  chrome --headless=new --remote-debugging-port=${PORT} --user-data-dir=%TEMP%\\sauron-cdp\n` +
        `로 띄운 뒤 다시 돌린다.\n`,
    );
    process.exit(2);
  }

  const s = await Session.open(tab.webSocketDebuggerUrl, tab.id);
  let failures = 0;
  try {
    await s.send('Runtime.enable');
    await s.send('Page.enable');
    /* ★ 창 크기를 못 박는다. 헤드리스의 기본 창에서는 치수가 0 으로 나오고,
       그보다 나쁜 것은 **재는 날마다 값이 달라지는** 것이다. */
    await s.send('Emulation.setDeviceMetricsOverride', {
      /* ★ 예열도 «재는 폭의 하나»로 한다. 여기서만 `Number(SAURON_W)` 를 쓰다가
         폭을 목록으로 주니 NaN 이 들어가 CDP 가 「int32 value expected」로 죽었다
         (2026-10-28). 값을 두 곳이 해석하면 둘이 갈린다 — 한 곳에서만 읽는다. */
      width: WIDTHS[0],
      height: Number(process.env.SAURON_H || 900),
      deviceScaleFactor: 1,
      mobile: false,
    });

    /**
     * ★★★ 예열 — **Next dev 는 라우트를 첫 요청 때 컴파일한다.**
     *   예열 없이 재면 첫 방문이 「컴파일 중」을 재고, 같은 화면이 실행마다
     *   다른 수를 낸다: `/terminal` 670 → **4**, `Lab·creditdts` 1542 → **48**,
     *   `Lab·발행` 322 → **29** (2026-10-28 실측). 더 나쁜 것은 그중 몇이
     *   **바닥(20)을 넘겨 조용히 초록**이 된다는 것이다 — 껍데기를 재고 통과라
     *   적는다. 그래서 한 바퀴 돌아 컴파일을 끝낸 뒤 «두 번째 바퀴»를 잰다.
     *   이것이 프로덕션 빌드를 재는 것과 dev 를 재는 것의 차이이고, 숨기면
     *   다음 사람이 「왜 어제랑 다르지」로 한나절을 쓴다.
     */
    process.stdout.write(`예열 ${PATHS.length}개 (Next dev 가 라우트마다 컴파일한다) `);
    const expect = new Map();
    for (const surface of PATHS) {
      await s.send('Page.navigate', { url: BASE + surface.url });
      await until(s, 'document.readyState === "complete"');
      await settle(s, { floor: 600, cap: 40000, stable: 2 });
      /* ★ 자료가 늦게 오는 화면은 컴파일이 끝나도 한동안 **껍데기**다
         (Portfolio 가 예열에서 48 로 잡혔다). 예열의 기대치 자체가 껍데기면
         본 측정도 껍데기를 통과시킨다 — 기대치는 «찬 뒤»에 잡아야 뜻이 있다. */
      await settle(s, { floor: 2500, cap: 20000, stable: 2 });
      /* ★★ 예열에서 본 요소 수를 **기대치**로 들고 간다.
         예열만으로는 모자랐다 — 같은 `?s=mean-reversion` 이 한 번은 2324,
         바로 다음엔 **48** 로 나왔다(2026-10-28). 자료를 기다리는 동안 DOM 이
         1.8초 넘게 안 움직이면 「앉았다」가 되고, 껍데기를 재고 초록이 된다.
         그래서 「몇 초 기다렸나」가 아니라 **「전에 본 만큼 찼나」**를 묻는다. */
      const n = await s.evaluate('return document.querySelectorAll("main *, body > div *").length');
      expect.set(surface.url, Math.max(expect.get(surface.url) ?? 0, Number(n) || 0));
      process.stdout.write('.');
    }
    console.log('\n');

    const spaced = new Set();
    const vendorEll = new Set();
    let selfTestOk = true;
    /** 닿지 않아 과녁에서 **제외한** 수 — 범위를 줄인 자리를 숨기지 않으려고 센다. */
    let unreach = 0;
    /** 같은 층에 덮인 것 — 게이트가 아니라 **눈으로 가릴 목록**이다. */
    const covered = new Set();

    /**
     * ★★★ 폭을 **여러 개** 잰다.
     *
     * 1600 에서만 재던 첫 판은 캐논이 아끼는 두 규칙을 사실상 못 봤다 —
     * **말줄임 금지**와 **글자 겹침**은 둘 다 «폭이 모자랄 때» 터지는 것이고,
     * 그 규칙들이 생긴 까닭 자체가 오너가 좁은 화면에서 본 것들이었다
     * (「국고, 줄 바꾸고 채」 · 「… 처럼 생략되는 것도 별로」).
     * 넓은 화면만 재고 「잘림 0」이라 적는 것은 **안 재고 통과**와 같다.
     */
    for (const W of WIDTHS) {
      await s.send('Emulation.setDeviceMetricsOverride', {
        width: W,
        height: Number(process.env.SAURON_H || 900),
        deviceScaleFactor: 1,
        mobile: false,
      });
      for (const MODE of MODES) {
        await applyMode(s, MODE);
        console.log(
          `\n━━ 폭 ${W} · ${MODE === 'dark' ? '다크' : '라이트'} · 표면 ${PATHS.length}개 ━━\n`,
        );

      for (const surface of PATHS) {
        const out = await measureOne(s, surface.url, surface.clicks ?? [], expect.get(surface.url) ?? 0);
        out.expected = expect.get(surface.url) ?? 0;
        out.sameWidthAsWarmup = W === WIDTHS[0];
        const fail = judge(out);
        for (const t of out.smallButSpaced ?? []) spaced.add(t);
        unreach += out.unreachableCount ?? 0;
        for (const t of out.coveredSameLayer ?? []) covered.add(`${surface.name}: ${t}`);
        for (const t of out.vendorEllipsis ?? []) vendorEll.add(t);
        if (Object.values(out.selfTest ?? {}).some((v) => Math.abs(v - 21) > 0.05)) selfTestOk = false;

        const mark = fail.length ? '✘' : '✔';
        const dir = out.directionMin != null ? `대비 ${out.directionMin}` : '방향색 없음';
        console.log(
          `${mark} ${surface.name.padEnd(20)} [w${out.innerWidth}/${out.scheme}] 요소 ${String(out.nodes).padStart(4)} · 표 ${out.tables} · ` +
            `컨트롤 ${JSON.stringify(out.controlHeights)} · ${dir}`,
        );
        for (const f of fail) console.error(`    ✘ ${f}`);
        failures += fail.length;
        }
      }
    }

    console.log(
      `\n하네스 자기검사: ${selfTestOk ? '통과 (흰↔검 = 21, color(srgb) 포함)' : '★실패 — 위 대비값을 믿지 말 것'}`,
    );
    if (vendorEll.size)
      console.log(
        `
ℹ 말줄임 선언 ${vendorEll.size}종 — 전부 CDS 가 생성한 CSS 이고 지금 실제로 잘리는 글자는 0 이다.
`
        + `  앱 소스 쪽은 guards/no-ellipsis.test.ts 가 막는다. ${[...vendorEll].join(' · ')}`,
      );
    if (spaced.size)
      console.log(`24px 미만이지만 §2.5.8 간격 예외로 통과: ${[...spaced].join(' · ')}`);
    /* ★ 닿지 않아서 **과녁에서 뺀** 수. 범위를 줄인 자리는 숨기지 않는다 —
       떠 있는 창이 뒤 페이지를 덮으면 수십이 나오고 그것이 정상이라는 사실을
       읽는 사람이 알아야 한다(`probe.js` 의 `reachInfo` 머리에 근거). */
    if (unreach)
      console.log(
        `ℹ 닿지 않아 과녁에서 뺀 것 ${unreach}건(전부 합쳐) — 떠 있는 창 뒤이거나 뷰포트 밖이다.`,
      );
    if (covered.size)
      console.log(
        `ℹ⬜ 같은 층에 덮여 안 잡히는 과녁 ${covered.size}종 — **눈으로 가릴 목록이고 아직 실패가 아니다**\n` +
          [...covered].map((c) => `  ${c}`).join('\n'),
      );
    console.log(
      failures
        ? `\n실패 ${failures}건`
        : `\n✔ 표면 ${PATHS.length}개 전부 — 잘림 0 · 겹침 0 · 과녁 0 · keep-all 살아 있음 · 대비 AA`,
    );
  } finally {
    /* ★ 닫는 순서를 지킨다. 세션을 닫고 곧바로 탭을 닫으면 libuv 가
       「!(handle->flags & UV_HANDLE_CLOSING)」로 죽는다(2026-10-28 실측) —
       실패를 보고해야 할 자리에서 **프로세스가 통째로 터져** 실패 내용이 사라진다. */
    try {
      await closeTab(tab.id);
    } catch {
      /* 탭이 이미 없으면 그만이다 */
    }
    s.close();
  }
  if (failures) process.exitCode = 1;
}

main().catch((e) => {
  console.error('\n' + e.message);
  process.exit(1);
});
