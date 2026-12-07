import type { Metadata } from 'next';

import '@coinbase/cds-icons/fonts/web/icon-font.css';
import '@coinbase/cds-web/defaultFontStyles';
import '@coinbase/cds-web/globalStyles';

import '@/theme/direction.css';
import '@/theme/motion.css';
import '@/theme/type.css';
import '@/theme/terminal.css';

import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'KRW IRS Monitor',
  description: 'v2 spike — CDS component layer',
  /* **떠 있는 번들이 어느 커밋인지 머리에 적는다** [2026-12-07].
   *
   * 그 전에는 알 길이 없었다: 배포된 HTML 에 커밋도 빌드 id 도 없어서
   * 「운영이 지금 무슨 코드인가」를 사람이 **추측**했고, 12-04 인계문은
   * 그래서 `ce4ce70` 이라고 **적어서** 전했다. 적힌 것은 증거가 아니다.
   *
   * 값은 `next.config.ts` 가 빌드 때 박는다(Vercel 은 제 `VERCEL_GIT_COMMIT_SHA`,
   * 로컬은 `git rev-parse HEAD`). 읽는 법 둘:
   *   curl -s https://… | grep sauron-commit
   *   curl -s https://…/version            ← `src/app/version/route.ts` */
  other: { 'sauron-commit': process.env.NEXT_PUBLIC_SAURON_COMMIT ?? 'unknown' },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
