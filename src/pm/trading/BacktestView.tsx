'use client';

/* Portfolio Trading / **백테스트** 모드 [2026-12-03].
 *
 * 수는 전부 `src/data/portfolio-backtest.json` 에서 온다 — 면이 엔진을 **안 부른다**
 * (지시). 손잡이를 돌리는 것은 「미리 구운 변형 여섯 중 하나를 고르는 것」이다.
 *
 * ## 왼쪽 카드가 지는 것 — **대가를 숨기지 않는다**
 *
 * 표는 칼마 내림차순이고 슬리브 단독이 구분선 아래 선다. 그래서 「섞어서 얻은 것」이
 * 눈에 바로 든다 — 그리고 비용 1.0x(데스크 규약)에서는 **거의 안 얻는다**는 것도
 * 같이 보인다. 그 사실을 감추려고 기본 변형을 0.5x 로 두지 않았다.
 *
 * ## 오른쪽 카드 — 최대낙폭 구간을 **칠한다**
 *
 * 낙폭 차트를 따로 두지 말라는 지시라, 누적 손익 위에 그 구간을 옅은 회색으로
 * 깔고 라벨을 단다. 같은 사실을 두 그림으로 말하지 않는다.
 */

import { useMemo, useState } from 'react';

import { Box, HStack, VStack } from '@coinbase/cds-web/layout';
import { Table, TableBody, TableHeader, TableRow, TableCell } from '@coinbase/cds-web/tables';
import { Text } from '@coinbase/cds-web/typography';

import type { ScalePriceLine } from '@/chart/ScaleChart';
import { TimeChart, type TimeLine } from '@/chart/TimeChart';
import backtestJson from '@/data/portfolio-backtest.json';
import { fmtKrw } from '@/lib/krw';
import { DENSE_ROW_H } from '@/table/rowHeight';
import { directionVar } from '@/theme/tint';
import { Segmented } from '@/ui/ControlCard';

import { CalmarCell, Headline, Meta, Num, Th, eok, plain, recoveryText, signed } from './fmt';
import type { Backtest, Variant } from './types';

const BT = backtestJson as unknown as Backtest;

/* 행 높이는 `table/rowHeight.DENSE_ROW_H`(32) 다 — 까닭은 그 파일에 적었다.
   한 줄로 요약하면: `ROW_H`(60)는 두 줄 이름칸용이라 이 표가 한 화면에 안
   들어가고, 32 는 WCAG §2.5.8 의 24px 을 넘는 가장 가까운 눈금이다
   (이 표의 행은 **누른다** — 오른쪽 그림에 겹쳐 그린다). */
const ROW = { height: DENSE_ROW_H } as const;

const COST_OPTS = [
  { value: '0.5', label: '0.5x', title: '등록 비용의 절반' },
  { value: '1.0', label: '1.0x', title: '각 슬리브의 등록 비용 그대로 (데스크 규약)' },
  { value: '2.0', label: '2.0x', title: '등록 비용의 두 배' },
];

export function BacktestView() {
  const [method, setMethod] = useState<'A' | 'C'>('A');
  const [cost, setCost] = useState('1.0');
  const [leftTab, setLeftTab] = useState<'methods' | 'matrix'>('methods');
  const [overlay, setOverlay] = useState<string | null>(null);
  const [show, setShow] = useState<Record<string, boolean>>({
    rv: false, mr: false, momentum: false,
  });

  const id = `${method}@${cost}`;
  const sel = BT.variants.find((v) => v.id === id) ?? BT.variants[0];
  const other = BT.variants.find(
    (v) => v.method !== sel.method && v.cost === sel.cost) ?? null;
  const best = BT.variants.find((v) => v.id === BT.bestByCalmar) ?? sel;

  /** 같은 비용의 변형 둘 + 슬리브 셋을 칼마 내림차순으로. */
  const rows = useMemo(() => {
    const vs = BT.variants
      .filter((v) => v.cost === sel.cost)
      .map((v) => ({ kind: 'variant' as const, id: v.id, label: v.label, sub: v.sub,
                     m: v.metrics, turnover: v.turnover }));
    const ss = BT.sleeves.map((s) => ({
      kind: 'sleeve' as const, id: s.key, label: s.label, sub: s.sub,
      m: s.metrics, turnover: null as number | null,
    }));
    const by = (a: { m: { calmar: number | null } }, b: { m: { calmar: number | null } }) =>
      (b.m.calmar ?? -Infinity) - (a.m.calmar ?? -Infinity);
    return [...vs.sort(by), ...ss.sort(by)];
  }, [sel.cost]);

  const cum = (xs: number[]) => {
    let r = 0;
    return xs.map((x) => (r += x));
  };

  /** 최대낙폭 구간 — 고점에서 바닥까지. 칠할 자리를 그림에 준다. */
  const ddSpan = useMemo(() => {
    let run = 0, peak = 0, mdd = 0, peakI = 0, bestPeak = 0, trough = 0;
    sel.daily.forEach((x, i) => {
      run += x;
      if (run > peak) { peak = run; peakI = i; }
      if (peak - run > mdd) { mdd = peak - run; trough = i; bestPeak = peakI; }
    });
    return { from: bestPeak, to: trough, depth: mdd };
  }, [sel]);

  const lines = useMemo<TimeLine[]>(() => {
    const out: TimeLine[] = [];
    const main = cum(sel.daily);
    out.push({
      id: `${sel.label} ${sel.cost}x`,
      values: main,
      color: (p) => (main[main.length - 1] >= 0 ? p.up : p.down),
      width: 2, area: 'solid', beacon: true,
    });
    if (other) {
      out.push({ id: `${other.label} ${other.cost}x`, values: cum(other.daily),
                 color: (p) => p.fgMuted, width: 1, dash: true });
    }
    if (overlay) {
      const ov = BT.variants.find((v) => v.id === overlay)
        ?? BT.sleeves.find((s) => s.key === overlay);
      if (ov) out.push({ id: `겹침 ${overlay}`, values: cum(ov.daily),
                         color: (p) => p.refPolicy, width: 1 });
    }
    for (const s of BT.sleeves) {
      if (!show[s.key]) continue;
      out.push({ id: s.label, values: cum(s.daily), color: (p) => p.refCd,
                 width: 1, dash: true });
    }
    return out;
  }, [sel, other, overlay, show]);

  const zero: ScalePriceLine[] = [{ value: 0, color: (p) => p.line }];
  const wf = sel.waterfall;

  /** 폭포 막대 — 칸 넷 + 합계. `null` 칸은 **안 그린다**(0 막대는 없는 주장이다). */
  const bars = useMemo(() => {
    const steps: { label: string; u: number }[] = [
      { label: '금리 변동', u: wf.rate },
      { label: '캐리·롤', u: wf.carryRoll },
      { label: '거래비용', u: wf.cost },
    ];
    let acc = 0;
    const laid = steps.map((s) => {
      const from = acc;
      acc += s.u;
      return { ...s, from, to: acc };
    });
    const lo = Math.min(0, ...laid.flatMap((b) => [b.from, b.to]), wf.total);
    const hi = Math.max(0, ...laid.flatMap((b) => [b.from, b.to]), wf.total);
    return { laid, lo, hi, span: hi - lo || 1 };
  }, [wf]);

  const H = 96;
  const y = (v: number) => ((bars.hi - v) / bars.span) * H;

  return (
    <VStack gap={1} width="100%" minWidth={0}>
      {/* ── 메타 줄 ─────────────────────────────────────────────────────── */}
      <HStack gap={2} width="100%" minWidth={0} alignItems="center" flexWrap="wrap">
        <Meta label="기간" value={`${BT.window.start} ~ ${BT.window.end} · ${BT.window.days}영업일`} />
        <Meta label="슬리브" value="RV · MR · Momentum" />
        <Meta label="배분" value="사전 변동성 동일 · 주간" />
        <Meta label="RV 헤지" value="IRS 테너 매칭" />
        <Box paddingX={1} borderRadius={100} background="bgAlternate">
          <Text font="label2" as="span" color="fgMuted">표본내</Text>
        </Box>
        <Box flexGrow={1} />
        <HStack gap={1} alignItems="center">
          <Box width={300}>
            <Segmented label="결합 방식" value={method} fill
              onChange={(v) => setMethod(v as 'A' | 'C')}
              options={[
                { value: 'A', label: 'A 콤포지트', title: '슬리브를 주간 사전 변동성 동일로' },
                { value: 'C', label: 'C 변동성 타이밍', title: '거기에 북 전체 총위험을 목표에 맞춤' },
              ]} />
          </Box>
          <Box width={168}>
            <Segmented label="비용" value={cost} fill onChange={setCost}
              options={COST_OPTS} />
          </Box>
        </HStack>
      </HStack>

      {/* ── 머리 한 줄 ──────────────────────────────────────────────────── */}
      <Headline
        label="지금 결합 북은"
        statement={`${sel.label} · 비용 ${sel.cost}x — Calmar ${plain(sel.metrics.calmar)}`}
        detail={
          `연손익 ${eok(sel.metrics.annPnl)} · 최대낙폭 ${eok(sel.metrics.maxDrawdown)}`
          /* 「회복」을 라벨로 붙이면 「회복 회복 안 됨」이 된다(실측) — 값이 이미
             문장이다. 수가 있을 때만 라벨을 붙인다. */
          + (sel.metrics.recovery === null
            ? ' · 낙폭을 아직 회복 못 했어요'
            : ` · 회복 ${recoveryText(sel.metrics.recovery)}`)
          + ` · Calmar 1등은 ${best.label} ${best.cost}x (${plain(best.metrics.calmar)})`
          + (sel.stopDate ? ` · 스톱 ${sel.stopDate} 발동` : ' · 스톱 미발동')
        } />

      {/* ── 카드 둘 ─────────────────────────────────────────────────────── */}
      <HStack gap={1} width="100%" minWidth={0} alignItems="flex-start">
        {/* 왼쪽 — 칼마 순위 */}
        {/* ★왼쪽 카드의 최소폭은 **실측**이다 — 방식 비교 표가 959px 을 쓰는데
            반반으로 두면 933px 라 제 안에서 26px 굴렀다(2026-12-03 · 1920×911).
            지시가 「패널 안 가로 스크롤 없음」이라 그것이 결함이다. */}
        <VStack gap={0.5} width={960} flexShrink={0}>
          <HStack gap={1} alignItems="center" width="100%">
            <Text font="label1" as="h2" noWrap>결합 북 — Calmar 순위</Text>
            <Box flexGrow={1} />
            <Box width={196}>
              <Segmented label="왼쪽 카드" value={leftTab} fill
                onChange={(v) => setLeftTab(v as 'methods' | 'matrix')}
                options={[{ value: 'methods', label: '방식 비교' },
                          { value: 'matrix', label: '전략 × 상품' }]} />
            </Box>
          </HStack>

          {leftTab === 'methods' ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <Th>방식</Th>
                  <Th num>연손익</Th>
                  <Th num>최대낙폭</Th>
                  <Th num>회복</Th>
                  <Th num>변동성</Th>
                  <Th num>회전율</Th>
                  <Th num title={BT.honesty.calmarDefn}>Calmar</Th>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r, i) => {
                  const prev = rows[i - 1];
                  const divider = prev && prev.kind === 'variant' && r.kind === 'sleeve';
                  const on = r.kind === 'variant' && r.id === sel.id;
                  return (
                    <TableRow key={r.id} style={ROW}
                      onClick={() => setOverlay(overlay === r.id ? null : r.id)}
                      data-on={on ? '' : undefined}
                      className={divider ? 'sr-pt-divider' : undefined}>
                      <TableCell>
                        <VStack as="span" gap={0} alignItems="flex-start">
                          <Text font={on ? 'label1' : 'label2'} as="span" noWrap>
                            {r.kind === 'sleeve' ? `· ${r.label}` : r.label}
                            {r.kind === 'variant' ? ` ${sel.cost}x` : ' 단독'}
                          </Text>
                          <Text font="legal" as="span" color="fgMuted" noWrap>{r.sub}</Text>
                        </VStack>
                      </TableCell>
                      <Num tone={r.m.annPnl ?? 0}>{eok(r.m.annPnl)}</Num>
                      <Num tone={-1}>{eok(r.m.maxDrawdown)}</Num>
                      <Num>{recoveryText(r.m.recovery)}</Num>
                      <Num>{eok(r.m.annVol)}</Num>
                      <Num>{r.turnover === null ? 'n/a' : signed(r.turnover, 2)}</Num>
                      <CalmarCell v={r.m.calmar} on={on} />
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          ) : (
            <ProductMatrix sel={sel} />
          )}

          <Text font="legal" as="p" color="fgMuted">
            {BT.honesty.calmarDefn} · 행을 누르면 오른쪽 그림에 겹쳐 그려요.
          </Text>
          <Text font="legal" as="p" color="fgMuted">{BT.honesty.rvBasis}</Text>
        </VStack>

        {/* 오른쪽 — 누적 손익 + 손익 원천.
            ★`flexBasis={0}` 를 **안 쓴다**: 왼쪽이 고정폭이라 남는 자리를 그대로
             먹으면 된다. 둘 다 `flexGrow` 로 두었더니 왼쪽 내용이 넓어 오른쪽이
             454px 으로 눌렸고, 폭포(최소 528px)가 제 안에서 굴렀다(실측). */}
        <VStack gap={0.5} flexGrow={1} minWidth={0}>
          <HStack gap={1} alignItems="center" width="100%" flexWrap="wrap">
            <Text font="label1" as="h2" noWrap>누적 손익</Text>
            <Box flexGrow={1} />
            {BT.sleeves.map((s) => (
              <Box key={s.key} paddingX={0.5}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <input type="checkbox" checked={!!show[s.key]}
                    onChange={(e) => setShow({ ...show, [s.key]: e.target.checked })} />
                  <Text font="legal" as="span" color="fgMuted" noWrap>{s.label}</Text>
                </label>
              </Box>
            ))}
          </HStack>
          <Box className="sr-plot" width="100%" minWidth={0}>
            <TimeChart
              height={300}
              accessibilityLabel={`누적 손익 — ${sel.label} ${sel.cost}x`}
              dates={BT.dates}
              lines={lines}
              priceLines={zero}
              precision={0}
              markLines={[
                { index: ddSpan.from, label: '낙폭 시작', tone: 'muted' },
                { index: ddSpan.to,
                  label: `최대낙폭 구간 ${eok(-ddSpan.depth)}`, tone: 'down' },
              ]}
              hoverLabel={(i) => `${BT.dates[i]} · 누적 ${fmtKrw(cum(sel.daily)[i])}`} />
          </Box>

          <Text font="label1" as="h2">손익 원천 — {sel.label} {sel.cost}x · 전 기간</Text>
          <Box className="sr-waterfall" height={H + 44}>
            {bars.laid.map((b) => (
              <div key={b.label} className="sr-wf-col">
                <div className="sr-wf-bar" style={{
                  top: y(Math.max(b.from, b.to)),
                  height: Math.max(1, Math.abs(y(b.to) - y(b.from))),
                  background: `color-mix(in srgb, ${directionVar(b.u)} 28%, var(--sr-card))`,
                }} />
                <span className="sr-wf-val" style={{ top: y(Math.max(b.from, b.to)) - 16 }}>
                  {eok(b.u)}
                </span>
                <span className="sr-wf-label">{b.label}</span>
              </div>
            ))}
            <div className="sr-wf-col">
              <div className="sr-wf-bar" style={{
                top: y(Math.max(0, wf.total)),
                height: Math.max(1, Math.abs(y(wf.total) - y(0))),
                background: `color-mix(in srgb, ${directionVar(wf.total)} 28%, var(--sr-card))`,
              }} />
              <span className="sr-wf-val" style={{ top: y(Math.max(0, wf.total)) - 16 }}>
                {eok(wf.total)}
              </span>
              <span className="sr-wf-label sr-wf-total">합계</span>
            </div>
          </Box>
          <Text font="legal" as="p" color="fgMuted">
            {`그중 RV 몫: 크레딧 스프레드 ${eok(wf.creditSpread)} · 국고−IRS 베이시스 ${eok(wf.basis)}. `}
            {wf.note}
          </Text>
        </VStack>
      </HStack>
    </VStack>
  );
}

/** 전략 × 상품 — 지시의 그 표.
 *
 * ★**못 가르는 칸은 `n/a` 다.** MR 25계열은 제 엔진이 `mtm/carry/cost` 까지만
 *  가르고 상품별로 더 쪼개지 않는다. 0 을 적으면 「그 상품에서 0원 벌었다」는
 *  없는 주장이 되므로, 합계만 적고 칸은 비운다.
 */
function ProductMatrix({ sel }: { sel: Variant }) {
  const cols = ['3선', '10선', 'IRS 2Y', 'IRS 3Y', 'IRS 5Y', 'IRS 10Y', '크레딧', '합계'];
  const wf = sel.waterfall;
  const rvTotal = (wf.creditSpread ?? 0) + (wf.basis ?? 0);
  const rows: { label: string; cells: (number | null)[]; note: string }[] = [
    { label: 'RV', note: '크레딧 매수 + IRS 테너 매칭 헤지',
      cells: [null, null, null, null, null, null, wf.creditSpread, rvTotal] },
    { label: 'MR', note: '25계열 — 엔진이 상품별로 안 가른다',
      cells: [null, null, null, null, null, null, null, null] },
    { label: 'Momentum', note: 'IRS 3Y·10Y 아웃라이트',
      cells: [null, null, null, null, null, null, null, null] },
    { label: '비용', note: '세 슬리브 합',
      cells: [null, null, null, null, null, null, null, wf.cost] },
  ];
  return (
    <VStack gap={0.5} width="100%" minWidth={0}>
      <Table>
        <TableHeader>
          <TableRow>
            <Th>전략</Th>
            {cols.map((c) => <Th key={c} num>{c}</Th>)}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.label} style={ROW}>
              <TableCell>
                <VStack as="span" gap={0} alignItems="flex-start">
                  <Text font="label2" as="span" noWrap>{r.label}</Text>
                  <Text font="legal" as="span" color="fgMuted" noWrap>{r.note}</Text>
                </VStack>
              </TableCell>
              {r.cells.map((v, i) => (
                <Num key={cols[i]} tone={v === null ? undefined : v}>{eok(v)}</Num>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Text font="legal" as="p" color="fgMuted">
        ★빈 칸은 **0 이 아니라 「못 쟀다」**예요 — MR·모멘텀은 제 엔진이 상품별로
        가르지 않아서, 그 자리에 수를 적으려면 포지션을 다시 세워야 해요.
        RV 의 IRS 헤지 손익은 국고−IRS 베이시스 칸에 들어 있어요.
      </Text>
    </VStack>
  );
}
