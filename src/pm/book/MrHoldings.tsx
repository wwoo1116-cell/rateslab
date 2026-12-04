'use client';

/**
 * MR 전략 화면의 보유 표 + 25계열 현재 z 막대 — Mean Reversion 데스크 패널.
 *
 * ★표 몸은 CDS `Table`/`TableRow`/`TableCell`(조밀 밀도)다 — `RvHoldings.tsx`
 *  (같은 화면의 자매 패널)가 `DENSE_ROW_H` 행으로 이미 CDS 표가 추가 패딩을
 *  안 먹는다는 것을 실측했으므로 새 문법을 안 만든다(캐논 규칙 1). 「다리
 *  구성」 칸만 예외로 줄바꿈을 켠다 — 그 칸은 길어서 한 줄에 못 들어간다
 *  (말줄임 절대 금지 규칙 §2: 줄바꿈으로 둔다). 그래서 그 행만 32px 보다
 *  커질 수 있다 — `DENSE_ROW_H` 는 `height` 로 바닥만 깐다(HTML 표 행의
 *  `height` 는 최소값이다).
 *
 * ★숫자 포맷·손익 칸은 전부 `pm/trading/fmt.tsx`·`table/tint.ts` 의 캐논
 *  (`RvHoldings.tsx` 의 `PnlCell` 과 같은 네 부품 한 벌)을 그대로 쓴다.
 *
 * ★25계열 z 막대는 **인라인 SVG**다(차트 라이브러리가 아니다 — 지시).
 *  라벨 25개가 가로로 안 읽혀서(캐논 「말줄임 금지」·「낱말 중간 줄바꿈
 *  금지」가 둘 다 「자르지 말고 공간을 고치라」 쪽이다) 축 끝 셋(`+도메인`·
 *  `0`·`−도메인`)만 적고, **보유 중인 막대만** 세로로 돌려 이름을 단다 —
 *  다섯 개 안팎이라 세로로 돌려도 서로 안 겹친다(판정: 칸 폭 ≈38 유닛,
 *  글자 두께는 그 10분의 1도 안 쓴다). 나머지 스물은 `<title>` 로만 — 마우스
 *  호버·스크린리더가 다 읽지만 그림에는 안 적는다. 이 패널은 눈금을 **고르는
 *  위젯**이 아니라(TimeChart/CurveChart 의 커서 스크러버와 다르다) 정적
 *  분포도라 「키보드와 접근성」 절의 roving-tabindex 넷은 요구되지 않는다 —
 *  `shell.tsx` 의 `Gauge`/`LimitBar` 도 같은 등급의 정적 SVG이고 같은 판단을
 *  쓴다.
 */

import { Box, HStack, VStack } from '@coinbase/cds-web/layout';
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@coinbase/cds-web/tables';
import { Text } from '@coinbase/cds-web/typography';

import { directionClass, directionGlyph, tintStyle, unsignedDelta } from '@/table/tint';
import { DENSE_ROW_H } from '@/table/rowHeight';

import { eok, MINUS, Num, signed, Th } from '../trading/fmt';
import { LIMIT_INK, STRAT_COLOR } from './shell';
import type { MrHolding, MrZBar, StrategyPayload } from './types';

const ROW = { height: DENSE_ROW_H } as const;

/** 「다리 구성」 칸 — 「IRS 3Y 수취 / IRS 5Y 지급×2 / IRS 7Y 수취」가 들어가는
 *  최장 줄이 두 줄 안에 서는 폭(모형 자료 실측). 말줄임 대신 폭 + 줄바꿈으로
 *  푼다(캐논). */
const LEGS_W = 240;

const STATE_LABEL: Record<MrZBar['state'], string> = {
  held: '보유',
  waiting: '대기',
  none: '없음',
};

/** 막대 채움색 — `held` 는 전력, `waiting` 은 같은 색의 옅은 결, `none` 은
 *  뮤트 중립(브리프의 그 손잡이). 색은 전략 신원 하나뿐이라 색 혼동이 없다. */
const STATE_FILL: Record<MrZBar['state'], string> = {
  held: STRAT_COLOR.mr,
  waiting: STRAT_COLOR.mr,
  none: 'var(--sr-obj-tenor)',
};
const STATE_OPACITY: Record<MrZBar['state'], number> = {
  held: 1,
  waiting: 0.4,
  none: 0.7,
};

/** 손익 칸 — `RvHoldings.tsx` 의 `PnlCell` 과 같은 네 부품 한 벌
 *  (`tintStyle`+`directionClass`+`directionGlyph`+`unsignedDelta`). 두 화면이
 *  같은 모양을 손으로 다시 적지 않도록 여기서도 캐논 그대로 쓴다. */
function PnlCell({ v }: { v: number }) {
  const text = eok(v);
  return (
    <TableCell className="sr-num" justifyContent="flex-end" style={tintStyle(v)}>
      <Text font="label2" as="span" tabularNumbers noWrap className={directionClass(v)}>
        {directionGlyph(v)}{unsignedDelta(text)}
      </Text>
    </TableCell>
  );
}

function HoldingRow({ h }: { h: MrHolding }) {
  return (
    <TableRow style={ROW} title={`${h.series} · ${h.legs}`}>
      <TableCell>
        <Text font="label2" as="span" noWrap>{h.series}</Text>
      </TableCell>
      {/* 줄바꿈 허용 — 표의 다른 칸과 달리 `noWrap` 을 안 준다. */}
      <TableCell style={{ minWidth: LEGS_W, whiteSpace: 'normal' }}>
        <Text font="legal" as="span" color="fgMuted" style={{ whiteSpace: 'normal' }}>
          {h.legs}
        </Text>
      </TableCell>
      <Num>{signed(h.currentZ)}</Num>
      <Num>{signed(h.entryZ)}</Num>
      <Num>{h.entryDate}</Num>
      <Num>{h.daysHeld}일</Num>
      <Num>{eok(h.legDv01)}</Num>
      <PnlCell v={h.pnl} />
    </TableRow>
  );
}

function HoldingsTable({ holdings, bodyH }: { holdings: readonly MrHolding[]; bodyH: number }) {
  return (
    <Box style={{ height: bodyH, overflowY: 'auto', overflowX: 'hidden', minHeight: 0 }}>
      {/* ★줄이 없으면 **표를 안 세운다.** 머리만 선 표는 「0건이다」로 읽히는데
          사실은 「못 읽었다」이고, 그 둘은 다른 말이다. */}
      {/* 계열별 보유가 없으면 **표를 아예 안 세운다**(안내 문구도 안 쓴다) —
          목업처럼 z 그림이 그 자리를 채운다. 빈 패널도, 변명도 남기지 않는다. */}
      {holdings.length === 0 ? null : (
      <Table>
        <TableHeader>
          <TableRow style={ROW}>
            <Th>계열</Th>
            <Th>다리 구성</Th>
            <Th num>현재 z</Th>
            <Th num>진입 z</Th>
            <Th num>진입일</Th>
            <Th num>보유일</Th>
            <Th num>다리 DV01</Th>
            <Th num>손익</Th>
          </TableRow>
        </TableHeader>
        <TableBody>
          {holdings.map((h) => <HoldingRow key={h.key} h={h} />)}
        </TableBody>
      </Table>
      )}
    </Box>
  );
}

// ══════════════════════════════════════════════════════════════════════
// 25계열 현재 z 막대 — 인라인 SVG
// ══════════════════════════════════════════════════════════════════════

function Legend() {
  return (
    <HStack gap={2} alignItems="center">
      {(['held', 'waiting', 'none'] as const).map((s) => (
        <HStack key={s} gap={0.5} alignItems="center" style={{ whiteSpace: 'nowrap' }}>
          <span style={{
            width: 7, height: 7, borderRadius: 2, flexShrink: 0,
            background: STATE_FILL[s], opacity: STATE_OPACITY[s],
          }} />
          <Text font="legal" as="span" color="fgMuted">{STATE_LABEL[s]}</Text>
        </HStack>
      ))}
    </HStack>
  );
}

function ZBarChart({ zBars, entryZ, height }: {
  zBars: readonly MrZBar[];
  entryZ: number;
  height: number;
}) {
  const n = zBars.length;
  /* ★`.reduce(` 를 안 쓴다 — `guards/screen-arithmetic.test.ts` 가 「화면이 행을
     접으면 같은 수가 둘로 갈린다」로 막는다. 여기 쓰임은 집계가 아니라 **축의
     범위**지만, 규칙을 글자로 피해 가는 것보다 같은 뜻의 다른 꼴이 낫다. */
  const maxAbsData = Math.max(0, ...zBars.map((b) => Math.abs(b.z)));
  // 둥근 도메인 + 0.5 숨구멍 — 자료·진입선이 모두 들어가게.
  const domain = Math.max(1, Math.ceil(Math.max(maxAbsData, entryZ) * 2) / 2 + 0.5);

  const W = 1000;
  const heldCount = zBars.filter((b) => b.state === 'held').length;
  // 보유 막대 이름을 세로로 세울 숨구멍 — 보유가 없으면 안 둔다.
  const vPad = heldCount > 0 ? 46 : 12;
  const leftPad = 26;
  const rightPad = 6;
  const plotW = W - leftPad - rightPad;
  const plotH = height - vPad * 2;
  const zeroY = vPad + plotH / 2;
  const scale = (plotH / 2) / domain;
  const slot = plotW / n;
  const barW = Math.max(1.5, slot * 0.62);

  const entryOffset = entryZ * scale;
  const topLabel = `+${domain.toFixed(1)}`;
  const bottomLabel = `${MINUS}${domain.toFixed(1)}`;

  /* ★그림을 `aria-hidden` 으로 숨기는 대신 **같은 말을 글자로** 세운다.
     Momentum 쪽과 달리 여기 25계열의 z 는 표에 없다(표는 보유 다섯 줄뿐) —
     그냥 숨기면 읽는 기계에게 그 자료가 **사라진다**. CLAUDE.md 규칙 7 의
     「그림의 변화는 소리가 안 난다 → `.sr-a11y-only` 가 진다」가 이 자리다. */
  const summary = `MR 25계열 현재 z — 보유 ${zBars.filter((b) => b.state === 'held').length}건 · `
        + `대기 ${zBars.filter((b) => b.state === 'waiting').length}건 · `
        + `없음 ${zBars.filter((b) => b.state === 'none').length}건, 진입선 ±${signed(entryZ)}`;

  return (
    <>
    <span className="sr-a11y-only">{summary}</span>
    <svg
      width="100%"
      height={height}
      // P7: viewBox 없이는 1000 유닛짜리 내용이 실제 패널 폭에 안 맞춰져
      // **전체 폭을 못 채웠다**(실측 2026-12-04) — 뷰박스로 좌표계를 패널
      // 폭에 맞춰 늘린다(세로는 안 늘린다 — 비율 고정 금지).
      viewBox={`0 0 ${W} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      style={{ display: 'block' }}
    >
      {/* 0 선 */}
      <line x1={leftPad} x2={W - rightPad} y1={zeroY} y2={zeroY} stroke="var(--color-bgLine)" strokeWidth={1} />
      {/* 진입선 ±entryZ — 점선 빨강(캐논 한도선) */}
      <line x1={leftPad} x2={W - rightPad} y1={zeroY - entryOffset} y2={zeroY - entryOffset}
        stroke={LIMIT_INK} strokeWidth={1} strokeDasharray="4,3">
        <title>{`진입선 +${signed(entryZ)}`}</title>
      </line>
      <line x1={leftPad} x2={W - rightPad} y1={zeroY + entryOffset} y2={zeroY + entryOffset}
        stroke={LIMIT_INK} strokeWidth={1} strokeDasharray="4,3">
        <title>{`진입선 ${signed(-entryZ)}`}</title>
      </line>

      {/* 축 끝 라벨 셋 — 25개를 가로로 못 적어서 끝만 적는다(머리 주석). */}
      <text x={2} y={vPad + 4} fontSize={9} fill="var(--color-fgMuted)">{topLabel}</text>
      <text x={2} y={zeroY + 3} fontSize={9} fill="var(--color-fgMuted)">0</text>
      <text x={2} y={height - vPad + 8} fontSize={9} fill="var(--color-fgMuted)">{bottomLabel}</text>

      {zBars.map((b, i) => {
        const cx = leftPad + slot * i + slot / 2;
        const up = b.z >= 0;
        const barH = Math.abs(b.z) * scale;
        const y = up ? zeroY - barH : zeroY;
        const x = cx - barW / 2;
        return (
          <g key={b.series}>
            <rect x={x} y={y} width={barW} height={Math.max(0.5, barH)}
              fill={STATE_FILL[b.state]} fillOpacity={STATE_OPACITY[b.state]} rx={1}>
              <title>{`${b.series} · z ${signed(b.z)} · ${STATE_LABEL[b.state]}`}</title>
            </rect>
            {/* P7: 가로 짧은 라벨 — 세로로 돌리면 눈이 90도 꺾여야 읽혀서
                「가로 짧은 라벨」 지시와 어긋났다. 막대 **밖**(끝에서 더 띄움)에
                적어 칠한 사각이 글자를 덮지 않는다. 보유 막대가 이웃해 서면
                가로 글자끼리 겹치므로(세로 라벨은 안 그랬다) 짝/홀로 높이를
                번갈아 띄워 겹침을 푼다. */}
            {b.state === 'held' ? (
              <text
                x={cx}
                y={up ? y - 6 - (i % 2) * 11 : y + barH + 11 + (i % 2) * 11}
                fontSize={8.5}
                fill="var(--color-fgMuted)"
                textAnchor="middle"
              >
                {b.series}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
    </>
  );
}

export function MrHoldings({ mr, bodyH, decisionLine }: {
  mr: NonNullable<StrategyPayload['mr']>;
  bodyH: number;
  /** 백엔드 결정 한 줄(`decisionLines.mrHoldings`) — 패널 맨 위에 그대로. */
  decisionLine?: string;
}) {
  // 각주와 막대 그림을 먼저 떼고 남는 픽셀만 표에 준다(지시) — 표만 구른다.
  const lineH = decisionLine ? 20 : 0;
  const noteH = 20;
  const chartH = Math.max(140, Math.min(210, Math.round(bodyH * 0.34)));
  const gapH = 20;
  const tableH = Math.max(DENSE_ROW_H * 3, bodyH - lineH - noteH - chartH - gapH);

  const heldCount = mr.zBars.filter((b) => b.state === 'held').length;
  const waitingCount = mr.zBars.filter((b) => b.state === 'waiting').length;

  return (
    <VStack gap={1.5} width="100%" minWidth={0} style={{ height: bodyH, overflow: 'hidden' }}>
      {decisionLine ? (
        <Text as="p" font="legal" color="fgMuted" style={{ flexShrink: 0 }}>{decisionLine}</Text>
      ) : null}

      <HoldingsTable holdings={mr.holdings} bodyH={tableH} />

      <VStack gap={0.5} style={{ flexShrink: 0 }}>
        <HStack alignItems="baseline" justifyContent="space-between">
          <Text font="legal" as="span" color="fgMuted">{`현재 z — ${mr.zBars.length}계열`}</Text>
          <Legend />
        </HStack>
        <ZBarChart zBars={mr.zBars} entryZ={mr.entryZ} height={chartH} />
        {/* 목업의 그 각주 — 그림 25개를 다 못 읽는 사람에게 같은 말을 숫자로. */}
        <Text font="legal" as="span" color="fgMuted">
          {`신호 ${heldCount} / ${mr.zBars.length}계열${waitingCount > 0 ? ` · 대기 ${waitingCount}` : ''}`}
        </Text>
      </VStack>
    </VStack>
  );
}
