'use client';

/**
 * Momentum 전략 화면의 보유 — 세 블록을 한 패널 안에 쌓는다: 보유 표 ·
 * 신호 균형(추세·매크로, 금리 방향 −1~+1) · 목표·방.
 *
 * ★표 몸은 캐논 CDS `Table`/`TableRow`/`TableCell` + `DENSE_ROW_H` —
 *  `RvHoldings` 와 같은 조합이다(캐논 규칙 1). 같은 북의 세 탭이 표마다 다른
 *  행 높이를 쓰면 탭을 넘길 때 표가 들썩인다.
 *
 * ★DV01·손익 칸은 `table/tint.ts` 의 네 부품 한 벌(`tintStyle`+`directionClass`+
 *  `directionGlyph`+`unsignedDelta`) — `RvHoldings::PnlCell` 과 같은 조합이다.
 *  Momentum 은 `+DV01 = 리시브`(types.ts 단위 규약)라 DV01 도 손익처럼 부호가
 *  방향을 말하므로 같은 네 부품을 쓴다.
 *
 * ★신호 막대는 표가 아니라 **인라인 SVG** — 값이 −1~+1 의 금리 방향이고,
 *  `signalTint` 는 그 파일 머리 주석이 적듯 **이 칸을 위해** 있는 눈금이다
 *  (bp 눈금인 `tintAlpha`·백분위 눈금인 `matrixTint` 와 다른 세 번째 눈금).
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
import {
  directionClass, directionGlyph, signalTint, tintStyle, unsignedDelta,
} from '@/table/tint';

import {
  eok, eokAbs, Num, plain, signed, signInk, Th,
} from '../trading/fmt';
import { Gauge } from './shell';
import type { MomHolding, SignalBar, StrategyPayload } from './types';

const ROW = { height: DENSE_ROW_H } as const;

/** 네 부품 한 벌 — DV01·손익이 같이 쓴다(`table/tint.ts` 캐논, `RvHoldings::PnlCell`
 *  과 같은 조합). */
function SignedCell({ v }: { v: number }) {
  const text = eok(v);
  return (
    <TableCell className="sr-num" justifyContent="flex-end" style={tintStyle(v)}>
      <Text font="label2" as="span" tabularNumbers noWrap className={directionClass(v)}>
        {directionGlyph(v)}{unsignedDelta(text)}
      </Text>
    </TableCell>
  );
}

function HoldingRow({ h }: { h: MomHolding }) {
  return (
    <TableRow style={ROW}>
      <Num>{h.tenor}</Num>
      <SignedCell v={h.dv01} />
      <Num>{h.entryRatePct == null ? '—' : `${plain(h.entryRatePct, 3)}%`}</Num>
      <Num>{h.currentRatePct == null ? '—' : `${plain(h.currentRatePct, 3)}%`}</Num>
      <Num>{h.entryDate}</Num>
      <SignedCell v={h.pnl} />
    </TableRow>
  );
}

/** 신호 한 줄 — 라벨(+출처) 왼쪽 · 발산 막대(SVG) · 값 오른쪽. 틴트·글자색·
 *  화살표·무부호 숫자 네 부품 모두 `table/tint.ts` 캐논이다. */
function SignalRow({ s }: { s: SignalBar }) {
  const v = Math.max(-1, Math.min(1, s.value));
  const barW = Math.abs(v) * 50;
  const barX = v >= 0 ? 50 : 50 - barW;
  const text = signed(s.value, 2);
  return (
    <Box
      alignItems="center"
      style={{ flexGrow: 1, minHeight: 0, gap: 8, ...signalTint(s.value) }}
    >
      <VStack gap={0} style={{ width: 168, flexShrink: 0, minWidth: 0 }}>
        <Text font="legal" as="span" noWrap>{s.label}</Text>
        {s.source ? <Text font="legal" as="span" color="fgMuted">{s.source}</Text> : null}
      </VStack>
      <Box style={{ flexGrow: 1, minWidth: 0 }}>
        {/* 발산 막대 — 고정 −1..+1 축, 가운데가 0. 차트 라이브러리가 아니라
            칸 하나짜리 인라인 SVG(지시). */}
        {/* ★`aria-hidden` 이다 — 이 막대가 말하는 수는 **바로 옆에 글자로**
            이미 서 있다(라벨과 값). 그림에 또 이름을 붙이면 읽는 기계가 같은
            말을 두 번 한다. 장식의 계약이 그것이고
            `guards/roving-tabindex.test.tsx` 의 DECORATION 칸이 그것을 잰다. */}
        <svg width="100%" height="16" viewBox="0 0 100 16" preserveAspectRatio="none"
          aria-hidden="true">
          <rect x={0} y={0} width={100} height={16} rx={3} fill="var(--sr-control)" />
          <line x1={50} y1={0} x2={50} y2={16} stroke="var(--color-bgLine)" strokeWidth={1} />
          {v !== 0 ? (
            <rect x={barX} y={2} width={barW} height={12} rx={2}
              fill={signInk(v)} opacity={0.85} />
          ) : null}
        </svg>
      </Box>
      <Text font="legal" as="span" tabularNumbers noWrap
        className={directionClass(s.value)}
        style={{ width: 44, textAlign: 'right', flexShrink: 0 }}>
        {directionGlyph(s.value)}{unsignedDelta(text)}
      </Text>
    </Box>
  );
}

/** 목표 표 — 만기/목표 DV01/보유 DV01/차이(= 목표 − 보유). */
function TargetRow({ t }: { t: NonNullable<StrategyPayload['momentum']>['target'][number] }) {
  const diff = t.targetDv01 - t.heldDv01;
  return (
    <TableRow style={ROW}>
      <Num>{t.tenor}</Num>
      <SignedCell v={t.targetDv01} />
      <SignedCell v={t.heldDv01} />
      <SignedCell v={diff} />
    </TableRow>
  );
}

/** 리시브/페이 방이 쓰는 비대칭의 까닭 — `othersNet` 의 부호가 어느 쪽을
 *  좁히는지를 한 줄로 말한다. 화면이 숫자를 보고 짓는 것이 아니라 규약
 *  (`+DV01=리시브`)을 그대로 따라간다. */
function roomNote(othersNet: number): string {
  if (othersNet > 0) {
    return `나머지 신호가 리시브로 ${eokAbs(othersNet)}/bp 를 쓰고 있어서 리시브 방이 그만큼 좁아요.`;
  }
  if (othersNet < 0) {
    return `나머지 신호가 페이로 ${eokAbs(othersNet)}/bp 를 쓰고 있어서 페이 방이 그만큼 좁아요.`;
  }
  return '나머지 신호의 순 DV01 이 0 이라 방이 대칭이에요.';
}

export function MomHoldings({ momentum, bodyH }: {
  momentum: NonNullable<StrategyPayload['momentum']>;
  bodyH: number;
}): React.ReactElement {
  const signals = [...momentum.trend, ...momentum.macro];
  const maxRoom = Math.max(momentum.room.receive, momentum.room.pay, 1);

  return (
    /* ★`hidden` 이 아니라 `auto` 다 [실측 2026-12-04 1440x900]: 내용이 392px 인데
       상자가 297px 이라 **95px 이 조용히 잘리고 있었다**(손익 칸과 방 설명줄이
       사라졌다). 자르는 것보다 패널 안에서 구르는 쪽이 낫다 — 창은 그대로 안 구른다. */
    <VStack width="100%" minWidth={0} style={{ height: bodyH, overflowY: 'auto', overflowX: 'hidden', gap: 8 }}>
      {/* (a) 보유 — ★안쪽 제목을 **안 적는다**. 패널 제목이 이미 「보유」라
          같은 낱말이 세로로 두 번 섰다(실측 2026-12-04). */}
      <Box flexDirection="column" style={{ flexShrink: 0, gap: 2 }}>
        <Table>
          <TableHeader>
            <TableRow style={ROW}>
              <Th num>만기</Th>
              <Th num title="양수 = 리시브(금리 하락 시 이익)">DV01</Th>
              <Th num>진입 금리</Th>
              <Th num>현재 금리</Th>
              <Th num>진입일</Th>
              <Th num>손익</Th>
            </TableRow>
          </TableHeader>
          <TableBody>
            {momentum.holdings.map((h) => <HoldingRow key={h.key} h={h} />)}
          </TableBody>
        </Table>
      </Box>

      {/* (b) 신호 균형 — 남는 높이를 전부 먹고, 6행이 그 안에서 똑같이 나눈다 */}
      <Box flexDirection="column" style={{ flexGrow: 1, minHeight: 0, gap: 2, overflow: 'hidden' }}>
        <Text font="legal" as="span" color="fgMuted">
          신호 균형 — 추세·매크로, 금리 방향 −1~+1
        </Text>
        <Box flexDirection="column" style={{ flexGrow: 1, minHeight: 0 }}>
          {signals.map((s) => <SignalRow key={s.key} s={s} />)}
        </Box>
      </Box>

      {/* (c) 목표 · 방 */}
      <Box flexDirection="column" style={{ flexShrink: 0, gap: 2 }}>
        <Text font="legal" as="span" color="fgMuted">목표 · 방</Text>
        <Table>
          <TableHeader>
            <TableRow style={ROW}>
              <Th num>만기</Th>
              <Th num>목표 DV01</Th>
              <Th num>보유 DV01</Th>
              <Th num title="목표 − 보유">차이</Th>
            </TableRow>
          </TableHeader>
          <TableBody>
            {momentum.target.map((t) => <TargetRow key={t.tenor} t={t} />)}
          </TableBody>
        </Table>
        <VStack gap={1} style={{ marginTop: 4 }}>
          <Gauge label="리시브 방" pct={(momentum.room.receive / maxRoom) * 100}
            value={`${eokAbs(momentum.room.receive)}/bp`} marks={[]} tone={signInk(1)} />
          <Gauge label="페이 방" pct={(momentum.room.pay / maxRoom) * 100}
            value={`${eokAbs(momentum.room.pay)}/bp`} marks={[]} tone={signInk(-1)} />
        </VStack>
        <Text font="legal" as="p" color="fgMuted">{roomNote(momentum.room.othersNet)}</Text>
      </Box>
    </VStack>
  );
}
