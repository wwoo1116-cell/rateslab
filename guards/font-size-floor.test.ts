/* **11px 아래로는 안 내려간다** — 캐논 §글자 크기 계단의 바닥 [OWNER 2026-12-08].
 *
 * ── 왜 이 가드가 필요했나 (실측, 2026-12-08) ─────────────────────────────────
 *
 * 캐논이 2026-12-08 에 적어 둔 계단은 CDS 의 {13,14,16,20,28,40,48,64} 에
 * **12px 과 11px 을 허락된 예외**로 더한 것이고, 「이 둘 **밖의** 새 크기는 쓰지
 * 않는다」로 끝난다. 그런데 그 문장을 **아무도 재고 있지 않았다** —
 * `typography-ratchet` 는 타이포 shorthand 의 수를 지키고, `control-value-font`
 * 는 컨트롤 활자를 지키지만, **CSS 의 날 `font-size` 가 바닥을 뚫는 것**을 보는
 * 자는 없었다.
 *
 * 실측하니 `/terminal` 에서만 **열 자리**가 바닥 아래였다:
 *   8px ×1(`.sr-term-node-glyph`) · 9px ×1(`.sr-term-edgelabel`) ·
 *   10px ×7(tick·tag·node-label·lanelabel·tlglyph·cluster-n·ring0 glyph)
 * 그리고 `type.css` 의 `.sr-mr-rollmark` 하나. 브라우저에서 센 수로도 같았다
 * (계산된 글자 크기 분포: 8px×9 · 9px×3 · 10px×7).
 *
 * 전부 11px 로 올렸다. **올린 뒤에 이 자를 둔다** — 안 두면 다음 사람이 축
 * 글자를 한 칸 더 줄이는 날 아무것도 안 울린다. 이 리포가 이미 여러 번 적은
 * 「고친 자리만 지키는 가드」의 반대쪽이다.
 *
 * ★위쪽은 안 막는다. 바닥만 지킨다 — 큰 글자는 계단 밖이어도 눈에 띄지만
 *  9px 은 아무도 눈치채지 못한 채로 몇 달을 산다(그래서 여기 있었다).
 */
import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { stripComments, walk } from './_source';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = path.join(ROOT, 'src');

/** 캐논이 허락한 바닥. 12·11 이 예외이고 그 아래는 없다. */
const FLOOR = 11;

/** CSS 와 JSX 인라인 style 둘 다에서 **글자 크기 선언**을 찾는다.
 *  CDS 토큰 prop(`font="legal"`)은 테마가 정하므로 이 자의 일이 아니다. */
function declaredSizes(src: string): number[] {
  const body = stripComments(src);
  const out: number[] = [];
  for (const m of body.matchAll(/font-size:\s*'?(\d+(?:\.\d+)?)px'?/g)) out.push(Number(m[1]));
  /* JSX 는 숫자로 적는다 — `fontSize: 10` (React 가 px 를 붙인다). */
  for (const sm of body.matchAll(/style=\{\{([\s\S]*?)\}\}/g)) {
    for (const m of sm[1].matchAll(/\bfontSize\s*:\s*(\d+(?:\.\d+)?)\b/g)) out.push(Number(m[1]));
  }
  return out;
}

type Hit = { file: string; line: number; value: number };

function scan(): Hit[] {
  const out: Hit[] = [];
  for (const f of walk(SRC, ['.css', '.ts', '.tsx'])) {
    const text = stripComments(fs.readFileSync(f, 'utf8'));
    text.split('\n').forEach((line, i) => {
      for (const v of declaredSizes(line)) {
        if (v < FLOOR) {
          out.push({ file: path.relative(ROOT, f).replace(/\\/g, '/'), line: i + 1, value: v });
        }
      }
    });
  }
  return out;
}

describe(`글자는 ${FLOOR}px 아래로 안 내려간다`, () => {
  it('코퍼스를 실제로 훑었다 — 글자 크기를 적은 자리가 있다', () => {
    const all = walk(SRC, ['.css']).flatMap((f) =>
      declaredSizes(fs.readFileSync(f, 'utf8')));
    expect(all.length).toBeGreaterThan(20);
  });

  it(`${FLOOR}px 미만 선언이 하나도 없다`, () => {
    const bad = scan().map((h) => `${h.file}:${h.line}  ${h.value}px`);
    expect(
      bad,
      `캐논 §글자 크기 계단의 바닥은 ${FLOOR}px 입니다(12·11 이 허락된 예외이고 그 아래는 없어요).\n`
        + '축 글자·범례는 11px, 촘촘한 표 몸통은 12px 을 쓰세요.',
    ).toEqual([]);
  });

  /* ── 자기 검증 — 심은 위반을 잡는다 (파일은 안 건드린다) ──────────────────── */
  describe('자기 검증 — 심은 위반을 잡는다', () => {
    const under = (src: string) => declaredSizes(src).filter((v) => v < FLOOR);

    it('CSS 의 바닥 아래 값을 잡는다', () => {
      expect(under('.x { font-size: 10px; }')).toEqual([10]);
      expect(under('.x { font-size: 8px; }')).toEqual([8]);
    });

    it('JSX 인라인 style 의 숫자 글자 크기도 잡는다', () => {
      expect(under('<div style={{ fontSize: 9 }} />')).toEqual([9]);
    });

    it('바닥 위는 통과시킨다', () => {
      expect(under('.x { font-size: 11px; } .y { font-size: 12px; }')).toEqual([]);
      expect(under('<div style={{ fontSize: 16 }} />')).toEqual([]);
    });

    it('CDS 토큰 prop 은 이 자의 일이 아니다', () => {
      expect(under('<Text font="legal" />')).toEqual([]);
    });

    it('주석 속 예시는 세지 않는다', () => {
      expect(under('/* font-size: 9px 는 금지 */')).toEqual([]);
    });
  });
});
