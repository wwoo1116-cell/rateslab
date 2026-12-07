/* 깃발을 끄면 **2026-12-03 아침의 그 면**이 그대로 선다 [2026-12-03].
 *
 * ## 이 파일이 지는 명제 둘
 *
 * **끄면 오늘의 행동이다.** `MomentumPage` 는 깃발만 보는 스위치이고, 깃발이
 * 꺼진 채로 그린 DOM 이 `MomentumLegacyPage` 를 **직접** 그린 DOM 과 한 글자도
 * 안 다르다. 이 등식이 깨지면 되돌림이 되돌림이 아니다.
 *
 * **켜면 다른 면이다.** 꺼진 쪽만 재면 「스위치가 아무 일도 안 한다」와 구별이
 * 안 된다(옆 레인의 `portfolio-trading-killswitch` 가 적어 둔 그 함정의 반대쪽).
 *
 * ★재는 것은 상수가 아니라 **그려진 글자**다. 그리고 두 면 다 서버를 읽으므로
 *  페처를 **실측 payload 하나**로 묶는다(`guards/momentum-sleeve.live.json` —
 *  2026-12-02 기준일의 `/api/momentum/sleeve` 응답 그대로). 로딩 화면 둘을
 *  맞대면 둘 다 「불러오는 중」이라 **아무것도 구별 못 하는 초록**이 난다.
 */

import { render, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import live from './momentum-sleeve.live.json';

vi.mock('../src/momentum/api', async (orig) => ({
  ...(await orig<typeof import('../src/momentum/api')>()),
  fetchSleeve: () => Promise.resolve(live),
}));

const flag = { on: false };
vi.mock('../src/lib/demoFlag', () => ({
  get DEMO_2026_12_03() {
    return flag.on;
  },
}));

const { Providers } = await import('../src/app/providers');
const { MomentumPage } = await import('../src/momentum/MomentumPage');
const { MomentumLegacyPage } = await import('../src/momentum/MomentumLegacyPage');

/** 그린 뒤 **표가 설 때까지** 기다린다 — 페처가 마이크로태스크라 첫 프레임은
 *  둘 다 로딩이다. 로딩끼리 비교하면 아무것도 안 재는 초록이 난다. */
async function draw(node: React.ReactElement) {
  const u = render(<Providers>{node}</Providers>);
  await waitFor(() => expect(document.body.textContent).toContain('IRS 50/50 트레이딩 신호'));
  /* ★React 가 만드는 **id 는 그릴 때마다 다르다**(React 19 의 «r0» «rb» 꼴 —
     CDS 툴팁이 쓴다). 그 글자까지 같기를 요구하면 어떤 두 렌더도 안 같아서,
     이 시험은 「언제나 빨강」이 된다. 지우고 비교한다 — 재려는 것은 **구조와
     글자**이지 렌더 순번이 아니다. */
  const html = u.container.innerHTML.replace(/«[^»]*»/g, '«id»');
  const text = document.body.textContent ?? '';
  u.unmount();
  return { html, text };
}

describe('Momentum 깃발 — 끄면 오늘의 면, 켜면 개정면', () => {
  it('깃발이 꺼지면 옛 면과 **DOM 이 같다**', async () => {
    flag.on = false;
    const through = await draw(<MomentumPage />);
    const direct = await draw(<MomentumLegacyPage />);
    expect(through.html).toBe(direct.html);
    /* 옛 면의 표식 넷 — 등식이 「둘 다 빈 화면」으로 성립하지 않게 못 박는다. */
    for (const w of ['주문표', '산출 근거', '추세 신호', '표본내 성과']) {
      expect(direct.text, w).toContain(w);
    }
  });

  it('깃발이 켜지면 **개정면**이 선다 — 옛 카드 이름은 화면에 없다', async () => {
    flag.on = true;
    const demo = await draw(<MomentumPage />);
    for (const w of ['지금 포지션', '매매 이력', '오늘 판단', '거래 기록', '성과']) {
      expect(demo.text, w).toContain(w);
    }
    /* 옛 두 카드는 **대체**됐다 — 남아 있으면 둘이 같은 말을 두 번 한다. */
    for (const w of ['주문표', '산출 근거']) {
      expect(demo.text.includes(w), `개정면에 「${w}」가 남아 있어요`).toBe(false);
    }
  });

  it('스위치 파일은 **스위치뿐**이다 — 거기서 수가 나지 않는다', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const root = path.resolve(import.meta.dirname, '..');
    const sw = fs.readFileSync(path.join(root, 'src/momentum/MomentumPage.tsx'), 'utf8');
    expect(sw).toContain('DEMO_2026_12_03');
    expect(sw).toContain('MomentumLegacyPage');
    expect(sw).toContain('MomentumDemoPage');
    /* 훅도 페처도 서식도 없다 — 있으면 깃발 끈 쪽의 행동이 바뀐다. */
    for (const bad of ['useState', 'useEffect', 'fetch', 'toFixed']) {
      expect(sw.includes(bad), `스위치에 「${bad}」가 있어요`).toBe(false);
    }
  });
});
