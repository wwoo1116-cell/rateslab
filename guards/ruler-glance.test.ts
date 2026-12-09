/**
 * **자를 시험한다** — 심은 결함은 잡히고, 깨끗한 꼴은 안 잡히는가
 * [OWNER 2026-12-09 — 「자에 이것을 더하고, **양쪽 방향으로** 심은 증거를 둬라.
 * 이것은 가드를 강하게 만드는 일이고 약하게 만드는 일이 아니다」].
 *
 * `measure/probes/glance.mjs` 가 재는 결함 셋:
 *   ① 카드 안(또는 카드를 담은) 스크롤 통
 *   ② 겹친 스크롤바
 *   ③ 내용이 창을 가로로 넘어감
 *
 * ## 왜 이 시험이 있어야 하나
 *
 * 이 리포의 자는 **두 방향으로 틀린 적이 있다**(`viewport911.mjs` 의 머리 주석):
 *   거짓 초록 — 빨강 62 를 찍고 `exit 0` 을 냈다. 그 위의 모든 초록이 거짓이었다.
 *   거짓 빨강 — 가까운 조상 하나만 봐서 겹친 통에서 멀쩡한 글자를 결함으로 셌다.
 * 둘 다 **자를 시험하지 않았기 때문**에 오래 살았다. 프로브가 템플릿 문자열이라
 * 시험할 길이 아예 없었다 — 그래서 함수로 꺼냈고, 이 파일이 그 함수를 잡는다.
 *
 * ## jsdom 은 배치를 안 한다 — 그래서 **심는다**
 *
 * `getBoundingClientRect` 는 0 을, `scrollHeight`/`clientHeight` 도 0 을 돌려준다.
 * 프로브가 읽는 것은 **표준 DOM 속성 다섯**뿐이므로(`overflowX/Y` · `scrollHeight`
 * · `clientHeight` · `scrollWidth` · `clientWidth` · `getBoundingClientRect`),
 * 그 다섯을 심는 것은 가짜 통과가 아니라 **배치를 손으로 적는 것**이다.
 * 「브라우저에서 정말 그 수가 나오나」는 하네스가 산 화면에서 재는 일이고, 여기
 * 물음은 **그 수가 주어졌을 때 자가 옳게 판정하나**다. 둘은 다른 물음이다.
 */

import { beforeEach, describe, expect, it } from 'vitest';

import { glanceProbe } from '../measure/probes/glance.mjs';

/** 상자의 배치를 심는다. 안 주면 그 축은 안 넘치는 것으로 둔다. */
function lay(
  el: Element,
  box: { scrollH?: number; clientH?: number; scrollW?: number; clientW?: number;
         left?: number; right?: number; top?: number; bottom?: number },
) {
  const d = (k: string, v: number) =>
    Object.defineProperty(el, k, { value: v, configurable: true });
  d('scrollHeight', box.scrollH ?? box.clientH ?? 0);
  d('clientHeight', box.clientH ?? 0);
  d('scrollWidth', box.scrollW ?? box.clientW ?? 0);
  d('clientWidth', box.clientW ?? 0);
  const left = box.left ?? 0;
  const right = box.right ?? left + (box.clientW ?? 100);
  const top = box.top ?? 0;
  const bottom = box.bottom ?? top + (box.clientH ?? 20);
  Object.defineProperty(el, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({
      x: left, y: top, left, right, top, bottom,
      width: right - left, height: bottom - top,
      toJSON() { return this; },
    }),
  });
}

const q = (sel: string) => {
  const el = document.querySelector(sel);
  if (!el) throw new Error(`심은 DOM 에 ${sel} 이 없다 — 시험이 자기 전제를 잃었다`);
  return el;
};

beforeEach(() => {
  /* 창은 **1920×911** — 오너의 실제 창이고 캐논 §하네스의 그 자다. */
  Object.defineProperty(window, 'innerWidth', { value: 1920, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 911, configurable: true });
  document.body.innerHTML = '';
});

/* ══════════════════════════════════════════════════════════════════════════
 * 심은 결함은 **잡힌다**
 * ════════════════════════════════════════════════════════════════════════ */

describe('심은 결함을 잡는다', () => {
  it('① 카드 **안**의 스크롤 통', () => {
    document.body.innerHTML =
      '<div class="sr-card" id="card">'
      + '<div id="box" style="overflow-y: auto">긴 표</div>'
      + '</div>';
    lay(q('#card'), { clientH: 300, clientW: 800 });
    /* 569px 칸에 973px 내용 — `Strategy · 평균회귀` 에서 실제로 잰 수 그대로. */
    lay(q('#box'), { clientH: 569, scrollH: 973, clientW: 800 });

    const out = glanceProbe();
    expect(out.cardScroll.length).toBeGreaterThan(0);
    expect(out.cardScroll[0].where).toBe('inside');
    expect(out.cardScroll[0].overY).toBe(404);
  });

  it('① 카드들을 **담은** 스크롤 통 — 시뮬레이션 설정 열의 그 꼴', () => {
    /* 오너 지적: 「입력 패널이 안에서 굴러 위쪽 라벨이 잘린다」. 그 통은 카드가
       아니라 **카드들의 열**이라, 「카드 안」만 보는 자는 이것을 못 본다. */
    document.body.innerHTML =
      '<div id="col" style="overflow-y: auto">'
      + '<div class="sr-simcard">기간</div><div class="sr-simcard">목표 금리</div>'
      + '</div>';
    lay(q('#col'), { clientH: 700, scrollH: 1240, clientW: 420 });

    const out = glanceProbe();
    expect(out.cardScroll.length).toBe(1);
    expect(out.cardScroll[0].where).toBe('wraps');
  });

  it('② 겹친 스크롤바 — 통 안의 통', () => {
    document.body.innerHTML =
      '<div class="sr-card">'
      + '<div id="outer" style="overflow-y: auto">'
      + '<div id="inner" style="overflow-y: auto">줄</div>'
      + '</div></div>';
    lay(q('.sr-card'), { clientH: 300, clientW: 600 });
    lay(q('#outer'), { clientH: 236, scrollH: 500, clientW: 600 });
    lay(q('#inner'), { clientH: 444, scrollH: 900, clientW: 600 });

    const out = glanceProbe();
    expect(out.nestedScroll.length).toBe(1);
    expect(out.nestedScroll[0].inner).toContain('div');
  });

  it('③ 글자가 창 오른쪽으로 나간다 — 바깥이 `hidden` 이라 문서는 안 커진다', () => {
    document.body.innerHTML =
      '<div id="clip" style="overflow-x: hidden">'
      + '<span id="t">7Y</span></div>';
    lay(q('#clip'), { clientH: 300, clientW: 1900, left: 0, right: 1900 });
    lay(q('#t'), { clientH: 20, clientW: 40, left: 1960, right: 2000 });

    const out = glanceProbe();
    expect(out.viewportX.length).toBe(1);
    expect(out.viewportX[0].txt).toBe('7Y');
    expect(out.viewportX[0].over).toBe(80);
  });

  it('③ 카드 자체가 창을 넘는다', () => {
    document.body.innerHTML = '<div class="sr-card" id="c">차트</div>';
    lay(q('#c'), { clientH: 400, clientW: 1200, left: 900, right: 2100 });

    const out = glanceProbe();
    expect(out.viewportX.some((r) => r.el.includes('sr-card'))).toBe(true);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * 깨끗한 꼴은 **안 잡힌다** — 거짓 빨강은 거짓 초록만큼 비싸다
 * ════════════════════════════════════════════════════════════════════════ */

describe('깨끗한 꼴을 안 잡는다', () => {
  it('카드 **밖**의 스크롤 통은 결함이 아니다 — 대사표의 그 통', () => {
    /* `.sr-recon-scroll` 은 떠 있는 창의 가로 통이고 카드를 담지도 카드 안에
       있지도 않다. 그것은 기존 「패널 가로구름」 잣대가 보는 자리이고, 여기서
       또 세면 한 결함이 두 줄이 된다. */
    document.body.innerHTML =
      '<div class="sr-recon-scroll" id="s" style="overflow-x: auto">표</div>';
    lay(q('#s'), { clientH: 300, clientW: 800, scrollW: 1966, left: 0, right: 800 });

    const out = glanceProbe();
    expect(out.cardScroll).toEqual([]);
    expect(out.nestedScroll).toEqual([]);
  });

  it('`overflow: auto` 지만 **안 넘치는** 통은 결함이 아니다', () => {
    /* 구를 수 있다는 것과 구른다는 것은 다르다. 이 구별이 없으면 앱의 거의 모든
       통이 빨개지고, 그러면 자가 아무 말도 못 하게 된다. */
    document.body.innerHTML =
      '<div class="sr-card"><div id="box" style="overflow-y: auto">짧다</div></div>';
    lay(q('.sr-card'), { clientH: 300, clientW: 600 });
    lay(q('#box'), { clientH: 260, scrollH: 260, clientW: 600 });

    const out = glanceProbe();
    expect(out.cardScroll).toEqual([]);
  });

  it('창 **안**의 글자는 결함이 아니다', () => {
    document.body.innerHTML = '<div class="sr-card" id="c"><span id="t">4Y</span></div>';
    lay(q('#c'), { clientH: 300, clientW: 900, left: 16, right: 916 });
    lay(q('#t'), { clientH: 20, clientW: 30, left: 1880, right: 1910 });

    const out = glanceProbe();
    expect(out.viewportX).toEqual([]);
  });

  it('가로로 **구르는** 조상 안의 넓은 내용은 여기서 안 센다', () => {
    /* 이미 기존 「패널 가로구름」이 적는 빨강이다 — 한 결함을 두 줄로 세면
       수가 거짓말을 한다. 그 빨강을 **없애는** 것이 아니라 중복을 없애는 것이다. */
    document.body.innerHTML =
      '<div id="s" style="overflow-x: auto"><span id="t">아주 넓은 표</span></div>';
    lay(q('#s'), { clientH: 300, clientW: 800, scrollW: 2400, left: 0, right: 800 });
    lay(q('#t'), { clientH: 20, clientW: 1600, left: 800, right: 2400 });

    const out = glanceProbe();
    expect(out.viewportX).toEqual([]);
  });

  it('스크린리더 전용 상자와 남의 차트 캔버스는 면제다 — 기존 잣대와 같은 둘', () => {
    document.body.innerHTML =
      '<div class="sr-card">'
      + '<div class="sr-a11y-only"><div id="a" style="overflow-y: auto">읽는 줄</div></div>'
      + '<div class="tv-lightweight-charts"><div id="b" style="overflow-y: auto">캔버스</div></div>'
      + '</div>';
    lay(q('.sr-card'), { clientH: 300, clientW: 600 });
    lay(q('#a'), { clientH: 1, scrollH: 400, clientW: 1, left: -9999, right: -9998 });
    lay(q('#b'), { clientH: 28, scrollH: 32, clientW: 28, left: 0, right: 28 });

    const out = glanceProbe();
    expect(out.cardScroll).toEqual([]);
    expect(out.viewportX).toEqual([]);
  });

  it('아무것도 없는 문서에서는 셋 다 0 이다', () => {
    const out = glanceProbe();
    expect(out).toEqual({ cardScroll: [], nestedScroll: [], viewportX: [] });
  });
});
