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

/** CDS 반경 계단. 이 값들은 `radius-scale` 의 일이다(토큰으로 적어야 한다).
 *
 *  ★`0` 이 여기 있다 [2026-12-08]. `px` 없는 꼴을 세기 시작하니 `border-radius: 0`
 *   넷이 올라왔는데(`shell.tsx` · `terminal.css` 셋), **0 은 계단 밖 값이 아니라
 *   「둥글리지 않는다」**이고 CDS 토큰 집합에도 `0` 이 있다(`borderRadius={0}`).
 *   래칫의 예외로 넣으면 "사유 있는 이탈" 로 적게 되므로, 계단 쪽에 둔다. */
const SCALE = new Set([0, 4, 8, 12, 16, 24]);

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
      /* ★`px` 를 **안 적은 꼴도 센다** [2026-12-08]. 종전 정규식은 `px` 를 요구해서
         JSX 인라인 style 의 `borderRadius: 2`(숫자 — React 가 px 를 붙인다)를
         한 건도 못 봤다. 이 파일 머리가 "type.css 에만 있고 **넷**이다" 라고
         적어 둔 것이 그 눈먼 자리의 증거다 — 실측하니 `src/pm/book/**` 에
         여섯(1·2·999)이 더 있었고, 전부 이미 허용 집합 안이라 **고칠 값은
         없었지만 자가 안 보고 있었다**. 보는 것과 통과하는 것은 다른 일이다.

         CDS 토큰 prop(`borderRadius={200}`)은 콜론이 아니라 `=` 라 안 걸린다 —
         그쪽은 `radius-scale` 의 일이다. */
      const re = /border-?[Rr]adius:\s*'?([0-9.]+)(?:px)?'?/g;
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

  /* ── 자기 검증 — 심은 위반을 잡는다 (파일은 안 건드린다) ──────────────────
   *
   * 이 가드에는 이 블록이 **없었다**. 그래서 2026-12-08 까지 「`px` 없는 꼴을
   * 못 본다」는 사실이 초록 뒤에 숨어 있었다 — 자가 무엇을 못 보는지는, 못 보는
   * 것을 심어 봐야만 드러난다. `control-parity` 의 그 문법을 그대로 쓴다:
   * 글자를 함수에 **먹여** 보고, 소스는 건드리지 않는다. */
  describe('자기 검증 — 심은 위반을 잡는다', () => {
    const found = (src: string) => {
      const out: number[] = [];
      const re = /border-?[Rr]adius:\s*'?([0-9.]+)(?:px)?'?/g;
      for (const m of stripComments(src).matchAll(re)) out.push(Number(m[1]));
      return out;
    };

    it('CSS 의 계단 밖 px 를 잡는다', () => {
      expect(found('.x { border-radius: 5px; }')).toEqual([5]);
    });

    it('★JSX 인라인 style 의 **숫자** 반경을 잡는다 — 종전에 못 보던 꼴', () => {
      expect(found('<div style={{ borderRadius: 5 }} />')).toEqual([5]);
      expect(found('<div style={{ width: 7, borderRadius: 2 }} />')).toEqual([2]);
    });

    it('CDS 토큰 prop 은 이 자의 일이 아니다', () => {
      expect(found('<Box borderRadius={200} />')).toEqual([]);
    });

    it('토큰 참조와 백분율은 안 센다', () => {
      expect(found('.x { border-radius: var(--borderRadius-200); }')).toEqual([]);
      expect(found('.x { border-radius: 50%; }')).toEqual([50]);
    });

    it('주석 속 예시는 세지 않는다', () => {
      expect(found('/* border-radius: 5px 은 금지 */')).toEqual([]);
    });
  });
});
