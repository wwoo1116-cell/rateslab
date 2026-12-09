/**
 * **화면 목록은 한 곳이다** [2026-12-08].
 *
 * 2026-12-08 까지 목록이 **둘**이었다: `measure.mjs` 의 `SURFACES`(35개 · 폭 셋 ·
 * 배색 둘)와 `viewport911.mjs` 의 `SCREENS`(8개 · 1920×911). 둘이 서로를 모르니
 * 양쪽에 구멍이 생겼고, 그 구멍이 **반대 방향**이었다:
 *
 *   · `measure.mjs` 는 Portfolio 를 주소로만 열어 **북 서브탭 넷**(RV·MR·
 *     Momentum·시뮬레이션)을 폭 셋·배색 둘 어디서도 안 봤다 — 주소에 없는 탭이라
 *     클릭이 필요한데 그 어휘가 없었다.
 *   · `viewport911.mjs` 는 1920×911 에서 **여덟 화면만** 봤다 — 백테스트 아홉
 *     종목군·Strategy 세입자 넷·Setting·`/chart`·`/scale`·`/terminal`·떠 있는
 *     창 여덟이 전부 그 자 밖이었다.
 *
 * 그래서 둘 다 초록이었고, 둘을 합쳐도 **전수**가 아니었다. 목록을 셋째 파일로
 * 또 만들면 같은 병이 세 번째가 되므로, 목록은 여기 하나만 두고 두 하네스가
 * **임포트**한다(캐논 §화면 문법 규칙 8 — 같은 것은 한 번만 만든다).
 *
 * ## 어휘
 *
 * 한 화면은 `{ name, url, clicks? }` 다. `clicks` 는 **순서대로** 수행하는
 * 도달 절차이고 넷 중 하나다:
 *
 *   `tab:라벨`    `[role="tab"]` 중 그 라벨 — 상단 내비에도 같은 낱말이 있어서
 *                 아무 button 이나 집으면 **딴 화면을 재고 PASS 를 적는다**
 *                 (2026-12-07 실측).
 *   `series:MA`   그 접두어로 시작하는 **꺼진** 계열 칸을 전부 켠다.
 *   `css:선택자`   글자가 자료에 따라 바뀌는 자리(시뮬 케이스 머리·수급 칸).
 *   그 밖의 글자   보이는 글자/`aria-label` 에 그 조각이 든 눌리는 것.
 *
 * 못 도달하면 **조용히 지나가지 않는다** — 창이 안 열린 화면을 재고 「통과」라
 * 적는 것이 이 하네스들에서 가장 비싼 거짓말이다.
 */

/**
 * ## 표면 목록 — 라우트가 아니라 «화면»을 센다
 *
 * 이 앱의 라우트는 넷뿐인데(`/`·`/chart`·`/scale`·`/terminal`) 실제로 사람이 보는
 * 화면은 그보다 훨씬 많다. 섹션이 **주소 하나에 산다** — `page.tsx` 가 적어 둔
 * 그대로 「ONE value in the URL, and the section is derived from it」(`?g=`),
 * 세입자는 `?lab=`·`?s=`. 그래서 클릭 없이 주소만으로 몰 수 있다.
 *
 * ⚠ 떠 있는 창은 대부분 주소에 없다 — 지역 상태로 열린다(`?w=` 는 windowKey 가
 *   아니라 **행 id**, 확대 차트였다). 그래서 `clicks` 로 연다.
 */
export const SURFACES = [
  { name: 'Main', url: '/?g=all' },
  /* ★Main 은 **MA 다섯을 다 켠 상태**도 잰다 [OWNER 2026-12-07]. 기본값(다 꺼짐)
     으로 재면 칸이 적어 넘치지 않고, 그 초록은 넘치는 화면을 증명하지 않는다 —
     2026-12-07 에 가로 구름이 바로 이 상태에서 나왔다. */
  { name: 'Main (MA 다섯 켬)', url: '/?g=all', clicks: ['series:MA'] },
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
  /* ── Portfolio 의 북 탭 다섯 ──────────────────────────────────────────────
     주소에 없다(`BookTabs` 의 지역 상태) — 그래서 `tab:` 으로 누른다. 주소만으로
     열면 언제나 첫 칸(Backtest)이라, 2026-12-08 까지 **넷을 폭 셋·배색 둘에서
     한 번도 안 봤다**. `?g=portfolio` 는 깃발과 무관하다(CLAUDE.md). */
  { name: 'Portfolio · Backtest', url: '/?g=portfolio', clicks: ['tab:Backtest'] },
  { name: 'Portfolio · RV', url: '/?g=portfolio', clicks: ['tab:RV'] },
  { name: 'Portfolio · MR', url: '/?g=portfolio', clicks: ['tab:MR'] },
  { name: 'Portfolio · Momentum', url: '/?g=portfolio', clicks: ['tab:Momentum'] },
  { name: 'Portfolio · 시뮬레이션', url: '/?g=portfolio', clicks: ['tab:시뮬레이션'] },
  /* `설명` — 장이 여덟이고 **왼쪽 차례가 장을 가른다**(주소에 없다). 첫 장만
     재면 일곱 장을 안 본 채로 초록이 나므로, 장마다 한 표면을 둔다.
     ★이 목록이 `guards/screen-inventory.test.ts` 와 대사된다 — 섹션을 더하면
      그 가드가 **먼저** 빨개져서 여기 더하게 만든다(설계된 순서다). */
  { name: '설명', url: '/?g=help' },
  { name: '설명 · 시장', url: '/?g=help', clicks: ['시장을 보는 화면'] },
  { name: '설명 · 넣어보기', url: '/?g=help', clicks: ['넣어 보는 화면'] },
  { name: '설명 · 재는 화면', url: '/?g=help', clicks: ['재는 화면'] },
  { name: '설명 · 지키는 화면', url: '/?g=help', clicks: ['지키는 화면'] },
  { name: '설명 · 값', url: '/?g=help', clicks: ['값을 정하는 화면'] },
  { name: '설명 · 창', url: '/?g=help', clicks: ['창'] },
  { name: '설명 · 한계', url: '/?g=help', clicks: ['이 설명서의 한계'] },
  { name: 'Setting', url: '/?g=setting' },
  /* Lab 은 **재되 고치지 않는다**(이 패스의 범위 밖). 목록에서 빼면 덮던 자가
     덮지 않게 되므로 — 범위를 좁히는 것과 자를 좁히는 것은 다른 일이다. */
  { name: 'Lab', url: '/?g=lab' },
  { name: 'Lab · 커브표면', url: '/?g=lab&lab=surface' },
  { name: 'Lab · 발행', url: '/?g=lab&lab=issuance' },
  { name: 'Lab · 모델', url: '/?g=lab&lab=model' },
  { name: 'Lab · IRS', url: '/?g=lab&lab=irs' },
  { name: 'Lab · creditdts', url: '/?g=lab&lab=creditdts' },
  /* 내비에 등록하지 않은 하네스 라우트 셋(`terminal/page.tsx` 머리 주석) —
     제품이 아니지만 **화면이고**, 오너가 이름으로 불렀다. */
  { name: '/chart', url: '/chart' },
  { name: '/scale', url: '/scale' },
  { name: '/terminal', url: '/terminal' },

  /* ── 표 안의 상태 — 주소에 없다 ───────────────────────────────────────────
     행 고르기는 **오른쪽 카드를 통째로 바꾼다**(놀고 있는 「IRS 커브」 면 →
     히어로+차트+52주 통계+「확대」 단추). 정렬은 `useState` 라 주소에 없다.
     둘 다 2026-12-08 까지 어느 자도 안 봤다. */
  { name: '아웃라이트 · 행 고름', url: '/?g=outright', clicks: ['css:tbody tr[data-sr-row]'] },
  { name: '아웃라이트 · 정렬', url: '/?g=outright', clicks: ['css:thead th.sr-num button'] },
  { name: '포워드 · 시작점 3M', url: '/?g=forward&fs=3M' },
  { name: '현금채권 · 종목군 KTB', url: '/?g=cashbond&ct=KTB' },
  { name: 'Strategy · credit-rv 전구간', url: '/?g=strategy&s=credit-rv&rw=all' },

  /* ── 메가 패널 — `PANELED` 셋 [ui/nav.ts] ────────────────────────────────
     ★★★ 패널은 **hover/focus** 로 열린다 — `el.click()` 로는 **안 열린다.**
     첫 판에서 `clicks: ['Backtest']` 로 적었더니 클릭은 성공하고 패널 대신
     **그 섹션으로 항해해 버렸고**, 자는 「도달했다」를 적었다. 독립 리뷰어가
     그림 셋을 보고 「패널이 아예 없다」고 짚어서 드러났다 — 내가 이 패스에서
     남의 조리법 셋을 두고 지적한 것과 **똑같은 거짓 초록**을 내가 새로 만든
     것이다. 그래서 `focus:` 를 따로 두고, 열렸는지는 `expectPanel` 로 본다. */
  { name: '메가 · Backtest', url: '/?g=all', clicks: ['focus:Backtest'], expectPanel: true },
  { name: '메가 · Strategy', url: '/?g=all', clicks: ['focus:Strategy'], expectPanel: true },
  { name: '메가 · Lab', url: '/?g=all', clicks: ['focus:Lab'], expectPanel: true },

  /* ── /terminal 의 네 면 + 겹치는 둘 ──────────────────────────────────────
     `?ta=` 가 면을 든다(`terminal/urlState.ts`). 바깥 하나만 재고 「터미널
     통과」라 적으면 셋을 안 본다 — Strategy 세입자에서 한 번 밟은 그 모양이다. */
  { name: '/terminal · timeline', url: '/terminal?ta=timeline' },
  { name: '/terminal · table', url: '/terminal?ta=table' },
  { name: '/terminal · chart', url: '/terminal?ta=chart' },
  { name: '/terminal · 단축키', url: '/terminal', clicks: ['단축키'] },
  { name: '/terminal · 찾기', url: '/terminal', clicks: ['찾기'] },

  /* ── /scale 의 두 변주 (주소 키 둘) ─────────────────────────────────────── */
  { name: '/scale · n=1000', url: '/scale?n=1000' },
  { name: '/scale · dense', url: '/scale?d=dense' },

  /* ── 떠 있는 창 ─────────────────────────────────────────────────────────
     주소에 없으므로(위 ⚠) 여는 단추의 **글자**로 연다. 못 열면 실패로 센다.
     셋은 **주소로 열린다** — `useUrlState` 는 키가 있으면 「켜짐」이라 `=1` 로 족하다. */
  { name: '창 · 포워드 표', url: '/?g=forward&fm=1', expectWindow: true },
  { name: '창 · 백테스트', url: '/?g=outright&bt=1', expectWindow: true },
  { name: '창 · 확대 차트', url: '/?g=outright', clicks: ['css:tbody tr[data-sr-row]', '확대'], expectWindow: true },
  { name: '창 · 수급 재보기', url: '/?g=strategy&s=flow', clicks: ['이 칸 재보기'], expectWindow: true },
  { name: '창 · 수급 순위', url: '/?g=strategy&s=flow', clicks: ['주체별 순위'], expectWindow: true },
  /* 칸을 먼저 골라야 「이 칸 자세히」가 선다 — 고르면 자료를 받아 오고,
     그 자료가 와야 단추가 생긴다. 두 단계인 까닭이 그것이다. */
  { name: '창 · 수급 칸', url: '/?g=strategy&s=flow', clicks: ['css:table td button', '이 칸 자세히'], expectWindow: true },
  { name: '창 · 전략 실험', url: '/?g=strategy&s=mean-reversion', clicks: ['전략 실험 창 열기'], expectWindow: true },
  /* BSS 합계 행(`isBook`)을 먼저 골라야 「통합 장부」가 선다. */
  { name: '창 · MR 통합장부', url: '/?g=strategy&s=mean-reversion', clicks: ['css:tr.sr-mr-book', '통합 장부'], expectWindow: true },
  { name: '창 · RV 이력단면', url: '/?g=strategy&s=credit-rv', clicks: ['css:.sr-rv-linkbtn'], expectWindow: true },
  { name: '창 · RV 상세분석', url: '/?g=strategy&s=credit-rv', clicks: ['상세 분석'], expectWindow: true },
  /* ★`?sim=1` **만으로는 안 열린다** — 그 키는 `open` 만 들고, 창은 지역 상태
     `runs` 도 요구한다(네 케이스를 실제로 돌려야 생긴다). 종전 조리법
     `css:.sr-simcard-head` 는 **접히는 카드 머리**라 창과 무관했다. */
  { name: '창 · 시뮬 결과', url: '/?g=sim', clicks: ['시뮬레이션 실행'], expectWindow: true },
];

/**
 * ## 못 닿는 화면 — **숨기지 않고 적는다**
 *
 * 2026-12-08 실측. 목록에서 조용히 빼면 다음 사람이 「전수」라고 읽는다.
 *
 * · `papertrace` — `pm/TraceWindow.tsx` 가 등록하지만 **그 파일을 그리는 화면이
 *   없다**. 유일한 임포트자였던 `pm/PortfolioPage.tsx` 가 2026-12-09(D5)에
 *   지워져서 이제 **고아**다.
 *   `paperadd` 는 그 삭제와 함께 **이 지도에서도 내려갔다** — 등록하는 자리가
 *   없는 열쇠를 남기면 `guards/screen-inventory` 의 `stale` 단언이 빨개진다.
 *   ⇒ 종전 목록의 `창 · 포트 다리추가`·`창 · 포트 추적` 둘은 **죽은 조리법**이라
 *      걷었다. 하네스는 그 둘을 「열지 못한 창」으로 **정직하게 빨강**을 내고
 *      있었다 — 즉 이 리포의 `npm run measure` 는 출하 커밋에서 빨강이었다.
 * · `rvpick`(후보 비교) — 「담기」가 `Select` 선택 **더하기** 잔존 숫자 입력까지
 *   돼야 풀린다(`canAdd`). 항해+클릭만으로는 못 닿는다. 종전 목록의
 *   `창 · RV 후보` 는 **비활성 단추**를 눌러 놓고 성공으로 적고 있었다 —
 *   창 없는 화면을 재고 초록. 그래서 닿을 수 있는 `rv`·`rvlanes` 둘로 바꿨다.
 *   폼 입력을 하는 다리를 붙이면 되살릴 수 있다.
 * · Flow 의 `fut3`·`fut10`·`issue` 면 — `FACES_SHOWN = ['cash']` 이라 면
 *   선택기가 아예 안 선다.
 * · `SIM_READY === false` 의 네 탭 Portfolio · `NOT_BUILT` 의 「아직 없음」 면 —
 *   둘 다 상수가 굳어 있어 소스를 고쳐야만 난다.
 * · 기다림·실패 면(`ui/DataState`) 약 스무 자리 — 백엔드를 **세워야** 난다.
 *   이 PC 의 :8200 은 다른 작업이 같이 쓰므로 이 패스에서는 안 껐다.
 * · `ErrorBoundary` 열두 자리 — 렌더가 던져야 난다.
 */

/**
 * 떠 있는 창 **열넷**이 각각 어느 표면에서 열리나 — `null` 은 「지금 못 닿는다」.
 *
 * 이 지도가 **글자가 아니라 자료**인 까닭: 산문으로 적으면 창이 하나 늘어도
 * 아무것도 빨개지지 않는다. `guards/screen-inventory.test.ts` 가
 *   ① `src` 의 `windowKey=` 집합과 이 지도의 열쇠가 **똑같은지**,
 *   ② `null` 이 아닌 값이 위 `SURFACES` 에 **정말 있는 이름인지**
 * 를 잰다. 창을 새로 만들면 ①이 먼저 빨개져서 이 지도를 고치게 만든다.
 */
export const WINDOWS = {
  matrix: '창 · 포워드 표',
  chart: '창 · 확대 차트',
  backtest: '창 · 백테스트',
  'flow-cell': '창 · 수급 칸',
  'flow-lab': '창 · 수급 재보기',
  'flow-rank': '창 · 수급 순위',
  mrbook: '창 · MR 통합장부',
  mrstrategy: '창 · 전략 실험',
  rv: '창 · RV 이력단면',
  rvlanes: '창 · RV 상세분석',
  simulation: '창 · 시뮬 결과',
  /* 아래 셋은 위 「못 닿는 화면」 절에 까닭이 적혀 있다. */
  rvpick: null,
  /* ⬜`paperadd` 가 내려갔다 [D5 2026-12-09] — 등록하던 `pm/PortfolioPage.tsx` 가
     지워졌다. `papertrace` 는 `pm/TraceWindow.tsx` 가 아직 등록하므로 남는다
     (그 파일은 이제 **고아**다 — 아무 화면도 안 그린다. 보고에 올렸다). */
  papertrace: null,
};

/**
 * ★★★ **개발 서버의 배지를 숨긴다** [2026-12-08].
 *
 * `next dev` 는 화면 왼쪽 아래에 동그란 오버레이 단추(`nextjs-portal`)를 띄운다.
 * 제품에는 **없는 것**인데 우리 자와 그림에는 들어온다:
 *   · 독립 리뷰어 **둘이** 그걸 보고 「아바타가 티커 첫 칸을 덮는다」를
 *     **모든 화면에 대해** 결함으로 올렸다. `src` 에는 아바타도 티커도 없다.
 *   · 바닥 왼쪽에 고정된 상자라 가림·겹침 잣대의 입력이기도 하다.
 *
 * 그래서 재기 전·찍기 전에 끈다. 끄는 것이지 **고치는 것이 아니다** — 제품의
 * 결함이 아니라 자의 오염이었다.
 */
export const HIDE_DEV_BADGE = `
for (const sel of ['nextjs-portal', '[data-nextjs-toast]', '#__next-build-watcher']) {
  for (const el of document.querySelectorAll(sel)) el.remove();
}
return true;
`;

/**
 * **열린 도움 패널을 닫는다** — 재기 전·찍기 전 [2026-12-09].
 *
 * 카드마다 선 도움 단추(`ui/CardHelp`)는 CDS `PopoverPanel` 을 열고, 열린 동안
 * 창 전체를 덮는 `role="dialog" aria-modal="true"` 상자가 선다(그 부품의 머리
 * 주석에 소스 줄이 적혀 있다). 그 상자가 떠 있으면:
 *   ① `clickOne` 이 글자를 눌러도 덮개가 먼저 받아 **도달이 실패**하고,
 *   ② `OCCLUSION` 이 `elementFromPoint` 로 묻는 모든 점이 그 덮개를 집어
 *      **화면 전체가 가려졌다**고 적는다.
 * 둘 다 제품의 결함이 아니라 **자가 제 손으로 만든 상태**다.
 *
 * ★`[role="dialog"]` 만 보고 닫으면 안 된다 — 떠 있는 창(`ui/window/`)도 그
 *  역할을 쓴다. 그래서 **우리 표식**(`[data-sr-cardhelp]`)이 든 것만 닫는다.
 *  닫는 방법은 사람이 하는 그것과 같다: 덮개를 누른다(= 바깥 누름).
 */
export const CLOSE_HELP = `
let n = 0;
for (const el of document.querySelectorAll('[data-sr-cardhelp]')) {
  const d = el.closest('[role="dialog"]');
  if (d) { d.click(); n += 1; }
}
return n;
`;

/* ── 도달 절차를 브라우저 안에서 수행하는 글자들 ───────────────────────────── */

/** `[role="tab"]` 중 그 라벨. 상단 내비의 같은 낱말을 집지 않는다. */
export const clickTab = (label) => `
const t = ${JSON.stringify(label)};
const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
if (tabs.length === 0) return 'NO_TABLIST';
const hit = tabs.find((e) => (e.textContent || '').trim() === t)
         || tabs.find((e) => (e.textContent || '').trim().includes(t));
if (!hit) return 'NOT_FOUND';
hit.click();
return 'OK';
`;

/** 이름이 `want` 로 시작하는 **꺼진** 계열 칸을 전부 켠다. 켠 수를 돌려준다.
 *  칸의 `aria-label` 이 「MA5 켜기」/「MA5 끄기」라 그 꼬리가 상태를 말한다.
 *  ★이미 켜져 있을 수 있다 — 크롬 프로필이 토글 상태를 기억한다. 그때
 *  「재지 못했다」로 적으면 멀쩡한 화면을 빨강으로 보고한다(2026-12-07 실측). */
export const turnOnSeries = (want) => `
const want = ${JSON.stringify(want)};
const off = Array.from(document.querySelectorAll('button[aria-label$="켜기"]'))
  .filter((b) => (b.getAttribute('aria-label') || '').startsWith(want));
const on = Array.from(document.querySelectorAll('button[aria-label$="끄기"]'))
  .filter((b) => (b.getAttribute('aria-label') || '').startsWith(want));
off.forEach((b) => b.click());
return off.length + on.length;
`;

/** 상단 내비 항목에 **초점을 준다** — 메가 패널은 `onFocus` 로 열린다.
 *  누르면 패널이 아니라 그 섹션으로 **항해해 버린다**(실측 2026-12-08). */
export const focusOne = (label) => `
const want = ${JSON.stringify(label)};
const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
const el = [...document.querySelectorAll('button, [role="button"], a, [tabindex]:not([tabindex="-1"])')]
  .find((e) => (e.textContent || '').trim() === want && vis(e));
if (!el) return 'NOT_FOUND';
el.focus();
/* ★ el.focus() 만으로는 **탭이 활성이 아닐 때** focus 이벤트가 안 난다.
   measure.mjs 는 탭 하나를 재활용하며 Page.navigate 로 옮겨 다니고,
   viewport911.mjs 는 표면마다 새 탭을 열어서 **같은 조리법이 한쪽에서만 통했다**
   (실측 2026-12-08: 911 자는 패널을 열고 measure 자는 못 열었다).
   패널은 hover 로도 열리므로(ui/TopNav.tsx) 둘 다 손으로 썴 준다.
   ⚠이 블록은 템플릿 문자열이라 주석에 백틱을 쓰면 거기서 끝난다. */
for (const type of ['focusin', 'pointerenter', 'mouseenter', 'mouseover']) {
  el.dispatchEvent(new Event(type, { bubbles: type === 'focusin' || type === 'mouseover' }));
}
return 'OK';
`;
/** 보이는 글자 또는 선택자로 하나를 누른다.
 *  글자를 기본으로 두는 까닭: CDS 의 원자 클래스는 빌드마다 바뀌지만 버튼
 *  글자는 캐논이 지키는 것이다. */
export const clickOne = (want) => `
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
if (!el) return 'NOT_FOUND';
el.click();
return 'OK';
`;

/**
 * 한 화면의 `clicks` 를 순서대로 수행한다.
 *
 * ★ 누를 것이 **아직 없을 수 있다.** 「다리 추가」·「추적」·「주체별 순위」는
 *   자료가 와야 서는 단추고, 화면이 선 직후에 누르면 없다고 나온다 — 첫 판에서
 *   창 넷이 그렇게 「단추 글자가 바뀌었나」로 떨어졌는데 글자는 멀쩡했고
 *   **아직 안 생긴 것**이었다(2026-10-28). 그래서 눌러 보고 없으면 기다렸다
 *   다시 본다. 끝내 없으면 그때 실패다.
 *
 * 돌려주는 것: `{ ok, missed, turnedOn }`.
 */
export async function reach(s, clicks, sleep, { waitMs = 15000, settle = 2600, expectWindow = false, expectPanel = false } = {}) {
  const missed = [];
  let turnedOn = 0;
  for (const step of clicks ?? []) {
    let done = false;
    const t0 = Date.now();
    while (!done && Date.now() - t0 < waitMs) {
      if (step.startsWith('tab:')) {
        done = (await s.evaluate(clickTab(step.slice(4)))) === 'OK';
      } else if (step.startsWith('series:')) {
        const n = Number(await s.evaluate(turnOnSeries(step.slice(7))));
        if (n > 0) { turnedOn += n; done = true; }
      } else if (step.startsWith('focus:')) {
        done = (await s.evaluate(focusOne(step.slice(6)))) === 'OK';
      } else {
        done = (await s.evaluate(clickOne(step))) === 'OK';
      }
      if (!done) await sleep(700);
    }
    if (!done) missed.push(step);
    await sleep(settle);
  }

  /**
   * ★★★ **누른 것과 열린 것은 다른 일이다** [2026-12-08].
   *
   * 종전에는 「단추를 찾아서 눌렀다」까지만 보고 성공으로 적었다. 그래서 세 조리법이
   * 창 없는 화면을 재고 초록을 냈다(실측):
   *   · `창 · RV 후보` — 「담기」는 `Select` 선택 + 잔존 입력이 돼야 풀리는데,
   *     **비활성 단추**를 눌러도 `el.click()` 은 조용히 아무 일도 안 한다.
   *   · `창 · 시뮬 결과` — `css:.sr-simcard-head` 는 **접히는 카드 머리**라
   *     창과 아무 상관이 없었다.
   *   · `창 · 포트 다리추가`·`창 · 포트 추적` — 그 창을 안는 `PortfolioPage` 가
   *     2026-12-07 이후 **아무 라우트에도 안 걸려 있다**(이쪽은 글자를 못 찾아
   *     정직하게 빨강이었다).
   *
   * 그래서 창을 연다고 적은 표면은 **창이 DOM 에 있는지**로 판정한다.
   * `FloatingWindow` 는 `.sr-window`(role=dialog)를 세운다 — 어느 창인지까지는
   * 구별하지 않는다(그 표시가 DOM 에 없다). 「하나라도 열렸나」만으로 위 셋이
   * 전부 걸린다.
   */
  if (expectWindow) {
    let open = false;
    const t0 = Date.now();
    while (!open && Date.now() - t0 < 10000) {
      open = (await s.evaluate('return !!document.querySelector(".sr-window")')) === true;
      if (!open) await sleep(600);
    }
    if (!open) missed.push('창이 안 열렸다(.sr-window 없음)');
  }

  /* 패널이 **정말 열렸나** — `.sr-mega`. 초점만 주고 넘어가면 패널 없는
     화면을 재고 통과를 적는다(창의 `.sr-window` 와 같은 규율). */
  if (expectPanel) {
    let open = false;
    const t0 = Date.now();
    while (!open && Date.now() - t0 < 8000) {
      open = (await s.evaluate('return !!document.querySelector(".sr-mega")')) === true;
      if (!open) await sleep(500);
    }
    if (!open) missed.push('메가 패널이 안 열렸다(.sr-mega 없음)');
  }

  return { ok: missed.length === 0, missed, turnedOn };
}
