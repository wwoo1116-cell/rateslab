'use client';

/* 주체별 **지금 자리** — 20일 누적 순매수를 52주 범위 위에 [2026-12-03].
 *
 * ## 무엇을 재나
 *
 * 「지금 많이 사고 있나」는 수준(얼마 들고 있나)도 아니고 오늘 하루도 아니다.
 * 최근 **20일 누적**이 그 주체의 **52주 최저↔최고** 사이 어디인가다. 세 숫자
 * (지금·최저·최고)는 서버가 내고(`flow.range_of`), 트랙 위의 자리는
 * **`lib/range.ts::rangePosition`** 이 낸다.
 *
 * ★자리를 서버가 내지 **않는** 까닭이 그 파일의 존재 이유다: 2026-08-20 에 표의
 * 트랙이 「순위 백분위」를 선형 자리 자리에 그려서, 마커가 85% 에 서는데 옆
 * 숫자로 재면 61% 인 행이 스물 개 있었다. 자리는 **옆에 인쇄된 세 숫자와
 * 산술로 묶여** 있어야 하고, 한 함수를 지나는 것이 그 묶음이다.
 *
 * ## 부품은 캐논이다
 *
 * 띠는 `.sr-track`(+`.sr-cotbar` 두께)이고 표식은 `.sr-track-mark` 다 — Main
 * 52주 「위치」 열의 그것. 줄의 격자는 `.sr-cotrow`(이름 · 띠 · 수 · 말)이고,
 * 그 클래스가 **정확히 이 모양을 위해** 태어났다(`theme/type.css` 의 그 머리).
 * 그래서 목업의 열 차례와 하나 다르다: 목업은 오른끝에 %, 그 왼쪽에 금액인데
 * 캐논의 수 열은 32px(`100` 세 자)라 금액이 안 들어간다. 수 열에 % 를 두고
 * 금액을 말 열에 둔다 — 새 격자를 지어 캐논을 둘로 만드는 쪽보다 낫다.
 *
 * ## 색
 *
 * 표식과 % 는 **지금 값의 부호**를 입는다(순매수 빨강 · 순매도 파랑) — 앱 전체의
 * 방향 문법이다. 자리(%)가 아니라 금액의 부호인 까닭: 52주 범위가 전부 음수인
 * 주체에서는 「범위의 90% 자리」가 여전히 순매도다.
 */

import { Text } from '@coinbase/cds-web/typography';
import { VStack } from '@coinbase/cds-web/layout';

import { rangePosition } from '@/lib/range';
import { directionClass } from '@/table/tint';

import type { FlowRow } from './api';

/** 한 줄이 설 수 있는가 — 세 숫자가 다 있고 범위가 한 점이 아닐 때. */
export function rangeRows(rows: readonly FlowRow[]): FlowRow[] {
  return rows
    .filter((x) => x.ranked && x.d20Range != null
      && rangePosition(x.d20Range.now, x.d20Range.lo, x.d20Range.hi) != null)
    /* ★덩이 안에서는 **그 덩이가 재는 수**로 줄을 세운다 — `CotPanel` 과 같은
       관례이고(가장 극단인 쪽이 위), 뒤의 행렬과 차례가 다른 것이 「다른 자」
       라는 말을 한 번 더 한다. */
    .slice()
    .sort((a, b) =>
      (rangePosition(b.d20Range!.now, b.d20Range!.lo, b.d20Range!.hi) ?? 0)
      - (rangePosition(a.d20Range!.now, a.d20Range!.lo, a.d20Range!.hi) ?? 0));
}

export function FlowDemoRange({
  rows, fmt, unitWord, picked,
}: {
  rows: readonly FlowRow[];
  fmt: (v: number) => string;
  unitWord: string;
  /** 아래 그림에 선 주체 — 그 줄에 밑줄이 간다. **고르는 손잡이는 아니다**. */
  picked: string | null;
}) {
  const shown = rangeRows(rows);
  const hidden = rows.length - shown.length;
  return (
    <VStack gap={0} width="100%">
      {shown.map((row) => {
        const rng = row.d20Range!;
        const pos = rangePosition(rng.now, rng.lo, rng.hi)!;
        const ink = directionClass(rng.now);
        const title = `${row.label} — 20일 누적 ${fmt(rng.now)}${unitWord} · `
          + `52주 범위 ${fmt(rng.lo)} ~ ${fmt(rng.hi)}${unitWord} · `
          + `범위의 ${Math.round(pos)}% 자리`;
        return (
          /* ★줄은 **읽는 것이고 누르는 것이 아니다.** 손잡이를 달면 열 줄이
             탭 정지가 되거나(키보드 규칙 1 위반) 마우스 전용 클릭이 된다
             (§2.1.1 위반) — 둘 다 이 리포에 판례가 있는 결함이다. 고르기는
             왼쪽 행렬이 지고(탭 정지 하나 + 화살표), 이 패널은 그 선택을
             **밑줄로 따라간다**. */
          <div key={row.key} className="sr-cotrow" title={title}>
            <Text as="span" font="label2"
              style={row.key === picked ? { textDecoration: 'underline', textUnderlineOffset: '3px' } : undefined}>
              {row.label}
            </Text>
            <span className="sr-track sr-cotbar">
              <span className="sr-track-mark"
                style={{ left: `${pos}%`, background: `var(--sr-${rng.now >= 0 ? 'up' : 'down'})` }} />
            </span>
            <Text as="span" font="label2" className={`sr-num ${ink}`}>
              {Math.round(pos)}
            </Text>
            <Text as="span" font="legal" className={ink}>
              {fmt(rng.now)}{unitWord}
            </Text>
          </div>
        );
      })}
      {/* 각주는 **한 줄**이다. 빠진 줄은 「없다」가 아니라 「못 잰다」이므로 수를
          적는다 — 적지 않으면 읽는 사람이 열 주체 중 몇이 서 있는지 모른다. */}
      <Text as="p" font="legal" color="fgMuted">
        띠가 52주 최저↔최고이고 표식이 지금이에요 · 오른쪽 수는 범위의 몇 % 자리인지예요
        {hidden > 0 ? ` · ${hidden}개 주체는 평소 거의 안 움직이거나 창이 안 차서 빠졌어요` : ''}
      </Text>
    </VStack>
  );
}
