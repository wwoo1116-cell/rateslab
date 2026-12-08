/* 계단 밖 `border-radius: Npx` 는 **늘어날 수 없다** — 래칫.
 *
 * `radius-scale` 은 **계단 값(4·8·12·16·24)을 px 로 다시 적은 것**만 본다.
 * 2026-12-07 변이 시험에서 `border-radius: 5px` 를 넣었더니 그 가드가 조용했다 —
 * 계단에 없는 수라 애초에 세지 않았기 때문이다. 캐논은 「raw px 금지」라고
 * 적어 두었는데, 자는 그 절반만 재고 있었다.
 *
 * ## 왜 전면 금지가 아니라 래칫인가
 *
 * 지금 `type.css` 에 계단 밖 값이 **넷** 있다(1·2·3·999px). 전부 토큰으로
 * 옮기는 것은 이 패스의 크기가 아니고, 그중 둘은 그림의 실측값이다(1px 헤어라인·
 * 999px 알약). 그래서 `typography-ratchet` 의 선례를 그대로 쓴다: **오늘의 집합을
 * 천장으로 박고, 새 값이 하나라도 들어오면 실패한다.** 줄이면 내려 적는다 —
 * 절대 올리지 않는다.
 *
 * ★999px 를 「알약」으로 쓰는 것은 토큰이 아니라 관용이다(CDS 반경 계단에
 *  무한 반경이 없다). 목록에 남기되, 새 코드는 `.sr-pillbtn` 을 쓴다.
 */

import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { stripComments, walk } from './_source';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = path.join(ROOT, 'src');

/** CDS 반경 계단. 이 값들은 `radius-scale` 의 일이다(토큰으로 적어야 한다). */
const SCALE = new Set([4, 8, 12, 16, 24]);

/** 오늘의 계단 밖 집합. **오직 줄어들 수만 있다.**
 *
 *  2026-12-08 실측: `src/theme/type.css` 에만 있고 **넷**이다.
 *    1px   헤어라인 표시(`.sr-track-mark` 류)
 *    2px   작은 막대 끝
 *    3px   스파크 막대 끝
 *    999px 알약 — 무한 반경의 관용 표기
 *
 *  ★2026-12-08: 6px·10px 다섯 자리를 계단의 8px(`var(--borderRadius-200)`)로
 *   모아 래칫을 둘 줄였다 [OWNER 결정]. `.sr-strip-collapse`·`.sr-cal-cell`(6) ·
 *   `.sr-wire-scroll`·`.sr-wire-detail`·`.sr-freeparams`(10).
 */
const ALLOWED = new Set([1, 2, 3, 999]);

type Hit = { file: string; line: number; value: number };

function scan(): Hit[] {
  const out: Hit[] = [];
  for (const f of walk(SRC, ['.css', '.ts', '.tsx'])) {
    const text = stripComments(fs.readFileSync(f, 'utf8'));
    text.split('\n').forEach((line, i) => {
      const re = /border-?[Rr]adius:\s*'?([0-9.]+)px'?/g;
      for (const m of line.matchAll(re)) {
        out.push({ file: path.relative(ROOT, f).replace(/\\/g, '/'), line: i + 1, value: Number(m[1]) });
      }
    });
  }
  return out;
}

describe('계단 밖 반경은 늘지 않는다', () => {
  const hits = scan();

  it('코퍼스를 실제로 훑었다 — 반경을 적은 자리가 있다', () => {
    expect(hits.length).toBeGreaterThan(5);
  });

  it('계단 밖 값은 허용 집합 안에만 있다', () => {
    const bad = hits
      .filter((h) => !SCALE.has(h.value) && !ALLOWED.has(h.value))
      .map((h) => `${h.file}:${h.line}  ${h.value}px`);
    expect(bad, '새 계단 밖 반경이에요 — CDS 토큰을 쓰거나, 까닭을 적고 허용 집합에 더하세요').toEqual([]);
  });

  it('허용 집합에 **쓰이지 않는 값**이 남아 있지 않다 — 래칫은 내려만 간다', () => {
    const used = new Set(hits.map((h) => h.value));
    const stale = [...ALLOWED].filter((v) => !used.has(v));
    expect(stale, '이 값들은 이제 안 쓰여요 — 허용 집합에서 지우세요').toEqual([]);
  });
});
