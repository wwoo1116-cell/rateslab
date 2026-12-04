/**
 * 결합 북 적재물의 **글자** — 화면이 그대로 세우므로 날글자가 섞이면 안 된다.
 *
 * 왜 가드가 필요한가: 이 레인에서 **두 번** 샜다 [실측 2026-12-04].
 *   ① 배분 줄이 「전략 **안**의 거래비용은 …」으로 서서 별표가 날글자로 보였다
 *   ② 고치고 나서도 `mock.ts` 의 RV 미보정 문구에 별표가 남아 있었다
 *
 * 글을 쓰는 자리가 둘(백엔드 `_plain` · 모형 `mock.ts`)이라, 한쪽만 고치면
 * 다른 쪽이 조용히 낡는다. 그래서 **둘 다** 여기서 잰다.
 *
 * ★말줄임(`…`)도 같이 잰다 — `guards/no-ellipsis.test.ts` 는 **소스의 CSS/프롭**을
 *  재지 적재물의 **글자**는 안 본다. 백엔드가 쓴 문장이 '…' 로 끝나면 그 규칙이
 *  적재물 쪽으로 새는 것이고, 화면은 그걸 그대로 세운다.
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { mockCombined, mockStrategy } from '../src/pm/book/mock';
import { STRATEGY_KEYS } from '../src/pm/book/types';

/** 적재물에서 **화면에 서는 글자**만 모은다(숫자·열쇠는 안 본다). */
function prose(v: unknown, out: string[] = []): string[] {
  if (typeof v === 'string') {
    // 날짜·열쇠처럼 짧은 토큰은 문장이 아니다
    if (v.length > 12 && /[가-힣]/.test(v)) out.push(v);
  } else if (Array.isArray(v)) {
    v.forEach((x) => prose(x, out));
  } else if (v && typeof v === 'object') {
    Object.values(v as Record<string, unknown>).forEach((x) => prose(x, out));
  }
  return out;
}

const MOCKS = [
  ['mockCombined', prose(mockCombined(1))] as const,
  ...STRATEGY_KEYS.map((k) => [`mockStrategy(${k})`, prose(mockStrategy(k, 1))] as const),
];

describe('적재물의 글자에 날마크다운이 없다', () => {
  it('잴 문장이 실제로 있다 — 「없어서 통과」를 막는다', () => {
    const total = MOCKS.reduce((a, [, s]) => a + s.length, 0);
    expect(total).toBeGreaterThan(8);
  });

  it.each(MOCKS)('%s — 별표(**)가 없다', (_name, lines) => {
    const bad = lines.filter((s) => s.includes('**'));
    expect(bad, `화면은 이 글자를 그대로 세워요 — 별표가 날글자로 보입니다:\n${bad.join('\n')}`)
      .toEqual([]);
  });

  it.each(MOCKS)('%s — 말줄임(…)이 없다', (_name, lines) => {
    // 진행 중 표기("갱신 중…")는 문장 부호라 허용 — 그것만 빼고 잰다
    const bad = lines.filter((s) => s.includes('…') && !/중…/.test(s));
    expect(bad, `잘린 글자는 금지예요 (CLAUDE.md 「말줄임 절대 금지」):\n${bad.join('\n')}`)
      .toEqual([]);
  });
});

describe('구운 적재물도 같은 규칙을 지킨다', () => {
  const baked = resolve(__dirname, '..', 'backend', 'output', 'pfbook.json');

  it('구운 파일이 있으면 별표가 없다', () => {
    if (!existsSync(baked)) {
      // 굽지 않은 자리에서도 시험이 돌아야 한다 — 없으면 건너뛴다(거짓 통과가 아니다)
      expect(existsSync(baked)).toBe(false);
      return;
    }
    const raw = readFileSync(baked, 'utf8');
    expect(raw.includes('**'), '구운 적재물에 별표가 있어요 — `_plain()` 을 지났나요?')
      .toBe(false);
  });
});
