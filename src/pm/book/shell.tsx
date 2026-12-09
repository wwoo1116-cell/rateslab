/**
 * 결합 북 화면들의 **공용 부품** — 격자 · 패널 · KPI 줄 · 비용 알약 · 한도 막대.
 *
 * ★다섯 화면이 이 파일을 쓴다. 같은 모양을 화면마다 다시 만들면 한쪽만 낡고,
 *  그것이 오너가 「사이트 전체에 얼라인이 없다」고 한 바로 그 실패다
 *  (CLAUDE.md 얼라인 §8 · 캐논 §1).
 *
 * 포맷·표 조각은 **새로 만들지 않았다** — `src/pm/trading/fmt.tsx` 의
 * `eok`·`signed`·`recoveryText`·`Th`·`Num`·`CardHead`·`niceTicks` 를 그대로 쓴다.
 *
 * ## 창 스크롤 0 을 어떻게 지키나
 *
 * 1440×900 에서 **창이 안 구른다**가 요구다. 앱 크롬(상단 내비) 높이를 상수로
 * 적으면 크롬이 바뀔 때 조용히 깨지므로, `useBookHeight` 가 **제 위치를 재서**
 * 남은 높이를 돌려준다. 그 높이를 행들이 픽셀로 나눠 갖고, 차트는 숫자 높이를
 * 받는다(`TimeChart` 의 `height` 가 숫자다).
 *
 * 구를 수 있는 것은 **패널 안의 표 하나**뿐이다(`<Panel scroll>`).
 */
'use client';

import { Box } from '@coinbase/cds-web/layout';
import { Text } from '@coinbase/cds-web/typography';
import * as React from 'react';

import { MINUS, signInk } from '@/pm/trading/fmt';
import { CardHelp } from '@/ui/CardHelp';

import { dv01, dv01Pair, eokRound, pctChart, pctTable } from './num';
import { COST_MULTS, type CostMult, type LimitRow, type StrategyKey } from './types';

/** 전략 색 — 토큰에서만 온다(hex 는 `theme/direction.css` 에만). */
export const STRAT_COLOR: Record<StrategyKey, string> = {
  rv: 'var(--sr-strat-rv)',
  mr: 'var(--sr-strat-mr)',
  momentum: 'var(--sr-strat-momentum)',
};

/** 한도·문턱 선은 **점선 빨강**이다(브리프 §5). 방향색의 그 빨강을 쓴다. */
export const LIMIT_INK = 'var(--sr-limit-mark)';

/** 패널 사이·안쪽 여백. 한 수로 두는 까닭: 행 높이 계산이 이 수를 쓴다. */
export const GAP = 8;
const PANEL_PAD = 10;
/** 카드 머리 높이. **22 → 24** [OWNER 2026-12-09 — 카드마다 도움 단추].
 *
 *  24 는 고른 수가 아니라 **계산한 수**다: CDS `IconButton` 의 지름은
 *  `iconSize + 2×space[padding]` 이고, `size="xs" iconSize="xs"` 가
 *  12 + 2×6 = **24px** 이다(`sauronTheme.space['1'] = 6`). 그 24 는 WCAG 2.2
 *  §2.5.8 의 과녁 바닥과 **같은 수**라 더 줄일 수 없다 — 줄이는 쪽은 접근성
 *  바닥을 깨는 쪽이고, 이 리포는 그 바닥을 `guards/hit-target.test.ts` 로
 *  래칫해 두었다. 그래서 머리를 2px 올리는 쪽을 골랐다.
 *
 *  ⚠패널 몸통이 카드마다 2px 줄어든다. 가장 키 큰 패널(「한도 사용」 아홉 줄)이
 *   전에 11px 때문에 잘린 이력이 있으므로(아래 `rows` 비율의 그 주석) 바꾼 뒤
 *   **재서** 확인한다. */
const HEAD_H = 24;
/** 화면 맨 아래에 남기는 숨구멍. 0 이면 1px 반올림에 창이 구른다. */
const BOTTOM_PAD = 10;

// ══════════════════════════════════════════════════════════════════════
// 남은 높이를 잰다
// ══════════════════════════════════════════════════════════════════════
/**
 * 이 요소의 위쪽부터 창 바닥까지 남은 픽셀. 크롬 높이를 **안 가정한다**.
 *
 * `null` 을 먼저 돌려주고(아직 안 쟀다) 그 다음 틱에 수를 준다 — 호출부는
 * `null` 이면 격자를 안 그린다. 0 을 먼저 주면 차트가 높이 0 으로 한 번
 * 만들어졌다가 다시 만들어진다(lightweight-charts 가 캔버스를 두 번 짓는다).
 */
export function useBookHeight(ref: React.RefObject<HTMLElement | null>): number | null {
  const [h, setH] = React.useState<number | null>(null);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const top = el.getBoundingClientRect().top;
      /* ★바닥 띠(`ui/BottomStrip`)를 **빼야** 한다 [2026-12-04 디자인 패스].
         띠는 `position: fixed` 가 아니라 페이지 flex 의 마지막 칸인데,
         `window.innerHeight` 는 그걸 포함한 높이라 안 빼면 그리드가 띠
         아래로 내려가 **패널 바닥이 가려진다**(오너가 프리뷰에서 본 결함 —
         MR 10Y 레그·낙폭 차트·x축 글자가 잘렸다). 높이를 상수로 적지 않고
         **재는** 까닭은 띠가 접히면 34↔12 로 바뀌기 때문이다. */
      const strip = document.querySelector('.sr-strip');
      const stripH = strip ? Math.ceil(strip.getBoundingClientRect().height) : 0;
      setH(Math.max(240, Math.floor(window.innerHeight - top - stripH - BOTTOM_PAD)));
    };
    measure();
    window.addEventListener('resize', measure);
    // 내비가 접히거나 글꼴이 늦게 와서 위치가 바뀌는 자리를 잡는다
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    /* ★띠는 **늦게 선다** [실측 2026-12-08]. `BottomStrip` 은 기준점 행이 오기
       전에는 `null` 을 돌려준다(그 파일 79행 — 빈 띠는 「고장」으로 읽힌다).
       그래서 처음 잴 때 `.sr-strip` 이 **아예 없고**, 없는 노드는
       `ResizeObserver` 가 못 본다. 띠가 뒤늦게 서도 아무도 다시 안 재서 위
       주석이 막으려던 그 결함이 **그대로 있었다** — 네 탭 전부에서 패널 카드
       바닥 893 · 띠 꼭대기 877, 즉 **16px 이 띠 밑**이었고 Backtest 의 대사
       마지막 줄(「결합 북」)과 RV 보유의 「합계」 행이 거기서 잘렸다.
       `document.body` 는 창 높이에 묶여 있어 띠가 서도 안 움직인다 — 그래서
       **띠를 찾을 때까지만** 다시 잰다(찾으면 바로 멈추고 RO 가 이어받는다). */
    let waiting: ReturnType<typeof setInterval> | null = null;
    const attach = () => {
      const strip = document.querySelector('.sr-strip');
      if (!strip) return false;
      ro.observe(strip);                   // 띠가 접히면(34↔12) 다시 잰다
      measure();
      return true;
    };
    if (!attach()) {
      const t0 = Date.now();
      waiting = setInterval(() => {
        // 30초 안에 안 서면 띠가 없는 화면이다 — 영원히 돌지 않는다.
        if (attach() || Date.now() - t0 > 30_000) {
          if (waiting) clearInterval(waiting);
          waiting = null;
        }
      }, 250);
    }
    return () => {
      window.removeEventListener('resize', measure);
      if (waiting) clearInterval(waiting);
      ro.disconnect();
    };
  }, [ref]);
  return h;
}

/**
 * 고정 높이 격자 — KPI 줄 + 패널 두 행. 창은 **안 구른다**.
 *
 * `rows` 는 두 행의 **비율**이다(기본 1:1). 합으로 나눠 픽셀을 준다.
 */
export function BookGrid({ height, kpi, row1, row2, rows = [1, 1] }: {
  height: number;
  kpi: React.ReactNode;
  row1: React.ReactNode;
  row2: React.ReactNode;
  rows?: readonly [number, number];
}) {
  // 60 = 목업 KPI 줄 실측. 첫 칸이 28px 헤드라인 값(나머지는 17px)이라 56 에서는
  // 바닥이 눌렸다 [2026-12-04 디자인 패스].
  const kpiH = 60;
  const body = height - kpiH - GAP * 2;
  const tot = rows[0] + rows[1];
  const h1 = Math.floor((body * rows[0]) / tot);
  const h2 = body - h1 - GAP;
  return (
    <Box flexDirection="column" style={{ height, gap: GAP, overflow: 'hidden' }}>
      <Box style={{ height: kpiH, flexShrink: 0 }}>{kpi}</Box>
      <Box style={{ height: h1, gap: GAP, flexShrink: 0 }}>{row1}</Box>
      <Box style={{ height: h2, gap: GAP, flexShrink: 0 }}>{row2}</Box>
    </Box>
  );
}

/**
 * 패널 하나 — 머리 한 줄 + 몸. 몸 높이는 **패널이 계산해 자식에게 준다**
 * (`children` 이 함수면 몸의 픽셀 높이를 받는다). 차트가 그 수를 쓴다.
 *
 * `grow` 는 행 안에서의 폭 비율이다. `scroll` 을 켠 패널만 안쪽이 구른다.
 */
export function Panel({
  title, note, right, helpId, helpExtra, grow = 1, scroll = false, children,
}: {
  title: string;
  note?: string;
  right?: React.ReactNode;
  /** 카드 설명의 열쇠 — `src/help/cards.ts::CARD_HELP`.
   *
   *  이름이 `help` 가 **아닌** 까닭: `pm/trading/panel/SimInputPanel` 이 이미
   *  `help: string`(필수)을 받아 `titleHelp` 로 넘기고 `guards/bpanel-panel`
   *  이 그 프롭을 쓴다. 같은 이름을 다른 뜻으로 쓰면 두 문법이 부딪친다. */
  helpId?: string;
  /** 도움 패널에 같이 세울 **적재물의 문장들**. 상수로는 못 적는 그날의 사실
   *  (비용 근거·미검증 섹터)이 카드 본문에서 걷혀 여기로 온다. */
  helpExtra?: readonly (string | null | undefined)[];
  grow?: number;
  scroll?: boolean;
  children: React.ReactNode | ((bodyH: number) => React.ReactNode);
}) {
  const ref = React.useRef<HTMLDivElement | null>(null);
  const [bodyH, setBodyH] = React.useState(0);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBodyH(Math.floor(el.clientHeight)));
    ro.observe(el);
    setBodyH(Math.floor(el.clientHeight));
    return () => ro.disconnect();
  }, []);
  return (
    <Box
      flexDirection="column"
      /* ★★★ **자(尺)가 이 상자를 카드로 못 보고 있었다** [2026-12-09 실측].
       *
       * 이 패널은 `.sr-card` 클래스를 쓰지 않고 **인라인으로** 그 색을 칠한다
       * (아래 `background: var(--sr-card)`). 그래서 카드를 클래스로 찾는 자
       * (`measure/fill.mjs`·`numbers.mjs`·`probes/glance.mjs`)가 Portfolio 네 탭의
       * 카드 **스물한 장을 한 장도 못 봤다** — 실측으로 「카드 0장」을 돌려줬고,
       * 그 0 은 「빈 화면은 모든 잣대를 통과한다」의 또 다른 얼굴이다.
       *
       * 색을 클래스로 바꾸는 쪽이 아니라 **표식을 붙이는** 쪽을 고른 까닭:
       * `.sr-card` 는 `overflow: hidden` 까지 들고 오고 이 패널은 제 `overflow` 를
       * 따로 정한다(아래 `scroll`). 클래스로 갈면 그 규칙이 섞인다.
       */
      data-sr-card="true"
      // 반경은 **CDS 스케일 prop** 으로 — 같은 수를 px 로 다시 적지 않는다
      // (`guards/radius-scale.test.ts` · 200 = 8px).
      borderRadius={200}
      style={{
        flexGrow: grow,
        flexBasis: 0,
        minWidth: 0,
        background: 'var(--sr-card)',
        border: '1px solid var(--sr-hairline, var(--color-bgLine))',
        padding: PANEL_PAD,
        gap: 6,
        overflow: 'hidden',
      }}
    >
      <Box alignItems="center" style={{ height: HEAD_H, flexShrink: 0, gap: 8 }}>
        <Text as="span" font="label2" color="fg">{title}</Text>
        {note ? <Text as="span" font="legal" color="fgMuted">{note}</Text> : null}
        <Box style={{ flexGrow: 1 }} />
        {right}
        {/* ★도움 단추는 **늘 오른끝**이다 [OWNER 2026-12-09 — 「같은 CDS 아이콘
            단추, 카드 머리의 같은 오른끝 자리」]. `right` 다음에 두므로 패널마다
            무엇이 오든 단추의 자리는 안 움직인다 — 자리가 흔들리면 「늘 거기
            있다」가 깨지고, 그러면 사람이 매번 찾는다.
            간격을 따로 안 적는다 — 이 줄의 `gap: 8` 이 이미 있다
            (`guards/spacing-scale` 의 `src/pm/book` 인라인 천장이 **딱 찼다**). */}
        {helpId ? <CardHelp id={helpId} title={title} extra={helpExtra} /> : null}
      </Box>
      {/* ★「왜 이것인가」 줄이 **여기 있었다** [D-32 ① · 2026-12-08] → 도움 단추
          뒤로 갔다 [OWNER 2026-12-09]. `line` 프롭은 부르는 자리가 0 이 되어
          **지웠다** — 쓰이지 않는 손잡이를 남기면 다음 사람이 그것을 길이라고
          읽는다. 적재물이 짠 그 문장은 `helpExtra` 로 도움 패널에 선다. */}
      <div
        ref={ref}
        style={{
          flexGrow: 1,
          minHeight: 0,
          overflowY: scroll ? 'auto' : 'hidden',
          overflowX: 'hidden',
        }}
      >
        {typeof children === 'function' ? children(bodyH) : children}
      </div>
    </Box>
  );
}

// ══════════════════════════════════════════════════════════════════════
// KPI 줄 — 칸마다 카드를 두지 않는다 (브리프 §5 「without per-KPI cards」)
// ══════════════════════════════════════════════════════════════════════
export type Kpi = {
  key: string;
  label: string;
  /** 이미 포맷된 글자 (`Stat` 규약과 같다). */
  value: string;
  tone?: 'up' | 'down';
  note?: string;
  /** 값 옆의 작은 선 — 목업의 KPI 줄. 수가 아니라 **방향**을 말한다. */
  spark?: readonly number[];
};

/** KPI 옆 작은 선. 축도 눈금도 없다 — 모양만 읽는 자리다.
 *  `big` 은 머리 KPI(칸 0) 전용 — 목업 실측 110×30, 나머지는 78×26. */
function Spark({ values, tone, big }: {
  values: readonly number[]; tone?: 'up' | 'down'; big?: boolean;
}) {
  const W = big ? 96 : 78;
  const H = big ? 28 : 26;
  if (values.length < 2) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const d = values
    .map((v, i) => `${i === 0 ? 'M' : 'L'} ${(i / (values.length - 1)) * W} ${H - ((v - lo) / span) * H}`)
    .join(' ');
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true"
         style={{ flexShrink: 0, overflow: 'visible' }}>
      <path d={d} fill="none" strokeWidth={1.2}
        stroke={tone ? signInk(tone === 'up' ? 1 : -1) : 'var(--color-fgMuted)'} />
    </svg>
  );
}

/**
 * 머리 지표 줄 — 실선 머리카락으로만 가른다. 숫자는 tabular.
 *
 * ★말줄임 금지(CLAUDE.md): 칸을 내용 폭으로 두고 `white-space: nowrap` 만 건다.
 *  좁아서 겹치면 칸을 줄이지 말고 **지표 수를 줄인다**.
 */
/** **이 수가 언제 것인가** — 머리 수가 서는 자리마다 붙는 꼬리표
 *  [OWNER 2026-12-07].
 *
 *  적재물을 되돌려 출하하는 날이 있다(오늘: 자료는 12-04 까지 있는데 북은
 *  12-02 판으로 간다). 그때 날짜를 안 적으면 보는 사람이 머리 수를 **오늘
 *  것으로 읽는다** — 탭 줄의 작은 기간 글자는 「구간」이지 「기준일」이 아니다.
 *
 *  KPI 띠의 `right` 슬롯에 선다(그 슬롯이 이미 그 자리를 위해 있다).
 *  색은 안 쓴다 — 이 줄에서 색을 가지는 것은 수뿐이다. */
export function AsOfTag({ date }: { date: string }) {
  return (
    <Box alignItems="baseline" style={{ gap: 4, whiteSpace: 'nowrap' }}>
      <Text as="span" font="legal" color="fgMuted">기준일</Text>
      <span className="sr-num" style={{ fontVariantNumeric: 'tabular-nums', fontSize: 13, fontWeight: 600 }}>
        {date}
      </span>
      <Text as="span" font="legal" color="fgMuted">종가</Text>
    </Box>
  );
}

export function KpiStrip({ items, right }: { items: readonly Kpi[]; right?: React.ReactNode }) {
  return (
    /* ★★★ **좁아지면 접힌다 — 사라지지 않는다** [OWNER 2026-12-08 · 결정 2].
     *
     * 이 줄은 일곱 칸이 전부 `flex-shrink: 0 · nowrap` 이었고, 바깥은
     * `overflow-x: hidden` 이다. 1280 에서 실측하면 **필요 1,458px / 상자
     * 1,230px** — 넘친 228px 이 **아무 말 없이 잘렸다.** 잘린 것은 기간 알약
     * (3M·1Y·전체)과 비용 줄이라, 1280 창에서는 그 손잡이가 **존재하지 않는
     * 것과 같았다**(창도 안 구르고 가로 스크롤도 없으니 알 길이 없다).
     *
     * 고르는 길은 셋뿐이었다: ①접는다 ②칸을 줄인다 ③가로로 구른다.
     * ②는 숫자를 말줄임으로 몰고(캐논 §말줄임 금지), ③은 패널 안 가로 스크롤
     * 금지(CLAUDE.md 4)다. 그래서 **접는다**.
     *
     * `height: 100%` → `minHeight: 100%` 로 바꾸는 것이 한 몸이다. 100% 로
     * 못박아 두면 둘째 줄이 설 자리가 없어 접기가 아무 일도 안 한다. 1920 에서는
     * 일곱 칸이 한 줄에 들어가므로 **아무것도 안 바뀐다**(실측으로 확인). */
    <Box
      alignItems="stretch"
      borderRadius={200}
      style={{
        minHeight: '100%',
        flexWrap: 'wrap',
        rowGap: 4,
        background: 'var(--sr-card)',
        border: '1px solid var(--sr-hairline, var(--color-bgLine))',
        paddingLeft: 12,
        paddingRight: 12,
      }}
    >
      {items.map((k, i) => (
        <Box
          key={k.key}
          flexDirection="column"
          justifyContent="center"
          style={{
            paddingRight: 16,
            paddingLeft: i === 0 ? 0 : 20,
            borderLeft: i === 0 ? undefined : '1px solid var(--sr-hairline, var(--color-bgLine))',
            whiteSpace: 'nowrap',
          }}
        >
          <Text as="span" font="legal" color="fgMuted">{k.label}</Text>
          {/* ★칸 0 은 **헤드라인**이다(목업 실측: 28/700, 나머지는 17/600) —
              「결합 북 Calmar」가 이 줄의 머리 수이고 나머지는 보조 지표다.
              하나로 두면 KPI 여섯이 전부 같은 무게로 읽혀 중요도가 안 보인다. */}
          <Box alignItems="baseline" style={{ gap: i === 0 ? 10 : 5 }}>
            <span
              className="sr-num"
              style={{
                fontSize: i === 0 ? 28 : 16,
                fontWeight: i === 0 ? 700 : 600,
                lineHeight: 1,
                fontVariantNumeric: 'tabular-nums',
                color: k.tone ? signInk(k.tone === 'up' ? 1 : -1) : 'var(--color-fg)',
              }}
            >
              {k.value}
            </span>
            {k.note ? <Text as="span" font="legal" color="fgMuted">{k.note}</Text> : null}
            {k.spark ? <Spark values={k.spark} tone={k.tone} big={i === 0} /> : null}
          </Box>
        </Box>
      ))}
      <Box style={{ flexGrow: 1 }} />
      <Box alignItems="center">{right}</Box>
    </Box>
  );
}

// ══════════════════════════════════════════════════════════════════════
// 비용 알약 — 앱 공용 `.sr-pillbtn`(32px·14/600) 을 그대로 쓴다
// ══════════════════════════════════════════════════════════════════════
export function CostPills({ value, onChange }: {
  value: CostMult;
  onChange: (v: CostMult) => void;
}) {
  return (
    <Box
      alignItems="center"
      style={{ gap: 4 }}
      role="group"
      aria-label="비용 배수"
    >
      <Text as="span" font="legal" color="fgMuted">비용</Text>
      {COST_MULTS.map((m) => (
        <button
          key={m}
          type="button"
          className="sr-pillbtn"
          aria-pressed={m === value}
          /* ★선택 칩이 채워지지 않던 결함 [2026-12-04 디자인 패스] —
             `type.css` 의 `.sr-pillbtn[data-on='true']` 는 **글자 "true"** 를
             보는데 여기가 빈 문자열(`''`)을 줬다. 속성은 섰지만 값이 안 맞아
             CSS 가 못 집었고, 선택 알약이 호버와 구별이 안 됐다(목업은 채운
             칩). `type.css` 는 공용 파일이라 못 고치므로 **여기서 값을 맞춘다**. */
          data-on={m === value ? 'true' : undefined}
          onClick={() => onChange(m)}
        >
          {`${m.toFixed(1)}×`}
        </button>
      ))}
    </Box>
  );
}

// ══════════════════════════════════════════════════════════════════════
// 한도 사용
// ══════════════════════════════════════════════════════════════════════
/**
 * 한도 한 줄 — **발산 막대**(diverging bar)[2026-12-04 디자인 패스 2].
 *
 * ‒부호 있는 축(순 DV01 류)은 **가운데가 0**이다. 채움은 가운데에서 값까지만
 *  나가고, 한도는 **양쪽**에 빨간 세로선 둘로 선다(목업 RV 「순델타 기여」줄
 *  실측: 두 눈금이 대칭으로 섰다). 첫 판은 채움을 왼쪽 끝에서부터 그렸는데
 *  그건 「부호 있는 수가 0 에서 갈린다」는 사실을 숨긴다.
 * ‒부호 없는 축(현금 같은 크기)은 그대로 **왼→오 단순 막대**다(아래쪽이
 *  요구한 그대로 — 「137억 / 1,000억 · 14%」).
 *
 * 한도 눈금 위치는 **한도가 반쪽 축의 75%**에 서도록 잡는다(목업 실측치를
 * 거슬러 푼 값) — 넘친 칸이 눈금 너머로 보일 여백 25%가 남는다.
 *
 * 라벨 열이 **고정폭**이라 여러 줄이 서도 막대 시작점이 계단지지 않는다
 * (CLAUDE.md 얼라인 §2 의 「고정폭 라벨 열」).
 */
export function LimitBar({ row, labelW = 86, color }: {
  row: LimitRow;
  labelW?: number;
  /* shortcut: `LimitRow` 에 전략 키가 없어 이 막대는 **제가 어느 전략인지
     모른다**. 지금은 옛 판처럼 RV 색이 기본이라 MR·Momentum 패널에서 틀린
     색으로 채워질 수 있다 — 호출부가 `color` 를 주기 전까지는 못 고친다.
     올릴 자리: `types.ts` 에 전략 키가 붙거나 호출부 셋(CombinedView·
     StrategyView)이 이 prop 을 넘겨줄 때. */
  color?: string;
}) {
  const ink = row.breach ? LIMIT_INK : (color ?? STRAT_COLOR.rv);
  const trackStyle: React.CSSProperties = {
    position: 'relative', flexGrow: 1, minWidth: 0, height: 6,
    background: 'var(--sr-control)', borderRadius: 999,
  };

  if (row.signed) {
    // 한도가 반쪽 축의 75%에 서도록 — 축 반폭 R = limit / 0.75
    const half = row.limit > 0 ? row.limit / 0.75 : Math.abs(row.value) * 1.25 || 1;
    const pct = (v: number) => Math.max(1, Math.min(99, 50 + (v / half) * 50));
    const valueAt = pct(row.value);
    const fillLeft = Math.min(50, valueAt);
    const fillWidth = Math.abs(valueAt - 50);
    const pctUsed = row.limit > 0 ? Math.round((Math.abs(row.value) / row.limit) * 100) : 0;
    const text = `${dv01(row.value, { sign: true })} ${row.value < 0 ? '숏' : '롱'} · ${pctUsed}%`;
    return (
      <Box alignItems="center" style={{ gap: 8, height: 22, whiteSpace: 'nowrap' }}>
        <Box style={{ width: labelW, flexShrink: 0 }}>
          <Text as="span" font="legal" color="fgMuted">{irsWord(row.label)}</Text>
        </Box>
        <div style={trackStyle}>
          {/* 0 선 — 가운데 기준선(옅은 선, 한도선과는 다른 결) */}
          <div style={{ position: 'absolute', left: '50%', top: -3, bottom: -3,
                        width: 1, background: 'var(--sr-hairline, var(--color-bgLine))' }} />
          <div style={{ position: 'absolute', left: `${fillLeft}%`, top: 0, bottom: 0,
                        width: `${fillWidth}%`, background: ink, borderRadius: 999 }} />
          {row.limit > 0 ? (
            <>
              <div style={{ position: 'absolute', left: `${pct(row.limit)}%`, top: -3, bottom: -3,
                            width: 2, background: LIMIT_INK, borderRadius: 1 }} />
              <div style={{ position: 'absolute', left: `${pct(-row.limit)}%`, top: -3, bottom: -3,
                            width: 2, background: LIMIT_INK, borderRadius: 1 }} />
            </>
          ) : null}
        </div>
        <span className="sr-num" style={{ flexShrink: 0, minWidth: 110, textAlign: 'right',
                fontVariantNumeric: 'tabular-nums', fontSize: 12, color: 'var(--color-fg)' }}>
          {text}
        </span>
      </Box>
    );
  }

  // 부호 없는 축 — 단순 왼→오 막대(현금·크레딧 비중 등).
  const fill = row.limit > 0 ? Math.max(0, Math.min(1, row.value / row.limit)) : 0;
  const pctUsed = row.limit > 0 ? Math.round(fill * 100) : 0;
  const text = row.unit === 'frac'
    ? pctChart(row.value)
    // 현금만 억이다. 양쪽 다 「억」을 붙이고 끝에 한도 사용률을 더한다
    // (목업 「960 / 1,000억」에 브리프의 「· 14%」를 더한 것).
    : `${eokRound(row.value)} / ${eokRound(row.limit)} · ${pctUsed}%`;
  return (
    <Box alignItems="center" style={{ gap: 8, height: 22, whiteSpace: 'nowrap' }}>
      <Box style={{ width: labelW, flexShrink: 0 }}>
        <Text as="span" font="legal" color="fgMuted">{irsWord(row.label)}</Text>
      </Box>
      <div style={trackStyle}>
        {/* 한도는 이 막대의 **분모**다(fill = value/limit) — 오른끝이 늘 한도라서
            거기 또 눈금을 그리면 늘 같은 자리에 선 하나가 고정으로 서는 것뿐이고
            정보가 없다. 발산 막대처럼 눈금이 「따로」 필요한 자리가 아니다. */}
        <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0,
                      width: `${fill * 100}%`, background: ink, borderRadius: 999 }} />
      </div>
      <span className="sr-num" style={{ flexShrink: 0, minWidth: 110, textAlign: 'right',
              fontVariantNumeric: 'tabular-nums', fontSize: 12, color: 'var(--color-fg)' }}>
        {text}
      </span>
    </Box>
  );
}

/**
 * 계기 하나 — 0~100 축에 지금 값과 표시 둘(기본 20·80).
 * 변동성 분위와 MR 다리에 같은 부품을 쓴다.
 */
export function Gauge({ label, pct, value, marks = [20, 80], tone, note }: {
  label: string;
  /** 0~100 */
  pct: number;
  /** 축 밑에 적는 글자(이미 포맷된 것). */
  value: string;
  marks?: readonly number[];
  tone?: string;
  note?: string;
}) {
  return (
    <Box flexDirection="column" style={{ gap: 2, minWidth: 0 }}>
      <Box alignItems="baseline" style={{ gap: 6, whiteSpace: 'nowrap' }}>
        <Text as="span" font="legal" color="fgMuted">{label}</Text>
        <Box style={{ flexGrow: 1 }} />
        <span className="sr-num" style={{ fontVariantNumeric: 'tabular-nums', fontSize: 12, color: tone ?? 'var(--color-fg)' }}>
          {value}
        </span>
      </Box>
      <div style={{ position: 'relative', height: 8, background: 'var(--sr-control)', borderRadius: 999 }}>
        {/* 80 위 / 20 아래 구역을 옅게 */}
        <div style={{ position: 'absolute', left: '80%', right: 0, top: 0, bottom: 0, background: LIMIT_INK, opacity: 0.16, borderRadius: '0 999px 999px 0' }} />
        <div style={{ position: 'absolute', left: 0, width: '20%', top: 0, bottom: 0, background: 'var(--sr-up)', opacity: 0.16, borderRadius: '999px 0 0 999px' }} />
        {marks.map((m) => (
          <div key={m} style={{ position: 'absolute', left: `${m}%`, top: -2, bottom: -2, width: 0, borderLeft: `1px dashed ${LIMIT_INK}` }} />
        ))}
        <div
          style={{
            position: 'absolute',
            left: `calc(${Math.max(0, Math.min(100, pct))}% - 1px)`,
            top: -3,
            bottom: -3,
            width: 2,
            background: tone ?? 'var(--color-fg)',
          }}
        />
      </div>
      {note ? <Text as="span" font="legal" color="fgMuted">{note}</Text> : null}
    </Box>
  );
}

/** 적재물 문구의 「오버레이」를 **IRS** 로 세운다 [OWNER 2026-12-04 15:48] —
 *  오버레이는 OTC IRS 이고 선물이 아니다. 백엔드 재적재 없이 고치는 자리라
 *  shortcut: 렌더 시점 치환, 다음 적재 때 문구 자체를 IRS 로 바꾸면 지운다. */
export function irsWord(s: string): string {
  return s.replace(/오버레이/g, 'IRS');
}

/* ★**`DecisionLine` 을 지웠다** [OWNER 2026-12-09].
 *
 * 패널 머리의 「결정 한 줄」이 도움 단추 뒤로 갔으므로(지시: 「카드 본문은
 * 제목·라벨·수·그림만 진다」) 부르는 자리가 **0** 이 됐다. 쓰이지 않는 부품을
 * 남기면 다음 사람이 그것을 길이라고 읽고 문장을 다시 패널에 세운다.
 *
 * 그 문장은 **안 잃었다** — 호출부가 `irsWord()` 를 거쳐 `Panel helpExtra` 로
 * 넘기고, 도움 패널의 「이 수의 전제」 칸이 세운다. `irsWord` 는 그래서 **남는다**
 * (바로 위 함수 — 적재물의 「오버레이」를 「IRS」로 세우는 그 치환이고, 걷으면
 * 낱말이 조용히 되돌아간다). */

/** 전략 색 점 + 이름. 범례와 표의 첫 칸이 같은 것을 쓴다. */
export function StratDot({ strategy, label }: { strategy: StrategyKey; label: string }) {
  return (
    <Box alignItems="center" style={{ gap: 4, whiteSpace: 'nowrap' }}>
      <span style={{ width: 8, height: 8, borderRadius: 2, background: STRAT_COLOR[strategy], flexShrink: 0 }} />
      <Text as="span" font="legal" color="fg">{label}</Text>
    </Box>
  );
}

/**
 * DV01·한도는 **만원/bp** 로 읽는다 [2026-12-04 오너].
 *
 * 억으로 적으면 데스크가 쓰는 자릿수(3,000만/bp)가 「0.30억」이 되어 **0 이 둘**
 * 붙은 채로 읽힌다 — 실측으로 한도 패널이 전부 「0.0x억」이었다. 현금만 억이다.
 *
 * ★셈은 `num.ts::dv01` 로 옮겼다(공용 숫자 모듈 — 브리프 TASK B). 이 이름은
 *  **그대로 둔다** — 다른 화면 넷이 지금 이 이름으로 임포트하고 있다.
 */
export const manBp = (v: number | null | undefined, sign = false): string =>
  dv01(v, { sign });

/** 「쓴 것 / 한도」 한 벌. */
export const manBpPair = (v: number, limit: number): string => dv01Pair(v, limit);

/** 몫(0~1)을 퍼센트 글자로(1 decimal). 비중 표가 다 이것을 쓴다. `num.ts::pctTable` 과 같다. */
export const pct1 = (v: number | null | undefined): string => pctTable(v);

/** 부호 있는 몫 — `+2.4%p` / `−6.0%p`. 재배분 칸이 쓴다. */
export const pctDelta = (v: number | null | undefined): string => {
  if (v == null) return '—';
  const s = (Math.abs(v) * 100).toFixed(1);
  return `${v < 0 ? MINUS : '+'}${s}%p`;
};
