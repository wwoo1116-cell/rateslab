'use client';

/**
 * RV · MR · Momentum 세 탭이 **같이 쓰는** 프레임 (2026-12-04).
 *
 * 이 파일은 머리·손익·한도·낙폭·최근거래의 모양만 진다 — 전략마다 다른 보유
 * 내역은 `RvHoldings`/`MrHoldings`/`MomHoldings` 가 따로 지고, 이 컴포넌트는
 * `data.strategy` 로 골라 슬롯에 꽂을 뿐이다(화면 문법의 캐논 규칙 1).
 *
 * 격자·패널·KPI 줄·한도 막대는 `./shell` 의 공용 부품을 그대로 쓴다 — 다섯
 * 화면이 같은 부품을 쓰지 않으면 한쪽만 낡는다(CLAUDE.md 얼라인 §8).
 */
import * as React from 'react';

import { Box, VStack } from '@coinbase/cds-web/layout';
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@coinbase/cds-web/tables';
import { Text } from '@coinbase/cds-web/typography';

import { TimeChart } from '@/chart/TimeChart';

import { cutLineLabel, INFO_DRAWDOWN } from './copy';
import { Info } from './Info';
import {
  eok, eokAbs, eokTick, Num, recoveryText, signInk, Th,
} from '@/pm/trading/fmt';

import { MomHoldings } from './MomHoldings';
import { MrHoldings } from './MrHoldings';
import { RvHoldings } from './RvHoldings';
import {
  AsOfTag, BookGrid, GAP, irsWord, type Kpi, KpiStrip, LIMIT_INK, LimitBar, manBp, Panel,
  pct1, pctDelta,
} from './shell';
import { STRATEGY_LABEL, type CostMult, type StrategyPayload } from './types';

/** 보이는 구간의 순변화 방향 — 주선 잉크는 이 색이다(캐논: 「주선 잉크」). */
function netDir(values: readonly number[]): number {
  if (values.length < 2) return 0;
  return Math.sign(values[values.length - 1] - values[0]);
}

/** 지금의 「절반」 구간이 **언제 시작했나** — `rule` 이 적은 그 히스테리시스
 *  (문턱 아래로 들어가면 절반, 문턱의 **절반**을 되찾으면 돌아온다)를 이미
 *  있는 `drawdown` 배열에 그대로 적용해 찾는다. 적재물이 과거 절반 구간을
 *  따로 안 주므로(계약에 없다) **자리 계산**이다 — 새 수를 만드는 게 아니라
 *  이미 적힌 규칙을 좌표로 읽는다(`guards/screen-arithmetic` 의 그 구분). 지금
 *  절반이 아니면(`active` 가 끝에서 거짓) `null`. */
function cutStartIndex(dd: readonly number[], threshold: number): number | null {
  const restore = threshold / 2;
  let active = false;
  let start: number | null = null;
  for (let i = 0; i < dd.length; i += 1) {
    if (!active && dd[i] <= -threshold) { active = true; start = i; }
    else if (active && dd[i] >= -restore) { active = false; start = null; }
  }
  return start;
}

/** 전략별 보유 슬롯 — 짝이 아직 없으면 조용한 한 줄로 떨어진다. */
function HoldingsSlot({ data, bodyH }: { data: StrategyPayload; bodyH: number }) {
  if (data.strategy === 'rv') {
    return data.rv
      ? <RvHoldings rv={data.rv} bodyH={bodyH} decisionLine={data.decisionLines.rvHoldings} />
      : <Text as="span" font="legal" color="fgMuted">RV 보유 자료 없음</Text>;
  }
  if (data.strategy === 'mr') {
    return data.mr
      ? <MrHoldings mr={data.mr} bodyH={bodyH} decisionLine={data.decisionLines.mrHoldings} />
      : <Text as="span" font="legal" color="fgMuted">MR 보유 자료 없음</Text>;
  }
  return data.momentum
    ? <MomHoldings momentum={data.momentum} bodyH={bodyH} decisionLine={data.decisionLines.momHoldings} />
    : <Text as="span" font="legal" color="fgMuted">Momentum 보유 자료 없음</Text>;
}

export function StrategyView({ data, height, cost, onCost }: {
  data: StrategyPayload;
  height: number;
  cost: CostMult;
  onCost: (c: CostMult) => void;
}): React.ReactElement {
  const h = data.header;
  const label = STRATEGY_LABEL[data.strategy];

  const isRv = data.strategy === 'rv';
  // RV 는 상시 고정 북 — 배정·차이는 뜻이 없고, 대신 보는 것은 DV01 과 듀레이션이다.
  const rvRow = data.limits.find((r) => r.key === 'rv');
  const cashRow = data.limits.find((r) => r.key === 'cash');
  const rvDur = rvRow && cashRow && cashRow.value > 0
    ? rvRow.value / (cashRow.value * 1e-4)
    : null;

  const common: Kpi[] = [
    { key: 'calmar', label: 'Calmar', value: h.calmar == null ? 'n/a' : h.calmar.toFixed(2) },
    {
      key: 'pnl', label: '연손익', value: eok(h.annualPnl),
      tone: h.annualPnl >= 0 ? 'up' : 'down',
    },
    {
      key: 'mdd', label: '최대낙폭', value: eok(h.maxDrawdown),
      tone: h.maxDrawdown < 0 ? 'down' : undefined,
    },
    { key: 'recovery', label: '회복', value: recoveryText(h.recoveryDays) },
  ];
  const kpis: Kpi[] = isRv
    ? [
      ...common,
      { key: 'dv01', label: 'DV01', value: rvRow ? manBp(rvRow.value) : 'n/a' },
      { key: 'dur', label: '듀레이션', value: rvDur == null ? 'n/a' : `${rvDur.toFixed(2)}년` },
    ]
    : [
      { key: 'risk', label: '위험 비중', value: pct1(h.finalRisk) },
      { key: 'assigned', label: '배정', value: pct1(h.assigned) },
      { key: 'delta', label: '조정', value: pctDelta(h.delta) },
      ...common,
    ];

  // RV DV01 막대는 **천장(3,000만)** 기준이다 — 1,000만은 목표였고 한도가 아니다.
  const limitRows = data.limits.map((r) => (
    isRv && r.key === 'rv' ? { ...r, limit: 30_000_000 } : r
  ));

  const trades = data.trades;
  const hasDv01 = trades.some((x) => x.deltaDv01 != null);
  const hasCost = trades.some((x) => x.cost != null);
  // 예산 사건만 담긴 표는 「거래」가 아니다.
  const onlyBudget = trades.length > 0 && trades.every((x) => (x.reason ?? '').includes('예산'));

  const pnlDir = netDir(data.pnl.cum);

  return (
    <BookGrid
      height={height}
      kpi={<KpiStrip items={kpis} right={<AsOfTag date={data.asof} />} />}
      row1={(
        <>
          {/* ★「왜 이것인가」 한 줄은 **도움 단추 뒤**로 갔다
              [OWNER 2026-12-09 — 「카드 본문은 제목·라벨·수·그림만 진다」].
              그 문장은 적재물이 짜므로 설명서 상수에 베껠 수 없다 — `helpExtra`
              로 **넘겨서** 도움 패널의 「이 수의 전제」 칸에 세운다. 사실은 그대로
              있고 자리만 바뀐다(D-32 ① 의 그 문장이 지금 여기 있다). */}
          <Panel title="손익" grow={1} helpId="book.pnl"
            helpExtra={[irsWord(data.decisionLines.pnl ?? '')]}>
            {(bodyH) => (
              <TimeChart
                height={bodyH}
                accessibilityLabel={`${label} 누적 손익, 비용 ${cost}x`}
                dates={data.pnl.dates}
                lines={[{
                  id: 'cum',
                  values: data.pnl.cum,
                  color: (p) => p.resolve(signInk(pnlDir)),
                  area: 'solid',
                  areaColor: (p) => p.dim(p.resolve(signInk(pnlDir)), 10),
                  // 축이 `240000000` 처럼 서면 못 읽는다(실측 2026-12-04).
                  format: eokTick,
                }]}
                precision={0}
                hoverLabel={(i) => `${data.pnl.dates[i]} · 누적 ${eok(data.pnl.cum[i])}`}
              />
            )}
          </Panel>
          <Panel title="보유" grow={1.6} helpId="book.holdings">
            {(bodyH) => <HoldingsSlot data={data} bodyH={bodyH} />}
          </Panel>
        </>
      )}
      row2={(
        <>
          {/* ★0건이면 패널을 아예 세우지 않는다 [OWNER 15:52] — 빈 상자도
              「사건 없음」 문장도 화면을 먹는다. 아래 두 패널이 폭을 나눠 받는다. */}
          {trades.length === 0 ? null : (
          <Panel title={onlyBudget ? '예산 변경 이력' : '최근 거래'} grow={1.2} scroll
            helpId="book.trades" helpExtra={[irsWord(data.decisionLines.trades ?? '')]}>
            <Table variant="ruled">
              <TableHeader>
                <TableRow>
                  <Th>날짜</Th>
                  <Th>종목</Th>
                  {hasDv01 ? <Th num title="양수 = 리시브">ΔDV01</Th> : null}
                  {hasCost ? <Th num>비용</Th> : null}
                  <Th>계기</Th>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.trades.map((t, i) => (
                  <TableRow key={`${t.date}-${i}`}>
                    <TableCell>
                      <Text as="span" font="legal" noWrap>{t.date}</Text>
                    </TableCell>
                    <TableCell>
                      <Text as="span" font="label2" noWrap>{t.instrument}</Text>
                    </TableCell>
                    {/* ★「—」뿐인 열은 열째로 없앤다 — 모르는 수를 0 으로 적지도 않는다. */}
                    {hasDv01 ? (
                      <Num tone={t.deltaDv01 ?? undefined}>
                        {t.deltaDv01 == null ? '—' : eok(t.deltaDv01)}
                      </Num>
                    ) : null}
                    {hasCost ? <Num>{t.cost == null ? '—' : eokAbs(t.cost)}</Num> : null}
                    <TableCell>
                      <Text as="span" font="legal" color="fgMuted">{t.reason}</Text>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Panel>
          )}
          <Panel title="한도 사용" grow={1} helpId="book.limits"
            helpExtra={[irsWord(data.decisionLines.limits ?? '')]}>
            <VStack gap={2} width="100%">
              {limitRows.map((row) => <LimitBar key={row.key} row={row} />)}
            </VStack>
          </Panel>
          <Panel
            grow={1}
            title="낙폭 관리"
            helpId="book.drawdown"
            helpExtra={[irsWord((isRv ? data.decisionLines.rvDrawdown : data.decisionLines.overlayDrawdown) ?? '')]}
            right={(
              <Text
                as="span"
                font="legal"
                color={data.drawdown.cut && !isRv ? undefined : 'fgMuted'}
                style={data.drawdown.cut && !isRv ? { color: LIMIT_INK } : undefined}
              >
                {(() => {
                  const dd = data.drawdown.drawdown;
                  // RV 는 배분기·낙폭 통제의 대상이 아니다 — 예산은 늘 100%다.
                  if (isRv) return `예산 상시 100% · 현재 낙폭 ${eok(dd[dd.length - 1])}`;
                  if (!data.drawdown.cut) return '정상';
                  const last = data.drawdown.drawdown[data.drawdown.drawdown.length - 1];
                  const start = cutStartIndex(data.drawdown.drawdown, data.drawdown.threshold);
                  // 시작일을 못 찾으면(자료가 짧아 경계가 안 보이면) 수를 지어내지 않고 날짜를 뺀다.
                  const since = start == null ? '' : ` (${data.drawdown.dates[start].slice(5)}부터)`;
                  return `현재 ${eok(last)} · 예산 절반${since}`;
                })()}
              </Text>
            )}
          >
            {(bodyH) => {
              const ruleH = 34;
              const chartH = Math.max(100, bodyH - ruleH - GAP);
              const cutStart = data.drawdown.cut && !isRv
                ? cutStartIndex(data.drawdown.drawdown, data.drawdown.threshold)
                : null;
              return (
                <Box flexDirection="column" style={{ height: bodyH, gap: GAP }}>
                  <Box style={{ flexShrink: 0 }}>
                    <TimeChart
                      height={chartH}
                      accessibilityLabel={`${label} 낙폭, 절반 문턱 ${eok(-data.drawdown.threshold)}, 복원 문턱 ${eok(-data.drawdown.threshold / 2)}`}
                      dates={data.drawdown.dates}
                      lines={[{
                        // 얇은 선 + 옅은 면 — 「굵은 파란 덩어리」금지(브리프 지시).
                        id: 'dd', values: data.drawdown.drawdown, color: (p) => p.down, area: 'solid',
                        areaColor: (p) => p.dim(p.down, 10),
                        format: eokTick,
                      }]}
                      priceLines={isRv ? undefined : [
                        // 감축선 — 빨강 점선(캐논 한도선).
                        { value: -data.drawdown.threshold, color: (p) => p.resolve(LIMIT_INK), dash: true },
                        // 복원선 — 절반(규칙의 그 절반)을 되찾으면 돌아온다. 회색 점선.
                        { value: -data.drawdown.threshold / 2, color: (p) => p.resolve('var(--color-fgMuted)'), dash: true },
                      ]}
                      markLines={cutStart == null ? undefined : [
                        { index: cutStart, label: '절반 시작', tone: 'muted' },
                      ]}
                      precision={0}
                      hoverLabel={(i) => `${data.drawdown.dates[i]} · 낙폭 ${eok(data.drawdown.drawdown[i])}`}
                    />
                  </Box>
                  {/* ★규칙 문장은 **ⓘ 안**으로 갔다 [OWNER 카피 패스].
                      화면에 남는 것은 상태와 기준선뿐이다. */}
                  <Box alignItems="center" style={{ gap: 6, flexShrink: 0 }}>
                    {isRv ? null : (
                      <Text as="span" font="legal" color="fgMuted">
                        {cutLineLabel(eok(-data.drawdown.threshold))}
                      </Text>
                    )}
                    <Info label="낙폭 관리 규칙">{INFO_DRAWDOWN}</Info>
                  </Box>
                </Box>
              );
            }}
          </Panel>
        </>
      )}
    />
  );
}
