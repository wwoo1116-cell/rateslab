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
  /** **음수**다 — 낙폭은 손실이고 화면은 **있는 그대로** 적는다
   *  [OWNER 2026-12-03]. `0` 은 「낙폭이 없었다」이고 `null` 은 「못 쟀다」다.
   *
   *  ★이 한 줄이 `sleeves[].metrics`·`nativeMetrics`·`metricsByCost` ·
   *   `noBuffer.metrics` 를 다 덮는다. 화면 쪽에 `Math.abs` 를 두지 않는 것이
   *   규약의 절반이다 — 그러면 부호가 틀린 적재물이 멀쩡한 손실로 세탁된다. */
  maxDrawdown: number | null;
  annVol: number | null;
  /** Calmar = 연손익 ÷ **|최대낙폭|**. 낙폭이 음수로 담기므로 분모의 절댓값이
   *  규약의 일부다 — 음수로 나누면 버는 북의 칼마가 음수로 선다.
   *  낙폭이 **정확히 0** 이면 `null`(「무한히 좋다」가 아니라 못 잰 것이다). */
  calmar: number | null;
  /** 회복 기간(영업일). **`null` = 「회복 안 됨」** · `0` = 「낙폭이 없었다」. */
  recovery: number | null;
  days: number;
};

export type Sleeve = {
  key: string;
  label: string;
  sub: string;
  /** RV 의 「손익 변동 대부분이 국고−IRS 베이시스」 같은 **그 줄만의 발견**.
   *  굽는 쪽이 적재물로 옮겼다(2026-12-03) — 화면이 문장을 안 짓는다. */
  basisNote?: string | null;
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
  /** 비용 수준(`'0.5'`·`'1.0'`·`'2.0'`)마다의 지표 — 표가 **고른 비용의** 줄을
   *  세운다. 슬리브도 비용을 문다(MR·Momentum 은 등록 비용 열, RV 는
   *  `costs.yaml`)므로 `metrics` 한 벌만 보면 손잡이를 돌려도 슬리브 줄이
   *  안 움직인다 — 2026-12-03 에 실제로 그랬다. */
  metricsByCost?: Record<string, Metrics>;
};

/** 손익 원천 — **칸 이름을 코드가 모른다** [지시 2026-12-03 개정].
 *
 * 종전 판은 `rate`·`carryRoll`·`creditSpread`·`basis`·`cost` 다섯 칸을 타입에
 * 박았고, 그래서 화면이 그 다섯을 **이름으로** 집었다. 엔진이 칸을 하나 바꾸면
 * 화면은 조용히 0 을 그리거나 칸을 빠뜨린다.
 *
 * 이제 엔진이 **순서 있는 배열**을 준다. 화면은 받은 대로 돌고, `bars` 의 합이
 * `total` 과 **원 단위까지 같다**는 것이 적재물의 약속이다 — 그래서 합계 막대가
 * 눈에 맞아떨어진다(`guards/portfolio-trading-schema` 가 그 항등식을 잰다). */
export type Waterfall = {
  bars: { key: string; label: string; value: number }[];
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
  /** **총 DV01**(원/bp, 음수 아님) — 슬리브마다 일별. 길이 = `dates.length`.
   *
   *  ★위험 몫(`weights`)과 다른 자다. 몫은 사전 변동성 동일 아래서 구성상
   *   1/3 씩이라 그림으로 그리면 **납작한 띠 셋**이고 아무것도 안 보인다
   *   [지시 2026-12-03]. 움직이는 것은 몫이 아니라 **크기**다. */
  dv01: Record<string, number[]>;
  /** 북 전체 총위험 배율 — **방식 C 만**. A 는 `null`(배율을 안 쓴다). */
  riskScale: number[] | null;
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
  /** 원 단위 **음수** — 낙폭은 손실이고 화면은 **있는 그대로** 적는다
   *  [OWNER 2026-12-03]. `0` 은 「낙폭이 없었다」다.
   *
   *  ★두 적재물이 **같은 쪽**이다. 한때 백테스트만 양수로 담았고, 그래서
   *   「가장 깊은 낙폭」을 고르는 정렬이 **제일 얕은 것**을 집었다(머리줄이
   *   Crisis −0.15억 대신 Base −0.02억을 적고 있었다). 가장 깊은 것은
   *   **최솟값**이다 — `SimulationView::deepestOf` 한 곳이 그 셈을 지고
   *   가드가 같은 함수를 부른다. */
  maxDrawdown: number;
  /** 위험 몫 — `weights[key][i]` 가 키들 위에서 1 로 더해진다. */
  weights: Record<string, number[]>;
  /** 슬리브마다 **주 끝까지의 누적 손익**(원). 길이 = `path.length`.
   *
   *  ★마디가 주 **끝**이라 `cumBySleeve[*].at(-1)` 의 합이 `total` 과 같다 —
   *   그림의 마지막 점과 표의 손익이 어긋나면 한 화면이 자기를 반박한다. */
  cumBySleeve: Record<string, number[]>;
  /** **총 DV01**(원/bp, 음수 아님) — 슬리브마다 주별. 길이 = `path.length`. */
  dv01: Record<string, number[]>;
  /** 북 전체 총위험 배율 — **조합 C 만**. A 는 `null`. */
  riskScale: number[] | null;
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
  /** **둘**이다 — `'A'` · `'C'` [OWNER 2026-12-03 저녁].

   *  `|stop` 차원을 두 번 걷었다. 두 번째 근거는 첫 번째와 **다르다**: 램프를
   *  달력일로 바로잡자 Crisis 의 낙폭이 얕아져 스톱이 16칸 중 **0칸**에서 걸렸고,
   *  `A|stop` 과 `A|nostop` 이 한 원까지 같았다. 2027-05-26 의 그 발동은
   *  고치기 전 램프의 인공물이었다.
   *
   *  ★**스톱 자체는 늘 켜져 있다** — 걷은 것은 손잡이이지 규칙이 아니다.
   *   그래서 `stopDate` 칸은 남고, 사용자가 만든 경유점 경로에서는 설 수 있다. */
  combos: Record<string, { scenarios: SimScenario[] }>;
  defaultCombo: string;
  assumptions: string[];
  hash: string;
};
