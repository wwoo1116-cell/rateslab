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

// ── v2 전제 [OWNER 2026-12-04 D-16] ─────────────────────────────────────────
//
// RV 는 **상시 캐리 북**이다 — 현금 1,000억을 늘 다 쓰고(100억 10장), 배분기·
// 낙폭 통제·변동성 타깃이 **줄이지 않는다**. 신호는 「어느 채권을 담을까」와
// 「갈아탈까」만 고른다. 오버레이(MR·Momentum)만 배분기가 건드린다.

/** RV 캐리 북 — 늘 10장. 화면은 이것을 「고정」으로 적는다. */
export type RvBook = {
  /** 장수. 늘 10 이어야 한다(100억 × 10 = 1,000억). */
  lots: number;
  /** 액면 합(원) = 1,000억. */
  notional: number;
  /** 원/bp. 목표 3,000만 ±15%. */
  dv01: number;
  /** 평균 듀레이션(년). 목표 **0.8~1.2** [OWNER 2026-12-08]. */
  durationY: number;
  /** 늘 참 — 배분기가 안 건드린다는 사실을 화면이 적는다. */
  fixed: true;
  /** 현재 보유가 정해진 날 = **마지막으로 끝난** 월 결정 [OWNER 2026-12-08]. */
  asof?: string | null;
  /** 한 종목의 최대 비중(0~1). 절반을 넘을 수 없다. */
  maxShare?: number | null;
  /** 제약을 다 못 지킨 달이면 그 까닭 — **숨기지 않는다**. */
  shortfall?: string | null;
  /**
   * **잠정** 다음 선택 — 아직 안 끝난 달의 것.
   *
   * 미완성 달의 결정일은 「자료의 끝날」이라 날마다 움직인다(2026-12 실측:
   * 나흘에 네 번). 그래서 북에 안 넣고 이 칸으로 따로 오며, 화면은 기준일과
   * 「월말에 확정돼요」를 함께 적는다. 달이 끝났으면 `null` 이다.
   */
  provisional?: {
    asof: string;
    note: string;
    avgDuration: number | null;
    dv01: number;
    notional: number;
    lotsTotal: number;
    maxShare: number | null;
    shortfall?: string | null;
    holdings: {
      key: string; name: string; kind: string; grade: string | null;
      tenor: string; lots: number; amount: number; dv01: number;
    }[];
  } | null;
};

/** 오버레이 — MR + Momentum 만. 제 순 한도가 따로 있다. */
export type Overlay = {
  /** 오버레이 순 DV01(원/bp, 부호 있음). */
  net: number;
  /** ±3,000만. */
  limit: number;
  /** MR 순(≈0). */
  mrNet: number;
  /** Momentum 이 쓸 수 있는 방 — 양쪽 다 양수 크기. */
  room: { receive: number; pay: number };
};

/** 북 전체 DV01 — RV + 오버레이. 천장은 6,000만. */
export type BookDv01 = {
  rv: number;
  overlay: number;
  total: number;
  limit: number;
};

/** RV 손익의 네 조각 — 각각 계열이다(원, 누적). */
export type RvPnlParts = {
  dates: readonly string[];
  carry: readonly number[];
  roll: readonly number[];
  rate: readonly number[];
  spread: readonly number[];
};

/**
 * 패널마다 **한 줄**. 「무엇을 들고 있고 왜 그런가」를 수와 함께 적는다.
 *
 * ★차트 설명이 아니다. Strategy > Momentum 머리말이 기준이다:
 *  「지금 포지션 3Y·10Y 페이 유지 · 금일 주문 없음 · 차이가 무거래 밴드 안 …」
 * 백엔드가 **자료에서 날마다 계산**한다(코드에 틀만, 수를 박지 않는다).
 * 70자 안팎, 절은 ` · ` 로 가른다. 규칙 설명은 ⓘ 와 REPORT 에만.
 */
/** 비용 근거 한 줄 + 미검증 섹터 문장(없으면 `null`). 둘 다 굽는 쪽이 짠다. */
export type CostBasis = { basis: string; unvalidated: string | null };

export type DecisionLines = Partial<Record<
  | 'allocation' | 'limits' | 'marketVol' | 'pnl' | 'monthly'
  | 'rvHoldings' | 'rvDrawdown' | 'mrHoldings' | 'momHoldings' | 'overlayDrawdown'
  /** 「최근 거래」·「예산 변경 이력」 패널의 한 줄 [OWNER 2026-12-08 · D-32 ①]. */
  | 'trades',
  string>>;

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

/** 배분 한 줄 — 도넛 두 겹과 표가 같은 수를 읽는다.
 *  `strategy` 가 `'unused'` 면 **천장에 걸려 아무도 못 받은 몫**이다. */
export type AllocationRow = {
  strategy: StrategyKey | 'unused';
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
  /** v2: RV 캐리 북(고정) · 오버레이 · 북 전체 DV01 · 패널별 결정 한 줄. */
  rvBook: RvBook;
  overlay: Overlay;
  bookDv01: BookDv01;
  decisionLines: DecisionLines;
  kpi: CombinedKpi;
  allocation: {
    rows: readonly AllocationRow[];
    /** 이번 주에 무슨 일이 있었나 — 재배분·네팅·교체를 **한 줄**로. 백엔드가 쓴다.
     *  ★화면은 이 문장을 **안 쓴다**(카피 패스) — ⓘ 안으로 갔다. */
    note: string;
    /** 구간 전체 교체 건수. 배분 패널의 셋째 줄이 이 수를 적는다. */
    replaceCount: number | null;
  };
  /** 누적 손익(원)과 그 아래 낙폭(원, 음수). 같은 날짜축. */
  pnl: {
    dates: readonly string[];
    cum: readonly number[];
    drawdown: readonly number[];
    /** 신호별 누적(북 척도) — 목업의 네 선 중 셋. */
    byStrategy: Record<StrategyKey, readonly number[]>;
  };
  /** KPI 칸 옆 작은 계열 — 지표 이름 → 60점. */
  spark: Record<string, readonly number[]>;
  marketVol: MarketVol;
  limits: {
    rows: readonly LimitRow[];
    /** MR 테너 다리 — 절댓값으로 한도에 걸린다. */
    mrLegs: readonly { tenor: string; dv01: number; limit: number }[];
  };
  monthly: MonthlyWeights;
  /** 성과 표 — **전략 행**이다(결합 북 + 셋). 비용은 알약이 진다(목업). */
  perfRows: readonly {
    key: string;
    label: string;
    annualPnl: number;
    maxDrawdown: number;
    recoveryDays: number | null;
    calmar: number | null;
  }[];
  /** 성과 패널 아래 두 줄 — 거래비용(음수)과 상계로 줄인 몫(%). */
  costTotals: { traded: number; savedPct: number };
  /** ★대사(N1) — 전략 기여 합이 결합 손익과 어떻게 맞는가. 화면이 한 줄로 세운다. */
  bridge: {
    contributions: Record<StrategyKey, number>;
    sumContrib: number;
    bookCost: number;
    combined: number;
    /** 남는 차이(원). 0 에 가까워야 한다. */
    residual: number;
    text: string;
  };
  /** 비용 비중의 **분해**(N2) — 신호 자신 + 북 층, 총이익 대비. */
  /** 비용의 **근거** — 굽는 쪽이 `pf0/costs.yaml` 에서 만든다 [OWNER 2026-12-08].
   *
   *  화면이 숫자를 손으로 적지 않는다. 종전에는 요약 띠가 「0.5bp · 크레딧 2bp」를
   *  글자로 박고 있었고 그 「2bp」는 D-28 이 폐기한 **왕복 자리값**이었다(실측의
   *  절반). `unvalidated` 는 실측 표본에 없는 섹터를 말하는 문장이고, 없으면
   *  `null` 이다 — 없는데 문장을 세우면 거짓이 된다. */
  costs?: CostBasis;
  costBreakdown: {
    ownCost: number;
    bookCost: number;
    gross: number;
    /** (ownCost + bookCost) / gross. KPI 의 「비용 비중」이 이 수다. */
    share: number;
  };
  /** 비용 배수마다의 요약 — 지금 화면은 안 쓰지만 적재물에 남긴다. */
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
  /** ★**북 안에서의 기여**(원/년, 북 척도). 전략 단독 수가 아니다 —
   *  셋의 합 − 북 층 비용 ± 네팅 = 결합 북 손익이 되는 그 수다(N1). */
  contribution: number;
  calmar: number | null;
  annualPnl: number;
  maxDrawdown: number;
  recoveryDays: number | null;
};

/** RV 보유 한 줄 — **헤지 없는 현금 크레딧**이다 [OWNER 2026-12-04 A].
 *
 * IRS 헤지 레그는 RV 북에서 **빠졌다**. 그래서 이 줄은 전부 채권이고,
 * 현금 사용 = 이 줄들의 `amount` 합이다(IRS 명목은 현금을 안 쓴다).
 *
 * `null` 인 칸은 **화면이 열을 통째로 뺀다** — 「n/a」를 세우지 않는다.
 */
export type RvHolding = {
  key: string;
  /** 읽을 수 있는 이름 — 「은행채 AAA 1Y」. 내부 코드(BD/CB1)를 그대로 쓰지 않는다. */
  name: string;
  /** 등급 — 「AAA」. */
  grade: string | null;
  /** 종류 — 「은행채」. */
  kind: string;
  tenor: string;
  /** 수익률(%) */
  yieldPct: number | null;
  /** 싸다(σ) — 같은 섹터·테너·등급 대비 스프레드 z. **미보정**(순위용). */
  zScore: number | null;
  /** 3개월 캐리(원) = carry + roll */
  carry3m: number | null;
  /** 원/bp */
  dv01: number;
  /** 액면(원). **100억의 배수**다. */
  amount: number;
  /** 장수 — 100억이 1장. */
  lots: number;
  /** 실제 진입일. 모르면 `null`(굽는 날짜를 쓰지 않는다). */
  entryDate: string | null;
  /** 진입 후 손익(원). */
  pnl: number | null;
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

/** 거래 구분 — 들어감/나감/갈아탐. */
export type TradeKind = '진입' | '청산' | '교체';

/** 최근 거래 한 줄. `reason` 은 백엔드가 쓴 문장이다.
 *
 * ★`deltaDv01`·`cost` 가 **`null` 일 수 있다.** 지금 이 줄들은 북 층의 사건
 *  (낙폭 절감·복원)에서 오고, 그 사건에는 체결 수량이 없다. 0 을 적으면
 *  「안 쳤다」로 읽히는데 사실은 **「모른다」**다 — 화면이 「—」로 세운다.
 *  전략 안쪽 체결이 적재물에 실리면 그때 수가 들어온다. */
export type TradeRow = {
  date: string;
  instrument: string;
  /** 진입/청산/교체. */
  kind: TradeKind | null;
  /** 액면(원). */
  amount: number | null;
  /** 치고 난 뒤의 ΔDV01(원/bp). 부호가 방향이다. `null` = 모름. */
  deltaDv01: number | null;
  /** 「−131만 → −5만」 꼴로 적기 위한 앞뒤 값(원/bp). */
  dv01From: number | null;
  dv01To: number | null;
  /** 페이/리시브/매수/매도. */
  direction: string | null;
  /** 체결 금리 또는 수익률(%). */
  rate: number | null;
  /** 계기 — 신호 발생 / 크기 조정 / 교체 / 청산 / 예산 절반 / 예산 복원. */
  trigger: string | null;
  cost: number | null;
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
  /** ★**기여 계열**(북 척도, 제 비용 뺀 뒤). 화면의 모든 손익이 이것을 읽는다 —
   *  탭 KPI · 손익 차트 · 누적 손익의 선 · 성과 표가 같은 수를 본다. */
  pnl: { dates: readonly string[]; cum: readonly number[] };
  decisionLines: DecisionLines;
  /** RV 화면이 비용 근거·미검증 문장을 세우는 자리 — 결합과 같은 꼴. */
  costs?: CostBasis;
  /** RV 만 — 손익 네 조각(이자·롤·금리·스프레드). */
  rvParts?: RvPnlParts;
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
    /** 현재 보유가 정해진 날 = **마지막으로 끝난** 월 결정 [OWNER 2026-12-08]. */
    asof?: string | null;
    /** 그 북의 평균 듀레이션(년) — 제약은 0.8~1.2. */
    avgDuration?: number | null;
    /** 한 종목 최대 비중(0~1) — 절반을 넘을 수 없다. */
    maxShare?: number | null;
    /** 제약을 다 못 지킨 달이면 그 까닭. 숨기지 않는다. */
    shortfall?: string | null;
    /** **잠정** 다음 선택(미완성 달). 모양은 `RvBook['provisional']` 과 같다. */
    provisional?: RvBook['provisional'];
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

// ── 3. 시뮬레이션은 이 계약에 없다 [OWNER 2026-12-04 12:xx] ────────────────────
//
// 「시뮬레이션은 오늘 것을 그대로 두라」는 지시로 범위에서 빠졌다. 새 서브탭의
// 「시뮬레이션」 칸은 **기존 화면을 그대로 띄운다**(`src/pm/trading/SimulationView`),
// 그래서 여기에 적재물 모양이 없다. `/api/pf-sim/*` 와 그 엔진도 안 건드린다.
//
// 되살리려면: 이 자리에 `Scenario`·`PathEvent`·`SimulationPayload` 를 다시 두고
// `mock.ts` 의 `mockSimulation` 과 `API.md` 의 셋째 끝점을 함께 되살린다.
// 지운 판은 커밋 a71f1976 에 있다.
