import { describe, expect, it } from 'vitest';
import { sources } from './_source';

/**
 * 방향색은 **유일한 단서가 될 수 없다** — 코퍼스 전체. (2026-10-28)
 *
 * ## 규칙의 출처 — 이 리포의 캐논이다, 남의 것을 들여온 게 아니다
 *
 * `CLAUDE.md` 「화면 문법의 캐논」의 한 줄: **변화 셀은 네 부품 한 벌** —
 * `tintStyle` 배경 + `directionClass` + `directionGlyph`(↗↘) + `unsignedDelta`.
 * 글리프가 그 한 벌에 든 까닭은 장식이 아니다 — **색각이상에서 색만으로는 방향이
 * 사라진다**. 같은 파일 규칙 8 이 인용하는 외부 표준이 그것이다:
 * **WCAG 2.2 §1.4.1 «색 단독 금지»**.
 *
 * ## 왜 새로 세우나 — 규칙은 있는데 가드가 «화면별»이었다
 *
 * 네 부품을 재는 가드가 이미 셋 있다: `momentum-canon` · `mr-canon` · `p2-parity`.
 * 셋 다 **제 화면만** 본다. 이 리포의 가드 123개 중 코퍼스를 훑는 것은 26개뿐이다.
 * 그것이 이 코퍼스가 이름 붙인 되풀이 결함이다 — 「규칙 셋 다 맞는데 가드가 그
 * 자리를 안 본다」. 고친 자리만 지키면 다음 화면이 같은 결함을 다시 낳는다.
 *
 * ## 범위를 세 번 잘못 잡았다 — 전부 「그럴듯한 출력」을 냈다
 *
 * 이 가드를 벼리는 동안 **내 쪽이 세 번 틀렸다.** 셋 다 조용히 그럴듯했다.
 *
 * 1. 처음엔 색 기제를 `tintFor`·`matrixTint`·`directionVar` 까지 한 묶음으로 봤다.
 *    → `pm/RiskHeatmap.tsx` 를 결함으로 셌는데 그 칸은 상관계수를 칸 «안»에
 *      직접 찍는다(`rho(v)`). 거짓 경보.
 * 2. 고치고 다시 재니 `rv/SectorLane.tsx` 가 걸렸다. 그 칸도 `{v.toFixed(0)}` 로
 *    제 수를 찍는다. 또 거짓 경보 — **같은 식으로 두 번 틀렸으면 범위가 틀린 것**이다.
 *    까닭은 이 리포에 **틴트 체계가 둘**이기 때문이다:
 *      · `table/tint.ts` — 변화 셀. 캐논이 네 부품을 못 박는다(글리프 포함)
 *      · `theme/tint.ts` — 히트맵의 **부호** 틴트. [v1 OWNER 2026-08-06]
 *        「색은 부호만 말한다. 크기는 농도가 말한다」이고 칸이 제 수를 찍는 것이 전제다
 *    둘은 같은 변수(`--sr-up`/`--sr-down`)를 쓰지만 **규칙이 다르다.**
 * 3. ★★★ 그리고 「방향 클래스를 리터럴로 박지 않는다」를 검사로 넣었다가 **뺐다.**
 *    그것은 **desk 의 규칙이지 이 리포의 규칙이 아니다.** 여기서는 `.sr-up`/
 *    `.sr-down` 을 직접 거는 것이 관용이고(`.tsx` 열아홉 파일), 캐논 규칙 2 는
 *    오히려 「클래스 이름은 소유권이 아니다 — 판단은 이름이 아니라 그 파일의
 *    머리 주석이 한다」이다. 남의 리포 규칙을 캐논 확인 없이 들여오면, 가드가
 *    **관용을 결함이라고 부른다.** 이식에서 가장 조심할 자리가 여기다.
 *
 * ★ 이 가드가 못 재는 것: 그 단서가 **같은 칸**에 서는가. 부호 서식을 다른 열에만
 *   쓰고 방향색 칸은 맨 수일 수 있다. 거기는 `measure/` 가 볼 일이다.
 */

/**
 * 방향을 «색으로» 말하는 기제 — **변화 셀 쪽만**(위 §2 참조).
 * 히트맵의 부호 틴트(`tintFor`·`matrixTint`·`directionVar`)는 규칙이 달라 뺀다.
 */
const COLOUR_CUE = /\b(directionClass|tintStyle)\b/;

/**
 * 방향을 «색이 아닌 것으로» 말하는 기제 — 글리프 · 부호를 붙이는 서식 ·
 * 칸이 제 값을 말로 적는 것.
 *
 * `fmtDelta`·`fmtChangePct` 가 여기 든 까닭: 그 함수들은 `+`/`−` 를 **명시적으로**
 * 붙인다(`lib/format.ts:127`·`115`). **부호는 색이 아닌 단서다.**
 *
 * ★`fmtKrw`·`fmtKrwFromMan` 을 2026-12-03 에 **더했다** — 같은 까닭이고 같은
 *  기준이다: 그 둘도 `+`/`−` 를 늘 붙인다(`lib/krw.ts:45`·`35`). 빠져 있던 것은
 *  규칙이 아니라 목록이었고, 그래서 돈 칸만 쓰는 화면이 **부호를 다 적고도**
 *  이 가드에 걸렸다(`pm/SleevePage.tsx`). ⚠목록을 늘릴 때는 그 함수가 정말
 *  부호를 붙이는지 **줄 번호로** 확인하고 적는다 — 안 그러면 이 가드가
 *  이름만 보고 통과시킨다.
 * `title=` 은 「칸이 제 값을 말로도 적는가」의 대리다 — 대리는 대리이고,
 * 같은 칸에 섰는지는 `measure/` 가 본다.
 */
const NON_COLOUR_CUE =
  /\b(directionGlyph|fmtDelta|fmtDeltaUnit|fmtChangePct|fmtKrw|fmtKrwFromMan|numSigned|unsignedDelta|aria-label|ariaLabel)\b|title=/;

/**
 * 색이 유일한 단서여도 되는 자리 — 까닭이 반드시 붙는다.
 * 늘리려면 까닭을 적어야 하고, 그 까닭은 사람이 읽는다(캐논 규칙 3).
 */
const EXEMPT: Record<string, string> = {
  'src/lab/scenario/ModelExplainer.tsx':
    '배선도의 간선 농도다 — 칸의 수가 아니라 그래프의 굵기이고, 같은 사실을 옆 패널이 수로 적는다',
};

describe('방향색은 유일한 단서가 아니다 (코퍼스 전체)', () => {
  const screens = sources(['.tsx']).filter((s) => !s.rel.includes('.test.'));
  const coloured = screens.filter((s) => COLOUR_CUE.test(s.code));

  it('잴 자리가 있다 — 「없어서 통과」를 막는다', () => {
    /* 2026-10-28 에 변화 셀 기제를 쓰는 화면이 열둘이었다. 이 바닥이 깨지면
       기제 «이름»이 바뀐 것이고, 그때 가드는 조용히 통과한다 — 그걸 막는 검사다. */
    expect(coloured.length, '변화 셀을 쓰는 화면을 못 찾았다 — 기제 이름이 바뀌었나?').toBeGreaterThanOrEqual(8);
  });

  it('색으로 방향을 말하는 화면은 색 아닌 단서도 지닌다 (WCAG 2.2 §1.4.1)', () => {
    const hits: string[] = [];
    for (const s of coloured) {
      if (s.rel in EXEMPT) continue;
      if (!NON_COLOUR_CUE.test(s.code))
        hits.push(`${s.rel} — 방향을 색으로만 말한다 (색각이상에서 방향이 사라진다)`);
    }
    expect(hits, hits.join('\n')).toEqual([]);
  });

  it('면제 목록의 모든 항목에 까닭이 적혀 있다', () => {
    const silent = Object.entries(EXEMPT)
      .filter(([, why]) => !why || why.length < 10)
      .map(([k]) => k);
    expect(silent, `까닭 없는 면제: ${silent.join(' · ')}`).toEqual([]);
  });

  it('죽은 면제를 안 남긴다 — 사라진 파일은 목록에서 지운다', () => {
    const dead = Object.keys(EXEMPT).filter((rel) => !screens.some((s) => s.rel === rel));
    expect(dead, `없는 파일: ${dead.join(' · ')}`).toEqual([]);
  });

  /**
   * ★★★ 정본을 **식으로** 다시 만드는 것을 막는다 (2026-10-28).
   *
   * 「리터럴 `sr-up` 을 쓰지 마라」는 이 리포의 규칙이 아니다 — 클래스를 직접
   * 거는 것은 관용이다(§3). 금지되는 것은 **`directionClass` 와 같은 일을 하는
   * 삼항을 손으로 적는 것**이고, 그건 캐논 규칙 1 이 금지한 그대로다.
   *
   * 실제로 갈려 있었다: `BacktestWindow` 의 지역 `tone()` 과 삼항 셋이
   * 0·null 에 `undefined` 를 줬는데 정본은 `sr-flat`(fgMuted) 을 준다 —
   * 같은 「0」이 그 화면에서만 다른 색으로 섰다. 2026-10-28 에 정본으로 모았다.
   */
  it('방향 클래스를 «식으로» 다시 만들지 않는다 — directionClass 가 정본이다', () => {
    /**
     * ★★ 범위를 좁혔다 (2026-10-28). 처음엔 「`sr-up` 과 `sr-down` 이 한 식에
     *   가까이 있으면 복제」로 잡았는데 **열두 곳이 걸렸고 그중 절반이 다른
     *   함수**였다 — 데드밴드(`|v| < 0.05`) · 문턱(`bp > 0.5`) · 두 값짜리
     *   (`sign === '+'`) · 문자열 기반(`amount.startsWith(MINUS)`).
     *   그것들은 복제가 아니라 **다른 판정**이고, 정본으로 바꾸면 뜻이 바뀐다.
     *
     *   그래서 **`directionClass` 가 «정확히» 대체하는 모양**만 잡는다:
     *   `x > 0 ? 'sr-up' : x < 0 ? 'sr-down' : (undefined|'sr-flat')`.
     *   그 셋이 아닌 판정은 각자 제 함수이고, 정본에 입구를 더해야 할 만큼
     *   되풀이되면 그때 `toneClass` 처럼 모은다.
     */
    const EXACT_CLONE =
      />\s*0\s*\?\s*['"`]sr-up['"`]\s*:\s*[A-Za-z0-9_.?[\]]+\s*<\s*0\s*\?\s*['"`]sr-down['"`]\s*:\s*(undefined|['"`]sr-flat['"`])/;
    const hits = sources(['.tsx'])
      .filter((s) => !s.rel.includes('.test.'))
      .filter((s) => EXACT_CLONE.test(s.code))
      .map((s) => `${s.rel} — directionClass 와 같은 식을 손으로 적었다`);
    expect(hits, hits.join('\n')).toEqual([]);
  });

  it('0 을 방향색으로 칠하지 않는다 — 없는 부호를 주장하게 된다', () => {
    /* `theme/tint.ts` 가 적어 둔 규칙: 「0 은 방향이 아니므로 잉크로 남는다.
       0 을 빨강이나 파랑으로 칠하면 **있지도 않은 부호를 주장**하게 된다」.
       `>= 0` / `<= 0` 으로 방향색을 고르면 0 이 한쪽 색을 먹는다 —
       `BacktestWindow` 의 손익 차트가 그랬다(2026-10-28 고침). */
    const ZERO_TAKES_SIDE = /[<>]=\s*0\s*\?[^;\n]{0,60}sr-(up|down)/;
    const hits = sources(['.ts', '.tsx'])
      .filter((s) => !s.rel.includes('.test.') && !s.rel.startsWith('src/theme/'))
      .filter((s) => ZERO_TAKES_SIDE.test(s.code))
      .map((s) => `${s.rel} — 0 이 방향색을 먹는다 (>=0 / <=0 으로 색을 고른다)`);
    expect(hits, hits.join('\n')).toEqual([]);
  });

  it('네 부품의 정본은 한 곳이다 — 손으로 다시 만들지 않는다 (캐논 규칙 1)', () => {
    /* `table/tint.ts` 가 네 부품을 내보낸다. 다른 파일이 같은 이름을 제 손으로
       정의하면 한쪽만 낡는다. ★ 「리터럴을 쓰지 마라」와는 다른 규칙이다 —
       클래스를 직접 거는 것은 이 리포의 관용이고, 금지된 것은 **정본을 복제하는 것**이다. */
    const definers = sources(['.ts', '.tsx'])
      .filter((s) => !s.rel.includes('.test.'))
      .filter((s) => /export\s+(function|const)\s+(directionClass|directionGlyph|unsignedDelta)\b/.test(s.code))
      .map((s) => s.rel)
      .sort();
    expect(definers, definers.join(' · ')).toEqual(['src/table/tint.ts']);
  });
});
