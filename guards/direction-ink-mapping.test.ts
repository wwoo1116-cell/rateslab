/* 방향색이 **뒤집히지 않았다**.
 *
 * 2026-12-07 변이 시험에서 방향 토큰을 바꿔치기했는데 가드 138개가 전부 초록이었다
 * (`sr-good` 을 참조하는 가드가 **0개**였다). 색이 뒤집히면 화면은 멀쩡해 보이면서
 * **모든 수의 뜻이 반대로** 읽힌다 — 눈으로는 절대 못 잡는 종류의 고장이다.
 *
 * ## ★이 리포의 축은 «좋/나쁨» 이 아니라 «상승/하락» 이다
 *
 * `direction.css` 머리에 적힌 오너 결정이다 [2026-08-13, 토스증권 실측]:
 * **상승 = 빨강(`--sr-up`) · 하락 = 파랑(`--sr-down`)**, 한국 관례. CDS 의
 * `fgPositive`(초록)/`fgNegative`(빨강)는 **참조 0건**이고 그것이 의도다
 * (「금리가 오르는 것은 좋은 소식이 아니라 소식이다」).
 *
 * 그래서 이 가드가 재는 명제는 「좋은 것이 초록이냐」가 아니라
 * **「그 둘이 서로 자리를 바꾸지 않았느냐」** 다. 재는 것 셋:
 *
 *   ① `--sr-up` 은 **붉은 쪽**(R 채널이 B 보다 크다) · `--sr-down` 은 **푸른 쪽**
 *      — 라이트와 다크 **둘 다**. 다크만 뒤집히는 사고가 제일 조용하다.
 *   ② 부호 → 잉크 함수가 **양수 → up · 음수 → down** 이다(`signInk`).
 *   ③ `fgPositive`/`fgNegative` 가 `src` 에 들어오지 않았다 — 들어오면 한 화면에
 *      두 규약이 동시에 서고, 그게 뒤집힘의 실제 경로다.
 *
 * ⚠ 손익(돈)을 「좋으면 초록」으로 적을지는 **오너 결정 대기**다 — 지금 코드는
 *   손익 막대도 부호색(양수 빨강)이고 그 지시가 2026-12-03 #A3 에 있다. 두 지시가
 *   부딪히는 자리라 이 가드는 **현행 규약만** 못 박는다.
 */

import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { stripComments, walk } from './_source';

const ROOT = path.resolve(import.meta.dirname, '..');
const CSS = fs.readFileSync(path.join(ROOT, 'src/theme/direction.css'), 'utf8');

/** 6자리 hex → 채널 셋. ★이름을 `rgb` 로 두면 안 된다 —
 *  `guards/color-source` 가 `rgb(` 를 **CSS 색 리터럴**로 읽는다(실측 2026-12-07). 이 파일의 방향 토큰은 전부 6자리 hex 다. */
function channels(hex: string): { r: number; g: number; b: number } {
  const h = hex.replace('#', '');
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  };
}

/** 토큰이 **선언된 모든 자리**의 값 — 라이트·다크를 둘 다 집는다. */
function declared(token: string): string[] {
  const re = new RegExp(`${token}\\s*:\\s*(#[0-9a-fA-F]{6})`, 'g');
  return [...CSS.matchAll(re)].map((m) => m[1]);
}

describe('상승은 붉은 쪽 · 하락은 푸른 쪽 [OWNER 2026-08-13]', () => {
  const ups = declared('--sr-up');
  const downs = declared('--sr-down');

  it('두 토큰이 라이트·다크 두 벌로 선언돼 있다', () => {
    expect(ups.length).toBeGreaterThanOrEqual(2);
    expect(downs.length).toBeGreaterThanOrEqual(2);
  });

  it('`--sr-up` 은 전부 붉은 쪽이다 (R > B)', () => {
    for (const hex of ups) {
      const c = channels(hex);
      expect(c.r, `${hex} 의 R 이 B 보다 커야 한다`).toBeGreaterThan(c.b);
    }
  });

  it('`--sr-down` 은 전부 푸른 쪽이다 (B > R)', () => {
    for (const hex of downs) {
      const c = channels(hex);
      expect(c.b, `${hex} 의 B 가 R 보다 커야 한다`).toBeGreaterThan(c.r);
    }
  });

  it('둘이 서로 바뀌지 않았다 — 어떤 쌍도 같은 쪽에 서지 않는다', () => {
    for (const u of ups) {
      for (const d of downs) {
        expect(channels(u).r - channels(u).b, `${u} vs ${d}`).toBeGreaterThan(channels(d).r - channels(d).b);
      }
    }
  });
});

describe('부호 → 잉크', () => {
  const FMT = fs.readFileSync(path.join(ROOT, 'src/pm/trading/fmt.tsx'), 'utf8');

  it('양수는 `--sr-up`, 음수는 `--sr-down`, 0 은 뮤트다', () => {
    const body = stripComments(FMT).match(/export const signInk[^;]+;/)?.[0] ?? '';
    expect(body, 'signInk 를 못 찾았어요').not.toBe('');
    /* 「양수 자리에 up, 음수 자리에 down」 — 순서가 바뀌면 빨개진다. */
    expect(body.replace(/\s+/g, ' ')).toMatch(
      /v > 0 \? 'var\(--sr-up\)' : v < 0 \? 'var\(--sr-down\)' : 'var\(--color-fgMuted\)'/,
    );
  });
});

describe('CDS 의 좋/나쁨 토큰은 안 들어온다', () => {
  it('`fgPositive`·`fgNegative` 가 `src` 에 0건이다', () => {
    const bad: string[] = [];
    for (const f of walk(path.join(ROOT, 'src'), ['.ts', '.tsx', '.css'])) {
      const t = stripComments(fs.readFileSync(f, 'utf8'));
      if (/fgPositive|fgNegative/.test(t)) bad.push(path.relative(ROOT, f));
    }
    expect(bad).toEqual([]);
  });
});
