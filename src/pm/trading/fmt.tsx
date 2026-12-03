'use client';

/* Portfolio Trading 의 공용 글자·칸 [2026-12-03].
 *
 * 두 모드(백테스트·시뮬레이션)가 같은 표 문법을 쓰므로 한자리에 둔다 — 두 벌이
 * 되면 한쪽만 낡는다(캐논 규칙 1).
 */

import { Box, HStack, VStack } from '@coinbase/cds-web/layout';
import { TableCell } from '@coinbase/cds-web/tables';
import { Text } from '@coinbase/cds-web/typography';

import { directionClass } from '@/table/tint';

/** 억 단위. 지시의 표가 「연손익(억)」·「최대낙폭(억)」이라 적는다.
 *
 * ★**늘 부호를 붙인다** — 방향색이 붙는 칸이라 색이 유일한 단서면 안 된다
 *  (WCAG 2.2 §1.4.1 · `guards/direction-cue.test.ts`). `toFixed` 는 음수에만
 *  부호를 붙이므로 그대로 쓰면 양수 칸이 색만 남는다. */
export function eok(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined) return 'n/a';
  const n = v / 1e8;
  const sign = n > 0 ? '+' : n < 0 ? '−' : '';
  return `${sign}${Math.abs(n).toFixed(digits)}억`;
}

/** 부호를 늘 붙이는 소수 — 칼마·회전율처럼 억이 아닌 칸. */
export function signed(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined) return 'n/a';
  const sign = v > 0 ? '+' : v < 0 ? '−' : '';
  return `${sign}${Math.abs(v).toFixed(digits)}`;
}

export function plain(v: number | null | undefined, digits = 2): string {
  return v === null || v === undefined ? 'n/a' : v.toFixed(digits);
}

/** 회복 기간 — **`null` 은 「회복 안 됨」이고 0 이 아니다.**
 *
 * 0 을 「회복 안 됨」으로 적으면 정반대의 거짓이 된다(그날 바로 회복했다는 뜻). */
export function recoveryText(v: number | null | undefined): string {
  if (v === null || v === undefined) return '회복 안 됨';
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
          단서」로도 센다.) */}
      <Text font="caption" as="span" color="fgMuted" noWrap title={title}>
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

/** 칼마 칸 — **값에 따라 바탕을 깐다**(Credit RV 의 Score 열과 같은 문법).
 *
 * 농도는 |칼마| 를 2.5 에서 자른 비율이다. 색은 방향색이고, 글자에도 부호가
 * 있으므로 색이 유일한 단서가 아니다. */
export function CalmarCell({ v, on }: { v: number | null; on?: boolean }) {
  if (v === null || v === undefined) {
    return <Num>n/a</Num>;
  }
  const strength = Math.min(Math.abs(v) / 2.5, 1);
  const pct = Math.round(10 + strength * 26);
  return (
    <TableCell className="sr-num" justifyContent="flex-end">
      <Box paddingX={1} borderRadius={100}
        style={{
          background: `color-mix(in srgb, var(--sr-${v >= 0 ? 'up' : 'down'}) ${pct}%, var(--sr-card))`,
        }}>
        <Text font={on ? 'label1' : 'label2'} as="span" tabularNumbers noWrap
          className={directionClass(v)}>
          {signed(v, 2)}
        </Text>
      </Box>
    </TableCell>
  );
}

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
