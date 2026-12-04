/**
 * 결합 북 숫자 포맷 — `src/pm/book/num.ts` 가 raw 원을 안 새는지 잰다.
 *
 * 왜: 오늘 화면이 `2422226678.65`·`3000000000.00`·`-15088612` 를 그대로 세웠다.
 * 이 가드는 그 재발을 막는다 — 1억 경계·부호·천단위 쉼표·단위 혼동(DV01 이
 * 억으로 새는 것) 넷을 잰다.
 */
import { describe, expect, it } from 'vitest';

import {
  axisMoney, dv01, dv01Pair, eokRound, money, moneyAbs, pctChart, pctTable, pctile,
} from '../src/pm/book/num';

describe('money — 1억 경계', () => {
  it('1억 미만은 만원', () => {
    expect(money(99_000_000)).toBe('+9,900만');
    expect(money(-99_000_000)).toBe('−9,900만');
  });
  it('1억 이상은 억(1 decimal)', () => {
    expect(money(100_000_000)).toBe('+1.0억');
    expect(money(2_422_226_678.65)).toBe('+24.2억');
  });
  it('음수 — 실측(라이브 화면의 raw 원) 값', () => {
    expect(money(-15_088_612)).toBe('−1,509만');
  });
  it('반올림해서 0 이면 부호가 없다', () => {
    expect(money(400_000)).toBe('+40만'); // 0 아닌 수에는 부호가 있다
    expect(money(4_000)).toBe('0만'); // 0.4만 -> round 0, 부호 없음
  });
  it('null 은 em dash', () => {
    expect(money(null)).toBe('—');
    expect(money(undefined)).toBe('—');
  });
  it('raw 원을 그대로 세우지 않는다 — 억 또는 만으로 끝난다', () => {
    for (const v of [0, 1, 123, 99_999_999, 100_000_000, -3_000_000_000, 2_422_226_678.65]) {
      expect(money(v)).toMatch(/[억만]$/);
    }
  });
});

describe('moneyAbs — 무부호', () => {
  it('부호 글리프를 찍지 않는다', () => {
    expect(moneyAbs(-100_000_000)).toBe('1.0억');
    expect(moneyAbs(-99_999_999)).not.toMatch(/[+−-]/);
  });
});

describe('dv01 — 만원/bp, 억 금지', () => {
  it('억을 절대 안 쓴다', () => {
    const samples = [0, 357 * 1e4, 3_000 * 1e4, -3_000 * 1e4, 30_000_000];
    for (const v of samples) {
      expect(dv01(v)).not.toContain('억');
      expect(dv01(v, { sign: true })).not.toContain('억');
    }
  });
  it('천단위 쉼표 — 3,000만 경계', () => {
    expect(dv01(30_000_000)).toBe('3,000만');
    expect(dv01(30_000_000, { sign: true })).toBe('+3,000만');
  });
  it('음수는 MINUS 글리프', () => {
    expect(dv01(-3_570_000, { sign: true })).toBe('−357만');
  });
  it('sign 없으면 양수에 + 를 안 붙인다', () => {
    expect(dv01(3_570_000)).toBe('357만');
  });
});

describe('dv01Pair', () => {
  it('"쓴 것 / 한도" 쌍', () => {
    expect(dv01Pair(3_570_000, 30_000_000)).toBe('357만 / 3,000만');
  });
});

describe('eokRound — 현금(정수 억 + 쉼표)', () => {
  it('소수 없이 천단위 쉼표', () => {
    expect(eokRound(137 * 1e8)).toBe('137억');
    expect(eokRound(1_000 * 1e8)).toBe('1,000억');
  });
});

describe('axisMoney — 차트 축 눈금', () => {
  it('늘 억 — 1억 미만이어도 만원으로 안 갈아탄다', () => {
    expect(axisMoney(50_000_000)).toBe('0.5억');
    expect(axisMoney(-17_000_000)).toBe('−0.2억');
  });
  it('양수는 부호를 안 찍는다(축 위치가 방향을 말한다)', () => {
    expect(axisMoney(100_000_000)).toBe('1.0억');
  });
});

describe('퍼센트 변형', () => {
  it('pctChart — 정수', () => {
    expect(pctChart(0.1234)).toBe('12%');
    expect(pctChart(0.126)).toBe('13%');
  });
  it('pctTable — 1 decimal', () => {
    expect(pctTable(0.1234)).toBe('12.3%');
  });
  it('pctile — 분위', () => {
    expect(pctile(76.4)).toBe('76분위');
  });
});
