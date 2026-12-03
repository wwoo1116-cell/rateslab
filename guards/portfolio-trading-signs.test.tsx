/* Portfolio Trading — **부호와 단위** [지시 2026-12-03].
 *
 * ## 왜 이 가드가 생겼나 (실측 결함 둘)
 *
 * ① 자료층이 최대낙폭을 크기(양수)로 담던 때, 화면은 그 수를 부호 붙이는 `eok` 에
 *    넣고 색만 음수로 줬다 — 칸에 **「+0.26억」이 파랑으로** 섰다. 글자와 색이
 *    서로를 반박하는 상태이고, 어느 쪽을 믿어야 하는지 화면에 적혀 있지 않다.
 *    색 단독 금지(WCAG 2.2 §1.4.1)의 반대쪽 실패다: 단서가 둘인데 **다른 말을 한다.**
 * ② 그 뒤에 들인 `eokLoss`(「`abs` 하고 − 를 붙인다」)는 ①을 가리면서 **더 나쁜
 *    것을 숨겼다**: 부호가 틀린 적재물이 멀쩡한 손실로 **세탁됐다.** 두 굽는 쪽이
 *    반대 부호로 담고 있었는데 글자로는 안 드러났고, 드러난 자리는 **정렬**이었다
 *    (「가장 깊은 낙폭」이 제일 얕은 시나리오를 집었다).
 *    ⇒ 규약 하나 [OWNER 2026-12-03]: **낙폭은 음수로 담고 있는 그대로 적는다.**
 *    자가 하나(`eok`)뿐이라 둘 중 하나가 거짓말을 할 자리가 없다.
 *
 * ## 소스를 안 훑고 **그려서** 재는 까닭
 *
 * 「`eokLoss` 를 쓴다」와 「화면에 음수가 선다」는 다른 사실이다. 함수를 바꿔
 * 끼우거나 호출부 하나를 빠뜨리면 소스 가드는 초록인 채로 화면이 양수를 세운다
 * (`lab-credit-dts-render` 가 같은 문장을 들고 있다 — 「산 값으로 재야 안다」).
 *
 * 그래서 이 파일은 두 모드를 **실제로 렌더**하고 ① 낙폭 글자의 부호 ② 그 칸의
 * 방향색 클래스 ③ 억의 소수 두 자리 ④ 폐기된 어휘의 부재를 읽는다.
 *
 * ④ 가 목록인 까닭: 적재물이 갈아 치워지며 **몬테카를로·부트스트랩·백분위**가
 * 전부 폐기됐는데(지시), 그 낱말들은 「하위 5%」·「손실 확률」처럼 **다른 글자로**
 * 돌아올 수 있다. 샤프는 타입에 칸조차 없어야 한다.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Providers } from '../src/app/providers';
import { BacktestView } from '../src/pm/trading/BacktestView';
import { SimulationView } from '../src/pm/trading/SimulationView';
import { BT, SIM } from '../src/pm/trading/data';
import { eok, eokAbs, tieDigits } from '../src/pm/trading/fmt';
import { largestRemainder, sumOf } from '../src/pm/trading/num';

/** **앱의 프로바이더 그대로** 그린다 — `ThemeProvider` 만으로는 안 선다.
 *
 * 차트가 색을 산 DOM 에서 읽고(`chart/palette.ts`) 그 출처가 `Providers` 의
 * `SchemeContext` 다. 빼면 「useScheme must be used inside <Providers>」로 렌더가
 * 멈춘다 — `guards/sim-bond-parts.test.tsx` 가 같은 자리에서 같은 결론을 적었다. */
function rtl(ui: React.ReactElement) {
  return render(<Providers>{ui}</Providers>);
}

/** U+2212 MINUS SIGN. 이 제품의 음수는 ASCII 하이픈이 아니다. */
const MINUS = '−';

describe('억 — 소수 두 자리, 그리고 부호 규칙', () => {
  it('부호 있는 억은 늘 부호를 달고 소수 두 자리다', () => {
    expect(eok(152_340_110)).toBe('+1.52억');
    expect(eok(-26_188_446)).toBe(`${MINUS}0.26억`);
    expect(eok(0)).toBe('0.00억');
    expect(eok(null)).toBe('n/a');
  });

  it('변동성·회전 금액은 **무부호**다 — σ 에 + 를 붙이면 「올랐다」로 읽힌다', () => {
    expect(eokAbs(26_663_805)).toBe('0.27억');
    expect(eokAbs(-26_663_805)).toBe('0.27억');
    expect(eokAbs(null)).toBe('n/a');
  });

  it('최대낙폭은 **적재물의 부호를 그대로** 적는다 — 세탁하지 않는다', () => {
    /* 규약대로 음수로 들어오면 음수로 선다. */
    expect(eok(-26_188_446)).toBe(`${MINUS}0.26억`);
    /* ★그리고 **양수로 들어오면 양수로 선다.** 이게 이 가드의 본체다 — 옛
       `eokLoss` 는 여기서도 「−0.26억」을 돌려줘서 부호가 틀린 적재물을 멀쩡한
       손실로 세탁했다. 화면이 「+0.26억」을 세우면 그건 자료의 결함이고, 보이는
       것이 고쳐야 할 자리를 가리켜야 한다. */
    expect(eok(26_188_446)).toBe('+0.26억');
    /* 0 은 손실이 아니다 — 낙폭이 없었던 것에 음부호를 붙이면 거짓이 된다. */
    expect(eok(0)).toBe('0.00억');
    expect(eok(null)).toBe('n/a');
  });

  it('**부호 있는 0** 이 없다 — 「−0.00억」은 결함으로 읽힌다', () => {
    /* −100,111원 = −0.001억. 반올림하면 0.00억이고, 거기 부호를 붙이면 글자와
       수가 어긋난다 [코디네이터 실측 2026-12-03 · Bear 칸]. */
    expect(eok(-100_111)).toBe('0.00억');
    expect(eok(100_111)).toBe('0.00억');
  });

  it('소수는 **정확히 두 자리**다 — 한 자리도 세 자리도 아니다', () => {
    for (const s of [eok(1e8), eokAbs(1e8)]) {
      expect(s).toMatch(/\d\.\d{2}억$/);
    }
  });
});

describe('반올림이 **눈에 보이는 거짓**을 안 만든다 [지시 D7·D9]', () => {
  it('최대잉여: 둥근 칸들의 합이 둥근 합계와 **정확히** 같다', () => {
    /* 실측 C/1.0x 의 일곱 칸 — 칸마다 따로 둥글면 0.83 이 되는데 합계는 0.84 다. */
    const real = [117_292_705, 51_166_858, 35_634_798, 646_983,
                  -4_265_405, -116_495_600, 646_983];
    const shown = largestRemainder(real);
    const total = Math.round((sumOf(real) / 1e8) * 100) / 100;
    expect(sumOf(shown)).toBeCloseTo(total, 10);
    /* 어떤 칸도 제 날값에서 0.01억 넘게 안 움직인다 — 「맞추려고 수를 바꾼다」가
       아니라 **반올림의 잉여만** 나눈다. */
    real.forEach((v, i) => {
      expect(Math.abs(shown[i]! - v / 1e8)).toBeLessThanOrEqual(0.01 + 1e-9);
    });
  });

  it('동점이면 **셋째 자리**를 쓴다 — 「1등」이 제 화면에서 반박되지 않게', () => {
    /* 비용 2.0x 의 실측: 둘 다 2dp 로는 −0.20 이다. */
    expect(tieDigits([-0.205, -0.198, 0.289])).toBe(3);
    expect(tieDigits([1.166, 1.324, 0.925])).toBe(2);
    /* `null` 은 안 센다 — 못 잰 칸이 동점을 지어내면 안 된다. */
    expect(tieDigits([1.166, null, undefined])).toBe(2);
  });
});

describe('두 모드를 그려서 읽는다', () => {
  it('백테스트 — 낙폭 칸이 음수 글자 + 음수 색으로 선다', () => {
    const u = rtl(<BacktestView />);
    const sel = BT.variants.find((v) => v.id === 'A@1.0')!;
    /* 적재물이 **음수로 담는다**는 것이 전제다 — 양수면 여기서 먼저 깨진다. */
    expect(sel.metrics.maxDrawdown!).toBeLessThan(0);
    const text = eok(sel.metrics.maxDrawdown);
    expect(text.startsWith(MINUS)).toBe(true);

    const hits = screen.getAllByText(text);
    expect(hits.length).toBeGreaterThan(0);
    /* 색도 같은 말을 해야 한다 — `table/tint::directionClass` 의 그 클래스. */
    expect(hits.some((n) => n.className.includes('sr-down'))).toBe(true);
    u.unmount();
  });

  it('백테스트 — 방식 이름은 「A Composite」이고 「콤포지트」가 아니다', () => {
    const u = rtl(<BacktestView />);
    expect(screen.getAllByText(/A Composite/).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/콤포지트/);
    u.unmount();
  });

  it('시뮬레이션 — 낙폭 칸이 음수 글자 + 음수 색으로 선다', () => {
    const u = rtl(<SimulationView />);
    const sc = SIM.combos[SIM.defaultCombo]!.scenarios[0]!;
    expect(sc.maxDrawdown).toBeLessThan(0);
    const hits = screen.getAllByText(eok(sc.maxDrawdown));
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((n) => n.className.includes('sr-down'))).toBe(true);
    u.unmount();
  });

  /** 폐기된 어휘 — **글자로** 돌아오는 것까지 센다. */
  const BANNED = [
    'sharpe', 'Sharpe', '샤프',
    'percentile', '백분위',
    'bootstrap', '부트스트랩',
    'Monte Carlo', '몬테카를로',
    '하위 5%', '손실 확률', '경로 수',
  ];

  it('두 모드의 글자에 폐기된 어휘가 없다', () => {
    for (const View of [BacktestView, SimulationView]) {
      const u = rtl(<View />);
      /* `title` 속성(뜻풀이)도 화면의 글자다 — 본문만 보면 거기로 숨는다. */
      const titles = [...document.querySelectorAll('[title]')]
        .map((n) => n.getAttribute('title') ?? '').join('\n');
      const seen = `${document.body.textContent ?? ''}\n${titles}`;
      for (const w of BANNED) {
        expect(seen.includes(w), `「${w}」가 ${View.name} 에 남아 있어요`).toBe(false);
      }
      u.unmount();
    }
  });

  /** **시뮬에만** 폐기된 낱말 [지시 2026-12-03 #1]. 백테스트에는 Calmar 가
   *  그대로 있다 — 거기는 실제 경로라 낙폭이 분모 구실을 한다. 시뮬 경로는
   *  매끄러운 램프라 낙폭이 구성상 0 에 붙고, 그러면 손익÷|낙폭| 은 아무 뜻이
   *  없는 큰 수가 된다(Bear 가 127 로 섰다). */
  const SIM_BANNED = ['Calmar', 'calmar', 'CALMAR', '칼마'];

  it('시뮬에는 Calmar 가 **글자에도 뜻풀이에도** 없다', () => {
    const u = rtl(<SimulationView />);
    const titles = [...document.querySelectorAll('[title]')]
      .map((n) => n.getAttribute('title') ?? '').join('\n');
    const s = `${document.body.textContent ?? ''}\n${titles}`;
    for (const w of SIM_BANNED) {
      expect(s.includes(w), `시뮬에 「${w}」가 남아 있어요`).toBe(false);
    }
    u.unmount();
  });

  it('백테스트에는 Calmar 가 **그대로** 있다 — 지운 것은 시뮬뿐이다', () => {
    const u = rtl(<BacktestView />);
    expect(screen.getAllByText('Calmar').length).toBeGreaterThan(0);
    u.unmount();
  });

  it('타입에 `sharpe` 칸이 **없다** — 칸이 있으면 언젠가 화면이 그것을 집는다', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(
      path.join(import.meta.dirname, '..', 'src', 'pm', 'trading', 'types.ts'), 'utf8');
    expect(src).not.toMatch(/^\s*sharpe\??:/m);
  });
});
