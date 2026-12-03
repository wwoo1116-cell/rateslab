/* Portfolio Trading — **낙폭의 부호 규약** [OWNER 2026-12-03].
 *
 * 규약은 한 줄이다: **최대낙폭은 음수 원으로 담고, 화면은 있는 그대로 적는다.**
 *
 * ## 왜 이 가드가 따로 있나 — 실측 결함 하나(D1)
 *
 * 두 적재물이 **서로 반대 부호**였다. 시뮬은 음수, 백테스트는 양수. 둘 다 각자
 * 일관됐고, 화면의 `eokLoss`(「`abs` 하고 − 를 붙인다」)가 **둘 다 멀쩡한 손실로
 * 세탁**했다. 그래서 글자로는 아무 데서도 안 드러났고, 드러난 자리는 **정렬**이었다:
 * 머리줄의 「가장 깊은 낙폭」이 **제일 얕은** 시나리오를 집어 「Base −0.02억」이라
 * 적었다(참값은 Crisis −0.15억).
 *
 * ## 그래서 재는 자리가 셋이다
 *
 *   ① **실물 적재물 둘**에서 `maxDrawdown` 이라는 **이름을 가진 칸 전부** — 칸
 *      목록을 손으로 적지 않고 나무를 걸어 모은다. 적재물에 절(section)이 하나
 *      늘어도 못 빠져나간다(`metricsByCost` 가 그렇게 뒤늦게 생긴 칸이다).
 *   ② 「가장 깊은 것」의 셈 — **화면이 쓰는 그 함수**(`deepestOf`)를 불러 `min` 과
 *      견준다. 시험이 비교자를 다시 적으면 둘이 따로 낡는다.
 *   ③ 칼마 = 연손익 ÷ **|낙폭|** — 부호를 뒤집을 때 분모의 절댓값을 안 넣으면
 *      버는 북의 칼마가 음수로 서거나(그러면 순위가 뒤집힌다) 통째로 `null` 이
 *      된다(그러면 열이 비고 1등을 고르는 `max` 가 빈 열에서 터진다).
 *
 * ★픽스처가 아니라 **산 적재물**을 건다 [OWNER]. 지어낸 자료로 재는 가드는 굽는
 *  쪽이 부호를 뒤집는 날 초록인 채로 남는다 — 그게 D1 이 살아남은 방식이다.
 */

import { describe, expect, it } from 'vitest';

import btJson from '../src/data/portfolio-backtest.json';
import simJson from '../src/data/portfolio-sim.json';
import { deepestOf } from '../src/pm/trading/SimulationView';
import type { Backtest, Simulation } from '../src/pm/trading/types';

const BT = btJson as unknown as Backtest;
const SIM = simJson as unknown as Simulation;

/** 이름이 `maxDrawdown` 인 칸을 **전부** 모은다 — 절 목록을 손으로 안 적는다. */
function drawdowns(node: unknown, path = '$'): { path: string; v: unknown }[] {
  if (Array.isArray(node)) {
    return node.flatMap((x, i) => drawdowns(x, `${path}[${i}]`));
  }
  if (node !== null && typeof node === 'object') {
    return Object.entries(node).flatMap(([k, v]) => (k === 'maxDrawdown'
      ? [{ path: `${path}.${k}`, v }]
      : drawdowns(v, `${path}.${k}`)));
  }
  return [];
}

/** 칼마를 **다시 셀 수 있는** 칸 — 세 수가 한 객체에 같이 있는 자리. */
function metricRows(node: unknown, path = '$'): { path: string; m: Record<string, number | null> }[] {
  if (Array.isArray(node)) {
    return node.flatMap((x, i) => metricRows(x, `${path}[${i}]`));
  }
  if (node !== null && typeof node === 'object') {
    const o = node as Record<string, unknown>;
    const self = ('calmar' in o && 'annPnl' in o && 'maxDrawdown' in o)
      ? [{ path, m: o as Record<string, number | null> }] : [];
    return [...self, ...Object.entries(o).flatMap(([k, v]) => metricRows(v, `${path}.${k}`))];
  }
  return [];
}

describe('낙폭은 **음수**다 — 적재물 둘 전부', () => {
  it('두 적재물의 `maxDrawdown` 칸을 모아 보면 양수가 **하나도 없다**', () => {
    const all = [...drawdowns(BT, 'backtest'), ...drawdowns(SIM, 'sim')];
    /* 칸이 몇 개인지를 박지 않는다(절이 늘 수 있다) — 다만 **0 개면 가드가
       공허**하므로 그 하한은 둔다: 변형 여섯 × (metrics + noBuffer) +
       슬리브 셋 × (metrics + native + 비용 셋) + 조합 넷 × 시나리오들. */
    expect(all.length).toBeGreaterThan(30);
    const positive = all.filter((x) => typeof x.v === 'number' && (x.v as number) > 0);
    expect(positive.map((x) => `${x.path} = ${x.v}`)).toEqual([]);
    /* `null` 은 「못 쟀다」라 허용 — 0 이 아니다. 그 밖의 꼴은 결함이다. */
    for (const x of all) {
      expect(x.v === null || typeof x.v === 'number', `${x.path} 가 수도 null 도 아니에요`)
        .toBe(true);
    }
  });

  it('「가장 깊은 낙폭」이 **최솟값**이다 — 화면이 쓰는 그 함수로', () => {
    for (const [cid, c] of Object.entries(SIM.combos)) {
      const want = Math.min(...c.scenarios.map((s) => s.maxDrawdown));
      expect(deepestOf(c.scenarios)?.maxDrawdown, cid).toBe(want);
    }
  });

  it('칼마가 **|낙폭|** 으로 나눈 수와 같다 — 부호를 뒤집어도 순위가 안 뒤집힌다', () => {
    const rows = metricRows(BT, 'backtest');
    expect(rows.length).toBeGreaterThan(20);
    let counted = 0;
    for (const { path, m } of rows) {
      const { annPnl, maxDrawdown, calmar } = m;
      if (annPnl === null || maxDrawdown === null) continue;
      if (maxDrawdown === 0) {
        /* 낙폭이 **정확히 0** 이면 `null` — 「무한히 좋다」가 아니라 못 잰 것이다. */
        expect(calmar, path).toBeNull();
        continue;
      }
      expect(calmar, `${path}: 낙폭이 0 이 아닌데 칼마가 비었어요`).not.toBeNull();
      expect(calmar!, path).toBeCloseTo(annPnl / Math.abs(maxDrawdown), 3);
      /* 버는 북의 칼마는 **양수**다 — 음수 분모로 나누면 여기서 걸린다. */
      if (annPnl > 0) expect(calmar!, path).toBeGreaterThan(0);
      counted += 1;
    }
    expect(counted).toBeGreaterThan(20);
  });
});
