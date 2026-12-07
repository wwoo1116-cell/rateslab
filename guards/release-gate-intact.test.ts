/* 검사 버튼 자체가 **살아 있나**.
 *
 * 2026-12-04 15:22 (`3080ff36`) 에 `scripts/release_check.ps1` 이
 * **14,542 바이트 → 155 바이트**로 잘렸다. 한 줄(RV DV01 검사)을 고치려던 수정이
 * 파일을 **통째로 그 한 줄로 덮었다** — Edit 자리에 Write 가 들어간 사고다.
 *
 * 무서운 쪽은 잘린 것이 아니라 **초록으로 잘렸다**는 것이다: 남은 155 바이트는
 * 아무것도 찍지 않고 `exit 0` 으로 끝나서, 누르는 사람에게는 「통과」로 보인다.
 * 그 상태로 사흘(12-04~12-07) 동안 인계문은 「22줄 전부 PASS」라고 적혀 있었다.
 *
 * 그래서 이 가드는 수의 내용을 보지 않는다 — **관문이 말을 하는지**만 본다.
 * 줄마다 찍고, 요약으로 끝나고, 하나라도 FAIL 이면 0 이 아닌 코드로 죽는가.
 */

import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');
const GATE = path.join(ROOT, 'scripts', 'release_check.ps1');

/** 잘린 판(155바이트)과 멀쩡한 판(14.5KB) 사이. 검사 줄 하나가 ~400바이트다. */
const MIN_BYTES = 8_000;
/** 12-04 의 29줄에서 하나도 못 잃게. 더 늘리는 것은 자유다. */
const MIN_CHECKS = 25;

describe('검사 버튼이 잘리지 않았다', () => {
  const raw = fs.readFileSync(GATE);
  const text = raw.toString('utf8').replace(/^﻿/, '');

  it(`${MIN_BYTES.toLocaleString()} 바이트보다 크다`, () => {
    expect(raw.byteLength).toBeGreaterThan(MIN_BYTES);
  });

  it('BOM 으로 시작한다 — PS 5.1 이 한글을 ANSI 로 읽으면 파서가 죽는다', () => {
    expect([raw[0], raw[1], raw[2]]).toEqual([0xef, 0xbb, 0xbf]);
  });

  it(`검사를 ${MIN_CHECKS}줄 이상 찍는다`, () => {
    const says = text.match(/^\s*Say\s/gm) ?? [];
    expect(says.length).toBeGreaterThanOrEqual(MIN_CHECKS);
  });

  it('PASS/FAIL 을 찍는 함수가 있다', () => {
    expect(text).toMatch(/function Say\s*\(/);
    expect(text).toMatch(/PASS/);
    expect(text).toMatch(/FAIL/);
  });

  it('요약 줄로 끝난다', () => {
    expect(text).toMatch(/전부 PASS/);
  });

  it('하나라도 FAIL 이면 0 이 아닌 코드로 죽는다', () => {
    // 세는 변수 · 그 변수를 늘리는 자리 · 0 이 아닌 종료가 다 있어야 한다.
    expect(text).toMatch(/\$fail/);
    expect(text).toMatch(/\$script:fail\+\+/);
    expect(text).toMatch(/exit 1/);
    expect(text).toMatch(/exit 0/);
  });

  it('`npm run release:check` 가 이 파일을 부른다', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    expect(pkg.scripts['release:check']).toContain('scripts/release_check.ps1');
  });
});
