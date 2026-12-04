/**
 * 결합 북 적재물 — 화면 다섯이 읽는 **유일한** 모양 (2026-12-04).
 *
 * 이 파일이 계약이다. 백엔드 `backend/app/pfbook.py` 가 이 모양으로 내고,
 * 화면은 이 타입만 본다. 화면이 제 모양을 또 만들면 두 곳이 조용히 갈린다.
 *
 * ★단위 규약 — 어기면 수가 1억 배 틀린다
 *   - 돈은 **원(KRW)**. 「억」은 화면이 포맷할 때만 쓴다(`fmtEok`).
 *   - DV01 은 **원/bp**. 순 DV01 한도 = 30_000_000.
 *   - 금리·변화·문턱은 **bp**.
 *   - 비중·몫은 **0~1 의 분수**(퍼센트가 아니다). 화면이 ×100 한다.
 *   - 분위는 **0~100**.
 *   - `+DV01 = 리시브`(금리 내리면 번다) — 엔진 규약 그대로.
 *   - 낙폭은 **음수**로 내려온다(`maxDrawdown: -1234`) — 기존 적재물 규약과 같다.
 */

/** 전략 셋. 사용자에게 보이는 글자는 「트레이딩 신호」다(슬리브라고 적지 않는다). */
export type StrategyKey = 'rv' | 'mr' | 'momentum';

export const STRATEGY_KEYS: readonly StrategyKey[] = ['rv', 'mr', 'momentum'];

export const STRATEGY_LABEL: Record<StrategyKey, string> = {
  rv: 'RV',
  mr: 'MR',
  momentum: 'Momentum',
};

/** 비용 손잡이 — 화면 오른쪽 알약 셋. */
export type CostMult = 0.5 | 1 | 2;
export const COST_MULTS: readonly CostMult[] = [0.5, 1, 2];

/** 변동성 상태. `high` = 80분위 위, `low` = 20분위 아래. */
export type VolRegime = 'high' | 'mid' | 'low';

// ── 공통 조각 ────────────────────────────────────────────────────────────────

/** 날짜축 계열 한 벌. `dates[i]` 와 `values[i]` 가 짝이다. */
export type Series = {
  dates: readonly string[];
  values: readonly (number | null)[];
};

/** 경로 사건 — 배수 변화·낙폭 절감·재배분. `day` 는 **경과일 오프셋**이다. */
export type PathEvent = {
  day: number;
  date: string;
  /** `volMult` 배수 변화 · `ddCut` 낙폭 절감 · `ddRestore` 복원 · `realloc` 재배분 */
  kind: 'volMult' | 'ddCut' | 'ddRestore' | 'realloc';
  /** 누구에게 일어난 일인가. 북 전체면 `null`. */
  strategy: StrategyKey | null;
  /** 화면에 그대로 세우는 한 줄. 백엔드가 쓴다 — 화면이 문장을 짜지 않는다. */
  text: string;
  from?: number | null;
  to?: number | null;
};

/** 한도 사용 한 줄. `value` 가 `limit` 를 넘으면 `breach` 가 참이다. */
export type LimitRow = {
  key: string;
  label: string;
  value: number;
  limit: number;
  /** 음수도 되는 축인가(순 DV01 처럼). 참이면 축이 ±limit 로 펴진다. */
  signed: boolean;
  breach: boolean;
  unit: 'krwPerBp' | 'krw' | 'frac';
};

// ── 1. 결합 북 ───────────────────────────────────────────────────────────────

export type CombinedKpi = {
  calmar: number | null;
  /** 연손익(원). */
  annualPnl: number;
  /** 최대낙폭(원, **음수**). */
  maxDrawdown: number;
  /** 회복 기간(영업일). `null` 은 **「아직 회복 안 됨」**이고 0 이 아니다. */
  recoveryDays: number | null;
  /** 비용 비중 = 비용 / 총이익(0~1). */
  costShare: number;
  /** 지금 걸린 총위험 배수(변동성 타깃 × 낙폭). */
  riskMult: number;
};

/** 배분 한 줄 — 도넛 두 겹과 표가 같은 수를 읽는다. */
export type AllocationRow = {
  strategy: StrategyKey;
  /** 배정 — ERC × Calmar 기울임 × 50% 천장 뒤의 몫(0~1). */
  assigned: number;
  /** 재배분으로 더하거나 뺀 몫(0~1, 음수 가능). */
  redistribution: number;
  /** 최종 몫(0~1) = `assigned + redistribution`, 한도 깎임 반영. */
  final: number;
};

export type MarketVol = {
  /** 지금 배수. */
  mult: number;
  regime: VolRegime;
  /** 상태 분위(= 둘 중 큰 쪽), 0~100. */
  statePct: number;
  /** 3Y / 10Y 각각의 지금 분위와 20영업일 실현 σ(bp). */
  gauges: readonly {
    tenor: '3Y' | '10Y';
    pct: number;
    volBp: number;
    /** 이 계약이 상태를 만든 쪽인가(= 불리한 쪽). */
    adverse: boolean;
  }[];
  /** 분위 역사 — 3Y · 10Y · 큰 쪽. 하나의 날짜축을 공유한다. */
  history: {
    dates: readonly string[];
    pct3: readonly (number | null)[];
    pct10: readonly (number | null)[];
    state: readonly (number | null)[];
  };
};

/** 월별 위험 비중 — 100% 누적 기둥 하나가 읽는다. */
export type MonthlyWeights = {
  /** `배정` · `Jan`..`Dec` · `현재` — 백엔드가 순서대로 준다. */
  columns: readonly string[];
  /** `rows[strategy][i]` = `columns[i]` 에서 그 전략의 몫(0~1). 열마다 합 = 1. */
  rows: Record<StrategyKey, readonly number[]>;
  /** 기둥 위에 찍는 사건 표시. `column` 은 `columns` 의 색인. */
  markers: readonly { column: number; text: string }[];
};

export type CombinedPayload = {
  asof: string;
  cost: CostMult;
  kpi: CombinedKpi;
  allocation: {
    rows: readonly AllocationRow[];
    /** 이번 주에 무슨 일이 있었나 — 재배분·네팅·교체를 **한 줄**로. 백엔드가 쓴다. */
    note: string;
  };
  /** 누적 손익(원)과 그 아래 낙폭(원, 음수). 같은 날짜축. */
  pnl: {
    dates: readonly string[];
    cum: readonly number[];
    drawdown: readonly number[];
  };
  marketVol: MarketVol;
  limits: {
    rows: readonly LimitRow[];
    /** MR 테너 다리 — 절댓값으로 한도에 걸린다. */
    mrLegs: readonly { tenor: string; dv01: number; limit: number }[];
  };
  monthly: MonthlyWeights;
  /** 성과 — 비용 배수마다 한 벌. 화면이 비용 선 셋을 겹쳐 그린다. */
  performance: readonly {
    cost: CostMult;
    annualPnl: number;
    maxDrawdown: number;
    recoveryDays: number | null;
    calmar: number | null;
  }[];
};

// ── 2. 전략 화면 (RV · MR · Momentum 공통 + 전략별 보유) ──────────────────────

export type StrategyHeader = {
  /** 최종 위험 몫(0~1)과 배정 몫(0~1), 그 차이. */
  finalRisk: number;
  assigned: number;
  delta: number;
  calmar: number | null;
  annualPnl: number;
  maxDrawdown: number;
  recoveryDays: number | null;
};

/** RV 보유 한 줄. */
export type RvHolding = {
  key: string;
  name: string;
  /** 종류/등급 — 「여전채 AA+」처럼 한 칸에 적는다. */
  kind: string;
  tenor: string;
  /** 수익률(%) */
  yieldPct: number;
  /** Cheap σ — ★**미보정**이다(버킷당 30거래 미달). 화면이 그렇게 적는다. */
  cheapSigma: number;
  /** 3개월 캐리(원) */
  carry3m: number;
  dv01: number;
  /** 액면(원) */
  amount: number;
  entryDate: string;
  pnl: number;
};

/** MR 보유 한 줄. MR 내부 규칙은 **안 바뀌었다**. */
export type MrHolding = {
  key: string;
  series: string;
  /** 다리 구성 — 「IRS 3Y 수취 / KTB 3Y 매도」처럼. */
  legs: string;
  currentZ: number;
  entryZ: number;
  entryDate: string;
  daysHeld: number;
  legDv01: number;
  pnl: number;
};

/** MR 25계열 현재 z — 막대 하나. */
export type MrZBar = {
  series: string;
  z: number;
  state: 'held' | 'waiting' | 'none';
};

/** Momentum 보유 한 줄. */
export type MomHolding = {
  key: string;
  tenor: '3Y' | '10Y';
  dv01: number;
  entryRatePct: number;
  currentRatePct: number;
  entryDate: string;
  pnl: number;
};

/** 신호 균형 — 발산 막대 하나. `value` 는 −1..+1, **금리 방향**이다. */
export type SignalBar = {
  key: string;
  label: string;
  value: number;
  /** 바탕 자료 이름 — 「NEER 수출가중 바스켓」처럼 실제 계열을 적는다. */
  source?: string;
};

/** 최근 거래 한 줄. `reason` 은 백엔드가 쓴 문장이다. */
export type TradeRow = {
  date: string;
  instrument: string;
  /** 치고 난 뒤의 ΔDV01(원/bp). 부호가 방향이다. */
  deltaDv01: number;
  cost: number;
  reason: string;
};

export type DrawdownPanel = {
  dates: readonly string[];
  drawdown: readonly number[];
  /** `D_s` — 표본내 MDD 의 절반. **양수 문턱**이고 화면이 점선 빨강으로 긋는다. */
  threshold: number;
  /** 지금 걸려 있나. */
  cut: boolean;
  /** 규칙 한 줄 — 백엔드가 쓴다. */
  rule: string;
};

export type StrategyPayload = {
  asof: string;
  cost: CostMult;
  strategy: StrategyKey;
  header: StrategyHeader;
  pnl: { dates: readonly string[]; cum: readonly number[] };
  limits: readonly LimitRow[];
  drawdown: DrawdownPanel;
  trades: readonly TradeRow[];
  /** 전략마다 하나만 채워진다. */
  rv?: {
    holdings: readonly RvHolding[];
    waiting: readonly { key: string; name: string; why: string }[];
    totals: { dv01: number; amount: number; pnl: number; carry3m: number };
    /** ★미보정 표기 — 화면이 이 문장을 그대로 세운다. */
    calibrationNote: string;
  };
  mr?: {
    holdings: readonly MrHolding[];
    zBars: readonly MrZBar[];
    /** 진입선 ±2 — 화면이 점선으로 긋는다. */
    entryZ: number;
    /** 「MR 내부 규칙은 바뀌지 않았어요」 한 줄. */
    unchangedNote: string;
    blockMult: number;
  };
  momentum?: {
    holdings: readonly MomHolding[];
    trend: readonly SignalBar[];
    macro: readonly SignalBar[];
    target: readonly { tenor: '3Y' | '10Y'; targetDv01: number; heldDv01: number }[];
    /** 비대칭 방 — 리시브/페이 각각 양수 크기. */
    room: { receive: number; pay: number; othersNet: number };
  };
};

// ── 3. 시뮬레이션 ────────────────────────────────────────────────────────────

export type ScenarioKey = 'base' | 'bull' | 'bear' | 'crisis';

export const SCENARIO_LABEL: Record<ScenarioKey, string> = {
  base: 'Base',
  bull: 'Bull',
  bear: 'Bear',
  crisis: 'Crisis',
};

export type Scenario = {
  key: ScenarioKey;
  label: string;
  /** 총손익(원). */
  pnl: number;
  maxDrawdown: number;
  /** 한 줄 설명 — 「10년이 50bp 내린다」처럼. */
  blurb: string;
  /** 경로의 금리(%) — 3Y · 10Y. */
  path: {
    dates: readonly string[];
    rate3y: readonly number[];
    rate10y: readonly number[];
  };
  /** 주마다 다시 배분된 위험 비중(0~1). `dates` 는 주 시작일. */
  weeklyWeights: {
    dates: readonly string[];
    rows: Record<StrategyKey, readonly number[]>;
  };
  /** 배수 경로 — 같은 주 날짜축. */
  multPath: readonly number[];
  /** 전략별 손익(원). */
  byStrategy: Record<StrategyKey, number>;
  events: readonly PathEvent[];
};

export type SimulationPayload = {
  asof: string;
  cost: CostMult;
  scenarios: readonly Scenario[];
  /** 근거 한 줄 — 몬테카를로도 부트스트랩도 아니라는 사실을 적는다. */
  basisNote: string;
};
