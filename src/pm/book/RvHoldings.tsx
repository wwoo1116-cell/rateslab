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

import * as React from 'react';

import { Box, VStack } from '@coinbase/cds-web/layout';
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@coinbase/cds-web/tables';
import { Text } from '@coinbase/cds-web/typography';

import { directionClass, directionGlyph, tintStyle, unsignedDelta } from '@/table/tint';
import { DENSE_ROW_H } from '@/table/rowHeight';

import { eokAbs, Num, plain, signed, Th } from '../trading/fmt';
import { manBp } from './shell';
import { INFO_RV_CALIBRATION } from './copy';
import { Info } from './Info';
import type { RvHolding, StrategyPayload } from './types';

const ROW = { height: DENSE_ROW_H } as const;

/** 이름 칸 폭 — 모형 자료 최장 이름(「중소기업금융채 998」)이 한 줄로 서는 폭을
 *  실측해 잡았다. 말줄임 대신 폭으로 해결한다(캐논 「말줄임 절대 금지」 §2). */
const NAME_W = 148;

/** 손익 칸 — 네 부품 한 벌(`tintStyle`+`directionClass`+`directionGlyph`+
 *  `unsignedDelta`), `table/tint.ts` 의 캐논 그대로. `MrHoldings::PnlCell` 과
 *  같은 조합이다(캐논 규칙 1 — 손으로 다시 만들지 않는다). */
function PnlCell({ v, strong }: { v: number; strong?: boolean }) {
  const text = manBp(v, true);
  return (
    <TableCell className="sr-num" justifyContent="flex-end" style={tintStyle(v)}>
      <Text font={strong ? 'label1' : 'label2'} as="span" tabularNumbers noWrap className={directionClass(v)}>
        {directionGlyph(v)}{unsignedDelta(text)}
      </Text>
    </TableCell>
  );
}

/** 보이는 칸의 모양 — 패널 8 지시의 11칸 중, **값이 전부 `null` 인 칸은
 *  빠진다**(지시: 「no n/a, no — columns」). 전부가 아니라 일부만 비면 그
 *  줄만 `—`(기존 거래표의 그 규약)로 비운다. */
type ColDef = {
  key: string;
  show: boolean;
  th: React.ReactNode;
  cell: (h: RvHolding) => React.ReactNode;
  total: React.ReactNode;
};

function buildColumns(holdings: readonly RvHolding[], totals: NonNullable<StrategyPayload['rv']>['totals']): ColDef[] {
  const has = (sel: (h: RvHolding) => unknown) => holdings.some((h) => sel(h) != null);
  const hasGrade = has((h) => h.grade);
  const hasYield = has((h) => h.yieldPct);
  const hasZ = has((h) => h.zScore);
  const hasCarry = has((h) => h.carry3m);
  const hasEntryDate = has((h) => h.entryDate);
  const hasPnl = has((h) => h.pnl);
  const blank = <TableCell>{''}</TableCell>;

  return [
    {
      key: 'name', show: true, th: <Th>종목</Th>,
      cell: (h) => (
        <TableCell style={{ minWidth: NAME_W }}>
          <Text font="label2" as="span" noWrap>{h.name}</Text>
        </TableCell>
      ),
      total: <TableCell><Text font="label2" as="span">합계</Text></TableCell>,
    },
    {
      key: 'grade', show: hasGrade, th: <Th>등급</Th>,
      cell: (h) => <Num>{h.grade ?? '—'}</Num>, total: blank,
    },
    {
      key: 'tenor', show: true, th: <Th num>만기</Th>,
      cell: (h) => <Num>{h.tenor}</Num>, total: blank,
    },
    {
      key: 'yield', show: hasYield, th: <Th num>수익률(%)</Th>,
      cell: (h) => <Num>{h.yieldPct == null ? '—' : plain(h.yieldPct, 3)}</Num>, total: blank,
    },
    {
      key: 'z', show: hasZ, th: <Th num title="미보정 — 순위용">싸다(σ)</Th>,
      cell: (h) => <Num>{h.zScore == null ? '—' : `${signed(h.zScore, 1)}σ`}</Num>, total: blank,
    },
    {
      key: 'carry', show: hasCarry, th: <Th num title="만원">3개월 캐리</Th>,
      cell: (h) => <Num>{manBp(h.carry3m)}</Num>,
      total: <Num strong>{manBp(totals.carry3m)}</Num>,
    },
    {
      key: 'dv01', show: true, th: <Th num title="만원/bp">DV01</Th>,
      cell: (h) => <Num>{manBp(h.dv01)}</Num>,
      total: <Num strong>{manBp(totals.dv01)}</Num>,
    },
    {
      key: 'amount', show: true, th: <Th num title="억원">금액</Th>,
      // P6: 소수점 없이 — 억 단위 보유 금액은 정수로 충분하고, 좁은 칸에서
      // 소수 두 자리가 다른 칸과 안 맞아 보였다.
      cell: (h) => <Num>{eokAbs(h.amount, 0)}</Num>,
      total: <Num strong>{eokAbs(totals.amount, 0)}</Num>,
    },
    {
      key: 'lots', show: true, th: <Th num>장수</Th>,
      cell: (h) => <Num>{h.lots.toLocaleString('en-US')}장</Num>, total: blank,
    },
    {
      key: 'entryDate', show: hasEntryDate, th: <Th num>진입일</Th>,
      cell: (h) => <Num>{h.entryDate ?? '—'}</Num>, total: blank,
    },
    {
      key: 'pnl', show: hasPnl, th: <Th num title="만원">손익</Th>,
      cell: (h) => (h.pnl == null ? <Num>{'—'}</Num> : <PnlCell v={h.pnl} />),
      total: <PnlCell v={totals.pnl} strong />,
    },
  ];
}

/** 보유 결정 한 줄 — payload 에서 직접 세운다(하드코딩 금지, 지시).
 *  「3년 이하 후보」= 지금 보유 중인, 3년 천장을 통과한 종목 수(`rv.holdings`
 *  자체가 그 심사를 통과한 줄들이다) — `rv.waiting` 은 전부 천장을 넘어 후보가
 *  아닌 줄이라 셀 것이 없다. 「오늘 교체 N건」은 원장에 교체가 없을 때 지어내는
 *  말이라 뺐다(지시). */
function buildDecisionLine(rv: NonNullable<StrategyPayload['rv']>): string {
  const names = Array.from(new Set(rv.holdings.map((h) => h.name)));
  const nameText = names.length === 1 ? names[0] : `보유 종목 ${names.length}개`;
  let lots = 0;
  for (const h of rv.holdings) lots += h.lots;
  return `${nameText} ${lots.toLocaleString('en-US')}장 보유 · 만기 3년 이하 후보 ${rv.holdings.length}개`;
}

export function RvHoldings({ rv, bodyH }: {
  rv: NonNullable<StrategyPayload['rv']>;
  bodyH: number;
  /** 백엔드 결정 한 줄 — 더는 안 쓴다. 실제 보유·후보 수와 어긋났었다
   *  [OWNER 2026-12-04 15:5x — payload 에서 직접 세운다]. */
  decisionLine?: string;
}) {
  /* 아래 조각(미보정 각주 · 결정 한 줄)의 높이를 **먼저 떼어** 두고, 남는
     픽셀만 표에 준다 — 표는 넘치면 제 안에서 구르고(`overflow-y: auto`),
     이 둘은 늘 보여야 한다(지시). 「대기 중 … 못 샀어요」 줄은 지웠다
     [OWNER 2026-12-04 — 화면에서 빼라는 지시]. */
  const decisionLine = buildDecisionLine(rv);
  const lineH = 20;
  const noteH = 34;
  const gapH = 12;
  /* 잠정 줄의 높이를 **먼저 떼어** 둔다 — 안 떼면 표가 그만큼 넘치고, 이 패널은
     `overflow: hidden` 이라 조용히 잘린다(이 파일이 이미 그 규율로 짜여 있다). */
  const prov = rv.provisional ?? null;
  const provH = prov ? 38 : 0;
  const tableH = Math.max(DENSE_ROW_H * 3, bodyH - lineH - noteH - gapH - provH);
  const cols = buildColumns(rv.holdings, rv.totals).filter((c) => c.show);

  return (
    <VStack gap={1.5} width="100%" minWidth={0} style={{ height: bodyH, overflow: 'hidden' }}>
      <Box alignItems="baseline" style={{ gap: 8, flexShrink: 0, whiteSpace: 'nowrap' }}>
        <Text as="p" font="legal" color="fgMuted">{decisionLine}</Text>
        <Box style={{ flexGrow: 1 }} />
        {/* ★쥔 북이 **언제 정해졌나**. 아래 잠정 줄과 한 쌍으로 읽힌다 —
            둘 중 하나만 있으면 「지금 보는 수가 어느 쪽인지」를 알 수 없다. */}
        {rv.asof ? (
          <Text as="span" font="legal" color="fgMuted">
            {`보유 확정 ${rv.asof}`}
          </Text>
        ) : null}
      </Box>
      <Box style={{ height: tableH, overflowY: 'auto', overflowX: 'hidden', minHeight: 0 }}>
        <Table>
          <TableHeader>
            <TableRow style={ROW}>
              {cols.map((c) => <React.Fragment key={c.key}>{c.th}</React.Fragment>)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rv.holdings.map((h) => (
              <TableRow key={h.key} style={ROW} title={`${h.name} · ${h.kind}`}>
                {cols.map((c) => <React.Fragment key={c.key}>{c.cell(h)}</React.Fragment>)}
              </TableRow>
            ))}
            <TableRow style={{ ...ROW, borderTop: '1px solid var(--sr-hairline, var(--color-bgLine))' }}>
              {cols.map((c) => <React.Fragment key={c.key}>{c.total}</React.Fragment>)}
            </TableRow>
          </TableBody>
        </Table>
      </Box>

      {/* ★**잠정** 다음 선택 — 쥔 북이 아니다 [OWNER 2026-12-08].
          아직 안 끝난 달의 선택은 자료가 하루 늘 때마다 움직인다(2026-12 실측:
          나흘에 네 번). 그래서 위 표(쥔 북)와 **다른 줄**에 서고, 기준일과
          「월말에 확정돼요」를 함께 적는다. 섞으면 미리보기가 쥔 북의 무게로
          읽힌다. */}
      {prov ? (
        <Box alignItems="baseline"
          style={{
            gap: 8, flexShrink: 0, whiteSpace: 'nowrap',
            borderTop: '1px dashed var(--sr-hairline, var(--color-bgLine))',
            paddingTop: 6,
          }}>
          <Text as="span" font="legal" color="fgMuted">
            {`잠정 다음 선택 (${prov.asof} 기준 · ${prov.note})`}
          </Text>
          <Box style={{ flexGrow: 1 }} />
          <Text as="span" font="legal" color="fgMuted" title={prov.holdings
            .map((h) => `${h.name} ${h.lots}장`).join(' · ')}>
            {prov.holdings.map((h) => `${h.name} ${h.lots}장`).join(' · ')}
          </Text>
          <span className="sr-num" style={{ fontVariantNumeric: 'tabular-nums', fontSize: 12 }}>
            {`평균 ${(prov.avgDuration ?? 0).toFixed(2)}년`}
          </span>
        </Box>
      ) : null}

      {/* ★「미보정 · 순위용」은 화면 글자가 아니라 ⓘ 툴팁 안으로만
          [OWNER 2026-12-04 15:5x]. */}
      <Box alignItems="center" style={{ gap: 6, flexShrink: 0 }}>
        <Info label="RV 보유 규칙">{INFO_RV_CALIBRATION}</Info>
      </Box>
    </VStack>
  );
}
