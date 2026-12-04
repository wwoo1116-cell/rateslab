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
import {
  eok, eokAbs, eokTick, Num, recoveryText, signInk, Th,
} from '@/pm/trading/fmt';

import { MomHoldings } from './MomHoldings';
import { MrHoldings } from './MrHoldings';
import { RvHoldings } from './RvHoldings';
import {
  BookGrid, CostPills, GAP, type Kpi, KpiStrip, LIMIT_INK, LimitBar, Panel, pct1, pctDelta,
} from './shell';
import { STRATEGY_LABEL, type CostMult, type StrategyPayload } from './types';

/** 보이는 구간의 순변화 방향 — 주선 잉크는 이 색이다(캐논: 「주선 잉크」). */
function netDir(values: readonly number[]): number {
  if (values.length < 2) return 0;
  return Math.sign(values[values.length - 1] - values[0]);
}

/** 전략별 보유 슬롯 — 짝이 아직 없으면 조용한 한 줄로 떨어진다. */
function HoldingsSlot({ data, bodyH }: { data: StrategyPayload; bodyH: number }) {
  if (data.strategy === 'rv') {
    return data.rv
      ? <RvHoldings rv={data.rv} bodyH={bodyH} />
      : <Text as="span" font="legal" color="fgMuted">RV 보유 자료가 없어요.</Text>;
  }
  if (data.strategy === 'mr') {
    return data.mr
      ? <MrHoldings mr={data.mr} bodyH={bodyH} />
      : <Text as="span" font="legal" color="fgMuted">MR 보유 자료가 없어요.</Text>;
  }
  return data.momentum
    ? <MomHoldings momentum={data.momentum} bodyH={bodyH} />
    : <Text as="span" font="legal" color="fgMuted">Momentum 보유 자료가 없어요.</Text>;
}

export function StrategyView({ data, height, cost, onCost }: {
  data: StrategyPayload;
  height: number;
  cost: CostMult;
  onCost: (c: CostMult) => void;
}): React.ReactElement {
  const h = data.header;
  const label = STRATEGY_LABEL[data.strategy];

  const kpis: Kpi[] = [
    { key: 'risk', label: '최종 위험', value: pct1(h.finalRisk) },
    { key: 'assigned', label: '배정', value: pct1(h.assigned) },
    { key: 'delta', label: '차이', value: pctDelta(h.delta) },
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

  const pnlDir = netDir(data.pnl.cum);

  return (
    <BookGrid
      height={height}
      kpi={<KpiStrip items={kpis} right={<CostPills value={cost} onChange={onCost} />} />}
      row1={(
        <>
          <Panel title="손익" grow={1}>
            {(bodyH) => (
              <TimeChart
                height={bodyH}
                accessibilityLabel={`${label} 누적 손익, 비용 ${cost}x`}
                dates={data.pnl.dates}
                lines={[{
                  id: 'cum',
                  values: data.pnl.cum,
                  color: (p) => p.resolve(signInk(pnlDir)),
                  area: 'dots',
                  // 축이 `240000000` 처럼 서면 못 읽는다(실측 2026-12-04).
                  format: eokTick,
                }]}
                precision={0}
                hoverLabel={(i) => `${data.pnl.dates[i]} · 누적 ${eok(data.pnl.cum[i])}`}
              />
            )}
          </Panel>
          <Panel title="보유" grow={1.6}>
            {(bodyH) => <HoldingsSlot data={data} bodyH={bodyH} />}
          </Panel>
        </>
      )}
      row2={(
        <>
          <Panel title="최근 거래" grow={1.2} scroll>
            {data.trades.length === 0 ? (
              /* ★머리만 선 표는 「0건이다」로 읽힌다 — 이 신호엔 북 층 사건이
                 없었다는 뜻이므로 그렇게 적는다. */
              <Text as="p" font="legal" color="fgMuted">
                이 신호에는 이번 구간에 기록된 북 층 사건이 없어요.
              </Text>
            ) : (
            <Table variant="ruled">
              <TableHeader>
                <TableRow>
                  <Th>날짜</Th>
                  <Th>종목</Th>
                  <Th num title="양수 = 리시브">ΔDV01</Th>
                  <Th num>비용</Th>
                  <Th>까닭</Th>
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
                    {/* ★모르는 수는 **0 이 아니라 「—」**다 — 0 은 「안 쳤다」는
                        다른 말이고, 이 줄들은 체결 수량을 모르는 북 층 사건이다. */}
                    <Num tone={t.deltaDv01 ?? undefined}>
                      {t.deltaDv01 == null ? '—' : eok(t.deltaDv01)}
                    </Num>
                    <Num>{t.cost == null ? '—' : eokAbs(t.cost)}</Num>
                    <TableCell>
                      <Text as="span" font="legal" color="fgMuted">{t.reason}</Text>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            )}
          </Panel>
          <Panel title="한도 사용">
            <VStack gap={2} width="100%">
              {data.limits.map((row) => <LimitBar key={row.key} row={row} />)}
            </VStack>
          </Panel>
          <Panel
            title="낙폭 관리"
            right={(
              <Text
                as="span"
                font="legal"
                color={data.drawdown.cut ? undefined : 'fgMuted'}
                style={data.drawdown.cut ? { color: LIMIT_INK } : undefined}
              >
                {data.drawdown.cut ? '걸려 있어요' : '정상'}
              </Text>
            )}
          >
            {(bodyH) => {
              const ruleH = 34;
              const chartH = Math.max(100, bodyH - ruleH - GAP);
              return (
                <Box flexDirection="column" style={{ height: bodyH, gap: GAP }}>
                  <Box style={{ flexShrink: 0 }}>
                    <TimeChart
                      height={chartH}
                      accessibilityLabel={`${label} 낙폭, 문턱 ${eok(-data.drawdown.threshold)}`}
                      dates={data.drawdown.dates}
                      lines={[{
                        id: 'dd', values: data.drawdown.drawdown, color: (p) => p.down, area: 'solid',
                        format: eokTick,
                      }]}
                      priceLines={[{ value: -data.drawdown.threshold, color: (p) => p.resolve(LIMIT_INK), dash: true }]}
                      precision={0}
                      hoverLabel={(i) => `${data.drawdown.dates[i]} · 낙폭 ${eok(data.drawdown.drawdown[i])}`}
                    />
                  </Box>
                  <Text as="p" font="legal" color="fgMuted" style={{ flexShrink: 0 }}>
                    {data.drawdown.rule}
                  </Text>
                </Box>
              );
            }}
          </Panel>
        </>
      )}
    />
  );
}
