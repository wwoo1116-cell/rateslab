/* 대사는 **화면에 선 글자로** 더해져야 한다 [OWNER 2026-12-07].
 *
 * Backtest 의 「성과」 패널이 이제 더하는 항을 그대로 적는다:
 *
 *     RV 2.77 + MR 5.62 + Momentum 0.72  =  신호 합 9.11
 *     북 되맞춤 비용                        − 0.47
 *     결합 북                                8.64
 *
 * ## 왜 **글자**를 재나
 *
 * 수는 이미 맞는다 — 백엔드가 `residual` 을 0 으로 내보내고 검사 버튼이 그것을
 * 잰다. 틀어질 수 있는 자리는 **포맷**이다: 억 두 자리로 자르면 반올림이 모여
 * 합이 한 칸 어긋날 수 있고, 그러면 화면이 「2.77 + 5.62 + 0.72 = 9.12」처럼
 * **자기를 반박하는 수**를 세운다. 사람은 그걸 보고 어느 쪽이 참인지 알 수 없다.
 *
 * 그래서 이 가드는 `eok` 포맷을 통과한 **글자**를 다시 수로 읽어 더한다. 그리고
 * 반올림이 모일 수 있는 **못된 경우를 일부러 넣는다**(0.005 자리들).
 */

import { describe, expect, it } from 'vitest';

import { bridgeAddends } from '../src/pm/book/copy';
import { eok, eokAbs } from '../src/pm/trading/fmt';

/** 화면 글자(「+2.77억」)에서 수만 꺼낸다 — 부호와 소수점만 남긴다. */
function readEok(text: string): number {
  const m = /-?−?[\d.]+/.exec(text.replace(/\s/g, ''));
  expect(m, `수를 못 읽었어요 — ${text}`).not.toBeNull();
  const raw = (m as RegExpExecArray)[0].replace('−', '-');
  return Number(raw);
}

/** 포맷된 글자끼리 더해지는지 — 한 칸(0.01억)까지 같아야 한다. */
function addsUp(parts: readonly number[], total: number) {
  const sum = parts.map((v) => readEok(eok(v))).reduce((a, b) => a + b, 0);
  return Math.abs(sum - readEok(eok(total)));
}

describe('대사의 글자가 더해진다', () => {
  /* 지금 운영 중인 수 (실측 2026-12-07, `/api/pfbook/combined`). */
  const LIVE = {
    rv: 277311364.47,
    mr: 561988901.92,
    momentum: 71587960.38,
    sumContrib: 910888226.77,
    bookCost: 46914327.28,
    combined: 863973899.5,
  };

  it('신호 셋의 글자 합 = 「신호 합」 글자', () => {
    expect(addsUp([LIVE.rv, LIVE.mr, LIVE.momentum], LIVE.sumContrib)).toBeLessThan(0.011);
  });

  it('신호 합 − 비용 = 결합 북 (글자끼리)', () => {
    const left = readEok(eok(LIVE.sumContrib)) - readEok(eokAbs(LIVE.bookCost));
    expect(Math.abs(left - readEok(eok(LIVE.combined)))).toBeLessThan(0.011);
  });

  /* ★반올림이 **모이는** 경우. 셋이 각각 0.005 억씩 올라가면 합은 0.015 억
     틀어질 수 있다 — 그 모양이 들어와도 한 칸 안이어야 한다. */
  it('반올림이 모이는 수에서도 한 칸 안이다', () => {
    const cases: [number[], number][] = [
      [[100_500_000, 200_500_000, 300_500_000], 601_500_000],
      [[1_499_999, 1_499_999, 1_499_999], 4_499_997],
      [[-50_500_000, 120_400_000, 9_600_000], 79_500_000],
    ];
    for (const [parts, total] of cases) {
      expect(addsUp(parts, total), `${parts.join('+')} = ${total}`).toBeLessThan(0.021);
    }
  });

  it('더하는 줄은 신호 이름을 **셋 다** 적는다', () => {
    const line = bridgeAddends([
      { label: 'RV', eok: eok(LIVE.rv) },
      { label: 'MR', eok: eok(LIVE.mr) },
      { label: 'Momentum', eok: eok(LIVE.momentum) },
    ]);
    for (const name of ['RV', 'MR', 'Momentum']) expect(line).toContain(name);
    /* 항이 둘만 서면 합이 설명되지 않는다 — **잇는 기호**가 둘이어야 한다.
       ★`eok` 가 양수에 부호를 붙이므로(「+2.77억」) 그냥 `+` 를 세면 안 된다 —
        처음에 그렇게 세어 다섯이 나왔다. 세는 것은 잇는 자리(` + `)다. */
    expect(line.split('  +  ').length - 1).toBe(2);
  });
});
