import { FlatCompat } from '@eslint/eslintrc';

const compat = new FlatCompat({ baseDirectory: import.meta.dirname });

/* `next lint` is deprecated in Next 15 and prompts interactively on first run,
 * which would hang an unattended gate. ESLint is invoked directly instead. */
const config = [
  {
    ignores: [
      '.next/**',
      'node_modules/**',
      'backend/**', // python; not this linter's business
      'next-env.d.ts',
      /* 스킬 꾸러미. **git 이 안 쫓는 디렉터리**라 리포 코드가 아닌데도 린터가
         훑어서 `react-hooks/rules-of-hooks` 3건을 빨갛게 냈다 — 새 클론이나
         CI 에는 아예 없는 파일이고, 워크트리마다 있고 없고가 갈린다(레인 하나는
         「0 errors」, 주 체크아웃은 「3 errors」였다). 남겨 두면 다음 사람이
         자기 변경이 깬 줄 알고 그걸 쫓는다. [2026-12-03] */
      '.agents/**',
    ],
  },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
];

export default config;
