'use client';

/**
 * 패널 제목 옆 ⓘ — 규칙·방법 설명(최대 두 문장)을 숨겨 두는 자리 (2026-12-04,
 * 카피 레인). 오너 평결: 화면은 상태를 보여주고 규칙은 ⓘ 로 옮긴다("설명충").
 *
 * CDS `Tooltip`(hover + **키보드 포커스** 둘 다 연다)을 그대로 쓴다 —
 * `src/ui/ThHelp.tsx` 가 이미 같은 결론을 내렸고(앱 공용 뜻풀이 부품), 포털이
 * 필요한 까닭도 같다(CLAUDE.md 규칙 6 — 루트의 `PortalProvider`가 없으면
 * `Portal` 이 조용히 인라인 Fragment 로 떨어진다).
 *
 * 실제 `<button>` + `aria-label` 이다 — `title=` 혼자는 마우스에만 열려서
 * 키보드 사용자에게는 없는 기능이다.
 */

import { Tooltip } from '@coinbase/cds-web/overlays';
import { Text } from '@coinbase/cds-web/typography';

/** 패널 제목 옆에 두는 ⓘ. `label` 은 스크린리더가 버튼에서 먼저 듣는
 *  aria-label(예: "낙폭 관리 규칙"), `children` 은 툴팁 안의 설명 —
 *  **평서문 최대 두 개**(그 이상은 ⓘ 가 아니라 별도 화면이다). */
export function Info({ label, children }: { label: string; children: string }) {
  return (
    <Tooltip
      content={<Text font="legal" as="span">{children}</Text>}
      maxWidth={280}
      placement="bottom"
    >
      <button
        type="button"
        aria-label={label}
        className="sr-info-btn"
        style={{
          width: 24,
          height: 24,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          background: 'none',
          border: 'none',
          padding: 0,
          margin: 0,
          cursor: 'pointer',
          color: 'var(--color-fgMuted)',
          fontSize: 13,
          lineHeight: 1,
        }}
      >
        <span aria-hidden="true">ⓘ</span>
      </button>
    </Tooltip>
  );
}
