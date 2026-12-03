/* Portfolio Trading — **음수 기호는 U+2212 하나다** [지시 2026-12-03 D8].
 *
 * `toFixed` 는 ASCII 하이픈(`-`)을 붙인다. 그래서 호출부가 그것을 직접 쓰면 그
 * 칸만 다른 글리프가 되는데, 하이픈과 U+2212 는 **눈으로 거의 안 구별된다** —
 * 실측 2026-12-03 에 머리줄의 칼마 하나만 ASCII 였고 같은 화면의 칼마 열은
 * U+2212 였다. 사람이 볼 수 없는 어긋남은 **가드가 보는 수밖에** 없다.
 *
 * ★재는 방식: 두 면을 그려 **본문과 뜻풀이**에서 수처럼 생긴 토막을 전부 뽑고,
 *  그중 ASCII 하이픈으로 시작하는 것이 하나도 없음을 본다. 날짜(`2026-12-02`)와
 *  테너 범위(`3Y-10Y`)는 수가 아니라 **이름**이라 먼저 걷어 낸다 — 그 둘은 하이픈이
 *  맞는 자리이고, 걷어 내는 꼴을 여기 적어 두는 것이 「무엇을 눈감았나」의 기록이다.
 */

import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Providers } from '../src/app/providers';
import { BacktestView } from '../src/pm/trading/BacktestView';
import { SimulationView } from '../src/pm/trading/SimulationView';

/** 수가 아니라 **이름**인 하이픈 — 날짜 · 테너 범위 · 식별자. */
const NOT_A_NUMBER = [
  /\d{4}-\d{2}-\d{2}/g,                       // 2026-12-02
  /\d+(?:\.\d+)?[YMD](?:-\d+(?:\.\d+)?[YMD])+/g, // 3Y-10Y · 2Y-5Y-10Y
  /[A-Za-z]+-[A-Za-z0-9.]+/g,                 // IRC-3Y · mr-plan-1y
];

function screenText(): string {
  const titles = [...document.querySelectorAll('[title]')]
    .map((n) => n.getAttribute('title') ?? '').join('\n');
  let text = `${document.body.textContent ?? ''}\n${titles}`;
  for (const re of NOT_A_NUMBER) text = text.replace(re, '〈이름〉');
  return text;
}

/** 수처럼 생긴 토막 — 부호가 붙었으면 같이 집는다. */
const numbers = (text: string) => text.match(/[-−+]?\d[\d,]*(?:\.\d+)?/g) ?? [];

describe('화면의 수에 ASCII 하이픈이 **하나도 없다**', () => {
  for (const [name, View] of [['백테스트', BacktestView], ['시뮬레이션', SimulationView]] as const) {
    it(`${name} — 음수는 전부 U+2212 다`, () => {
      const u = render(<Providers><View /></Providers>);
      const text = screenText();
      const toks = numbers(text);
      /* 수가 아예 없으면 가드가 공허하다 — 이 화면들은 수십 개를 세운다. */
      expect(toks.length).toBeGreaterThan(20);
      expect(toks.filter((t) => t.startsWith('-'))).toEqual([]);
      /* 음수가 **하나라도** 있어야 이 시험이 뭔가를 본 것이다(두 화면 다 손실
         칸이 있다 — 낙폭은 늘 음수다). */
      expect(toks.some((t) => t.startsWith('−'))).toBe(true);
      u.unmount();
    });
  }
});
