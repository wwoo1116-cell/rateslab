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
const HEAD_H = 22;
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
    const strip = document.querySelector('.sr-strip');
    if (strip) ro.observe(strip);          // 띠가 접히면 다시 잰다
    return () => {
      window.removeEventListener('resize', measure);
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
  const kpiH = 56;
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
export function Panel({ title, note, right, grow = 1, scroll = false, children }: {
  title: string;
  note?: string;
  right?: React.ReactNode;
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
      </Box>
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

/** KPI 옆 작은 선. 축도 눈금도 없다 — 모양만 읽는 자리다. */
function Spark({ values, tone }: { values: readonly number[]; tone?: 'up' | 'down' }) {
  const W = 78;
  const H = 26;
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
export function KpiStrip({ items, right }: { items: readonly Kpi[]; right?: React.ReactNode }) {
  return (
    <Box
      alignItems="stretch"
      borderRadius={200}
      style={{
        height: '100%',
        background: 'var(--sr-card)',
        border: '1px solid var(--sr-hairline, var(--color-bgLine))',
        paddingLeft: 14,
        paddingRight: 14,
      }}
    >
      {items.map((k, i) => (
        <Box
          key={k.key}
          flexDirection="column"
          justifyContent="center"
          style={{
            paddingRight: 20,
            paddingLeft: i === 0 ? 0 : 20,
            borderLeft: i === 0 ? undefined : '1px solid var(--sr-hairline, var(--color-bgLine))',
            whiteSpace: 'nowrap',
          }}
        >
          <Text as="span" font="legal" color="fgMuted">{k.label}</Text>
          <Box alignItems="baseline" style={{ gap: 5 }}>
            <span
              className="sr-num"
              style={{
                fontSize: 17,
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
                color: k.tone ? signInk(k.tone === 'up' ? 1 : -1) : 'var(--color-fg)',
              }}
            >
              {k.value}
            </span>
            {k.note ? <Text as="span" font="legal" color="fgMuted">{k.note}</Text> : null}
            {k.spark ? <Spark values={k.spark} tone={k.tone} /> : null}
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
          data-on={m === value ? '' : undefined}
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
 * 한도 한 줄 — **목업의 얇은 막대 게이지** [2026-12-04 디자인 패스].
 *
 *     라벨          ▓▓▓▓▓▓▌░░░░░        +1,000만
 *                         ↑ 빨간 한도 눈금
 *
 * 앞판은 눈금이 **거의 안 보였다**(오너 지적). 바뀐 것 셋:
 *   (1) 채운 칸을 **진한 면**으로 — 1px 선이 아니라 6px 막대
 *   (2) 한도 눈금을 **빨간 2px 세로선**으로(점선은 이 두께에서 안 보인다)
 *   (3) 수를 **만원/bp** 로 오른쪽에 — 「0.30억」이 아니라 「3,000만」
 *
 * 라벨 열이 **고정폭**이라 여러 줄이 서도 막대 시작점이 계단지지 않는다
 * (CLAUDE.md 얼라인 §2 의 「고정폭 라벨 열」).
 */
export function LimitBar({ row, labelW = 86 }: { row: LimitRow; labelW?: number }) {
  const frac = row.limit > 0 ? row.value / row.limit : 0;
  // 부호 있는 축은 한도를 폭의 4/5 에 둔다 — 넘친 칸이 보일 자리를 남긴다
  const span = row.signed ? 1.25 : 1.0;
  const fill = Math.max(0, Math.min(1, Math.abs(frac) / span));
  const markAt = (1 / span) * 100;
  const ink = row.breach ? LIMIT_INK : 'var(--sr-strat-rv)';
  const text = row.unit === 'frac'
    ? `${(row.value * 100).toFixed(0)}%`
    : row.unit === 'krw'
      // 현금만 억이다. 소수를 떼고 천단위를 넣는다(목업 「960 / 1,000억」) —
      // 「273.62억 / 1000.00억」은 자릿수가 눈에 안 들어온다.
      ? `${Math.round(row.value / 1e8).toLocaleString('en-US')} / `
        + `${Math.round(row.limit / 1e8).toLocaleString('en-US')}억`
      : manBp(row.value, row.signed);
  return (
    <Box alignItems="center" style={{ gap: 8, height: 22, whiteSpace: 'nowrap' }}>
      <Box style={{ width: labelW, flexShrink: 0 }}>
        <Text as="span" font="legal" color="fgMuted">{row.label}</Text>
      </Box>
      <div style={{ position: 'relative', flexGrow: 1, minWidth: 0, height: 6,
                    background: 'var(--sr-control)', borderRadius: 999 }}>
        <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0,
                      width: `${fill * 100}%`, background: ink, borderRadius: 999 }} />
        {row.limit > 0 ? (
          <div style={{ position: 'absolute', left: `${markAt}%`, top: -3, bottom: -3,
                        width: 2, background: LIMIT_INK, borderRadius: 1 }} />
        ) : null}
      </div>
      <span className="sr-num" style={{ flexShrink: 0, minWidth: 96, textAlign: 'right',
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
    <Box flexDirection="column" style={{ gap: 3, minWidth: 0 }}>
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

/** 전략 색 점 + 이름. 범례와 표의 첫 칸이 같은 것을 쓴다. */
export function StratDot({ strategy, label }: { strategy: StrategyKey; label: string }) {
  return (
    <Box alignItems="center" style={{ gap: 5, whiteSpace: 'nowrap' }}>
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
 * 탭 넷이 **이 함수 하나**를 쓴다(목업: 「357만 / 3,000만」).
 */
export const manBp = (v: number | null | undefined, sign = false): string => {
  if (v == null) return '—';
  const man = Math.round(v / 1e4);
  const s = Math.abs(man).toLocaleString('en-US');
  if (!sign) return `${man < 0 ? MINUS : ''}${s}만`;
  return `${man < 0 ? MINUS : '+'}${s}만`;
};

/** 「쓴 것 / 한도」 한 벌. */
export const manBpPair = (v: number, limit: number): string =>
  `${manBp(v)} / ${manBp(limit)}`;

/** 몫(0~1)을 퍼센트 글자로. 비중 표가 다 이것을 쓴다. */
export const pct1 = (v: number | null | undefined): string =>
  v == null ? '—' : `${(v * 100).toFixed(1)}%`;

/** 부호 있는 몫 — `+2.4%p` / `−6.0%p`. 재배분 칸이 쓴다. */
export const pctDelta = (v: number | null | undefined): string => {
  if (v == null) return '—';
  const s = (Math.abs(v) * 100).toFixed(1);
  return `${v < 0 ? MINUS : '+'}${s}%p`;
};
