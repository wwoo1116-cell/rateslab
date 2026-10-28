import { describe, expect, it } from 'vitest';
import { krdRowTotal, legEstTotal, legResidualTotal } from '../src/lib/reconTotals';
import { lines, sources } from './_source';

/**
 * 대사 합의 이관 — **동작이 바뀌면 안 된다**. (2026-10-28)
 *
 * `ReconStack` 이 제 안에서 접던 셋(KRD 합 · 추정 합 · 잔차 합)을
 * `lib/reconTotals.ts` 로 옮겼다. 캐논 「화면은 셈하지 않는다」이고, 이 표가
 * 하필 **대사의 증거**를 그리는 자리라 더 그렇다 — 증거를 만드는 자리와 그리는
 * 자리가 같으면 증거가 아니다.
 *
 * 이관은 «뜻을 안 바꾸는» 변경이므로 여기서는 **옛 식과 같은 답을 내는지**를
 * 잰다. 옛 식을 이 파일에 적어 두고 새 함수와 대조한다 — 둘이 갈리면 이관이
 * 아니라 수정이었다는 뜻이다.
 */

/* ── 옛 식 — ReconStack 에 있던 그대로 ──────────────────────────────── */
const oldKrd = (krd: Record<string, number | null | undefined>, cols: { key: string }[]) =>
  cols.reduce((s, c) => s + (krd[c.key] ?? 0), 0);

const oldEst = (legs: { estTotal?: number | null }[]) => {
  if (legs.some((l) => l.estTotal === null)) return null;
  return legs.reduce((s, l) => s + (l.estTotal ?? 0), 0);
};

const oldResidual = (legs: { residual?: number | null }[]) =>
  legs.some((l) => l.residual === null || l.residual === undefined)
    ? null
    : legs.reduce((s, l) => s + (l.residual ?? 0), 0);

describe('대사 합 이관 — 뜻이 안 바뀌었다', () => {
  const COLS = [{ key: '1Y' }, { key: '3Y' }, { key: '5Y' }, { key: '10Y' }];
  const KEYS = COLS.map((c) => c.key);

  it('KRD 행 합이 옛 식과 같다 (빈 칸·null 섞인 것 포함)', () => {
    const cases: Record<string, number | null | undefined>[] = [
      { '1Y': 100, '3Y': -250, '5Y': 0, '10Y': 1200 },
      { '1Y': 100, '3Y': null, '10Y': 50 }, // 빠진 칸 · null 칸
      {},
      { '1Y': -0.5, '3Y': 0.25, '5Y': -0.25, '10Y': 0.5 },
      { '1Y': 1e9, '3Y': -1e9, '5Y': 1, '10Y': 0 },
    ];
    for (const krd of cases) expect(krdRowTotal(krd, KEYS)).toBe(oldKrd(krd, COLS));
  });

  it('KRD 합은 «열 목록»이 정한다 — 목록 밖의 칸은 안 센다', () => {
    /* 표가 보여 주는 열만 더해야 합계 줄이 표와 맞는다. 숨긴 테너가 몰래
       더해지면 「합계가 열의 합이 아닌」 표가 된다. */
    const krd = { '1Y': 10, '3Y': 20, '20Y': 999 };
    expect(krdRowTotal(krd, KEYS)).toBe(30);
  });

  it('추정 합이 옛 식과 같다', () => {
    const cases: { estTotal?: number | null }[][] = [
      [{ estTotal: 100 }, { estTotal: -40 }],
      [{ estTotal: 0 }, { estTotal: 0 }],
      [],
      [{ estTotal: 2_130_866 }, { estTotal: -15_257 }],
    ];
    for (const legs of cases) expect(legEstTotal(legs)).toBe(oldEst(legs));
  });

  it('잔차 합이 옛 식과 같다', () => {
    const cases: { residual?: number | null }[][] = [
      [{ residual: 10 }, { residual: -3 }],
      [{ residual: -51_252 }, { residual: 0 }],
      [],
    ];
    for (const legs of cases) expect(legResidualTotal(legs)).toBe(oldResidual(legs));
  });

  it('★ 하나라도 못 재면 합은 null 이다 — 0 과 섞지 않는다', () => {
    /* 못 잰 다리를 0 으로 치고 더하면 합계가 **그럴듯하게 틀린다**.
       화면은 「0원이었다」와 「아직 모른다」를 구별해 말해야 한다. */
    expect(legEstTotal([{ estTotal: 100 }, { estTotal: null }])).toBeNull();
    expect(legEstTotal([{ estTotal: 100 }, {}])).toBeNull();
    expect(legResidualTotal([{ residual: 1 }, { residual: null }])).toBeNull();
    expect(legResidualTotal([{ residual: 1 }, {}])).toBeNull();
    /* 반대쪽: 전부 0 이면 null 이 아니라 0 이다. */
    expect(legEstTotal([{ estTotal: 0 }, { estTotal: 0 }])).toBe(0);
  });

  it('ReconStack 이 더 이상 접지 않는다', () => {
    const s = sources(['.tsx']).find((x) => x.rel === 'src/ui/window/ReconStack.tsx');
    expect(s, 'ReconStack.tsx 를 못 찾았다 — 옮겼나?').toBeDefined();
    const hits: string[] = [];
    for (const { n, text } of lines(s!))
      if (/\.reduce\s*\(/.test(text)) hits.push(`src/ui/window/ReconStack.tsx:${n}`);
    expect(hits, hits.join('\n')).toEqual([]);
  });

  it('셈의 정본은 한 곳이다 — 같은 이름을 두 곳이 정의하지 않는다', () => {
    const definers = sources(['.ts', '.tsx'])
      .filter((x) => !x.rel.includes('.test.'))
      .filter((x) => /export\s+function\s+(krdRowTotal|legEstTotal|legResidualTotal)\b/.test(x.code))
      .map((x) => x.rel)
      .sort();
    expect(definers).toEqual(['src/lib/reconTotals.ts']);
  });
});
