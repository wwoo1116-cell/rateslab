/* 「그날 1등」 줄의 가드 [OWNER 2026-09-23 — "들어간 시점에서의 최적 파라미터로"
 * → 「손으로 치되 1등을 제안」].
 *
 * 재는 것은 셋이다.
 *   ① 1등이 서는 **모든** 문장에 경고가 붙는다 — 「1등」이라고만 적으면 고르라는
 *      말로 읽힌다(PBO 레인).
 *   ② 화면은 순위를 **찾기만** 한다 — 글자로 온 조건을 수로 맞추되, 반쪽·프리셋
 *      밖은 칸이 아니다.
 *   ③ 화면에 「채택」이 없다 — 제안을 칸에 꽂는 손잡이가 생기면 이 줄은 제안이
 *      아니라 기본값이 된다(오너 선택의 반대편).
 */

/* `node:fs`·`node:path` 임포트가 **내려갔다** — 이 파일에서 소스 글자를 읽던
   유일한 describe 가 D5 로 사라졌고(아래 ⬜ 블록), 남은 것은 전부 단위 시험이다. */
import { describe, expect, it } from 'vitest';

import { findCell, knobsComplete, type PaperSuggest, type PaperSuggestCell } from '@/pm/api';
import { SUGGEST_CAVEAT, suggestLine } from '@/pm/suggestLine';

const cell = (over: Partial<PaperSuggestCell> = {}): PaperSuggestCell => ({
  lookback: 60, entryZ: 2, exitZ: 0.5, stopZ: 2.5, entryMode: 'level',
  rank: 3, cdarRatio: 1.2, totalPnl: 1e6, maxDrawdown: -2e5, numTrades: 4, winRate: 0.5,
  ...over,
});

const got = (over: Partial<PaperSuggest> = {}): PaperSuggest => ({
  series: 'BSS-2Y', label: 'BSS 2Y', entry: '2026-09-22', asof: '2026-09-22',
  from: '2025-09-22', days: 245, span: '1y', rankKey: 'cdarRatio', inSample: true,
  cells: 162, ranked: 150,
  top: cell({ lookback: 120, entryZ: 2.5, exitZ: 0, stopZ: 3, rank: 1 }),
  list: [cell({ lookback: 120, entryZ: 2.5, exitZ: 0, stopZ: 3, rank: 1 }), cell()],
  why: null,
  ...over,
});

describe('findCell — 찾기만 한다', () => {
  it('글자로 온 조건을 수로 맞춘다', () => {
    const c = findCell(got().list, {
      lookback: '60', entryZ: '2.0', exitZ: '.5', stopZ: '2.5', entryMode: 'level',
    });
    expect(c?.rank).toBe(3);
  });
  it('반쪽 조건은 칸이 아니다', () => {
    const half = { lookback: '60', entryZ: '2', exitZ: undefined, stopZ: '2.5', entryMode: 'level' as const };
    expect(findCell(got().list, half)).toBeUndefined();
    expect(knobsComplete(half)).toBe(false);
    expect(knobsComplete(undefined)).toBe(false);
  });
  it('프리셋 밖은 다 찼어도 칸이 없다', () => {
    const out = { lookback: '45', entryZ: '2', exitZ: '0.5', stopZ: '2.5', entryMode: 'level' as const };
    expect(knobsComplete(out)).toBe(true);
    expect(findCell(got().list, out)).toBeUndefined();
  });
  it('진입 규칙이 다르면 다른 칸이다', () => {
    expect(findCell(got().list, {
      lookback: '60', entryZ: '2', exitZ: '0.5', stopZ: '2.5', entryMode: 'touch',
    })).toBeUndefined();
  });
});

describe('suggestLine — 1등 옆에는 늘 경고가 선다', () => {
  const base = { label: 'BSS 2Y', entryReady: true, busy: false, knobs: undefined };

  it('1등을 표의 꼴로 적고 경고를 붙인다', () => {
    const s = suggestLine({ ...base, got: got() });
    expect(s).toContain('그날 1등 120일 · 2.5/0/3σ · 이탈 즉시');
    expect(s).toContain('2026-09-22까지의 자료');
    expect(s).toContain('지난 1년');
    expect(s).toContain('CDaR 비 기준 150칸 중');
    expect(s).toContain('거래 4건');
    expect(s.endsWith(SUGGEST_CAVEAT)).toBe(true);
  });
  it('내 조건이 다 찼으면 등수를, 프리셋 밖이면 그 사실을 적는다', () => {
    const mine = suggestLine({ ...base, got: got(), knobs: {
      lookback: '60', entryZ: '2', exitZ: '0.5', stopZ: '2.5', entryMode: 'level',
    } });
    expect(mine).toContain('내 조건은 3등');
    expect(mine).toContain(SUGGEST_CAVEAT);
    const out = suggestLine({ ...base, got: got(), knobs: {
      lookback: '45', entryZ: '2', exitZ: '0.5', stopZ: '2.5', entryMode: 'level',
    } });
    expect(out).toContain('프리셋 밖');
    const half = suggestLine({ ...base, got: got(), knobs: {
      lookback: '60', entryZ: undefined, exitZ: undefined, stopZ: undefined, entryMode: 'level',
    } });
    expect(half).not.toContain('내 조건');
  });
  it('못 냈으면 사유를 적고 1등 문장을 만들지 않는다', () => {
    const s = suggestLine({ ...base, got: got({ top: null, list: [], ranked: 0,
      why: '격자가 순위를 못 매겼어요(낙폭이 없어 CDaR 비가 안 서는 칸뿐)' }) });
    expect(s).toContain('순위를 못 매겼어요');
    expect(s).not.toContain('σ');
    expect(suggestLine({ ...base, failed: '모르는 계열이에요: X' })).toContain('못 냈어요 — 모르는 계열');
    expect(suggestLine({ ...base, entryReady: false })).toContain('체결일을 다 치면');
    expect(suggestLine({ ...base, busy: true })).toContain('재는 중');
    expect(suggestLine({ ...base })).toBe('');
  });
});

/* ⬜**이 describe 가 내려갔다** [OWNER 2026-12-09 D5].
 *
 * 두 단언 다 `src/pm/PortfolioPage.tsx` 의 소스를 읽었고 그 파일이 지워졌다.
 * 물은 것은 「산 화면에 집이 있나」이고 답은 **둘 다 없다**:
 *
 *  · 「문장은 `suggestLine` 하나가 만든다」 — `suggestLine` 의 **유일한 호출부가
 *    그 화면**이었다. 라이브 북 화면에는 「그날 1등」 제안 줄이 없다.
 *  · 「제안을 칸에 꽂는 손잡이가 없다(「채택」 금지)」 — 이건 **원리상 무의미해졌다**:
 *    `book/api.ts` 는 `fetchCombined`·`fetchStrategy`·`fetchMeta` **GET 셋뿐**이라
 *    라이브 화면은 서버에 아무것도 못 보낸다. 꽂을 노브도, 금지할 손잡이도 없다.
 *
 * ⚠`src/pm/suggestLine.ts` 는 **남는다**(허락된 삭제는 하나였다). 위의 단위
 *  시험 다섯은 그 함수를 계속 올바르게 재지만, 이제 **호출부가 0인 코드**를
 *  잰다. 고아 다섯 목록을 보고에 모았다.
 *
 * 제안 줄이 라이브로 돌아오는 날 이 블록을 **새로 만들지 말고 되살릴 것** —
 * 「제안이지 기본값이 아니다」는 오너 결정이고 코드보다 오래 산다. */
