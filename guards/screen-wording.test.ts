/* 화면 말투 — **「슬리브」라 쓰지 않는다. 「트레이딩 신호」다** [OWNER 2026-12-07].
 *
 * 2026-12-07 변이 시험에서 탭 이름을 「모멘텀 슬리브」로 바꿨는데 **가드 138개 중
 * 아무도 안 울렸다.** 규칙은 2026-09-21 부터 있었고(「슬리브라는 표현보다는
 * Strategy/Momentum 이 더 잘 맞겠다」) 그 뒤에도 아홉 자리가 그 말을 쓰고 있었다.
 * 규칙이 글로만 있으면 지켜지지 않는다 — 그래서 자가 생겼다.
 *
 * ## 재는 자리가 둘이다
 *
 * 그 말은 **두 쪽에서** 화면에 닿는다. 하나는 `src` 의 라벨이고, 다른 하나는
 * **백엔드가 보내는 사람 말**이다(`sleeve.py` 의 `"book": "IRS 50/50 …"` 가
 * 모멘텀 머리에 그대로 선다). 한쪽만 재면 다음 사람이 반쪽만 고친다 —
 * `book-payload-copy` 가 같은 까닭으로 둘을 재는 그 선례를 따른다.
 *
 * ## 주석과 문서는 안 본다
 *
 * 그 말은 **설명으로는 계속 필요하다**(엔진·결정 원장·이 주석 자체가 쓴다).
 * 금지는 「화면에 나가는 글자」에만 걸린다 — `ban-list-read-as-code` 의 교훈
 * (규칙을 적은 글이 규칙에 걸리면 다음 사람은 설명을 지워 초록을 얻는다).
 */

import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { stripComments, walk } from './_source';

const ROOT = path.resolve(import.meta.dirname, '..');

/** 화면에 나가지 않는 말 — 금지어. */
const BANNED = '슬리브';

/** 파이썬 주석·독스트링을 걷는다. 독스트링은 화면에 안 나간다. */
function stripPy(src: string): string {
  return src
    .replace(/"""[\s\S]*?"""/g, '')
    .replace(/'''[\s\S]*?'''/g, '')
    .replace(/#[^\n]*/g, '');
}

function hits(label: string, files: string[], strip: (s: string) => string) {
  const out: string[] = [];
  for (const f of files) {
    const text = strip(fs.readFileSync(f, 'utf8'));
    text.split('\n').forEach((line, i) => {
      if (line.includes(BANNED)) {
        out.push(`${label} ${path.relative(ROOT, f)}:${i + 1}  ${line.trim().slice(0, 90)}`);
      }
    });
  }
  return out;
}

describe(`화면은 「${BANNED}」라 쓰지 않는다`, () => {
  it('`src` 의 라벨에 없다', () => {
    const files = walk(path.join(ROOT, 'src'), ['.ts', '.tsx']);
    expect(files.length).toBeGreaterThan(100);
    expect(hits('src', files, stripComments)).toEqual([]);
  });

  it('백엔드가 보내는 사람 말에도 없다 — 그 글자도 화면에 선다', () => {
    const dir = path.join(ROOT, 'backend', 'app');
    const files = fs.readdirSync(dir)
      .filter((n) => n.endsWith('.py'))
      .map((n) => path.join(dir, n));
    expect(files.length).toBeGreaterThan(10);
    expect(hits('backend', files, stripPy)).toEqual([]);
  });
});
