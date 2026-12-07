/* **떠 있는 번들 ↔ 커밋**을 한 번의 요청으로 맞춘다 — `GET /version`.
 *
 * 왜 있나: 2026-12-07 감사에서 운영 `rateslab.vercel.app` 의 HTML 을 받아
 * 커밋을 맞춰 보려 했는데 **맞출 자리가 없었다** — 커밋도 빌드 id 도 번들
 * 어디에도 없다(`"b":"…"` · 40자 sha · `_next/static/<id>/` 전부 0건).
 * 그래서 「운영이 지금 어느 코드인가」가 인계문에 **적힌 말**로만 있었고,
 * 적힌 말은 증거가 아니다. 이 라우트와 `layout.tsx` 의 `sauron-commit` 머리가
 * 그 자리를 만든다.
 *
 * 값은 빌드 시각에 박힌다(`next.config.ts::env`) — Vercel 은 제가 넣어 주는
 * `VERCEL_GIT_COMMIT_SHA`, 로컬 빌드는 `git rev-parse HEAD`.
 */
export const dynamic = 'force-static';

export function GET() {
  return Response.json({
    commit: process.env.NEXT_PUBLIC_SAURON_COMMIT ?? 'unknown',
    branch: process.env.NEXT_PUBLIC_SAURON_BRANCH ?? 'unknown',
    builtAt: process.env.NEXT_PUBLIC_SAURON_BUILT_AT ?? 'unknown',
  });
}
