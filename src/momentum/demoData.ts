/* Momentum 개정면이 읽는 적재물 — **갈아 끼우는 자리 한 곳** [2026-12-03].
 *
 * 면은 엔진을 안 부른다. 원천이 셋이고 그 셋이 여기 세 줄에 모여 있다:
 *
 *   ① `src/momentum/history.json`         매매 이력 — 날마다의 금리·보유 DV01·거래
 *      ← `backend/scripts/momentum_sleeve_history.py` 가 굽는다(그 머리에 원천)
 *   ② `src/data/portfolio-backtest.json`  **엔진 실가격 손익** — 누적 손익·성과
 *      ← `sleeves[key='momentum'].daily[]` × `dates[]`. 다른 레인이 굽는 파일이고
 *        이 레인은 **읽기만** 한다.
 *   ③ `/api/momentum/sleeve`(라이브)       오늘 — 신호·테마·주문. `api.ts` 가 진다.
 *
 * ## 왜 손익만 ② 에서 오나
 *
 * ② 가 **엔진이 다시 가격한** 계열이다(`portfolio_backtest.py::momentum_sleeve` —
 * 「Rateslab 엔진으로 다시 가격한다」). ① 의 CSV 에는 손익 칸이 아예 없다
 * (pv01·dv01·face·margin 뿐). 그래서 그림 ⓒ 와 「성과」가 ② 를 읽는다.
 *
 * ⚠**창이 다르다.** ② 는 2023-11-13 부터다(그 굽기의 `FLOOR` — 지시가 못박은 수).
 *  ① 은 2017-01-06 부터다. 「전체」 창에서 손익선이 왼쪽에서 늦게 시작하는 것은
 *  **없는 자료를 안 지어낸 것**이고, 왼쪽 카드의 각주가 그 날짜를 적는다.
 *
 * ## 성과의 산술은 **구운 쪽과 같은 식**이다
 *
 * `Calmar = 연손익 ÷ |최대낙폭|`(둘 다 원) — ② 의 `honesty.calmarDefn` 그 문장이고
 * `annPnl = 평균 × 252` 도 그 굽기의 식이다(`portfolio_backtest.py::BARS`).
 *
 * ★**낙폭은 음수로 담는다**(`maxDrawdown = min(−(peak − cum))`) [오너 2026-12-03].
 *  구운 JSON 은 낙폭을 **크기**(양수)로 담지만 이 층은 안 그런다 — 크기로 담으면
 *  부호를 화면이 붙이게 되고, 서식 함수가 부호를 안 보는 순간 「+0.26억」이 손실색을
 *  입고 선다(결함 D1: 시뮬 머리글이 **가장 얕은** 시나리오를 가장 깊다고 불렀다).
 *  ⚠칼마의 가드는 `mdd !== 0` 이다. `mdd > 0` 은 부호를 뒤집은 날 **영원히 거짓**이
 *  되어 칼마를 전부 조용히 `null` 로 만든다(`portfolio_backtest.py:92` 의 그 덫).
 *
 * 같은 계열을 **창만 갈라** 두 줄로 세우므로
 * 두 줄이 같은 자(尺)를 쓴다 — 한 줄은 라이브 payload 에서, 다른 줄은 구운
 * JSON 에서 가져오면 두 줄의 척도가 달라진다(실측: ② 의 `displayScale` 1.5805).
 */

import backtestJson from '@/data/portfolio-backtest.json';

import historyJson from './history.json';

/** 하루에 한 거래 — 등록 규칙의 `trade` 깃발이 참인 날(굽는 쪽 머리 §거래의 정의). */
export interface HistTrade {
  date: string;
  tenor: string;
  /** 보유 **액면**(₩, 부호 있음) — 치기 전 / 친 뒤. */
  faceFrom: number;
  faceTo: number;
  /** 보유 **순 DV01**(₩/bp, 부호 있음) — 치기 전 / 친 뒤. */
  dv01From: number;
  dv01To: number;
  /** 친 크기(₩, 부호 있음). 음수면 더 페이하고 양수면 더 리시브한다. */
  order: number;
  /** 그날 IRS par 금리(%). 고시가 없는 날(휴일)은 `null` — 0 이 아니다. */
  rate: number | null;
  /** 부호가 바뀌었나 — 방향 전환이냐 크기 조정이냐. */
  flip: boolean;
}

export interface MomentumHistory {
  generated: string;
  source: Record<string, string>;
  tenors: string[];
  bandFrac: number;
  bandFrom: string;
  minTicket: number;
  dates: string[];
  rate: Record<string, (number | null)[]>;
  dv01: Record<string, number[]>;
  pv01: Record<string, number[]>;
  targetFace: Record<string, number[]>;
  heldFace: Record<string, number[]>;
  heldDv01: Record<string, number[]>;
  band: number[];
  bandLast: number;
  trades: HistTrade[];
}

/* JSON 임포트의 추론 타입은 리터럴까지 들어와 다루기 나쁘다 — 캐스트는 **여기
   한 번**이다(`pm/trading/data.ts` 의 그 근거). */
export const HIST = historyJson as unknown as MomentumHistory;

/** 엔진 실가격 손익 — ② 의 모멘텀 슬리브. `dates` 와 **같은 길이**다. */
export const PNL: { dates: string[]; daily: number[]; sub: string } = (() => {
  const bt = backtestJson as unknown as {
    dates: string[];
    sleeves: { key: string; sub: string; daily: number[] }[];
  };
  const s = bt.sleeves.find((x) => x.key === 'momentum');
  return { dates: bt.dates, daily: s?.daily ?? [], sub: s?.sub ?? '' };
})();

/** 창 손잡이 — 그림 셋이 **같은 축**을 쓰므로 자르는 자리도 하나다. */
export type Span = '1Y' | '3Y' | 'ALL';

/** 거래일 수로 센다 — 축이 IRS 고시 달력이라 봉 수가 곧 거래일이다
 *  (`app/sleeve.py::HISTORY_DAYS` 가 같은 근거로 60 **거래일**을 쓴다). */
export const SPAN_BARS: Record<Span, number> = { '1Y': 252, '3Y': 756, ALL: Infinity };

/** 창의 시작 순번 — `HIST.dates` 기준. */
export function spanFrom(span: Span): number {
  const n = HIST.dates.length;
  return span === 'ALL' ? 0 : Math.max(0, n - SPAN_BARS[span]);
}

/** 그 날짜의 누적 손익 — ② 의 일별을 앞에서부터 더한다. 창 밖(② 가 시작하기
 *  전)은 `null` 이다: 0 으로 적으면 「그때 손익이 0 이었다」라는 딴 사실이 된다. */
export function cumPnlByDate(dates: readonly string[]): (number | null)[] {
  const cum = new Map<string, number>();
  let run = 0;
  for (let i = 0; i < PNL.dates.length; i += 1) {
    run += PNL.daily[i] ?? 0;
    cum.set(PNL.dates[i]!, run);
  }
  /* 손익 계열에 없는 날(휴일 유령 행)은 **앞으로 끌어온다** — 누적은 계단이라
     그 전날 값이 그날의 사실이다. 계열이 시작하기 전은 `null` 로 남는다. */
  let last: number | null = null;
  return dates.map((d) => {
    if (d < PNL.dates[0]!) return null;
    const v = cum.get(d);
    if (v != null) last = v;
    return last;
  });
}

export interface WindowStats {
  days: number;
  annPnl: number;
  maxDrawdown: number;
  calmar: number | null;
  ulcer: number;
  martin: number | null;
  sharpe: number | null;
  /** 누적 — 「등록 후 손익」이 읽는 값. */
  total: number;
  start: string;
  end: string;
}

/** 일별 손익 한 토막의 성적 — 식은 구운 쪽과 **같다**(파일 머리 §산술). */
export function statsOf(from: string, to: string): WindowStats | null {
  const xs: number[] = [];
  let start = '';
  let end = '';
  for (let i = 0; i < PNL.dates.length; i += 1) {
    const d = PNL.dates[i]!;
    if (d < from || d > to) continue;
    if (!start) start = d;
    end = d;
    xs.push(PNL.daily[i] ?? 0);
  }
  if (xs.length < 2) return null;
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = Math.sqrt(
    xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (xs.length - 1),
  );
  let cum = 0;
  let peak = 0;
  let mdd = 0;
  let sq = 0;
  for (const v of xs) {
    cum += v;
    peak = Math.max(peak, cum);
    const dd = peak - cum;
    /* ★낙폭은 **음수로 담는다**(위 §부호). 크기로 담고 화면에서 부호를 붙이면
       서식 함수가 부호를 안 보는 순간 「+0.26억」이 손실색으로 선다 — 결함 D1. */
    mdd = Math.min(mdd, -dd);
    sq += dd * dd;
  }
  const ulcer = Math.sqrt(sq / xs.length);
  const annPnl = mean * 252;
  return {
    days: xs.length,
    annPnl,
    maxDrawdown: mdd,
    /* ⚠`mdd > 0` 으로 막으면 **부호를 뒤집은 날 영원히 거짓**이 되어 칼마가 전부
       조용히 `null` 이 된다(`portfolio_backtest.py:92` 에 그 덫이 있다). */
    calmar: mdd !== 0 ? annPnl / Math.abs(mdd) : null,
    ulcer,
    martin: ulcer > 0 ? annPnl / ulcer : null,
    sharpe: sd > 0 ? (mean / sd) * Math.sqrt(252) : null,
    total: cum,
    start,
    end,
  };
}

/** 그 테너의 거래 — 새것부터. */
export function tradesOf(tenor: string): HistTrade[] {
  return HIST.trades.filter((t) => t.tenor === tenor).slice().reverse();
}

/** **다음 거래까지의 손익** — 이 거래일(포함)부터 다음 거래일 전날까지의 합.
 *
 *  마지막 거래는 「지금까지」다(다음 거래가 아직 없다). 계열이 시작하기 전의
 *  구간은 `null` — ② 의 창(2023-11-13~) 밖이라 **없는 수**다. */
export function pnlUntilNext(tenor: string, date: string): number | null {
  const all = HIST.trades.filter((t) => t.tenor === tenor).map((t) => t.date);
  const i = all.indexOf(date);
  if (i < 0) return null;
  const next = all[i + 1];
  if (date < PNL.dates[0]!) return null;
  let sum = 0;
  let seen = false;
  for (let k = 0; k < PNL.dates.length; k += 1) {
    const d = PNL.dates[k]!;
    if (d < date) continue;
    if (next != null && d >= next) break;
    seen = true;
    sum += PNL.daily[k] ?? 0;
  }
  return seen ? sum : null;
}

/** 지금 방향이 며칠째인가 — 보유 DV01 의 **부호가 안 바뀌고 이어진 봉 수**
 *  (`app/sleeve.py::_hold_days` 와 같은 셈법). 0 은 방향이 아니라 끊는다. */
export function holdBars(tenor: string): { bars: number; since: string; side: number } {
  const xs = HIST.heldDv01[tenor] ?? [];
  const side = Math.sign(xs[xs.length - 1] ?? 0);
  let n = 0;
  for (let i = xs.length - 1; i >= 0; i -= 1) {
    if (Math.sign(xs[i]!) !== side) break;
    n += 1;
  }
  return { bars: n, since: HIST.dates[HIST.dates.length - n] ?? '', side };
}
