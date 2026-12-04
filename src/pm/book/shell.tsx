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

import { MINUS, eok, signInk } from '@/pm/trading/fmt';

import { COST_MULTS, type CostMult, type LimitRow, type StrategyKey } from './types';

/** 전략 색 — 토큰에서만 온다(hex 는 `theme/direction.css` 에만). */
export const STRAT_COLOR: Record<StrategyKey, string> = {
  rv: 'var(--sr-strat-rv)',
  mr: 'var(--sr-strat-mr)',
  momentum: 'var(--sr-strat-momentum)',
};

/** 한도·문턱 선은 **점선 빨강**이다(브리프 §5). 방향색의 그 빨강을 쓴다. */
export const LIMIT_INK = 'var(--sr-down)';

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
      setH(Math.max(240, Math.floor(window.innerHeight - top - BOTTOM_PAD)));
    };
    measure();
    window.addEventListener('resize', measure);
    // 내비가 접히거나 글꼴이 늦게 와서 위치가 바뀌는 자리를 잡는다
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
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
};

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
          {m === 1 ? '1.0×' : `${m}×`}
        </button>
      ))}
    </Box>
  );
}

// ══════════════════════════════════════════════════════════════════════
// 한도 사용
// ══════════════════════════════════════════════════════════════════════
function limitText(r: LimitRow): string {
  if (r.unit === 'frac') return `${(r.value * 100).toFixed(1)}%`;
  if (r.unit === 'krw') return eok(r.value);
  return eok(r.value);
}

/**
 * 한도 한 줄.
 *
 * `signed` 면 축이 **±한도의 4/3** 로 펴지고(브리프: −4,000..+4,000 에 ±3,000 표시)
 * 0 이 가운데 선다. 아니면 0..한도 다.
 * 한도선은 **점선 빨강**이고, 넘으면 막대가 그 색이 된다.
 */
export function LimitBar({ row, height = 26 }: { row: LimitRow; height?: number }) {
  const span = row.signed ? (row.limit * 4) / 3 : row.limit;
  const frac = Math.max(-1, Math.min(1, row.value / (span || 1)));
  const barInk = row.breach ? LIMIT_INK : 'var(--color-fg)';
  const markPct = row.signed ? (row.limit / span) * 50 : 100;
  return (
    <Box flexDirection="column" style={{ gap: 2 }}>
      <Box alignItems="baseline" style={{ gap: 6, whiteSpace: 'nowrap' }}>
        <Text as="span" font="legal" color="fgMuted">{row.label}</Text>
        <Box style={{ flexGrow: 1 }} />
        <span className="sr-num" style={{ fontVariantNumeric: 'tabular-nums', fontSize: 12, color: barInk }}>
          {limitText(row)}
        </span>
        <Text as="span" font="legal" color="fgMuted">
          {`/ ${row.unit === 'frac' ? `${(row.limit * 100).toFixed(0)}%` : eok(row.limit)}`}
        </Text>
      </Box>
      <div style={{ position: 'relative', height, background: 'var(--sr-control)', borderRadius: 3 }}>
        {/* 0 선 — 부호 있는 축에서만 */}
        {row.signed ? (
          <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, background: 'var(--color-bgLine)' }} />
        ) : null}
        {/* 막대 */}
        <div
          style={{
            position: 'absolute',
            top: 4,
            bottom: 4,
            borderRadius: 2,
            background: barInk,
            opacity: 0.85,
            ...(row.signed
              ? frac >= 0
                ? { left: '50%', width: `${frac * 50}%` }
                : { right: '50%', width: `${-frac * 50}%` }
              : { left: 0, width: `${Math.max(0, frac) * 100}%` }),
          }}
        />
        {/* 한도 표시 — 점선 빨강 */}
        {row.signed ? (
          <>
            <LimitMark left={`${50 + markPct}%`} />
            <LimitMark left={`${50 - markPct}%`} />
          </>
        ) : (
          <LimitMark left="100%" />
        )}
      </div>
    </Box>
  );
}

function LimitMark({ left }: { left: string }) {
  return (
    <div
      style={{
        position: 'absolute',
        left,
        top: -1,
        bottom: -1,
        width: 0,
        borderLeft: `1px dashed ${LIMIT_INK}`,
      }}
    />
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

/** 몫(0~1)을 퍼센트 글자로. 비중 표가 다 이것을 쓴다. */
export const pct1 = (v: number | null | undefined): string =>
  v == null ? '—' : `${(v * 100).toFixed(1)}%`;

/** 부호 있는 몫 — `+2.4%p` / `−6.0%p`. 재배분 칸이 쓴다. */
export const pctDelta = (v: number | null | undefined): string => {
  if (v == null) return '—';
  const s = (Math.abs(v) * 100).toFixed(1);
  return `${v < 0 ? MINUS : '+'}${s}%p`;
};
