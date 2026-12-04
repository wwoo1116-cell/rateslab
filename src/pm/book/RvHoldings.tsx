'use client';

/**
 * RV 전략 화면의 보유 표 — Credit RV 포지션의 데스크 표.
 *
 * ★표 몸은 CDS `Table`/`TableRow`/`TableCell` (조밀 밀도)다 — `SimulationView`·
 *  `BacktestView` 가 이미 같은 조합으로 `DENSE_ROW_H` 행을 세우고 있어서 새
 *  문법을 만들지 않았다(캐논 규칙 1). CDS 기본 `Table` 은 패딩을 더 주지만
 *  `style={{ height: DENSE_ROW_H }}` 행 + `Th`/`Num`(이미 조밀하게 짜여 있다)
 *  조합이 쓰는 셀은 패딩을 더 먹지 않는다 — 두 화면의 실측이 이미 그렇다.
 *
 * ★숫자 포맷은 전부 `pm/trading/fmt.tsx` 에서 온다 — 이 파일은 새 포맷터를
 *  만들지 않는다(지시).
 *
 * ★이름 칸: 캐논(`CLAUDE.md` 화면 문법)은 길어서 한 줄에 안 들어가면 2줄
 *  스택을 쓰라고 하지만, 이 표는 `DENSE_ROW_H`(32px) 를 쓰고 그 상수의 머리
 *  주석이 「32px 에 두 줄이 안 들어간다 — 두 줄이 필요하면 ROW_H 를 쓰고
 *  레이아웃을 다시 재라」고 적어 뒀다. 종류·등급이 이미 **별도 칸**이라(
 *  옆 열) 이름 칸에 더 쌓을 둘째 줄 내용이 없고, 모형 자료의 실제 이름
 *  (예: 「중소기업금융채 998」)도 이 칸 폭에서 한 줄로 선다 — 그래서 이름
 *  칸은 **한 줄**로만 두고 「말줄임 금지」 규칙대로 칸 폭을 최장 이름에 맞춰
 *  잡는다(`minWidth`). 실제로 이름이 넘치면 고칠 자리는 이 폭 상수다.
 */

import { Box, HStack, VStack } from '@coinbase/cds-web/layout';
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@coinbase/cds-web/tables';
import { Text } from '@coinbase/cds-web/typography';

import { directionClass, directionGlyph, tintStyle, unsignedDelta } from '@/table/tint';
import { DENSE_ROW_H } from '@/table/rowHeight';

import { eok, eokAbs, Num, plain, Th } from '../trading/fmt';
import type { RvHolding, StrategyPayload } from './types';

const ROW = { height: DENSE_ROW_H } as const;

/** 이름 칸 폭 — 모형 자료 최장 이름(「중소기업금융채 998」)이 한 줄로 서는 폭을
 *  실측해 잡았다. 말줄임 대신 폭으로 해결한다(캐논 「말줄임 절대 금지」 §2). */
const NAME_W = 148;

/** 손익 칸 — 네 부품 한 벌(`tintStyle`+`directionClass`+`directionGlyph`+
 *  `unsignedDelta`), `table/tint.ts` 의 캐논 그대로. */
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

function HoldingRow({ h }: { h: RvHolding }) {
  return (
    <TableRow style={ROW} title={`${h.name} · ${h.kind}`}>
      <TableCell style={{ minWidth: NAME_W }}>
        <Text font="label2" as="span" noWrap>{h.name}</Text>
      </TableCell>
      <TableCell>
        <Text font="legal" as="span" color="fgMuted" noWrap>{h.kind}</Text>
      </TableCell>
      <Num>{h.tenor}</Num>
      {/* 모르는 값에 `%` 를 붙이면 「n/a%」가 된다 — 단위는 수가 있을 때만. */}
      <Num>{h.yieldPct == null ? '—' : `${plain(h.yieldPct, 3)}%`}</Num>
      <Num>{plain(h.cheapSigma, 2)}</Num>
      <Num>{eokAbs(h.carry3m)}</Num>
      <Num>{eokAbs(h.dv01)}</Num>
      <Num>{eokAbs(h.amount)}</Num>
      <Num>{h.entryDate}</Num>
      <PnlCell v={h.pnl} />
    </TableRow>
  );
}

/** 합계 행 — 윗줄 하나로만 갈라 보여준다(지나친 볼드 대신 머리카락 선). */
function TotalsRow({ totals }: { totals: NonNullable<StrategyPayload['rv']>['totals'] }) {
  return (
    <TableRow style={{ ...ROW, borderTop: '1px solid var(--sr-hairline, var(--color-bgLine))' }}>
      <TableCell colSpan={2}>
        <Text font="label2" as="span">합계</Text>
      </TableCell>
      <TableCell>{''}</TableCell>
      <TableCell>{''}</TableCell>
      <TableCell>{''}</TableCell>
      <Num strong>{eokAbs(totals.carry3m)}</Num>
      <Num strong>{eokAbs(totals.dv01)}</Num>
      <Num strong>{eokAbs(totals.amount)}</Num>
      <TableCell>{''}</TableCell>
      <PnlCell v={totals.pnl} />
    </TableRow>
  );
}

/** `calibrationNote` 는 `**…**` 마크다운 강조를 품고 있다 — 별표 그대로 찍지
 *  않고 그 구간만 굵게 잘라 세운다. 지시: 문구를 바꿔 쓰지 않는다. */
function EmphasisText({ text }: { text: string }) {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  return (
    <Text font="legal" as="p" color="fgMuted">
      {parts.map((p, i) => (i % 2 === 1
        ? <strong key={i}>{p}</strong>
        : <span key={i}>{p}</span>))}
    </Text>
  );
}

export function RvHoldings({ rv, bodyH }: {
  rv: NonNullable<StrategyPayload['rv']>;
  bodyH: number;
}) {
  /* 아래 두 조각(기다림 목록·미보정 각주)의 높이를 **먼저 떼어** 두고, 남는
     픽셀만 표에 준다 — 표는 넘치면 제 안에서 구르고(`overflow-y: auto`),
     이 둘은 늘 보여야 한다(지시). */
  const waitH = rv.waiting.length > 0 ? 20 + rv.waiting.length * 18 : 0;
  const noteH = 34;
  const gapH = 12;
  const tableH = Math.max(DENSE_ROW_H * 3, bodyH - waitH - noteH - gapH);

  return (
    <VStack gap={1.5} width="100%" minWidth={0} style={{ height: bodyH, overflow: 'hidden' }}>
      <Box style={{ height: tableH, overflowY: 'auto', overflowX: 'hidden', minHeight: 0 }}>
        <Table>
          <TableHeader>
            <TableRow style={ROW}>
              <Th>이름</Th>
              <Th>종류·등급</Th>
              <Th num>만기</Th>
              <Th num>수익률</Th>
              <Th num title="미보정 — 섹터×테너 칸마다 거래 30건 미달">Cheap σ</Th>
              <Th num>3M 캐리</Th>
              <Th num>DV01</Th>
              <Th num>금액</Th>
              <Th num>진입일</Th>
              <Th num>손익</Th>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rv.holdings.map((h) => <HoldingRow key={h.key} h={h} />)}
            <TotalsRow totals={rv.totals} />
          </TableBody>
        </Table>
      </Box>

      {rv.waiting.length > 0 ? (
        <VStack gap={0.25} style={{ flexShrink: 0 }}>
          <Text font="legal" as="span" color="fgMuted">대기 중</Text>
          {rv.waiting.map((w) => (
            <HStack key={w.key} gap={0.5} alignItems="baseline" minWidth={0}>
              <Text font="legal" as="span" color="fgMuted" noWrap>{w.name}</Text>
              <Text font="legal" as="span" color="fgMuted">— {w.why}</Text>
            </HStack>
          ))}
        </VStack>
      ) : null}

      <Box style={{ flexShrink: 0 }}>
        <EmphasisText text={rv.calibrationNote} />
      </Box>
    </VStack>
  );
}
