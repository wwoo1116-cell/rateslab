'use client';

/* Flow 의 **되돌림 스위치** — 이 파일에는 화면이 없다 [2026-12-03].
 *
 * ## 왜 파일이 하나 더 생겼나
 *
 * `src/app/page.tsx` 가 `{ FlowPage } from '@/flow/FlowPage'` 를 임포트하고,
 * 그 파일은 이 레인이 **만지지 않는다**(다른 레인 둘이 같은 파일의 다른 가지를
 * 고치는 중이다). 그래서 깃발 분기를 저쪽에 둘 수 없다 — 이름을 그대로 두고
 * **이 자리의 내용**을 바꾸는 쪽이 유일한 길이다:
 *
 *     오늘의 화면      `FlowLegacyPage`  (`FlowPage.tsx` 를 git mv 한 것 ·
 *                                        수출 이름 한 줄 말고는 **한 글자도** 안 고쳤다)
 *     개정판           `FlowDemoPage`
 *
 * 깃발은 **하나**다(`lib/demoFlag`) — 이날 들어온 것 전부가 같은 이름 뒤에
 * 선다는 지시였다. 끄면 오늘의 행동이고, 그것이 시험으로 못박혀 있다
 * (`guards/flow-demo.test.tsx` §깃발).
 *
 * ## 왜 이 파일이 분기 **말고는** 아무것도 안 하나
 *
 * 스위치에 손잡이나 상태가 끼면 「끄면 오늘과 같다」가 더 이상 구조적으로
 * 보장되지 않는다 — 두 판이 공유하는 코드가 생기고, 그 코드를 고치면 꺼진
 * 쪽도 같이 바뀐다. 그래서 여기는 **삼항 하나**다.
 */

import { DEMO_2026_12_03 } from '@/lib/demoFlag';

import { FlowDemoPage } from './FlowDemoPage';
import { FlowLegacyPage } from './FlowLegacyPage';

export function FlowPage() {
  return DEMO_2026_12_03 ? <FlowDemoPage /> : <FlowLegacyPage />;
}
