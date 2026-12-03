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
  /** 엔진이 그 상품을 못 받아서 **연구 계산값**으로 세운 줄이라는 사실.
   *
   * ★각주가 아니라 **그 줄의 툴팁**이다 [지시 2026-12-03]. 카드 밑에 적으면
   *  어느 줄에 걸리는 말인지 읽는 사람이 되짚어야 하고, 각주 한 줄 규칙
   *  (「카드마다 각주는 하나」)의 그 한 자리를 이 말이 먹는다. */
  engineNote?: string | null;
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
  /** `weights` 가 **위험 몫**이라는 사실 — 명목 몫이 아니다.
   *  `weights[key][i]` 는 i 일에 키들 위에서 1 로 더해진다. */
  weightBasis?: 'risk';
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
  /** 이 수를 낸 엔진 — Rateslab 자신이다(남의 덤프를 되읽은 것이 아니다). */
  engine?: 'rateslab';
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

/* ── 시뮬레이션 — **갈아 끼운 적재물** [지시 2026-12-03] ────────────────────
 *
 * 종전 판은 블록 부트스트랩으로 경로를 수천 개 뽑아 **백분위**(5/25/50/75/95)를
 * 보여 줬다. 그 말이 전부 없어졌다 — 이제 Rateslab 이 **시나리오마다 한 경로**를
 * 돌리고, 화면은 그 한 경로의 수를 그대로 적는다.
 *
 * ★그래서 이 파일에는 `method`·`methodNote`·`pool`·`whyNotMethod1`·`ruleMode` 와
 *  백분위·경로수·부트스트랩 모양의 칸이 **하나도 없다**. 타입에 칸을 남겨 두면
 *  언젠가 화면이 그것을 집고, 그 순간 화면이 몬테카를로를 말하게 된다.
 *
 * ★**시나리오 수는 변수다**(3~8). `key` 를 코드에 박지 않는다 — 배열을 돈다.
 */

export type SimScenario = {
  key: string;
  label: string;
  /** 그 시나리오의 충격 한 줄 — 이름 아래 회색으로 선다. */
  shock: string;
  total: number;
  bySleeve: Record<string, number>;
  /** 원 단위, **양수로 담긴 낙폭 크기**. 화면이 손실로 적는다(`eokLoss`). */
  maxDrawdown: number;
  calmar: number | null;
  /** 위험 몫 — `weights[key][i]` 가 키들 위에서 1 로 더해진다. */
  weights: Record<string, number[]>;
  daily: number[];
  reallocations: number;
  bufferSkipped: number;
  /** 스톱이 걸린 날. 안 걸렸으면 `null`. */
  stopDate: string | null;
  path: { week: number; date: string; irs10y: number; trigger: string | null }[];
  /** 경로가 없고 **끝값만** 있는 시나리오. 비중 띠를 그릴 자리가 없다. */
  terminalOnly?: boolean;
  engineNote?: string | null;
};

export type Simulation = {
  generated: string;
  mode: 'sim';
  engine: 'rateslab';
  start: string;
  horizon: { end: string; days: number };
  keys: string[];
  /** `'A|stop'`·`'A|nostop'`·`'C|stop'`·`'C|nostop'`. */
  combos: Record<string, { scenarios: SimScenario[] }>;
  defaultCombo: string;
  assumptions: string[];
  hash: string;
};
