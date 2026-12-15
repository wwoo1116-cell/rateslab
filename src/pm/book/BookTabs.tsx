/**
 * Portfolio 서브탭 — Backtest | RV | MR | Momentum | 시뮬레이션 (2026-12-04).
 *
 * 첫 칸의 이름은 **「Backtest」**다 [OWNER 2026-12-04]. 적재물·엔진 쪽 이름은
 * 그대로 `combined`/`결합 북` 이다 — 바꾼 것은 **화면에 보이는 낱말** 하나다.
 *
 * 이 파일이 **자료를 가져오는 유일한 자리**다. 낱장 화면
 * (`CombinedView`·`StrategyView`)은 순수하다 — 적재물을 프롭으로 받기만 한다.
 * 그 가름 덕분에 화면을 모형으로 먼저 세우고 엔진을 나중에 붙일 수 있었다.
 *
 * ## 시뮬레이션 칸은 **안내문 한 줄**이다 [OWNER 2026-12-15]
 *
 * 탭은 탭 줄에 그대로 있고 몸통만 비었다. 앞 판은 `src/pm/trading/SimulationView`
 * 를 한 자도 안 고치고 띄웠고(OWNER 2026-12-04), 그 파일도 `/api/pf-sim/*` 도
 * 엔진도 **지금 그대로 있다**. 끈 자리는 아래 `tab === 'sim'` 갈래 하나뿐이다.
 *
 * ## 창이 안 구른다
 *
 * `useBookHeight` 가 이 요소의 위부터 창 바닥까지 남은 픽셀을 **재서** 준다.
 * 크롬(상단 내비 + 탭 줄) 높이를 상수로 적지 않는 까닭: 크롬이 바뀌면 조용히
 * 깨지고, 그 깨짐은 「창이 조금 구른다」로만 보여서 오래 안 보인다.
 */
'use client';

import { useEffect, useRef, useState } from 'react';

import { Box, HStack, VStack } from '@coinbase/cds-web/layout';
import { Text } from '@coinbase/cds-web/typography';

import { SIM_READY } from '@/pm/trading/data';
/* 시뮬 화면은 **안 부른다** [OWNER 2026-12-15]. 파일과 엔진은 그대로 있고,
   되살릴 때 쓰는 줄은 이것이다:
     import { SimulationView } from '@/pm/trading/SimulationView'; */
/* 기다림과 실패는 **집 부품**이 진다 — `ui/DataState`. 새로 만들지 않는 까닭은
   그 파일 머리에 적혀 있다: 실패는 기다림과 다르게 생겨야 하고, 되돌림은
   「새로 고치세요」가 아니라 **버튼**이어야 한다. (CDS `Spinner` 는 deprecated 라
   쓰지 않는다 — CLAUDE.md 규칙 5.) */
import { ErrorState, LoadingState } from '@/ui/DataState';

import { BookUnavailable, fetchCombined, fetchStrategy } from './api';
import { CostPills } from './shell';
import { CombinedView, RangePills, type ChartRange } from './CombinedView';
import { useBookHeight } from './shell';
import { StrategyView } from './StrategyView';
import type { CombinedPayload, CostMult, StrategyKey, StrategyPayload } from './types';

export type BookTab = 'combined' | StrategyKey | 'sim';

/** ★`SIM_READY` 가 꺼지면 **시뮬 칸을 아예 안 그린다** — 비활성 알약을 남기면
 *  「눌러도 아무 일이 없는 칸」이 서고, 그건 손잡이가 없는 것보다 나쁘다.
 *  2026-12-03 의 그 규율을 탭 다섯으로 옮겨 온 것이다(근거는 `data.ts::SIM_READY`
 *  머리, 잰 곳은 `guards/portfolio-trading-killswitch.test.tsx`). */
const ALL_TABS: { value: BookTab; label: string; title: string }[] = [
  { value: 'combined', label: 'Backtest', title: '세 신호를 한 북으로 섞은 결과' },
  { value: 'rv', label: 'RV', title: '상대가치 · 크레딧 싼 칸 매수 + IRS 헤지' },
  { value: 'mr', label: 'MR', title: '평균회귀 · 25계열 (내부 규칙 불변)' },
  { value: 'momentum', label: 'Momentum', title: '추세 + 매크로 · IRS 3Y/10Y' },
  { value: 'sim', label: '시뮬레이션', title: '시나리오마다 경로 하나를 앞으로 돌린 결과' },
];

const TABS = ALL_TABS.filter((t) => t.value !== 'sim' || SIM_READY);

export function BookTabs() {
  const [tab, setTab] = useState<BookTab>('combined');
  const [cost, setCost] = useState<CostMult>(1);
  /** 보는 구간 — **화면 하나의 손잡이**라 비용 배수와 같은 줄에 선다
   *  [OWNER 2026-12-09 — 「같은 역할의 컨트롤은 화면마다 한 자리」].
   *  종전에는 `CombinedView` 가 상태를 들고 **북 요약 띠 안**에 알약을 세웠고,
   *  그 띠의 다른 다섯 칸은 전부 «사실»이라 손잡이가 지표처럼 읽혔다. */
  const [range, setRange] = useState<ChartRange>('전체');
  /** 머리 오른쪽의 기간 글자 — 적재물이 오면 채운다(목업). */
  const [span, setSpan] = useState<string>('');
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const height = useBookHeight(bodyRef);

  return (
    <VStack gap={1} width="100%" minWidth={0} minHeight={0} flexGrow={1}>
      <HStack gap={2} alignItems="center" width="100%" minWidth={0}>
        <Text font="title3" as="h1" noWrap>Portfolio Trading</Text>
        {/* 목업은 **밑줄 탭**이다(알약이 아니라). 집 부품 `Segmented` 를 쓰면
            그 부품을 쓰는 다른 화면까지 바뀌므로, 이 레인 전용으로 여기에
            둔다 — `role="tablist"`/`role="tab"` 은 그대로 지켜서 키보드와
            시험이 전과 같이 집는다. */}
        <div role="tablist" aria-label="화면"
             style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
          {TABS.map((o) => {
            const on = o.value === tab;
            return (
              <button key={o.value} role="tab" type="button" aria-selected={on}
                title={o.title} onClick={() => setTab(o.value)}
                style={{
                  background: 'none', border: 'none', cursor: 'pointer',
                  padding: '4px 0 6px', font: 'inherit', fontSize: 14,
                  fontWeight: on ? 700 : 500, whiteSpace: 'nowrap',
                  color: on ? 'var(--color-fg)' : 'var(--color-fgMuted)',
                  borderBottom: on ? '2px solid var(--color-fg)' : '2px solid transparent',
                }}>
                {o.label}
              </button>
            );
          })}
        </div>
        {/* 목업: 기간과 비용 알약이 **탭과 같은 줄** 오른쪽에 선다.
            앞판은 알약이 KPI 상자 **안**에 있어서 지표 하나처럼 읽혔다. */}
        <Box style={{ flexGrow: 1 }} />
        {span ? (
          <Text as="span" font="legal" color="fgMuted" noWrap>{span}</Text>
        ) : null}
        {/* ★구간 알약은 **Backtest 칸에만** 선다 — 다른 칸에는 시간축 카드가
            하나뿐이거나 없어서, 거기 세우면 「눌러도 아무 일이 없는 칸」이 된다
            (`SIM_READY` 가 꺼진 시뮬 칸을 아예 안 그리는 그 규율과 같다). */}
        {tab === 'combined' ? <RangePills value={range} onChange={setRange} /> : null}
        <CostPills value={cost} onChange={setCost} />
      </HStack>
      <div ref={bodyRef} style={{ width: '100%', minWidth: 0 }}>
        {height == null ? null : tab === 'sim' ? (
          /* 시뮬레이션 칸은 **안내문 한 줄**이다 [OWNER 2026-12-15]. 탭은 탭 줄에
             그대로 두고 몸통만 비운다.
             되살리는 자리는 **이 갈래 하나**다. 아래 Box 를
             `<div style={{ height, overflowY: 'auto', overflowX: 'hidden' }}>`
             `<SimulationView /></div>` 로 되돌리면 오늘의 화면이 그대로 돌아온다.
             엔진도 `/api/pf-sim/*` 도 `src/pm/trading/` 도 한 자 안 건드렸다.
             되살릴 때 같이 넣을 임포트 줄은 이 파일 머리에 적어 두었다. */
          <Box style={{ height }} alignItems="center" justifyContent="center">
            <Text as="p" font="body" color="fgMuted">
              포트폴리오 시뮬레이션은 준비 중이에요.
            </Text>
          </Box>
        ) : tab === 'combined' ? (
          <CombinedPane height={height} cost={cost} onCost={setCost} onSpan={setSpan}
            range={range} />
        ) : (
          <StrategyPane key={tab} strategy={tab} height={height} cost={cost}
            onCost={setCost} onSpan={setSpan} />
        )}
      </div>
    </VStack>
  );
}

/** 적재물을 기다리는 동안·못 읽었을 때 — 높이를 **그대로 차지한다**(안 구르게). */
function Shell({ height, children }: { height: number; children: React.ReactNode }) {
  return (
    <Box height={height} alignItems="center" justifyContent="center"
         style={{ overflow: 'hidden' }}>
      {children}
    </Box>
  );
}

function Failed({ height, what, message, onRetry }: {
  height: number; what: string; message: string; onRetry: () => void;
}) {
  return (
    <Shell height={height}>
      <VStack gap={1} style={{ maxWidth: 560 }}>
        <ErrorState what={what} detail={message} onRetry={onRetry} />
        {/* 화면이 더하는 것은 **제가 무엇을 읽는지**이고 **원인이 아니다**
            (CLAUDE.md 「오류 문구는 원인을 단정하지 않는다」). 원인 문구는
            `lib/apiBase::ROUTE_MISSING_DETAIL` 한 곳이 진다. */}
        <Text font="legal" color="fgMuted" as="p">
          이 화면은 `/api/pfbook` 을 읽는다.
        </Text>
      </VStack>
    </Shell>
  );
}

/** 한 번 더 부르게 하는 작은 수 — `ErrorState` 의 버튼이 이것을 올린다. */
function useReload(): [number, () => void] {
  const [n, setN] = useState(0);
  return [n, () => setN((x) => x + 1)];
}

function CombinedPane({ height, cost, onCost, onSpan, range }: {
  height: number; cost: CostMult; onCost: (c: CostMult) => void;
  onSpan: (s: string) => void; range: ChartRange;
}) {
  const [data, setData] = useState<CombinedPayload | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [nonce, reload] = useReload();
  useEffect(() => {
    let live = true;
    setErr(null);
    fetchCombined(cost)
      .then((d) => {
        if (!live) return;
        setData(d);
        onSpan(`${d.pnl.dates[0] ?? ''} ~ ${d.asof}`);
      })
      .catch((e: unknown) => {
        if (live) setErr(e instanceof BookUnavailable ? e.message : String(e));
      });
    return () => { live = false; };
  }, [cost, nonce, onSpan]);
  if (err) return <Failed height={height} what="Backtest" message={err} onRetry={reload} />;
  if (!data) return <Shell height={height}><LoadingState what="Backtest" /></Shell>;
  return <CombinedView data={data} height={height} cost={cost} onCost={onCost} range={range} />;
}

function StrategyPane({ strategy, height, cost, onCost, onSpan }: {
  strategy: StrategyKey; height: number; cost: CostMult;
  onCost: (c: CostMult) => void; onSpan: (s: string) => void;
}) {
  const [data, setData] = useState<StrategyPayload | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [nonce, reload] = useReload();
  const what = `${strategy.toUpperCase()} 신호`;
  useEffect(() => {
    let live = true;
    setErr(null);
    setData(null);
    fetchStrategy(strategy, cost)
      .then((d) => {
        if (!live) return;
        setData(d);
        onSpan(`${d.pnl.dates[0] ?? ''} ~ ${d.asof}`);
      })
      .catch((e: unknown) => {
        if (live) setErr(e instanceof BookUnavailable ? e.message : String(e));
      });
    return () => { live = false; };
  }, [strategy, cost, nonce, onSpan]);
  if (err) return <Failed height={height} what={what} message={err} onRetry={reload} />;
  if (!data) return <Shell height={height}><LoadingState what={what} /></Shell>;
  return <StrategyView data={data} height={height} cost={cost} onCost={onCost} />;
}
