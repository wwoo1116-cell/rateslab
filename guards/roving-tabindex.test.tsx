import fs from 'node:fs';
import path from 'node:path';

import { ThemeProvider } from '@coinbase/cds-web';
import { defaultTheme } from '@coinbase/cds-web/themes/defaultTheme';
import { fireEvent, render } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { InstrumentTable } from '../src/table/InstrumentTable';
import type { Row } from '../src/table/rows';
import { stripComments } from './_source';

/**
 * ★**roving tabindex** — 긴 목록은 탭 정지 **한 칸**이다 [2026-10-19].
 *
 * ## 왜 이 파일이 필요한가
 *
 * 이 규칙은 CLAUDE.md 「키보드와 접근성」 규칙 1 이고, 터미널 레인이 2026-08-27 에
 * **실측으로** 세운 것이다(`terminal/apps/TableApp.tsx:34` — 「탭 348번이고, 가상
 * 스크롤이라 탭이 아직 그려지지 않은 행에는 닿지도 못한다 = 반쪽 키보드」).
 *
 * 그런데 그것을 재는 가드(`terminal-keyboard.test.ts:47`)의 `PLOT_APPS` 는
 * **`src/terminal/` 만** 들었다. 그래서 같은 결함이 **배운 원본인 제품 표**
 * (`src/table/InstrumentTable.tsx`)에 2026-10-19 까지 그대로 서 있었다 — 가드
 * 2,005판이 전부 초록인 채로. 범위가 좁은 가드는 **고친 자리만** 지킨다.
 *
 * 이 파일은 그 범위를 앱 전체로 넓힌다. 둘로 잰다: ①은 **동작**(진짜로 화살표가
 * 움직이나), ②는 **전수 등록**(새 파일이 조용히 빠져나가지 못하게).
 */

/** ★id 에 **escape 가 필요한 문자**를 일부러 넣는다. 화살표 이동은 id 로 선택자를
 *  조립하므로(`CSS.escape`), 전부 `R0` 같은 안전한 id 면 그 경로가 돌지 않은 채
 *  초록이 된다 — 실제로 2026-10-19 에 그 꼴로 한 번 속았다(`guards/setup.ts` 머리).
 *  제품 id(`IRC-1Y-3Y`)는 하이픈뿐이라 안전하지만, 그 방어가 **작동하는지**는
 *  여기서만 드러난다. */
const IDS = ['R0', 'R.1', 'R:2'];

const ROWS: Row[] = [0, 1, 2].map(
  (i) =>
    ({
      id: IDS[i],
      label: `R${i}`,
      group: 'spread',
      unit: 'bp',
      now: 1,
      changes: { d1: 1, mtd: 1, ytd: 1 },
      pct: 50,
      seriesId: IDS[i],
      rangeHigh: 2,
      rangeLow: 0,
      rangeAvg: 1,
      sortKey: [i + 1, i + 2],
      movePct: 0,
      key: true,
    }) as Row,
);

/* jsdom 에 레이아웃이 없어서 가상화가 0행을 그린다 — `hover-preview.test.tsx` 의
   그 스텁과 같은 것이고 까닭은 그 파일 머리에 적혀 있다. 아래 어느 단언도 픽셀을
   읽지 않는다. */
const SIZE = { offsetWidth: 900, offsetHeight: 600 };
const originals: Record<string, PropertyDescriptor | undefined> = {};
beforeAll(() => {
  for (const [prop, value] of Object.entries(SIZE)) {
    originals[prop] = Object.getOwnPropertyDescriptor(HTMLElement.prototype, prop);
    Object.defineProperty(HTMLElement.prototype, prop, { configurable: true, value });
  }
});
afterAll(() => {
  for (const [prop, desc] of Object.entries(originals)) {
    if (desc) Object.defineProperty(HTMLElement.prototype, prop, desc);
  }
});

function setup() {
  const onSelect = vi.fn();
  const { container } = render(
    <ThemeProvider theme={defaultTheme} activeColorScheme="light">
      <div style={{ overflowY: 'auto', height: 600 }}>
        <InstrumentTable rows={ROWS} onSelect={onSelect} onHover={() => undefined} />
      </div>
    </ThemeProvider>,
  );
  const trs = () => [...container.querySelectorAll<HTMLElement>('tr[data-sr-row]')];
  expect(trs().length, '행이 안 그려졌어요 — 동작이 아니라 하네스가 깨진 거예요').toBe(3);
  const host = container.querySelector<HTMLElement>('div[tabindex="-1"]')!;
  const stops = () => trs().filter((t) => t.getAttribute('tabindex') === '0');
  return { onSelect, container, trs, host, stops };
}

describe('① 동작 — 표는 탭 정지 한 칸이고 안에서는 화살표다', () => {
  it('탭 정지가 **정확히 하나**다 — 행마다 두면 표가 함정이 된다', () => {
    const { stops, trs } = setup();
    expect(stops().length).toBe(1);
    expect(stops()[0]).toBe(trs()[0]);
    /* 나머지는 `-1` 이다. 속성이 **없는** 것과는 다르다 — 없으면 `<tr>` 이
       프로그램 초점의 대상이 아니고, 그러면 아래 초점 이동이 안 된다. */
    for (const t of trs().slice(1)) expect(t.getAttribute('tabindex')).toBe('-1');
  });

  it('↓ 가 탭 정지와 **초점**을 같이 옮긴다', () => {
    const { host, trs, stops } = setup();
    fireEvent.keyDown(host, { key: 'ArrowDown' });
    expect(stops().length).toBe(1);
    expect(stops()[0]).toBe(trs()[1]);
    expect(document.activeElement).toBe(trs()[1]);
  });

  it('↑ 가 되돌리고, 양 끝에서는 **멈춘다**(한 바퀴 돌지 않는다)', () => {
    const { host, trs, stops } = setup();
    fireEvent.keyDown(host, { key: 'ArrowDown' });
    fireEvent.keyDown(host, { key: 'ArrowUp' });
    expect(stops()[0]).toBe(trs()[0]);
    /* 첫 줄에서 더 올라가도 마지막 줄로 넘어가지 않는다 — 넘어가면 「목록이
       끝났다」를 키보드로 알 길이 없다. */
    fireEvent.keyDown(host, { key: 'ArrowUp' });
    expect(stops()[0]).toBe(trs()[0]);
  });

  it('Home·End 가 양 끝으로 간다', () => {
    const { host, trs, stops } = setup();
    fireEvent.keyDown(host, { key: 'End' });
    expect(stops()[0]).toBe(trs()[2]);
    fireEvent.keyDown(host, { key: 'Home' });
    expect(stops()[0]).toBe(trs()[0]);
  });

  it('PageDown 이 열 줄 뛰되 **끝을 넘지 않는다**', () => {
    const { host, trs, stops } = setup();
    fireEvent.keyDown(host, { key: 'PageDown' });
    expect(stops()[0]).toBe(trs()[2]);
  });

  it('Enter 와 Space 가 고른다 — 이동과 고르기는 다른 키다', () => {
    const { host, onSelect, trs } = setup();
    fireEvent.keyDown(trs()[0], { key: 'Enter' });
    expect(onSelect.mock.calls.map((c) => c[0]?.id)).toEqual(['R0']);
    fireEvent.keyDown(host, { key: 'ArrowDown' });
    fireEvent.keyDown(trs()[1], { key: ' ' });
    expect(onSelect.mock.calls.map((c) => c[0]?.id)).toEqual(['R0', 'R.1']);
  });

  it('정렬 버튼 위에서는 화살표를 **안 먹는다** — 거기선 다음 컨트롤이다', () => {
    const { container, host, trs, stops } = setup();
    const btn = container.querySelector<HTMLElement>('thead button');
    expect(btn, '열 머리에 정렬 버튼이 없어요 — 이 단언의 전제가 사라졌어요').not.toBeNull();
    fireEvent.keyDown(btn!, { key: 'ArrowDown' });
    expect(stops()[0], '버튼 위의 화살표가 행을 움직였어요').toBe(trs()[0]);
    /* 같은 키가 표 위에서는 듣는다 — 위 단언이 「화살표가 아예 죽었다」를
       통과시키지 않게 대조한다. */
    fireEvent.keyDown(host, { key: 'ArrowDown' });
    expect(stops()[0]).toBe(trs()[1]);
  });
});

const SRC = path.resolve(import.meta.dirname, '../src');

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.tsx')) out.push(p);
  }
  return out;
}

const FILES = walk(SRC).map((f) => ({
  rel: path.relative(SRC, f).split(path.sep).join('/'),
  src: stripComments(fs.readFileSync(f, 'utf8')),
}));

const BARE_STOP = /tabIndex=\{0\}/;
const ROVING = /tabIndex=\{[^}]*\?\s*0\s*:\s*-1\s*\}/;

describe('② 전수 등록 — 새 파일이 조용히 빠져나가지 못한다', () => {
  /** 긴 목록을 가상화하는 표. 손 목록이 아니라 **발견**이다 — 목록이 좁아서
   *  결함이 살아남은 것이 이 파일의 존재 이유다. */
  const virt = FILES.filter((f) => f.src.includes('useVirtualizer'));
  const VIRT = ['table/InstrumentTable.tsx', 'terminal/apps/TableApp.tsx'];

  it('가상화 표가 둘이다 — 늘면 아래 단언이 그 파일도 같이 잰다', () => {
    expect(virt.map((f) => f.rel).sort()).toEqual([...VIRT].sort());
  });

  it.each(VIRT)('%s — 행의 탭 정지가 **조건부**다', (rel) => {
    const src = virt.find((f) => f.rel === rel)!.src;
    /* 「한 줄만 0, 나머지는 −1」의 꼴. 상수 `tabIndex={0}` 이 행에 붙으면 탭이
       그려진 행 전부를 걷고, 안 그려진 행에는 닿지도 못한다. */
    expect(src, '행에 조건부 tabIndex 가 없어요 — roving 이 아니에요').toMatch(ROVING);
    expect(BARE_STOP.test(src), '상수 tabIndex={0} 이 남아 있어요').toBe(false);
  });

  /** 그림 축 — `<svg>` 를 손으로 그리는 화면 전부. **넷**으로만 갈린다. */
  const plots = FILES.filter((f) => f.src.includes('<svg')).map((f) => f.rel);

  /** 그림 전체가 위젯 하나다 — `role="application"` + 화살표. */
  const ONE_WIDGET = [
    'lab/creditdts/CreditDtsPage.tsx',
    'lab/model/model/WiringGraph.tsx',
    'terminal/apps/ChartApp.tsx',
    'terminal/apps/GraphApp.tsx',
    'terminal/apps/TimelineApp.tsx',
  ];
  /** 포인터 **지름길**이다 — 같은 목적지로 가는 키보드 경로가 **다른 곳**에 있다
   *  (`rv/RankingTable.tsx` 의 행마다 선 `<button>`). 그림은 탭 정지가 아니다.
   *  같은 계약을 `rv/TenorHeat.tsx:16`·`rv/ScoreHeat.tsx:15` 가 글로 적어 뒀다. */
  const POINTER_SHORTCUT = ['rv/RvScatter.tsx'];
  /** 아직 안 고친 자리. **비어 있다.** `WiringGraph`(노드 35개마다 탭 정지)가
   *  유일한 항목이었고 [OWNER 2026-10-19] 에 고쳐서 위 `ONE_WIDGET` 으로 갔다.
   *  목록은 **줄기만 한다** — 여기 적는 것은 수리를 미룬다는 선언이라, 적을 때는
   *  왜 미루는지를 같이 적는다. */
  const KNOWN_GAP: string[] = [];
  /** **장식** — 그 `<svg>` 에 상호작용이 아예 없다 [2026-12-03 추가].
   *
   *  앞의 셋은 「그림 위에서 고르는 화면」을 셋으로 가른 것이고(위젯 하나 ·
   *  포인터 지름길 · 미룬 자리), 그 셋 다 **마우스로 되는 일이 있다**는 전제를
   *  공유한다. `pm/trading/Dv01Area.tsx` 의 `<svg>` 는 그 전제가 없다: 총위험
   *  배율 **선 한 줄**을 겹쳐 그릴 뿐이고 핸들러도 탭 정지도 없다. 마우스로
   *  되는 일이 없으니 키보드로 못 하는 일도 없다 — §2.1.1 의 반대쪽이다.
   *
   *  ★그래서 이 칸은 **도망칠 구멍이 아니다**: 아래 `it.each` 가 「정말로
   *   상호작용이 없는가」를 잰다. 핸들러를 하나 붙이는 순간 빨개지고, 그때
   *   고칠 것은 목록이 아니라 그 화면이다. */
  const DECORATION = [
    'pm/trading/Dv01Area.tsx',
    /* 결합 북 레인 [2026-12-04] — 넷 다 **읽기만 하는 그림**이다. 핸들러도
       탭 정지도 없고, 마우스로 되는 일이 없으니 키보드로 못 하는 일도 없다
       (§2.1.1 의 반대쪽 — 위 `Dv01Area` 와 같은 까닭).
         CombinedView  배분 두 겹 도넛 · 월별 100% 누적 기둥
         MrHoldings    25계열 현재 z 막대
         MomHoldings   신호 균형 발산 막대
       ★고를 수 있게 되는 날 이 칸에서 빼고 `ONE_WIDGET` 으로 옮긴다 —
        아래 `it.each` 가 핸들러가 붙는 순간 빨개진다. */
    'pm/book/CombinedView.tsx',
    'pm/book/MomHoldings.tsx',
    'pm/book/MrHoldings.tsx',
    /* `pm/book/shell.tsx::Spark` — KPI 줄 옆의 작은 선. 축도 눈금도 없고
       `aria-hidden="true"` 로 이미 보조기기에서 숨어 있다(값은 옆 숫자가
       말한다). 핸들러도 탭 정지도 없다 — 이 svg 는 **처음부터** 여기 있었는데
       [2026-12-04 디자인 패스] 전수 등록에서 빠져 있었다(발견: TASK C 검증). */
    'pm/book/shell.tsx',
  ];

  it('그림 축 전부가 넷 중 하나로 분류돼 있다', () => {
    expect(plots.sort()).toEqual(
      [...ONE_WIDGET, ...POINTER_SHORTCUT, ...KNOWN_GAP, ...DECORATION].sort());
  });

  it.each(DECORATION)('%s — 그 그림에 **상호작용이 없다**', (rel) => {
    const src = FILES.find((f) => f.rel === rel)!.src;
    const svg = src.slice(src.indexOf('<svg'));
    const close = svg.indexOf('</svg>');
    const body = close < 0 ? svg : svg.slice(0, close);
    for (const bad of ['onClick', 'onKeyDown', 'onPointer', 'onMouse', 'tabIndex']) {
      expect(body.includes(bad), `장식 그림에 \`${bad}\` 가 붙었어요`).toBe(false);
    }
    /* 보조기기에 **없는 것으로** 적힌다 — 뜻은 옆 글자(범례·툴팁)가 진다. */
    expect(body).toMatch(/aria-hidden/);
  });

  it.each(ONE_WIDGET)('%s — 그림이 **위젯 하나**다', (rel) => {
    const src = FILES.find((f) => f.rel === rel)!.src;
    expect(src).toContain('role="application"');
    expect(src).toContain('onKeyDown');
  });

  it.each(POINTER_SHORTCUT)('%s — 그림이 탭 정지가 **아니다**', (rel) => {
    const src = FILES.find((f) => f.rel === rel)!.src;
    expect(
      BARE_STOP.test(src),
      '포인터 지름길인데 탭 정지를 만들었어요 — 같은 항목이 두 번 걸립니다',
    ).toBe(false);
  });

  it('미룬 자리에 **아직 탭 정지가 남아 있다** — 고쳤으면 목록에서 지운다', () => {
    /* 고친 파일이 목록에 남아 있으면 그 줄은 거짓이 되고, 거짓인 목록은 다음
       사람에게 「여기는 아직 고장났다」고 말한다. 그래서 양쪽을 다 잰다. */
    for (const rel of KNOWN_GAP) {
      const src = FILES.find((f) => f.rel === rel)!.src;
      expect(BARE_STOP.test(src), `${rel} 는 고쳐졌어요 — KNOWN_GAP 에서 지우세요`).toBe(true);
    }
    /* 이 수는 **올라갈 수 없다**. 새 그림 축이 규칙 1 을 안 지키면 그 커밋이
       수리를 들고 와야지, 이 목록을 늘려서는 안 된다. */
    expect(KNOWN_GAP.length, '미룬 자리가 늘었어요 — 목록은 줄기만 합니다').toBeLessThanOrEqual(0);
  });
});
