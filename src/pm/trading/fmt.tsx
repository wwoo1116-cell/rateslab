'use client';

/* Portfolio Trading 의 공용 글자·칸 [2026-12-03].
 *
 * 두 모드(백테스트·시뮬레이션)가 같은 표 문법을 쓰므로 한자리에 둔다 — 두 벌이
 * 되면 한쪽만 낡는다(캐논 규칙 1).
 */

import { HStack, VStack } from '@coinbase/cds-web/layout';
import { TableCell } from '@coinbase/cds-web/tables';
import { Text } from '@coinbase/cds-web/typography';

import { CardHelp } from '@/ui/CardHelp';
import { directionClass } from '@/table/tint';
import { tintFor } from '@/theme/tint';

/** 결합 방식의 이름 — **화면에서는 「A Composite」다** [지시 2026-12-03:
 *  「Method is written "A Composite" — never 콤포지트」].
 *
 *  ★구운 JSON 의 `label` 을 안 쓴다. 굽는 쪽이 「A 콤포지트」라 적어 두었고,
 *   그 글자를 화면이 그대로 세우면 지시가 깨진다. 이름은 `method` 에서 **면이**
 *   만든다 — 그러면 JSON 이 다시 구워져도 화면의 말이 안 바뀐다. */
export const METHOD_LABEL: Record<'A' | 'C', string> = {
  A: 'A Composite',
  C: 'C 변동성 타이밍',
};

/** 세그먼트의 **밝은 결** [지시 2026-12-03: 「light track, white selected pill ·
 *  No black pills anywhere」].
 *
 * CDS `SegmentedTabs` 기본은 `activeBackground='bgInverse'` = **검정 알약**이고
 * (`esm/tabs/SegmentedTabs.js:23`) 이 리포 캐논도 「활성 컨트롤은 잉크」라 적는다
 * (`type.css` 의 `.sr-tabs-neutral` 머리). 이 화면만 반대로 간다.
 *
 * 고치는 자리가 **CDS 변수**인 까닭: 알약 배경은 `Box background="bgInverse"` 가
 * 인라인 스타일로 흘리는 그 커스텀 프로퍼티라 스타일시트 규칙으로는 못 이긴다
 * (글자는 `color="fgInverse"` 쪽의 그것)
 * — `.sr-spans`/`.sr-tabs-neutral` 가 `PeriodSelector` 에 대해 이미 같은 수리를
 * 했고 그 주석에 근거가 있다. 공용 `ui/ControlCard::Segmented` 를 고치면 아홉
 * 화면의 활성색이 같이 바뀌므로, 이 화면이 **제 서브트리에서만** 덮는다.
 *
 * ★2026-12-09 D4 로 **정의가 `ui/ControlCard` 로 옮겨갔다** — 공용 `Segmented`
 * 가 스스로 쓰기 때문이다(아홉 화면이 같이 바뀌는 것이 이제 지시다). 여기서
 * 받아 쓰던 네 자리를 안 건드리려고 이름만 **재수출**한다.
 */
export { SEG_LIGHT } from '@/ui/ControlCard';

/** 이 화면의 **음수 기호** — U+2212 MINUS SIGN. ASCII 하이픈이 아니다
 *  [지시 2026-12-03 D8].
 *
 *  ★`toFixed` 는 ASCII 하이픈을 붙인다. 그래서 수를 적는 자리는 **전부 이 파일의
 *   함수를 지나야** 한다 — 호출부가 `toFixed` 를 직접 쓰면 그 칸만 다른 글리프가
 *   되고(실측 2026-12-03: 머리줄의 칼마 하나만 ASCII 였다), 그건 눈으로는 거의
 *   안 보이는 어긋남이다. `guards/portfolio-trading-glyph.test.tsx` 가 화면의
 *   모든 수에서 ASCII 하이픈의 부재를 잰다. */
export const MINUS = '−';

/** `toFixed` + U+2212. 부호를 **값이** 정하는 자리(칼마·회전율)가 쓴다. */
const fixed = (v: number, digits: number) => v.toFixed(digits).replace('-', MINUS);

/** 억 단위의 **수 하나**를 적는다 — `eok` 와 폭포(이미 둥근 수)가 같이 쓴다.
 *
 * ★**늘 부호를 붙인다** — 방향색이 붙는 칸이라 색이 유일한 단서면 안 된다
 *  (WCAG 2.2 §1.4.1 · `guards/direction-cue.test.ts`).
 *
 * ★★**부호는 「반올림한 뒤」에 붙인다** [지시 2026-12-03 D2]. 원래 수의 부호를
 *  보고 붙였더니 −100,111원(= −0.001억)이 화면에 **「−0.00억」**으로 섰다 —
 *  부호 있는 0 은 글자와 수가 어긋난 것이고, 보는 사람에게는 결함으로 읽힌다.
 *  문턱은 **0.005억**(둘째 자리의 반올림 경계) 하나이고, 그 아래는 부호 없는
 *  `0.00억` 이다. 날값은 툴팁의 `won()` 이 적는다. */
export function eokOf(n: number, digits = 2): string {
  const t = Math.abs(n).toFixed(digits);
  const sign = Number(t) === 0 ? '' : n > 0 ? '+' : MINUS;
  return `${sign}${t}억`;
}

/** 억 단위. 지시의 표가 「연손익(억)」·「최대낙폭(억)」이라 적는다. */
export function eok(v: number | null | undefined, digits = 2): string {
  return v === null || v === undefined ? 'n/a' : eokOf(v / 1e8, digits);
}

/** 정확한 **원** — 둥근 글자 옆에 붙이는 날값이다(툴팁 전용) [지시 D2·D9].
 *
 *  반올림이 숨긴 수를 어디서도 못 보면 「0.00억」이 0 인지 반올림인지 알 길이
 *  없다. 글자를 늘리지 않고 그 답을 두는 자리가 툴팁이다. */
export const won = (v: number) =>
  `${v < 0 ? MINUS : ''}${Math.round(Math.abs(v)).toLocaleString('en-US')}원`;

/* ★**최대잉여 반올림은 `num.ts` 에 있다**(`largestRemainder`). 이 파일은 `.tsx` 라
 *  `guards/screen-arithmetic` 가 안의 `reduce` 를 금지한다 — 「집계가 컴포넌트
 *  파일에 살면 같은 수를 두 곳이 셈하고, 둘이 갈릴 때 어느 쪽이 맞는지 화면에서는
 *  알 수 없다」. 적는 법(`eokOf`)은 여기, 접는 셈은 저기다. */

/** 견주는 수들이 **둘째 자리에서 동점이면 셋째 자리까지** 적는다 [지시 D7].
 *
 *  까닭: 화면이 「1등은 C (−0.20)」이라 적는데 A 도 −0.20 으로 서면, 그 문장이
 *  **제 화면에서 반박된다**(참값은 −0.205 와 −0.198 이었다). 자릿수를 **열 전체**
 *  에 같이 주는 까닭은 한 열에서 칸마다 소수 자리가 다르면 표가 고장처럼
 *  보이기 때문이다 — 동점이 하나라도 있으면 그 열은 셋째 자리를 쓴다. */
export function tieDigits(values: readonly (number | null | undefined)[],
                          digits = 2): number {
  const shown = values.filter((v) => v !== null && v !== undefined)
    .map((v) => fixed(v as number, digits));
  return new Set(shown).size === shown.length ? digits : digits + 1;
}

/** **부호가 없는** 억 — 변동성·회전 금액처럼 방향이 없는 칸 [지시 2026-12-03:
 *  「Volatility and turnover are unsigned」].
 *
 *  변동성에 `+` 를 붙이면 「올랐다」로 읽힌다 — σ 는 방향이 없다. */
export function eokAbs(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined) return 'n/a';
  return `${Math.abs(v / 1e8).toFixed(digits)}억`;
}

/* ★**`eokLoss` 는 없다** [OWNER 2026-12-03 · 부호 규약 통일].
 *
 * 그 함수는 들어온 수를 `Math.abs` 한 뒤 「−」를 붙였다 — **부호를 안 봤다.**
 * 그래서 부호가 틀린 적재물이 화면에서 **멀쩡한 손실로 세탁됐고**, 시뮬 굽는 쪽이
 * 백테스트와 반대 부호로 담고 있던 것을 아무도 못 봤다. 드러난 자리는 글자가
 * 아니라 **정렬**이었다: 「가장 깊은 낙폭」이 제일 얕은 시나리오를 집었다.
 *
 * 규약은 하나다 — **낙폭은 적재물에서 음수이고 화면은 있는 그대로 적는다.**
 * 그러면 낙폭 칸의 자가 손익 칸과 같아지므로 함수도 하나면 된다(`eok`).
 * 자가 둘이면 둘 중 하나가 거짓말을 할 수 있고, 그게 이 결함이었다.
 */

/** 부호를 늘 붙이는 소수 — 칼마·회전율처럼 억이 아닌 칸. */
export function signed(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined) return 'n/a';
  /* 억 칸과 **같은 규칙** — 반올림해서 0 이면 부호가 없다(`eokOf` 머리의 근거). */
  const t = Math.abs(v).toFixed(digits);
  const sign = Number(t) === 0 ? '' : v > 0 ? '+' : MINUS;
  return `${sign}${t}`;
}

/** 부호를 **값이** 정하는 수(칼마·회전율) — 음수 기호는 U+2212 다. */
export function plain(v: number | null | undefined, digits = 2): string {
  return v === null || v === undefined ? 'n/a' : fixed(v, digits);
}

/** 회복 기간 — **`null` 은 「회복 안 됨」이고 0 이 아니다.**
 *
 * 0 을 「회복 안 됨」으로 적으면 정반대의 거짓이 된다(그날 바로 회복했다는 뜻). */
export function recoveryText(v: number | null | undefined): string {
  if (v === null || v === undefined) return '미회복';
  return v === 0 ? '낙폭 없음' : `${v}일`;
}

/** 표 머리 한 칸 — 캐논(`pm/PortfolioPage` 의 그 모양). */
export function Th({
  children, num, title,
}: { children: React.ReactNode; num?: boolean; title?: string }) {
  return (
    <TableCell as="th" scope="col"
      className={num ? 'sr-num' : undefined}
      justifyContent={num ? 'flex-end' : undefined}>
      {/* `title` 은 머리칸의 뜻풀이 — CDS `TableCell` 이 그 프롭을 안 받아서
          글자에 붙인다. (가드 `direction-cue` 가 이 `title=` 을 「색 아닌
          단서」로도 센다.)

          ★`textTransform="none"` 은 장식이 아니다 — CDS 테마의 `caption` 은
           **uppercase** 다(`defaultTheme.textTransform.caption`). 한글 머리는
           그대로지만 라틴 머리만 대문자가 돼서 「Calmar」가 **「CALMAR」**로
           섰다(실측 2026-12-03 · 1920×911). 지시가 글자를 못 박았고
           (「Metric header reads "Calmar"」), 참조 화면인 Credit RV 의
           `.sr-rv-th` 도 대문자가 아니다. */}
      <Text font="caption" as="span" color="fgMuted" noWrap textTransform="none"
        title={title}>
        {children}
      </Text>
    </TableCell>
  );
}

/** 숫자 칸. `tone` 을 주면 방향색이 붙는다. */
export function Num({
  children, tone, strong,
}: { children: React.ReactNode; tone?: number; strong?: boolean }) {
  return (
    <TableCell className="sr-num" justifyContent="flex-end">
      <Text font={strong ? 'label1' : 'label2'} as="span" tabularNumbers noWrap
        className={tone === undefined ? undefined : directionClass(tone)}>
        {children}
      </Text>
    </TableCell>
  );
}

/** 칼마 칸 — **Credit RV 의 Score 열 그 자체다**.
 *
 * 바탕은 캐논 한 곳(`theme/tint::tintFor`)이고 스케일은 2.5 다(|칼마| 가 그
 * 위로 가는 일이 드물다). 랭킹 표의 그 칸과 같은 함수·같은 농도 곡선이다.
 *
 * ★**글자는 잉크다** — 종전 판은 틴트 위에 방향색 글자를 올렸는데 그건
 *  `theme/tint.ts` 머리가 「어떤 농도에서도 4.5:1 을 못 넘는다」고 실측해
 *  금지한 조합이다(라이트에서 파랑 위 파랑). 부호는 글자가 이미 지므로
 *  (`signed`) 색이 유일한 단서도 아니다. */
export function CalmarCell({ v, on, digits = 2 }: {
  v: number | null; on?: boolean;
  /** 열 전체가 같이 쓰는 자릿수 — 동점이 있으면 3 이다(`tieDigits`). */
  digits?: number;
}) {
  if (v === null || v === undefined) {
    return <Num>n/a</Num>;
  }
  return (
    <TableCell className="sr-num" justifyContent="flex-end"
      style={{ background: tintFor(v, 2.5) }}>
      <Text font={on ? 'label1' : 'label2'} as="span" tabularNumbers noWrap>
        {signed(v, digits)}
      </Text>
    </TableCell>
  );
}

/** 카드 머리 — Credit RV 의 그 리듬이다(얼라인 규칙 5: paddingX 2 ·
 *  paddingTop 1.5 · paddingBottom 0.5).
 *
 *  ★**제목 밑의 회색 줄이 없다** [지시 2026-12-03 #A7]. `detail` 은 지우는 것이
 *   아니라 **제목의 뜻풀이로 들어간다** — 카드 넷이 저마다 두 줄짜리 머리를
 *   이고 있으면 그림과 표가 그만큼 눌리고, 그 설명은 한 번 읽으면 끝인 글이다.
 *   프롭 이름을 그대로 둔 까닭: 호출부 여섯이 「이 카드가 무엇인가」를 적는
 *   자리라는 뜻은 안 바뀌었고, 바뀐 것은 **어디에 서느냐**뿐이다. */
export function CardHead({
  title, detail, titleHelp, aside, helpId, helpExtra,
}: {
  title: string;
  detail?: string;
  titleHelp?: string;
  aside?: React.ReactNode;
  /** 주면 머리 **오른끝**에 도움 단추가 선다 — 다른 모든 카드와 같은
   *  부품·같은 자리다(`ui/CardHelp`).
   *
   *  ★`titleHelp` 와 다르다: 그것은 브라우저 기본 `title=` 풍선이라
   *   키보드로 못 열고 토글도 Esc 도 없다. 도움 단추가 그 자리를
   *   받으면 `titleHelp` 는 걷어야 한다 — 한 카드에 설명이 둘 있으면
   *   어느 것이 최신인지 아무도 모른다. */
  helpId?: string;
  /** 적재물이 그날 짜는 문장들 — 상수에 못 적으므로 **넘겨서** 도움 패널의
   *  「이 수의 전제」 칸에 세운다. `shell.tsx::Panel` 이 쓰는 그 길이다. */
  helpExtra?: readonly (string | null | undefined)[];
}) {
  const help = [detail, titleHelp].filter(Boolean).join('\n');
  return (
    <VStack gap={0.25} paddingX={2} paddingTop={1.5} paddingBottom={0.5}
      width="100%" minWidth={0}>
      <HStack gap={1} alignItems="center" width="100%" minWidth={0}>
        <Text font="label1" as="h3" noWrap title={help || undefined}>{title}</Text>
        {aside ? <HStack gap={1} alignItems="center"
          style={{ marginInlineStart: 'auto' }}>{aside}</HStack> : null}
        {/* ★세로 여백을 **음수로** 준다. 단추는 24px 이고 제목 줄은 20px 이라
            그냥 두면 머리가 4px 자란다 — 실측으로 `Portfolio · 시뮬레이션` 의
            바닥 여유가 11px → 7px 로 얇아져 문턱(8px)을 깼다. 단추는 투명
            아이콘이라 2px 씩 넘쳐도 안 보이고, 머리는 제 높이를 지킨다. */}
        {helpId ? (
          <HStack gap={1} alignItems="center"
            style={aside
              ? { marginBlock: -2 }
              : { marginInlineStart: 'auto', marginBlock: -2 }}>
            <CardHelp id={helpId} title={title} extra={helpExtra} />
          </HStack>
        ) : null}
      </HStack>
    </VStack>
  );
}

/** 막대 **채움색은 부호가 정한다** — 양수 빨강 · 음수 파랑(데스크 규약)
 *  [지시 2026-12-03 #A3]. 회색 막대는 이 두 그림에 없다.
 *
 *  ★0 은 방향이 아니다 — 뮤트 잉크로 둔다. 부호색을 주면 「조금 벌었다」로
 *   읽힌다. */
export const signInk = (v: number) =>
  (v > 0 ? 'var(--sr-up)' : v < 0 ? 'var(--sr-down)' : 'var(--color-fgMuted)');

/** 합계·결합 북의 **짙은 잉크** — 부호색을 쓰면 성분과 같은 층으로 읽힌다. */
export const BOOK_INK = 'var(--color-fg)';

/** **둥근 눈금** [지시 2026-12-03 #A5]. 자료 범위를 그대로 n 등분하면
 *  −1.13 / 0.43 / 1.99 … 같은 수가 서고 **0 선의 이름표가 아예 없다** —
 *  0 이 어디인지가 손익 축에서 제일 중요한 한 칸인데.
 *
 *  고르는 단계는 1·2·2.5·5·10 × 10^k (축 눈금의 관례적 사다리)이고, 범위를
 *  그 단계의 배수로 **바깥쪽으로 넓힌다**. `lo ≤ 0 ≤ hi` 이면 0 은 단계의
 *  배수라 **반드시 눈금에 든다**(호출부가 0 을 범위에 넣고 부른다). */
export function niceTicks(lo: number, hi: number, target = 5): number[] {
  const span = Math.max(hi - lo, Number.EPSILON);
  const raw = span / Math.max(1, target - 1);
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = (([1, 2, 2.5, 5, 10].find((m) => m * pow >= raw)) ?? 10) * pow;
  const from = Math.floor(lo / step) * step;
  const to = Math.ceil(hi / step) * step;
  const out: number[] = [];
  /* 누적 덧셈이라 끝에서 1e-9 쯤 어긋난다 — 0 자리는 **딱 0 으로** 눌러
     적는다(「−0.00억」이 서면 손실로 읽힌다). */
  for (let i = 0; from + i * step <= to + step / 2; i += 1) {
    const v = from + i * step;
    out.push(Math.abs(v) < step / 2 ? 0 : v);
  }
  return out;
}

/** 축 **눈금 글자** — 억. 음수만 부호를 받는다(무부호 양수 + 음수 손실).
 *
 *  두 그림(시나리오 막대·누적 손익)이 같은 자를 써야 한눈에 견준다 — 한쪽만
 *  고치면 같은 0.15억이 두 축에서 다르게 적힌다. */
export const eokTick = (v: number) => (v < 0 ? eok(v) : eokAbs(v));

/** 메타 줄 한 칸 — 회색 라벨 + 짙은 값(지시의 그 문법). */
export function Meta({ label, value }: { label: string; value: string }) {
  return (
    <HStack gap={0.5} alignItems="baseline">
      <Text font="legal" as="span" color="fgMuted" noWrap>{label}</Text>
      <Text font="label2" as="span" noWrap>{value}</Text>
    </HStack>
  );
}

/** 머리 한 줄 — 작은 회색 라벨 + 큰 굵은 문장 + 회색 상세. */
export function Headline({
  label, statement, detail,
}: { label: string; statement: string; detail: string }) {
  return (
    <VStack gap={0} width="100%" minWidth={0}>
      <Text font="legal" as="span" color="fgMuted">{label}</Text>
      <Text font="title3" as="p">{statement}</Text>
      <Text font="legal" as="p" color="fgMuted">{detail}</Text>
    </VStack>
  );
}
