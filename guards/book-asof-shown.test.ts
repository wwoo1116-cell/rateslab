/* 머리 수가 서는 자리에는 **기준일이 같이 선다** [OWNER 2026-12-07].
 *
 * 2026-12-07 에 적재물을 **12-02 판으로 되돌려** 출하했다. 자료는 12-04 까지
 * 있었으므로, 날짜가 없으면 보는 사람이 결합 북 연손익·Calmar·MDD 를 **오늘
 * 것으로 읽는다**. 탭 줄 오른쪽에 기간(`2023-11-13 ~ 2026-12-02`)이 작게 서
 * 있었지만 그것은 「구간」이고 「이 수가 언제 것인가」가 아니다.
 *
 * 이 가드가 재는 것 셋:
 *   ① 꼬리표 부품이 **하나**다(`shell.tsx::AsOfTag`) — 같은 것을 두 번 만들면
 *      한쪽만 낡는다(캐논 규칙 1·8).
 *   ② 머리 수가 서는 **두 화면**이 그것을 쓴다 — 결합 북(Backtest)과 신호 탭
 *      셋(RV·MR·Momentum)은 `StrategyView` 하나를 공유한다.
 *   ③ 날짜를 **적재물에서** 받는다(`data.asof`). 손으로 적은 날짜는 그 날
 *      맞고 다음 날 거짓말이 된다.
 *
 * ⚠시뮬레이션 칸은 `SimulationView`(옛 화면)가 지고 오너 지시로 **손대지 않는다**
 *  — 그 화면의 적재물은 `src/data/portfolio-sim.json` 이고 제 `start` 를 따로 적는다.
 */

import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { stripComments } from './_source';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel: string) => stripComments(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

describe('기준일 꼬리표', () => {
  const shell = read('src/pm/book/shell.tsx');

  it('부품이 `shell.tsx` 에 **하나** 있다', () => {
    const defs = shell.match(/export function AsOfTag\b/g) ?? [];
    expect(defs.length).toBe(1);
    /* 날짜를 받아서 적는다 — 제 안에서 `new Date()` 를 부르면 「오늘」이 되고,
       되돌려 출하한 날 바로 거짓말이 된다. */
    expect(shell).toMatch(/export function AsOfTag\(\{ date \}: \{ date: string \}\)/);
    const body = shell.slice(shell.indexOf('export function AsOfTag'),
      shell.indexOf('export function KpiStrip'));
    expect(body).not.toMatch(/new Date\(|Date\.now\(/);
    expect(body).toContain('{date}');
  });

  for (const rel of ['src/pm/book/CombinedView.tsx', 'src/pm/book/StrategyView.tsx']) {
    it(`${rel.split('/').pop()} 의 KPI 띠가 **적재물의 as-of** 를 세운다`, () => {
      const src = read(rel);
      expect(src, 'AsOfTag 를 안 쓴다').toContain('AsOfTag');
      /* 적재물에서 받는가 — 손으로 적은 글자가 아닌가. */
      expect(src).toMatch(/<AsOfTag date=\{data\.asof\} \/>/);
      /* KPI 띠의 `right` 슬롯에 서는가 — 머리 수와 같은 줄이라야 둘이 안 갈린다. */
      expect(src.replace(/\s+/g, ' ')).toMatch(/<KpiStrip[^>]*right=\{<AsOfTag/);
    });
  }
});
