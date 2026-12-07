'use client';

/* 그림 **위**에 고정으로 서서 커서 밑의 값을 읽는 한 줄 [OWNER 2026-09-21].
 *
 * ── 왜 떠 있는 카드를 걷었나 ───────────────────────────────────────────────
 * 종전의 `ReadoutCard` 는 그림 안에 `position: absolute` 로 떠서 커서를
 * 따라다녔다. 트레이더 보고: **카드가 그림을 가린다.** 실측으로도 그 편이
 * 맞다 — 카드는 세로 약 220px 인데 오버뷰 열의 그림은 200px, 백테스트 아래
 * 차트는 140px 이라 «그림보다 큰 툴팁» 이었고, 최근 날짜를 짚을수록 가장
 * 중요한 구간을 덮었다.
 *
 * 가리지 않게 하는 방법은 자리를 더 잘 잡는 것이 아니라 **그림 밖으로 내보내는
 * 것**이다. 자리를 잡는 쪽으로 가면 카드가 커서를 피해 다니고, 피해 다니는
 * 것은 읽는 동안 글자가 움직인다는 뜻이다.
 *
 * ── 그래서 이 줄은 **안 움직인다** ─────────────────────────────────────────
 * 자리도 높이도 칸 폭도 고정이다. 커서를 움직이면 **글자만** 바뀐다. 커서가
 * 그림 밖이면 마지막 봉을 읽는다 — «비어 있는 상태» 가 없다는 뜻이고, 그래서
 * 줄이 생겼다 사라지며 그림 높이를 흔드는 일이 없다.
 *
 * ── 범례를 흡수한다 [OWNER 2026-09-21] ─────────────────────────────────────
 * 종전에는 그림 아래에 «누를 수 있는 범례»(CD·기준금리·MA 칩)가 따로 한 줄
 * 있었다. 그 범례가 존재하는 이유로 적혀 있던 문장이 «지금 그려진 것과 끄는
 * 손잡이가 한 자리에 있으면 둘이 갈릴 수가 없다» 인데, **값**은 그 자리에
 * 없었다. 셋을 한 칸에 모은다: 견본(그려진 색) · 이름(끄는 손잡이) · 값.
 * 아래 한 줄이 빠지므로 그림이 스트립에 내준 높이를 도로 받는다.
 *
 * ── CDS 부품 ───────────────────────────────────────────────────────────────
 * `HStack`/`Box`(layout) · `Text font="label2"`(typography) · `Pressable`
 * (system, 누를 수 있는 칸). CDS `Legend`(visualizations/chart)는 **못 쓴다** —
 * `useCartesianChartContext()` 를 부르는데(`Legend.js:36`) 그 컨텍스트는 CDS
 * `CartesianChart` 안에만 있고 이 앱의 차트는 `lightweight-charts` 다.
 */

import { useEffect, useRef, useState } from 'react';

import { Box, HStack } from '@coinbase/cds-web/layout';
import { Tooltip } from '@coinbase/cds-web/overlays';
import { Pressable } from '@coinbase/cds-web/system';
import { Text } from '@coinbase/cds-web/typography';

import { directionClass, directionGlyph, unsignedDelta } from '@/table/tint';

/** 줄의 높이. **상수여야 한다** — `fill` 로 그리는 화면이 그림 높이를 «남는
 *  만큼» 으로 재기 때문에, 이 값이 흔들리면 그림도 같이 흔들린다
 *  (`ui/BottomStrip.tsx::STRIP_H` 가 같은 이유로 상수다).
 *
 *  22 → **26** [디자인 감사 2026-10-21]. 이 줄의 계열 칸은 `<button>` 이고
 *  20px 이었다 — §2.5.8 과 `CLAUDE.md` §키보드6 의 24px 미달이다. 판정만
 *  덧대는 표준 해법은 여기서 못 쓴다(`type.css` 의 `.sr-strip-series` 주석:
 *  가로 밀기 때문에 `overflow-y` 가 `hidden` 으로 계산돼 판정이 잘린다).
 *  그래서 칸을 24 로 키웠고 줄은 그만큼 26 이 됐다 — 그림이 4px 줄어든다. */
export const READOUT_STRIP_H = 26;

/**
 * 한 칸. 이름 옆에 값이 오고, 그려진 선이 있으면 그 색 견본이 앞에 선다.
 *
 * `chars` 는 **값이 들어갈 자리를 미리 비워 두는 수**다. 서식이 고정 자릿수라
 * (`fmtLevel`: `%` 4자리) 같은 계열의 값은 정수부만큼만 길이가 다르고, 그
 * 최대치는 **보이는 구간의 고·저를 같은 서식에 통과시키면** 나온다. 호출부가
 * 그걸 재서 준다(`slotChars`). 이게 없으면 3.9950 → 12.0100 으로 짚는 순간
 * 오른쪽 칸들이 한 글자씩 밀린다.
 */
export type StripSlot = {
  key: string;
  label: string;
  value: string;
  /** 그려진 선의 색. 없으면 견본 없이 이름만(날짜·당일 변화가 그렇다). */
  color?: string;
  /** 견본의 잉크 — 선의 무게 사다리를 그대로 든다. */
  opacity?: number;
  /** 값이 차지할 글자 수. `slotChars` 로 잰다. */
  chars?: number;
  /** 누를 수 있는 칸인가. 주면 칸 전체가 그 계열의 토글이 된다. */
  toggle?: { on: boolean; onToggle: () => void };
  /**
   * 좁아질 때 **값을 먼저 내려놓는 순서**. 큰 수가 먼저 내려간다.
   * 안 주면 어떤 폭에서도 값이 남는다(레벨).
   *
   * 내려놓는 것은 **값뿐이고 견본과 이름은 남는다** [OWNER 2026-09-21] —
   * 이 줄이 범례이기도 해서, 칸을 통째로 떨구면 좁은 창에서 그 계열을 켜고
   * 끌 길이 없어진다. 잊는 것은 숫자뿐이고 그건 창을 키우면 돌아온다.
   *
   * 여섯 단인 이유는 실측이다 [2026-09-21 브라우저]: MA 를 다섯 다 켜면
   * 떨굴 수 있는 칸이 일곱(MA 다섯 + 기준선 둘)이라 네 단으로는 모자랐다.
   */
  drop?: 1 | 2 | 3 | 4 | 5 | 6;
};

/** 값이 들어갈 자리를 **보이는 구간의 극단**으로 잰다 — 손으로 센 수가 아니다. */
export function slotChars(fmt: (v: number) => string, ...bounds: (number | null | undefined)[]) {
  let n = 1;
  for (const b of bounds) {
    if (b == null) continue;
    n = Math.max(n, fmt(b).length);
  }
  return n;
}

function SlotBody({ s }: { s: StripSlot }) {
  return (
    <>
      {s.color ? (
        /* 견본은 **그려진 선 그대로**다 — 아래 범례가 지던 그 규칙이고, 부품도
           그때 쓰던 `.sr-casedash` 그대로다(같은 모양을 손으로 다시 만들지
           않는다). 끈 계열은 흐려져 «있지만 지금은 안 그린다» 가 읽힌다. */
        <span
          className="sr-casedash"
          style={{
            background: s.color,
            opacity: s.toggle && !s.toggle.on ? 0.3 : (s.opacity ?? 1),
          }}
        />
      ) : null}
      <Text as="span" font="label2" color="fgMuted" noWrap>
        {s.label}
      </Text>
      <Text as="span" font="label2" tabularNumbers noWrap className="sr-strip-v">
        {s.value}
      </Text>
    </>
  );
}

/**
 * 한 줄 리드아웃. **그림 밖**에 서고, 커서가 없으면 마지막 봉을 읽는다.
 *
 * `change` 를 따로 받는 이유는 뜻이다 — 위의 칸들은 축에서 읽은 **레벨**이고
 * 이것은 **변화**다. 카드 시절에도 색을 가지는 줄은 이것 하나뿐이었고 그
 * 규칙은 그대로 산다(레벨은 방향이 없으므로 잉크다).
 */
/** 계열 칸이 **몇 줄까지** 접힐 수 있나 [OWNER 2026-12-07].
 *
 *  한 줄로는 MA 다섯을 다 켠 화면이 안 들어간다(실측: 1920 에서 카드 하나당
 *  +288~347px 넘쳤다). 두 줄까지 허용하고, 그래도 모자라면 아래 «+N» 으로 접는다.
 *  세 줄을 안 주는 까닭은 그림이다 — 줄마다 24px 씩 그림에서 가져간다. */
const MAX_ROWS = 2;
const ROW_GAP = 2;
const ROW_H = 24;
/** 두 줄까지의 바깥 높이. 칸 24 + 줄 간격 2. */
export const READOUT_STRIP_MAX_H = MAX_ROWS * ROW_H + (MAX_ROWS - 1) * ROW_GAP;

/**
 * 칸들이 주어진 높이에 **안 들어가면** 접는다 — 켜진 것만 세우고 나머지는 «+N».
 *
 * ## 왜 재야 하나
 *
 * 켤 수 있는 계열 수가 변수라(MA 다섯 + 기준선 둘 + 주선) 분기점으로는 못 맞춘다 —
 * `type.css` 의 그 실측 주석이 2026-09-21 에 같은 결론을 냈고, 그때의 답은
 * «옆으로 밀기» 였다. 오너가 2026-12-07 에 그 결정을 뒤집었다(패널 안에서
 * 가로로 구르지 않는다) — 그래서 답이 «접기» 로 바뀌었고, 접으려면 **재야 한다**.
 *
 * ## 한 번 접으면 다시 안 재는 까닭
 *
 * 접으면 자리가 남는다 → 「들어간다」 → 펴면 또 넘친다. 그 진동을 막으려고
 * **판정은 폭마다 한 번**이다: 폭이 바뀔 때만 다시 전부 세워 재고 판정한다.
 * (`ResizeObserver` 만 믿지 않는다 — 즉시 한 번 잰다. `FloatingWindow` 의 그 규칙.)
 */
function useOverflowFold(deps: unknown) {
  const ref = useRef<HTMLDivElement | null>(null);
  /** `null` = 아직 안 쟀다(전부 세워 보는 판) · 수 = **몇 칸까지** 세울 수 있나. */
  const [cap, setCap] = useState<number | null>(null);
  const widthRef = useRef(0);
  /** 마지막으로 잰 **칸 목록의 모양**. 바뀌면 판정을 버린다.
   *
   *  ★처음에는 `useEffect(() => setCap(null), [deps])` 를 따로 뒀다가 **교착**에
   *   빠졌다: 마운트 때 두 효과가 같은 커밋에서 돌아 `setCap(1)` 다음에
   *   `setCap(null)` 이 덮고, 값이 `null → null` 이라 의존성이 안 바뀌어 **측정
   *   효과가 다시 안 돌았다**. 그래서 `cap` 은 영영 `null` 이고 접힘은 한 번도
   *   일어나지 않았다(실측: `data-cap="null"` · 1100px 에서 156px 잘림).
   *   초기화를 **같은 효과 안**에서 하면 그 경합이 없다. */
  const keyRef = useRef(deps);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (keyRef.current !== deps) {
      keyRef.current = deps;
      setCap(null);
      return;
    }

    if (cap === null) {
      /* ★**자리를 센다** — 켜짐/꺼짐이 아니라 폭이다 [고침 2026-12-07].
       *
       * 첫 판은 「꺼진 계열만 숨긴다」였다. 그러면 **전부 켠 화면에서는 숨길 것이
       * 없어** 넘침이 그대로 잘린다 — 1100px 실측에서 칸 여덟이 여덟 줄이 되어
       * 156px 이 잘려 있었고 «+N» 은 서지 않았다. 구름을 없애고 잘림을 만든 셈이다.
       *
       * 그래서 재는 것은 **용량**이다: 전부 세운 판에서 칸마다의 `offsetTop` 을
       * 읽어 **두 줄 안에 든 칸**을 센다. 한 번의 측정으로 끝나므로 되먹임이 없다.
       * «+N» 자신도 자리를 차지하니 한 칸을 비워 둔다. */
      const chips = Array.from(el.querySelectorAll<HTMLElement>('.sr-strip-slot'));
      if (chips.length === 0) return;
      const tops = [...new Set(chips.map((c) => Math.round(c.offsetTop)))].sort((a, b) => a - b);
      const limit = tops.length <= MAX_ROWS ? Infinity : tops[MAX_ROWS];
      const fits = chips.filter((c) => Math.round(c.offsetTop) < limit).length;
      setCap(fits >= chips.length ? chips.length : Math.max(1, fits - 1));
    }

    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      if (Math.abs(w - widthRef.current) < 1) return;
      widthRef.current = w;
      setCap(null);               // 폭이 바뀌었다 → 다시 전부 세워 재겠다
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [cap, deps]);

  return [ref, cap] as const;
}

export function ChartReadoutStrip({
  date,
  slots,
  change,
  ariaLabel,
}: {
  date: string;
  slots: readonly StripSlot[];
  /** 부호 있는 변화 — 이미 단위까지 붙은 글자와, 색·화살표를 고를 원래 수. */
  change?: { label: string; text: string; v: number | null };
  ariaLabel?: string;
}) {
  /* 접힘 판정은 **칸 목록이 바뀔 때마다** 다시 한다 — 열쇠는 켜짐까지 포함한 모양. */
  const foldKey = slots.map((s) => `${s.key}:${s.toggle ? (s.toggle.on ? 1 : 0) : '-'}`).join('|');
  const [seriesRef, cap] = useOverflowFold(foldKey);
  /** 사람이 «+N» 을 눌러 접힘을 덮었나. 칸 목록이 바뀌면 되돌아간다. */
  const [forceOpen, setForceOpen] = useState(false);
  useEffect(() => { setForceOpen(false); }, [foldKey]);

  /* 자리가 모자라면 **꺼진 계열을 먼저** 숨긴다 — 꺼진 것은 그림에 없으므로
     읽을 것이 없고, 켜진 것은 지금 그려지는 선이다. 그래도 모자라면 켜진 것도
     뒤에서부터 숨긴다(잘리는 것보다 낫다 — 잘린 칸은 **있는지도 모른다**).
     토글이 없는 칸(날짜·레벨 같은 사실)은 손잡이가 아니라 내용이라 안 숨긴다. */
  const fold = cap !== null && cap < slots.length && !forceOpen;
  const hidden: StripSlot[] = [];
  if (fold) {
    /* 숨기는 순서: **꺼진 계열 → 나머지**, 둘 다 뒤에서부터.
       ★「토글이 있는 칸만」으로 적었다가 한 번 틀렸다 — 이 줄의 칸이 **토글이
        아닌 표면도 있다**(Main 의 세 카드가 그렇다). 그때 숨길 후보가 비어
        접힘이 아무 일도 안 하고 156px 이 잘린 채로 남았다(1100px 실측).
        이 상자 안에 있는 것은 전부 계열 칸이다 — 날짜·당일 변화는 바깥에 산다. */
    const order = [
      ...slots.filter((s) => s.toggle && !s.toggle.on).reverse(),
      ...slots.filter((s) => !(s.toggle && !s.toggle.on)).reverse(),
    ];
    for (const s of order) {
      if (slots.length - hidden.length <= (cap as number)) break;
      hidden.push(s);
    }
  }
  const shown = hidden.length ? slots.filter((s) => !hidden.includes(s)) : slots;

  return (
    <HStack
      className="sr-readout-strip"
      alignItems="center"
      gap={1.5}
      paddingX={2}
      /* ★고정 높이 → **최소 높이** [OWNER 2026-12-07]. 계열 칸이 두 줄로 접힐 수
         있게 됐으므로 줄 높이가 26 또는 50 이다. 그림은 남는 높이를 받으므로
         두 줄일 때 24px 짧아진다 — 그 값이 「가로로 안 구른다」의 가격이다. */
      minHeight={READOUT_STRIP_H}
      flexShrink={0}
      /* 낭독은 차트가 이미 `aria-live` 로 진다(`TimeChart.hoverLabel`). 이 줄은
         그 문장의 **눈으로 읽는 판**이라 두 번 읽히면 안 된다. */
      aria-hidden="true"
      aria-label={ariaLabel}
    >
      <Text as="span" font="label2" tabularNumbers noWrap>
        {date}
      </Text>
      {/* ── 가운데만 줄어든다 ────────────────────────────────────────────────
          **실측에서 나온 구조다** [2026-09-21 브라우저]: MA 다섯을 다 켠 화면에서
          칸이 열이 되자 `당일 변화` 가 오른쪽 끝으로 밀려 잘렸다. 폭 분기점을
          더 촘촘히 잡는 것으로는 못 고친다 — 켤 수 있는 계열 수가 변수라 어떤
          분기점을 잡아도 어떤 조합에서는 넘친다.

          그래서 «항상 보인다» 를 분기점이 아니라 **구조**로 만든다: 날짜·레벨과
          당일 변화는 줄어들지 않는 자리에 두고, 계열 칸들만 `min-width: 0` 인
          가운데 영역에서 줄어든다. 분기점 사다리는 그 안에서 «값부터 지우는»
          우아한 축소를 맡는다.

          ★**넘칠 때의 답이 바뀌었다** [OWNER 2026-12-07]: 2026-09-21 의 답은
          «옆으로 밀기»(`overflow-x: auto`)였는데, 오너 규칙 「패널 안에서 가로로
          구르지 않는다」가 그 결정을 덮었다. 지금은 **접는다** — 두 줄까지 접히고,
          그래도 모자라면 **켜진 계열만** 세우고 나머지는 «+N» 한 칸에 담아
          툴팁으로 센다. 미는 것과 달리 손이 닿지 않는 칸이 생기므로, 그 칸을
          **누르면 다 펴진다**(아래 `+N` 의 `onClick`). */}
      {/* ★여기만 **맨 `div`** 다 — CDS `Box` 는 DOM ref 를 넘겨주지 않아서
          `ref` 가 영영 `null` 이었고, 그래서 **접힘 판정이 한 번도 안 돌았다**
          (1100px 실측: 칸 여덟이 여덟 줄 · 156px 잘림 · «+N» 없음, 그런데도
          조용했다). 이 상자는 모양을 전부 `type.css` 의 `.sr-strip-series` 에서
          받으므로 `Box` 가 하는 일이 없다 — 재야 하는 상자라 맨 `div` 로 둔다. */}
      <div className="sr-strip-series" ref={seriesRef}>
      {shown.map((s) =>
        s.toggle ? (
          <Pressable
            key={s.key}
            className="sr-strip-slot"
            data-drop={s.drop}
            style={s.chars ? { ['--sr-strip-ch' as string]: `${s.chars}ch` } : undefined}
            accessibilityLabel={`${s.label} ${s.toggle.on ? '끄기' : '켜기'}`}
            onClick={s.toggle.onToggle}
            noScaleOnPress
            /* 바탕·테두리·활자는 `.sr-strip-slot` 이 지운다 — `Pressable` 은
               `button` 이라 UA 기본이 붙고, 그걸 style prop 으로 지우려면
               `background="transparent"` 같은 **토큰 아닌 값**을 써야 한다
               (`guards/contrast.test.ts` 가 바로 그걸 잡는다). 칸 넷이 같은
               모양이어야 하므로 리셋은 한 클래스가 진다. */
          >
            <SlotBody s={s} />
          </Pressable>
        ) : (
          <Box
            key={s.key}
            className="sr-strip-slot"
            data-drop={s.drop}
            style={s.chars ? { ['--sr-strip-ch' as string]: `${s.chars}ch` } : undefined}
          >
            <SlotBody s={s} />
          </Box>
        ),
      )}
      {hidden.length ? (
        /* 접힌 칸들 — **수와 이름을 둘 다** 말한다. 「+3」만 서면 무엇이 숨었는지
           알 길이 없고, 그러면 그 계열은 좁은 창에서 없는 기능이 된다.
           툴팁은 마우스와 **키보드 초점** 둘 다에 열린다(`Info`·`ThHelp` 와 같은
           CDS `Tooltip` — 루트 `PortalProvider` 가 담는다). 그리고 **누르면 다
           펴진다**: 접힘은 자리가 없다는 사실이고, 사람이 그 사실을 덮을 수 있다. */
        <Tooltip
          content={(
            <Text font="legal" as="span">
              {`자리가 없어 접은 계열 ${hidden.length}개 — ${hidden.map((h) => h.label).join(' · ')}`}
            </Text>
          )}
          maxWidth={280}
          placement="bottom"
        >
          <Pressable
            className="sr-strip-slot sr-strip-more"
            accessibilityLabel={`접은 계열 ${hidden.length}개 모두 펴기 — ${hidden.map((h) => h.label).join(', ')}`}
            onClick={() => setForceOpen(true)}
            noScaleOnPress
          >
            <Text as="span" font="label2" color="fgMuted" noWrap>
              {`+${hidden.length}`}
            </Text>
          </Pressable>
        </Tooltip>
      ) : null}
      </div>
      {change ? (
        /* 네 부품 한 벌 — `directionClass` + `directionGlyph` + `unsignedDelta`,
           그리고 단위. 표의 변화 셀과 **같은 문법**이라 한 화면에서 같은 양이
           두 어휘로 말해지지 않는다(CLAUDE.md 캐논 «변화 셀»).
           틴트 배경만 안 쓴다: 이 줄은 셀이 아니라 글줄이고, 칸마다 배경이
           들어오면 고정 높이 한 줄이 알약 띠로 읽힌다. */
        <Box className="sr-strip-slot sr-strip-change">
          <Text as="span" font="label2" color="fgMuted" noWrap>
            {change.label}
          </Text>
          <Text
            as="span"
            font="label2"
            tabularNumbers
            noWrap
            className={`sr-strip-v ${directionClass(change.v)}`}
          >
            {directionGlyph(change.v)} {unsignedDelta(change.text)}
          </Text>
        </Box>
      ) : null}
    </HStack>
  );
}
