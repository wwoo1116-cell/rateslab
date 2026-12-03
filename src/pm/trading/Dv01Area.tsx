'use client';

/* 슬리브 **DV01 겹친면** — 두 모드가 같이 쓴다 [지시 2026-12-03 #5].
 *
 * ## 왜 위험 몫을 버렸나
 *
 * 종전 판은 `weights`(위험 몫)를 쌓았다. 그런데 이 북은 **사전 변동성 동일**로
 * 섞이므로 몫이 구성상 1/3 씩이고, 그림은 **움직이지 않는 띠 셋**이었다 — 아무
 * 사실도 안 나르는 그림이다. 움직이는 것은 몫이 아니라 **크기**다: 같은 위험을
 * 지려면 잔잔한 슬리브에 DV01 을 더 얹어야 하고, 그 「더」가 날마다 바뀐다.
 *
 * 그래서 세로축이 **억원/bp** 다(이 리포의 DV01 자 — `flow/FlowTable.ts::unitWord`).
 * 몫 자체는 **툴팁**에 남는다(`weights` 가 적재물에 남은 이유가 그것이다).
 *
 * ★몫이 1/3 이라는 **축 밑 한 줄은 상수가 아니라 프롭**이다 — 백테스트에서는
 *  참이고 시뮬에서는 거짓이다(`AXIS_NOTE` 머리의 실측). 한 면에서 참인 문장을
 *  공용 부품에 박으면 다른 면이 그 문장으로 자기를 반박한다.
 *
 * ## 색 — **슬리브마다 제 색** [지시 2026-12-03 개정 3판]
 *
 * 2판은 중립 회색 농도 셋이었다(그때의 지시). 오너가 그 지시를 **거뒀다**:
 * 슬리브는 색으로 구별된다. 색은 `SLEEVE_TOKEN` 한 곳에서 오고 슬리브가 서는
 * 모든 자리가 그것을 쓴다 — 선·띠·범례·표 줄의 점. 두 벌이 되면 같은 슬리브가
 * 화면마다 다른 색이 된다.
 */

import { useMemo } from 'react';

import { Box, HStack, VStack } from '@coinbase/cds-web/layout';
import { Text } from '@coinbase/cds-web/typography';

import { BOOK_INK, eok, eokAbs, eokTick, niceTicks } from './fmt';
import { sumAt } from './num';

export const KEY_LABEL: Record<string, string> = {
  rv: 'RV', mr: 'MR', momentum: 'Momentum',
};

/** 슬리브 **신원색** — 이 리포에 **이미 있는 계열 팔레트**에서 고른다.
 *
 *  `direction.css` 의 「계열 구분색 넷」(`--sr-flow-1..4`, Morgan Stanley 차트
 *  팔레트 · 2026-10-19 · 라이트/다크 ΔE 검증됨)이 그 팔레트다. 새 hex 를 안
 *  들인 까닭이 그것이고, CLAUDE.md 규칙 3(「hex 는 `direction.css` 에만」)을
 *  건드릴 일도 없다.
 *
 *  ★**`--sr-flow-1`(네이비)을 건너뛴다.** 이 화면은 같은 카드 안에서 폭포와
 *   시나리오 막대를 **부호색**(양수 빨강 `--sr-up` · 음수 파랑 `--sr-down`)으로
 *   칠한다 [지시 #A3]. 거기에 파란 슬리브가 서면 「파랑 = 손실」과 「파랑 =
 *   RV」가 한 화면에서 싸운다. 그래서 무채색 아닌 셋을 고르면 제이드·바이올렛
 *   둘뿐이라, 셋째로 `--sr-ref-cd`(앰버)를 빌린다 — 기준색을 빌리지 말라는
 *   `direction.css` 의 경고는 「한 화면에 기준선과 계열이 같이 설 때」의 말이고
 *   이 화면에는 **기준선이 하나도 없다**(CD·정책금리·롤·선물 전부 없다).
 *   ⚠이 화면에 기준선을 들이는 날 이 선택을 다시 본다.
 *
 *  대비: 앰버 4.72 · 바이올렛 7.4 · 제이드 5.3 (흰 바탕, WCAG 1.4.11 의 3:1 위). */
export const SLEEVE_TOKEN: Record<string, string> = {
  rv: 'var(--sr-ref-cd)',
  mr: 'var(--sr-flow-3)',
  momentum: 'var(--sr-flow-2)',
};
/** 키가 셋이 아닐 때 이어 가는 사다리 — 남은 계열색부터. */
const INK_LADDER = [
  'var(--sr-flow-1)', 'var(--sr-flow-4)', 'var(--sr-ref-policy)', 'var(--sr-ref-roll)',
];

export const inkFor = (key: string, i: number) =>
  SLEEVE_TOKEN[key] ?? INK_LADDER[i % INK_LADDER.length]!;

/** 슬리브 신원색 **점** — 색이 유일한 단서가 되지 않게 늘 이름 옆에 선다
 *  (WCAG 2.2 §1.4.1). 표 줄과 막대 줄이 같이 쓴다. */
export function SleeveDot({ k, i }: { k: string; i: number }) {
  return (
    <Box width={8} height={8} borderRadius={100} flexShrink={0}
      style={{ background: inkFor(k, i) }} />
  );
}

/** 축 밑 한 줄 — **지시가 글자까지 못 박았다** [2026-12-03].
 *
 *  ★**받는 쪽이 켠다**(`note` 프롭). 백테스트에서는 참이다 — 재배분일마다 위험
 *   몫이 정확히 1/3 이라는 것이 실측됐다. 시뮬에서는 **거짓이다**: 같은 적재물의
 *   주간 몫이 rv 0.142/mr 0.071/momentum 0.787 에서 출발해 14주째에 momentum
 *   0.998 로 붙는다. 그 그림 옆에 「1/3씩 동일」을 적으면 화면이 화면을 반박한다
 *   [코디네이터 정정 2026-12-03]. 그래서 이 글자는 상수가 아니라 **프롭**이다 —
 *   면마다 참인지 다르다. */
export const AXIS_NOTE = '위험 비중은 매주 1/3씩 동일';

/* ★시뮬 판 문구(`AXIS_NOTE_SIM`)는 **없어졌다** [2026-12-03 저녁].
 *
 * 그 줄은 「축 밑」에 서는 글이었고, 시뮬의 그 그림이 누적 손익 선으로 갈려
 * 축 밑에 둘 자리가 없다. 같은 사실은 두 자리로 옮겼다 — 메타 줄의
 * 「위험 몫 1/3씩」과 결과 카드 제목의 뜻풀이(`SimulationView::VOL_FROZEN_NOTE`).
 * 안 쓰는 상수를 남겨 두면 다음 사람이 그것을 어디든 붙인다. */

/** DV01 의 자 — 이 리포의 DV01 단위는 **억원/bp**(`flow/FlowTable::unitWord`).
 *
 *  ★다만 **1억 아래는 만원/bp 로 적는다**. 실물 적재물의 북 DV01 이 하루
 *   900만원/bp 대라(실측 2026-12-03: 세 슬리브 합 최대 0.0878억), 억으로 적으면
 *   축이 「0.09억원/bp」가 되어 유효숫자가 **한 자**다 — 눈금이 아니라 반올림을
 *   읽게 된다. 경계는 1억 하나뿐이라 두 자가 한 화면에 섞일 일이 없다(축 천장이
 *   단위를 정하고 툴팁이 그것을 따라간다). */
export const dv01Text = (v: number) =>
  (Math.abs(v) >= 1e8
    ? `${eokAbs(v)}원/bp`
    : `${Math.round(Math.abs(v) / 1e4).toLocaleString('en-US')}만원/bp`);

/** 그릴 수 없을 때의 **한 줄의 말** — 깨진 그림 대신.
 *  없는 수를 0 으로 깔면 「그 주에 아무것도 안 들었다」가 되는데 그건 다른 말이다. */
export function AreaNote({ title, detail }: { title: string; detail: string }) {
  return (
    <VStack gap={0.25} paddingX={2} paddingBottom={1.5} width="100%"
      minHeight={0} flexGrow={1} justifyContent="center">
      <Text font="label2" as="p">{title}</Text>
      <Text font="legal" as="p" color="fgMuted">{detail}</Text>
    </VStack>
  );
}

/** 총위험 배율 선의 **잉크** — 띠보다 짙은 한 겹. 방식 C 에서만 선다. */
const SCALE_INK = 'var(--color-fg)';

/* ★**높이를 안 잰다**(`useFillHeight` 를 안 쓴다). 이 그림의 칸은 전부 백분율
   (`.sr-fb-col` 이 `top:0;bottom:0`, 띠가 `%` 높이)이라 CSS 만으로 남는 높이를
   먹는다 — 픽셀 숫자를 요구하는 것은 캔버스 차트(`TimeChart`)지 이쪽이 아니다.
   재서 돌려 넣었더니 상자가 제 측정값을 높이로 받아 **축 글자 줄과 범례가 카드
   밖으로 밀렸다**(실측 2026-12-03 · 1920×911). 안 재면 그 되먹임이 없다. */
export function Dv01Area({
  keys, dv01, weights, riskScale, labelAt, axisLeft, axisRight, note, trailing,
}: {
  keys: readonly string[];
  dv01: Record<string, number[]>;
  /** 툴팁이 **위험 몫도 같이** 보여 준다 [지시] — `weights` 가 남은 이유가 이것이다. */
  weights: Record<string, number[]>;
  /** 방식/조합 C 만. `null` 이면 선을 안 그린다. */
  riskScale: number[] | null;
  /** i 칸의 머리글 — 날짜·주차처럼 모드마다 다른 말. */
  labelAt: (i: number) => string;
  axisLeft: string;
  axisRight: string;
  /** 축 밑 한 줄 — 그 면에서 **참일 때만** 준다(`AXIS_NOTE` 머리의 그 근거). */
  note?: string;
  trailing?: React.ReactNode;
}) {
  /* 길이가 어긋나면 **짧은 쪽까지만** 그린다(지어내지 않는다). */
  const cols = useMemo(() => {
    const lens = keys.map((k) => dv01[k]?.length ?? 0);
    const n = lens.length === 0 ? 0 : Math.min(...lens);
    return Array.from({ length: Math.max(0, n) }, (_, i) => {
      let acc = 0;
      const segs = keys.map((k, j) => {
        const v = Math.max(0, dv01[k]![i]!);
        const from = acc;
        acc += v;
        return { key: k, from, to: acc, v, w: weights[k]?.[i] ?? null, ink: inkFor(k, j) };
      });
      return { i, segs, sum: acc };
    });
  }, [keys, dv01, weights]);

  /** 세로 눈금의 천장 — **모든 칸의 합 중 최대**. 0 이면 1 로 둬서 0 나눗셈을 막는다. */
  const top = useMemo(() => Math.max(1, ...cols.map((c) => c.sum)), [cols]);
  /** 배율 선의 천장 — 1배가 늘 눈에 들도록 1 을 바닥으로 깐다. */
  const rsTop = useMemo(
    () => (riskScale ? Math.max(1, ...riskScale.slice(0, cols.length)) : 1),
    [riskScale, cols.length]);

  if (cols.length === 0) {
    return (
      <AreaNote
        title="DV01 경로가 이 칸에는 아직 없어요."
        detail="그릴 수 없는 것을 0 으로 깔면 「그날 아무것도 안 들었다」가 되는데 그건 다른 말이에요." />
    );
  }

  const n = cols.length;
  const line = riskScale
    ? cols.map((c) => `${c.i + 0.5},${100 - (riskScale[c.i] ?? 0) / rsTop * 100}`).join(' ')
    : null;

  return (
    <VStack gap={0.5} paddingX={2} paddingBottom={1.5} width="100%"
      minWidth={0} minHeight={0} flexGrow={1}>
      <HStack gap={0.5} width="100%" minWidth={0} minHeight={0} flexGrow={1}
        alignItems="stretch">
        {/* 세로축 — 축 이름은 그림 **밖**이다(겹침 금지). 폭 84 는 「1.23억원/bp」
            를 담는 실측값이다. */}
        <VStack width={84} flexShrink={0} justifyContent="space-between">
          <Text font="legal" as="span" color="fgMuted" noWrap>{dv01Text(top)}</Text>
          <Text font="legal" as="span" color="fgMuted" noWrap>DV01</Text>
          <Text font="legal" as="span" color="fgMuted" noWrap>0</Text>
        </VStack>
        <Box className="sr-fb-area" width="100%" minWidth={0}
          minHeight={80} flexGrow={1}>
          {cols.map((c) => (
            <div key={c.i} className="sr-fb-col"
              /* `+ 1px` 은 장식이 아니다 — 744칸에서 백분율 폭이 장치 픽셀로
                 내려가며 반올림돼 **칸 사이에 흰 실금**이 줄줄이 섰다(실측
                 2026-12-03 · 1920×911). 1px 겹쳐 덮는다; 상자가 `overflow:
                 hidden` 이라 마지막 칸이 밖으로 안 샌다. */
              style={{ left: `${(c.i / n) * 100}%`,
                       width: `calc(${100 / n}% + 1px)` }}
              title={`${labelAt(c.i)}\nDV01 합 ${dv01Text(c.sum)}\n`
                + c.segs.map((s) => `${KEY_LABEL[s.key] ?? s.key} ${dv01Text(s.v)}`
                  /* 소수 한 자리 — 몫이 0.001 까지 쏠리는 경로가 있고(시뮬 14주째
                     momentum 0.998), 0 자리로 적으면 그 셋이 전부 「0%」가 된다. */
                  + (s.w === null ? '' : ` · 위험 몫 ${(s.w * 100).toFixed(1)}%`))
                  .join('\n')}>
              {c.segs.map((s) => (
                <div key={s.key} className="sr-fb-seg" style={{
                  bottom: `${(s.from / top) * 100}%`,
                  height: `${((s.to - s.from) / top) * 100}%`,
                  background: s.ink,
                }} />
              ))}
            </div>
          ))}
          {/* 총위험 배율 — **선 하나**(지시). `viewBox` 를 칸 수로 두고 늘려
              그리므로 점 좌표를 픽셀로 안 재도 된다. 선 굵기만 안 늘어나게
              `vectorEffect` 를 건다. */}
          {line ? (
            <svg viewBox={`0 0 ${n} 100`} preserveAspectRatio="none" aria-hidden
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
              <polyline points={line} fill="none" stroke={SCALE_INK} strokeWidth={1.5}
                vectorEffect="non-scaling-stroke" />
            </svg>
          ) : null}
        </Box>
      </HStack>

      {/* 가로축 — 왼쪽 빈 상자가 세로축 열(84)을 비낀다. */}
      <HStack gap={0.5} width="100%" minWidth={0}>
        <Box width={84} flexShrink={0} />
        <HStack width="100%" minWidth={0} flexGrow={1} justifyContent="space-between">
          <Text font="legal" as="span" color="fgMuted" noWrap>{axisLeft}</Text>
          <Text font="legal" as="span" color="fgMuted" noWrap>{axisRight}</Text>
        </HStack>
      </HStack>

      <HStack gap={1.5} flexWrap="wrap" alignItems="center">
        {keys.map((k, j) => (
          <HStack key={k} gap={0.5} alignItems="center">
            <SleeveDot k={k} i={j} />
            <Text font="legal" as="span" color="fgMuted" noWrap>
              {KEY_LABEL[k] ?? k}
            </Text>
          </HStack>
        ))}
        {riskScale ? (
          <HStack gap={0.5} alignItems="center">
            <Box width={12} height={2} style={{ background: SCALE_INK }} />
            <Text font="legal" as="span" color="fgMuted" noWrap>
              {`총위험 배율 (0~${rsTop.toFixed(1)}배)`}
            </Text>
          </HStack>
        ) : null}
        {/* 그림에서 사라진 사실을 **글자로** 남긴다 — 그 면에서 참일 때만. */}
        {note ? (
          <Text font="legal" as="span" color="fgMuted" noWrap>{note}</Text>
        ) : null}
        <Box flexGrow={1} />
        {trailing}
      </HStack>
    </VStack>
  );
}

/* ── 경로 위 **누적 손익** [2026-12-03 저녁 · 지시] ─────────────────────────
 *
 * 종전 이 자리에는 DV01 겹친면이 섰다. 그 그림이 나르는 사실은 「같은 위험을
 * 지려고 얼마를 얹나」였는데, 실물 적재물에서 **모멘텀 띠가 1px** 이고
 * (36,002원/bp 대 RV 1,598,786원/bp · 천장 275만원/bp) 범례는 띠 셋을 광고했다
 * [코디네이터 실측 2026-12-03]. 쌓은 막대는 크기가 두 자릿수 갈리면 작은 띠를
 * 못 보여 준다 — 선은 보여 준다(어느 높이에 있든 1.5px 이다).
 *
 * 그래서 이 카드는 **슬리브마다 누적 손익 선 하나 + 결합 북**이다. 색은 위
 * `SLEEVE_TOKEN` 그대로이고(한 슬리브는 화면 어디서나 같은 색), 북만 짙은 잉크다.
 */

/** 스톱 선의 잉크 — 점선이다. 실선으로 두면 다섯째 계열로 읽힌다. */
const STOP_INK = 'var(--color-fg)';

export function CumPnlArea({
  keys, cum, labelAt, axisLeft, axisRight, stopAt, stopDate, trailing,
}: {
  keys: readonly string[];
  /** `cum[키][i]` — i 번째 마디까지의 **누적 손익**(원). */
  cum: Record<string, number[]>;
  labelAt: (i: number) => string;
  axisLeft: string;
  axisRight: string;
  /** 스톱이 걸린 마디. 안 걸렸으면 `null`. */
  stopAt: number | null;
  stopDate: string | null;
  trailing?: React.ReactNode;
}) {
  /* 결합 북은 **슬리브의 합**이다.
   *
   * 적재물에 북 계열을 따로 싣지 않은 까닭: 굽는 쪽이 「슬리브 누적의 끝 =
   * 북 손익」을 `assert` 로 잰다(같은 곱셈에서 나온 수다). 그러니 여기서 더한
   * 선의 마지막 점은 표의 손익과 **원 단위로** 같고, 칸을 하나 더 실어 두면
   * 같은 사실이 두 자리에 살게 된다.
   *
   * 길이가 어긋나면 **짧은 쪽까지만** 그린다(지어내지 않는다 — 위 `Dv01Area`
   * 와 같은 규율). */
  const { n, book } = useMemo(() => {
    const len = Math.min(...keys.map((k) => cum[k]?.length ?? 0));
    return {
      n: Math.max(0, len),
      book: Array.from({ length: Math.max(0, len) }, (_, i) => sumAt(keys, cum, i)),
    };
  }, [keys, cum]);

  /** 세로 눈금 — **0 을 늘 담는다**(손익 축에서 0 이 제일 중요한 한 칸이다). */
  const grid = useMemo(() => {
    let lo = 0;
    let hi = 0;
    for (let i = 0; i < n; i += 1) {
      for (const v of [book[i]!, ...keys.map((k) => cum[k]![i]!)]) {
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
    }
    return niceTicks(lo, hi, 4);
  }, [keys, cum, book, n]);

  if (n < 2) {
    return (
      <AreaNote
        title="누적 손익 경로가 이 칸에는 아직 없어요."
        detail="마디가 둘은 돼야 선이 돼요 — 점 하나를 선이라 그리면 「안 움직였다」로 읽히는데 그건 다른 말이에요." />
    );
  }

  const lo = grid[0] ?? 0;
  const hi = grid[grid.length - 1] ?? 1;
  const span = hi - lo || 1;
  /** 세로 자리(%) — 위가 0 이다(CSS 와 SVG 가 같은 방향). */
  const y = (v: number) => ((hi - v) / span) * 100;
  const x = (i: number) => (i / (n - 1)) * 100;
  const line = (vals: number[]) =>
    Array.from({ length: n }, (_, i) => `${i},${y(vals[i]!)}`).join(' ');

  return (
    <VStack gap={0.5} paddingX={2} paddingBottom={1.5} width="100%"
      minWidth={0} minHeight={0} flexGrow={1}>
      <HStack gap={0.5} width="100%" minWidth={0} minHeight={0} flexGrow={1}
        alignItems="stretch">
        {/* 세로축 — 눈금 글자를 **격자선 자리에** 둔다. 양 끝만 안으로 당겨
            상자 밖으로 안 나가게 한다(`ScenarioBars` 가로축과 같은 수법).
            폭 84 는 「−12.34억」을 담는 실측값이고 옆 카드와 같은 수다. */}
        <Box width={84} flexShrink={0} className="sr-plot" minHeight={80}>
          {grid.map((g, i) => (
            <span key={g} style={{
              position: 'absolute', right: 0, top: `${y(g)}%`,
              transform: i === grid.length - 1 ? 'none'
                : i === 0 ? 'translateY(-100%)' : 'translateY(-50%)',
              fontSize: 13, color: 'var(--color-fgMuted)',
              fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap',
            }}>
              {eokTick(g)}
            </span>
          ))}
        </Box>
        <Box className="sr-fb-area" width="100%" minWidth={0}
          minHeight={80} flexGrow={1}>
          {/* 격자 — 둥근 눈금 자리마다. 0 만 짙다. */}
          {grid.map((g) => (
            <div key={g} style={{
              position: 'absolute', left: 0, right: 0, top: `${y(g)}%`,
              borderTop: g === 0
                ? '1px solid var(--color-fgMuted)' : '1px solid var(--color-bgLine)',
            }} />
          ))}
          {/* 스톱 — **점선 한 줄**. 날짜는 범례가 적는다(그림 안에 글자를 얹으면
              선을 가린다). */}
          {stopAt !== null && stopAt >= 0 && stopAt < n ? (
            <div style={{
              position: 'absolute', top: 0, bottom: 0, left: `${x(stopAt)}%`,
              borderLeft: `1px dashed ${STOP_INK}`,
            }} />
          ) : null}
          {/* 선 — `viewBox` 를 마디 수로 두고 늘려 그리므로 점 좌표를 픽셀로 안
              재도 된다. 굵기만 안 늘어나게 `vectorEffect` 를 건다. */}
          <svg viewBox={`0 0 ${n - 1} 100`} preserveAspectRatio="none" aria-hidden
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
            {keys.map((k, j) => (
              <polyline key={k} points={line(cum[k]!)} fill="none"
                stroke={inkFor(k, j)} strokeWidth={1.5}
                vectorEffect="non-scaling-stroke" />
            ))}
            {/* 북이 **맨 위**다 — 겹치는 자리에서 가려지면 안 되는 선이다. */}
            <polyline points={line(book)} fill="none" stroke={BOOK_INK}
              strokeWidth={2} vectorEffect="non-scaling-stroke" />
          </svg>
          {/* 짚는 칸 — 그림에는 안 보이고 툴팁만 진다. */}
          {Array.from({ length: n }, (_, i) => (
            <div key={i} className="sr-fb-col"
              style={{ left: `${(i / n) * 100}%`, width: `calc(${100 / n}% + 1px)` }}
              title={`${labelAt(i)}\n결합 북 누적 ${eok(book[i]!)}\n`
                + keys.map((k) => `${KEY_LABEL[k] ?? k} ${eok(cum[k]![i]!)}`).join('\n')} />
          ))}
        </Box>
      </HStack>

      {/* 가로축 — 왼쪽 빈 상자가 세로축 열(84)을 비낀다. */}
      <HStack gap={0.5} width="100%" minWidth={0}>
        <Box width={84} flexShrink={0} />
        <HStack width="100%" minWidth={0} flexGrow={1} justifyContent="space-between">
          <Text font="legal" as="span" color="fgMuted" noWrap>{axisLeft}</Text>
          <Text font="legal" as="span" color="fgMuted" noWrap>{axisRight}</Text>
        </HStack>
      </HStack>

      <HStack gap={1.5} flexWrap="wrap" alignItems="center">
        <HStack gap={0.5} alignItems="center">
          <Box width={12} height={2} flexShrink={0} style={{ background: BOOK_INK }} />
          <Text font="legal" as="span" color="fgMuted" noWrap>결합 북</Text>
        </HStack>
        {keys.map((k, j) => (
          <HStack key={k} gap={0.5} alignItems="center">
            <SleeveDot k={k} i={j} />
            <Text font="legal" as="span" color="fgMuted" noWrap>
              {KEY_LABEL[k] ?? k}
            </Text>
          </HStack>
        ))}
        {/* 스톱 — 점선 견본 + **그 날짜**. 안 걸린 판에서는 아무 말도 안 한다
            (「없음」을 범례에 적으면 표의 그 칸과 같은 말을 두 번 한다). */}
        {stopDate ? (
          <HStack gap={0.5} alignItems="center">
            <Box width={12} height={0} flexShrink={0}
              style={{ borderTop: `1px dashed ${STOP_INK}` }} />
            <Text font="legal" as="span" color="fgMuted" noWrap>
              {`낙폭 스톱 ${stopDate}`}
            </Text>
          </HStack>
        ) : null}
        <Box flexGrow={1} />
        {trailing}
      </HStack>
    </VStack>
  );
}
