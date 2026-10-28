/**
 * 백테스트 **다리 줄** — 자료층. (2026-10-28 이관)
 *
 * ## 왜 옮겼나
 *
 * 캐논 「화면은 셈하지 않는다 — 집계는 자료층 한 곳이다」. 이 함수는 이미
 * **컴포넌트가 아니라 순수 함수**였는데 `BacktestWindow.tsx` 안에 같이 살아서
 * 눈에 안 띄는 자리였다. `.tsx` 에 든 셈은 다음 사람이 「화면이 하는 일」로
 * 읽고, 그 옆에 하나 더 적게 된다 — 캐논이 「같은 것을 한 번만」이라 적은 그 병.
 *
 * ★ **동작은 그대로다.** 글자 하나 안 바꾸고 옮겼고, 그 사실을
 *   `guards/legrows-move.test.ts` 가 잰다.
 */
import type { BacktestLegParts, BacktestPosition } from '@/lib/api';
import { manUnits } from '@/lib/krw';

/** 헤드라인 분해의 모양 — `decompose` 가 내는 것과 같은 칸들. */
export type Parts = { uPnl: number; uVal: number; uRoll: number; uPull: number;
               uCarry: number; uFund: number | null;
               hasTheta: boolean; hasPull: boolean };

/** 다리 한 줄 — 성분마다 **없으면 `null`**(0 이 아니다). */
export type LegRow = {
  name: string;
  uVal: number | null;
  uRoll: number | null;
  /** 풀투파 — 국고 다리만 숫자다(IRS·선물은 `null`) [OWNER 2026-09-28]. */
  uPull: number | null;
  uCarry: number | null;
  uFund: number | null;
};

/**
 * 북을 **다리 이름으로** 묶는다 [OWNER 2026-09-23 — "스왑과 채권의 평가,
 * 롤다운, 캐리, 조달도 같이 보여줄래?"].
 *
 * 합계 칸만 보면 「캐리 +1억 2,270만원」이 채권 쿠폰인지 스왑 고정인지 알 수
 * 없다. 실측(ASW:KTB:3Y, 2025-09-22~): 합계 평가 **+1,865만원**이 실은
 * 국고 −3억 8,773만 + IRS +4억 638만이다 — 두 다리가 거의 상쇄된 결과가 한
 * 숫자에 접혀 있었다. 하루씩은 이미 갈라 보였고(일별 대사) 누적만 안 갈라졌다.
 *
 * ## 무엇이 닫혀야 하는가 — **열이다**
 *
 * 이 리포의 가산성 규칙은 원래 **가로**다(`splitCashBondKrw` 의 그 주석:
 * "행은 반드시 가로로 더해진다"). 그 규칙은 헤드라인 줄에서 그대로 산다 —
 * 아래에서 `head` 를 **한 글자도 안 바꾼다**.
 *
 * 다리 줄에는 **총손익 칸을 안 둔다**(오너가 고른 배치). 총손익이 없으므로
 * 가로로 닫을 대상이 없고, 읽는 사람이 실제로 더해 보는 것은 **세로**다 —
 * 「국고 조달 −1억 2,964만원」이 헤드라인 조달과 같은 수여야 한다. 그래서
 * 열을 정확히 닫는다.
 *
 * 방법은 `splitKrw` 와 **같은 수법**이다: 앞의 다리들은 제 값을 한 번씩
 * 반올림하고, **마지막으로 값을 가진 다리가 잔차를 진다**. 칸마다 최대
 * 1만원이고, 그 대가로 세로 합이 헤드라인과 한 원도 안 어긋난다.
 *
 * 다리가 하나뿐인 묶음(순수 스왑만의 북 같은)은 **빈 목록을 낸다** — 합계와
 * 같은 수를 한 번 더 적는 줄은 아무것도 안 말한다.
 */
export function legRows(positions: BacktestPosition[], head: Parts): LegRow[] {
  /* 서버는 줄마다 `legParts` 를 반드시 싣는다(다리 하나짜리도). 옛 세션에서
     복원한 결과에만 없어서, 그때는 다리 줄을 아예 안 그린다 — 일부만 묶으면
     열이 조용히 안 닫힌다. */
  if (positions.some((p) => !p.legParts?.length)) return [];

  /* 이름 차례를 **처음 본 순서**로 고정한다. 서버가 내는 차례가 곧 그 상품의
     차례이고(자산스왑 = 채권 다음 IRS), 정렬을 새로 정하면 두 화면이 같은
     북을 다른 차례로 적는다. */
  const order: string[] = [];
  const sum = new Map<string, { val: number; roll: number | null;
                                pull: number | null;
                                carry: number | null; fund: number | null }>();
  for (const p of positions) {
    for (const lg of p.legParts as BacktestLegParts[]) {
      if (!sum.has(lg.name)) { order.push(lg.name); sum.set(lg.name, {
        val: 0, roll: null, pull: null, carry: null, fund: null }); }
      const g = sum.get(lg.name)!;
      /* 개시는 평가에 접는다 — 헤드라인과 **같은 규칙**이다(`splitKrw` 의 그
         주석). 다리마다 다른 규칙을 쓰면 세로 합이 어긋난다. */
      g.val += lg.valuation + (lg.startup ?? 0);
      /* 「없음」과 「0」을 가른다: 하나라도 값이 있으면 그 칸은 숫자가 되고,
         끝까지 아무 줄도 값을 안 주면 공란으로 남는다(공란 정책). */
      if (lg.rolldown != null) g.roll = (g.roll ?? 0) + lg.rolldown;
      /* 풀투파는 **국고 다리만** 진다 — IRS 다리는 `null` 로 오므로 그 다리의
         칸은 공란으로 남는다(par 로 당겨질 액면이 없다). */
      if (lg.pullToPar != null) g.pull = (g.pull ?? 0) + lg.pullToPar;
      if (lg.carry != null) g.carry = (g.carry ?? 0) + lg.carry;
      if (lg.funding != null) g.fund = (g.fund ?? 0) + lg.funding;
    }
  }
  if (order.length < 2) return [];

  const rows: LegRow[] = order.map((name) => {
    const g = sum.get(name)!;
    return {
      name,
      uVal: manUnits(g.val),
      uRoll: g.roll == null ? null : manUnits(g.roll),
      uPull: g.pull == null ? null : manUnits(g.pull),
      uCarry: g.carry == null ? null : manUnits(g.carry),
      uFund: g.fund == null ? null : manUnits(g.fund),
    };
  });

  /* 열마다 **값을 가진 마지막 줄**이 잔차를 진다. 값이 없는 줄에 잔차를 실으면
     없던 성분이 생긴다(선물 다리의 캐리 같은) — 그건 반올림이 아니라 거짓말이다. */
  const settle = (key: 'uVal' | 'uRoll' | 'uPull' | 'uCarry' | 'uFund',
                  target: number | null) => {
    if (target == null) return;
    let last = -1;
    for (let i = 0; i < rows.length; i += 1) if (rows[i][key] != null) last = i;
    if (last < 0) return;
    const others = rows.reduce(
      (acc, r, i) => acc + (i === last ? 0 : (r[key] ?? 0)), 0);
    rows[last][key] = target - others;
  };
  settle('uVal', head.uVal);
  settle('uRoll', head.hasTheta ? head.uRoll : null);
  settle('uPull', head.hasPull ? head.uPull : null);
  settle('uCarry', head.hasTheta ? head.uCarry : null);
  settle('uFund', head.uFund);
  return rows;
}
