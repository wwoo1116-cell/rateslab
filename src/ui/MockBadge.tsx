/**
 * **가짜 자료 표식** — 앱 크롬에 한 번 서서 **모든 화면**에 보인다 [OWNER 2026-12-10].
 *
 * ## 왜 백엔드에 물어보나
 *
 * 가짜 모드는 **백엔드 스위치**(`RATESLAB_MOCK=1`)다. 프런트의 빌드 깃발만 보고
 * 적으면 둘이 갈릴 수 있고, 갈리는 쪽이 하필 **「가짜인데 진짜라고 적는」** 쪽이면
 * 사람이 그 수를 믿는다. 그래서 **답을 준 쪽**에게 묻는다: 가짜 백엔드는 모든
 * 응답에 `X-Rateslab-Mock: 1` 머리를 붙이고 `/version` 에 `mock: true` 를 적는다.
 *
 * 못 물어봤으면(네트워크 실패) **아무것도 안 적는다** — 「아마 진짜」라고 적는 것이
 * 이 띠가 막으려는 바로 그 거짓이다. 반대로 가짜일 때는 반드시 선다.
 *
 * ## 왜 빨강이 아닌가
 *
 * 이 리포에서 빨강은 **금리 상승**이다(캐논 §방향색). 경고색으로 쓰면 방향색 규약을
 * 깨뜨린다. 그래서 중립 강조 토큰을 쓰고, 글자가 뜻을 진다.
 */
'use client';

import { useEffect, useState } from 'react';

import { Text } from '@coinbase/cds-web/typography';

import { API_BASE } from '@/lib/apiBase';

export function MockBadge() {
  const [isMock, setIsMock] = useState(false);

  useEffect(() => {
    let alive = true;
    const url = `${API_BASE}/version`;
    fetch(url)
      .then((r) => (r.headers.get('X-Rateslab-Mock') === '1'
        ? { mock: true }
        : r.json()))
      .then((j: { mock?: boolean }) => {
        if (alive && j?.mock === true) setIsMock(true);
      })
      /* 못 물어봤으면 조용히 둔다 — 「아마 진짜」를 적지 않는다. */
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  if (!isMock) return null;
  return (
    <span
      className="sr-mockbadge"
      data-sr-mock="1"
      title="이 화면의 수는 가짜 자료예요. 디자인·배치를 보려고 지어낸 값이라 투자 판단에 쓸 수 없어요."
    >
      <Text as="span" font="legal" noWrap>가짜 자료</Text>
    </span>
  );
}
