/* 시뮬 입력 패널의 **주문형 런** 하나 — `POST /api/pf-sim/run`.
 *
 * 프리셋 넷은 구워져 있어서(`src/data/portfolio-sim.json`) 이 길을 안 탄다.
 * 사람이 입력을 고치면, 그때 비로소 백엔드가 **그 입력의 경로**를 돌린다
 * (신호 재실행 + 다리별 엔진 호출 — 새 경로 하나에 실측 31~53초).
 *
 * 응답은 `/api/simulate` 와 같은 **스트리밍**이다: 백엔드가 머리와 공백을 먼저
 * 흘리고 20초마다 또 흘려 프록시 시한을 막는다. JSON 파서가 앞선 공백을
 * 무시하므로 `r.json()` 이 그대로 통하고, 머리가 이미 나간 뒤의 실패는 몸통의
 * `{"detail": …}` 로 온다 — 그 모양이 곧 판별이다(`src/sim/api.ts` 와 같은 규약).
 */

import { TRUNCATED_RESPONSE_MSG } from '@/lib/api';
import { ROUTE_MISSING_DETAIL } from '@/lib/apiBase';
/* URL 조립은 `lib/` 가 진다 — 화면이 베이스를 다시 이어 붙이면 두 곳에 산다
   (`guards/production-env.test.ts` 의 그 규칙). */
import { pfSimProgressUrl, pfSimRunUrl } from '@/lib/staticPaths';

import type { SimScenario } from '../types';

/** 패널이 보내는 입력 **전부**. 해시가 이 전체에서 뜨므로 칸을 몰래 빼면 안 된다. */
export type PanelInputs = {
  days: number;
  /** `base`·`bull`·`bear`·`crisis` 또는 `custom`. */
  case: string;
  anchorTenor: string;
  shockBp: number;
  spread1yBp: number;
  spread10yBp: number;
  shape: 'ramp' | 'step';
  /** 경유점 — 달력일 `D+day` 에서 앵커 기둥의 누적 변동(bp). */
  waypoints: { day: number; bp: number }[];
  events: { date: string; shiftBp: number; cdSpreadBp: number }[];
  method: 'A' | 'C';
  /** 조합 열쇠의 둘째 칸 — `A|stop` 의 그 자리. */
  stop: 'stop' | 'nostop';
};

/** 돌고 있는 런의 **단계와 경과** — 지어낸 비율이 아니라 참된 수 둘이다.
 *
 * 왜 스트림에 안 싣나: 몸통이 하나의 JSON 이라 중간에 글자를 끼우면
 * `res.json()` 이 깨진다(앞선 **공백**만 파서가 무시한다). 그래서 심박은
 * 공백으로 두고 단계는 이 작은 GET 이 진다.
 */
export type RunProgress = {
  step: string | null;
  /** 사람이 읽을 단계 글자. 서버가 가진 목록에서 온다 — 면이 안 지어낸다. */
  label: string | null;
  elapsedMs: number;
  hash: string | null;
  done: boolean;
  steps: string[];
};

/** 한 번 묻는다. 실패는 **조용히 접는다** — 진행 표기가 런을 깨뜨리면 안 된다. */
export async function fetchProgress(): Promise<RunProgress | null> {
  try {
    const r = await fetch(pfSimProgressUrl());
    if (!r.ok) return null;
    return (await r.json()) as RunProgress;
  } catch {
    return null;
  }
}

export type RunResult = {
  scenario: SimScenario;
  /** 입력 전부의 해시 — 어느 입력이 하나라도 바뀌면 갈린다. */
  hash: string;
  asof: string;
  isPreset: boolean;
  keys: string[];
  horizon: { end: string; days: number };
  /** 결과 캐시에서 바로 왔나. */
  cached: boolean;
  wallMs: number;
};

export class PanelRunUnavailable extends Error {
  constructor() {
    super(ROUTE_MISSING_DETAIL);
    this.name = 'PanelRunUnavailable';
  }
}

export async function runPanel(inputs: PanelInputs): Promise<RunResult> {
  const r = await fetch(pfSimRunUrl(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(inputs),
  });
  if (r.status === 404) throw new PanelRunUnavailable();
  if (!r.ok) {
    const detail = await r.json().catch(() => null);
    throw new Error(detail?.detail ?? `pf-sim/run: HTTP ${r.status}`);
  }
  const parsed = await r.json().catch(() => {
    throw new Error(TRUNCATED_RESPONSE_MSG);
  });
  if (parsed && typeof parsed === 'object' && 'detail' in parsed) {
    throw new Error(String((parsed as { detail: unknown }).detail));
  }
  return parsed as RunResult;
}
