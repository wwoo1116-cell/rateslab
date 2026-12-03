'use client';

/* Portfolio Trading / **시뮬레이션** 모드 [2026-12-03].
 *
 * 수는 `src/data/portfolio-sim.json` 에서 온다 — 경로 생성과 배분 재실행은 전부
 * 오프라인(`backend/scripts/portfolio_sim.py`)이고 면은 읽기만 한다.
 *
 * ## 어느 방법으로 돌았는지 **면이 말한다**
 *
 * 지시가 방법 둘을 줬고 이 판은 **방법 2**(슬리브 손익 블록 부트스트랩 + 배분만
 * 재실행)다. 머리의 메타 줄이 「전략 규칙: 배분만 재실행」이라 적고, 밑에 왜
 * 방법 1 이 아닌지가 한 줄로 선다. 숨기면 보는 사람이 방법 1 로 읽는다.
 *
 * ## 손잡이는 **전부 구운 것**이다
 *
 * 결합 방식(A/C) × 드로다운 스톱(켬/끔) × 기간(3·6·12개월)을 미리 다 구웠다.
 * 돌리는 것은 「고르기」이지 계산이 아니다. 죽은 손잡이를 안 둔다.
 */

import { useMemo, useState } from 'react';

import { Box, HStack, VStack } from '@coinbase/cds-web/layout';
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@coinbase/cds-web/tables';
import { Text } from '@coinbase/cds-web/typography';

import simJson from '@/data/portfolio-sim.json';
import { DENSE_ROW_H } from '@/table/rowHeight';
import { Segmented } from '@/ui/ControlCard';

import { CalmarCell, Headline, Meta, Num, Th, eok, plain } from './fmt';

/* eslint-disable @typescript-eslint/no-explicit-any */
const SIM = simJson as any;
/* eslint-enable @typescript-eslint/no-explicit-any */

const ROW = { height: DENSE_ROW_H } as const;
const KEY_LABEL: Record<string, string> = {
  rv: 'RV', mr: 'MR', momentum: 'Momentum',
};

/** 겹친 면의 슬리브 색 — **이 리포가 차트에 이미 쓰는 기준색**이다
 *  (`theme/direction.css` 의 `--sr-ref-*`). 새 색을 고르지 않았다.
 *
 *  ★처음엔 셋째를 `--sr-fg` 로 뒀는데 카드색에 섞이니 밝은 테마에서 거의
 *   흰색이 됐다 — 띠는 94.7px 로 제대로 그려졌는데 **안 보였다**(실측
 *   2026-12-03). 방향색(`--sr-up/down`)은 여기서 쓰면 안 된다: 이 그림의
 *   색은 **누구인가**를 뜻하지 좋고 나쁨이 아니다. */
const SLEEVE_INK: Record<string, string> = {
  rv: 'var(--sr-ref-policy)',
  mr: 'var(--sr-ref-cd)',
  momentum: 'var(--sr-ref-roll)',
};

/** 바깥은 **「구워졌나」만** 본다 — 훅이 하나도 없다.
 *
 * ★조기 반환 **뒤에** 훅을 두면 렌더마다 훅 차례가 달라져 리액트가 깨진다
 *  (eslint `react-hooks/rules-of-hooks` 가 잡았다 · 2026-12-03). 그래서 「안 구움」
 *  가지를 바깥으로 빼고, 훅은 전부 안쪽 컴포넌트에 둔다. */
export function SimulationView() {
  if (!SIM?.ready) {
    return (
      <VStack gap={1} width="100%" minWidth={0} paddingY={3}>
        <Text font="title3" as="p">시뮬레이션은 아직 안 구워졌어요.</Text>
        <Text font="body" as="p" color="fgMuted">
          `python backend/scripts/portfolio_sim.py` 를 돌리면
          `src/data/portfolio-sim.json` 이 생기고 이 자리가 채워져요.
        </Text>
        <Text font="legal" as="p" color="fgMuted">
          빈 카드를 띄우는 대신 이 문장을 세워요 — 없는 수를 그린 그림이 제일 나쁜
          실패예요.
        </Text>
      </VStack>
    );
  }
  return <SimReady />;
}

function SimReady() {
  const [combo, setCombo] = useState('A|stop');
  const [horizon, setHorizon] = useState('1y');
  const [wScen, setWScen] = useState('base');

  const [method, stopKey] = combo.split('|');
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const scenarios: any[] = SIM.combos?.[combo] ?? SIM.scenarios;
  const base = scenarios.find((s) => s.key === 'base') ?? scenarios[0];
  const crisis = scenarios.find((s) => s.key === 'crisis');
  const baseH = base.horizons[horizon];
  const crisisH = crisis?.horizons?.[horizon];
  const wSc = scenarios.find((s) => s.key === wScen) ?? base;
  /* ★자료층이 **이미 정규화한 주간 몫**을 준다 — 화면이 안 접는다
     (`guards/screen-arithmetic`: 「집계는 자료층이 한다」). */
  const weeks = wSc.horizons[horizon].weightWeeks as
    {
      week: number;
      share: Record<string, number> | null;
      bands: { key: string; from: number; to: number }[] | null;
    }[] | null;
  /* eslint-enable @typescript-eslint/no-explicit-any */

  /** 풋볼 차트의 가로 눈금 — 모든 시나리오·모든 줄을 **한 축**에 둔다.
   *  축이 줄마다 다르면 막대 길이를 눈으로 못 견준다. */
  const span = useMemo(() => {
    let lo = 0, hi = 0;
    for (const sc of scenarios) {
      const h = sc.horizons[horizon];
      for (const p of [h.pnl, ...Object.values(h.sleeves) as Record<string, number>[]]) {
        lo = Math.min(lo, p['5']);
        hi = Math.max(hi, p['95']);
      }
    }
    return { lo, hi, w: hi - lo || 1 };
  }, [scenarios, horizon]);

  const x = (v: number) => ((v - span.lo) / span.w) * 100;

  /** 몫을 못 낸 주(σ 를 아직 못 잰 구간)는 **안 그린다** — 0 으로 그리면
   *  「그 주에 아무것도 안 들었다」가 되는데 그건 다른 말이다. */
  const weekly = useMemo(
    () => (weeks ?? []).filter((w) => w.bands !== null) as
      {
        week: number;
        share: Record<string, number>;
        bands: { key: string; from: number; to: number }[];
      }[],
    [weeks]);

  return (
    <VStack gap={1} width="100%" minWidth={0}>
      {/* ── 메타 줄 ─────────────────────────────────────────────────────── */}
      <HStack gap={2} width="100%" minWidth={0} alignItems="center" flexWrap="wrap">
        <Meta label="출발" value={`${SIM.start} 포지션`} />
        <Meta label="기간" value={baseH.label} />
        <Meta label="경로 수" value={`Base ${baseH.paths.toLocaleString()} · Crisis ${crisisH?.paths?.toLocaleString() ?? 'n/a'}`} />
        <Meta label="배분" value="주간 · 사전 변동성 동일 · 버퍼 적용" />
        <Meta label="전략 규칙" value={SIM.ruleMode} />
        <Box flexGrow={1} />
        <HStack gap={1} alignItems="center">
          {/* 240px — 176 에서 「C 변동성 타이밍」이 두 줄로 접혀 겹쳤다(실측). */}
          <Box width={300}>
            <Segmented label="결합 방식" value={method} fill
              onChange={(v) => setCombo(`${v}|${stopKey}`)}
              options={[{ value: 'A', label: 'A 콤포지트' },
                        { value: 'C', label: 'C 변동성 타이밍' }]} />
          </Box>
          <Box width={168}>
            <Segmented label="기간" value={horizon} fill onChange={setHorizon}
              options={[{ value: '3m', label: '3개월' },
                        { value: '6m', label: '6개월' },
                        { value: '1y', label: '1년' }]} />
          </Box>
          <Box width={132}>
            <Segmented label="드로다운 스톱" value={stopKey} fill
              onChange={(v) => setCombo(`${method}|${v}`)}
              options={[{ value: 'nostop', label: '끔' },
                        { value: 'stop', label: '켬' }]} />
          </Box>
        </HStack>
      </HStack>

      <Headline
        label="경로마다 배분을 다시 돌리면"
        statement={`Base Calmar ${plain(baseH.calmar)}`}
        detail={
          `Base 중앙 손익 ${eok(baseH.pnl['50'])}`
          + (crisisH
            ? ` · Crisis 하위 5% 최대낙폭 ${eok(crisisH.mdd['95'])}`
              + ` · Crisis 손실 확률 ${(crisisH.lossProb * 100).toFixed(1)}%`
            : '')
        } />

      <HStack gap={1} width="100%" minWidth={0} alignItems="flex-start">
        {/* 왼쪽 — 풋볼 차트 */}
        <VStack gap={0.5} width={900} flexShrink={0}>
          <Text font="label1" as="h2">시나리오별 {baseH.label} 손익</Text>
          <Text font="legal" as="p" color="fgMuted">
            막대 25~75% · 수염 5~95% · 흰 눈금 중앙값. 네 줄이 한 묶음이에요 —
            결합 북이 굵고 그 아래가 슬리브 셋이에요.
          </Text>
          <VStack gap={1} width="100%" minWidth={0}>
            {scenarios.map((sc) => (
              <VStack key={sc.key} gap={0.25} width="100%" minWidth={0}>
                <Text font="label2" as="h3">{sc.label}</Text>
                <Text font="legal" as="p" color="fgMuted">{sc.note}</Text>
                {[{ k: '__book', p: sc.horizons[horizon].pnl, bold: true },
                  ...SIM.keys.map((k: string) => (
                    { k, p: sc.horizons[horizon].sleeves[k], bold: false }))]
                  .map((row) => (
                    <HStack key={row.k} gap={1} width="100%" alignItems="center">
                      <Box width={88}>
                        <Text font={row.bold ? 'label1' : 'legal'} as="span"
                          color={row.bold ? undefined : 'fgMuted'} noWrap>
                          {row.k === '__book' ? '결합 북' : KEY_LABEL[row.k]}
                        </Text>
                      </Box>
                      <Box flexGrow={1} minWidth={0} height={row.bold ? 18 : 14}
                        className="sr-fb-track">
                        {/* 수염 5~95 */}
                        <div className="sr-fb-whisker" style={{
                          left: `${x(row.p['5'])}%`,
                          width: `${x(row.p['95']) - x(row.p['5'])}%`,
                        }} />
                        {/* 상자 25~75 */}
                        <div className="sr-fb-box" style={{
                          left: `${x(row.p['25'])}%`,
                          width: `${Math.max(0.4, x(row.p['75']) - x(row.p['25']))}%`,
                          background: `color-mix(in srgb, var(--sr-${row.p['50'] >= 0 ? 'up' : 'down'}) ${row.bold ? 34 : 22}%, var(--sr-card))`,
                        }} />
                        {/* 중앙값 */}
                        <div className="sr-fb-tick" style={{ left: `${x(row.p['50'])}%` }} />
                      </Box>
                      <Box width={88}>
                        <Text font={row.bold ? 'label1' : 'legal'} as="span"
                          tabularNumbers noWrap>{eok(row.p['50'])}</Text>
                      </Box>
                    </HStack>
                  ))}
              </VStack>
            ))}
          </VStack>
        </VStack>

        {/* 오른쪽 — 시나리오별 Calmar + 배분 경로 */}
        <VStack gap={0.5} flexGrow={1} minWidth={0}>
          <Text font="label1" as="h2">시나리오별 Calmar</Text>
          <Table>
            <TableHeader>
              <TableRow>
                <Th>시나리오</Th>
                <Th num>중앙 손익</Th>
                <Th num>하위 5% 손익</Th>
                <Th num>중앙 최대낙폭</Th>
                <Th num>하위 5% 최대낙폭</Th>
                <Th num>손실 확률</Th>
                <Th num title="Calmar = 중앙 손익 ÷ |중앙 최대낙폭|">Calmar</Th>
              </TableRow>
            </TableHeader>
            <TableBody>
              {scenarios.map((sc) => {
                const h = sc.horizons[horizon];
                return (
                  <TableRow key={sc.key} style={ROW}>
                    <TableCell>
                      <Text font="label2" as="span" noWrap>{sc.label}</Text>
                    </TableCell>
                    <Num tone={h.pnl['50']}>{eok(h.pnl['50'])}</Num>
                    <Num tone={h.pnl['5']}>{eok(h.pnl['5'])}</Num>
                    <Num tone={-1}>{eok(h.mdd['50'])}</Num>
                    <Num tone={-1}>{eok(h.mdd['95'])}</Num>
                    <Num>{`${(h.lossProb * 100).toFixed(1)}%`}</Num>
                    <CalmarCell v={h.calmar} />
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>

          <HStack gap={1} alignItems="center" width="100%">
            <Text font="label1" as="h2" noWrap>경로 위 슬리브 배분</Text>
            <Box flexGrow={1} />
            <Box width={168}>
              <Segmented label="배분 시나리오" value={wScen} fill onChange={setWScen}
                options={scenarios.map((s) => ({ value: s.key, label: s.label }))} />
            </Box>
          </HStack>
          {weekly.length > 0 ? (
            <>
              <Box className="sr-fb-area" height={120} width="100%">
                {weekly.map((w, i) => (
                  <div key={w.week} className="sr-fb-col"
                    style={{ left: `${(i / weekly.length) * 100}%`,
                             width: `${100 / weekly.length}%` }}
                    title={`${w.week}주 · `
                      + SIM.keys.map((k: string) =>
                        `${KEY_LABEL[k]} ${(w.share[k] * 100).toFixed(0)}%`).join(' · ')}>
                    {/* 띠의 아래/위는 **자료층이 준다** — 화면은 놓기만 한다. */}
                    {w.bands.map((b) => (
                      <div key={b.key} className="sr-fb-seg" style={{
                        bottom: `${b.from * 100}%`,
                        height: `${(b.to - b.from) * 100}%`,
                        background: `color-mix(in srgb, ${SLEEVE_INK[b.key] ?? 'var(--sr-fg)'} 42%, var(--sr-card))`,
                      }} />
                    ))}
                  </div>
                ))}
              </Box>
              <HStack gap={1.5} flexWrap="wrap">
                {SIM.keys.map((k: string) => (
                  <HStack key={k} gap={0.5} alignItems="center">
                    <Box width={10} height={10} borderRadius={100} style={{
                      background: `color-mix(in srgb, ${SLEEVE_INK[k]} 42%, var(--sr-card))`,
                    }} />
                    <Text font="legal" as="span" color="fgMuted" noWrap>
                      {KEY_LABEL[k]}
                    </Text>
                  </HStack>
                ))}
              </HStack>
              <Text font="legal" as="p" color="fgMuted">
                {`재배분 ${wSc.horizons[horizon].rebalance.median}회 / `
                 + `${wSc.horizons[horizon].rebalance.weeks}주 · `
                 + `버퍼로 건너뛴 주 ${wSc.horizons[horizon].rebalance.skippedMedian} · `
                 + `스톱 발동 확률 ${(wSc.horizons[horizon].stopProb * 100).toFixed(1)}% · `
                 + `DV01 한도 도달 n/a (이 판은 한도를 자본 환산으로만 써요)`}
              </Text>
            </>
          ) : (
            <Text font="legal" as="p" color="fgMuted">비중 경로가 안 구워졌어요.</Text>
          )}

          <Text font="legal" as="p" color="fgMuted">{SIM.methodNote}</Text>
          <Text font="legal" as="p" color="fgMuted">{SIM.whyNotMethod1}</Text>
        </VStack>
      </HStack>
    </VStack>
  );
}
