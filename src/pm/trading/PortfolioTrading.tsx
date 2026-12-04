'use client';

/* **Portfolio Trading** — Portfolio 탭의 화면 [2026-12-03].
 *
 * ## 이 화면이 페이퍼 북을 «대신한다» — 지우는 것이 아니다
 *
 * [OWNER 2026-12-03 개정] 「Portfolio 탭 안에서 페이퍼 북 화면은 빠지고 Portfolio 가
 * Portfolio Trading 이 된다. **UI 에서만** 빼고, 깃발을 끄면 페이퍼 북이 오늘 그대로
 * 돌아온다. 코드·백엔드 라우트·쌓인 자료는 지우지 마라.」
 *
 * 그래서 바뀐 자리는 **`app/page.tsx` 의 분기 한 줄**뿐이다:
 *
 *     깃발 ON   <PortfolioTrading />     ← 이 파일
 *     깃발 OFF  <PortfolioPage />        ← 페이퍼 북, 오늘과 한 글자도 안 다름
 *
 * `src/pm/PortfolioPage.tsx`(1,829줄)도 `src/pm/api.ts` 도 `/api/paper/*` 도
 * `backend/data/paper_book.json` 도 **그대로 있다.**
 *
 * ⚠Portfolio 탭 **밖**에 페이퍼 백엔드를 쓰는 자리가 하나 있다 —
 *  `src/lab/irs/api.ts` 가 `/api/paper/live` 로 실시간 IRS 마크를 읽는다.
 *  라우트를 안 건드리므로 그 화면은 영향이 없다(전수조사 2026-12-03).
 *
 * ## 모드 둘
 *
 *     백테스트    미리 구운 변형 여섯 — 744영업일
 *     시뮬레이션  시나리오마다 경로 하나 · 결합 방식과 스톱의 조합 넷
 *
 * 둘 다 **엔진을 안 부른다**(지시). 면은 JSON 만 읽는다 — `data.ts` 한 곳에서.
 *
 * ## 이 파일이 지는 것은 **틀** 셋뿐이다 [지시 2026-12-03]
 *
 *   ① 제목 **하나** — 「Portfolio」 머리를 따로 두지 않는다. 탭 이름이 이미 그
 *      말을 하고, 두 벌이면 같은 낱말이 세로로 두 번 선다.
 *   ② 모드 스위치가 제목 **바로 오른쪽**에 붙는다(종전에는 줄 반대쪽 끝이라
 *      제목과 스위치가 서로 무관한 것처럼 보였다).
 *   ③ 높이를 **채운다** — `flexGrow` + `minHeight={0}`. 바깥 셸이 `100vh ·
 *      overflow: hidden` 이므로(`app/page.tsx:484`) 창은 안 구르고, 대신 안쪽이
 *      안 자라면 카드가 회색 바탕 위에 떠서 밑에 빈 띠가 남는다.
 *
 * 메타 줄·손잡이·카드는 모드마다 다르므로 **모드 화면이** 진다.
 *
 * ## 2026-12-04 개정 — 탭이 **둘에서 다섯으로** [OWNER]
 *
 * 「모드 둘(백테스트 | 시뮬레이션)」이 「서브탭 다섯」으로 바뀌었다:
 *
 *     결합 북 | RV | MR | Momentum | 시뮬레이션
 *
 * 그 다섯을 지는 것은 `src/pm/book/BookTabs.tsx` 이고, 이 파일은 **그것을 띄우는
 * 한 줄**로 줄었다. 틀 셋(제목 하나·스위치가 제목 오른쪽·높이를 채운다)은
 * `BookTabs` 가 그대로 이어받았다.
 *
 * 두 가지를 **안 지웠다**:
 *   - **`BacktestView` 는 파일로 남아 있다.** 새 탭 목록에 백테스트 칸이 없어서
 *     이 화면에서 안 걸리는 것뿐이고, 코드는 그대로다(되살리려면 `BookTabs` 의
 *     `TABS` 에 한 줄 더하면 된다). 지시가 「다섯」이라 목록만 따랐다.
 *   - **`SimulationView` 는 한 자도 안 고쳤다** [OWNER 2026-12-04]. 시뮬레이션
 *     칸은 오늘 것을 그대로 띄운다 — `/api/pf-sim/*` 도 그 엔진도 범위 밖이다.
 */

import { BookTabs } from '@/pm/book/BookTabs';

export function PortfolioTrading() {
  return <BookTabs />;
}
