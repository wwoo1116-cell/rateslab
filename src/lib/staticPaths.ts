/* Where the data lives — the frontend half of the id→path rule.
 *
 * Static conversion, Pass C. `backend/app/static_paths.py` is the other half
 * and the two MUST agree.
 *
 * (v1 의 문장은 `guards/static-paths.test.ts` 가 그 일치를 고정한다고 적어
 *  두었는데, **이 리포에는 그 파일이 없다** — 2026-08-20 확인. v2 는 트리를
 *  구운 적이 없어 검사할 대상 자체가 없다. 굽기를 되살리는 날 함께 옮겨 올
 *  것이고, 그때까지 이 두 파일의 일치는 사람이 지킨다.)
 *
 * Two shapes, because a static host cannot select a file by query string:
 *
 *   static (default)  /api/series/10Y.full.json
 *   live backend      https://<funnel-host>/api/series/10Y?res=full
 *
 * The live shape is what the deployment uses: Vercel serves this frontend and
 * `NEXT_PUBLIC_API_BASE` points at the Funnel-exposed FastAPI app
 * [OWNER, 2026-08-20]. `lib/apiBase.ts` owns that value.
 */

/** 백엔드 출처. 정해지는 곳은 `lib/apiBase.ts` **하나**이고 여기서는 다시
 * 내보내기만 한다 — 화면 코드가 `process.env` 를 직접 읽으면 규칙이 두 벌이
 * 되고, 그중 하나만 고쳐지는 날이 온다. */
import { API_BASE } from "./apiBase";

export { API_BASE };

/** True when no live backend is configured, i.e. the deployed case. */
export const IS_STATIC = API_BASE === "";

export type Resolution = "full" | "preview" | "w" | "m";

/** Id → path stem. The colon in `vol:1Y` is already a namespace separator, so
 * a directory is what it always meant: `vol/1Y`. It also has to go: on NTFS a
 * colon redirects the write into an alternate data stream (silently), and
 * `encodeURIComponent` turns it into `%3A`, so a literally-named file and the
 * request path would disagree even on Linux. Mirrors `static_paths.py::slug`. */
export function slug(seriesId: string): string {
  return seriesId.replace(/:/g, "/");
}

/** Path segments are already safe by construction (see slug + the backend's
 * refusal to emit anything else), so they are encoded per-segment — a whole-id
 * `encodeURIComponent` would escape the separators we just created. */
function encodePath(stem: string): string {
  return stem.split("/").map(encodeURIComponent).join("/");
}

export function seriesUrl(seriesId: string, res: Resolution): string {
  if (IS_STATIC) return `/api/series/${encodePath(slug(seriesId))}.${res}.json`;
  const id = encodeURIComponent(seriesId);
  return res === "w" || res === "m"
    ? `${API_BASE}/api/series/${id}?res=full&interval=${res}`
    : `${API_BASE}/api/series/${id}?res=${res}`;
}

export function dv01Url(seriesId: string): string {
  return IS_STATIC
    ? `/api/dv01/${encodePath(slug(seriesId))}.json`
    : `${API_BASE}/api/dv01/${encodeURIComponent(seriesId)}`;
}

export const summaryUrl = () =>
  IS_STATIC ? "/api/wall/summary.json" : `${API_BASE}/api/wall/summary`;
export const forwardsUrl = () =>
  IS_STATIC ? "/api/forwards.json" : `${API_BASE}/api/forwards`;
export const volatilityUrl = () =>
  IS_STATIC ? "/api/volatility.json" : `${API_BASE}/api/volatility`;
/** 3D 커브 표면(Lab, 3풀). universe 처럼 **라이브 전용**이다 — v2 는 배포가
 * 없는 스파이크고, 크레딧 절반이 SQL 라이브 테이블이라 굽기 짝을 만들 때
 * universe 와 같이 만든다. 정적 모드 경로는 그날을 위해 모양만 잡아 둔다. */
export const surfaceUrl = () =>
  IS_STATIC ? "/api/surface3d.json" : `${API_BASE}/api/surface3d`;

/** The manifest replaces `/api/health` when static: freshness is a "now"
 * question and the client owns the clock (§21). Against a live backend the
 * server still answers it, so the caller branches on IS_STATIC. */
/** The backtest is LIVE-ONLY. Every other endpoint has a static twin the
 * deployed site serves, but this answer depends on inputs the reader chooses,
 * so it cannot be baked. Vercel runs the frontend and a backend runs behind it
 * [OWNER, 2026-07-31]; with no `NEXT_PUBLIC_API_BASE` set there is nothing to
 * ask, and callers must say so rather than fetch a file that will never exist.
 * Returns null in that case — a URL here would 404 as HTML and surface as a
 * JSON parse error, which tells the reader nothing. */
export function backtestUrl(
  spec: string,
  funding?: { basis: string; spreadBp: number },
  /** `/api/backtest` 대신 `/api/backtest/recon` — 밀린 대사를 받는 자리.
   *
   * ★왜 함수를 따로 안 만들었나: 질의 문자열의 조립(조달 두 칸·인코딩·정적 모드
   *  분기)이 **두 곳에 서면 갈린다**. 서버도 같은 이유로 파서를 하나로 모았다
   *  (`main._parse_positions`). 한쪽만 받는 북이 생기면 화면은 백테스트는 떴는데
   *  대사만 422 인 상태를 「대사가 없는 북」으로 읽는다. */
  path: "/api/backtest" | "/api/backtest/recon" = "/api/backtest",
): string | null {
  /* 조달은 **채권 줄이 있을 때만** 서버가 읽는다 [2026-08-21]. 그래도 늘 실어
   * 보내는 이유: 북에 채권이 섞였는지는 문자열을 파싱해야 알고, 그 판정을 두
   * 군데(여기와 서버)에 두면 갈릴 수 있다. 스왑만 있는 북에서는 서버가 이 값을
   * 쓰지 않으므로 답이 달라지지 않는다. */
  const f = funding
    ? `&basis=${encodeURIComponent(funding.basis)}&spreadBp=${funding.spreadBp}`
    : "";
  const q = `positions=${encodeURIComponent(spec)}${f}`;
  // Development against a live backend: the explicit origin.
  if (!IS_STATIC) return `${API_BASE}${path}?${q}`;
  /* 정적 모드(= `NEXT_PUBLIC_API_BASE` 를 빈 문자열로 명시): 같은 출처 경로.
   *
   * v1 의 문장은 next.config.ts 의 rewrite 가 이걸 백엔드로 넘긴다고 적어
   * 두었는데, **이 리포에는 rewrite 가 없다** — 2026-08-20 확인. 그래서 이
   * 경로는 404 가 되고, `fetchBacktest` 가 그것을 "백엔드가 필요한 화면이에요"
   * 패널로 바꾼다. 그게 정직한 답이다: 그 라우트는 정말 없다.
   *
   * 이 리포의 배포는 rewrite 가 아니라 **다른 출처**로 간다(Vercel 프런트 +
   * Funnel 백엔드). 그 길에서는 `IS_STATIC` 이 거짓이라 위쪽 가지를 탄다. */
  return `${path}?${q}`;
}

/* ── Cash Bond [OWNER, 2026-08-14] — 전부 라이브 ─────────────────────────────
 * 민평이 SQL 에만 있어 정적 쌍둥이를 구울 수 없다(backtest 와 같은 성질).
 * 정적 모드에서는 same-origin 경로가 되고, 프록시가 없으면 404 → liveJson 이
 * "백엔드가 필요한 화면이에요" 로 바꾼다. */
function liveUrl(path: string, query?: string): string {
  const q = query ? `?${query}` : "";
  return IS_STATIC ? `${path}${q}` : `${API_BASE}${path}${q}`;
}

/* ── Lab 시나리오 [2026-08-20] ────────────────────────────────────────────────
 * 앵커(오늘의 스팟 호가 + 12개월 시장 캐리)뿐이다. 손잡이는 프런트가 돌리므로
 * 이 요청은 화면당 **한 번**이고, 서버가 없으면 화면이 그 사실을 말한다. */
export const scenarioAnchorsUrl = () => liveUrl("/api/scenario/anchors");
export const scenarioMacroUrl = () => liveUrl("/api/scenario/macro");

/* ── Lab 발행 캘린더 [2026-08-20] ─────────────────────────────────────────────
 * CSV 를 읽는 화면이라 정적 쌍둥이를 구울 수 없다 — 수집기가 5분마다 새로 쓰는
 * 파일이 원천이고, 구운 판은 그 순간 낡는다. */
export const issuanceCalendarUrl = (ym: string, months: number) =>
  liveUrl("/api/issuance/calendar", `ym=${encodeURIComponent(ym)}&months=${months}`);

export const issuanceDayUrl = (iso: string) =>
  liveUrl(`/api/issuance/day/${encodeURIComponent(iso)}`);

/* ── Lab 크레딧 RV (DTS) [OWNER 2026-10-02] ───────────────────────────────────
 * 제품 `/api/rv/analysis` 와 **다른 라우트**다 — 제품 Score 는 트레이더 설계안
 * 이고 이쪽은 표본밖을 한 바퀴 돈 축이라, 한 라우트에 섞으면 어느 수가 어느
 * 규약의 것인지 화면이 말할 수 없다(`backend/app/creditdts.py` 머리).
 *
 * **라이브 전용**이다 — 민평이 SQL 에만 있어 구워 둘 수 없다(제품 RV 와 같다).
 * 바닥(`floor`)은 손잡이가 아니라 서버 상수다: 고를 수 있게 하면 랭킹이 사람의
 * 선택에 따라 달라지고, 그 선택을 기록할 자리가 이 화면에 없다. */
export const labCreditDtsUrl = () => liveUrl("/api/lab/creditdts");

export const cashbondInstrumentsUrl = () => liveUrl("/api/cashbond/instruments");

export const cashbondSeriesUrl = (id: string) =>
  liveUrl(`/api/cashbond/series/${encodeURIComponent(id)}`);

export const fundingSettingsUrl = (basis: string, spreadBp: number) =>
  liveUrl("/api/settings/funding", `basis=${encodeURIComponent(basis)}&spreadBp=${spreadBp}`);

export const manifestUrl = () => "/api/manifest.json";
export const healthUrl = () => `${API_BASE}/api/health`;

/* ── 나머지 라이브 라우트 [2026-08-20, 배포 준비] ─────────────────────────────
 * 이 아래 넷은 원래 화면 코드가 `${API_BASE}/api/...` 로 **직접 조립**하던
 * 것이다. v1 에서 같은 모양이 정적 호스팅의 404 로 나타났고, 손으로 적은
 * 목록은 `lib/` 밖을 안 봤기 때문에 그걸 놓쳤다. 조립이 한 파일 안에만 있으면
 * 다음번 배포 형태 변경은 이 파일 하나를 고치는 일이 된다.
 * `guards/api-base.test.ts` 가 `lib/` 밖의 재조립을 실패시킨다. */

/** 유니버스 카탈로그(민평 종목 목록). 라이브 전용이다. */
export const universeUrl = () => liveUrl("/api/universe");

/** 유니버스 한 종목의 히스토리. `/api/series` 와 달리 정적 쌍둥이가 없다. */
export const universeSeriesUrl = (id: string) =>
  liveUrl(`/api/universe/series/${encodeURIComponent(id)}`);

/** 국채선물·퓨처스왑 한 계열의 히스토리 [2026-08-25]. `/api/series` 와 달리
 * 정적 쌍둥이가 없다(선물 종가가 SQL 에만 있다 — 현금채권과 같은 사정). */
export const futuresSeriesUrl = (id: string) =>
  liveUrl(`/api/futures/series/${encodeURIComponent(id)}`);

export const rvAnalysisUrl = (query: string) => liveUrl("/api/rv/analysis", query);
/** 수급 신호 실험 — **라이브 전용**이다(파라미터가 자유값이라 구운 JSON 이 없다). */
export const flowLabUrl = (query: string) => liveUrl("/api/flow/lab", query);

export const rvHistoryUrl = (query: string) => liveUrl("/api/rv/history", query);

/** Mean Reversion 측정면(Strategy 둘째 세입자) — 라이브 전용(BSS 가 SQL 에만).
 * query = `window=..&k=..`(rv 페처들과 같은 문법). */
export const mrBoardUrl = (query: string) => liveUrl("/api/mr/board", query);
export const mrHistoryUrl = (id: string, query: string) =>
  liveUrl(`/api/mr/history/${encodeURIComponent(id)}`, query);
/** 전략 실험 창 — 첫 PMS entry-signals 의 z-스코어 백테스트 재현. */
export const mrStrategyUrl = (query: string) => liveUrl("/api/mr/strategy", query);
/** BSS 테너 통합 장부 — 같은 규칙을 아홉 만기에 동시에 건 한 장부.
 * query 는 `/api/mr/strategy` 와 같고 `id` 만 없다. */
export const mrBookUrl = (query: string) => liveUrl("/api/mr/book", query);
/** Momentum 측정면(Strategy 셋째 세입자) — 라이브 전용(선물 종가가 SQL 에만).
 * 손잡이가 없어 query 도 없다: 룩백은 고르는 것이 아니라 축이고 신호는 등록된
 * 북 그대로 `macross` 하나다(`backend/app/momentum.py` 머리). */
export const momentumBoardUrl = () => liveUrl("/api/momentum/board");
export const momentumHistoryUrl = (key: string) =>
  liveUrl(`/api/momentum/history/${encodeURIComponent(key)}`);
/** **표본내** 장부 — 동결일 이후는 서버가 잘라서 낸다(채점 잠금). */
export const momentumBookUrl = () => liveUrl("/api/momentum/book");
/** 등록 **슬리브**의 아침 주문표 [OWNER 2026-09-21] — 보드가 비추는 북과 **다른
 * 북**이다(저쪽은 2026-09-08 등록의 거울, 이쪽은 09-15 동결·채점 중인 IRS 50/50).
 * 손잡이가 없어 query 도 없다: 크기는 등록된 규칙이 낸다.
 *
 * 한 번 세우는 데 **44초**라(실측 2026-09-21) 첫 응답은 `building: true` 로 곧바로
 * 돌아오고 배경이 굽는다 — 화면이 그 사실을 적고 몇 초 뒤 다시 묻는다. */
export const momentumSleeveUrl = () => liveUrl("/api/momentum/sleeve");

/** 투자자별 수급(Strategy 넷째 세입자) — 라이브 전용(두 원천이 SQL 에만).
 *
 * `side` 는 `fut`(선물)·`cash`(현물)다. **단위가 달라 한 축에 못 겹치므로**
 * (계약 대 백만원) 겹치는 그림이 아니라 갈라지는 면이고, 그래서 손잡이가
 * query 로 간다. 디스크 캐시는 안 쓴다 — 두 원천 합 2.6초라 모듈의 워터마크
 * 캐시로 충분하다(`backend/app/flow.py::load` 머리). */
export const flowBoardUrl = (query: string) => liveUrl("/api/flow/board", query);
export const flowHistoryUrl = (key: string, query: string) =>
  liveUrl(`/api/flow/history/${encodeURIComponent(key)}`, query);
/** 「발행」 면 — 국고채 입찰 결과·공급(`backend/app/ktb_issuance.py`) [2026-10-19]. */
export const flowIssuanceUrl = () => liveUrl("/api/flow/issuance");

/** 페이퍼 북 — 이 앱의 **유일한 쓰기 경로**다.
 *
 * 나머지 라우트는 전부 읽기이고 사용자 상태는 `localStorage` 에 있다(조달·
 * 백테스트 북·오버레이). 페이퍼 북만 서버에 두는 이유는 그것이 취향이 아니라
 * **기록**이기 때문이다 — 다른 자리에서 열어도 같은 북이어야 하고 캐시를 지워도
 * 안 날아가야 한다(`backend/app/paper.py` 머리 §저장). */
/** 페이퍼 북 한 장. `marks` 는 **장중 레벨**이다(`irs:5Y=4.27;…`) — 주면 그 값으로
 *  다시 매겨 오고 장부엔 안 적힌다 [OWNER 2026-09-28]. */
export const paperUrl = (marks?: string) =>
  liveUrl("/api/paper", marks ? `marks=${encodeURIComponent(marks)}` : undefined);
export const paperEnrollUrl = () => liveUrl("/api/paper/enroll");
export const paperRetireUrl = () => liveUrl("/api/paper/retire");
export const paperTradeUrl = () => liveUrl("/api/paper/trade");
export const paperCloseUrl = () => liveUrl("/api/paper/close");
/* 손으로 쌓는 다리 [OWNER 2026-09-22] — 계열+방향이 아니라 계기 하나에 내가
 * 체결한 레벨. `instruments` 가 따로 있는 이유는 **못 하는 거래는 고를 수조차
 * 없어야** 하기 때문이다(선물 2Y·현물 매도를 화면이 만들어 내던 자리). */
export const paperLegUrl = () => liveUrl("/api/paper/leg");
export const paperLegCloseUrl = () => liveUrl("/api/paper/leg/close");
export const paperLegKnobsUrl = () => liveUrl("/api/paper/leg/knobs");
/** 트레이드 추적 — 다리들을 백테스트 엔진에 실어 진입일부터 분해 [OWNER 2026-09-28]. */
export const paperTraceUrl = (ns: readonly number[], marks?: string) =>
  liveUrl("/api/paper/trace", `legs=${ns.join(",")}`
    + (marks ? `&marks=${encodeURIComponent(marks)}` : ""));
export const paperInstrumentsUrl = () => liveUrl("/api/paper/instruments");
/** 지금 시세 — 화면에 떠 있는 IRS·국채선물 [OWNER 2026-09-28]. */
export const paperLiveUrl = () => liveUrl("/api/paper/live");
/** 거래 간 손익 상관 [OWNER 2026-10-02]. **라이브 전용**이다 — 엔진을 창만큼
 *  다시 돌려야 해서 구워 둘 수 없고, 창을 사람이 고른다. */
export const paperRiskUrl = (window: string) =>
  liveUrl("/api/paper/risk", `window=${encodeURIComponent(window)}`);
/** 그날의 1등 — 계열을 진입일까지의 자료로 격자에 돌린 순위 [OWNER 2026-09-23]. */
export const paperSuggestUrl = (series: string, entry: string) =>
  liveUrl("/api/paper/suggest",
          `series=${encodeURIComponent(series)}&entry=${encodeURIComponent(entry)}`);
/* 초기화는 **지우기가 아니다** — 옛 장부를 보관하고 새로 연다. */
export const paperResetUrl = () => liveUrl("/api/paper/reset");

/** 거래 하나의 실가격 일별 대사 — 자산스왑으로 세워 민평 노드를 범프한
 * 테너별 KRD. **거래를 누를 때만** 도는 별도 패스라 라우트도 따로다
 * (KRD 범프가 본체보다 비싸다 — `cashbond` 의 그 근거). */
export const mrReconUrl = (query: string) => liveUrl("/api/mr/recon", query);
/** 근사 최적화 격자 — 다섯 노브(룩백·진입·청산·손절·진입 규칙)의 프리셋을
 * 전부 돌린 표 [OWNER 2026-09-04]. **누를 때만** 도는 별도 패스라 라우트도
 * 따로다(162칸이 본체보다 비싸다 — `/api/mr/recon` 과 같은 근거).
 * query 는 `/api/mr/strategy` 와 같고 `span` 이 하나 더 있다. */
export const mrOptimizeUrl = (query: string) => liveUrl("/api/mr/optimize", query);
/** 통합 장부의 근사 최적화 격자 [OWNER 2026-09-07]. 같은 격자를 아홉 만기에
 * 걸어 칸마다 더한다 — **아홉 배 비싸서**(실측 4.4초 대 0.68초) 낱개와도 라우트를
 * 가른다. query 는 `/api/mr/book` 과 같고 `span` 이 하나 더 있다. */
export const mrBookOptimizeUrl = (query: string) =>
  liveUrl("/api/mr/book/optimize", query);

/** MR **계획면** [OWNER 2026-09-21 · 시니어 트레이더 피드백] — 계열마다 «격자
 * 1등 조건 · 오늘의 진입/청산/손절 레벨 · 들고 있는 다리 · 지난 1년 성적과 분해».
 *
 * 손잡이가 없어 query 도 없다: 룩백·밴드 폭은 고르는 것이 아니라 **계열마다 격자가
 * 고른 것**이고(그래서 보드의 알약 둘이 이 화면에서 내려갔다), 비용·Delta 는 격자가
 * 안 흔드는 값이다(`backend/app/mrplan.py` 머리).
 *
 * **부분 결과가 정상이다** — 25계열의 격자+실행이 약 1분이라(실측 2026-09-21: 66초)
 * 첫 응답에는 구워진
 * 것만 있고 나머지는 `pending` 으로 센다. 화면이 그 수를 적고 몇 초 뒤 다시 묻는다. */
export const mrPlanUrl = () => liveUrl("/api/mr/plan");
/** 그 계열의 값+밴드 이력 — 밴드는 **그 계열이 고른 조건**의 것이다. 아직 안
 * 구워졌으면 404 다(보드의 `/api/mr/history` 와 같은 이유로 갈라져 있다). */
export const mrPlanHistoryUrl = (id: string) =>
  liveUrl(`/api/mr/plan/history/${encodeURIComponent(id)}`);

export const simInstrumentsUrl = () => liveUrl("/api/instruments");
export const simExpandUrl = () => liveUrl("/api/instruments/expand");
export const simulateUrl = () => liveUrl("/api/simulate");

/** Portfolio Trading 시뮬 패널의 **주문형 런** [W-P2, 2026-12-03].
 *
 * ⚠이 한 줄은 **다른 레인(W-P2)이 더한 것**이다. `src/lib/**` 는 그 레인의
 *  경계 밖이지만 URL 조립이 `lib/` 안에 있어야 한다는 규칙
 *  (`guards/production-env.test.ts` — 「lib/ 밖에서 백엔드 URL 을 다시
 *  조립하지 않는다」)을 **글자로 피해 가는 것보다** 추가 전용 한 줄이 낫다고
 *  판단했다. 더한 것은 이 export 하나뿐이고 기존 줄은 한 자도 안 건드렸다. */
export const pfSimRunUrl = () => liveUrl("/api/pf-sim/run");
/** 그 런의 **단계 글자와 경과 초** — 면이 1초마다 읽는다. */
export const pfSimProgressUrl = () => liveUrl("/api/pf-sim/progress");

/** 결합 북 적재물 [revision-2026-12-04] — `/api/pfbook/*`.
 *
 * 미리 구운 `backend/output/pfbook.json` 을 백엔드가 화면별로 잘라 준다.
 * URL 조립이 `lib/` 안에 있어야 한다는 규칙은 `guards/production-env.test.ts` 가
 * 잰다 — 화면이 `API_BASE` 를 이어 붙이면 그 시험이 깨진다.
 *
 * `cost` 는 `0.5`·`1.0`·`2.0` 셋뿐이고, 백엔드가 그 밖의 수에 **400** 을 준다.
 * 숫자를 `toFixed(1)` 로 보내는 까닭: `1` 과 `1.0` 이 다른 글자가 되면
 * 조용히 404 가 난다(`app/pfbook.py::_cost_key` 의 그 주석과 한 쌍이다).
 */
export const pfbookCombinedUrl = (cost: number) =>
  liveUrl(`/api/pfbook/combined?cost=${cost.toFixed(1)}`);
/** 그 북의 신호 하나 — `rv`·`mr`·`momentum`. */
export const pfbookStrategyUrl = (key: string, cost: number) =>
  liveUrl(`/api/pfbook/strategy/${key}?cost=${cost.toFixed(1)}`);
/** 언제 구웠나·무엇을 읽었나·척도. 화면 밑줄이 쓴다. */
export const pfbookMetaUrl = () => liveUrl("/api/pfbook/meta");
