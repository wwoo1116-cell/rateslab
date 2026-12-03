/* Portfolio Trading 이 읽는 적재물 — **갈아 끼우는 자리 한 곳** [2026-12-03].
 *
 * 면은 엔진을 안 부른다(지시). 두 모드가 각각 JSON 하나를 읽고, 그 임포트가
 * 여기 두 줄에 모여 있다 — 통합날 고칠 곳이 **이 파일뿐**이라는 뜻이다.
 *
 * ## 지금 둘이 서로 다른 데서 오는 까닭
 *
 *   백테스트  `src/data/portfolio-backtest.json` — **이미 구워져 있고 스키마가
 *             그대로다**(744영업일 · 변형 여섯 · 슬리브 셋). 손으로 지은 픽스처를
 *             하나 더 만들면 레이아웃을 **가짜 크기**로 시험하게 된다.
 *   시뮬      `__fixtures__/sim.json` — 적재물이 **갈아 치워졌다**(백분위·경로수·
 *             부트스트랩이 전부 없어졌다). 구워져 있는 쪽은 옛 모양이라 새 타입과
 *             안 맞는다. 그래서 픽스처로 선다.
 *
 * ## 통합 절차
 *
 * Rateslab 이 새 모양으로 `src/data/portfolio-sim.json` 을 구우면 아래 `simJson`
 * 임포트 한 줄을 그 경로로 바꾼다. 타입은 안 바뀐다 — 그게 `types.ts` 를 동결한
 * 이유다.
 */

import backtestJson from '@/data/portfolio-backtest.json';

import simJson from '@/data/portfolio-sim.json';
import type { Backtest, Simulation } from './types';

/* JSON 임포트의 추론 타입은 리터럴까지 들어와 다루기 나쁘다 — 캐스트는 **여기
   한 번**이고, 그래서 두 면이 같은 타입을 본다(`types.ts` 머리의 그 근거). */
export const BT = backtestJson as unknown as Backtest;
export const SIM = simJson as unknown as Simulation;
