'use client';

/**
 * Momentum 전략 화면의 보유 — 보유 표 · 목표·방 두 블록을 한 패널 안에 쌓는다.
 *
 * ★「신호 균형」(추세·매크로 발산 막대) 블록은 **뺐다** [OWNER 스코프 컷
 *  2026-12-04 15:05 데드라인] — 겹침·클리핑·안쪽 스크롤이 났고, 깨끗이 못
 *  맞추면 통째로 숨기고 표에 자리를 주라는 지시였다. 재설계(「오늘 판단」
 *  모양)는 다음 레인.
 *
 * ★표 몸은 캐논 CDS `Table`/`TableRow`/`TableCell` + `DENSE_ROW_H` —
 *  `RvHoldings` 와 같은 조합이다(캐논 규칙 1). 같은 북의 세 탭이 표마다 다른
 *  행 높이를 쓰면 탭을 넘길 때 표가 들썩인다.
 *
 * ★DV01·손익 칸은 `table/tint.ts` 의 `directionClass` — DV01 도 손익처럼 부호가
 *  방향을 말하므로(`+DV01 = 리시브`, types.ts 단위 규약) 같은 틴트를 쓴다.
 *
 * ★신호 종합 한 줄도 **인라인 SVG**(장식, `aria-hidden`) — 신호별 세부 목록은
 *  겹침·클리핑·스크롤이 나서 뺐다(아래 「신호 균형」 주석).
 *
 * ★목표·방 블록의 리시브/페이 방은 `shell::Gauge` 재사용 — 같은 축(둘의 최대
 *  를 100 으로)으로 두 계기를 그리면 길이 차이가 곧 비대칭이다. 새 막대를
 *  만들지 않았다(캐논 규칙 1 · "already in codebase" 를 먼저 쓴다).
 *
 * ★높이: 보유 표·목표 표·방 블록은 **내용 높이**(고정, flexShrink 0)만 쓰고,
 *  신호 블록이 `flexGrow:1` 로 남는 전부를 먹는다 — 6행이 그 안에서 다시
 *  `flexGrow:1` 로 똑같이 나눠 가지므로 `bodyH` 가 크든 작든 빈 띠 없이
 *  찬다("MUST FIT" 지시). 바깥 `overflow:hidden` 이 창 스크롤을 막는다.
 */

import { Box, VStack } from '@coinbase/cds-web/layout';
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@coinbase/cds-web/tables';
import { Text } from '@coinbase/cds-web/typography';

import { DENSE_ROW_H } from '@/table/rowHeight';
import { directionClass } from '@/table/tint';

import {
  Num, plain, signed, signInk, Th,
} from '../trading/fmt';
import { Gauge, manBp } from './shell';
import type { StrategyPayload } from './types';

const ROW = { height: DENSE_ROW_H } as const;

/** 네 부품 한 벌 — DV01·손익이 같이 쓴다(`table/tint.ts` 캐논, `RvHoldings::PnlCell`
 *  과 같은 조합). */
function SignedCell({ v }: { v: number }) {
  // DV01 은 **만원/bp** 다 — 억으로 적으면 전부 「0.00억」이 된다(오너 지적).
  const text = manBp(v, true);
  return (
    <TableCell className="sr-num" justifyContent="flex-end" >
      <Text font="label2" as="span" tabularNumbers noWrap className={directionClass(v)}>
        {text}
      </Text>
    </TableCell>
  );
}

/** 보유 한 줄과 목표 한 줄을 **테너로 합친다** — 패널 10 지시의 「ONE table」.
 *  두 표(보유·목표)가 따로 섰던 앞판은 같은 테너를 두 번 적었다. 테너가
 *  같은 짝이 없으면(목표만 있고 아직 안 들어간 테너) 금리·손익 칸은 `null` —
 *  화면이 그 칸을 지어내지 않는다. */
type MomRow = {
  tenor: '3Y' | '10Y';
  targetDv01: number;
  heldDv01: number;
  diff: number;
  entryRatePct: number | null;
  currentRatePct: number | null;
  pnl: number | null;
};

function buildRows(momentum: NonNullable<StrategyPayload['momentum']>): MomRow[] {
  return momentum.target.map((t) => {
    const h = momentum.holdings.find((x) => x.tenor === t.tenor);
    return {
      tenor: t.tenor,
      targetDv01: t.targetDv01,
      heldDv01: t.heldDv01,
      diff: t.targetDv01 - t.heldDv01,
      entryRatePct: h?.entryRatePct ?? null,
      currentRatePct: h?.currentRatePct ?? null,
      pnl: h?.pnl ?? null,
    };
  });
}

function HoldingRow({ row, hasEntryRate, hasCurrentRate, hasPnl }: {
  row: MomRow; hasEntryRate: boolean; hasCurrentRate: boolean; hasPnl: boolean;
}) {
  return (
    <TableRow style={ROW}>
      <Num>{row.tenor}</Num>
      <SignedCell v={row.targetDv01} />
      <SignedCell v={row.heldDv01} />
      <SignedCell v={row.diff} />
      {hasEntryRate ? (
        <Num>{row.entryRatePct == null ? '—' : `${plain(row.entryRatePct, 3)}%`}</Num>
      ) : null}
      {hasCurrentRate ? (
        <Num>{row.currentRatePct == null ? '—' : `${plain(row.currentRatePct, 3)}%`}</Num>
      ) : null}
      {hasPnl ? (
        row.pnl == null ? <Num>{'—'}</Num> : <SignedCell v={row.pnl} />
      ) : null}
    </TableRow>
  );
}

/** 신호 종합 — 추세+매크로 전체 평균을 **한 줄 발산 막대**로 요약한다
 *  [OWNER 스코프 컷 2026-12-04 15:05 — 전체 목록(신호마다 한 줄)은 겹침·
 *  클리핑·안쪽 스크롤이 나서 뺐고, 고정 높이 한 줄만 남긴다. 늘지 않는
 *  높이라 못 넘친다]. `.reduce(` 금지라 루프로 합한다. */
function signalAverage(momentum: NonNullable<StrategyPayload['momentum']>): number {
  const all = [...momentum.trend, ...momentum.macro];
  if (all.length === 0) return 0;
  let sum = 0;
  for (const s of all) sum += s.value;
  return sum / all.length;
}

/** 장식 그림(`guards/roving-tabindex.test.tsx` DECORATION) — 핸들러 없음,
 *  `aria-hidden`. 옆 글자(라벨·값)가 같은 수를 이미 말한다. */
function SignalSummaryBar({ value }: { value: number }) {
  const v = Math.max(-1, Math.min(1, value));
  const barW = Math.abs(v) * 50;
  const barX = v >= 0 ? 50 : 50 - barW;
  return (
    <Box alignItems="center" style={{ gap: 8, flexShrink: 0 }}>
      <Text font="legal" as="span" color="fgMuted" noWrap style={{ width: 200, flexShrink: 0 }}>
        신호 합성 (−1 페이 … +1 리시브)
      </Text>
      <Box style={{ flexGrow: 1, minWidth: 0 }}>
        <svg width="100%" height="16" viewBox="0 0 100 16" preserveAspectRatio="none" aria-hidden="true">
          <rect x={0} y={0} width={100} height={16} rx={3} fill="var(--sr-control)" />
          <line x1={50} y1={0} x2={50} y2={16} stroke="var(--color-bgLine)" strokeWidth={1} />
          {v !== 0 ? (
            <rect x={barX} y={2} width={barW} height={12} rx={2} fill={signInk(v)} opacity={0.85} />
          ) : null}
        </svg>
      </Box>
      <Text font="legal" as="span" tabularNumbers noWrap className={directionClass(v)}
        style={{ width: 44, textAlign: 'right', flexShrink: 0 }}>
        {signed(v, 2)}
      </Text>
    </Box>
  );
}

/** 리시브/페이 방이 쓰는 비대칭의 까닭 — `othersNet` 의 부호가 어느 쪽을
 *  좁히는지를 한 줄로 말한다. 화면이 숫자를 보고 짓는 것이 아니라 규약
 *  (`+DV01=리시브`)을 그대로 따라간다. */
function roomNote(othersNet: number): string {
  if (othersNet > 0) {
    return `나머지 신호가 리시브로 ${manBp(Math.abs(othersNet))}/bp 를 쓰고 있어 리시브 여유가 그만큼 좁음.`;
  }
  if (othersNet < 0) {
    return `나머지 신호가 페이로 ${manBp(Math.abs(othersNet))}/bp 를 쓰고 있어 페이 여유가 그만큼 좁음.`;
  }
  // 대칭(순 DV01 = 0)일 때는 적을 말이 없다 [OWNER 2026-12-04 15:5x — 그 문장 삭제].
  return '';
}

/** 보유 결정 한 줄 — payload 에서 계산한다(하드코딩 금지). 목표 = 보유면
 *  「오늘 주문 없음」이고, 「주문 있음 · 목표와 차이 없음」처럼 스스로 모순인
 *  문장은 쓰지 않는다 [OWNER 2026-12-04 15:5x]. */
function buildDecisionLine(momentum: NonNullable<StrategyPayload['momentum']>): string {
  const posText = momentum.target
    .map((t) => `${t.tenor} ${t.heldDv01 >= 0 ? '리시브' : '페이'}`)
    .join(' · ');
  const flat = momentum.target.every((t) => t.targetDv01 === t.heldDv01);
  const entryDate = momentum.holdings[0]?.entryDate;
  const since = entryDate ? ` · ${entryDate}부터 유지` : '';
  return `지금 포지션 ${posText} 유지 · ${flat ? '오늘 주문 없음' : '오늘 주문 있음'}${since}`;
}

export function MomHoldings({ momentum, bodyH }: {
  momentum: NonNullable<StrategyPayload['momentum']>;
  bodyH: number;
  /** 백엔드 결정 한 줄 — 더는 안 쓴다. 스스로 모순이던 문장이 있었다
   *  [OWNER 2026-12-04 15:5x — payload 에서 계산해 세운다]. */
  decisionLine?: string;
}): React.ReactElement {
  const maxRoom = Math.max(momentum.room.receive, momentum.room.pay, 1);
  const rows = buildRows(momentum);
  const hasEntryRate = rows.some((r) => r.entryRatePct != null);
  const hasCurrentRate = rows.some((r) => r.currentRatePct != null);
  const hasPnl = rows.some((r) => r.pnl != null);
  const decisionLine = buildDecisionLine(momentum);
  const room = roomNote(momentum.room.othersNet);

  return (
    /* ★`hidden` 이 아니라 `auto` 다 [실측 2026-12-04 1440x900]: 내용이 392px 인데
       상자가 297px 이라 **95px 이 조용히 잘리고 있었다**(손익 칸과 여유 설명줄이
       사라졌다). 자르는 것보다 패널 안에서 구르는 쪽이 낫다 — 창은 그대로 안 구른다. */
    <VStack width="100%" minWidth={0} style={{ height: bodyH, overflowY: 'auto', overflowX: 'hidden', gap: 8 }}>
      <Text as="p" font="legal" color="fgMuted" style={{ flexShrink: 0 }}>{decisionLine}</Text>

      {/* (a) 보유 — **표 하나**(패널 10 지시): 목표·보유·차이·금리·손익을 테너로
          합친다. ★안쪽 제목을 **안 적는다** — 패널 제목이 이미 「보유」라 같은
          낱말이 세로로 두 번 섰다(실측 2026-12-04). */}
      <Box flexDirection="column" style={{ flexShrink: 0, gap: 2 }}>
        <Table>
          <TableHeader>
            <TableRow style={ROW}>
              <Th num>만기</Th>
              <Th num>목표 DV01</Th>
              <Th num title="양수 = 리시브(금리 하락 시 이익)">보유 DV01</Th>
              <Th num title="목표 − 보유">조정</Th>
              {hasEntryRate ? <Th num>진입 금리</Th> : null}
              {hasCurrentRate ? <Th num>현재 금리</Th> : null}
              {hasPnl ? <Th num>손익</Th> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <HoldingRow key={r.tenor} row={r}
                hasEntryRate={hasEntryRate} hasCurrentRate={hasCurrentRate} hasPnl={hasPnl} />
            ))}
          </TableBody>
        </Table>
      </Box>

      {/* (b) 신호 균형 — 신호마다 한 줄씩 늘어서던 목록은 겹침·클리핑·안쪽
          스크롤이 나던 블록이라 **뺐다** [OWNER 스코프 컷 2026-12-04 15:05
          데드라인 — 「못 맞추면 통째로 숨기고 표에 자리를 준다」]. 고정
          높이 한 줄(종합 평균)만 남겨 못 넘치게 했다. 신호별 세부·거시
          합성 재설계는 다음 레인. */}
      <SignalSummaryBar value={signalAverage(momentum)} />


      {/* (c) 여유 — 목표 표는 (a)로 합쳐졌고, 여기엔 리시브/페이 여유 계기만 남는다. */}
      <Box flexDirection="column" style={{ flexShrink: 0, gap: 2 }}>
        <Text font="legal" as="span" color="fgMuted">여유</Text>
        <VStack gap={1}>
          <Gauge label="리시브 여유" pct={(momentum.room.receive / maxRoom) * 100}
            value={`${manBp(momentum.room.receive)}/bp`} marks={[]} tone={signInk(1)} />
          <Gauge label="페이 여유" pct={(momentum.room.pay / maxRoom) * 100}
            value={`${manBp(momentum.room.pay)}/bp`} marks={[]} tone={signInk(-1)} />
        </VStack>
        {room ? <Text font="legal" as="p" color="fgMuted">{room}</Text> : null}
      </Box>
    </VStack>
  );
}
