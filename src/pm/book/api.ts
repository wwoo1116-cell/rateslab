/**
 * 결합 북 적재물을 가져온다 — `/api/pfbook/*` (2026-12-04).
 *
 * URL 은 **`lib/staticPaths` 가 짓는다.** 여기서 `API_BASE` 를 이어 붙이면
 * `guards/production-env.test.ts` 가 깨진다(`src/lib/apiBase.ts:110-112`).
 *
 * ## 404 를 만났을 때 원인을 단정하지 않는다 (CLAUDE.md)
 *
 * 404 가 말해 주는 사실은 「그 라우트/자료가 없다」 하나뿐이다. 갈라지는 원인은
 * 셋이고 화면은 그 셋을 구별할 방법이 없다:
 *   ① 백엔드가 아예 없다(정적 배포) ② 백엔드가 낡았다(라우트 추가 뒤 재기동 안 함)
 *   ③ 적재물을 안 구웠다(`bookpipe_build.py`)
 * 그래서 `ROUTE_MISSING_DETAIL` 을 그대로 쓰고, 화면이 더하는 것은 **제가 무엇을
 * 읽는지**(「이 화면은 `/api/pfbook` 을 읽어요」)이지 원인이 아니다.
 */
import { ROUTE_MISSING_DETAIL, unreachableDetail, withDeadline } from '@/lib/apiBase';
import { pfbookCombinedUrl, pfbookMetaUrl, pfbookStrategyUrl } from '@/lib/staticPaths';

import type { CombinedPayload, CostMult, StrategyKey, StrategyPayload } from './types';

/** 적재물을 못 읽었을 때. 문구는 **클래스가 정본**이다 — 화면이 `e.message` 를
 *  그대로 세우는 자리가 있어서(CLAUDE.md 그 규칙) 기본값을 여기 둔다. */
export class BookUnavailable extends Error {
  constructor(message = ROUTE_MISSING_DETAIL) {
    super(message);
    this.name = 'BookUnavailable';
  }
}

async function get<T>(url: string): Promise<T> {
  let res: Response;
  try {
    res = await withDeadline(fetch(url, { cache: 'no-store' }));
  } catch {
    // 응답을 **못 받았다** — 여기가 「꺼져 있을 수 있다」가 맞는 유일한 자리다.
    throw new BookUnavailable(unreachableDetail());
  }
  if (res.status === 404) throw new BookUnavailable();
  if (!res.ok) {
    // 백엔드가 사람 말을 담아 주면 그것을 쓴다(400 의 「비용 배수는 …」).
    let detail = '';
    try {
      detail = ((await res.json()) as { detail?: string })?.detail ?? '';
    } catch {
      detail = '';
    }
    throw new BookUnavailable(detail || `적재물을 못 읽었어요 (HTTP ${res.status}).`);
  }
  return (await res.json()) as T;
}

export const fetchCombined = (cost: CostMult): Promise<CombinedPayload> =>
  get<CombinedPayload>(pfbookCombinedUrl(cost));

export const fetchStrategy = (key: StrategyKey, cost: CostMult): Promise<StrategyPayload> =>
  get<StrategyPayload>(pfbookStrategyUrl(key, cost));

export type BookMeta = {
  generated?: string;
  asof?: string;
  keys?: readonly string[];
  source?: Record<string, string>;
  scale?: { bookScale?: number; marketSigmaBp?: number; note?: string };
};

export const fetchMeta = (): Promise<BookMeta> => get<BookMeta>(pfbookMetaUrl());
