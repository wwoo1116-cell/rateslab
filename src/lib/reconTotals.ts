/**
 * 대사표의 **합** — 자료층. (2026-10-28)
 *
 * ## 왜 떼어 냈나
 *
 * 캐논: **「화면은 셈하지 않는다」** — 같은 수를 두 곳이 셈하면 둘이 갈리고,
 * 어느 쪽이 맞는지 화면에서는 알 수 없다. `ReconStack` 은 그 규율의 **증거**를
 * 그리는 표인데(각주가 「잔차 = 평가 − 추정」을 주장한다) 정작 그 증거가 되는
 * 수를 **제가 접고 있었다** — `reduce` 셋(KRD 합 · 추정 합 · 잔차 합).
 *
 * 증거를 만드는 자리와 증거를 그리는 자리가 같으면 증거가 아니다. 그래서 셈은
 * 여기 한 곳이고 컴포넌트는 그린다.
 *
 * ## 무엇을 바꾸지 «않았나»
 *
 * 셈의 **뜻은 그대로**다. 아래 세 함수는 ReconStack 에 있던 식을 글자 그대로
 * 옮긴 것이고, 옮기면서 더한 것은 null 규약을 한 자리에 모은 것뿐이다.
 * 동작이 바뀌면 안 되는 이관이므로 `guards/recon-totals.test.ts` 가 옛 식과
 * 같은 답을 내는지 잰다.
 */

/** 한 줄이 들고 있는 KRD — 테너별 원/bp. */
export type KrdRow = Record<string, number | null | undefined>;

/** 합을 가진 다리. `estTotal`·`residual` 은 «못 잰다»를 null 로 말한다. */
export type LegMoney = {
  estTotal?: number | null;
  residual?: number | null;
};

/**
 * KRD 행 합 — **두 커브가 다 1bp 움직였을 때의 원/bp**.
 *
 * 열을 섞는 것과 다른 셈이다: 칸 하나가 두 위험을 뜻하는 게 아니라 북 전체의
 * 평행이동이다. (ReconStack 의 원래 주석을 그대로 옮긴다 — 이 문장이 없으면
 * 다음 사람이 「열 합이 무슨 뜻이냐」로 다시 묻는다.)
 */
export function krdRowTotal(krd: KrdRow, colKeys: readonly string[]): number {
  let sum = 0;
  for (const key of colKeys) sum += krd[key] ?? 0;
  return sum;
}

/**
 * 다리들의 추정 합 — 합계 줄에 서는 수.
 *
 * ★ **하나라도 못 재면 전체가 null 이다.** 「0 과 아직 못 잰다를 섞지 않는다」
 *   (캐논). 못 잰 다리를 0 으로 치고 더하면 합계가 **그럴듯하게 틀린다**.
 */
export function legEstTotal(legs: readonly LegMoney[]): number | null {
  if (legs.some((l) => l.estTotal === null || l.estTotal === undefined)) return null;
  let sum = 0;
  for (const l of legs) sum += l.estTotal ?? 0;
  return sum;
}

/**
 * 다리들의 잔차 합 — 같은 null 규약.
 *
 * 합계 줄의 잔차를 **행 수준 값에서 가져오면 안 된다**: 서버가 싣는 행 수준
 * `residual` 은 은퇴한 스프레드 자의 값이라, 그대로 그리면 표 밑 각주가
 * 주장하는 「잔차 = 평가 − 추정」을 표가 스스로 깨뜨린다
 * (실측 2026-09-04 · 04-09 행: 추정 +2,130,866 · 평가 +2,115,609 인데 잔차가
 * −51,252 로 서서 평가−추정 −15,257 과 갈렸다). 그래서 다리에서 유도한다.
 */
export function legResidualTotal(legs: readonly LegMoney[]): number | null {
  if (legs.some((l) => l.residual === null || l.residual === undefined)) return null;
  let sum = 0;
  for (const l of legs) sum += l.residual ?? 0;
  return sum;
}
