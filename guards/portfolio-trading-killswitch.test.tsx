/* Portfolio Trading — **시뮬 모드를 통째로 감추는 한 자리**
 * [오너 2026-12-03 · 20:00 KST go/no-go].
 *
 * 시뮬 배분기 수리가 오늘 20:00 까지 검증 안 되면 내일 화면은 백테스트만 싣는다.
 * 그 결정을 그 시각에 **코드를 쓰면서** 내리지 않으려고 분기를 미리 세웠고
 * (`data.ts::SIM_READY`), 이 파일이 **꺼진 쪽을 실제로 그려서** 잰다.
 *
 * ★깃발을 세워 두고 꺼진 쪽을 한 번도 안 그려 보는 것이 이 수법의 전형적 실패다 —
 *  그날 밤에 뒤집고 나서야 「스위치는 사라졌는데 시뮬 화면이 그대로 섰다」를 본다.
 *  그래서 재는 것은 상수가 아니라 **화면의 글자**다.
 */

import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

/* 깃발만 뒤집고 나머지는 **산 적재물 그대로** 둔다 — 적재물을 같이 바꾸면
   「시뮬이 안 보이는 까닭」이 깃발인지 자료인지 갈릴 수 없다. */
vi.mock('../src/pm/trading/data', async (orig) => ({
  ...(await orig<typeof import('../src/pm/trading/data')>()),
  SIM_READY: false,
}));

const { Providers } = await import('../src/app/providers');
const { PortfolioTrading } = await import('../src/pm/trading/PortfolioTrading');
const { SIM_READY } = await import('../src/pm/trading/data');

describe('SIM_READY === false — 시뮬이 **없다**', () => {
  it('깃발이 꺼진 채로 들어왔다 — 이 전제가 깨지면 아래가 다 공허하다', () => {
    expect(SIM_READY).toBe(false);
  });

  it('모드 스위치도 시뮬 글자도 **하나도 안 그려진다**', () => {
    const u = render(<Providers><PortfolioTrading /></Providers>);
    const titles = [...document.querySelectorAll('[title]')]
      .map((n) => n.getAttribute('title') ?? '').join('\n');
    const seen = `${document.body.textContent ?? ''}\n${titles}`;

    /* 모드 스위치는 **부재**다 — 비활성 알약이 남으면 여기 「시뮬레이션」이 뜬다. */
    for (const w of ['시뮬레이션', '시나리오 결과', '시나리오별 손익',
      '경로 위 누적 손익', '매끄러운 램프', '배분 시나리오', '드로다운 스톱']) {
      expect(seen.includes(w), `꺼진 화면에 「${w}」가 남아 있어요`).toBe(false);
    }
    /* 탭 목록에 **시뮬 칸이 없다**. [2026-12-04 개정] 종전에는 「백테스트」
       라벨의 부재까지 잰 것이 「고를 것이 하나면 고르는 칸이 없다」는 뜻이었는데,
       오너 지시로 화면이 **탭 다섯**(결합 북 | RV | MR | Momentum | 시뮬레이션)이
       되면서 고를 것이 여럿이다. 그래서 이 단언이 재는 것은 **깃발의 일**
       하나로 좁힌다 — 꺼지면 시뮬 칸이 사라진다. */
    expect([...document.querySelectorAll('[role="tab"]')]
      .map((n) => n.textContent ?? '')
      .filter((t) => t.includes('시뮬'))).toEqual([]);

    /* 제목은 그대로 서고, 첫 칸(Backtest)이 **바로** 선다.
       ★「Calmar 순위」(BacktestView)를 더는 안 잰다 — 그 화면은 탭 목록에서
        빠졌고 파일로만 남아 있다(`pm/trading/PortfolioTrading.tsx` 머리 주석). */
    expect(seen).toContain('Portfolio Trading');
    expect(seen).toContain('Backtest');
    u.unmount();
  });
});
