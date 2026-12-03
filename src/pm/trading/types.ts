/* Portfolio Trading 이 읽는 구운 자료의 **모양** [2026-12-03].
 *
 * 여기서 타입을 좁게 다시 적는 까닭: JSON 임포트의 추론 타입은 리터럴까지 들어와
 * 다루기 나쁘고, 무엇보다 **면이 읽는 칸이 무엇인지**가 한자리에 보여야 굽는
 * 스크립트를 고칠 사람이 무엇을 깨는지 안다.
 *
 * ★`sharpe` 는 **없다** [지시 2026-12-03 — 「Do not show Sharpe anywhere on this
 *  view」]. 굽는 쪽도 안 내보내고(`test_portfolio_backtest.py::test_5`), 여기에도
 *  자리가 없다. 타입에 칸을 남겨 두면 언젠가 화면이 그것을 집는다.
 */

/** 원 단위. `null` 은 **못 쟀다**이고 0 이 아니다. */
export type Metrics = {
  annPnl: number | null;
  maxDrawdown: number | null;
  annVol: number | null;
  /** Calmar = 연손익 ÷ |최대낙폭|. MDD 가 0 이면 `null`. */
  calmar: number | null;
  /** 회복 기간(영업일). **`null` = 「회복 안 됨」** · `0` = 「낙폭이 없었다」. */
  recovery: number | null;
  days: number;
};

export type Sleeve = {
  key: string;
  label: string;
  sub: string;
  /** **원래 크기** — 결합 북이 이것으로 섞였으므로 항등식이 이 배열 위에 선다. */
  daily: number[];
  /** 결합 북과 **같은 사전 변동성**으로 맞춘 계열 — 표·그림이 쓴다.
   *  자료층이 낸다(화면에서 곱하면 집계가 두 곳에 산다). */
  dailyScaled: number[];
  /** `dailyScaled = daily × displayScale`. Calmar 는 척도 불변이라 안 바뀐다. */
  displayScale: number;
  /** **배율 먹인** 계열의 지표 — 표가 보여 주는 수. */
  metrics: Metrics;
  /** 원래 크기의 지표. Calmar·회복은 `metrics` 와 **같아야** 한다. */
  nativeMetrics: Metrics;
};

export type Waterfall = {
  rate: number;
  carryRoll: number;
  /** RV 몫만. 못 가르면 `null`. */
  creditSpread: number | null;
  basis: number | null;
  cost: number;
  total: number;
  note: string;
};

export type Variant = {
  id: string;
  method: 'A' | 'C';
  cost: number;
  label: string;
  sub: string;
  daily: number[];
  metrics: Metrics;
  turnover: number;
  weights: Record<string, number[]>;
  gross: number[];
  resets: number[];
  skipped: number[];
  /** 스톱이 걸린 날. 안 걸렸으면 `null`. */
  stopDate: string | null;
  noBuffer: { metrics: Metrics; resets: number; turnover: number };
  waterfall: Waterfall;
};

export type Backtest = {
  generated: string;
  mode: 'backtest';
  inSample: true;
  window: { start: string; end: string; days: number; floor: string };
  dates: string[];
  keys: string[];
  sleeves: Sleeve[];
  variants: Variant[];
  defaultVariant: string;
  bestByCalmar: string;
  buckets: { key: string; label: string }[];
  assumptions: string[];
  /** 슬리브를 같은 척도로 맞췄다는 각주. */
  sameScale: string;
  honesty: {
    sample: string;
    calmarDefn: string;
    rvBasis: string;
    mrSelection: string;
    mrSource: string;
    momentumFresh: string;
    noDenominator: string;
  };
  hash: string;
};
