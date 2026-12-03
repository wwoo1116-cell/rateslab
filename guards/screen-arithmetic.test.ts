import { describe, expect, it } from 'vitest';
import { lines, sources } from './_source';

/**
 * 화면은 셈하지 않는다 — 코퍼스 전체. (desk `guards/no-screen-arithmetic.test.ts`
 * 에서 역이식, 2026-10-28)
 *
 * ## 왜 이 리포에 «지금» 세우나
 *
 * 규칙 자체는 이 리포가 2026-10-21 에 만든 판례다 — 화면이 `reduce` 로 20·30·50 을
 * 더했다가 걸렸다. 까닭은 취향이 아니다: **같은 수를 두 곳이 셈하면 둘이 갈리고,
 * 어느 쪽이 맞는지 화면에서는 알 수 없다.**
 *
 * 그런데 그 판례가 **가드가 되지 못했다.** desk 로 옮겨 가서 거기서는 가드가
 * 섰는데(`no-screen-arithmetic.test.ts`), 정작 판례를 만든 이 리포에는 없었다.
 * 캐논이 적어 둔 그대로다 — **「규칙이 다른 리포에만 있으면 없는 규칙이다」**.
 * 2026-10-28 에 재어 보니 컴포넌트 안의 접기가 **일곱 파일 14곳**이었다.
 *
 * ## 무엇이 「셈」인가
 *
 * **집계**다 — 여러 행을 하나의 수로 접는 것(`reduce`). 화면에 서는 수가 되고
 * 둘로 갈릴 수 있다. 다음은 셈이 «아니다»:
 *   · 자리 계산(`X(i)`) — 그림의 좌표지 보고되는 수가 아니다
 *   · 범위 가두기(`Math.max(0, Math.min(n-1, i))`)
 *   · 서식(`Math.round`) — 수를 만드는 게 아니라 적는 법이다
 *
 * ## 왜 동결 목록인가 — 그리고 왜 「래칫」인가
 *
 * 14곳을 지금 옮기는 것은 이 가드의 일이 아니다(동작이 바뀐다). 영원히 빨간
 * 가드는 꺼지므로, **지금 있는 것은 수까지 적어 얼리고 늘어나는 것만 막는다.**
 * 줄어들면 목록을 고쳐야 하고, 0 이 되면 항목을 지워야 한다 — 이 리포의
 * `hit-target.test.ts` 가 이미 쓰는 방식이다(「죽은 예외를 안 남긴다」).
 *
 * ★ 가드가 못 재는 것: 자료층의 산술이 **맞는가**. 그건 대사표가 한다.
 */

/** 접지만 「셈」이 아닌 자리 — 까닭이 반드시 붙는다. */
const NOT_ARITHMETIC: Record<string, { folds: number; why: string }> = {
  'src/lab/model/model/WiringGraph.tsx': {
    folds: 1,
    why: '접어서 «가장 가까운 노드»를 고른다 — 보고되는 수가 아니라 그래프의 자리 계산이다',
  },
  'src/terminal/apps/TimelineApp.tsx': {
    folds: 1,
    why: '접어서 축의 최댓값을 얻는다 — 축 범위 가두기이고 화면에 수로 서지 않는다',
  },
  /* 2026-12-03 에 깃발 스위치가 되며 오늘의 화면이 이 이름으로 옮겨졌다 —
     접는 자리(그 `Balance` 막대)는 같은 한 곳이다. */
  'src/flow/FlowLegacyPage.tsx': {
    folds: 1,
    why: '한쪽 수급의 |값| 합을 접지만 그 수는 **막대 폭**에만 쓰인다(`flex:` 하나) — 화면에 수로 서지 않는 자리 계산이다. 2026-10-28 에 쓰임을 따라가 확인했다',
  },
};

/**
 * 아직 자료층으로 안 옮긴 집계 — 2026-10-28 실측. 수를 같이 적어 **래칫**으로 쓴다.
 * 옮기면 수를 줄이고, 0 이 되면 항목을 지운다.
 */
const DEBT: Record<string, { folds: number; why: string }> = {
  /* ✔ `src/ui/window/ReconStack.tsx` — **갚았다** (2026-10-28).
     KRD 합·추정 합·잔차 합 셋을 `lib/reconTotals.ts` 로 옮겼다. 대사는 규율의
     증거인데 그 증거를 화면이 만들고 있던 자리라 제일 먼저 갚았다. 뜻이 안
     바뀌었는지는 `guards/recon-totals.test.ts` 가 옛 식과 대조한다.
     ★ 목록에서 «지운다» — 래칫의 규칙이 그것이다(죽은 항목을 안 남긴다). */
  /* ✔ `src/lab/IssuancePage.tsx` — **갚았다** (2026-10-28).
     다섯을 `src/lab/issuance/totals.ts` 로 옮겼다.
     ★ 원래 주석이 「서버가 미리 더하지 않는 이유가 이 한 줄이다 — 필터가 켠
     섹터만 더한다」였고 그 말은 **맞다**. 다만 캐논이 금지하는 것은 「클라이언트에서
     도는 것」이 아니라 **「집계가 컴포넌트 안에 사는 것」**이다. 필터를 인자로
     받는 순수 함수면 자료층에 설 수 있다 — 까닭이 맞다고 자리까지 맞는 건 아니다. */
  /* ✔ `src/mr/StrategyWindow.tsx` — **갚았다** (2026-10-28).
     `reconTotal`·`reconBlocks` 를 `src/mr/reconBlocks.ts` 로 옮겼다.
     ★ 옮기기 전에 **「ReconStack 과 같은 수인가」를 먼저 봤다** — 아니었다.
     여기는 «실현 손익(actual)»의 세로합이고 `lib/reconTotals.ts` 는 KRD·추정·
     잔차다. 같은 수였다면 그것이 캐논이 경고한 「둘이 갈린다」의 실물이었을
     테니, 옮기기 전에 묻는 것이 이 규칙을 지키는 순서다. */
  /* ✔ `src/backtest/BacktestWindow.tsx` — **갚았다** (2026-10-28).
     접던 것은 `legRows` 의 「나머지 다리 합」이었는데, 그 함수는 이미 컴포넌트가
     아니라 **순수 함수**였고 `.tsx` 안에 같이 살아서 눈에 안 띄었을 뿐이다.
     `src/backtest/legRows.ts` 로 옮겼다 — 글자 하나 안 바꾸고.
     ★ 옮기자마자 **기존 가드 `krw-additivity.test.ts` 가 그 함수를 이미 재고
     있었다**는 것이 드러났다(임포트 경로가 깨져서). 자료층이 어디여야 하는지를
     그 가드가 이미 알고 있었던 셈이다. */
};

const FOLD = /\.reduce\s*\(/;

describe('화면은 셈하지 않는다 (코퍼스 전체)', () => {
  /* ★ 범위를 좁히지 않는다. 이 리포의 디자인 가드가 화면별로 흩어져 있던 것이
     「가드가 그 자리를 안 본다」의 기계적 원인이었다. 컴포넌트 = `.tsx` 전부. */
  const screens = sources(['.tsx']).filter((s) => !s.rel.includes('.test.'));

  it('잴 화면이 있다 — 「없어서 통과」를 막는다', () => {
    expect(screens.length).toBeGreaterThan(40);
  });

  it('동결 목록 밖의 컴포넌트는 행을 접지 않는다', () => {
    const known = new Set([...Object.keys(DEBT), ...Object.keys(NOT_ARITHMETIC)]);
    const hits: string[] = [];
    for (const s of screens) {
      if (known.has(s.rel)) continue;
      for (const { n, text } of lines(s))
        if (FOLD.test(text)) hits.push(`${s.rel}:${n} — 집계는 자료층이 한다 (화면이 접으면 같은 수가 둘로 갈린다)`);
    }
    expect(hits, hits.join('\n')).toEqual([]);
  });

  it('동결한 자리가 늘지 않는다 — 래칫', () => {
    const worse: string[] = [];
    for (const [rel, { folds }] of [...Object.entries(DEBT), ...Object.entries(NOT_ARITHMETIC)]) {
      const s = screens.find((x) => x.rel === rel);
      if (!s) continue; // 사라진 파일은 아래 「죽은 항목」 검사가 잡는다
      const now = (s.code.match(new RegExp(FOLD.source, 'g')) ?? []).length;
      if (now > folds) worse.push(`${rel} — 접기가 ${folds} → ${now} 로 늘었다`);
    }
    expect(worse, worse.join('\n')).toEqual([]);
  });

  it('죽은 항목을 안 남긴다 — 옮겼으면 목록에서 지운다', () => {
    const dead: string[] = [];
    for (const rel of [...Object.keys(DEBT), ...Object.keys(NOT_ARITHMETIC)]) {
      const s = screens.find((x) => x.rel === rel);
      if (!s) {
        dead.push(`${rel} — 파일이 없다. 항목을 지워라`);
        continue;
      }
      const now = (s.code.match(new RegExp(FOLD.source, 'g')) ?? []).length;
      if (now === 0) dead.push(`${rel} — 접기가 0 이다. 항목을 지워라`);
    }
    expect(dead, dead.join('\n')).toEqual([]);
  });

  it('목록의 모든 항목에 까닭이 적혀 있다', () => {
    const silent = [...Object.entries(DEBT), ...Object.entries(NOT_ARITHMETIC)]
      .filter(([, v]) => !v.why || v.why.length < 10)
      .map(([k]) => k);
    expect(silent, `까닭 없는 항목: ${silent.join(' · ')}`).toEqual([]);
  });

  it('「셈이 아니다」로 분류한 것은 셋뿐이다 — 이 예외가 늘면 규칙이 녹는다', () => {
    expect(Object.keys(NOT_ARITHMETIC).sort()).toEqual([
      'src/flow/FlowLegacyPage.tsx',
      'src/lab/model/model/WiringGraph.tsx',
      'src/terminal/apps/TimelineApp.tsx',
    ]);
  });
});
