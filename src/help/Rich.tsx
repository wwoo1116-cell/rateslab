'use client';

/**
 * 설명 글의 **강조 표기 둘**을 읽어 세운다 — `**굵게**` 와 백틱.
 *
 * `src/help/HelpPage.tsx` 에서 **꺼냈다** [2026-12-09]. 까닭은 그 파일이
 * 「카드마다 도움」으로 옮겨 가면서 지워지는데, 이 두 함수는 **글이 사는 동안
 * 계속 필요하다**는 것이다(`src/help/cards.ts` 의 본문이 같은 표기를 쓴다).
 * 지워질 파일 안에 두면 다음 사람이 거기서 베껴 쓴다 — 캐논 규칙 1 의
 * 「같은 것은 한 번만 만든다」가 리포 안에서 깨지는 흔한 꼴이다.
 *
 * ## 왜 표기가 **둘**인가 [독립 리뷰 2026-12-09]
 *
 * 첫 판은 `**` 만 읽었다. 그런데 본문에 백틱이 **86개** 있었고(화면 이름·단추
 * 글자를 감싸던 개발자 습관), 그것이 **글자 그대로 화면에 찍혔다** —
 * 설명서가 제 마크업을 보여 주면 그건 설명서가 아니다.
 *
 * 둘 다 **같은 활자**(`label2`)로 보낸다. 백틱은 「화면에 적힌 그 낱말」을, `**`
 * 는 「여기를 봐라」를 뜻하지만 읽는 사람에게 그 둘은 같은 일(주위보다 눈에
 * 띈다)이고, 활자를 셋으로 늘리면 `guards/typography-ratchet.test.ts` 의 여유를
 * 넘긴다.
 *
 * 쌍이 안 맞으면 **글자 그대로** 세운다 — 조용히 지우면 문장이 바뀐다.
 *
 * ★활자는 `Text font="…"` **전용**이다(캐논 규칙 5 — shorthand 추가 금지).
 */

import { Text } from '@coinbase/cds-web/typography';

/** 제목·머리줄은 활자가 하나라 **표기만 걷는다** — 거기서 활자를 섞으면 제목이
 *  제목으로 안 읽힌다. `Rich` 를 못 쓰는 자리가 그것이고, 그래서 둘이 필요하다. */
export const plain = (s: string) =>
  s.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1');

const MARK = /(\*\*[^*]+\*\*|`[^`]+`)/g;

export function Rich({ text, font = 'body' }: {
  text: string;
  /** 보통 글의 활자. 강조 조각은 늘 `label2` 다. */
  font?: 'body' | 'legal';
}) {
  return (
    <>
      {text.split(MARK).map((p, i) => {
        const strong =
          (p.startsWith('**') && p.endsWith('**') && p.length > 4)
          || (p.startsWith('`') && p.endsWith('`') && p.length > 2);
        if (!strong) {
          return (
            <Text key={i} as="span" font={font}>
              {p}
            </Text>
          );
        }
        /* ★안쪽 표기까지 걷는다 — `**`Portfolio` 탭…**` 처럼 **겹쳐 쓴** 자리가
           있다. 교대(alternation)가 바깥 `**` 를 먼저 물어 한 조각이 되므로,
           바깥만 벗기면 **안쪽 백틱이 화면에 남는다**(실측: 「한계」 장에 그렇게
           한 줄이 남아 있었다 — 리뷰어가 집은 그 버그의 꼬리다). */
        return (
          <Text key={i} as="span" font="label2">
            {plain(p.startsWith('`') ? p.slice(1, -1) : p.slice(2, -2))}
          </Text>
        );
      })}
    </>
  );
}
