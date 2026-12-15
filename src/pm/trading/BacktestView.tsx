'use client';

/* Portfolio Trading / **백테스트** 모드 [2026-12-03].
 *
 * 수는 전부 `data.ts` 가 읽어 주는 JSON 에서 온다 — 면이 엔진을 **안 부른다**
 * (지시). 손잡이를 돌리는 것은 「미리 구운 변형 여섯 중 하나를 고르는 것」이다.
 *
 * ## 왼쪽 카드가 지는 것 — **대가를 숨기지 않는다**
 *
 * 결합 방식 둘이 위, 슬리브 단독이 구분선 아래 선다. 그래서 「섞어서 얻은 것」이
 * 눈에 바로 든다 — 그리고 비용 1.0x(데스크 규약)에서는 **거의 안 얻는다**는 것도
 * 같이 보인다. 그 사실을 감추려고 기본 변형을 0.5x 로 두지 않았다.
 *
 * ★**방식은 지금 고른 비용에서만 견준다** [지시]. 비용이 다른 변형을 같은 표에
 *  세우면 「C 가 이긴다」가 방식의 성질인지 비용의 성질인지 구별이 안 된다.
 *
 * ★**각주는 카드마다 한 줄** [지시]. 나머지 근거는 뜻풀이(`title`)로 들어간다 —
 *  종전 판은 왼쪽 카드 밑에 다섯 줄이 쌓여 있었고, 그 줄들이 백틱에 싸인 코드
 *  이름(`momentum.VOL_WINDOW`·PF0)을 화면에 세우고 있었다.
 *
 * ## 오른쪽 카드 — 최대낙폭 구간을 **한 띠로** 칠한다
 *
 * 낙폭 차트를 따로 두지 말라는 지시라, 누적 손익 위에 그 구간을 옅은 회색 띠로
 * 깔고 라벨을 **하나** 단다. 같은 사실을 두 그림으로 말하지 않는다.
 *
 * 띠를 그리는 수법: `TimeChart` 에는 「구간을 칠하라」는 손잡이가 없고 세로선
 * (`markLines`)만 있다. 그래서 **면이 바닥까지 차는 성질**을 쓴다 — 구간에서만
 * 값이 서는 계열 하나를 전역 최고점 높이로 두고 `area: 'solid'` 를 걸면,
 * `dottedArea.ts` 가 「면의 밑변은 **패널 바닥**이다」라 적어 둔 그 규칙 때문에
 * 정확히 그 구간만 바닥까지 칠해진다. 차트 모듈을 안 고치고 얻는 띠다.
 */

import { useMemo, useState } from 'react';

import { Box, HStack, VStack } from '@coinbase/cds-web/layout';
import { Table, TableBody, TableHeader, TableRow, TableCell } from '@coinbase/cds-web/tables';
import { Text } from '@coinbase/cds-web/typography';

import type { ScalePriceLine } from '@/chart/ScaleChart';
import { TimeChart, type TimeLine } from '@/chart/TimeChart';
import { ROW_H } from '@/table/rowHeight';
import { Segmented } from '@/ui/ControlCard';
import { useFillHeight } from '@/ui/useFillHeight';

import { AXIS_NOTE, Dv01Area, SleeveDot, inkFor } from './Dv01Area';
import { BT } from './data';
import {
  BOOK_INK, CalmarCell, CardHead, Headline, METHOD_LABEL, Meta, Num, SEG_LIGHT, Th,
  eok, eokAbs, eokOf, plain, recoveryText, signInk, tieDigits, won,
} from './fmt';
import { largestRemainder, sumOf } from './num';

/* 행 높이는 **캐논 `ROW_H`(60)** 다 — 이 표의 이름 칸이 바로 그 「2줄 스택」
   (이름 + 뮤트 서브라인)이고, CLAUDE.md 캐논표가 그 짝을 못 박는다.
   `DENSE_ROW_H`(32)는 Credit RV 의 120행 표를 한 화면에 세우려고 생긴 예외인데
   (그 파일 머리), 여기는 **다섯 줄**이라 그 예외가 설 이유가 없었다 — 32 로
   두니 카드 아래가 170px 비었다(실측 2026-12-03 · 1920×911). */
const ROW = { height: ROW_H } as const;

/** 구분선 — 결합 북과 슬리브 단독은 **다른 층**이다(`.sr-rv-total` 이 합계 줄에
 *  쓰는 그 문법: 굵기가 아니라 **선**. 숫자 열이 전부 tabular-nums 라 굵기를
 *  바꾸면 자릿수가 위 행과 어긋나 보인다).
 *
 *  ★인라인인 까닭: 종전 판은 `className="sr-pt-divider"` 였는데 **그 클래스에
 *   CSS 가 없었다**(2026-12-03 확인 — `type.css` 전수 0건). 구분선이 화면에
 *   아예 없으면서 코드만 있었던 자리다. CSS 는 이 레인의 소유가 아니라
 *   토큰으로 인라인에 적는다. */
const DIVIDER = {
  ...ROW,
  borderTop: '2px solid var(--color-bgLine)',
} as const;

const COST_OPTS = [
  { value: '0.5', label: '0.5x', title: '등록 비용의 절반' },
  { value: '1.0', label: '1.0x', title: '각 신호의 등록 비용 그대로 (데스크 규약)' },
  { value: '2.0', label: '2.0x', title: '등록 비용의 두 배' },
];

/** 슬리브 줄의 **한 구절** 서브라인 [지시: 「ONE short phrase — no dates, no
 *  leading ·」]. RV 의 구절은 지시가 글자까지 못 박았다.
 *
 *  ★구운 JSON 의 `sub` 를 안 세우는 까닭: 그쪽은 날짜가 들어간 두세 절 문장이라
 *   («조건은 2025-12-02~2026-12-02 격자에서 고름») 32px 행에서 이름줄보다 길다.
 *   그 전문은 **줄의 뜻풀이**로 남는다 — 지우는 것이 아니다. */
const SLEEVE_PHRASE: Record<string, string> = {
  rv: '손익 변동 대부분이 국고−IRS 베이시스',
  mr: '평균회귀 25계열 동일가중',
  momentum: '등록 IRS 추세 반 · 테마 반',
};

/* 그 줄에만 붙는 **긴 근거**(RV 의 베이시스 발견)는 이제 적재물의
   `sleeves[].basisNote` 에서 온다 [굽는 쪽이 2026-12-03 에 옮겼다]. 화면이
   그 문장을 짓지 않는다 — 종전 판은 `honesty.rvBasis` 를 이름으로 집어
   `rv` 줄에 붙였고, 그건 화면이 「어느 슬리브의 발견인가」를 안다는 뜻이었다.

   ★이 사실이 사는 자리는 **RV 줄의 서브라인과 그 줄의 뜻풀이, 둘뿐이다**
    [지시]. 폭포는 **엔진이 준 칸**만 말한다. */

/** 폭포 막대 하나 — 합친 막대는 **날값 둘**을 들고 있다. */
type WfBar = { key: string; label: string; value: number;
               parts?: { label: string; value: number }[] };

/** 캐리와 조달을 **한 막대**로 합친다 [지시 2026-12-03 P6].
 *
 * 엔진 분해에서 그 둘은 북 전체 합(+1.10억)의 **여섯 배**(+6.77억 · −6.25억)라,
 * 같은 선형 자로 그리면 누적 경로가 천장까지 올라갔다 내려오고 나머지 다섯 칸이
 * 눌린다. 둘은 **한 거래의 양면**이다(포지션을 들고 있는 값과 그 돈값) — 합친
 * 수가 「순캐리」이고 그게 읽는 사람이 쓰는 수다. 날값 둘은 **툴팁에** 남는다:
 * 합치면서 수를 숨기지는 않는다.
 *
 * ★칸 이름 둘(`carry`·`funding`)을 **이 함수만** 안다. 화면의 나머지는 받은 배열을
 *  그대로 돈다(`Waterfall` 타입 머리의 그 근거). 엔진이 칸을 갈면 여기서 **아무
 *  일도 안 일어난다** — 일곱 막대가 그대로 선다. 조용히 틀린 그림을 그리는 것보다
 *  낫다(합은 어느 쪽이든 닫힌다). */
export function mergeNetCarry(bars: readonly WfBar[]): WfBar[] {
  const i = bars.findIndex((b) => b.key === 'carry');
  const j = bars.findIndex((b) => b.key === 'funding');
  if (i < 0 || j < 0) return [...bars];
  const parts = [bars[i]!, bars[j]!].map((b) => ({ label: b.label, value: b.value }));
  const merged: WfBar = {
    key: 'netCarry', label: '순캐리(조달 차감)',
    value: bars[i]!.value + bars[j]!.value, parts,
  };
  /* 합친 막대는 **캐리가 섰던 자리**에 선다 — 엔진의 차례를 안 흐트러뜨린다. */
  return bars.filter((_b, n) => n !== j).map((b) => (b.key === 'carry' ? merged : b));
}

type Row = {
  kind: 'variant' | 'sleeve';
  id: string;
  name: string;
  phrase: string;
  help: string;
  /** `maxDrawdown` 은 **음수**다(적재물 규약 — `types.ts::Metrics` 의 그 줄). */
  m: { annPnl: number | null; maxDrawdown: number | null; annVol: number | null;
       calmar: number | null; recovery: number | null };
  turnover: number | null;
  /** 슬리브 줄이면 `BT.sleeves` 안의 자리(신원색을 그 순서가 준다), 아니면 `null`. */
  sleeveIndex: number | null;
};

export function BacktestView() {
  const [method, setMethod] = useState<'A' | 'C'>('A');
  const [cost, setCost] = useState('1.0');
  const [overlay, setOverlay] = useState<string | null>(null);
  const [show, setShow] = useState<Record<string, boolean>>({
    rv: false, mr: false, momentum: false,
  });
  const [plotRef, plotH] = useFillHeight(300);

  const id = `${method}@${cost}`;
  const sel = BT.variants.find((v) => v.id === id) ?? BT.variants[0];
  const other = BT.variants.find(
    (v) => v.method !== sel.method && v.cost === sel.cost) ?? null;
  /** Calmar 1등 — **지금 고른 비용 안에서만** [지시: 「Methods are compared only
   *  at the currently selected cost」].
   *
   *  ★`BT.bestByCalmar` 는 **여섯 전부**의 1등이라 C@0.5(2.17)를 가리킨다.
   *   그 수를 비용 1.0x 화면에 적었더니 「1등은 C (2.17)」인데 표의 C 1.0x 는
   *   +0.90 이었다 — 머리와 표가 서로를 반박했다(실측 2026-12-03). */
  const best = BT.variants
    .filter((v) => v.cost === sel.cost)
    .sort((a, b) => (b.metrics.calmar ?? -Infinity) - (a.metrics.calmar ?? -Infinity))[0]
    ?? sel;

  /** 같은 비용의 방식 둘(A→C) + 구분선 + 슬리브 셋(칼마 내림차순). */
  const rows = useMemo<Row[]>(() => {
    /* 방식 줄은 **A·C 고정 순서**다 [지시: 「rows A, C, then a divider」].
       칼마로 뒤집으면 스크린샷마다 두 줄의 자리가 바뀐다. */
    const vs: Row[] = (['A', 'C'] as const)
      .map((m) => BT.variants.find((v) => v.method === m && v.cost === sel.cost))
      .filter((v): v is NonNullable<typeof v> => v !== undefined)
      .map((v) => ({
        kind: 'variant', id: v.id, name: `${METHOD_LABEL[v.method]} ${cost}x`,
        phrase: v.sub, help: `${METHOD_LABEL[v.method]} · 비용 ${cost}x · ${v.sub}`,
        m: v.metrics, turnover: v.turnover, sleeveIndex: null,
      }));
    const ss: Row[] = BT.sleeves.map((s, i): Row => ({
      sleeveIndex: i,
      kind: 'sleeve', id: s.key, name: `${s.label} 단독`,
      phrase: SLEEVE_PHRASE[s.key] ?? s.sub.split(' — ')[0],
      /* 전문과 엔진 사유가 **이 줄의 뜻풀이**로 붙는다(각주가 아니다 — 지시). */
      help: [s.sub, s.engineNote, s.basisNote].filter(Boolean).join('\n'),
      /* `metrics` 는 **결합 북과 같은 사전 변동성으로 맞춘** 수다(각주 참조).
         배율(`displayScale`)로는 Calmar 가 안 바뀐다 — 척도 불변이라서다.

         ★**비용으로는 바뀐다** [2026-12-03 통합 수리]. 슬리브도 비용을 문다
          (MR·Momentum 은 등록 비용 열로, RV 는 `costs.yaml` 로). 여기서 비용과
          무관한 `s.metrics` 를 집었더니 손잡이를 2.0x 로 돌려도 슬리브 줄이
          1.0x 의 수를 그대로 들고 있었다 — 방식 둘만 음수로 떨어지고 MR 단독은
          +0.92 로 남아, **표가 그날의 비용을 안 쓰는** 그림이 됐다.
          실제 2.0x 의 MR 단독은 **+0.03** 이다. 적재물이 `metricsByCost` 로
          칸을 이미 들고 있었고 면만 안 보고 있었다. */
      m: s.metricsByCost?.[cost] ?? s.metrics, turnover: null,
    })).sort((a, b) => (b.m.calmar ?? -Infinity) - (a.m.calmar ?? -Infinity));
    return [...vs, ...ss];
  }, [sel.cost, cost]);

  const cum = (xs: number[]) => {
    let r = 0;
    return xs.map((x) => (r += x));
  };

  const main = useMemo(() => cum(sel.daily), [sel]);

  /** 최대낙폭 구간 — 고점에서 바닥까지. 칠할 자리를 그림에 준다. */
  const ddSpan = useMemo(() => {
    let run = 0, peak = 0, mdd = 0, peakI = 0, bestPeak = 0, trough = 0;
    sel.daily.forEach((x, i) => {
      run += x;
      if (run > peak) { peak = run; peakI = i; }
      if (peak - run > mdd) { mdd = peak - run; trough = i; bestPeak = peakI; }
    });
    /* ★`depth` 도 **음수**다 [OWNER 2026-12-03 · 부호 규약]. 이 셈은 적재물의
       `metrics.maxDrawdown` 과 **다른 자리에서 다시 재는** 수인데(브라우저가
       `sel.daily` 로 잰다), 부호가 다르면 같은 화면에서 같은 사실이 두 꼴로 선다. */
    return { from: bestPeak, to: trough, depth: -mdd };
  }, [sel]);

  /** 눈금·크로스헤어 글자 — **억**이다(지시). 음수만 부호를 받는다. */
  const tick = (v: number) => (v < 0 ? eok(v) : eokAbs(v));

  const lines = useMemo<TimeLine[]>(() => {
    const out: TimeLine[] = [];
    const series: number[][] = [main];
    if (other) series.push(cum(other.daily));
    for (const s of BT.sleeves) if (show[s.key]) series.push(cum(s.dailyScaled));
    /* ★천장에 **8% 여유**를 준다 [지시 2026-12-03 #A6]. 이 띠 계열의 값이
       자동 범위의 꼭대기를 정하는데, 그 값을 자료 최대에 딱 맞추면 그 위의
       눈금(예: 1.20억)이 패널 맨 위 선에 걸려 **글자가 반쯤 잘린다**(실측
       1920×911). 라이브러리의 `scaleMargins`(top 0.08)는 열다섯 화면이 같이
       쓰는 캐논이라 거기를 못 건드린다 — 여유는 **우리 자료 쪽에서** 준다.
       띠는 어차피 바닥까지 칠해지므로 그림은 안 바뀐다. */
    const top = Math.max(0, ...series.flat()) * 1.08;

    /* ── 낙폭 띠 — **계열 하나, 라벨 하나** ───────────────────────────────
       구간 밖은 `null` 이라 면이 끊긴다(`TimeLine.values` 의 그 성질). */
    out.push({
      id: '낙폭 구간',
      values: main.map((_, i) => (i >= ddSpan.from && i <= ddSpan.to ? top : null)),
      color: (p) => p.dim('var(--color-fgMuted)', 14),
      areaColor: (p) => p.dim('var(--color-fgMuted)', 14),
      width: 1, area: 'solid',
      format: tick,
    });

    /* 고른 변형 = **짙은 실선**. 방향색이 아니다 — 이 그림의 주선은 「누구인가」를
       뜻하고, 좋고 나쁨은 같은 카드의 라벨이 적는다(지시: 「solid dark」). */
    out.push({
      id: `${METHOD_LABEL[sel.method]} ${cost}x`,
      values: main,
      color: (p) => p.fg,
      width: 2, beacon: true,
      format: tick,
    });
    if (other) {
      out.push({ id: `${METHOD_LABEL[other.method]} ${cost}x`, values: cum(other.daily),
                 color: (p) => p.fgMuted, width: 1, dash: true, format: tick });
    }
    if (overlay) {
      const v = BT.variants.find((x) => x.id === overlay);
      const sl = BT.sleeves.find((x) => x.key === overlay);
      /* 슬리브를 겹칠 때도 **같은 척도**로 — 표와 그림이 다른 크기를 말하면 안 된다. */
      const s = v ? v.daily : sl?.dailyScaled;
      /* 겹친 줄이 슬리브면 그 슬리브의 색, 방식이면 뮤트 잉크. */
      const ink = sl
        ? (p: Parameters<TimeLine['color']>[0]) =>
            p.resolve(inkFor(sl.key, BT.sleeves.indexOf(sl)))
        : (p: Parameters<TimeLine['color']>[0]) => p.fgMuted;
      if (s) out.push({ id: `겹침 ${v ? METHOD_LABEL[v.method] : sl?.label}`,
                        values: cum(s), color: ink, width: 1, format: tick });
    }
    /* 슬리브는 **제 신원색**이다 [지시 2026-12-03 #A1] — DV01 띠·범례·표 줄의
       점과 **같은 색**이라야 「이 선이 누구인가」를 범례 없이도 안다.
       ★캔버스는 `var()` 를 못 읽는다(CLAUDE.md 규칙 7) — 색은 산 DOM 에서
        푸는 `p.resolve` 를 지난다. */
    BT.sleeves.forEach((s, i) => {
      if (!show[s.key]) return;
      out.push({ id: s.label, values: cum(s.dailyScaled),
                 color: (p) => p.resolve(inkFor(s.key, i)), width: 1, format: tick });
    });
    return out;
  }, [sel, other, overlay, show, main, ddSpan, cost]);

  /** 칼마의 **자릿수 한 곳** [지시 D7]. 둘째 자리에서 동점이 있으면 셋째 자리를
   *  쓴다 — 머리줄이 「1등은 C (−0.20)」이라 적는데 표의 A 도 −0.20 으로 서면 그
   *  문장이 제 화면에서 반박된다(참값 −0.205 · −0.198). 머리줄과 열이 **같은
   *  수**를 써야 하므로 자릿수도 한 곳에서 나온다. 1등(`best`)을 따로 안 넣는
   *  까닭: 그것은 **이 줄들 중 하나**라(같은 비용의 방식 둘이 표에 있다) 넣으면
   *  제 값과 짝이 돼서 **늘 동점**이 된다 — 실측으로 1.0x 가 셋째 자리까지 섰다. */
  const calDigits = useMemo(() => tieDigits(rows.map((r) => r.m.calmar)), [rows]);

  const zero: ScalePriceLine[] = [{ value: 0, color: (p) => p.line }];
  const wf = sel.waterfall;

  /** 폭포 막대 — **엔진이 준 칸을 받은 순서로** + 합계. 떠 있는 막대라 합쳐지는
   *  것이 눈에 보인다.
   *
   *  ★칸 이름을 코드가 **모른다** [지시 2026-12-03]. 종전 판은 `rate`·`carryRoll`·
   *   `cost` 셋을 이름으로 집고 `creditSpread`·`basis` 는 뜻풀이로 흘렸다 —
   *   엔진이 칸을 하나 바꾸면 화면은 조용히 틀린 그림을 그린다.
   *
   *  ★합계 막대는 **그린 막대들의 합**이다(`wf.total` 을 따로 안 집는다). 적재물이
   *   「`bars` 의 합 = `total`, 원 단위까지」를 약속하므로 둘은 같은 수이고, 합을
   *   쓰면 **눈에 보이는 것과 합계가 어긋날 길이 없다**. 약속이 깨졌는지는 가드가
   *   따로 잰다(`guards/portfolio-trading-schema`). */
  const bars = useMemo(() => {
    const merged = mergeNetCarry(wf.bars ?? []);
    /* ★**보이는 수**는 최대잉여로 둥근다 [지시 D9] — 막대 라벨들의 합이 합계
       라벨과 정확히 같아진다. 막대 **길이**는 날값이 정한다(그림을 둥글리면
       격자와 안 맞는다). 둘을 가르는 것이 이 카드의 유일한 반올림 규칙이다. */
    const shown = largestRemainder(merged.map((b) => b.value));
    let acc = 0;
    const laid = merged.map((b, i) => {
      const from = acc;
      acc += b.value;
      return { ...b, from, to: acc, shown: shown[i]! };
    });
    const sum = acc;
    const shownSum = sumOf(shown);
    const lo = Math.min(0, ...laid.flatMap((b) => [b.from, b.to]), sum);
    const hi = Math.max(0, ...laid.flatMap((b) => [b.from, b.to]), sum);
    return { laid, sum, shownSum, lo, hi, span: hi - lo || 1 };
  }, [wf]);

  /* 128 — 종전 96 에서 올렸다. 엔진이 **일곱 칸**을 주고 그중 둘(캐리 +6.77억 ·
     조달 −6.25억)이 북 전체 합(+1.10억)의 여섯 배라, 누적 경로가 천장까지
     올라갔다 내려온다. 같은 자(선형)로 그리니 합계 막대는 범위의 1/7 쯤인데,
     96px 에서는 그게 13px 이라 막대라기보다 선이었다 [코디네이터 실측
     2026-12-03]. 축을 쪼개거나 일부만 다른 자로 그리는 것은 금지다 — 키우는
     것이 유일하게 정직한 수다. 머리의 회색 줄 둘을 뜻풀이로 내리면서(#A7)
     생긴 높이를 여기 쓴다. */
  const H = 128;
  const y = (v: number) => ((bars.hi - v) / bars.span) * H;

  /** 성분 → 합계로 잇는 **점선**. 열 사이 빈틈(16) + 막대 인셋(8+8) = 32px. */
  const CONNECT = {
    position: 'absolute' as const,
    left: -24,
    width: 32,
    borderTop: '1px dashed var(--color-bgLine)',
  };
  /* `.sr-wf-col` 의 CSS 최소폭은 **120px** 이고, 그 수는 「−12억 3,456만원」
     (108px)짜리 라벨을 담으려고 잡힌 것이다(그 규칙의 주석). 이 폭포의 라벨은
     「+6.77억」(≈52px)과 한글 두세 자라 그 하한이 과하다 — 일곱 칸이면
     7×120+6×16 = 936px 를 요구해 **카드(≈845px) 안에서 가로로 구른다**(패널
     가로 스크롤 금지). 88 로 낮추면 여덟 칸까지 안 구르고, 한 칸이 ≈107px 라
     최장 라벨(56px)의 두 배가 남는다. 그보다 많아지면 종전대로 구른다. */
  const COL_MIN = { minWidth: 88 } as const;

  return (
    <VStack gap={1} width="100%" minWidth={0} minHeight={0} flexGrow={1}>
      {/* ── 메타 한 줄 + 오른쪽 손잡이 ──────────────────────────────────── */}
      <HStack gap={2} width="100%" minWidth={0} alignItems="center">
        <Meta label="기간" value={`${BT.window.start} ~ ${BT.window.end} · ${BT.window.days}영업일`} />
        <Meta label="트레이딩 신호" value="RV · MR · Momentum" />
        <Meta label="배분" value="주간 · 사전 변동성 동일" />
        {/* 「표본 표본내」로 겹쳐 읽히던 자리 — 라벨은 **무엇을 말하는가**이고
            값이 그 답이다(실측 2026-12-03). */}
        <Meta label="검증" value="표본내" />
        <Box flexGrow={1} />
        <HStack gap={1} alignItems="center" style={SEG_LIGHT}>
          {/* 300px — 176 에서 「C 변동성 타이밍」이 두 줄로 접혀 겹쳤다(실측). */}
          <Box width={300}>
            <Segmented label="결합 방식" value={method} fill
              onChange={(v) => setMethod(v as 'A' | 'C')}
              options={[
                { value: 'A', label: METHOD_LABEL.A, title: '신호를 주간 사전 변동성 동일로' },
                { value: 'C', label: METHOD_LABEL.C, title: '주간 사전 변동성 동일에 더해 북 전체 총위험을 목표에 맞춤' },
              ]} />
          </Box>
          {/* 184px — **실측**이다 [2026-12-03 · 1920×911]. 168 에서는 「0.5x
              1.0x 2.0x」가 179px 를 요구해 상자를 11px 뚫었고, 그 11px 이 그대로
              올라가 **페이지 전체가 1,872→1,883 으로 가로 스크롤**했다(패널 안
              가로 스크롤 금지). CDS `Box` 는 `overflow: visible` 이라 조용하다 —
              CLAUDE.md 얼라인 7 의 「안 채우는 것은 상자를 뚫는다」 그 자리다. */}
          <Box width={184}>
            <Segmented label="비용" value={cost} fill onChange={setCost}
              options={COST_OPTS} />
          </Box>
        </HStack>
      </HStack>

      {/* ── 머리 한 줄 ──────────────────────────────────────────────────── */}
      <Headline
        label="지금 결합 북은"
        statement={`${METHOD_LABEL[sel.method]} · 비용 ${cost}x · Calmar ${plain(sel.metrics.calmar, calDigits)}`}
        detail={
          `연손익 ${eok(sel.metrics.annPnl)} · 최대낙폭 ${eok(sel.metrics.maxDrawdown)}`
          /* 「회복」을 라벨로 붙이면 「회복 회복 안 됨」이 된다(실측) — 값이 이미
             문장이다. 수가 있을 때만 라벨을 붙인다. */
          + (sel.metrics.recovery === null
            ? ' · 낙폭을 아직 회복 못 했어요'
            : ` · 회복 ${recoveryText(sel.metrics.recovery)}`)
          + ` · 비용 ${cost}x 안에서 Calmar 1등은 ${METHOD_LABEL[best.method]}`
          + ` (${plain(best.metrics.calmar, calDigits)})`
          + (sel.stopDate ? ` · 스톱 ${sel.stopDate} 발동` : ' · 스톱 미발동')
        } />

      {/* ── 카드 둘 — 위 끝이 같고 바닥까지 찬다 ────────────────────────── */}
      <HStack gap={1} width="100%" minWidth={0} minHeight={0} flexGrow={1}
        alignItems="stretch">
        {/* 왼쪽 — 칼마 순위.
            ★최소폭은 **실측**이다 — 방식 비교 표가 959px 을 쓰는데 반반으로 두면
             933px 라 제 안에서 26px 굴렀다(2026-12-03 · 1920×911). */}
        <VStack className="sr-card" width={992} flexShrink={0} minHeight={0}>
          <CardHead
            title="Calmar 순위"
            detail={`결합 방식 둘이 위, 신호 단독이 구분선 아래예요. 비용 ${cost}x 안에서만 견줘요.`}
            helpId="ptbt.calmar"
            helpExtra={[BT.honesty.calmarDefn, ...BT.assumptions]} />

          {/* `flexGrow` 를 **뗐고** `flexShrink={0}` 을 걸었다 — 표는 제 다섯 줄을
              다 쓰고, 남는 높이는 아래 DV01 그림이 받는다(빈 띠 금지).
              ★줄이는 쪽을 안 막으면 flex 가 **표부터** 줄여서 다섯 줄짜리 표가
               제 안에서 구른다(실측 2026-12-03 — Momentum 줄이 잘렸다). */}
          <Box overflow="auto" minHeight={0} flexShrink={0}>
            <Table>
              <TableHeader>
                <TableRow>
                  <Th>방식</Th>
                  <Th num>연손익</Th>
                  <Th num title="고점 대비 최대 낙폭 · 손실이라 늘 음수예요.">최대낙폭</Th>
                  <Th num>회복</Th>
                  <Th num title="연환산 변동성 · 방향이 없어서 부호를 안 붙여요.">변동성</Th>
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
                    <TableRow key={r.id} style={divider ? DIVIDER : ROW}
                      title={r.help}
                      onClick={() => setOverlay(overlay === r.id ? null : r.id)}
                      data-on={on ? '' : undefined}>
                      <TableCell>
                        {/* 슬리브 줄에만 **신원색 점** — 그림의 그 색이다.
                            결합 북 줄에는 안 붙는다(색이 아니라 잉크다). */}
                        <HStack as="span" gap={0.75} alignItems="center">
                          {r.sleeveIndex === null ? null : (
                            <SleeveDot k={r.id} i={r.sleeveIndex} />
                          )}
                          <VStack as="span" gap={0} alignItems="flex-start">
                            <Text font={on ? 'label1' : 'label2'} as="span" noWrap>
                              {r.name}
                            </Text>
                            <Text font="legal" as="span" color="fgMuted" noWrap>
                              {r.phrase}
                            </Text>
                          </VStack>
                        </HStack>
                      </TableCell>
                      <Num tone={r.m.annPnl ?? 0}>{eok(r.m.annPnl)}</Num>
                      {/* `tone` 은 **그 값**이다 — `-1` 로 박으면 낙폭 0 인 칸도
                          손실색을 입는다(0 은 손실이 아니다). */}
                      <Num tone={r.m.maxDrawdown ?? 0}>{eok(r.m.maxDrawdown)}</Num>
                      <Num>{recoveryText(r.m.recovery)}</Num>
                      <Num>{eokAbs(r.m.annVol)}</Num>
                      <Num>{r.turnover === null ? 'n/a' : plain(r.turnover, 2)}</Num>
                      <CalmarCell v={r.m.calmar} on={on} digits={calDigits} />
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Box>

          {/* 각주는 **한 줄이다** [지시 2026-12-03 #A7]. 적재물의 문장은 두
              절이라 992px 카드에서 두 줄로 접혔다 — 앞 절만 세우고 전문은
              그 줄의 뜻풀이로 남긴다(자르는 것이 아니다 · 말줄임 금지).
              ★`noWrap` 이 **가드**다: 적재물이 더 긴 앞 절을 주면 글자가 카드
               밖으로 비어져 나와 눈에 띈다(조용히 두 줄이 되는 쪽이 나쁘다). */}
          <VStack paddingX={2} paddingTop={0.5} width="100%" minWidth={0}>
            <Text font="legal" as="p" color="fgMuted" noWrap
              title={BT.sameScale}>
              {BT.sameScale.split(' — ')[0]}
            </Text>
          </VStack>

          {/* ── 슬리브 DV01 겹친면 [지시 2026-12-03 #5] ──────────────────────
              종전 판에는 배분 그림이 아예 없었다. 위험 몫을 그리는 그림이었다면
              **납작한 띠 셋**이었을 것이다 — 이 북은 사전 변동성 동일로 섞이므로
              몫이 구성상 1/3 씩이고, 재배분일마다 정확히 그 수라는 것이 실측됐다.
              움직이는 것은 몫이 아니라 **크기**(DV01)다. */}
          <CardHead
            title="트레이딩 신호 DV01"
            detail="같은 위험을 지려고 신호마다 얹는 크기예요. 색은 범례의 그 색이에요."
            helpId="ptbt.dv01" />
          <Dv01Area
            keys={BT.keys}
            /* `?? {}`·`?? null` 은 **통합 전**의 보호대다 — `src/data` 의 JSON 이
               아직 옛 모양이라 두 칸이 없다. 적재물이 갈아 끼워지면 죽은 가지다. */
            dv01={sel.dv01 ?? {}}
            weights={sel.weights}
            riskScale={sel.riskScale ?? null}
            labelAt={(i) => BT.dates[i] ?? `${i + 1}번째 날`}
            axisLeft={BT.window.start}
            axisRight={BT.window.end}
            note={AXIS_NOTE} />
        </VStack>

        {/* 오른쪽 — 누적 손익 + 손익 원천.
            ★`flexBasis={0}` 를 **안 쓴다**: 왼쪽이 고정폭이라 남는 자리를 그대로
             먹으면 된다. 둘 다 `flexGrow` 로 두었더니 왼쪽 내용이 넓어 오른쪽이
             454px 으로 눌렸고, 폭포(최소 528px)가 제 안에서 굴렀다(실측). */}
        <VStack className="sr-card" flexGrow={1} minWidth={0} minHeight={0}>
          <CardHead
            title="누적 손익"
            detail="짙은 실선이 고른 방식, 점선이 같은 비용의 다른 방식이에요. 옅은 띠가 최대낙폭 구간이에요."
            helpId="ptbt.pnl"
            aside={BT.sleeves.map((s) => (
              <label key={s.key}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <input type="checkbox" checked={!!show[s.key]}
                  onChange={(e) => setShow({ ...show, [s.key]: e.target.checked })} />
                <Text font="legal" as="span" color="fgMuted" noWrap>{s.label}</Text>
              </label>
            ))} />
          {/* 남는 높이를 **재서** 차트에 준다 — 상수 높이를 두면 카드 밑에 빈 띠가
              남는다(`ui/useFillHeight.ts` 머리의 그 428px 판례). */}
          <Box ref={plotRef} className="sr-plot" width="100%" minWidth={0}
            minHeight={220} flexGrow={1} paddingX={2}>
            <TimeChart
              height={plotH}
              accessibilityLabel={`누적 손익 · ${METHOD_LABEL[sel.method]} 비용 ${cost}x`}
              dates={BT.dates}
              lines={lines}
              priceLines={zero}
              precision={0}
              markLines={[
                { index: ddSpan.from,
                  label: `최대낙폭 구간 ${eok(ddSpan.depth)}`, tone: 'muted' },
              ]}
              hoverLabel={(i) => `${BT.dates[i]} · 누적 ${tick(main[i])}`} />
          </Box>

          <CardHead
            title="손익 원천"
            /* ★「누적」이라는 낱말이 **값이 아니라 자(尺)를 말한다** [코디네이터
                실측 2026-12-03]: 같은 화면에 합계 +1.10억(744일 누적)과 연손익
                +0.37억(연환산)이 같이 서 있는데 어느 쪽이 어느 자인지 화면에
                안 적혀 있었다. 둘 다 맞는 수라서 더 위험하다. */
            detail={`전 기간 누적 합 ${eokOf(bars.shownSum)} · 표의 '연손익'은 연환산이라 다른 자예요. 막대에 커서를 두면 그 칸의 날값이 나와요.`}
            helpId="ptbt.source"
            helpExtra={[wf.note]} />
          <Box paddingX={2} paddingBottom={1.5} width="100%" minWidth={0}>
            <Box className="sr-waterfall" height={H + 44} width="100%">
              {/* 칸의 뜻풀이는 **이름표와 값**이다. 엔진의 각주(`note`)는 카드
                  머리에 한 번 선다 — 막대마다 같은 글을 달면 한 사실이 네
                  자리에서 서로를 보증하는 것처럼 읽힌다(지시 #4). */}
              {bars.laid.map((b, i) => (
                <div key={b.key} className="sr-wf-col" style={COL_MIN}
                  /* 둥근 글자 옆에 **날값**을 둔다 [지시 D2·D9] — 반올림이 숨긴
                     수를 어디서도 못 보면 「0.00억」이 0 인지 반올림인지 알 수
                     없다. 합친 막대는 **두 날값**을 같이 적는다. */
                  title={`${b.label} ${eokOf(b.shown)} · 정확히 ${won(b.value)}`
                    + (b.parts
                      ? `\n${b.parts.map((q) => `${q.label} ${won(q.value)}`).join(' · ')}`
                      : '')}>
                  {/* 앞 칸의 끝 높이에서 이 칸의 시작으로 잇는 점선. */}
                  {i > 0 ? (
                    <div style={{ ...CONNECT, top: y(b.from) }} />
                  ) : null}
                  <div className="sr-wf-bar" style={{
                    top: y(Math.max(b.from, b.to)),
                    height: Math.max(1, Math.abs(y(b.to) - y(b.from))),
                    background: signInk(b.value),
                  }} />
                  <span className="sr-wf-val" style={{ top: y(Math.max(b.from, b.to)) - 16 }}>
                    {eokOf(b.shown)}
                  </span>
                  <span className="sr-wf-label">{b.label}</span>
                </div>
              ))}
              <div className="sr-wf-col" style={COL_MIN}
                title={`앞 칸들을 더한 값이에요 · 정확히 ${won(bars.sum)} · `
                  + BT.honesty.noDenominator}>
                <div style={{ ...CONNECT, top: y(bars.sum) }} />
                <div className="sr-wf-bar" style={{
                  top: y(Math.max(0, bars.sum)),
                  height: Math.max(1, Math.abs(y(bars.sum) - y(0))),
                  background: BOOK_INK,
                }} />
                <span className="sr-wf-val" style={{ top: y(Math.max(0, bars.sum)) - 16 }}>
                  {eokOf(bars.shownSum)}
                </span>
                <span className="sr-wf-label sr-wf-total">합계</span>
              </div>
            </Box>
          </Box>
        </VStack>
      </HStack>
    </VStack>
  );
}
