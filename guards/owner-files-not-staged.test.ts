/* 오너의 자료 파일은 **가지에 안 올린다** — 색인을 직접 들여다본다.
 *
 * ## 두 번 밟았다
 *
 * `517e2500`(2026-12-04): `git add -A … backend/` 가 오너의 커밋 안 된 수정
 * 넷을 쓸어 담았다. 그때 「D-2 에 적어 놓고 어겼다」고 적고 되돌렸다.
 *
 * `ec0f35ca`(2026-12-08): 같은 일이 다시 났다. 이번엔 파일을 **열거하여**
 * `git add` 했는데도 그 안에 `backend/data/macro_themes_daily.csv` 가 끼었다.
 * 그 파일은 그날 **내 스크립트가 쓴 것이 아니다** — mtime 이 12-07 22:47 로
 * 오너 쪽 파이프라인이 밤에 갱신한 것이고, 나는 그걸 「내 베이크가 만든
 * 산출물」로 읽고 담았다.
 *
 * 두 번 다 **사람의 조심**으로 막으려 했고 두 번 다 실패했다. 그래서 기계가
 * 막는다.
 *
 * ## 이 가드가 재는 것
 *
 * `git diff --cached --name-only` — **색인에 든 것**만 본다. 작업 사본이
 * 바뀐 것은 아무 문제가 아니다(오너 파이프라인이 날마다 쓴다). 문제는 그것이
 * **커밋에 들어가는 것**이다. 그래서 평소에는 조용하고, 담긴 순간에만 빨개진다.
 *
 * ★추적되는 파일이라는 것이 「담아도 된다」는 뜻이 아니다 — 셋 다 이미 가지에
 *  있지만, 그 내용은 **오너가 정하는 것**이고 내 베이크가 덮어쓸 것이 아니다.
 *  고칠 일이 생기면 오너에게 말하고, 내가 담지 않는다.
 *
 * ★git 이 없거나 리포가 아니면 **건너뛰지 않고 통과**시킨다 — 이 가드가 지키는
 *  것은 커밋이고, 커밋이 없는 자리에서는 지킬 것이 없다.
 */

import { execFileSync } from 'node:child_process';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '..');

/** 오너가 쥔 자료 파일 — 내 커밋에 들어가면 안 되는 것. */
const OWNER_FILES = [
  'backend/data/macro_themes_daily.csv',
  'backend/output/sleeve_daily_ledger.json',
  'backend/output/sleeve_execution_daily.csv',
];

function staged(): string[] | null {
  try {
    const out = execFileSync('git', ['diff', '--cached', '--name-only'], {
      cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out.split('\n').map((s) => s.trim()).filter(Boolean);
  } catch {
    return null;   /* git 이 없다 — 지킬 커밋도 없다 */
  }
}

describe('오너의 자료 파일이 색인에 없다', () => {
  it('셋 중 어느 것도 스테이지되지 않았다', () => {
    const files = staged();
    if (files === null) return;
    const hit = OWNER_FILES.filter((f) => files.includes(f));
    expect(hit, `오너 파일이 커밋에 담겼어요 — \`git restore --staged\` 로 빼고, `
      + `바뀐 내용은 오너에게 말하세요: ${hit.join(', ')}`).toEqual([]);
  });

  it('지켜야 할 이름 셋이 그대로다 — 목록이 조용히 줄지 않는다', () => {
    /* 목록을 지워서 초록을 얻는 길을 막는다. */
    expect(OWNER_FILES).toHaveLength(3);
    expect(OWNER_FILES).toContain('backend/data/macro_themes_daily.csv');
  });
});
