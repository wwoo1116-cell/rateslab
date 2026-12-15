import { HStack } from '@coinbase/cds-web/layout';
import { Text } from '@coinbase/cds-web/typography';

import { CardHelp } from './CardHelp';

/**
 * 카드 제목 한 줄 — 왼쪽에 제목, **오른끝에 도움 단추**.
 *
 * ## 왜 부품이 하나 더 생겼나
 *
 * 도움 단추를 다는 자리는 이미 둘 있다 — `pm/trading/fmt.tsx::CardHead` 와
 * `mr/parts.tsx::Panel`. 그 둘은 **제 모듈의 카드 생김새**(패딩·부제·컨트롤
 * 슬롯)를 같이 지고 있어서, 머리가 `<TextLabel1>` 한 줄뿐인 카드에 끼우면
 * 그 카드의 여백이 바뀐다(실측으로 겪기 전에 코드로 보인다 — `CardHead` 는
 * `paddingX={2} paddingTop={1.5}` 를 제가 건다).
 *
 * 그래서 **머리 한 줄만** 지는 것을 둔다. 이것이 하는 일은 셋뿐이다:
 * 제목을 세우고 · 남는 자리를 밀고 · 단추를 오른끝에 둔다. 여백은 **부르는
 * 쪽의 것**이라 손대지 않는다 — 열여섯 자리가 저마다 다른 여백을 이미 갖고
 * 있고, 이 부품이 그것을 통일하려 들면 그 열여섯이 전부 움직인다.
 *
 * [OWNER 2026-12-15] 「단추는 카드의 오른쪽 위」가 그 지시의 글자다.
 *
 * ★활자는 `Text font="label1"` 이다 — `TextLabel1` shorthand 가 아니다.
 *  그것은 폐기 예고된 꼴이고, `guards/typography-ratchet.test.ts` 가 세는 수도
 *  그 shorthand 다. 부르는 자리 열여섯이 전부 shorthand 를 쓰고 있었으므로
 *  이 부품으로 바꾸는 만큼 그 수는 **내려간다**.
 */
export function CardTitleRow({
  title,
  helpId,
  as = 'h3',
  right,
  helpExtra,
}: {
  title: string;
  helpId: string;
  /** 머리의 위계. 부르는 쪽 화면의 제목 층을 그대로 따른다. */
  as?: 'h2' | 'h3' | 'span';
  /** 제목과 도움 단추 **사이**에 서는 컨트롤. 단추는 늘 맨 오른쪽이다. */
  right?: React.ReactNode;
  /** 그날 짜이는 문장들 — 상수에 못 적으므로 넘겨서 도움 패널에 세운다. */
  helpExtra?: readonly (string | null | undefined)[];
}) {
  return (
    <HStack gap={1} alignItems="center" width="100%" minWidth={0}>
      <Text font="label1" as={as} noWrap>
        {title}
      </Text>
      {right ? (
        <HStack gap={1} alignItems="center" style={{ marginInlineStart: 'auto' }}>
          {right}
        </HStack>
      ) : null}
      <HStack
        gap={1}
        alignItems="center"
        style={right ? undefined : { marginInlineStart: 'auto' }}
      >
        <CardHelp id={helpId} title={title} extra={helpExtra} />
      </HStack>
    </HStack>
  );
}
