'use client';

/* Flow 개정판 — 한 화면 1920×911, 스크롤 없음 [2026-12-03 · `SAURON_DEMO_2026_12_03`].
 *
 * 목업(`docs/mockups/2026-12-03/mockup_flow.html`)이 정한 것은 **배치·위계·차트
 * 유형**뿐이고 그 안의 수는 전부 가짜다. 그래서 이 파일의 규율은 하나다:
 * **화면에 서는 모든 수가 서버의 칸 하나를 가리킨다.** 가리킬 칸이 없는 목업
 * 요소는 **안 그린다**(지어내지 않는다) — 무엇을 뺐는지는 아래 §뺀 것.
 *
 * ## 오늘의 화면과 무엇이 다른가
 *
 * ① **손잡이가 한 줄**이다 — 기간·단위·만기 + PD 드롭다운 하나. 오늘은 면·구간·
 *    눈금·만기물·PD 토글·몫 입력 여섯 칸이 두 줄에 걸쳐 있다.
 * ② **행렬 칸에 색이 생겼다** — 「이 칸의 구간 합이 **전체 기간 대비** 몇 번째
 *    백분위인가」(`FlowDemoMatrix` 머리). 오늘은 글자만 방향색이고 배경이 없다.
 *    자가 「전체 기간」인 것은 OWNER 가 허락한 이탈이고 조건 셋이 붙어 있다 —
 *    바탕을 화면에 적기 · 기록은 글리프로도 말하기 · 짧은 칸은 「표본 부족」.
 * ③ **오른쪽 위가 「지금 자리」 띠**다(`FlowDemoRange`). 오늘은 고른 한 주체의
 *    COT 한 줄뿐이고 나머지 열은 창 뒤에 있었다.
 * ④ **오른쪽 아래가 축 하나**다 — 일별 막대 + 20일 누적 선. 오늘은 이중축에
 *    60·120일 선까지 넷이 서 있고, 지시가 그 둘을 걷으라고 했다.
 * ⑤ **긴 회색 산문이 전부 툴팁 하나**로 접혔다(「ⓘ 자료 설명」). 오늘은 조건
 *    바 아래에 회색 문단이 둘~넷 쌓인다 — 실측으로 「벽처럼 읽혀서 아무도 안
 *    읽는」 자리였다.
 *
 * ## 뺀 것 — 목업에 있는데 **가리킬 자료가 없어서** 안 그린 것
 *
 * - 「예시 값 — 실제 결과 아님」 꼬리표: 이 화면은 **실자료**다. 그 꼬리표를
 *   달면 참인 수에 거짓 경고를 붙인다.
 * - 조건 줄의 「표본 2,066일」은 `got.days` 로 **있다**(그대로 그린다).
 * - 목업 입찰 줄의 「낙찰 0.6조·응찰률 267%·낙찰금리 3.868%·직전 대비 −20.2bp·
 *   판정 강한 수요」는 전부 `/api/flow/issuance` 의 칸이라 **있다**.
 * - 「원천 결측일 2일(2026-04-13 등)」도 `matrix.check.breaks` 로 **있다**.
 *
 * ## 산술
 *
 * 없다(§16). 백분위·52주 범위·20일 누적·극단 깃발·입찰일 넷 다 서버가 낸다
 * (`flow.cell_pct`·`range_of`·`rolling_sum`·`extreme_flags`·`auction_days`).
 * 이 파일이 수에 하는 일은 **고르기**(가장 큰 둘 · 가장 극단인 칸)와 **그림의
 * 좌표**(축의 절댓값 한계 · 트랙 위의 자리) 둘뿐이고, 둘 다 화면에 수로 서지
 * 않거나 옆에 인쇄된 수와 산술로 묶여 있다.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';

import { Box, HStack, VStack } from '@coinbase/cds-web/layout';
import { Text } from '@coinbase/cds-web/typography';

import { TimeChart, type TimeLine } from '@/chart/TimeChart';
import type { LwPalette } from '@/chart/palette';
import { BacktestUnavailable } from '@/lib/api';
import { ROUTE_MISSING_DETAIL } from '@/lib/apiBase';
import { fmtEok, fmtJo } from '@/lib/format';
import { eun } from '@/lib/josa';
import { Cond } from '@/ui/Cond';
import { Field, NumField, Segmented } from '@/ui/ControlCard';
import { ErrorState, LoadingState } from '@/ui/DataState';
import { CardHelp } from '@/ui/CardHelp';
import { ThHelp } from '@/ui/ThHelp';

import {
  fetchFlowBoard, fetchIssuanceBoard, type CashTenor, type FlowBoard, type FlowUnit,
  type IssuanceBoard, type IssuanceUnit,
} from './api';
import { FlowDemoMatrix, foldedLines } from './FlowDemoMatrix';
import { FlowDemoRange } from './FlowDemoRange';
import { SPAN_BARS, SPAN_OPTIONS, type Span } from './span';

/** 만기 손잡이 — **왼쪽 표의 줄과 같은 일곱 칸** [목업].
 *
 *  20·30·50년이 한 칸(`LONG`)인 까닭은 표가 늘 그 셋을 한 줄로 접기 때문이다
 *  (`FlowDemoMatrix` 머리 §②). 손잡이의 칸과 표의 줄이 어긋나면 「고른 줄이
 *  어느 칸인가」를 눈으로 못 잇는다.
 *
 *  라벨은 짧게 적는다 — 서버의 긴 이름(「20년물 · 30년물 · 50년물」)을 알약에
 *  그대로 쓰면 컨트롤 행을 민다(오늘의 화면이 실측으로 밟은 자리). 「20년+」는
 *  줄인 말이 아니라 **완결된 라벨**이라 말줄임 금지와 무관하다. */
const TENOR_OPTIONS: { value: CashTenor; label: string }[] = [
  { value: 'ALL', label: '전체' },
  { value: '2Y', label: '2년' },
  { value: '3Y', label: '3년' },
  { value: '5Y', label: '5년' },
  { value: '10Y', label: '10년' },
  { value: 'LONG', label: '20년+' },
  { value: '물가', label: '물가' },
];
const TENOR_LABEL = Object.fromEntries(
  TENOR_OPTIONS.map((t) => [t.value, t.label])) as Record<CashTenor, string>;

/** 음영의 **진하기**(%) — 막대와 선 뒤에 깔리므로 아주 흐리다.
 *
 *  목업이 8% 였고 그 값을 그대로 쓴다(목업이 정하는 것은 배치지만 「배경 음영은
 *  주선을 가리지 않는다」는 판단은 색의 세기 문제라 거기서 가져올 수 있다). */
const BAND_DIM = 8;

/** 입찰 눈금을 그리는 **최대 줄 수**. 이 위면 접는다(아래 `markLines` 머리).
 *
 *  스물넷은 「1년 창에서 달에 둘」이다 — 한 만기물의 입찰 리듬이 그쯤이고,
 *  그보다 잦으면 선 사이가 글자 폭보다 좁아져 벽으로 읽힌다(실측: 180줄). */
const AUCTION_TICK_MAX = 24;

/* ── 발행시장 인수 드롭다운 ────────────────────────────────────────────────
 *
 * 오늘은 컨트롤이 **둘**이다(PD 끔/켬 세그먼트 + 몫 숫자칸, 상자 140 + 120).
 * 지시는 「하나의 드롭다운 안에 둘 다」다 — 손잡이 행이 한 줄이어야 하고,
 * 이 둘은 **같은 하나의 가정**(발행 인수를 어떻게 나눠 얹나)이기 때문이다.
 *
 * 떠 있는 면은 `.sr-clog`/`.sr-clog-away`/`.sr-clog-pop` 를 쓴다 — 변화 기록
 * 팝오버에서 태어난 클래스지만 셋 다 **구조**다(상대 기준점 · 바깥 클릭 받는
 * 면 · 떠 있는 바탕+그림자). 캐논 규칙 2 가 「클래스 이름은 소유권이 아니다」
 * 라 적은 그 자리이고, 판단은 이름이 아니라 그 CSS 블록의 머리가 한다.
 * 새 CSS 를 안 짜는 쪽을 고른 까닭: `src/theme/**` 는 이 레인의 파일이 아니다.
 */
function PdDropdown({
  on, pct, setOn, setPct, shownPct,
}: {
  on: boolean;
  pct: number;
  setOn: (v: boolean) => void;
  setPct: (v: number) => void;
  /** 서버가 **실제로 쓴** 몫. 손잡이가 아니라 응답을 적는다 — 둘이 갈리면
   *  읽는 사람이 안 쓰인 가정을 믿는다. */
  shownPct: number | null;
}) {
  const [open, setOpen] = useState(false);
  const share = shownPct ?? pct;
  return (
    <div className="sr-clog">
      {/* 라벨이 **버튼 안에** 있다 — 위에 또 적으면 같은 말이 두 줄이 된다
          (얼라인 2 의 「라벨은 컨트롤 위」는 라벨이 **따로** 있을 때의 규칙이고,
          알약이 제 이름을 들고 있으면 그 줄은 바닥 정렬로 맞는다). */}
      <button
        type="button"
        className="sr-pillbtn"
        data-on={on || undefined}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="발행시장 인수분을 금융투자와 은행에 비율로 더해요. 둘이 나눠 받는 것은 제도이고, 그 비율이 가정이에요."
        onClick={() => setOpen((v) => !v)}
      >
        {on ? `PD 인수 반영 · ${share}:${100 - share} ▾` : 'PD 인수 반영 안 함 ▾'}
      </button>
      {open ? (
        <>
          <div className="sr-clog-away" onMouseDown={() => setOpen(false)} />
          <div className="sr-clog-pop" role="dialog" aria-label="발행시장 인수 반영">
            <VStack gap={1} padding={1} width="100%">
              <HStack gap={1.5} alignItems="flex-end" width="100%">
                <Box width={140}>
                  <Segmented
                    label="PD 인수 반영"
                    value={on ? 'on' : 'off'}
                    onChange={(v) => setOn(v === 'on')}
                    options={[{ value: 'off', label: '끔' }, { value: 'on', label: '켬' }]}
                    fill
                  />
                </Box>
                <Box width={120}>
                  <Field label="금융투자 몫"
                    help="발행시장 인수분 중 금융투자가 받는 비율. 은행은 나머지예요. 공표되지 않아 가정이에요.">
                    <NumField
                      label="PD 인수 중 금융투자 몫"
                      value={pct}
                      min={0}
                      suffix="%"
                      onCommit={(v) => setPct(Math.min(100, Math.max(0, Math.round(v))))}
                    />
                  </Field>
                </Box>
              </HStack>
              <Text as="p" font="legal" color="fgMuted">
                켜면 그 만기물의 공급을 금융투자 {share}% · 은행 {100 - share}% 로 더해요.
                둘이 나눠 받는 것은 제도이고, 그 몫이 가정이에요.
              </Text>
            </VStack>
          </div>
        </>
      ) : null}
    </div>
  );
}

/** 고른 만기물의 **직전 입찰** 한 줄 — 카드의 각주 자리 [오늘의 화면과 같은 칸].
 *
 *  표의 발행 열은 구간 합(금액)만 든다. 「그래서 그 입찰이 셌나」는 응찰률·
 *  낙찰금리·수요 판정이 말하고, 그건 만기물마다 **한 건**이라 열이 아니라 한
 *  줄이 맞다. 판정 문구는 **서버가 지은 것**을 그대로 쓴다. */
function AuctionLine({ unit }: { unit: IssuanceUnit | null }) {
  if (!unit) return null;
  return (
    <HStack gap={1.5} flexWrap="wrap" alignItems="baseline">
      <Cond k="직전 입찰" v={`${unit.label} ${unit.date}`} strong />
      <Cond k="낙찰" v={`${fmtJo(unit.amount).replace('+', '')}조`} />
      {unit.ratio != null ? <Cond k="응찰률" v={`${unit.ratio.toFixed(1)}%`} /> : null}
      {unit.rate != null ? <Cond k="낙찰금리" v={`${unit.rate.toFixed(3)}%`} /> : null}
      {unit.rateDelta != null ? (
        <Cond k="직전 대비"
          v={`${unit.rateDelta > 0 ? '+' : unit.rateDelta < 0 ? '−' : ''}${Math.abs(unit.rateDelta).toFixed(1)}bp`} />
      ) : null}
      {unit.grade ? <Cond k="판정" v={unit.grade} strong /> : null}
    </HStack>
  );
}

export function FlowDemoPage() {
  const [span, setSpan] = useState<Span>('1Y');
  const [tenor, setTenor] = useState<CashTenor>('ALL');
  const [unit, setUnit] = useState<FlowUnit>('native');
  const [pdOn, setPdOn] = useState(false);
  const [pdPct, setPdPct] = useState(60);
  const [daily, setDaily] = useState<string | null>(null);

  const [got, setGot] = useState<FlowBoard | null>(null);
  const [iss, setIss] = useState<IssuanceBoard | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [down, setDown] = useState(false);
  const [busy, setBusy] = useState(false);

  const pdShare = pdOn ? pdPct / 100 : null;

  const load = useCallback((signal?: AbortSignal) => {
    setBusy(true);
    fetchFlowBoard(
      { side: 'cash', tenor, pdShare, daily, span: SPAN_BARS[span], unit }, signal)
      .then((r) => { setGot(r); setErr(null); setDown(false); })
      .catch((e: unknown) => {
        if (signal?.aborted) return;
        if (e instanceof BacktestUnavailable) { setDown(true); return; }
        setErr(e instanceof Error ? e.message : String(e));
      })
      .finally(() => { if (!signal?.aborted) setBusy(false); });
  }, [tenor, pdShare, daily, span, unit]);

  useEffect(() => {
    const ac = new AbortController();
    load(ac.signal);
    return () => ac.abort();
  }, [load]);

  /* 입찰 상세는 **따로·한 번만** — 수급 손잡이와 무관한 자료라 같이 다시 받으면
     손잡이를 만질 때마다 쓸데없이 한 번 더 다녀온다. 실패해도 화면을 안 막는다. */
  useEffect(() => {
    const ac = new AbortController();
    fetchIssuanceBoard(ac.signal).then(setIss).catch(() => { /* 각주만 빈다 */ });
    return () => ac.abort();
  }, []);

  /** ★눈금은 서버가 **실제로 준 것**이다 — 손잡이가 아니다. `dv01` 로 물었는데
   *  배수를 못 읽으면 서버가 원단위로 떨어뜨리고 `unitKey: 'native'` 를 준다. */
  const isDv01 = (got?.unitKey ?? 'native') === 'dv01';
  /** 오른쪽 면의 자 — 손잡이가 고른 눈금. 일별과 누적이 **같은 자**다(축이
   *  하나라 두 자를 섞을 수가 없다): 20일 누적이 조 눈금이고 일별이 그 안에서
   *  작게 서는 것이 이 그림이 말하려는 비례다. */
  const fmt = useCallback(
    (v: number) => (isDv01 ? fmtEok(v / 1e6) : fmtJo(v)), [isDv01]);
  const unitWord = isDv01 ? '억원/bp' : '조';

  /** ★왼쪽 표와 히어로는 **언제나 조원**이다 — 손잡이와 무관하다.
   *
   *  서버가 행렬을 **금액 그대로** 낸다(`_cash_board`: 「행렬은 금액 질문이라 안
   *  바꾼다」). 까닭은 `ALL` 에서 DV01 환산이 바구니마다 따로 쌓여야 해서 PD 인수와
   *  같이 못 쓰기 때문이다. 그 사실을 모르고 `fmt` 를 그대로 쓰면 백만원을 1e6 으로
   *  또 나눠서 **표 전체가 0 이 된다** — 실측 2026-12-03, 원/bp · 3M 에서 열 열
   *  전부 `0` 이었다. 서버가 그 경계를 `unitNote` 한 줄로 이미 말하고 있고(ⓘ 에
   *  실린다), 화면은 자를 안 바꾸는 쪽으로 그 말을 지킨다. */
  const fmtAmt = useCallback((v: number) => fmtJo(v), []);
  const AMT_WORD = '조';

  /** 구간이 보는 창 — 자르는 자리는 **화면**이다(`span.ts` 머리). */
  const win = useMemo(() => {
    if (!got) return null;
    const n = got.series.dates.length;
    const bars = SPAN_BARS[span];
    const k = Math.max(0, n - (Number.isFinite(bars) ? bars : n));
    const cut = <T,>(xs: readonly T[] | null | undefined) => (xs ? xs.slice(k) : null);
    return {
      dates: got.series.dates.slice(k),
      daily: got.series.daily ? cut(got.series.daily.values) : null,
      label: got.series.daily?.label ?? '',
      /* 20일 누적은 **수준**이라 그대로 자른다 — 누적처럼 기준점을 빼지 않는다
         (빼면 「최근 20일에 얼마」가 「창 첫날부터 얼마」로 바뀐다). */
      cum20: cut(got.series.cum20?.values),
      extreme: cut(got.series.extreme),
    };
  }, [got, span]);

  /** 그림 위의 **입찰 눈금** — 서버가 현물 날짜축에 얹어 준 날들.
   *
   *  ★**너무 잦으면 접는다** [실측 2026-12-03]. 만기물이 「전체」면 여덟 만기물의
   *  입찰이 다 들어와서 1Y 창에 **180줄**이 섰고, 그림 위쪽이 회색 벽이 됐다 —
   *  눈금이 사실을 가리면 그것은 눈금이 아니다. 라벨도 뗐다: 「눈금 = 입찰」을
   *  범례가 이미 한 번 말하는데 줄마다 또 적으면 그 글자가 벽의 절반이다.
   *
   *  문턱은 **그 창에서 셋을 세어** 정한다 — 만기물로 가르면(「전체는 끈다」)
   *  3M 창의 전체 입찰 마흔 줄도 똑같이 벽이 되고, 1Y 창의 30년물 열두 줄은
   *  멀쩡한데 못 보게 된다. */
  const auctionIdx = useMemo(() => {
    if (!win || !got?.auctions?.length) return [];
    const at = new Map(win.dates.map((d, i) => [d, i]));
    return got.auctions
      .map((d) => at.get(d))
      .filter((i): i is number => i != null);
  }, [win, got]);
  const tickTooMany = auctionIdx.length > AUCTION_TICK_MAX;
  const markLines = useMemo(
    () => (tickTooMany ? [] : auctionIdx.map((i) => ({ index: i, tone: 'muted' as const }))),
    [auctionIdx, tickTooMany],
  );

  /** 축의 **절댓값 한계** — 음영 막대가 칸을 끝까지 채우려고 쓰는 좌표다.
   *
   *  화면에 수로 서지 않는다(`guards/screen-arithmetic` 의 그 분류). 자료의
   *  최대 절댓값이라 음영이 축을 **늘리지 않는다** — 이미 그만큼 서 있다. */
  const yabs = useMemo(() => {
    const xs: number[] = [];
    for (const v of win?.daily ?? []) if (v != null) xs.push(Math.abs(v));
    for (const v of win?.cum20 ?? []) if (v != null) xs.push(Math.abs(v));
    return xs.length ? Math.max(...xs) : 1;
  }, [win]);

  /** 그림의 선들 — **축 하나**다(조원). 차례가 곧 겹치는 차례다.
   *
   *  음영 → 막대 → 선. 음영을 **먼저** 세우는 까닭은 그것이 배경이기 때문이고,
   *  라이브러리는 나중에 더한 계열을 위에 그린다.
   *
   *  ★음영이 계열 **둘**인 까닭: 히스토그램은 0 에서 한쪽으로만 자라므로 칸을
   *  위아래로 채우려면 `+yabs` 짜리와 `−yabs` 짜리가 필요하다. 색은 둘 다
   *  「그 날이 상위냐 하위냐」를 따라야 하니, 한쪽은 부호를 뒤집어 읽는다. */
  const lines: TimeLine[] = useMemo(() => {
    if (!win?.daily) return [];
    const hot = win.extreme ?? [];
    const band = (sign: 1 | -1): TimeLine => ({
      id: `__band${sign > 0 ? 'up' : 'down'}`,
      values: win.dates.map((_d, i) => ((hot[i] ?? 0) === 0 ? null : sign * (hot[i] as number) * yabs)),
      kind: 'histogram' as const,
      color: (p: LwPalette) => p.dim('var(--sr-up)', BAND_DIM),
      colorAt: (v: number, p: LwPalette) =>
        p.dim(v * sign > 0 ? 'var(--sr-up)' : 'var(--sr-down)', BAND_DIM),
      beacon: false,
      format: fmt,
    });
    const bars: TimeLine = {
      id: 'daily',
      values: win.daily,
      kind: 'histogram' as const,
      color: (p: LwPalette) => p.up,
      /* 부호가 색을 정한다 — 순매수 빨강 · 순매도 파랑(앱 전체 문법). */
      colorAt: (v: number, p: LwPalette) => (v >= 0 ? p.up : p.down),
      beacon: false,
      format: fmt,
    };
    const out = [band(1), band(-1), bars];
    if (!win.cum20) return out;
    return [...out, {
      id: 'cum20',
      values: win.cum20,
      /* 누적선은 **잉크**다 — 부호색을 주면 막대와 같은 층으로 읽힌다. */
      color: (p: LwPalette) => p.fg,
      width: 2 as const,
      /* 커서 구슬은 **이 선 하나**다(캐논: 주선 하나만). */
      beacon: true,
      format: fmt,
    }];
  }, [win, yabs, fmt]);

  if (down) {
    return <ErrorState what="투자자별 수급" onRetry={() => load()} retrying={busy}
      detail={`${ROUTE_MISSING_DETAIL} 이 화면은 SQL 두 원천을 바로 읽어요.`} />;
  }
  if (err) {
    return <ErrorState what="투자자별 수급" detail={err} onRetry={() => load()} retrying={busy} />;
  }
  if (!got || !got.matrix) return <LoadingState what="투자자별 수급" />;

  const matrix = got.matrix;
  const lineRows = foldedLines(matrix);
  const picked = got.series.daily?.key ?? null;
  const pdPctShown = got.pd ? Math.round(got.pd.share * 100) : null;
  const spanWord = span === 'ALL' ? '전체 구간' : span;

  /** 고른 만기물의 직전 입찰. 「전체」면 가장 최근 입찰 하나를 든다.
   *  `LONG` 은 셋 중 **가장 최근**인 것을 고른다 — 더하지 않고 고르기만 한다. */
  const lastAuction: IssuanceUnit | null = (() => {
    if (!iss) return null;
    if (tenor === 'ALL') return iss.latest;
    if (tenor === 'LONG') {
      const three = iss.tenors
        .filter((t) => ['20Y', '30Y', '50Y'].includes(t.key))
        .map((t) => t.last)
        .filter((u): u is IssuanceUnit => u != null)
        .sort((a, b) => (a.date < b.date ? 1 : -1));
      return three[0] ?? null;
    }
    return iss.tenors.find((t) => t.key === tenor)?.last ?? null;
  })();

  /* ── 히어로가 말하는 셋 — **고르기만 한다** ───────────────────────────────
   *
   * 셋 다 합계 줄과 칸의 백분위에서 **집어 오는** 것이고 더하지 않는다(§16).
   * 합계 줄은 서버가 `ALL` 바구니와 같은 수로 낸다(`test_flow` 가 맞댄다). */
  const totals = matrix.cols
    .map((c) => ({ key: c.key, label: c.label, v: matrix.total.cols[c.key] ?? 0 }))
    .sort((a, b) => b.v - a.v);
  const buyers = totals.filter((t) => t.v > 0).slice(0, 2);
  const seller = totals[totals.length - 1] ?? null;
  /** 가장 **드문** 칸 — `|백분위 − 50|` 이 가장 큰 칸. 합계 줄은 빼고 본다
   *  (그 줄은 만기물이 아니라 전체라, 「어느 만기물이 유별났나」의 답이 아니다). */
  const odd = lineRows
    .filter((l) => l.key !== '__total')
    .flatMap((l) => matrix.cols.map((c) => ({
      row: l.label, col: c.label,
      v: l.cols[c.key] ?? 0,
      pct: l.pct?.[c.key]?.v ?? null,
      /** 그 칸의 역사 — 히어로도 **무엇에 견준 수인지** 적는다 [조건 첫째]. */
      from: l.pct?.[c.key]?.from ?? null,
      rank: l.pct?.[c.key]?.rank ?? null,
    })))
    .filter((x): x is typeof x & { pct: number } => x.pct != null)
    .sort((a, b) => Math.abs(b.pct - 50) - Math.abs(a.pct - 50))[0] ?? null;

  /** 긴 설명 **전부**가 이 한 줄이다 [지시: 「ⓘ 자료 설명」 툴팁 하나].
   *
   *  서버가 쥔 문장들을 이어 붙인다(§16 — 화면이 기준을 지어내지 않는다).
   *  원천 결측일은 `check.breaks` 가 지목한 날이다. */
  const explain = [
    got.basis,
    got.excluded.length > 0
      ? `뺀 것 · ${got.excluded.map((e) => e.label).join(' · ')}.`
      : '',
    got.unitNote ?? '',
    matrix.check.say,
    matrix.check.breaks.length > 0
      ? `원천이 안 닫히는 날 ${matrix.check.breaks.length}일 · ${matrix.check.breaks.map((b) => b.date).join(' · ')}.`
      : '',
    matrix.pending > 0
      ? `입찰 ${matrix.pending}건은 현물 자료가 그 날에 아직 안 닿아 발행 열에 못 얹었어요.`
      : '',
    '칸 색은 그 칸의 구간 합이 같은 길이 창을 전체 기간에서 굴린 분포의 몇 번째인지예요. 50 이 평소, 빨강이 많이 산 쪽, 파랑이 많이 판 쪽이에요. 창을 직전 1년으로 자르지 않는 이유는 길이가 같은 창들이 하루씩 밀린 것이라 서로 겹치기 때문이에요. 자르면 표의 네 칸 중 하나가 0 이나 100 에 붙어 색이 뜻을 잃어요(실측 2026-12-03). 칸마다 역사의 길이가 달라서(2년물은 2021년, 50년물은 2020년에 처음 섰어요) 칸에 손을 올리면 그 칸이 언제부터 몇 영업일인지 적어 드려요. ▲ 는 그 기간 내 최고, ▼ 는 최저예요. 진짜 기록이라 색 말고 글리프로도 적어요. 제 역사가 250영업일이 안 되는 칸은 수 대신 \'표본 부족\'이라고 적어요. 구간 \'전체\'에서는 비교할 창이 하나뿐이라 색이 없어요.',
  ].filter(Boolean).join(' ');

  return (
    <VStack gap={1} width="100%" flexGrow={1} minHeight={0}>
      {/* ── ① 손잡이 한 줄 ───────────────────────────────────────────────── */}
      <HStack gap={2} alignItems="flex-end" flexWrap="wrap" width="100%">
        {/* 폭은 감싸는 `Box` 가 준다(얼라인 7) — 상자 없이 행에 바로 놓으면
            그 칸만 자기 내용 폭이 되어 형제와 어긋난다. */}
        <Box width={250}>
          <Segmented label="기간" value={span} onChange={setSpan} options={SPAN_OPTIONS} fill />
        </Box>
        <Box width={160}>
          <Segmented
            label="단위"
            value={unit}
            onChange={setUnit}
            options={[
              { value: 'native' as FlowUnit, label: '조원' },
              { value: 'dv01' as FlowUnit, label: '원/bp' },
            ]}
            fill
          />
        </Box>
        {/* ★일곱 칸 × 78. 476(68/칸)에서는 **「20년+」가 「20년」/「+」로 접혔다**
            (실측 2026-12-03, 1920×911) — 낱말 중간 줄바꿈 금지를 그대로 밟은
            자리다. 알약 한 칸은 좌우 16px 씩이라 글자가 들어갈 자리는 폭−32 이고,
            14/600 의 「20년+」가 44px 이라 76 이 바닥이다. 2px 을 더 둔다. */}
        <Box width={546}>
          <Segmented
            label="만기"
            value={tenor}
            onChange={(t) => { setTenor(t); setDaily(null); }}
            options={TENOR_OPTIONS}
            fill
          />
        </Box>
        <PdDropdown on={pdOn} pct={pdPct} setOn={setPdOn} setPct={setPdPct}
          shownPct={pdPctShown} />
      </HStack>

      {/* ── ② 조건 줄 + 설명 툴팁 하나 ────────────────────────────────────── */}
      <HStack className="sr-rv-bar" gap={2} flexWrap="wrap" alignItems="baseline" width="100%">
        {got.asof.cash ? <Cond k="기준" v={`${got.asof.cash} 현물수급`} strong /> : null}
        <Cond k="구간" v={`${matrix.from ?? ''} ~ ${matrix.to ?? ''}`} />
        <Cond k="표본" v={`${got.days.toLocaleString('ko-KR')}일`} />
        <Cond k="만기" v={TENOR_LABEL[tenor] ?? tenor} strong />
        {got.pd && pdPctShown != null
          ? <Cond k="PD 인수" v={`금융투자 ${pdPctShown}% · 은행 ${100 - pdPctShown}%`} strong />
          : null}
        <ThHelp label="ⓘ 자료 설명" help={explain} />
      </HStack>

      {/* ── ③ 히어로 ─────────────────────────────────────────────────────── */}
      <VStack className="sr-card" width="100%" flexShrink={0}>
        <VStack gap={0} paddingX={2} paddingY={1} width="100%">
          {/* ★이 카드에는 제목 줄이 없다 — 「이번 … 가장 많이 산 쪽」이 제목
              노릇을 하므로 도움 단추를 그 줄의 오른끝에 둔다. */}
          <HStack gap={1} alignItems="center" width="100%" minWidth={0}>
            <Text as="span" font="legal" color="fgMuted">
              이번 {spanWord} 가장 많이 산 쪽
            </Text>
            <HStack gap={1} alignItems="center" style={{ marginInlineStart: 'auto' }}>
              <CardHelp id="flow.hero" title="가장 많이 산 쪽" />
            </HStack>
          </HStack>
          <Text as="p" font="title3">
            {buyers.length > 0
              ? buyers.map((b) => `${b.label} ${fmtAmt(b.v)}${AMT_WORD}`).join(' · ')
              : '이 구간에 순매수인 주체가 없어요'}
          </Text>
          <Text as="p" font="legal" color="fgMuted">
            {odd
              /* 조사는 **한 곳에서만** 정한다(`lib/josa`) — 주체 이름이 자료에서
                 오므로 받침을 손으로 맞출 수 없다(`guards/josa`). */
              /* ★백분위를 **그대로** 적는다 — 「상위 6%」로 바꾸면 100 에서 뺀 수가
                 화면에 서고, 그것은 산술이 화면으로 올라온 것이다(§16). 그리고
                 툴팁·행렬·지금 자리가 전부 「백분위」로 말하므로, 히어로만 다른
                 낱말을 쓰면 두 자가 서는 것처럼 읽힌다. */
              /* ★히어로도 **무엇에 견준 수인지** 적는다 [조건 첫째]. 칸마다
                 역사가 다르므로 「100 백분위」만으로는 열 해 기록인지 두 해
                 기록인지 알 수 없다. 기록이면 낱말로도 말한다 [조건 둘째]. */
              ? `${odd.col}${eun(odd.col)} ${odd.row} ${fmtAmt(odd.v)}${AMT_WORD}로 `
                + `전체 기간 대비 ${Math.round(odd.pct)} 백분위 자리`
                + (odd.from ? ` (${odd.from}부터)` : '')
                + (odd.rank === 'hi' ? ' · 기간 내 최고'
                  : odd.rank === 'lo' ? ' · 기간 내 최저' : '')
              : '구간이 \'전체\'라 백분위를 못 구해요'}
            {seller && seller.v < 0 ? ` · 가장 많이 판 쪽은 ${seller.label} ${fmtAmt(seller.v)}${AMT_WORD}` : ''}
          </Text>
        </VStack>
      </VStack>

      {/* ── ④ 두 칸 — 목업의 `1.1fr : 1fr` ──────────────────────────────── */}
      <HStack gap={2} alignItems="stretch" width="100%" flexGrow={1} minHeight={0}>
        {/* 왼쪽: 만기물 × 주체 */}
        <VStack className="sr-card" flexBasis={0} flexGrow={1.1} flexShrink={1}
          minWidth={0} minHeight={0}>
          <VStack paddingX={2} paddingTop={1.5} paddingBottom={0.5} gap={0.25} width="100%">
            <HStack gap={1} alignItems="baseline" justifyContent="space-between" width="100%">
              <Text as="h3" font="label1">만기물 × 주체 순매수</Text>
              <CardHelp id="flow.matrix" title="만기물 × 주체 순매수" />
              {/* ★자의 이름을 **카드에** 적는다 [OWNER 2026-12-03, 조건 첫째] —
                  툴팁에만 두면 「무엇에 견준 수인가」가 묻힌다. 글리프 뜻풀이도
                  여기 선다 [조건 둘째]: 기록을 색으로만 말하지 않는다는 약속은
                  글리프가 **무엇인지 화면에 적혀 있을 때**만 지켜진다. */}
              <Text as="span" font="legal" color="fgMuted">
                조원 · {spanWord} · 칸 색 = 전체 기간 대비 백분위 · ▲▼ = 기간 내 최고·최저
              </Text>
            </HStack>
          </VStack>
          <Box flexGrow={1} minHeight={0} paddingBottom={0.5}>
            <FlowDemoMatrix
              matrix={matrix}
              tenor={tenor}
              picked={picked}
              onPick={(t, subject) => { setTenor(t); setDaily(subject); }}
              unitWord={AMT_WORD}
              fmt={fmtAmt}
            />
          </Box>
          {/* 카드의 **각주 한 줄** — 직전 입찰. */}
          <Box paddingX={2} paddingBottom={1} flexShrink={0}>
            <AuctionLine unit={lastAuction} />
          </Box>
        </VStack>

        {/* 오른쪽: 지금 자리 + 고른 칸 */}
        <VStack className="sr-card" flexBasis={0} flexGrow={1} flexShrink={1}
          minWidth={0} minHeight={0}>
          <VStack paddingX={2} paddingTop={1.5} paddingBottom={0.5} gap={0.25} width="100%">
            <HStack gap={1} alignItems="baseline" justifyContent="space-between" width="100%">
              <Text as="h3" font="label1">주체별 지금 자리</Text>
              <CardHelp id="flow.seat" title="주체별 지금 자리" />
              <ThHelp
                label="20일 누적 · 52주 범위"
                help="주체마다 최근 20일 누적 순매수가 그 주체의 52주 최저↔최고 사이 어디인지예요. 띠가 범위이고 표식이 지금, 오른쪽 수가 범위의 몇 % 자리인지예요. 수준(얼마 들고 있나)이 아니라 사는 속도예요."
              />
            </HStack>
          </VStack>
          <Box paddingX={2} paddingBottom={1} flexShrink={0}>
            <FlowDemoRange rows={got.sub} fmt={fmt} unitWord={unitWord} picked={picked} />
          </Box>

          <VStack paddingX={2} paddingBottom={1} gap={0.5} flexGrow={1} minHeight={0}
            width="100%">
            <HStack gap={1} alignItems="baseline" justifyContent="space-between" width="100%">
              {/* ★단위를 **제목이 진다**. 축에 눈금 수만 서고 자가 없으면 읽는
                  사람이 조인지 억원/bp 인지 못 가른다 — 이 그림만 손잡이의 눈금을
                  따라가므로(왼쪽 표는 늘 조원이다) 더 그렇다. */}
              <Text as="h3" font="label1">
                {TENOR_LABEL[tenor] ?? tenor} · {win?.label ?? ''} ({isDv01 ? unitWord : '조원'})
              </Text>
              <CardHelp id="flow.series" title="만기별 흐름" />
              <Text as="span" font="legal" color="fgMuted">
                막대 = 일별 · 선 = 20일 누적 · 음영 = 1년 상·하위 10% ·{' '}
                {tickTooMany
                  ? `입찰 ${auctionIdx.length}건은 너무 잦아 눈금을 접었어요`
                  : `눈금 = 입찰 ${auctionIdx.length}건`}
              </Text>
            </HStack>
            <Box className="sr-plot" flexGrow={1} flexBasis={0} minHeight={140}>
              <TimeChart
                dates={win?.dates ?? []}
                lines={lines}
                precision={0}
                priceLines={[{ value: 0, color: (p) => p.line }]}
                markLines={markLines}
                hoverLabel={(i) => {
                  const d = win?.dates[i] ?? '';
                  const dv = win?.daily?.[i];
                  const cv = win?.cum20?.[i];
                  const hot = win?.extreme?.[i] ?? 0;
                  return `${d} · 일별 ${dv == null ? '—' : fmt(dv)}${unitWord}`
                    + ` · 20일 누적 ${cv == null ? '—' : fmt(cv)}${unitWord}`
                    + (hot === 1 ? ' · 1년 상위 10%' : hot === -1 ? ' · 1년 하위 10%' : '');
                }}
                accessibilityLabel={`${TENOR_LABEL[tenor] ?? tenor} ${win?.label ?? ''} `
                  + '일별 순매수 막대와 20일 누적 선'}
              />
            </Box>
          </VStack>
        </VStack>
      </HStack>
    </VStack>
  );
}
