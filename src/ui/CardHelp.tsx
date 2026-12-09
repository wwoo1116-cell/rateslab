'use client';

/**
 * **카드마다 하나 — 도움 단추** [OWNER 2026-12-09].
 *
 * 지시: 「Lab 아닌 모든 화면의 모든 카드가 도움 단추 하나를 가진다 — 같은 CDS
 * 아이콘 단추, 카드 머리의 같은 오른끝 자리. 누르면 그 카드의 설명이 카드 **옆**의
 * CDS 부품에 열리고, 화면을 떠나지 않는다. 두 번째 누름·Esc·바깥 누름으로 닫힌다.
 * 키보드로 되고, 접근성 이름이 있고, 라이트·다크 둘 다 된다.」
 *
 * ## 이것은 `pm/book/Info.tsx` 의 **승격**이다 — 셋째 부품이 아니다
 *
 * `guards/portfolio-canon.test.ts:334` 가 `book/Info.tsx` 를 「**같은 일을 하는
 * 둘째 부품**」으로 적어 두었다(첫째가 `ui/ThHelp.tsx`). 셋째를 만드는 것은 그
 * 결함을 한 번 더 짓는 일이라, `Info` 를 여기로 옮기고 키웠다. 바뀐 것 셋:
 *
 *   오버레이  `Tooltip` → **`PopoverPanel`**   (아래 §왜 Tooltip 이 아닌가)
 *   내용      평서문 둘 → **네 칸 구조**        (`src/help/cards.ts`)
 *   단추      ⓘ 글리프 → **CDS `IconButton`**
 *
 * `ThHelp` 는 **남는다** — 그것은 「표 열 머리의 뜻풀이」로 역할이 다르고
 * (그 파일 머리가 그렇게 적는다), 열 머리는 카드가 아니다.
 *
 * ## 왜 `Tooltip` 이 아니라 `PopoverPanel` 인가
 *
 * 오너 기준 넷 가운데 `Tooltip` 이 못 하는 것이 셋이다 — 토글(두 번째 누름에
 * 닫힘)·Esc·바깥 누름. `Tooltip` 은 호버와 초점으로 열리고 닫는 손잡이가 없다.
 * `Popover`(저수준)는 d.ts 가 `@internal` 이라 직접 쓰지 않는다.
 *
 * ★**넷이 추가 배선 0 으로 된다** — 설치된 소스를 읽어 확인했다(9.29.0):
 *   토글       `PopoverPanel.js:160` 이 `onPressSubject: !visible ? onOpen : undefined`
 *              라 열린 동안 주체에는 손잡이가 없는데, `Popover.js:151-160` 이 열릴 때
 *              `pin:"all" position:"fixed" onClick={handleClose}` 인 **창 전체 덮개**를
 *              세운다 ⇒ 두 번째 누름이 그 덮개에 닿아 닫힌다. 결과가 토글이다.
 *   Esc        `Popover.js:140` — `FocusTrap onEscPress={handleClose}`
 *   바깥 누름  같은 덮개. 패널 **안**의 누름은 `stopPropagation`(`:123-130`)이 막는다
 *   카드 옆    `contentPosition.placement` — 아래에서 `bottom-end` 로 둔다
 *
 * ⚠**열린 동안 화면 나머지가 안 눌린다**(그 덮개가 `role="dialog"
 *  aria-modal="true"` 이고 `FocusTrap` 이 산다). 도움 패널에는 맞는 모양이지만,
 *  **자(尺)는 글자를 눌러 화면에 도달한다**(`measure/surfaces.mjs::clickOne`) —
 *  패널이 열린 채 남으면 다음 도달 단계가 실패한다. 그래서 재는 절차가 재기
 *  전에 열린 패널을 닫는다(`measure/surfaces.mjs::CLOSE_HELP`).
 *
 * ## 포털
 *
 * 루트의 `PortalProvider` 가 있어야 한다(CLAUDE.md 규칙 6). 없으면 CDS `Portal`
 * 이 **조용히 인라인 Fragment 로 떨어지고** 패널이 카드의 `overflow: hidden` 에
 * 잘린다 — 에러도 경고도 없다. `app/providers.tsx` 가 그것을 세운다.
 *
 * ## 치수 — 24px 은 **고른 수가 아니라 계산한 수**다
 *
 * CDS `IconButton` 의 지름 = `iconSize` + 2×`space[padding]`. 이 리포는
 * `sauronTheme.space['1'] = 6` 이고 `defaultTheme.iconSize = {xs:12, s:16, …}` 라:
 *
 *     기본(compact→s)        16 + 2×12 = 40px   ← 카드 머리(24px)를 뚫는다
 *     size="xs"              16 + 2×6  = 28px   ← 아직 뚫는다
 *     size="xs" iconSize="xs" 12 + 2×6  = 24px   ← **이것**
 *
 * 24px 은 WCAG 2.2 §2.5.8 의 바닥과 **같은 수**라 더 줄일 수 없다. 그래서 카드
 * 머리 높이를 24 로 올렸다(`pm/book/shell.tsx::HEAD_H`) — 단추를 줄이는 쪽은
 * 접근성 바닥을 깨는 쪽이다. `compact` 는 deprecated 라 쓰지 않는다(캐논 규칙 5).
 */

import { IconButton } from '@coinbase/cds-web/buttons';
import { VStack } from '@coinbase/cds-web/layout';
import { PopoverPanel } from '@coinbase/cds-web/overlays';
import { Text } from '@coinbase/cds-web/typography';

import { cardHelp, type CardExplain } from '@/help/cards';
import { Rich } from '@/help/Rich';

/** 네 칸의 **머리글은 지시가 정한 그 말**이다 — 카드마다 다른 말을 쓰면 읽는
 *  사람이 어느 칸이 어느 칸인지 매번 다시 배운다. */
const SECTIONS: { key: keyof CardExplain; head: string }[] = [
  { key: 'what', head: '이 카드가 보여주는 것' },
  { key: 'read', head: '읽는 법' },
  { key: 'use', head: '사용 방법' },
  { key: 'note', head: '참고' },
];

function HelpBody({ title, h, extra }: {
  title: string; h: CardExplain; extra?: readonly (string | null | undefined)[];
}) {
  return (
    /* `data-sr-cardhelp` 는 **자(尺)가 쓰는 표식**이다 — 열린 패널을 재기 전에
       닫아야 하고(머리글의 그 ⚠), CDS 가 세우는 `[role="dialog"]` 만 보면 떠
       있는 창(`ui/window/`)까지 같이 닫는다. 표식이 있어야 **우리 것만** 닫는다.
       `measure/surfaces.mjs::CLOSE_HELP` 가 이 글자를 찾는다. */
    <VStack gap={1.5} padding={2} width="100%" minWidth={0} data-sr-cardhelp="true">
      <Text as="h2" font="label1">{title}</Text>
      {SECTIONS.map(({ key, head }) => {
        const lines = h[key] as string[] | undefined;
        if (!lines || lines.length === 0) return null;
        return (
          <VStack key={key} gap={0.5} width="100%" minWidth={0}>
            <Text as="h3" font="label2" color="fgMuted">{head}</Text>
            {lines.map((p, i) => (
              <Text key={i} as="p" font="body">
                <Rich text={p} />
              </Text>
            ))}
          </VStack>
        );
      })}
      {/* ★**적재물이 짠 문장**이 서는 자리 [2026-12-09].
          설명서는 상수이고 이 문장은 날마다 다르다(비용 근거·미검증 섹터 등
          서버가 짠 글자). 상수에 베껴 적으면 **그날의 사실과 어긋난다** — 그래서
          받아서 세운다. 카드 본문에서 걷은 문장이 여기로 오고, 사실은 안 잃는다. */}
      {extra && extra.filter(Boolean).length ? (
        <VStack gap={0.5} width="100%" minWidth={0}>
          <Text as="h3" font="label2" color="fgMuted">이 수의 전제</Text>
          {extra.filter(Boolean).map((p, i) => (
            <Text key={i} as="p" font="body">{p}</Text>
          ))}
        </VStack>
      ) : null}
      {/* ★「확인 못 했다」는 **다른 활자로** 선다 — 산문에 섞으면 다음 사람이
          그것을 사실로 읽는다(`src/help/cards.ts` 의 그 까닭). */}
      {h.unconfirmed && h.unconfirmed.length ? (
        <VStack gap={0.5} width="100%" minWidth={0}>
          <Text as="h3" font="label2" color="fgMuted">아직 확인하지 못한 것</Text>
          {h.unconfirmed.map((p, i) => (
            <Text key={i} as="p" font="legal" color="fgMuted">
              <Rich text={p} font="legal" />
            </Text>
          ))}
        </VStack>
      ) : null}
    </VStack>
  );
}

/**
 * 카드 머리 오른끝의 도움 단추.
 *
 * `id` 는 `src/help/cards.ts::CARD_HELP` 의 열쇠고, 없으면 **던진다** —
 * 조용히 빈 패널을 여는 것보다 시끄럽게 터지는 것이 낫다.
 */
export function CardHelp({ id, title, extra }: {
  id: string;
  /** 카드 제목. 접근성 이름과 패널 머리에 같이 쓴다 — 둘이 갈리면 스크린리더가
   *  듣는 이름과 눈이 보는 이름이 달라진다. */
  title: string;
  /** 적재물이 짠 문장들 — 상수로는 못 적는 그날의 사실(비용 근거 등). */
  extra?: readonly (string | null | undefined)[];
}) {
  const h = cardHelp(id);
  const label = `${title} 설명`;
  return (
    <PopoverPanel
      accessibilityLabel={label}
      /* 카드 **옆**에 선다. 오른끝 단추라 `bottom-end` 가 패널의 오른변을
         단추에 맞춘다 — `bottom-start` 로 두면 좁은 카드에서 패널이 창 밖으로
         나간다(floating-ui 가 되밀지만 그 되밀림이 카드를 덮는다). */
      contentPosition={{ placement: 'bottom-end' }}
      panelWidth={420}
      /* 기본 300 은 네 칸짜리 글에 너무 짧아 **패널 안에서 구른다**. 1920×911
         에서 카드 머리는 대개 위쪽 절반에 있으므로 560 이 창 안에 든다. */
      maxPanelHeight={560}
      content={<HelpBody title={title} h={h} extra={extra} />}
    >
      <IconButton
        name="info"
        size="xs"
        iconSize="xs"
        transparent
        accessibilityLabel={label}
      />
    </PopoverPanel>
  );
}
