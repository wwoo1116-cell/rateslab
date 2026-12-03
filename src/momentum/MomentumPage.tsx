'use client';

/* Momentum 의 **스위치 한 장** — 깃발이 켜지면 개정면, 꺼지면 오늘의 면 [2026-12-03].
 *
 * ## 왜 파일이 하나 늘었나
 *
 * `src/app/page.tsx` 가 `{ MomentumPage } from '@/momentum/MomentumPage'` 를 읽고,
 * 그 파일은 **다섯 레인이 같이 쓰는 입구**라 이 레인이 손대지 않는다. 그래서
 * 이름을 지키고 안쪽을 가른다:
 *
 *     MomentumPage         이 파일 — 깃발만 본다
 *     MomentumDemoPage     개정면(깃발 켬)
 *     MomentumLegacyPage   2026-12-03 아침의 그 면(깃발 끔) — 한 글자도 안 바꿨다
 *
 * ★**깃발이 꺼지면 오늘의 행동이 바이트 그대로여야 한다.** 그래서 옛 파일은
 *  `git mv` 로 이름만 옮기고 `export` 한 줄만 고쳤다 — 그 등식을
 *  `guards/momentum-flag-off.test.tsx` 가 잰다(깃발 끈 렌더가 옛 면과 같은 DOM).
 *
 * 깃발은 **하나**다(`lib/demoFlag.ts` 의 그 근거) — 이 날 들어온 모든 면이 같은
 * 이름을 읽는다.
 */

import { DEMO_2026_12_03 } from '@/lib/demoFlag';

import { MomentumDemoPage } from './MomentumDemoPage';
import { MomentumLegacyPage } from './MomentumLegacyPage';

export function MomentumPage() {
  return DEMO_2026_12_03 ? <MomentumDemoPage /> : <MomentumLegacyPage />;
}
