/* 라벨에 **약어를 쓰지 않는다** — `LKTB` 같은 것 [OWNER 2026-12-07].
 *
 * 2026-12-07 변이 시험에서 탭 이름을 「LKTB Backtest」로 바꿨는데 가드 138개가
 * 전부 초록이었다. 지금 코퍼스에 그 약어는 **0건**이고(실측), 그래서 이 가드가
 * 하는 일은 고치는 것이 아니라 **0 을 지키는 것**이다 — 들어오는 순간 빨개진다.
 *
 * ## 무엇이 약어인가
 *
 * 금지 목록은 **터미널 티커**다. 데스크 사람끼리는 통하지만 화면은 사람이
 * 처음 보는 자리이고, 같은 것을 한국말로 적을 자리가 이미 있다:
 *
 *     LKTB / LKTBF / KTBF  →  「국채선물 3년」·「국채선물 10년」
 *     KTB10F               →  같음
 *
 * `IRS`·`DV01`·`RV`·`MR`·`CD`·`MTD`·`YTD` 는 **이 목록에 없다** — 데스크의 일상
 * 어휘이고 캐논(변화 열 머리 `1D`/`MTD`/`YTD`)이 이미 쓰는 말이다. 목록은
 * 오너가 더 부를 때 늘린다. 「약어 전부 금지」로 적으면 그 캐논이 빨개진다.
 *
 * ## 주석은 안 본다
 *
 * 이 파일이 `LKTB` 를 설명으로 적고 있다는 것이 그 까닭이다
 * (`ban-list-read-as-code` 의 교훈).
 */

import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { stripComments, walk } from './_source';

const ROOT = path.resolve(import.meta.dirname, '..');

/** 터미널 티커 — 라벨에 서면 안 된다. */
const BANNED = /\b(LKTBF?|LKTB\d|KTBF|KTB\d{1,2}F)\b/;

describe('라벨에 터미널 약어가 없다', () => {
  const files = walk(path.join(ROOT, 'src'), ['.ts', '.tsx']);

  it('코퍼스를 실제로 훑었다', () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it('`src` 에 금지 약어가 0건', () => {
    const bad: string[] = [];
    for (const f of files) {
      stripComments(fs.readFileSync(f, 'utf8')).split('\n').forEach((line, i) => {
        const m = BANNED.exec(line);
        if (m) bad.push(`${path.relative(ROOT, f)}:${i + 1}  ${m[0]}  ${line.trim().slice(0, 70)}`);
      });
    }
    expect(bad).toEqual([]);
  });
});
