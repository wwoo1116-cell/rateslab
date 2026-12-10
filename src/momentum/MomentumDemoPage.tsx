'use client';

/* Momentum 개정면 — 「지금 포지션」 하나와 그 **이력**, 그리고 오늘의 판단
 * [2026-12-03 · 깃발 `SAURON_DEMO_2026_12_03` 뒤].
 *
 * ## 무엇이 달라졌나
 *
 * 2026-12-03 아침의 면(`MomentumLegacyPage`)은 **오늘 한 줄**만 말했다 — 주문표 ·
 * 산출 근거 · 신호 격자 · 표본내 성적. 「이 북이 그동안 무엇을 했나」가 화면에
 * 통째로 없었고, 데스크가 묻는 첫 물음이 그것이다.
 *
 *     왼쪽   **매매 이력** — 같은 시간축에 금리 · 보유 순 DV01 · 누적 손익
 *     오른쪽 **오늘 판단**(옛 주문표+산출 근거를 대체) · **거래 기록** · **성과**
 *
 * 옛 두 카드의 수는 **툴팁으로 남는다** — 사라진 것이 아니라 한 칸 뒤로 갔다
 * (「오늘 판단」의 사슬 각 칸과 머리 뜻풀이).
 *
 * ## 숫자는 하나도 이 파일에서 나지 않는다
 *
 * 원천 셋은 `demoData.ts` 머리에 적혀 있다(구운 이력 · 엔진 실가격 손익 ·
 * 라이브 payload). 이 파일은 **배치와 글자**뿐이다. 모멘텀 규칙은 동결이라
 * 여기서 신호도 크기도 다시 셈하지 않는다.
 *
 * ## 모형이 모형과 다른 자리 — 적어 둔다
 *
 * 목업은 ▲▼ 마커와 「페이/리시브 구간」 배경 띠를 그렸다. 둘 중 **띠는 없다**:
 * 캔버스에 배경 띠를 그리는 프리미티브가 없고(라이브러리에도 없다) 열다섯 차트가
 * 같이 쓰는 파일을 그만큼 고칠 일이 아니라 **적어 두고 뺀다**. 방향은 마커 모양 ·
 * 마커 색 · ⓑ 막대의 부호색 셋이 말한다.
 * ▲▼ 는 `TimeMarker.shape` 로 선다(`54d93306` — 기본은 동그라미라 옛 호출부 둘은
 * 안 움직인다). **색만으로 방향을 말하지 않기** 위한 손잡이이고, 그 근거가
 * WCAG 2.2 §1.4.1 이다(CLAUDE.md 규칙 8).
 *
 * ## 표가 `compact` 인 까닭 [실측 2026-12-03 · 1,920×911]
 *
 * CDS 기본 여백이면 행이 **44px** 이고(선언한 32 는 최소값이라 안 듣는다 —
 * `table/rowHeight.ts` 가 적어 둔 「CDS 는 패딩을 두 겹 중첩한다」), 오른쪽 기둥
 * 셋이 **862px** 가 되어 「성과」가 화면 밖으로 나갔다(쓸 수 있는 높이 699).
 * `compact` 는 CDS 가 **바로 그 일을 하라고 둔 프롭**이다(`Table.d.ts` —
 * 「Use compact cell spacing」). 손으로 패딩을 덮거나 캐논 표를 버리지 않는다.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Box, HStack, VStack } from '@coinbase/cds-web/layout';
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@coinbase/cds-web/tables';
import { Text } from '@coinbase/cds-web/typography';

import { CardHelp } from '@/ui/CardHelp';
import { TimeChart, useStackedScales, type TimeLine } from '@/chart/TimeChart';
import type { LwPalette } from '@/chart/palette';
import { BacktestUnavailable } from '@/lib/api';
import { ROUTE_MISSING_DETAIL } from '@/lib/apiBase';
import { fmtKrw, fmtSize } from '@/lib/krw';
/* 글자와 칸은 **Portfolio Trading 의 그것을 임포트한다** — 같은 날 같은 지시로
   선 화면이고, 캐논 규칙 1 이 「새로 만들기 전에 찾는다」다. 그 파일은 이 레인의
   것이 아니라 읽기만 한다. */
import {
  CalmarCell, CardHead, Meta, Num, Th, eok, eokAbs, signed,
} from '@/pm/trading/fmt';
import { DENSE_ROW_H } from '@/table/rowHeight';
import { directionClass, directionGlyph, signalTint, unsignedDelta } from '@/table/tint';
import { directionVar } from '@/theme/tint';
import { Cond } from '@/ui/Cond';
import { ErrorState, LoadingState } from '@/ui/DataState';
import { ChartReadoutStrip, slotChars, type StripSlot } from '@/ui/ChartReadoutStrip';
import { Stat } from '@/ui/Stat';
import { ThHelp } from '@/ui/ThHelp';

import {
  HIST, MIN_LIVE_BARS, PNL, REREG_FROM, cumPnlByDate, cumWord, heldSeries, holdBars,
  liveBars,
  pnlUntilNext, recentTrades, spanFrom, statsOf, tradesOf,
  type HistTrade, type Span,
} from './demoData';
import { fetchSleeve, type SleeveLeg, type SleeveSheet } from './api';

const ROW = { height: DENSE_ROW_H } as const;

/** 테마의 우리말 — 서버의 열쇠를 화면에서 **한 번만** 옮긴다(옛 면과 같은 표). */
const THEME_WORD: Record<string, string> = {
  cycle: '경기순환', policy: '통화정책', trade: '국제교역', risk: '위험선호',
};

/** 방향 낱말 — **부호가 아니라 낱말**이 방향을 진다. 계열이 −bp 라 DV01 이
 *  양(+)이면 리시브다(`api.ts` 의 그 규약). */
function sideWord(v: number): string {
  return v > 0 ? '리시브' : v < 0 ? '페이' : '없음';
}

/** 방향의 **색** — 「금리가 어디로 가나」를 칠한다.
 *
 *  리시브는 금리가 내리는 쪽이므로 DV01 의 부호를 뒤집어 넘긴다. 옛 면의
 *  신호 칸이 같은 이유로 `rate = -signal` 을 칠했다(`api.ts::SignalCell`). */
const sideInk = (dv01: number) => directionVar(-dv01);

/** DV01 한 수 — 단위는 **만원/bp** 다.
 *
 *  목업은 「백만원/bp」였지만 이 북의 실제 보유는 3Y 5만 · 10Y 48만원/bp 라
 *  백만으로 적으면 전부 0.0 이 된다(실측 2026-12-02). 옛 면이 쓰던 문법을 그대로
 *  쓴다(`fmtSize(dv01 / 1e4)` + 「만」) — 같은 수를 두 화면이 다른 단위로 적지 않는다. */
const mm = (v: number) => `${fmtSize(v / 1e4)}만`;

/** 억 한 수, **부호 없이** — 액면·목표처럼 방향을 낱말이 지는 칸. */
const uk = (v: number | null | undefined) => (v == null ? '—' : eokAbs(v));


/** 신호 한 칸 — 캐논 **네 부품 한 벌**(`table/tint.ts`). 옛 면의 그 칸과 같은
 *  부품이고, 행 높이만 조밀 표의 것이다. */
function SignalCell({ rate }: { rate: number }) {
  return (
    <TableCell className="sr-num" justifyContent="flex-end" style={signalTint(rate)}>
      <Text font="label2" as="span" tabularNumbers noWrap className={directionClass(rate)}>
        {directionGlyph(rate)}
        {directionGlyph(rate) ? ' ' : ''}
        {unsignedDelta(Math.abs(rate).toFixed(2))}
      </Text>
    </TableCell>
  );
}

/** 알약 한 벌 — 앱 공용 `.sr-pillbtn`(32px·14/600). */
function Pills<T extends string>({
  value, options, onPick, label,
}: {
  value: T;
  options: readonly { id: T; label: string }[];
  onPick: (v: T) => void;
  label: string;
}) {
  return (
    <HStack gap={0.5} alignItems="center" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          className="sr-pillbtn"
          data-on={value === o.id || undefined}
          aria-pressed={value === o.id}
          onClick={() => onPick(o.id)}
        >
          {o.label}
        </button>
      ))}
    </HStack>
  );
}

export function MomentumDemoPage() {
  const [sheet, setSheet] = useState<SleeveSheet>();
  const [error, setError] = useState<string>();
  const [unavailable, setUnavailable] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [tenor, setTenor] = useState<string>('10Y');
  const [span, setSpan] = useState<Span>('1Y');
  /** 커서가 짚은 자리(마우스) / 거래 기록이 고른 자리(클릭) — **다른 것**이다
   *  (CLAUDE.md 키보드 2: 짚기와 고르기는 다르다). 짚은 것이 이기고, 없으면
   *  고른 것이 선다. */
  const [hover, setHover] = useState<number | null>(null);
  const [picked, setPicked] = useState<string | null>(null);

  /* 늦게 온 옛 응답이 이기지 못하게 순번으로 버린다(옛 면과 같은 배관). */
  const seq = useRef(0);
  const load = useCallback(() => {
    const my = ++seq.current;
    setError(undefined);
    setUnavailable(false);
    setRefreshing(true);
    fetchSleeve()
      .then((s) => { if (seq.current === my) setSheet(s); })
      .catch((e: unknown) => {
        if (seq.current !== my) return;
        if (e instanceof BacktestUnavailable) setUnavailable(true);
        else setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => { if (seq.current === my) setRefreshing(false); });
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!sheet || !sheet.building) return;
    const t = setTimeout(() => load(), 4000);
    return () => clearTimeout(t);
  }, [sheet, load]);

  /* ── 왼쪽 세 그림의 재료 — **같은 축**을 자른 것뿐 ──────────────────────── */
  const from = useMemo(() => spanFrom(span), [span]);
  const dates = useMemo(() => HIST.dates.slice(from), [from]);
  const rates = useMemo(() => (HIST.rate[tenor] ?? []).slice(from), [from, tenor]);
  const dv01s = useMemo(() => heldSeries(tenor).slice(from), [from, tenor]);
  const cum = useMemo(() => cumPnlByDate(dates), [dates]);

  /** ★갈림은 **재등록**이다 — `sheet.freeze`(옫 동결일)가 아니다. 그 등록은
   *  2026-11-30 에 무효가 됐고(`REREG_FROM` 의 그 주석), 서버도 `scored` ·
   *  `registration` 으로 진작 그렇게 말하고 있었다. 날짜는 굽기가 실은 레인 상수다. */
  const reregIdx = useMemo(() => dates.findIndex((d) => d >= REREG_FROM), [dates]);
  const liveN = liveBars();

  /** 그 테너의 거래 — 새것부터. 그림의 동그라미와 **같은 집합**이다. */
  const trades = useMemo(() => tradesOf(tenor), [tenor]);
  /** 표가 읽는 것은 **북 전체**의 최근 거래다 — 테너 알약과 무관하게 「마지막
   *  여섯 번」을 보여야 하고, 줄을 누르면 그 줄의 테너로 그림이 따라간다. */
  const recent = useMemo(() => recentTrades(6), []);
  const marks = useMemo(() => {
    const idx = new Map(dates.map((d, i) => [d, i]));
    return trades
      .filter((t) => idx.has(t.date))
      .map((t) => ({
        index: idx.get(t.date) as number,
        /* 늘린 쪽 / 줄인 쪽 — 금리 방향색으로 칠한다(`sideInk` 의 그 근거).
           주문의 부호가 리시브를 더했는지 페이를 더했는지를 그대로 진다. */
        color: (p: LwPalette) => p.resolve(sideInk(t.order)),
        /* ★**색만으로 방향을 말하지 않는다**(WCAG 2.2 §1.4.1 · CLAUDE.md 규칙 8).
           페이는 ▲, 리시브는 ▼ — 금리가 가는 쪽과 같은 방향이다
           (페이는 금리가 오르는 쪽에 거는 것). */
        shape: (t.order < 0 ? 'arrowUp' : 'arrowDown') as 'arrowUp' | 'arrowDown',
      }));
  }, [dates, trades]);

  /** 지금 읽는 자리 — 짚은 것 > 고른 것 > 마지막 봉. */
  const at = useMemo(() => {
    if (hover != null && hover >= 0 && hover < dates.length) return hover;
    if (picked != null) {
      const i = dates.indexOf(picked);
      if (i >= 0) return i;
    }
    return dates.length - 1;
  }, [hover, picked, dates]);

  const stack = useStackedScales();
  const onHover = useCallback((i: number | null) => setHover(i), []);
  const leave = useCallback(() => setHover(null), []);
  /** 짚은 자리는 짝 그림에 세운다. 고른 자리는 **짚은 것이 없을 때만** 선다. */
  const syncAt = hover == null ? (picked != null && dates.indexOf(picked) >= 0 ? at : null) : null;

  /* ── 선들 ──────────────────────────────────────────────────────────────── */
  /** 금리선의 잉크 — 캐논은 **보이는 구간 순변화 방향색**이다. */
  const rateInk = useMemo(() => {
    const first = rates.find((v) => v != null) ?? null;
    const last = [...rates].reverse().find((v) => v != null) ?? null;
    return directionVar(first == null || last == null ? 0 : last - first);
  }, [rates]);

  const rateLines: TimeLine[] = useMemo(() => [{
    id: 'rate',
    values: rates,
    color: (p) => p.resolve(rateInk),
    area: 'dots',
    format: (v) => v.toFixed(2),
  }], [rates, rateInk]);

  const dvLines: TimeLine[] = useMemo(() => [{
    id: 'dv01',
    values: dv01s,
    kind: 'histogram',
    color: (p) => p.resolve('var(--color-fgMuted)'),
    /* 부호마다 색 — 막대에만 있는 손잡이(`series.ts::colorAt`). 리시브가 파랑,
       페이가 빨강이다(금리 방향색). */
    colorAt: (v, p) => p.resolve(sideInk(v)),
    /* ★눈금은 **낱말이 부호를 진다**. `fmtSize` 가 크기만 내는 무부호 서식이라
       (캐논) 그대로 쓰면 「100만」이 서서 페이가 리시브처럼 읽혔다(실측
       2026-12-03). 이 면의 다른 모든 칸이 이미 방향을 낱말로 적으므로
       (`sideWord`) 눈금만 부호 글리프에 기대지 않는다. */
    format: (v) => (v === 0 ? '0' : `${sideWord(v)} ${mm(Math.abs(v))}`),
  }], [dv01s]);

  const pnlLines: TimeLine[] = useMemo(() => {
    /* 재등록 **전**은 점선(표본내 재현), **후**는 실선(라이브). 두 줄로 가르는
       이유는 한 계열에 두 선꼴을 못 주기 때문이고, 겹치는 한 점을 공유해 이어진다. */
    const pre = cum.map((v, i) => (dates[i]! <= REREG_FROM ? v : null));
    const post = cum.map((v, i) => (dates[i]! >= REREG_FROM ? v : null));
    const ink = directionVar(cum[cum.length - 1] ?? 0);
    return [
      {
        id: 'pnl-in',
        values: pre,
        color: (p) => p.dim(ink, 70),
        dash: true,
        format: (v) => eok(v, 1),
      },
      {
        id: 'pnl-live',
        values: post,
        color: (p) => p.resolve(ink),
        area: 'solid',
        areaColor: (p) => p.dim(ink, 14),
        format: (v) => eok(v, 1),
      },
    ];
  }, [cum, dates]);

  /* 선은 **하나**다. 라벨이 「N일째」까지 지는 까닭 [조정역 2026-12-03]: 실선
     구간이 세 봉이라 글자가 없으면 **고장난 그림**으로 읽힌다 — 「갓 등록했다」를
     그림이 스스로 말해야 한다. N 은 센 수이지 적은 수가 아니다. */
  const markLines = useMemo(
    () => (reregIdx >= 0
      ? [{ index: reregIdx, label: `재등록 ${REREG_FROM} · ${liveN}일째`, tone: 'ink' as const }]
      : []),
    [reregIdx, liveN],
  );

  /** 리드아웃 — **그림 셋을 한 줄이 읽는다**(캐논: 커서가 한 벌이면 읽는 자리도
   *  하나다). 그림마다 떠 있는 카드를 달지 않는다 — 새 표면 금지 규칙. */
  const slots = useMemo<StripSlot[]>(() => {
    const fin = rates.filter((v): v is number => v != null);
    return [
      {
        key: 'rate',
        label: `IRS ${tenor}`,
        value: rates[at] == null ? '—' : `${(rates[at] as number).toFixed(2)}%`,
        color: rateInk,
        chars: slotChars((v) => `${v.toFixed(2)}%`, Math.max(...fin, 0), Math.min(...fin, 0)),
      },
      {
        key: 'dv01',
        label: '보유 순 DV01',
        value: `${sideWord(dv01s[at] ?? 0)} ${mm(Math.abs(dv01s[at] ?? 0))}원/bp`,
        color: sideInk(dv01s[at] ?? 0),
        drop: 2,
      },
      {
        key: 'cum',
        label: '누적 손익',
        value: cum[at] == null ? '—' : eok(cum[at] as number),
        color: directionVar(cum[at] ?? 0),
        drop: 3,
      },
    ];
  }, [at, rates, dv01s, cum, rateInk, tenor]);

  /* ── 성과 두 줄 — 같은 계열을 **창만 갈라** 센다 ───────────────────────── */
  const perfRows = useMemo(() => {
    const prevDay = PNL.dates.filter((d) => d < REREG_FROM).pop() ?? REREG_FROM;
    const inSample = statsOf(PNL.dates[0]!, prevDay);
    const live = statsOf(REREG_FROM, PNL.dates[PNL.dates.length - 1]!);
    /* ★세는 것도 **화면에 선 그 목록**이다 — `HIST.trades`(재현 전구간)만 세면
       재등록 뒤 원장 체결이 **0 건**으로 서서 표가 제 아래 그림과 다른 말을 한다. */
    const everyTrade = HIST.tenors.flatMap((k) => tradesOf(k));
    const count = (a: string, b: string) =>
      everyTrade.filter((t) => t.date >= a && t.date <= b).length;
    return [
      live && { key: 'live', label: '재등록 후', s: live, trades: count(live.start, live.end) },
      inSample && { key: 'in', label: '표본내', s: inSample, trades: count(inSample.start, inSample.end) },
    ].filter(Boolean) as { key: string; label: string; s: NonNullable<ReturnType<typeof statsOf>>; trades: number }[];
  }, []);

  if (unavailable) {
    return (
      <ErrorState
        what="모멘텀 북"
        detail={`${ROUTE_MISSING_DETAIL} 이 화면은 /api/momentum/sleeve 를 읽어요.`}
        onRetry={load}
        retrying={refreshing}
      />
    );
  }
  if (error) return <ErrorState what="모멘텀 북" detail={error} onRetry={load} retrying={refreshing} />;
  if (!sheet) return <LoadingState what="모멘텀 북" />;

  const legs: SleeveLeg[] = sheet.standalone?.legs ?? [];
  const sig = sheet.signals;
  const hold = holdBars(tenor);
  /** 지금 **보유**의 방향 — 라이브 payload 의 `prevSigned` 가 그 수다
   *  (`app/sleeve.py` 가 원장에 적는 「오늘 끝날 보유」). */
  const heldSides = legs.map((l) => sideWord(l.prevSigned));
  const oneSide = heldSides.length > 0 && heldSides.every((w) => w === heldSides[0]);
  const live = perfRows.find((r) => r.key === 'live');

  return (
    <VStack gap={1} width="100%" flexGrow={1} minHeight={0}>
      {/* ── 조건 줄 — **어느 등록인지**가 숫자보다 먼저 읽힌다 ─────────────── */}
      <HStack className="sr-rv-bar" flexShrink={0} gap={1.5} alignItems="center" flexWrap="wrap">
        <Text font="label1" as="h2" noWrap>Momentum</Text>
        {/* ★옆 칸이 `registry.freeze`(2026-09-15) 를 「동결」로 세우고 있었다 —
            그 등록은 **무효**다. 살아 있는 등록은 재등록이고, 그 날짜는
            굽기가 실은 레인 상수다(`REREG_FROM`). 옵 날짜는 ⓘ 가 말한다. */}
        <Cond k="등록" v={sheet.registry ? `${sheet.registry.book} · ${REREG_FROM} 재등록` : '—'} />
        <Cond k="계기" v={sheet.registry?.instrument ?? '—'} />
        <Cond k="기준일" v={sheet.asof ?? '—'} strong />
        <Cond k="상태" v={sheet.scored ? '채점 창' : '연습'} />
        {sheet.building ? (
          <Text font="legal" as="span" color="fgMuted" noWrap>표를 산출 중이에요…</Text>
        ) : refreshing ? (
          <Text font="legal" as="span" color="fgMuted" noWrap>갱신 중…</Text>
        ) : null}
        {/* ★긴 산문 넷이 **이 툴팁 하나**로 접혔다 — 옛 면은 760px 짜리 설명
            문단을 조건 바 밑에 깔고 있었다(네 단락). 한 번 읽으면 끝나는 글이
            화면 높이를 매일 먹을 이유가 없다. */}
        <Box style={{ marginInlineStart: 'auto' }}>
          <ThHelp
            label="ⓘ 규칙 설명"
            help={
              `왼쪽 그림의 원천은 구간마다 달라요. ${REREG_FROM} 재등록 후(실선 구간)의 `
              + `보유와 거래는 **원장**이에요 — 실제로 친 것만 적혀 있어요. 그 전(점선 구간)은 `
              + `등록된 집행 규칙을 되돌려 세운 **재현**이에요(표본내). `
              + `— ${sheet.freeze} 동결은 ${REREG_FROM} 에 규칙이 바뀜 때 **무효가 됐고 영영 채점되지 `
              + `않아요**. 그때까지의 원장 ${HIST.ledger.filter((r) => !r.scored).length}줄은 무효가 된 등록의 `
              + `이력으로 남고, 이 화면은 그걸 라이브 거래로 세지 않아요. `
              + `— 등록된 규칙이 낸 값이에요, 새 판단이 아니에요. 「주문」은 목표가 아니라 `
              + `어제와의 차이예요: 매일 크기가 바뀜는 연속 북이라 진입이라는 사건이 없어요. `
              + `차이가 무거래 밴드(평균 목표 액면의 ${(HIST.bandFrac * 100).toFixed(2)}% · ${HIST.bandFrom} 부터) `
              + `안이거나 최소 티켓 ${uk(sheet.minTicket)} 미만이면 안 쳐요. 자본을 북들 사이에 나누는 것은 `
              + `Portfolio 탭의 일이에요.`
            }
          />
        </Box>
      </HStack>

      {!sheet.available ? (
        <LoadingState what="모멘텀 주문표" />
      ) : (
        <HStack gap={1.5} alignItems="stretch" width="100%" flexGrow={1} minHeight={0}>
          {/* ══ 왼쪽 — 매매 이력 ══════════════════════════════════════════ */}
          <VStack className="sr-card" flexBasis={0} flexGrow={1.1} flexShrink={1}
            minWidth={0} minHeight={0}>
            {/* 머리 — 「지금 포지션」이 이 카드의 첫 문장이다. 페이지 폭 카드를
                따로 세우지 않은 까닭: 이력과 지금은 같은 이야기이고, 카드를 하나
                더 세우면 그 머리 높이(30px)가 그림에서 나간다. */}
            <VStack gap={0} paddingX={2} paddingTop={1.5} paddingBottom={0.5} width="100%" minWidth={0}>
              <HStack gap={1} alignItems="baseline" width="100%" flexWrap="wrap">
                <Text font="legal" as="span" color="fgMuted" noWrap>지금 포지션</Text>
                {/* ★이 카드는 머리를 손으로 짰다(제목이 값과 한 줄이라) —
                    그래서 단추를 공유 부품이 아니라 이 줄 **오른끝**에 둔다.
                    자리는 다른 카드와 같다. `flexWrap` 이 켜져 있어 좁아지면
                    단추가 값과 함께 다음 줄로 내려간다 — 잘리지 않는다. */}
                <Box style={{ marginInlineStart: 'auto' }}>
                  <CardHelp id="mom.position" title="지금 포지션" />
                </Box>
                <Text font="title3" as="p" noWrap>
                  {legs.length === 0
                    ? '보유 없음'
                    : oneSide
                      ? `${legs.map((l) => l.tenor).join('·')} ${heldSides[0]} 유지`
                      : legs.map((l, i) => `${l.tenor} ${heldSides[i]}`).join(' · ')}
                </Text>
                <Text font="legal" as="span" color="fgMuted">
                  {legs.some((l) => l.trade)
                    ? `금일 주문 ${legs.filter((l) => l.trade).map((l) => `${l.tenor} ${sideWord(l.order ?? l.delta)} ${uk(Math.abs(l.order ?? l.delta))}`).join(' · ')}`
                    : '금일 주문 없음 · 차이가 무거래 밴드 안'}
                  {` · 재등록(${REREG_FROM}) 후 ${liveN}일 손익 `}
                  {/* ★`cumWord` 다 — 3영업일 누적 −21만원을 `eok` 로 적으면
                      D2 규칙이 「0.00억」으로 **진짜 손실을 지운다**. 표의 연손익
                      칸과 같은 규칙이다. */}
                  {live ? cumWord(live.s.total) : '—'}
                  {` · ${tenor} ${sideWord(hold.side)} 진입 후 ${hold.bars}일째`}
                </Text>
              </HStack>
            </VStack>

            {/* 손잡이 — 테너와 창. 둘 다 32px 알약 한 행이다(얼라인 1). */}
            <HStack gap={2} alignItems="center" paddingX={2} paddingBottom={0.5} flexWrap="wrap">
              {/* 아래 그림 셋의 이름 — 카드 머리를 한 줄 더 쓰지 않고 **손잡이 행이
                  같이 진다**(그 줄은 어차피 32px 알약 등고로 서 있다). */}
              <Text font="label1" as="h3" noWrap>매매 이력</Text>
              <HStack gap={0.75} alignItems="center">
                <Text font="caption" as="span" color="fgMuted" noWrap>테너</Text>
                <Pills
                  label="테너"
                  value={tenor}
                  options={HIST.tenors.map((t) => ({ id: t, label: t }))}
                  onPick={(v) => { setTenor(v); setPicked(null); }}
                />
              </HStack>
              <HStack gap={0.75} alignItems="center">
                <Text font="caption" as="span" color="fgMuted" noWrap>창</Text>
                <Pills
                  label="창"
                  value={span}
                  options={[
                    { id: '1Y' as Span, label: '1Y' },
                    { id: '3Y' as Span, label: '3Y' },
                    { id: 'ALL' as Span, label: '전체' },
                  ]}
                  onPick={setSpan}
                />
              </HStack>
              <HStack gap={1.5} alignItems="center" style={{ marginInlineStart: 'auto' }}>
                {/* ★세로선의 **글자**는 그림 안에서 잘린다 — `verticalLines.ts` 가
                    라벨을 선의 `px + 3` 에 **왼쪽 맞춤**으로 찍는데 재등록이 마지막
                    세 봉이라 그 자리가 캔버스 밖이다(실측 2026-12-03 · 1,920×911).
                    그 파일은 열다섯 차트가 같이 쓰므로 안 건드리고, 같은 글자를
                    **그림 바로 위 이 줄**이 진다. 없으면 세 봉짜리 실선이 「고장난
                    그림」으로 읽힌다 [조정역 2026-12-03]. */}
                <Text font="label2" as="span" noWrap tabularNumbers>
                  {`재등록 ${REREG_FROM} · ${liveN}일째`}
                </Text>
                <Text font="legal" as="span" color="fgMuted" noWrap>
                  {`● 이 창의 ${tenor} 거래 ${trades.filter((t) => t.date >= (dates[0] ?? '')).length}건`}
                </Text>
              </HStack>
            </HStack>

            <VStack gap={0} width="100%" flexGrow={1} minHeight={0} onMouseLeave={leave}>
              <ChartReadoutStrip date={dates[at] ?? ''} slots={slots} />
              {/* ⓐ 금리 + 거래 동그라미 + 등록일 세로선 */}
              <Box className="sr-plot" width="100%" flexGrow={1.7} minHeight={0}>
                <TimeChart
                  accessibilityLabel={`IRS ${tenor} 금리와 거래일`}
                  dates={dates}
                  lines={rateLines}
                  markers={marks}
                  markLines={markLines}
                  onHoverIndex={onHover}
                  syncIndex={syncAt}
                  hideTimeAxis
                  hoverLabel={(i) => `${dates[i]} IRS ${tenor} ${rates[i] == null ? '값 없음' : `${(rates[i] as number).toFixed(2)}%`}`}
                  {...stack}
                />
              </Box>
              <Text font="legal" as="span" color="fgMuted" paddingX={2} noWrap>
                보유 순 DV01 (만원/bp) — 위가 리시브, 아래가 페이
              </Text>
              {/* ⓑ 일별 보유 순 DV01 */}
              <Box className="sr-plot" width="100%" flexGrow={1} minHeight={0}>
                <TimeChart
                  accessibilityLabel={`${tenor} 보유 순 DV01`}
                  dates={dates}
                  lines={dvLines}
                  onHoverIndex={onHover}
                  syncIndex={syncAt}
                  hideTimeAxis
                  precision={0}
                  hoverLabel={(i) => `${dates[i]} ${sideWord(dv01s[i] ?? 0)} ${mm(Math.abs(dv01s[i] ?? 0))}원/bp`}
                  {...stack}
                />
              </Box>
              <Text font="legal" as="span" color="fgMuted" paddingX={2} noWrap>
                {`누적 손익 — 점선은 재등록 전 표본내, 실선은 ${REREG_FROM} 부터`}
              </Text>
              {/* ⓒ 누적 손익 */}
              <Box className="sr-plot" width="100%" flexGrow={1.2} minHeight={0}>
                <TimeChart
                  accessibilityLabel="누적 손익 (등록 전 점선, 등록 후 실선)"
                  dates={dates}
                  lines={pnlLines}
                  priceLines={[{ value: 0, color: (p) => p.line }]}
                  onHoverIndex={onHover}
                  syncIndex={syncAt}
                  hoverLabel={(i) => `${dates[i]} 누적 손익 ${cum[i] == null ? '없음' : eok(cum[i] as number)}`}
                  {...stack}
                />
              </Box>
              {/* 각주는 **카드에 한 줄**이다. 재구성 단서는 걷었다 — 이제 실선
                  구간이 원장이라 「이 선은 재구성」이 그림 전체에 대해 거짓이 됐고,
                  구간별 원천은 ⓘ 가 따로 말한다 [오너 2026-12-03 · 항목 6]. */}
              <Text font="legal" as="span" color="fgMuted" paddingX={2} paddingBottom={1}>
                {`금리·DV01 은 ${HIST.dates[0]} 부터, 손익은 엔진 실가격이라 ${PNL.dates[0]} 부터예요.`}
              </Text>
            </VStack>
          </VStack>

          {/* ══ 오른쪽 — 오늘 판단 · 거래 기록 · 성과 ════════════════════ */}
          <VStack gap={1} flexBasis={0} flexGrow={1} flexShrink={1} minWidth={0} minHeight={0}>
            {/* ── 오늘 판단 — 옛 「주문표」와 「산출 근거」를 대체한다 ─────── */}
            <VStack className="sr-card" flexShrink={0} width="100%" minWidth={0}>
              <CardHead
                title="오늘 판단"
                helpId="mom.today"
                detail={`${sheet.asof ?? ''} 종가 기준 · 추세 다섯 룩백과 거시 테마 넷을 50/50 으로 섞어요.`}
                aside={<Text font="legal" as="span" color="fgMuted" noWrap>{sheet.asof ?? ''}</Text>}
              />
              {sig?.available ? (
                <>
                  <Table bordered={false} compact>
                    <TableHeader>
                      <TableRow>
                        <Th>추세</Th>
                        {(sig.lookbacks ?? []).map((lb) => <Th key={lb} num>{`${lb}일`}</Th>)}
                        <TableCell as="th" scope="col" className="sr-num" justifyContent="flex-end">
                          <ThHelp
                            label="합성"
                            help="다섯 룩백의 등가중 평균이에요. 계열이 −bp 라 값이 양수면 금리가 내리는 쪽, 즉 리시브예요."
                          />
                        </TableCell>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(sig.rows ?? []).map((r) => (
                        <TableRow key={r.tenor} style={ROW}>
                          <TableCell>
                            <Text font="label1" as="span" noWrap>{r.tenor}</Text>
                          </TableCell>
                          {r.cells.map((c) => <SignalCell key={c.lookback} rate={c.rate} />)}
                          <SignalCell rate={r.compositeRate} />
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {/* 테마 넷 + 거시 합성 — 캐논 `Stat` 다. `StatColumn` 을 안
                      두른 이유: 묶음이 하나뿐이라 그 제목이 카드 머리와 겹친다. */}
                  <HStack gap={2} paddingX={2} paddingTop={1} flexWrap="wrap"
                    justifyContent="space-between" width="100%">
                    {(sig.themes ?? []).map((t) => (
                      <Stat
                        key={t.theme}
                        label={THEME_WORD[t.theme] ?? t.theme}
                        value={t.sign > 0 ? '리시브' : t.sign < 0 ? '페이' : '없음'}
                        tone={t.sign > 0 ? 'down' : t.sign < 0 ? 'up' : undefined}
                        note={`${t.holdDays}일째`}
                      />
                    ))}
                    <Stat
                      label="거시 합성"
                      value={`${(sig.macroSign ?? 0) > 0 ? '리시브' : (sig.macroSign ?? 0) < 0 ? '페이' : '없음'} ${Math.abs(sig.macroSign ?? 0).toFixed(2)}`}
                      tone={(sig.macroSign ?? 0) > 0 ? 'down' : (sig.macroSign ?? 0) < 0 ? 'up' : undefined}
                      note="네 부호의 평균"
                    />
                  </HStack>
                  {/* 사슬 — 추세 → 거시 → 50/50 → 어제 → 주문. 옛 두 카드의 수가
                      여기 툴팁으로 남는다(각 칸의 `title`). */}
                  <VStack gap={0.25} paddingX={2} paddingTop={1} paddingBottom={1.5} width="100%">
                    <HStack gap={2} flexWrap="wrap">
                      {(sig.rows ?? []).map((r) => (
                        <Meta
                          key={r.tenor}
                          label={`${r.tenor} 추세 합성`}
                          value={`${sideWord(r.composite)} ${Math.abs(r.composite).toFixed(2)}`}
                        />
                      ))}
                    </HStack>
                    <HStack gap={2} flexWrap="wrap">
                      {(sig.rows ?? []).map((r) => (
                        <Meta
                          key={r.tenor}
                          label={`${r.tenor} 50/50 목표`}
                          value={r.blend == null ? '—' : `${sideWord(r.blend)} ${Math.abs(r.blend).toFixed(2)}`}
                        />
                      ))}
                    </HStack>
                    {/* 어제 보유와 오늘 주문은 **한 줄**이다 — 사슬의 마지막 두 칸이고,
                        옛 「주문표」의 네 열(순 DV01 · pv01 · 액면 · 차이)이 각 칸의
                        툴팁으로 남는다. 줄을 더 쓰면 「성과」가 화면 밖으로 나간다. */}
                    <HStack gap={2} flexWrap="wrap">
                      {legs.map((l) => (
                        <span
                          key={l.tenor}
                          title={`순 DV01 ${mm(l.dv01)}원/bp · 실측 pv01 ${l.pv01.toFixed(0)} · 목표 액면 ${uk(l.face)}`
                            + ` · 목표와 어제의 차이 ${uk(Math.abs(l.delta))} · 무거래 밴드 ${uk(l.band)}`
                            + ` · 최소 티켓 ${uk(sheet.minTicket)}`}
                        >
                          <Meta
                            label={`${l.tenor} 어제 → 주문`}
                            value={`${sideWord(l.prevSigned)} ${uk(Math.abs(l.prevSigned))} → ${
                              l.trade ? `${sideWord(l.order ?? l.delta)} ${uk(Math.abs(l.order ?? l.delta))}` : '없음'}`}
                          />
                        </span>
                      ))}
                    </HStack>
                  </VStack>
                </>
              ) : (
                <Box paddingX={2} paddingBottom={2}>
                  <Text font="legal" as="span" color="fgMuted">
                    {sig?.why ?? '신호를 못 세웠어요.'}
                  </Text>
                </Box>
              )}
            </VStack>

            {/* ── 거래 기록 ─────────────────────────────────────────────── */}
            <VStack className="sr-card" flexShrink={0} width="100%" minWidth={0}>
              <CardHead
                title="거래 기록"
                helpId="mom.trades"
                detail="줄을 누르면 왼쪽 그림 셋이 그 테너·그 날로 가요."
                aside={<Text font="legal" as="span" color="fgMuted" noWrap>최근 6건</Text>}
              />
              <Table bordered={false} compact>
                <TableHeader>
                  <TableRow>
                    <Th>날짜</Th>
                    <Th>테너</Th>
                    <Th title="친 방향 — 리시브를 더했나 페이를 더했나">방향</Th>
                    <Th num title="보유 순 DV01, 만원/bp">DV01 변화</Th>
                    <Th num>체결 금리</Th>
                    <Th title="부호가 바뀌면 방향 전환, 같으면 크기 조정">계기</Th>
                    <Th num title="이 거래일부터 다음 거래 전날까지의 엔진 실가격 손익">다음 거래까지</Th>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recent.map((t: HistTrade) => {
                    const nxt = pnlUntilNext(t.tenor, t.date);
                    const on = picked === t.date && tenor === t.tenor;
                    const pick = () => {
                      setTenor(t.tenor);
                      setPicked(on ? null : t.date);
                    };
                    return (
                      <TableRow
                        key={`${t.date}-${t.tenor}`}
                        tabIndex={0}
                        aria-current={on ? 'true' : undefined}
                        data-on={on ? '' : undefined}
                        /* 줄마다 **어디서 온 줄인지**를 적는다 — 한 표에 두 출처가
                           서므로 줄 단위로 말할 수 있어야 한다(ⓘ 가 구간을 말하고
                           이 자리가 그 줄을 말한다). */
                        title={t.source === 'ledger'
                          ? `원장 — ${REREG_FROM} 재등록 뒤 실제로 친 것`
                          : `재현 — 재등록 전, 등록된 집행 규칙을 되돌려 세운 것`}
                        style={{ ...ROW, cursor: 'pointer' }}
                        onClick={pick}
                        onKeyDown={(e: React.KeyboardEvent) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            pick();
                          }
                        }}
                      >
                        <TableCell>
                          <Text font="label2" as="span" tabularNumbers noWrap>{t.date}</Text>
                        </TableCell>
                        <TableCell>
                          <Text font="label2" as="span" noWrap>{t.tenor}</Text>
                        </TableCell>
                        <TableCell>
                          <Text font="label2" as="span" noWrap className={directionClass(-t.order)}>
                            {sideWord(t.order)}
                          </Text>
                        </TableCell>
                        <Num>{`${t.dv01From < 0 ? '−' : ''}${mm(t.dv01From)} → ${t.dv01To < 0 ? '−' : ''}${mm(t.dv01To)}`}</Num>
                        <Num>{t.rate == null ? '—' : `${t.rate.toFixed(2)}%`}</Num>
                        <TableCell>
                          <Text font="label2" as="span" noWrap>{t.flip ? '방향 전환' : '크기 조정'}</Text>
                        </TableCell>
                        {/* ★억이 아니라 `fmtKrw` 다 — 거래 사이가 하루이틀이라
                            이 칸의 수가 억의 100분의 1 아래다(실측: 수십만원).
                            억으로 적으면 전부 «0.00억» 이 되어 **있는 수가 없는 수로
                            보인다**. 돈의 캐논 서식이 억·만을 알아서 가른다. */}
                        <Num tone={nxt ?? undefined}>{nxt == null ? '—' : fmtKrw(nxt)}</Num>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </VStack>

            {/* ── 성과 ──────────────────────────────────────────────────── */}
            <VStack className="sr-card" flexShrink={0} width="100%" minWidth={0}>
              <CardHead
                title="성과"
                helpId="mom.perf"
                detail="엔진 실가격 일별 손익을 등록일에서 갈라 센 것이에요."
                titleHelp={perfRows
                  .map((r) => `${r.label}  Ulcer ${eokAbs(r.s.ulcer)} · Martin ${signed(r.s.martin)} · Sharpe ${signed(r.s.sharpe)}`)
                  .join('\n')
                  + (sheet.perf?.rows?.length
                    ? `\n등록 판정문의 50/50 (${sheet.perf.window?.start} ~ ${sheet.perf.window?.end}): `
                      + (() => {
                        const b = sheet.perf?.rows?.find((x) => x.leg === 'blend');
                        return b
                          ? `Ulcer ${eokAbs(b.ulcer)} · Martin ${signed(b.martin)} · Sharpe ${signed(b.sharpe)}`
                          : '없음';
                      })()
                    : '')}
              />
              <Table bordered={false} compact>
                <TableHeader>
                  <TableRow>
                    <Th>구간</Th>
                    <Th num>연손익</Th>
                    <Th num>최대낙폭</Th>
                    <Th num>거래 수</Th>
                    <Th num title="연손익 ÷ |최대낙폭| (둘 다 원)">Calmar</Th>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {perfRows.map((r) => (
                    <TableRow key={r.key} style={ROW}>
                      <TableCell>
                        <HStack as="span" gap={0.75} alignItems="baseline">
                          <Text font="label1" as="span" noWrap>{r.label}</Text>
                          <Text font="legal" as="span" color="fgMuted" noWrap>
                            {`${r.s.start} ~ ${r.s.end}`}
                          </Text>
                        </HStack>
                      </TableCell>
                      {/* ★연손익도 칼마와 **같은 문턱**을 쓴다 [오너 2026-12-03].
                          3영업일을 ×252 하면 −21만원이 −0.18억으로 서고, 카드에서
                          그건 「1,800만원 잃었다」로 읽힌다 — 칼마를 안 세우는 바로
                          그 이유(표본보다 큰 배수)가 연환산에도 걸린다.
                          진짜 수는 **누적**이고, 억으로 적으면 D2 규칙이 0.00 으로
                          지우므로 툴팁이 만원으로 적는다(`cumWord`). 칸은 「표본
                          부족」으로 두어 **열의 단위를 억으로 지킨다** — 칼마 열이
                          이미 같은 처리를 한다. */}
                      {r.s.days < MIN_LIVE_BARS ? (
                        <TableCell className="sr-num" justifyContent="flex-end">
                          <Text font="legal" as="span" color="fgMuted" noWrap
                            title={`연환산은 ${MIN_LIVE_BARS} 영업일부터 세워요 — 지금 창은 ${r.s.days}일이에요. 누적 ${cumWord(r.s.total)}.`}>
                            표본 부족
                          </Text>
                        </TableCell>
                      ) : (
                        <Num tone={r.s.annPnl}>{eok(r.s.annPnl)}</Num>
                      )}
                      {/* 색은 **값이 진다** — 못 박아 두면 낙폭이 0 인 구간까지
                          손실색을 입는다(없었던 손실이 있었던 것이 된다). */}
                      {/* `eok` 이다 — `eokLoss` 는 없어졌다 [통합 2026-12-03].
                          그 함수는 `Math.abs` 뒤에 「−」를 붙여 **부호를 안 봤고**,
                          그래서 부호가 틀린 자료를 멀쩡한 손실로 세탁했다. 이 층은
                          낙폭을 음수로 담으므로(`demoData::statsOf`) 손익 칸과
                          **같은 자**를 쓰는 것이 맞다. */}
                      {/* ★낙폭도 **같은 문턱**이다 [OWNER 2026-12-03]. 3영업일
                          −21만원은 억으로 적으면 D2 규칙이 「0.00억」으로 지워
                          «손실이 없었다»로 읽힌다 — 진짜 낙폭이 있는데 0 을
                          적는 것은 연환산이 거짓말하던 것과 같은 종류다.
                          짧은 창에서 수로 서는 칸은 **거래 수 하나**이고,
                          나머지 셋은 전부 「표본 부족」 + 툴팁이다. */}
                      {r.s.days < MIN_LIVE_BARS ? (
                        <TableCell className="sr-num" justifyContent="flex-end">
                          <Text font="legal" as="span" color="fgMuted" noWrap
                            title={`낙폭은 ${MIN_LIVE_BARS} 영업일부터 세워요 — 지금 창은 ${r.s.days}일이에요. 이 창의 낙폭은 ${cumWord(r.s.maxDrawdown)} 이에요.`}>
                            표본 부족
                          </Text>
                        </TableCell>
                      ) : (
                        <Num tone={r.s.maxDrawdown}>{eok(r.s.maxDrawdown)}</Num>
                      )}
                      <Num>{`${r.trades}`}</Num>
                      {/* ★창이 `MIN_LIVE_BARS` 보다 짧으면 칼마를 **안 세운다**
                          [오너 2026-12-03]. 오늘이 3봉이라가 아니라 분모가 그 창의
                          최대낙폭이기 때문이다 — 아직 안 난 낙폭은 분모에 안 들어가
                          수가 제멋대로 커진다. 규칙이지 오늘의 예외가 아니다. */}
                      {r.s.days < MIN_LIVE_BARS ? (
                        <TableCell className="sr-num" justifyContent="flex-end">
                          <Text font="label2" as="span" noWrap color="fgMuted"
                            title={`칼마는 ${MIN_LIVE_BARS} 영업일부터 세워요 — 지금 창은 ${r.s.days}일이에요.`}>
                            표본 부족
                          </Text>
                        </TableCell>
                      ) : (
                        <CalmarCell v={r.s.calmar} />
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </VStack>
          </VStack>
        </HStack>
      )}
    </VStack>
  );
}
