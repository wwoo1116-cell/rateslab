/**
 * **한눈에 읽히나 — 결함 셋을 재는 프로브** [OWNER 2026-12-09].
 *
 * 오너가 1920×911 에서 결함으로 선언한 셋:
 *   ① 카드 안의 스크롤 통   ② 겹친 스크롤바   ③ 내용이 창을 가로로 넘어감
 *
 * ## 왜 **함수**인가 — 템플릿 문자열은 시험할 수 없다
 *
 * `viewport911.mjs` 의 기존 프로브 다섯은 전부 `String.raw` 템플릿이고, 그래서
 * **심은 결함으로 자를 시험한 적이 없다**. 그 파일 주석이 이미 그 대가를 두 번
 * 적어 두었다 — 거짓 초록(빨강 62 를 찍고 exit 0)과 거짓 빨강(가까운 조상만 보기).
 * 자가 틀렸는지 묻는 길이 «눈» 하나였다는 뜻이다.
 *
 * 여기서는 함수로 두고 `fn.toString()` 으로 주입한다. 같은 코드가
 * `guards/ruler-glance.test.ts` 안의 jsdom 에서도 돈다 — **심은 결함은 잡히고
 * 깨끗한 꼴은 안 잡히는지**를 두 방향으로 못박는다.
 *
 * ⚠이 파일의 함수는 **브라우저 안에서 혼자 선다**. 바깥 스코프의 아무것도
 *  참조하지 못한다(`toString()` 으로 건너가므로 클로저가 없다). 상수도 함수
 *  안에 둔다.
 *
 * ## 이 자는 기존 잣대를 **한 글자도 안 고친다**
 *
 * 문턱(`MIN_BOTTOM_MARGIN=8`)·면제 목록·`process.exit(bad?1:0)` 전부 그대로다.
 * 더하는 것만 한다 — 오너 지시: 「이것은 가드를 **강하게** 만드는 일이고
 * 약하게 만드는 일이 아니다」.
 */

/**
 * @typedef {{el: string, where: 'inside'|'wraps', overY: number, overX: number,
 *            clientH: number, clientW: number}} CardScrollRow
 * @typedef {{inner: string, outer: string}} NestedScrollRow
 * @typedef {{el: string, right: number, left: number, innerW: number,
 *            over: number, txt: string}} ViewportXRow
 * @typedef {{cardScroll: CardScrollRow[], nestedScroll: NestedScrollRow[],
 *            viewportX: ViewportXRow[]}} GlanceFindings
 */

/**
 * 결함 셋을 한 번에 센다. 브라우저 안에서 도는 **순수 함수**.
 *
 * @returns {GlanceFindings}
 */
export function glanceProbe() {
  /* 카드로 세는 것 — 이 리포에서 「카드」라 불리는 껍데기 전부.
     `.sr-card`(앱 공용 93곳) · `.sr-simcard`(설정 카드) · `.sr-term-col`
     (/terminal 의 패널 — `--sr-term-panel` 은 **색 변수**이고 클래스가 아니다.
     독립 리뷰가 그 혼동을 짚었다) · `[data-sr-card]`(인라인 배경으로 카드를
     그리는 자리의 표식). */
  const CARD_SEL = '.sr-card, .sr-simcard, .sr-term-col, [data-sr-card]';

  const label = (e) => {
    const cls = typeof e.className === 'string' && e.className ? e.className : '';
    const al = (e.getAttribute && e.getAttribute('aria-label')) || '';
    return e.tagName.toLowerCase()
      + (cls ? '.' + cls.trim().split(/\s+/).slice(0, 2).join('.') : '')
      + (al ? '[' + al.slice(0, 24) + ']' : '');
  };

  /* 면제는 **둘뿐**이고 기존 잣대와 같은 둘이다(새 면제를 만들지 않는다):
     스크린리더 전용 상자는 일부러 1px 로 잘려 있고, lightweight-charts 의 내부
     캔버스 상자는 장치 픽셀로 잡혀 남의 집 구조다. */
  const exempt = (e) => !!(e.closest
    && (e.closest('.sr-a11y-only') || e.closest('.tv-lightweight-charts')));

  const shown = (e) => {
    const cs = getComputedStyle(e);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
  };

  const scrollable = (e) => {
    const cs = getComputedStyle(e);
    const canY = cs.overflowY === 'auto' || cs.overflowY === 'scroll';
    const canX = cs.overflowX === 'auto' || cs.overflowX === 'scroll';
    const overY = e.scrollHeight - e.clientHeight;
    const overX = e.scrollWidth - e.clientWidth;
    /* **구를 수 있는 것**과 **정말 구르는 것**은 다르다. `overflow: auto` 지만
       내용이 안 넘치면 스크롤바도 안 서고 숨는 글자도 없다 — 그건 결함이 아니다.
       (이 구별이 없으면 앱의 거의 모든 통이 빨개져 자가 쓸모없어진다.) */
    if (canY && overY > 1 && e.clientHeight > 0) return { overY, overX: 0 };
    if (canX && overX > 1 && e.clientWidth > 0) return { overY: 0, overX };
    return null;
  };

  /** @type {GlanceFindings} */
  const out = { cardScroll: [], nestedScroll: [], viewportX: [] };
  const all = Array.from(document.querySelectorAll('*'));

  /* ── ①·② 스크롤 통 ───────────────────────────────────────────────────── */
  const scrollers = [];
  for (const e of all) {
    if (exempt(e) || !shown(e)) continue;
    const s = scrollable(e);
    if (s) scrollers.push({ e, ...s });
  }

  for (const { e, overY, overX } of scrollers) {
    /* 카드 **안**인가(자기 자신이 카드인 경우 포함), 아니면 카드를 **담고**
       있는가. 둘 다 결함이지만 고치는 자리가 달라서 `where` 로 가른다:
         inside — 카드가 제 내용을 다 못 담았다(카드를 키우거나 내용을 줄인다)
         wraps  — 카드 묶음이 통 안에서 구른다(격자 높이를 다시 나눈다)
       오너가 올린 시뮬레이션 설정 열이 `wraps` 쪽이다("입력 패널이 안에서
       굴러 위쪽 라벨이 잘린다") — 그 통은 카드가 아니라 카드들의 열이다. */
    const inside = !!(e.closest && e.closest(CARD_SEL));
    const wraps = !inside && !!(e.querySelector && e.querySelector(CARD_SEL));
    if (!inside && !wraps) continue;
    out.cardScroll.push({
      el: label(e), where: inside ? 'inside' : 'wraps',
      overY, overX, clientH: e.clientHeight, clientW: e.clientWidth,
    });
  }

  for (const { e } of scrollers) {
    for (let p = e.parentElement; p; p = p.parentElement) {
      if (exempt(p)) break;
      if (scrollers.some((s) => s.e === p)) {
        out.nestedScroll.push({ inner: label(e), outer: label(p) });
        break;   // 가장 가까운 조상 하나만 적는다 — 셋이 겹치면 두 줄이 아니라 한 줄
      }
    }
  }

  /* ── ③ 창 밖으로 나간 내용 ────────────────────────────────────────────── */
  /* 기존 「창 스크롤(가로)」과 **다른 물음**이다. 바깥이 `overflow-x: hidden`
     이면 문서는 안 커지므로 그 잣대는 0 을 적는데, 안쪽 글자는 창 오른쪽으로
     조용히 나가 **안 보인다**(오너 실측: 시뮬레이션 차트 카드의 4Y 뒤 테너).

     ★가로로 **구르는** 조상 안에 있는 것은 여기서 세지 않는다 — 그건 이미
      기존 「패널 가로구름」이 적는 빨강이고, 한 결함을 두 줄로 세면 수가
      거짓말을 한다. */
  const inScrollableX = (e) => {
    for (let p = e.parentElement; p; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll')
          && p.scrollWidth - p.clientWidth > 1) return true;
    }
    return false;
  };

  const W = innerWidth;
  for (const e of all) {
    if (exempt(e) || !shown(e)) continue;
    /* 잎 글자와 카드만 본다. 중간 상자는 제 글자가 없고, 그것까지 세면 한
       글자가 조상 수만큼 세어진다. */
    const isCard = e.matches && e.matches(CARD_SEL);
    const isLeafText = e.children.length === 0 && (e.textContent || '').trim() !== '';
    if (!isCard && !isLeafText) continue;
    const r = e.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const over = Math.round(Math.max(r.right - W, -r.left));
    if (over <= 1) continue;
    if (inScrollableX(e)) continue;
    out.viewportX.push({
      el: label(e), right: Math.round(r.right), left: Math.round(r.left),
      innerW: W, over, txt: (e.textContent || '').trim().slice(0, 24),
    });
  }

  /* 보고 상한을 두지 않는다 — 자가 제 찾은 것을 숨기지 않는다
     [OWNER 2026-12-09 D7]. 판정에는 영향이 없고 **보이게** 하는 일이다. */
  return out;
}
