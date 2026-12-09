'use client';

/**
 * `설명` 탭 [OWNER 2026-12-09 D6] — 본문은 `./content.ts`, 이 파일은 **세우기만** 한다.
 *
 * ## 생김새의 규칙 셋
 *
 * 1. **왼쪽 차례 · 오른쪽 본문.** 차례가 내비가 아니라 **같은 화면 안의 자리
 *    이동**이다(주소를 바꾸지 않는다) — 설명서는 한 화면이고, 장마다 탭을 만들면
 *    「설명을 읽으려면 먼저 설명의 구조를 배워야」 한다.
 * 2. **구르는 것은 오른쪽 하나.** 창 스크롤 0 이 이 앱의 판정 기준이라
 *    (`CLAUDE.md` 4), 넘치는 몫은 본문 통이 진다.
 * 3. ★**`.sr-card` 를 쓰지 않는다.** 그 클래스는 `overflow: hidden` 이고,
 *    `measure/viewport911.mjs::BOTTOM_MARGIN` 은 「`overflowY:hidden` · 높이
 *    80~500px」 인 div 를 **패널로 보고** 바닥 여유를 잰다. 긴 산문 토막이 그
 *    범위에 들어가면 **새 빨강**이 난다(실측으로 MR 화면이 바로 그 모양이다 —
 *    그 전말은 `docs/PLAN_2026-12-09_cds-finish.md` 의 D1 절). 설명서를 넣다가
 *    자를 울리는 것은 이 패스의 지시(「올라온 빨강을 초록으로 만들지 말 것」)의
 *    반대쪽 잘못이라, 토막은 **머리선 하나**로만 가른다.
 *
 * ## 활자
 *
 * `Text font="…"` **전용**이다. `guards/typography-ratchet.test.ts` 의 천장이
 * 228 이고 실제 수가 226 이라 **여유가 둘뿐**이다 — `TextBody`·`TextLegal` 류를
 * 셋 쓰면 그 자리에서 관문이 빨개진다.
 *
 * ## 강조
 *
 * 본문의 `**…**` 는 굵게 선다. 마크다운을 들이는 것이 아니라 **그 표기 하나만**
 * 읽는다 — 설명서에서 굵게가 필요한 자리가 실제로 있고(「0 이 아닙니다」),
 * 그걸 위해 라이브러리를 더하는 것은 이 화면의 크기가 아니다.
 */

import { useState } from 'react';

import { Box, HStack, VStack } from '@coinbase/cds-web/layout';
import { Pressable } from '@coinbase/cds-web/system';
import { Text } from '@coinbase/cds-web/typography';

import { HELP, LAB_NOTE, type Block, type Screen } from './content';

/**
 * 강조 표기 **둘**을 읽는다 — `**굵게**` 와 백틱.
 *
 * ★★왜 둘인가 [독립 리뷰 2026-12-09]: 첫 판은 `**` 만 읽었다. 그런데 본문에
 * 백틱이 **86개** 있었고(화면 이름·단추 글자를 감싸던 개발자 습관), 그것이
 * **글자 그대로 화면에 찍혔다**. 리뷰어의 첫째 지적이 그것이다 —
 * 「깨끗하게 읽히는 것이 존재 이유인 산출물에 렌더 버그가 있다」.
 * 설명서가 **제 마크업을 보여 주면** 그건 설명서가 아니다.
 *
 * 둘 다 **같은 활자**(`label2`)로 보낸다. 백틱은 「이건 화면에 적힌 그 낱말」을
 * 뜻하고 `**` 는 「여기를 봐라」를 뜻하는데, 읽는 사람에게 그 둘은 같은 일
 * (주위보다 눈에 띈다)이고, 활자를 셋으로 늘리면 `typography-ratchet` 의
 * 여유(둘)를 넘긴다. 그래서 하나로 모은다.
 *
 * 쌍이 안 맞으면 **글자 그대로** 세운다 — 조용히 지우면 문장이 바뀐다.
 */
/** 제목·머리줄은 활자가 하나라 **표기만 걷는다** — 거기서 활자를 섞으면 제목이
 *  제목으로 안 읽힌다. `Rich` 를 못 쓰는 자리가 이것이고, 그래서 둘이 필요하다. */
const plain = (s: string) => s.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1');

const MARK = /(\*\*[^*]+\*\*|`[^`]+`)/g;

function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(MARK).map((p, i) => {
        const strong =
          (p.startsWith('**') && p.endsWith('**') && p.length > 4)
          || (p.startsWith('`') && p.endsWith('`') && p.length > 2);
        if (!strong) {
          return (
            <Text key={i} as="span" font="body">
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


function BlockView({ b }: { b: Block }) {
  return (
    <VStack gap={1} width="100%" minWidth={0}>
      {b.head ? (
        <Text as="h3" font="label1">
          {plain(b.head)}
        </Text>
      ) : null}
      {b.body.map((p, i) => (
        <Text key={i} as="p" font="body" color="fgMuted">
          <Rich text={p} />
        </Text>
      ))}
      {b.rows?.length ? (
        /* 표가 아니라 **정의 목록**이다 — 이름과 뜻의 짝이고 정렬·비교할 수가
           없으므로 `Table` 을 쓰지 않는다(캐논 §화면 문법의 표는 수의 표다).
           왼쪽 열은 고정폭이라 뜻이 같은 자리에서 시작한다(§얼라인 2). */
        <VStack gap={0.5} width="100%" minWidth={0} paddingTop={0.5}>
          {b.rows.map(([k, v]) => (
            <HStack key={k} gap={2} width="100%" minWidth={0} alignItems="flex-start">
              <Box width={168} minWidth={168}>
                <Text as="span" font="label2">
                  {plain(k)}
                </Text>
              </Box>
              <Box flexGrow={1} minWidth={0}>
                <Text as="span" font="body" color="fgMuted">
                  <Rich text={v} />
                </Text>
              </Box>
            </HStack>
          ))}
        </VStack>
      ) : null}
    </VStack>
  );
}

function ScreenView({ s }: { s: Screen }) {
  return (
    <VStack id={`help-${s.id}`} gap={1.5} width="100%" minWidth={0} paddingBottom={3}>
      <VStack gap={0.5} width="100%" minWidth={0}>
        <HStack gap={1.5} alignItems="baseline" flexWrap="wrap" width="100%">
          <Text as="h2" font="title3">
            {plain(s.title)}
          </Text>
          {s.url ? (
            <Text as="span" font="legal" color="fgMuted" tabularNumbers noWrap>
              {s.url}
            </Text>
          ) : null}
        </HStack>
        <Text as="p" font="label2" color="fgMuted">
          {plain(s.lead)}
        </Text>
      </VStack>
      {s.blocks.map((b, i) => (
        <BlockView key={i} b={b} />
      ))}
    </VStack>
  );
}

export function HelpPage() {
  /* 차례에서 고른 장. 주소에 안 싣는다 — 설명서의 자리는 공유할 대상이 아니고,
     주소에 실으면 `?g=` 하나가 섹션을 정한다는 이 앱의 규칙에 둘째 상태가 끼어든다. */
  const [chapter, setChapter] = useState(HELP[0].id);
  const shown = HELP.find((c) => c.id === chapter) ?? HELP[0];

  return (
    <HStack gap={3} width="100%" minWidth={0} minHeight={0} flexGrow={1} alignItems="stretch">
      {/* ── 왼쪽 차례 ─────────────────────────────────────────────────────── */}
      <VStack gap={0.5} width={232} minWidth={232} flexShrink={0}>
        <Text as="p" font="legal" color="fgMuted">
          차례
        </Text>
        {HELP.map((c) => (
          <Pressable
            key={c.id}
            as="button"
            noScaleOnPress
            className="sr-helpnav"
            data-on={c.id === shown.id}
            aria-current={c.id === shown.id ? 'true' : undefined}
            accessibilityLabel={c.title}
            onClick={() => setChapter(c.id)}
          >
            <Text as="span" font="label2" noWrap>
              {c.title}
            </Text>
          </Pressable>
        ))}
        <Box paddingTop={1.5}>
          <Text as="p" font="legal" color="fgMuted">
            {LAB_NOTE}
          </Text>
        </Box>
      </VStack>

      {/* ── 오른쪽 본문 — 구르는 것은 여기 하나다 ─────────────────────────── */}
      <VStack
        gap={2}
        flexGrow={1}
        minWidth={0}
        minHeight={0}
        /* 창이 아니라 **이 통**이 구른다(위 규칙 2). 가로는 안 구른다 —
           「패널 안 가로 스크롤 0」(CLAUDE.md 4). */
        style={{ overflowY: 'auto', overflowX: 'hidden' }}
      >
        <VStack gap={0.5} width="100%" minWidth={0}>
          <Text as="h1" font="title2">
            {plain(shown.title)}
          </Text>
          {shown.intro ? (
            <Text as="p" font="body" color="fgMuted">
              <Rich text={shown.intro} />
            </Text>
          ) : null}
        </VStack>
        {shown.screens.map((s) => (
          <ScreenView key={s.id} s={s} />
        ))}
      </VStack>
    </HStack>
  );
}
