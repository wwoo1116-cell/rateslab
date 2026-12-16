/* B 패널 — Portfolio Trading 시뮬 입력 패널 [W-P2, 2026-12-03].
 *
 * 재는 것 넷:
 *
 * ① **섹션이 시뮬 탭의 순서대로 있다** — 그리고 「포지션」 자리가 「결합 방식」
 *    으로 갈렸다. 순서를 글로만 적으면 다음 사람이 카드를 옮겨도 아무도 모른다.
 * ② **「경유점 (구간별 램프)」 이름이 글자까지 그대로다** [지시 — "Label the
 *    section exactly"]. 이름이 계약인 자리다.
 * ③ **중복이 의도라는 것이 파일 머리에 적혀 있다** — 그리고 「발표 뒤 걷는다」가
 *    같이 적혀 있다. 이 리포에서 중복이 조용히 영구화된 사례가 있어서(캐논 규칙 8
 *    의 `Field` 네 벌) 중복에는 **만료일이 글자로** 붙어야 한다.
 * ④ **손잡이가 죽지 않는다** — 프리셋 그대로면 실행 버튼이 안 눌리고(돌릴 것이
 *    없다), 입력을 고치면 눌린다. 그리고 경유점을 두면 「경로 설계」의 격자가
 *    **사라진다**(비활성이 아니라 부재다 — 캐논의 그 규율).
 *
 * 그리고 규칙 둘을 소스에서 잰다: 말줄임 금지(CLAUDE.md), 컨트롤 등고 32px 을
 * 상수(`CONTROL_H`)로 받기 — 라벨은 `Field` 가 위에 세운다.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { Providers } from '../src/app/providers';
import { SimInputPanel } from '../src/pm/trading/panel/SimInputPanel';

const SRC = readFileSync(
  path.resolve(import.meta.dirname, '../src/pm/trading/panel/SimInputPanel.tsx'),
  'utf8');
const API = readFileSync(
  path.resolve(import.meta.dirname, '../src/pm/trading/panel/api.ts'), 'utf8');

/** 시뮬 탭의 섹션 순서 — 「포지션」 자리가 「결합 방식」이고 「경유점」이 새로 있다.
 *
 * ★「시나리오」는 **여기 없다** [OWNER 2026-12-03]. 패널이 제 케이스 칸을
 *  만들었더니 한 화면에 같은 것을 정하는 손잡이가 둘이 됐다(실측:
 *  `role="tablist"` 둘, 둘 다 Base|Bull|Bear|Crisis). 고르는 자리는 그림 옆
 *  하나이고 패널은 그 값을 `caseId` 로 받는다. */
/* ★「결합 방식」도 빠졌다 [OWNER 2026-12-03 밤] — C 가 빠진 까닭: 시뮬은 σ 를 시작일에 얼리므로 총위험 배율이 상수가 되고 */
const SECTIONS = [
  '기간',
  '목표 금리',
  '경로 설계',
  '경유점 (구간별 램프)',
  '커브 스프레드',
  '기준금리 이벤트',
];

function rtl() {
  return render(
    <Providers>
      <SimInputPanel help="가정문" />
    </Providers>);
}

describe('B 패널 — 섹션과 이름', () => {
  it('시뮬 탭의 순서대로 서고, 「포지션」은 없다', () => {
    const at = SECTIONS.map((s) => {
      const i = SRC.indexOf(`title="${s}"`);
      expect(i, `섹션 「${s}」 이 없어요`).toBeGreaterThan(-1);
      return i;
    });
    for (let i = 1; i < at.length; i += 1) {
      expect(at[i], `「${SECTIONS[i]}」 가 「${SECTIONS[i - 1]}」 보다 앞에 서 있어요`)
        .toBeGreaterThan(at[i - 1]);
    }
    /* 「포지션」 섹션은 **없어졌다** — 이 면의 북은 사람이 고르는 것이 아니라
       세 슬리브의 결합이다. 카드 제목으로 쓰이지 않는 것을 잰다. */
    expect(SRC).not.toContain('title="포지션"');
  });

  it('렌더하면 여덟 섹션이 다 보인다', () => {
    rtl();
    for (const s of SECTIONS) expect(screen.getByText(s)).toBeTruthy();
  });

  it('실행 단추의 글자가 「시뮬레이션 실행」이다', () => {
    rtl();
    expect(screen.getByText('시뮬레이션 실행')).toBeTruthy();
  });
});

describe('B 패널 — 중복에 만료일이 붙어 있다', () => {
  it('머리가 의도된 복제임과 발표 뒤 정리를 말한다', () => {
    const head = SRC.slice(0, SRC.indexOf('*/'));
    expect(head).toContain('src/sim/SimulationPage.tsx');
    expect(head).toContain('의도적으로');
    expect(head).toContain('2026-12-03');
    expect(head).toMatch(/발표가? ?끝나면|발표 뒤/);
    expect(head).toContain('중복');
  });

  it('규칙은 임포트하고 다시 적지 않았다', () => {
    /* 경유지 격자·클램프·앵커 환산은 `@/sim/scenario` 가 지는 규칙이다. 손으로
       옮겨 적으면 두 화면의 경로가 갈린다 — 그게 이 리포의 「두 번째 정의 금지」다. */
    for (const sym of ['waypointGrid', 'shownWaypointBp', 'pruneWaypoints',
      'waypointClampMax', 'anchorError', 'toWireBp', 'SIM_CASES',
      'ANCHOR_TENORS', 'DEFAULT_SCENARIO']) {
      expect(SRC, `${sym} 를 임포트하지 않았어요`).toContain(sym);
    }
    expect(SRC).toContain("from '@/sim/scenario'");
    /* 동결된 파일을 **임포트하지는** 않는다 — 머리 주석은 그 파일을 가리켜야
       하므로(중복의 출처), 글자가 아니라 임포트 줄을 잰다. */
    const importLines = SRC.split('\n').filter((l) => l.startsWith('import '));
    expect(importLines.some((l) => l.includes('SimulationPage'))).toBe(false);
    expect(importLines.some((l) => l.includes('/sim/SimulationPage'))).toBe(false);
  });
});

describe('B 패널 — 규칙', () => {
  it('말줄임이 없다', () => {
    for (const bad of ['text-overflow', 'overflow="truncate"', 'ellipsis']) {
      expect(SRC, `「${bad}」 이 있어요`).not.toContain(bad);
      expect(API).not.toContain(bad);
    }
    /* '…' 는 진행 표기("돌리는 중…")에만 — 그건 생략이 아니라 문장 부호다.
       그 한 자리 말고 나오면 글자를 자른 것이다. */
    const dots = SRC.split('…').length - 1;
    expect(dots).toBe(1);
    expect(SRC).toContain('돌리는 중…');
  });

  it('컨트롤 등고를 상수로 받는다 — raw 32 를 안 적는다', () => {
    expect(SRC).toContain('CONTROL_H');
    expect(SRC).not.toMatch(/height=\{32\}/);
    // 라벨은 컨트롤 **위**다 — `Field` 문법(얼라인 2)
    expect(SRC).toContain('<Field label=');
  });

  it('색을 날 hex 로 적지 않는다 — 토큰만', () => {
    expect(SRC).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe('B 패널 — 죽은 손잡이가 없다', () => {
  it('프리셋 그대로면 실행이 안 눌리고, 입력을 고치면 눌린다', () => {
    rtl();
    const btn = screen.getByText('시뮬레이션 실행').closest('button');
    expect(btn).toBeTruthy();
    expect(btn?.disabled, '프리셋 그대로인데 실행이 눌려요').toBe(true);
    expect(screen.getByText(/실행할 것이 없어요/)).toBeTruthy();

    // 기간을 고친다 — blur 로 커밋하는 규율(`NumField`)
    const days = screen.getByLabelText('기간(일)') as HTMLInputElement;
    fireEvent.change(days, { target: { value: '150' } });
    fireEvent.blur(days);
    expect(btn?.disabled, '입력을 고쳤는데 실행이 안 눌려요').toBe(false);
    expect(screen.getByText(/실행을 눌러/)).toBeTruthy();
  });

  it('경유점을 두면 「경로 설계」의 격자가 사라진다', () => {
    rtl();
    // 두 카드를 펼친다
    for (const t of ['경로 설계', '경유점 (구간별 램프)']) {
      const head = screen.getByText(t).closest('button');
      if (head) fireEvent.click(head);
    }
    expect(screen.getByLabelText('D+30 변동폭')).toBeTruthy();
    fireEvent.click(screen.getByText('경유점 추가').closest('button')!);
    expect(screen.getByLabelText('경유점 날(D+)')).toBeTruthy();
    expect(screen.queryByLabelText('D+30 변동폭'),
      '경유점이 있는데 격자가 아직 서 있어요 — 손잡이 둘이 같은 것을 정해요')
      .toBeNull();
    expect(screen.getByText(/이 격자는 안 써요/)).toBeTruthy();
  });

  it('입력 **전부**를 실어 보낸다 — 해시가 그 전체에서 뜬다', () => {
    for (const f of ['days', 'case', 'anchorTenor', 'shockBp', 'spread1yBp',
      'spread10yBp', 'shape', 'waypoints', 'events', 'method', 'stop']) {
      expect(API, `입력 칸 ${f} 가 계약에 없어요`).toContain(f);
      expect(SRC, `입력 칸 ${f} 를 안 싣고 있어요`).toContain(f);
    }
  });

  it('스톱 손잡이를 **또 만들지 않는다** — 부모가 쥔 값을 글자로 적는다', () => {
    /* 같은 것을 정하는 칸이 둘이면 둘이 어긋나는 날이 온다. 패널은 조합 열쇠의
       스톱 칸을 **읽기만** 하고(`stopOf`), 지금 값을 회색 한 줄로 말한다. */
    /* ★조합 차원이 **둘로 접혔다** [OWNER 2026-12-03 저녁]: 달력 램프를 고친 뒤
       스톱이 16칸 중 0칸에서 걸려 끈 판과 켠 판이 한 원까지 같았다. 손잡이는
       없어지고 **규칙은 늘 켜진 채로** 남았으므로, 패널이 적어야 하는 것은
       「켬/끔 중 지금 값」이 아니라 「늘 적용된다」는 사실이다. */
    expect(SRC).not.toMatch(/Segmented[\s\S]{0,200}(드로다운|낙폭) 스톱/);
    rtl();
    expect(screen.getByText(/낙폭 스톱 늘 켬 · 조합 A/)).toBeTruthy();
    /* 그리고 패널이 제 스톱 알약을 만들지 않는다. */
    expect(screen.queryByRole('button', { name: '끔' })).toBeNull();
    expect(screen.queryByRole('button', { name: '켬' })).toBeNull();
  });

  it('진행 표기가 **경과 초와 단계 글자**다 — 지어낸 비율이 아니다', () => {
    /* 비율(%)을 적으면 거짓말이 된다: 다리가 캐시에 있으면 그 단계가 0초라
       단계 길이가 입력마다 몇 배로 달라진다. 참된 수는 경과 초뿐이다. */
    expect(SRC).toContain('fetchProgress');
    expect(SRC).toContain('prog?.secs');
    expect(SRC).toContain('prog?.label');
    /* `100%` 는 레이아웃 폭이라 걸러야 한다 — 재는 것은 **진행 문장**이다.
       서버도 비율을 안 돌려준다(`test_bpanel_curves` 가 응답 칸을 못 박는다). */
    const status = SRC.slice(SRC.indexOf('{running'), SRC.indexOf('{error ?'));
    expect(status).toContain('prog?.secs');
    expect(status).not.toMatch(/%|percent|진행률/);
    expect(SRC).not.toContain('진행률');
    expect(API).toContain('elapsedMs');
    expect(API).not.toContain('진행률');
  });
});
