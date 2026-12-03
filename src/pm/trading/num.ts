/* Portfolio Trading 의 **순수 수 셈** — 화면이 아니라 자료층 [2026-12-03].
 *
 * ## 왜 `fmt.tsx` 가 아니고 이 파일인가
 *
 * `guards/screen-arithmetic.test.ts` 가 **`.tsx` 안의 `reduce` 를 금지**한다 —
 * 「집계가 컴포넌트 안에 살면 같은 수를 두 곳이 셈하고, 둘이 갈릴 때 어느 쪽이
 * 맞는지 화면에서는 알 수 없다」. 그 가드가 적어 둔 해법이 그대로 이 파일이다:
 * **필터·인자를 받는 순수 함수면 자료층에 설 수 있다**(그 파일의 `IssuancePage`
 * 판례 — 「까닭이 맞다고 자리까지 맞는 건 아니다」).
 *
 * 그래서 접는 셈은 전부 여기 있고, `fmt.tsx` 는 **적는 법**만 진다.
 */

/** 더한다 — 한 줄이지만 **`.tsx` 밖에** 있어야 하는 한 줄이다(머리의 그 근거). */
export const sumOf = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

/** 여러 계열의 **i 번째 칸을 더한다** — 결합 북 선이 그 합이다.
 *
 *  ★굽는 쪽이 「슬리브 누적의 끝 = 북 손익」을 `assert` 로 재므로(같은 곱셈에서
 *   나온 수다) 이 합의 마지막 점은 표의 손익과 원 단위로 같다. 적재물에 북 계열을
 *   따로 싣지 않은 까닭이 그것이다 — 같은 사실이 두 자리에 살면 둘이 갈린다. */
export const sumAt = (keys: readonly string[], series: Record<string, number[]>,
                      i: number) =>
  keys.reduce((a, k) => a + (series[k]?.[i] ?? 0), 0);

/** **최대잉여 반올림** [지시 2026-12-03 D9] — 보이는 막대들의 합이 보이는
 *  합계와 **정확히** 같아지게 한다.
 *
 *  까닭: 칸마다 따로 둥글면 끝자리 오차가 쌓여 **눈에 보이는 거짓**이 된다
 *  (실측 C/1.0x: 막대 합 +0.83억 · 합계 +0.84억). 사람은 그 자리에서 더해 보고
 *  「표가 틀렸다」고 읽는데, 틀린 것은 자료가 아니라 반올림이다.
 *
 *  셈: 각 칸을 **내림**해서 바닥을 깔고, 합계와의 차이만큼을 **소수부가 큰
 *  칸부터** 한 칸(0.01억)씩 올린다. 그래서 어떤 칸도 0.01억 넘게 안 움직인다.
 *  돌려주는 수는 **억 단위**이고 `fmt::eokOf` 로 적는다(막대 **길이**는 날값
 *  그대로다 — 그림을 둥글리면 격자와 안 맞는다). */
export function largestRemainder(values: readonly number[], digits = 2,
                                 unit = 1e8): number[] {
  const step = 10 ** digits;
  const scaled = values.map((v) => (v / unit) * step);
  const floored = scaled.map((x) => Math.floor(x));
  const total = Math.round((sumOf(values) / unit) * step);
  const rest = Math.max(0, Math.min(values.length, total - sumOf(floored)));
  const order = scaled
    .map((x, i) => ({ i, frac: x - Math.floor(x) }))
    .sort((a, b) => b.frac - a.frac);
  const out = [...floored];
  for (let k = 0; k < rest; k += 1) out[order[k]!.i] += 1;
  return out.map((x) => x / step);
}
