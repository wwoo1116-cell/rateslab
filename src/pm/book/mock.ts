/**
 * 결합 북 **모형 자료** — 화면을 백엔드 없이 세우기 위한 것 (2026-12-04).
 *
 * ★이것은 가짜다. 엔진이 붙으면 `api.ts` 가 진짜를 가져오고 이 파일은
 *  개발용 폴백으로만 남는다. **화면에 「모형」이라고 적는 일은 컨테이너가 한다** —
 *  낱장 패널은 제가 가짜를 보는지 모른다(그래야 진짜로 바꿀 때 안 고친다).
 *
 * 모양은 `types.ts` 가 정한 그대로다. 수는 실제 규모에 맞췄다:
 * 현금 1,000억 · 순 DV01 한도 3,000만원/bp · 일간 σ 100만원짜리 북.
 */
import {
  type CombinedPayload,
  type CostMult,
  type Scenario,
  type ScenarioKey,
  type SimulationPayload,
  type StrategyKey,
  type StrategyPayload,
} from './types';

const ASOF = '2026-12-03';

/** 되풀이 가능한 난수 — 모형이 새로 고칠 때마다 달라지면 눈으로 비교할 수 없다. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function businessDays(n: number, end = ASOF): string[] {
  const out: string[] = [];
  const d = new Date(end + 'T00:00:00Z');
  while (out.length < n) {
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return out.reverse();
}

/** 누적 손익 한 벌 — 추세 + 흔들림, 그리고 중간에 낙폭 하나. */
function walk(n: number, seed: number, drift: number, vol: number): number[] {
  const r = rng(seed);
  const out: number[] = [];
  let v = 0;
  for (let i = 0; i < n; i += 1) {
    const shock = i > n * 0.55 && i < n * 0.68 ? -vol * 1.8 : 0;
    v += drift + (r() - 0.5) * 2 * vol + shock;
    out.push(Math.round(v));
  }
  return out;
}

function drawdownOf(cum: readonly number[]): number[] {
  let peak = -Infinity;
  return cum.map((v) => {
    peak = Math.max(peak, v);
    return Math.round(v - peak);
  });
}

const N = 260;
const DATES = businessDays(N);

// ── 결합 북 ──────────────────────────────────────────────────────────────────
export function mockCombined(cost: CostMult = 1): CombinedPayload {
  const cum = walk(N, 11, 520_000, 2_600_000).map((v) => Math.round(v / cost ** 0.4));
  const dd = drawdownOf(cum);
  const r = rng(7);
  const pct3 = DATES.map((_, i) => Math.round((30 + 55 * Math.abs(Math.sin(i / 37)) + r() * 8) * 10) / 10);
  const pct10 = DATES.map((_, i) => Math.round((25 + 60 * Math.abs(Math.sin(i / 29 + 1)) + r() * 8) * 10) / 10);
  const state = pct3.map((v, i) => Math.max(v, pct10[i]));
  const last = N - 1;

  return {
    asof: ASOF,
    cost,
    kpi: {
      calmar: 1.84,
      annualPnl: cum[last],
      maxDrawdown: Math.min(...dd),
      recoveryDays: 47,
      costShare: 0.113 * cost,
      riskMult: 0.82,
    },
    allocation: {
      rows: [
        { strategy: 'rv', assigned: 0.34, redistribution: -0.06, final: 0.28 },
        { strategy: 'mr', assigned: 0.38, redistribution: 0.04, final: 0.42 },
        { strategy: 'momentum', assigned: 0.28, redistribution: 0.02, final: 0.30 },
      ],
      note:
        'RV 가 예산의 18% 를 못 써서 MR·Momentum 에 비례로 넘겼어요. ' +
        '네팅으로 IRS 3Y 주문이 상쇄돼 비용 1,240만원을 아꼈고, RV 교체는 한 건이에요.',
    },
    pnl: { dates: DATES, cum, drawdown: dd },
    marketVol: {
      mult: 0.82,
      regime: 'high',
      statePct: state[last],
      gauges: [
        { tenor: '3Y', pct: pct3[last], volBp: 4.1, adverse: pct3[last] >= pct10[last] },
        { tenor: '10Y', pct: pct10[last], volBp: 5.6, adverse: pct10[last] > pct3[last] },
      ],
      history: { dates: DATES, pct3, pct10, state },
    },
    limits: {
      rows: [
        { key: 'net', label: '순 델타', value: 18_400_000, limit: 30_000_000, signed: true, breach: false, unit: 'krwPerBp' },
        { key: 'rv', label: 'RV', value: 11_200_000, limit: 30_000_000, signed: true, breach: false, unit: 'krwPerBp' },
        { key: 'momentum', label: 'Momentum', value: 7_200_000, limit: 30_000_000, signed: true, breach: false, unit: 'krwPerBp' },
        { key: 'cash', label: '현금', value: 71_800_000_000, limit: 100_000_000_000, signed: false, breach: false, unit: 'krw' },
      ],
      mrLegs: [
        { tenor: '3Y', dv01: 22_100_000, limit: 30_000_000 },
        { tenor: '5Y', dv01: 9_400_000, limit: 30_000_000 },
        { tenor: '10Y', dv01: 27_900_000, limit: 30_000_000 },
      ],
    },
    monthly: {
      columns: ['배정', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', '현재'],
      rows: {
        rv: [0.34, 0.33, 0.32, 0.30, 0.31, 0.29, 0.27, 0.26, 0.28, 0.29, 0.30, 0.29, 0.28, 0.28],
        mr: [0.38, 0.37, 0.38, 0.40, 0.39, 0.42, 0.45, 0.47, 0.44, 0.43, 0.41, 0.42, 0.42, 0.42],
        momentum: [0.28, 0.30, 0.30, 0.30, 0.30, 0.29, 0.28, 0.27, 0.28, 0.28, 0.29, 0.29, 0.30, 0.30],
      },
      markers: [{ column: 7, text: 'MR 낙폭 절감' }],
    },
    performance: [
      { cost: 0.5, annualPnl: Math.round(cum[last] * 1.09), maxDrawdown: Math.min(...dd), recoveryDays: 41, calmar: 2.01 },
      { cost: 1, annualPnl: cum[last], maxDrawdown: Math.min(...dd), recoveryDays: 47, calmar: 1.84 },
      { cost: 2, annualPnl: Math.round(cum[last] * 0.82), maxDrawdown: Math.round(Math.min(...dd) * 1.05), recoveryDays: 63, calmar: 1.44 },
    ],
  };
}

// ── 전략 화면 ────────────────────────────────────────────────────────────────
const RV_NAMES: [string, string, string][] = [
  ['신한카드 1234-5', '여전채 AA+', '3Y'],
  ['현대캐피탈 2211', '여전채 AA', '2Y'],
  ['산금채 2609', '특수채 AAA', '1.5Y'],
  ['중소기업금융채 998', '특수채 AAA', '10Y'],
  ['우리카드 0912', '여전채 AA+', '5Y'],
  ['통안증권 2612', '통안 AAA', '1Y'],
];

const MR_SERIES = [
  'IRS3Y-KTB3Y', 'IRS10Y-KTB10Y', 'IRS2Y-IRS5Y-IRS10Y', 'KTB3Y-KTB10Y',
  'IRS1Y-IRS3Y', 'IRS5Y-KTB5Y', 'IRS3Y-IRS5Y-IRS7Y', 'KTB2Y-KTB5Y',
];

export function mockStrategy(strategy: StrategyKey, cost: CostMult = 1): StrategyPayload {
  const seed = strategy === 'rv' ? 21 : strategy === 'mr' ? 33 : 44;
  const cum = walk(N, seed, strategy === 'mr' ? 260_000 : 180_000, 1_400_000);
  const dd = drawdownOf(cum);
  const threshold = Math.round(Math.abs(Math.min(...dd)) * 0.5);
  const r = rng(seed + 1);
  const header = {
    finalRisk: strategy === 'rv' ? 0.28 : strategy === 'mr' ? 0.42 : 0.30,
    assigned: strategy === 'rv' ? 0.34 : strategy === 'mr' ? 0.38 : 0.28,
    delta: strategy === 'rv' ? -0.06 : strategy === 'mr' ? 0.04 : 0.02,
    calmar: strategy === 'mr' ? 2.11 : 1.42,
    annualPnl: cum[N - 1],
    maxDrawdown: Math.min(...dd),
    recoveryDays: strategy === 'momentum' ? null : 38,
  };

  const base: StrategyPayload = {
    asof: ASOF,
    cost,
    strategy,
    header,
    pnl: { dates: DATES, cum },
    limits: [],
    drawdown: {
      dates: DATES,
      drawdown: dd,
      threshold,
      cut: strategy === 'mr',
      rule: `표본내 최대낙폭의 절반(${(threshold / 1e8).toFixed(2)}억)을 넘으면 이 신호의 예산이 절반이 되고, 낙폭의 절반을 되찾으면 돌아와요.`,
    },
    trades: Array.from({ length: 6 }, (_, i) => ({
      date: DATES[N - 1 - i * 3],
      instrument: strategy === 'rv' ? RV_NAMES[i % RV_NAMES.length][0] : strategy === 'mr' ? MR_SERIES[i % MR_SERIES.length] : `IRS ${i % 2 ? '10Y' : '3Y'}`,
      deltaDv01: Math.round((r() - 0.45) * 8_000_000),
      cost: Math.round(r() * 2_400_000 * cost),
      reason:
        strategy === 'rv'
          ? '기대 순엣지가 왕복비용을 넘었어요 (미보정 점수 순위)'
          : strategy === 'mr'
            ? 'z 가 진입선 ±2 를 지나 블록 배율만 조정했어요'
            : '추세와 매크로가 같은 방향이라 비대칭 방 안에서 늘렸어요',
    })),
  };

  if (strategy === 'rv') {
    const holdings = RV_NAMES.map(([name, kind, tenor], i) => ({
      key: `rv${i}`,
      name,
      kind,
      tenor,
      yieldPct: Math.round((3.4 + r() * 0.9) * 1000) / 1000,
      cheapSigma: Math.round((0.6 + r() * 1.8) * 100) / 100,
      carry3m: Math.round(r() * 180_000_000),
      dv01: Math.round(1_000_000 + r() * 3_000_000),
      amount: Math.round((8 + r() * 20) * 1e9),
      entryDate: DATES[Math.floor(r() * 180)],
      pnl: Math.round((r() - 0.35) * 420_000_000),
    }));
    return {
      ...base,
      limits: [
        { key: 'cash', label: '현금', value: 71_800_000_000, limit: 100_000_000_000, signed: false, breach: false, unit: 'krw' },
        { key: 'net', label: '순 DV01', value: 11_200_000, limit: 30_000_000, signed: true, breach: false, unit: 'krwPerBp' },
        { key: 'dur', label: '듀레이션', value: 3.8, limit: 7, signed: false, breach: false, unit: 'frac' },
        { key: 'credit', label: '크레딧 비중', value: 0.58, limit: 0.7, signed: false, breach: false, unit: 'frac' },
        { key: 'single', label: '최대 단일 종목', value: 0.19, limit: 0.2, signed: false, breach: false, unit: 'frac' },
      ],
      rv: {
        holdings,
        waiting: [
          { key: 'w1', name: '롯데카드 7781', why: '엣지가 왕복비용을 못 넘어요' },
          { key: 'w2', name: '하나캐피탈 3310', why: 'RV 예산이 다 찼어요' },
        ],
        totals: {
          dv01: holdings.reduce((a, h) => a + h.dv01, 0),
          amount: holdings.reduce((a, h) => a + h.amount, 0),
          pnl: holdings.reduce((a, h) => a + h.pnl, 0),
          carry3m: holdings.reduce((a, h) => a + h.carry3m, 0),
        },
        calibrationNote:
          'Cheap σ 는 **미보정**이에요 — 섹터×테너 칸마다 거래가 30건에 못 미쳐서(최대 26건) ' +
          '보정된 기대 이동폭을 만들지 않고 원점수 순위로만 골랐어요.',
      },
    };
  }

  if (strategy === 'mr') {
    const holdings = MR_SERIES.slice(0, 5).map((series, i) => ({
      key: `mr${i}`,
      series,
      legs: i % 3 === 2 ? 'IRS 3Y 수취 / IRS 5Y 지급×2 / IRS 7Y 수취' : 'IRS 수취 / KTB 매도',
      currentZ: Math.round((r() * 4 - 2) * 100) / 100,
      entryZ: Math.round((r() > 0.5 ? 2.1 : -2.1) * 100) / 100,
      entryDate: DATES[Math.floor(r() * 200)],
      daysHeld: Math.floor(r() * 90) + 4,
      legDv01: Math.round(4_000_000 + r() * 20_000_000),
      pnl: Math.round((r() - 0.3) * 380_000_000),
    }));
    return {
      ...base,
      limits: [
        { key: 'leg3', label: '3Y 다리', value: 22_100_000, limit: 30_000_000, signed: false, breach: false, unit: 'krwPerBp' },
        { key: 'leg5', label: '5Y 다리', value: 9_400_000, limit: 30_000_000, signed: false, breach: false, unit: 'krwPerBp' },
        { key: 'leg10', label: '10Y 다리', value: 27_900_000, limit: 30_000_000, signed: false, breach: false, unit: 'krwPerBp' },
        { key: 'block', label: '블록 배율', value: 0.93, limit: 1, signed: false, breach: false, unit: 'frac' },
      ],
      mr: {
        holdings,
        zBars: Array.from({ length: 25 }, (_, i) => ({
          series: `계열 ${String(i + 1).padStart(2, '0')}`,
          z: Math.round((r() * 6 - 3) * 100) / 100,
          state: i < 5 ? ('held' as const) : i < 11 ? ('waiting' as const) : ('none' as const),
        })),
        entryZ: 2,
        unchangedNote: 'MR 내부 규칙(신호·25계열·내부 사이징)은 바뀌지 않았어요. 북은 블록 배율만 조정해요.',
        blockMult: 0.93,
      },
    };
  }

  return {
    ...base,
    limits: [
      { key: 'net', label: '순 DV01', value: 7_200_000, limit: 30_000_000, signed: true, breach: false, unit: 'krwPerBp' },
      { key: 'd3', label: '3Y DV01', value: 4_100_000, limit: 30_000_000, signed: true, breach: false, unit: 'krwPerBp' },
      { key: 'd10', label: '10Y DV01', value: 3_100_000, limit: 30_000_000, signed: true, breach: false, unit: 'krwPerBp' },
    ],
    momentum: {
      holdings: [
        { key: 'm3', tenor: '3Y', dv01: 4_100_000, entryRatePct: 3.612, currentRatePct: 3.801, entryDate: DATES[N - 28], pnl: -182_000_000 },
        { key: 'm10', tenor: '10Y', dv01: 3_100_000, entryRatePct: 3.884, currentRatePct: 3.960, entryDate: DATES[N - 15], pnl: -64_000_000 },
      ],
      trend: [
        { key: 't3', label: '추세 3Y', value: -0.42 },
        { key: 't10', label: '추세 10Y', value: -0.18 },
      ],
      macro: [
        { key: 'cycle', label: '경기순환', value: 0.5, source: 'OECD 빈티지 수출·CPI 성장률 1년 변화' },
        { key: 'policy', label: '통화정책', value: -1, source: '통안증권 2년 (ECOS 010400002)' },
        { key: 'trade', label: '국제교역', value: 0.5, source: 'krw-neer 수출가중 NEER 바스켓' },
        { key: 'risk', label: '위험선호', value: -0.5, source: 'KOSPI 초과수익 vs 콜금리' },
      ],
      target: [
        { tenor: '3Y', targetDv01: 5_200_000, heldDv01: 4_100_000 },
        { tenor: '10Y', targetDv01: 2_800_000, heldDv01: 3_100_000 },
      ],
      room: { receive: 11_600_000, othersNet: 18_400_000, pay: 48_400_000 },
    },
  };
}

// ── 시뮬레이션 ───────────────────────────────────────────────────────────────
const SCEN: [ScenarioKey, string, number, string][] = [
  ['base', 'Base', 1, '커브가 지금 모양을 유지해요'],
  ['bull', 'Bull', 2.1, '10년이 50bp 내려요'],
  ['bear', 'Bear', -1.4, '10년이 60bp 올라요'],
  ['crisis', 'Crisis', -3.2, '단기가 120bp 튀고 크레딧이 벌어져요'],
];

function mockScenario(key: ScenarioKey, label: string, k: number, blurb: string, cost: CostMult): Scenario {
  const n = 130;
  const dates = businessDays(n, '2027-06-04');
  const r = rng(key.length * 97 + 5);
  const rate3y = dates.map((_, i) => Math.round((3.8 + (k * i) / n * 0.3 + (r() - 0.5) * 0.06) * 1000) / 1000);
  const rate10y = dates.map((_, i) => Math.round((3.96 + (k * i) / n * 0.45 + (r() - 0.5) * 0.06) * 1000) / 1000);
  const weeks = dates.filter((_, i) => i % 5 === 0);
  const wr = rng(key.length * 13 + 2);
  const rows = { rv: [] as number[], mr: [] as number[], momentum: [] as number[] };
  weeks.forEach(() => {
    const a = 0.26 + wr() * 0.12;
    const b = 0.34 + wr() * 0.14;
    const c = Math.max(0.08, 1 - a - b);
    const t = a + b + c;
    rows.rv.push(Math.round((a / t) * 1000) / 1000);
    rows.mr.push(Math.round((b / t) * 1000) / 1000);
    rows.momentum.push(Math.round((c / t) * 1000) / 1000);
  });
  const multPath = weeks.map((_, i) => (k < -2 && i > weeks.length * 0.4 ? 0.5 : k < 0 && i > weeks.length * 0.6 ? 0.74 : 1));
  const total = Math.round(k * 1_480_000_000 / cost ** 0.3);
  return {
    key,
    label,
    pnl: total,
    maxDrawdown: Math.round(-Math.abs(total) * 0.42 - 320_000_000),
    blurb,
    path: { dates, rate3y, rate10y },
    weeklyWeights: { dates: weeks, rows },
    multPath,
    byStrategy: {
      rv: Math.round(total * 0.3),
      mr: Math.round(total * 0.44),
      momentum: Math.round(total * 0.26),
    },
    events: [
      { day: 0, date: weeks[0], kind: 'realloc', strategy: null, text: '첫 주 배분을 세웠어요', from: null, to: null },
      ...(k < 0
        ? [{ day: 45, date: weeks[Math.floor(weeks.length * 0.45)], kind: 'volMult' as const, strategy: null, text: '변동성이 80분위를 넘어 총위험 배수를 0.74 로 줄였어요', from: 1, to: 0.74 }]
        : []),
      ...(k < -2
        ? [{ day: 70, date: weeks[Math.floor(weeks.length * 0.6)], kind: 'ddCut' as const, strategy: 'mr' as StrategyKey, text: 'MR 이 D_s 를 넘어 예산이 절반이 됐어요', from: 0.42, to: 0.21 }]
        : []),
    ],
  };
}

export function mockSimulation(cost: CostMult = 1): SimulationPayload {
  return {
    asof: ASOF,
    cost,
    scenarios: SCEN.map(([k, l, m, b]) => mockScenario(k, l, m, b, cost)),
    basisNote:
      '기존 시나리오 엔진의 경로를 그대로 쓰고, 그 경로를 따라 주마다 배분을 다시 돌린 결과예요. ' +
      '몬테카를로도 부트스트랩도 아니고, 정해진 네 경로예요.',
  };
}
