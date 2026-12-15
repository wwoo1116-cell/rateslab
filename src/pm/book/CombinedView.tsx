'use client';

/**
 * 결합 북(Combined Book) 화면 — 다섯 화면 중 첫 번째.
 *
 * 공용 부품은 전부 `./shell`·`@/pm/trading/fmt` 에서 온다(캐논 규칙 1).
 * 이 파일이 새로 만드는 것은 둘뿐이다 — 둘 다 카탈로그에 없는 모양이라서다:
 *   ① 배분 두 겹 도넛(인라인 SVG) — CDS·lightweight-charts 둘 다 도넛이 없다.
 *   ② 월별 100% 누적 기둥(인라인 SVG) — `lightweight-charts` 는 범주형 기둥을
 *      못 그린다(브리프 §row2-2 가 그렇게 적어 뒀다).
 */

import * as React from 'react';

import { Box, HStack, VStack } from '@coinbase/cds-web/layout';
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@coinbase/cds-web/tables';
import { Text } from '@coinbase/cds-web/typography';

import type { ScalePriceLine } from '@/chart/ScaleChart';
import type { LwPalette } from '@/chart/palette';
import { TimeChart, type TimeLine } from '@/chart/TimeChart';
import { eok, eokAbs, eokTick, plain, recoveryText, Num, Th } from '@/pm/trading/fmt';
import { directionVar } from '@/theme/tint';

import { bridgeAddends } from './copy';
import { Info } from './Info';
import { eokRound } from './num';
import {
  AsOfTag, GAP, Gauge, KpiStrip, LimitBar, LIMIT_INK, Panel,
  manBp, pct1, pctDelta, StratDot, STRAT_COLOR, type Kpi,
} from './shell';
import {
  STRATEGY_KEYS, STRATEGY_LABEL, type CombinedPayload, type CostMult, type StrategyKey, type VolRegime,
} from './types';

/** 그림을 자르는 범위 — 화면 하나가 들고 시간축 패널 전부가 같은 값을 받는다. */
export type ChartRange = '3M' | '1Y' | '전체';

/** 범위에서 **남길 봉 수**. 월별 기둥은 달 수라 따로 센다(63영업일 ≈ 3달). */
const keepBars = (range: ChartRange, n: number) =>
  (range === '3M' ? Math.min(n, 63) : range === '1Y' ? Math.min(n, 252) : n);
const keepMonths = (range: ChartRange, n: number) =>
  (range === '3M' ? Math.min(n, 3) : range === '1Y' ? Math.min(n, 12) : n);

/** 범위 알약 — 화면에 **하나**다. 패널마다 두면 두 그림이 다른 기간을 보여 준다.
 *
 *  ★**내보낸다** [OWNER 2026-12-09 — 「같은 역할의 컨트롤은 화면마다 한 자리에
 *   선다. 자료 띠 안에 끼워 넣지 않는다」]. 종전에는 북 요약 띠의 `right` 슬롯에
 *   서서 **지표 하나처럼 읽혔다**(그 띠의 다른 칸은 전부 사실이고 이것만
 *   손잡이였다). 지금은 `BookTabs` 의 탭 줄에서 비용 배수 알약 **옆**에 선다 —
 *   둘 다 화면 전체에 걸리는 손잡이라 한 자리에 모인다. */
export function RangePills({ value, onChange }: {
  value: ChartRange; onChange: (v: ChartRange) => void;
}) {
  return (
    <Box style={{ gap: 4 }} alignItems="center">
      {(['3M', '1Y', '전체'] as const).map((r) => (
        <button key={r} type="button" className="sr-pillbtn" aria-pressed={r === value}
          data-on={r === value ? '' : undefined} onClick={() => onChange(r)}>
          {r}
        </button>
      ))}
    </Box>
  );
}

const REGIME_LABEL: Record<VolRegime, string> = { high: '고변동', mid: '보통', low: '저변동' };

/** 컨테이너의 산 픽셀 크기 — 도넛·기둥 SVG 가 실제 폭에 맞춰 선을 긋는다
 *  (viewBox 를 실측 폭과 다르게 두면 텍스트가 가로로 눌린다). */
function useElSize<T extends HTMLElement>(): readonly [React.RefObject<T | null>, { w: number; h: number }] {
  const ref = React.useRef<T | null>(null);
  const [size, setSize] = React.useState({ w: 0, h: 0 });
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize({ w: Math.floor(el.clientWidth), h: Math.floor(el.clientHeight) });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** 비용 글자는 **셋 다 소수 한 자리**다 — 「2×」만 다르면 같은 줄에서 눈에 걸린다. */
const costLabel = (m: CostMult) => `${m.toFixed(1)}×`;

// ══════════════════════════════════════════════════════════════════════
// 1-1. 배분 — 두 겹 도넛 + 표
// ══════════════════════════════════════════════════════════════════════
function ringOffsets(values: readonly number[]): { frac: number; before: number }[] {
  let acc = 0;
  return values.map((v) => {
    const before = acc;
    acc += v;
    return { frac: v, before };
  });
}

function AllocationPanel({ data }: { data: CombinedPayload }) {
  const rows = data.allocation.rows;
  const byKey = new Map(rows.map((r) => [r.strategy, r]));
  const assigned = STRATEGY_KEYS.map((k) => byKey.get(k)?.assigned ?? 0);
  const final = STRATEGY_KEYS.map((k) => byKey.get(k)?.final ?? 0);
  const outer = ringOffsets(final);
  const inner = ringOffsets(assigned);

  const SIZE = 110;
  const C = SIZE / 2;
  const R_OUT = 46;
  const SW_OUT = 12;
  const R_IN = 30;
  const SW_IN = 12;
  const circOut = 2 * Math.PI * R_OUT;
  const circIn = 2 * Math.PI * R_IN;

  return (
    <VStack style={{ height: '100%', gap: 8 }}>
      {/* ★설명 문장은 **도움 단추 뒤**로 갔다 [OWNER 2026-12-09 — 「카드 본문은
          제목·라벨·수·그림만 진다」]. 종전에는 적재물이 짠 「왜 이것인가」 한 줄이
          여기 섰다(D-32 ①). 그 문장이 없어진 것이 아니라 **자리가 바뀌었다** —
          카드 머리 오른끝의 단추가 그 내용을 연다(`src/help/cards.ts`). */}
      {/* 위로 붙인다 — 가운데 정렬이라 패널 위쪽 3분의 1이 비어 있었다. */}
      <HStack style={{ gap: 12, flexShrink: 0 }} alignItems="flex-start">
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} style={{ flexShrink: 0 }}
          aria-hidden="true">
          <g transform={`rotate(-90 ${C} ${C})`}>
            {outer.map((s, i) => (
              <circle key={`o${STRATEGY_KEYS[i]}`} cx={C} cy={C} r={R_OUT} fill="none"
                stroke={STRAT_COLOR[STRATEGY_KEYS[i]]} strokeWidth={SW_OUT}
                strokeDasharray={`${s.frac * circOut} ${circOut}`}
                strokeDashoffset={-s.before * circOut} />
            ))}
            {inner.map((s, i) => (
              <circle key={`i${STRATEGY_KEYS[i]}`} cx={C} cy={C} r={R_IN} fill="none"
                stroke={STRAT_COLOR[STRATEGY_KEYS[i]]} strokeWidth={SW_IN}
                strokeDasharray={`${s.frac * circIn} ${circIn}`}
                strokeDashoffset={-s.before * circIn} />
            ))}
          </g>
        </svg>
        <Table variant="ruled" compact accessibilityLabel="배분">
          <TableHeader>
            <TableRow>
              <Th>신호</Th>
              <Th num>배정</Th>
              <Th num>재배분</Th>
              <Th num>최종</Th>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.strategy}>
                <TableCell>
                  {r.strategy === 'unused'
                    ? <Text as="span" font="legal" color="fgMuted">미사용</Text>
                    : <StratDot strategy={r.strategy} label={STRATEGY_LABEL[r.strategy]} />}
                </TableCell>
                <Num>{pct1(r.assigned)}</Num>
                <Num>{pctDelta(r.redistribution)}</Num>
                <Num strong>{pct1(r.final)}</Num>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </HStack>
      {/* 목업: 긴 문단이 아니라 **짧은 줄**이다. 앞판은 네 줄짜리 설명이 패널
          절반을 먹었다(오너 지적). 적재물의 긴 글은 안 쓰고, 수만 세운다. */}
      <Box style={{ flexGrow: 1 }} />
      <Box alignItems="baseline" style={{ gap: 8, flexShrink: 0, whiteSpace: 'nowrap' }}>
        <Text as="span" font="legal" color="fgMuted">배수</Text>
        <Text as="span" font="label2">{plain(data.kpi.riskMult, 2)}</Text>
        <Box style={{ flexGrow: 1 }} />
        <Text as="span" font="legal" color="fgMuted">상계</Text>
        <Text as="span" font="legal">
          {`${manBp(data.costTotals.traded / 100)} → ${manBp(data.costTotals.traded / 100 * (1 - data.costTotals.savedPct / 100))}/bp`}
        </Text>
      </Box>
      {/* 목업의 셋째 줄 — 교체 건수. 없으면 안 그린다(0 을 지어내지 않는다). */}
      {data.allocation.replaceCount != null ? (
        <Box alignItems="baseline" style={{ gap: 8, flexShrink: 0, whiteSpace: 'nowrap' }}>
          <Text as="span" font="legal" color="fgMuted">교체</Text>
          <Text as="span" font="legal">{`${data.allocation.replaceCount}건`}</Text>
        </Box>
      ) : null}
    </VStack>
  );
}

// ══════════════════════════════════════════════════════════════════════
// 1-2. 누적 손익 + 낙폭
// ══════════════════════════════════════════════════════════════════════
function PnlPanel({ data, bodyH, range }: {
  data: CombinedPayload; bodyH: number; range: ChartRange;
}) {
  /* 목업: 결합 북 + 신호 셋 **네 선**, 범례, 아래 얇은 낙폭 띠.
     앞판은 결합 북 한 선뿐이라 「무엇이 북을 끌었나」가 안 보였다.
     ★범위 토글은 **화면이** 들고 있다 [OWNER 2026-12-08] — 이 패널만 자르면
      옆의 시장 변동성·월별이 다른 기간을 그린다. */
  const n = data.pnl.dates.length;
  const keep = keepBars(range, n);
  const lo = Math.max(0, n - keep);
  const dates = data.pnl.dates.slice(lo);
  const cut = (xs: readonly number[]) => xs.slice(lo);

  const innerGap = 6;
  // 선 끝 라벨 전용 칸 — 그림 밖, ≥110px(P2). 그림의 y축 눈금은 그림 **안**에서
  // 제 폭을 쓰므로(`CROSSHAIR_LABEL_MIN_W`) 이 칸과 안 겹친다.
  const GUTTER_W = 112;
  /* ★범례 줄의 실제 높이를 **안 빼고** 있었다(이 패널의 원래 결함) — 바닥
     `overflow:hidden` 이 넘친 몫을 조용히 자르고, 마지막 자식인 낙폭 차트가
     통째로 그 몫이라 **안 보이게 사라졌다**(실측 2026-12-04, 결정 한 줄을
     더하자 넘침이 커져 드러났다). 자식 넷(결정 줄?·범례·누적·낙폭)의 간격
     수만큼 `innerGap` 을 빼고, 결정 줄이 접혀 두 줄(약 34px)이 될 수 있는
     몫도 둔다 — `plotH` 는 **누적+낙폭 차트만의** 몫이 된다. */
  const LEGEND_H = 24;
  // ★낙폭 띠를 통째로 없앴다 [P2 2026-12-04 — "아무것도 안 보여요"] — 아래
  // 얇은 낙폭 차트가 먹던 몫을 전부 메인 누적 손익 차트로 돌린다. 자식이
  // 셋(결정 줄?·범례·누적)으로 줄어 간격도 하나 준다.
  /* ★결정 줄이 **없어졌다**(설명은 도움 단추 뒤로 갔다) — 그 34px 과 간격 한
     칸을 차트가 그대로 받는다. 자식이 둘(범례·누적)이라 간격도 하나다. */
  const gapCount = 1;
  const reserved = LEGEND_H + innerGap * gapCount;
  const cumH = Math.max(80, bodyH - reserved);

  const combinedVals = cut(data.pnl.cum);
  const stratVals = STRATEGY_KEYS.map((k) => cut(data.pnl.byStrategy?.[k] ?? []));
  const cumLines: readonly TimeLine[] = [
    ...STRATEGY_KEYS.map((k, i) => ({
      id: k,
      values: stratVals[i],
      color: (p: LwPalette) => p.resolve(STRAT_COLOR[k]),
      width: 2 as const,
      format: eokTick,
    })),
    {
      id: 'cum',
      values: combinedVals,
      // 2.5px·거의 무채(4%) 면 — 8% 회색 띠가 「아무것도 안 보여요」의 한 몫
      // 이었다(P2 2026-12-04). lead 가 `TimeChart.tsx` 의 width 를 숫자로 넓혀
      // 결합 선만 신호 선(2px)보다 굵게 세운다.
      color: (p: LwPalette) => p.fg,
      width: 2.5,
      area: 'solid',
      areaColor: (p: LwPalette) => p.dim(p.fg, 4),
      format: eokTick,
    },
  ];
  const zero: readonly ScalePriceLine[] = [{ value: 0, color: (p) => p.line }];

  /* ★선 끝 직접 라벨(이름+값) [SCOPE CUT 2026-12-04] — 넷 다 같은 오른쪽 축을
     쓰므로 한 축의 범위(margin 0.08 위·0.04 아래, `useLwChart.ts` 의 그 수)로
     마지막 값의 세로 자리를 어림한다. 픽셀 완전 일치는 라이브러리 좌표 API가
     없어 못 하지만(그 API는 `TimeChart` 가 밖으로 안 연다), 겹치면 14px 간격으로
     밀어내 적어도 서로 안 가린다. */
  const lastI = dates.length - 1;
  const endRaw: { key: string; label: string; v: number; color: string }[] = lastI >= 0 ? [
    { key: 'cum', label: '결합 북', v: combinedVals[lastI] ?? 0, color: 'var(--color-fg)' },
    ...STRATEGY_KEYS.map((k, i) => ({
      key: k, label: STRATEGY_LABEL[k], v: stratVals[i][lastI] ?? 0, color: STRAT_COLOR[k],
    })),
  ] : [];
  const allVals: number[] = [];
  cumLines.forEach((l) => l.values.forEach((v) => { if (v != null) allVals.push(v); }));
  const vMax = allVals.length ? Math.max(...allVals) : 1;
  const vMin = allVals.length ? Math.min(...allVals) : 0;
  const span = vMax - vMin || 1;
  const TOP_M = 0.08;
  const BOT_M = 0.04;
  const plotArea = cumH * (1 - TOP_M - BOT_M);
  const endLabels = endRaw
    .map((it) => ({ ...it, y: cumH * TOP_M + (1 - (it.v - vMin) / span) * plotArea }))
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < endLabels.length; i += 1) {
    if (endLabels[i].y - endLabels[i - 1].y < 16) endLabels[i].y = endLabels[i - 1].y + 16;
  }

  return (
    <VStack style={{ height: '100%', gap: innerGap }}>
      {/* ★설명 문장은 **도움 단추 뒤**로 갔다 [OWNER 2026-12-09 — 「카드 본문은
          제목·라벨·수·그림만 진다」]. 종전에는 적재물이 짠 「왜 이것인가」 한 줄이
          여기 섰다(D-32 ①). 그 문장이 없어진 것이 아니라 **자리가 바뀌었다** —
          카드 머리 오른끝의 단추가 그 내용을 연다(`src/help/cards.ts`). */}
      <HStack alignItems="center" style={{ gap: 8, flexShrink: 0, flexWrap: 'nowrap' }}>
        <Box alignItems="center" style={{ gap: 4 }}>
          <span style={{ width: 11, height: 2, background: 'var(--color-fg)', flexShrink: 0 }} />
          <Text as="span" font="legal" color="fgMuted">결합 북</Text>
        </Box>
        {STRATEGY_KEYS.map((k) => (
          <Box key={k} alignItems="center" style={{ gap: 4 }}>
            <span style={{ width: 11, height: 2, background: STRAT_COLOR[k], flexShrink: 0 }} />
            <Text as="span" font="legal" color="fgMuted">{STRATEGY_LABEL[k]}</Text>
          </Box>
        ))}
        <Box style={{ flexGrow: 1 }} />
        {/* 범위 알약은 **화면 머리에 하나**다 — 여기서 걷었다. */}
      </HStack>
      {/* ★낙폭 띠 제거 — 아래 두 번째 `TimeChart` 가 먹던 높이를 전부 위 칸으로
          돌렸다(P2). 끝 라벨은 이제 그림 **밖** 전용 칸(`GUTTER_W`≥110px)에
          서므로 더는 그림 위에 받침을 깔 필요가 없다 — 겹칠 그림이 없다. */}
      <HStack alignItems="flex-start" style={{ gap: 0, flexShrink: 0 }}>
        <div style={{ position: 'relative', flexGrow: 1, minWidth: 0 }}>
          <TimeChart height={cumH} dates={dates} lines={cumLines} priceLines={zero}
            accessibilityLabel="누적 손익 — 결합 북과 신호 셋" />
        </div>
        <div style={{ position: 'relative', width: GUTTER_W, height: cumH, flexShrink: 0 }}
          aria-hidden="true">
          {endLabels.map((it) => (
            <span key={it.key} className="sr-num" style={{
              position: 'absolute', top: it.y, left: 6, transform: 'translateY(-50%)',
              whiteSpace: 'nowrap', fontSize: 11, lineHeight: 1.6,
              color: it.color, fontWeight: it.key === 'cum' ? 700 : 600,
            }}>
              {`${it.label} ${eok(it.v)}`}
            </span>
          ))}
        </div>
      </HStack>
    </VStack>
  );
}

// ══════════════════════════════════════════════════════════════════════
// 1-3. 시장 변동성
// ══════════════════════════════════════════════════════════════════════
function MarketVolPanel({ data, bodyH, range }: {
  data: CombinedPayload; bodyH: number; range: ChartRange;
}) {
  const { mult, regime, gauges, history, statePct } = data.marketVol;
  /* ★누적 손익과 **같은 범위**로 자른다 — 한 화면의 두 그림이 다른 기간을
     보여 주면 눈이 둘을 겹쳐 읽는다(그게 이 패스가 고친 것이다). */
  const vn = history.dates.length;
  const vkeep = keepBars(range, vn);
  const vlo = Math.max(0, vn - vkeep);
  const vcut = (xs: readonly (number | null)[]) => xs.slice(vlo);
  /* ★결정 줄이 없어져 그 32px 과 간격 한 칸이 그림으로 간다(위 「누적 손익」과
     같은 까닭). */
  const MULT_ROW = 24;
  const GAUGE_ROW = 36;
  const BASIS_ROW = 30;
  const gapCount = 4;
  const chartH = Math.max(70, bodyH - MULT_ROW - GAUGE_ROW * 2 - BASIS_ROW - GAP * gapCount);
  /* 목업: 헤드라인이 **어느 테너가 불리한 쪽인지**까지 적는다 — 「76분위, 10Y 기준」.
     `adverse` 가 그 테너를 가리킨다(타입 주석: 「상태를 만든 쪽」). */
  const adverseTenor = gauges.find((g) => g.adverse)?.tenor;

  const lines: readonly TimeLine[] = [
    { id: 'pct3', values: vcut(history.pct3), color: (p) => p.refCd, width: 1 },
    { id: 'pct10', values: vcut(history.pct10), color: (p) => p.refPolicy, width: 1 },
    { id: 'state', values: vcut(history.state), color: (p) => p.fg, width: 2 },
  ];
  const marks: readonly ScalePriceLine[] = [
    { value: 80, color: (p) => p.resolve(LIMIT_INK), dash: true },
    { value: 20, color: (p) => p.resolve(LIMIT_INK), dash: true },
  ];

  return (
    <VStack style={{ height: '100%', gap: GAP }}>
      {/* ★설명 문장은 **도움 단추 뒤**로 갔다 [OWNER 2026-12-09 — 「카드 본문은
          제목·라벨·수·그림만 진다」]. 종전에는 적재물이 짠 「왜 이것인가」 한 줄이
          여기 섰다(D-32 ①). 그 문장이 없어진 것이 아니라 **자리가 바뀌었다** —
          카드 머리 오른끝의 단추가 그 내용을 연다(`src/help/cards.ts`). */}
      <HStack alignItems="baseline" style={{ gap: 8, flexShrink: 0, height: MULT_ROW }}>
        <Text as="span" font="title3">{`위험 배수 ${plain(mult, 2)}×`}</Text>
        <Text as="span" font="legal" color="fgMuted">
          {`· 변동성 ${REGIME_LABEL[regime]}${adverseTenor ? ` (${plain(statePct, 0)}분위, ${adverseTenor} 기준)` : ''}`}
        </Text>
      </HStack>
      {gauges.map((g) => (
        <Box key={g.tenor} style={{ flexShrink: 0, height: GAUGE_ROW }}>
          <Gauge label={`${g.tenor} 분위`} pct={g.pct}
            value={`${plain(g.pct, 0)}분위 · σ${plain(g.volBp, 1)}bp`}
            note={g.adverse ? '불리' : undefined} />
        </Box>
      ))}
      <Text as="span" font="legal" color="fgMuted" style={{ flexShrink: 0, height: BASIS_ROW }}>
        3년·10년 국채선물 20영업일 실현변동성의 과거 분위, 둘 중 높은 쪽
      </Text>
      <TimeChart height={chartH} dates={history.dates} lines={lines} priceLines={marks}
        accessibilityLabel="3Y·10Y 변동성 분위 역사" />
    </VStack>
  );
}

// ══════════════════════════════════════════════════════════════════════
// 2-1. 한도 사용
// ══════════════════════════════════════════════════════════════════════
function LimitsPanel({ data }: { data: CombinedPayload }) {
  /* 목업: 머리 오른쪽에 **단위**를 적고, MR 다리도 같은 막대로 잇는다.
     앞판은 다리만 다른 부품(Gauge)이라 한 패널에 두 문법이 섞여 있었다. */
  const legs = data.limits.mrLegs.map((l) => ({
    key: `leg${l.tenor}`, label: `MR ${l.tenor} 레그`, value: l.dv01,
    limit: l.limit, signed: true, breach: Math.abs(l.dv01) > l.limit,
    unit: 'krwPerBp' as const,
  }));
  return (
    <VStack style={{ gap: 6 }}>
      {/* ★설명 문장은 **도움 단추 뒤**로 갔다 [OWNER 2026-12-09 — 「카드 본문은
          제목·라벨·수·그림만 진다」]. 종전에는 적재물이 짠 「왜 이것인가」 한 줄이
          여기 섰다(D-32 ①). 그 문장이 없어진 것이 아니라 **자리가 바뀌었다** —
          카드 머리 오른끝의 단추가 그 내용을 연다(`src/help/cards.ts`). */}
      {[...data.limits.rows.filter((r) => r.unit !== 'krw'), ...legs,
        ...data.limits.rows.filter((r) => r.unit === 'krw')]
        .map((r) => <LimitBar key={r.key} row={r} />)}
    </VStack>
  );
}

// ══════════════════════════════════════════════════════════════════════
// 2-2. 월별 위험 비중 — 100% 누적 기둥 (인라인 SVG)
// ══════════════════════════════════════════════════════════════════════
function MonthlyStackPanel({ data, range }: { data: CombinedPayload; range: ChartRange }) {
  const [ref, size] = useElSize<HTMLDivElement>();
  /* ★누적 손익과 **같은 범위**를 쓴다 [OWNER 2026-12-08] — 다만 이 그림의 칸은
     달이라 봉이 아니라 **달 수**로 센다(3M=석 달 · 1Y=열두 달).
     ★첫 칸(`배정`)은 **달이 아니라 기준**이라 늘 남긴다 — 그걸 자르면 기둥이
      무엇과 비교되는지가 사라져 패널의 뜻이 바뀐다.
     ★`markers.column` 은 **색인**이므로 자른 만큼 **같이 밀어야** 한다. 안 밀면
      사건 글자가 엉뚱한 기둥 위에 앉는다. */
  const all = data.monthly;
  const PIN = all.columns.length > 0 ? 1 : 0;        // `배정` 한 칸
  const months = all.columns.length - PIN;
  const mlo = PIN + Math.max(0, months - keepMonths(range, months));
  const take = <T,>(xs: readonly T[]) => [...xs.slice(0, PIN), ...xs.slice(mlo)];
  const columns = take(all.columns);
  const rows: Record<StrategyKey, readonly number[]> = {
    rv: take(all.rows.rv ?? []),
    mr: take(all.rows.mr ?? []),
    momentum: take(all.rows.momentum ?? []),
  };
  const shift = mlo - PIN;
  const markers = all.markers
    .filter((m) => m.column < PIN || m.column >= mlo)
    .map((m) => ({ ...m, column: m.column < PIN ? m.column : m.column - shift }));
  const n = columns.length;
  const barGap = 3;
  const sidePad = 10;   // 목업: 양 끝 기둥이 패널 모서리에 안 붙는다
  const topMargin = 14;
  // ★20 → 26: 월 라벨이 패널 바닥에서 여전히 잘렸다(실측 2026-12-04, 하드
  // 스톱 전 재확인) — 받침을 더 늘린다.
  const bottomMargin = 26;
  const plotH = Math.max(1, size.h - topMargin - bottomMargin);
  const barW = n > 0 ? Math.max(1, (size.w - sidePad * 2 - barGap * (n - 1)) / n) : 0;
  // ★RV 는 상시 캐리 북 — 배분 대상이 아니라 이 패널(MR/Momentum 배분 비중)
  // 에서 빼낸다. STRATEGY_KEYS 는 다른 패널(배분·누적 손익)이 셋 다 쓰므로
  // 공유 배열 자체는 그대로 두고 이 패널 안에서만 걸러 쓴다.
  const barKeys = STRATEGY_KEYS.filter((k) => k !== 'rv');
  /* ★「미사용」— 한도 중 아무 신호도 못 받은 몫. RV 를 뺐으므로 MR·Momentum
     둘의 합을 1 에서 뺀 나머지로 그린다(지어내지 않는다). */
  const unused = columns.map((_, i) =>
    Math.max(0, 1 - (rows.mr[i] ?? 0) - (rows.momentum[i] ?? 0)));
  const hasUnused = Math.max(0, ...unused) > 0.005;

  return (
    <VStack style={{ height: '100%', gap: 6 }}>
      <HStack style={{ gap: 12, flexShrink: 0 }}>
        {barKeys.map((k) => <StratDot key={k} strategy={k} label={STRATEGY_LABEL[k]} />)}
        {hasUnused ? (
          <Box alignItems="center" style={{ gap: 4, whiteSpace: 'nowrap' }}>
            <span style={{ width: 8, height: 8, borderRadius: 2, background: 'var(--sr-control)', flexShrink: 0 }} />
            <Text as="span" font="legal" color="fgMuted">미사용</Text>
          </Box>
        ) : null}
        {markers.length ? (
          <Text as="span" font="legal" color="fgMuted">
            {markers.map((m) => `▾ ${columns[m.column] ?? ''} ${m.text}`).join(' · ')}
          </Text>
        ) : null}
      </HStack>
      <div ref={ref} style={{ flexGrow: 1, minHeight: 0, minWidth: 0 }}>
        {size.w > 0 && size.h > 0 ? (
          /* ★`display: block` [2026-12-07]. 기본값인 인라인 수준에서는 svg 가
             **글줄의 베이스라인에 앉아** 그 아래 하강부 만큼(여기서 4px) 상자가
             더 높아진다 — 패널 높이가 `height: 273px` 로 못 박힌 자리라 그 4px 가
             그대로 **잘림**이 됐다(실측: 상자 251 · 내용 255 · 패널 273/277).
             12-04 인계문의 빚 4번이 이것이고, 까닭은 월 라벨도 여백도 아니었다. */
          <svg width={size.w} height={size.h} viewBox={`0 0 ${size.w} ${size.h}`}
            style={{ display: 'block' }}
            role="img" aria-label="신호별 위험 비중 월별 100% 누적 기둥">
            {columns.map((col, i) => {
              const x = sidePad + i * (barW + barGap);
              let y = size.h - bottomMargin;
              const segs: { k: StrategyKey | 'unused'; v: number; y: number; h: number; fill: string }[] =
                barKeys.map((k) => {
                  const v = rows[k][i] ?? 0;
                  const hgt = v * plotH;
                  const segY = y - hgt;
                  y = segY;
                  return { k, v, y: segY, h: hgt, fill: STRAT_COLOR[k] };
                });
              if (hasUnused) {
                const v = unused[i];
                const hgt = v * plotH;
                const segY = y - hgt;
                y = segY;
                segs.push({ k: 'unused', v, y: segY, h: hgt, fill: 'var(--sr-control)' });
              }
              return (
                <g key={col}>
                  {segs.map((s) => (
                    <g key={s.k}>
                      <rect x={x} y={s.y} width={barW} height={Math.max(0, s.h)}
                        fill={s.fill} />
                      {/* ★칸이 좁으면 **안 적는다.** 글자 받침이 30px 인데 기둥이
                          28px 라 이웃을 덮어 「27.528.628.6」처럼 읽혔다(실측
                          2026-12-04 · 열 14개). 자르는 것은 금지이므로 생략한다 —
                          값은 아래 표와 범례가 이미 말한다. */}
                      {/* 목업: 칸 안 글자는 **정수**다(「28.6%」가 아니라 「29」).
                          받침을 깔지 않고 칸 색 위에 바로 올린다 — 받침이
                          이웃을 덮는 것이 앞판의 겹침 원인이었다. 칸이 낮거나
                          좁으면 **안 적는다**(자르지 않는다). */}
                      {s.h >= 15 && barW >= 20 ? (
                        <text x={x + barW / 2} y={s.y + s.h / 2} fontSize={10}
                          textAnchor="middle" dominantBaseline="middle"
                          fill="var(--color-fg)" opacity={0.85}
                          style={{ fontVariantNumeric: 'tabular-nums' }}>
                          {Math.round(s.v * 100)}
                        </text>
                      ) : null}
                    </g>
                  ))}
                  <text x={x + barW / 2} y={size.h - bottomMargin + 11} fontSize={9.5}
                    textAnchor="middle" fill="var(--color-fgMuted)"
                    style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {barW >= 18 ? col : ''}
                  </text>
                </g>
              );
            })}
            {/* ★그림 위에는 **표식만** 찍는다. 글자를 여기 적었더니 범례와 겹쳤다
                (실측 2026-12-04). 글자는 범례 줄 오른쪽이 진다 — 겹치지 않고
                잘리지도 않는다. 표식에는 `<title>` 로 같은 말을 달아 둔다. */}
            {markers.map((m, i) => {
              const x = sidePad + m.column * (barW + barGap) + barW / 2;
              return (
                <g key={`${m.column}-${i}`}>
                  <title>{`${columns[m.column] ?? ''} ${m.text}`}</title>
                  <path d={`M ${x - 4} ${topMargin - 10} L ${x + 4} ${topMargin - 10} L ${x} ${topMargin - 3} Z`}
                    fill="var(--color-fg)" />
                </g>
              );
            })}
          </svg>
        ) : null}
      </div>
    </VStack>
  );
}

// ══════════════════════════════════════════════════════════════════════
// 2-3. 성과
// ══════════════════════════════════════════════════════════════════════
/**
 * **대사를 글자로 세운다** [OWNER 2026-12-07] — 신호 셋 → 북 되맞춤 비용 → 결합 북.
 *
 * 전에는 한 줄이었고 거기 선 수는 **합**뿐이었다(「9.11억 − 0.47억 = 8.64억」).
 * 그 합이 어느 신호에서 왔는지는 위 표와 눈으로 맞춰야 했고, 둘이 어긋나도
 * 화면은 아무 말을 안 한다. 지금은 **더하는 항을 그대로** 적는다:
 *
 *     RV 2.77 + MR 5.62 + Momentum 0.72  =  신호 합 9.11
 *     북 되맞춤 비용                        −0.47
 *     결합 북                               8.64
 *
 * ★두 가지를 못 박는다. ① 각 신호의 수는 **그 신호 탭의 「연손익」과 같은 수**다
 *  (둘 다 `bridge.contributions` / `header.annualPnl` 에서 오고, 같은 수임을
 *  검사 버튼이 잰다). ② **화면에 선 글자가 더해진다** — 포맷은 억 두 자리라
 *  반올림이 더해지지 않을 수 있고, 그러면 한 화면이 자기를 반박한다.
 *  `guards/book-bridge-adds-up` 이 그 항등식을 글자로 잰다.
 */
function BridgeRows({ data }: { data: CombinedPayload }) {
  const b = data.bridge;
  /* 이름은 **성과 표와 같은 이름**을 쓴다 — 한 화면에서 같은 것이 두 이름으로
     불리지 않게(캐논 «새로 만들기 전에 찾는다»). */
  const nameOf = (key: string) =>
    data.perfRows.find((r) => r.key === key)?.label ?? key;
  const parts = (['rv', 'mr', 'momentum'] as const)
    .filter((k) => b.contributions[k] != null)
    .map((k) => ({ label: nameOf(k), eok: eok(b.contributions[k]) }));

  return (
    <>
      <Box alignItems="baseline" style={{ gap: 8, whiteSpace: 'nowrap', marginTop: 2 }}>
        <Text as="span" font="legal" color="fgMuted">신호 합</Text>
        <Box style={{ flexGrow: 1 }} />
        <span className="sr-num" style={{ fontVariantNumeric: 'tabular-nums', fontSize: 12 }}>
          {`${bridgeAddends(parts)}  =  ${eok(b.sumContrib)}`}
        </span>
      </Box>
      <Box alignItems="baseline" style={{ gap: 8, whiteSpace: 'nowrap' }}>
        <Text as="span" font="legal" color="fgMuted">북 되맞춤 비용</Text>
        <Box style={{ flexGrow: 1 }} />
        <span className="sr-num" style={{ fontVariantNumeric: 'tabular-nums', fontSize: 12 }}>
          {`− ${eokAbs(b.bookCost)}`}
        </span>
      </Box>
      <Box alignItems="baseline" style={{ gap: 8, whiteSpace: 'nowrap' }}>
        <Text as="span" font="label2">결합 북</Text>
        <Box style={{ flexGrow: 1 }} />
        <span className="sr-num" style={{ fontVariantNumeric: 'tabular-nums', fontSize: 12, fontWeight: 600 }}>
          {eok(b.combined)}
        </span>
      </Box>
    </>
  );
}

function PerformancePanel({ data }: { data: CombinedPayload }) {
  /* 목업: 행은 **전략**이다(결합 북 + 셋). 비용 시나리오는 알약이 지므로
     여기 넣지 않는다 — 앞판은 비용 행 셋이라 같은 수를 두 곳에서 말했다. */
  return (
    <VStack style={{ height: '100%', gap: 6 }}>
      <Table variant="ruled" compact accessibilityLabel="성과">
        <TableHeader>
          <TableRow>
            <Th> </Th>
            <Th num>연손익</Th>
            <Th num>최대낙폭</Th>
            <Th num>회복</Th>
            <Th num>Calmar</Th>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.perfRows.map((row) => (
            <TableRow key={row.key}>
              <TableCell>
                <Text as="span" font={row.key === 'book' ? 'label2' : 'legal'} noWrap>
                  {row.label}
                </Text>
              </TableCell>
              <Num strong={row.key === 'book'} tone={row.annualPnl}>{eok(row.annualPnl)}</Num>
              <Num strong={row.key === 'book'}>{eok(row.maxDrawdown)}</Num>
              <Num strong={row.key === 'book'}>{recoveryText(row.recoveryDays)}</Num>
              <Num strong={row.key === 'book'}>{plain(row.calmar)}</Num>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {/* ★스페이서를 안 쓴다 — 바닥으로 밀면 패널이 짧을 때 **밖으로 나간다**
          (실측: 두 줄이 잘렸다). 표 바로 아래가 목업의 자리이기도 하다. */}
      <Box alignItems="baseline" style={{ gap: 8, marginTop: 6 }}>
        <Text as="span" font="legal" color="fgMuted">거래비용</Text>
        <Box style={{ flexGrow: 1 }} />
        <span className="sr-num" style={{ fontVariantNumeric: 'tabular-nums', fontSize: 12 }}>
          {eok(data.costTotals.traded)}
        </span>
      </Box>
      {/* ★분자·분모가 **수로** 선다. 그 수의 «정의»는 도움 단추 뒤로 갔다
          [OWNER 2026-12-09 — 「카드 본문은 제목·라벨·수만 진다」].
          종전에는 라벨 자리에 「비용 비중 = 총비용 ÷ 총이익」이라는 **정의**가
          적혀 있었고, 그 정의가 KPI 줄의 칸 이름에도 또 적혀 있었다(같은 말을 한
          화면에서 두 번). 정의는 한 곳(도움)에, 화면에는 **그 값**만 둔다 —
          오른쪽에 「0.47억 ÷ 1.21억」이 이미 서 있어서 분모를 눈으로 볼 수 있다. */}
      <Box alignItems="baseline" style={{ gap: 8 }}>
        <Text as="span" font="legal" color="fgMuted">비용 비중</Text>
        <Box style={{ flexGrow: 1 }} />
        <span className="sr-num" style={{ fontVariantNumeric: 'tabular-nums', fontSize: 12 }}>
          {`${eokAbs(data.costBreakdown.ownCost + data.costBreakdown.bookCost)} ÷ ${eokAbs(data.costBreakdown.gross)}`}
        </span>
      </Box>
      {/* ★비용 **근거**와 「미검증」 두 문장은 **도움 단추 뒤**로 갔다
          [OWNER 2026-12-09]. 그 둘은 적재물이 짠 문장이라 설명서 상수에 베껴
          적을 수 없고(날마다 다르다), 그래서 `helpExtra` 로 **넘겨서** 도움
          패널의 「이 수의 전제」 칸에 선다 — 사실은 하나도 안 잃고, 카드에서는
          각주 두 줄이 사라진다. 그 둘이 이 패널의 각주 가운데 가장 길었다. */}
      <Box alignItems="baseline" style={{ gap: 8 }}>
        <Text as="span" font="legal" color="fgMuted">상계 절감</Text>
        <Box style={{ flexGrow: 1 }} />
        <span className="sr-num" style={{ fontVariantNumeric: 'tabular-nums', fontSize: 12,
                color: 'var(--sr-strat-momentum)' }}>
          {`${data.costTotals.savedPct.toFixed(0)}%`}
        </span>
      </Box>
      {/* ★대사(N1) — **수만** 적는다 [OWNER 카피 패스: 화면은 상태, 규칙은 ⓘ].
          앞판은 백엔드 문장을 그대로 세워 석 줄짜리 설명이 패널 밖으로 넘쳤다. */}
      {data.bridge ? <BridgeRows data={data} /> : null}
    </VStack>
  );
}


// ══════════════════════════════════════════════════════════════════════
// P4 — 북 요약 띠. KPI 줄 바로 아래, 전폭 한 줄. `KpiStrip` 과 같은 모양
// (헤어라인 카드·칸 사이 세로선) 을 그대로 쓴다 — 새 모양을 안 만든다
// (캐논 규칙 1). `BookGrid` 는 kpi/row1/row2 세 슬롯만 받아 이 줄이 낄 자리가
// 없어서(shell.tsx 는 안 건드린다), 아래 메인에서 그 격자 계산을 그대로
// 베껴 이 띠를 kpi 와 row1 사이에 끼운다.
// ══════════════════════════════════════════════════════════════════════
function BookSummaryStrip({ data }: {
  data: CombinedPayload;
}) {
  // 오너: 칸마다 **한 줄**이다 — 둘째 줄도, 잘림도 없다. 한도와 변동성 목표화의
  // 정의는 화면에서 빼서 오른쪽 ⓘ 하나로 옮겼다(카피 규칙 — 화면은 상태, 규칙은 ⓘ).
  const rb = data.rvBook;
  const bd = data.bookDv01;
  const groups: { key: string; label: string; grow: number; value: string }[] = [
    {
      key: 'notional', label: '노셔널', grow: 1,
      value: `RV 현물 ${eokRound(rb.notional)} · ${rb.lots}장`,
    },
    {
      key: 'delta', label: '델타', grow: 2,
      value: `북 ${manBp(bd.total, true)} (RV ${manBp(bd.rv, true)}`
        + ` · IRS ${manBp(bd.overlay, true)})`,
    },
    {
      key: 'vol', label: '변동성 목표화', grow: 2.2,
      value: `${Math.round(data.marketVol.statePct)}분위 → ${plain(data.marketVol.mult, 2)}배`,
    },
    { key: 'alloc', label: '배분', grow: 1.6, value: '위험 균등 + Calmar 기울임' },
    /* ★비용 근거는 **적재물이 짠다** [OWNER 2026-12-08]. 종전 「0.5bp · 크레딧
       2bp」는 글자로 박힌 수였고 그 「2bp」는 D-28 이 폐기한 **왕복 자리값**
       (실측 편도 1.40~2.34bp 의 절반)이었다. 띠가 좁아 근거 한 줄은 요약하고,
       전체 문장과 「미검증」은 아래 비용 줄이 세운다. */
    {
      key: 'cost', label: '비용', grow: 1.6,
      value: data.costs ? data.costs.basis.split(' — ')[0] : '적재물에 비용 근거가 없어요',
    },
  ];
  return (
    <Box
      alignItems="stretch"
      borderRadius={200}
      /* ★★★ **좁아지면 접힌다 — 사라지지 않는다** [OWNER 2026-12-08 · 결정 2].
       *
       * 실측(1280): 필요 **1,478px** / 상자 **1,230px**. `overflow: hidden` 과
       * 칸마다 `flex: 0 0 auto` 라 넘친 248px 이 **아무 말 없이 잘렸다** —
       * 잘린 것이 기간 알약(3M·1Y·전체)이라 1280 창에서는 그 손잡이가 **없는
       * 것과 같았다**(창도 안 구르고 가로 스크롤도 없어 알 길이 없다).
       *
       * 「칸마다 한 줄」이라는 오너 규칙은 **칸 안의 글자**에 대한 것이고, 줄이
       * 접히는 것과는 다른 축이다 — 칸은 여전히 한 줄이고 잘림도 없다.
       * 1920 에서는 한 줄에 들어가므로 아무것도 안 바뀐다(실측 확인).
       *
       * ⚠이 띠는 `shell.tsx::KpiStrip` 을 **손으로 베낀 둘째 구현**이다(위 머리
       *  주석이 그렇게 적어 뒀다). 그래서 같은 고침을 **두 곳에** 해야 했다 —
       *  결정 5(「한 역할 한 해법」)가 왜 필요한지의 실물 증거다. */
      style={{
        minHeight: '100%',
        flexWrap: 'wrap',
        rowGap: 4,
        background: 'var(--sr-card)',
        border: '1px solid var(--sr-hairline, var(--color-bgLine))',
        /* ★**KPI 줄과 같은 수**다 [OWNER 2026-12-09 — 「띠와 카드 격자가 좌우
           끝을 공유한다」]. 종전은 왼 14 · 오른 **6** 이라 위의 KPI 줄(14/14)과
           안쪽 끝이 8px 어긋났고, 그것이 「폭이 다른 KPI 띠 둘」로 보였다.
           `justifyContent: space-between` 도 같이 걷는다 — 칸을 양끝으로 밀면
           띠마다 칸 간격이 달라져 두 띠의 세로선이 안 맞는다. */
        paddingLeft: 12,
        paddingRight: 12,
      }}
    >
      {groups.map((g, i) => (
        <Box
          key={g.key}
          flexDirection="column"
          justifyContent="center"
          alignItems="flex-start"
          style={{
            flex: '0 0 auto',
            whiteSpace: 'nowrap',
            paddingRight: 24,
            paddingLeft: i === 0 ? 0 : 24,
            borderLeft: i === 0 ? undefined : '1px solid var(--sr-hairline, var(--color-bgLine))',
            textAlign: 'left',
          }}
        >
          <Text as="span" font="legal" color="fgMuted">{g.label}</Text>
          <span
            style={{
              fontVariantNumeric: 'tabular-nums',
              lineHeight: 1.25,
              whiteSpace: 'nowrap',
            }}
          >
            {g.value}
          </span>
        </Box>
      ))}
      <Box alignItems="center" style={{ flexShrink: 0 }}>
        <Info label="북 요약의 한도와 변동성 목표화">
          {`한도는 RV ${manBp(3e7)} · IRS ±${manBp(data.overlay.limit)} · 북 전체 `
            + `${manBp(bd.limit)} 입니다. 변동성 목표화는 3년·10년 국채선물 20영업일 `
            + '실현변동성의 분위 중 높은 쪽을 보고 IRS에만 걸립니다.'}
        </Info>
      </Box>
    </Box>
  );
}

// ══════════════════════════════════════════════════════════════════════
// 메인
// ══════════════════════════════════════════════════════════════════════
export function CombinedView({ data, height, cost, onCost, range }: {
  data: CombinedPayload;
  height: number;
  cost: CostMult;
  onCost: (c: CostMult) => void;
  /** 보는 구간 — **화면이 들고 탭 줄이 고른다** [OWNER 2026-12-09].
   *  종전에는 이 파일이 상태를 들고 북 요약 띠 안에 알약을 세웠다. 손잡이가
   *  자료 띠 안에 있으면 지표처럼 읽힌다(그 띠의 다른 다섯 칸은 전부 사실이다). */
  range: ChartRange;
}): React.ReactElement {
  // 목업: KPI 칸마다 값 옆에 **작은 선**이 하나씩 붙는다.
  const sp = data.spark ?? {};
  const kpi: Kpi[] = [
    { key: 'calmar', label: '결합 북 Calmar', value: plain(data.kpi.calmar),
      spark: sp.calmar },
    {
      key: 'pnl', label: '연손익', value: eok(data.kpi.annualPnl),
      tone: data.kpi.annualPnl > 0 ? 'up' : data.kpi.annualPnl < 0 ? 'down' : undefined,
      spark: sp.annualPnl,
    },
    {
      key: 'dd', label: '최대낙폭', value: eok(data.kpi.maxDrawdown),
      tone: data.kpi.maxDrawdown < 0 ? 'down' : undefined,
      spark: sp.maxDrawdown,
    },
    { key: 'recovery', label: '회복', value: recoveryText(data.kpi.recoveryDays),
      spark: sp.recoveryDays },
    // ★칸 이름이 분모를 말한다 — 표 아래 줄이 그 수를 둘 다 세운다.
    /* ★칸 이름에서 **정의를 뺀다** — 그 정의는 「성과」 카드의 도움에 한 번
       선다. 종전에는 KPI 칸 이름과 그 카드의 라벨 **둘 다**가 같은 정의를 적고
       있었다(한 화면에서 같은 말을 두 번). */
    { key: 'cost', label: '비용 비중', value: pct1(data.kpi.costShare),
      spark: sp.costShare },
    { key: 'risk', label: '위험 배수', value: `${plain(data.kpi.riskMult, 2)}×`,
      spark: sp.riskMult },
  ];

  // ★P4 — 북 요약 띠를 KPI 줄과 row1 사이에 끼운다. `BookGrid`(shell.tsx, 안
  // 건드림) 는 kpi/row1/row2 세 슬롯뿐이라 그 격자 계산(kpiH=60·GAP 분배)을
  // 여기서 그대로 베껴 네 번째 고정 행(stripH)을 더한다 — row1·row2 몫이
  // 그만큼(stripH + GAP 한 칸) 줄어든다.
  const kpiH = 60;
  const stripH = 48;
  /* 1.06 → **1.14** [실측 2026-12-08]. 띠 겹침을 고쳐(격자가 34px 올라왔다)
     아랫 행이 34px 짧아지자 「한도 사용」의 마지막 줄(현금)이 **10px 잘렸다** —
     그 패널은 아홉 줄이라 행에서 가장 키가 크다. 비율로 11px 을 되돌린다
     (실측 h2 305 → 316, 잘림 0). 윗 행은 차트라 11px 을 그냥 받는다.

     1.14 → **1.43** [실측 2026-12-15, 오너 지적]. 「성과」 표가 **1920×911 에서만**
     125px 상자에 159px 을 담아 마지막 줄(Momentum)이 잘려 있었다
     (`measure/probes/rowfit.mjs`; 1920×1080 에서는 159/159 로 맞았다 — 높이가
     낮을 때만 나는 결함이라 1080 만 재면 안 보인다). 표는 VStack 의 첫 칸이라
     행이 모자라면 **표가** 줄고, 각주 여섯 줄(16px×5 + 20px)은 안 준다.
     행2 에 34px 이 더 필요하다: h2 321 → 355.

     ★**1.45 가 아니라 1.43 인 까닭** — 616 의 몸통에서 1.45 는 h1 251 · h2 357
     (성과에 2px 여유)을 주는데, 그 2px 을 윗 행에서 더 가져가느라 **「배분」 표가
     1280·1152 에서 2px 잘렸다**(실측으로 잡았다). 1.43 은 h1 253 · h2 355 —
     성과가 필요로 하는 바로 그 높이다. 두 폭에서 배분의 잘림이 사라지고,
     넘치는 요소 수가 고치기 전과 **같다**(1920·1600 에서 11 · 1280 에서 13 ·
     1152 에서 16 — 전부 이 카드 밖의 기존 것). 윗 행은 287 → 253 으로 34px 을
     내주고, 그 셋은 차트 둘과 126px 짜리 표 하나라 받아 낸다. */
  const rows: readonly [number, number] = [1, 1.43];
  /* ★칸 사이 틈은 **셋**이다(kpi–띠 · 띠–row1 · row1–row2) — 그런데 아래
     `h2` 가 한 번 더 뺀다. `GAP * 3` 이면 8px 이 두 번 빠져 격자가 제 높이보다
     8px 작게 선다(실측 2026-12-08: 쓰인 높이 732 / 받은 높이 740). 아낀 것이
     아니라 **잃은 것**이고, 그 8px 이 없어서 위아래 행이 서로 2px 을 다퉜다.
     `BOTTOM_PAD`(10px)가 이미 바닥 숨구멍을 지므로 여기서 또 남길 까닭이 없다. */
  const body = height - kpiH - stripH - GAP * 2;
  const tot = rows[0] + rows[1];
  const h1 = Math.floor((body * rows[0]) / tot);
  const h2 = body - h1 - GAP;

  return (
    <Box flexDirection="column" style={{ height, gap: GAP, overflow: 'hidden' }}>
      <Box style={{ height: kpiH, flexShrink: 0 }}>
        <KpiStrip items={kpi} right={<AsOfTag date={data.asof} />} />
      </Box>
      <Box style={{ height: stripH, flexShrink: 0 }}>
        <BookSummaryStrip data={data} />
      </Box>
      <Box style={{ height: h1, gap: GAP, flexShrink: 0 }}>
        <Panel title="배분" grow={1} helpId="pf.alloc">
          <AllocationPanel data={data} />
        </Panel>
        <Panel title="누적 손익" grow={1} helpId="pf.pnl">
          {(bodyH) => <PnlPanel data={data} bodyH={bodyH} range={range} />}
        </Panel>
        <Panel title="시장 변동성" grow={1} helpId="pf.vol">
          {(bodyH) => <MarketVolPanel data={data} bodyH={bodyH} range={range} />}
        </Panel>
      </Box>
      <Box style={{ height: h2, gap: GAP, flexShrink: 0 }}>
        <Panel title="한도 사용" grow={1} helpId="pf.limits">
          <LimitsPanel data={data} />
        </Panel>
        <Panel title="IRS 위험 비중 · 월별" grow={1} helpId="pf.monthly">
          <MonthlyStackPanel data={data} range={range} />
        </Panel>
        <Panel
          title="성과"
          grow={1}
          helpId="pf.perf"
          /* 적재물이 짠 두 문장 — 카드 본문에서 걷어 도움 패널로 넘긴다. */
          helpExtra={[data.costs?.basis, data.costs?.unvalidated]}
        >
          <PerformancePanel data={data} />
        </Panel>
      </Box>
    </Box>
  );
}
