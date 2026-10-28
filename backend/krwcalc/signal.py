"""신호 — **다리 가중치의 유일한 자리**와, 규약을 숨기지 않는 z.

`CALC_MODULE_DESIGN.md` 5.3 / 1.5.

## 왜 가중치가 여기 있나

설계 §1.5 가 신호에서 찾은 **진짜 중복은 하나**다 — 같은 가중치가 두 곳에
**두 표현**으로 적혀 있다:

    app/mrseries.py:409,412      인라인 산술   `(bb - a) * 100` · `(2*mid - a - c) * 100`
    imx-brief/brief/live.py:71   데이터        `[(…, 1.0), (…, -1.0)]` 꼴

둘이 갈리면 **같은 계열의 bp 가 두 화면에서 다르게 선다**. 수식이 아니라
**자리**가 중복이므로, 통합은 「계산을 합치기」가 아니라 **「표를 하나 두기」**다.

## 부호 규약

`(짧은 다리, 긴 다리)` 순으로 받은 값에 가중치를 내적한다.

    스프레드  긴 − 짧은        → `(-1, +1)`
    플라이    2×벨리 − 양 날개 → `(-1, +2, -1)`

`mrseries` 의 인라인 산술과 **같은 수**가 나오는지는 `tests/test_krwcalc_recon.py`
가 잰다(설계 T10). 「같은 식이 두 곳」은 **대조가 붙어야** 중복이 아니게 된다.

## ddof 를 기본값으로 숨기지 않는다

sauron 엔진·보드는 `ddof=0` [OWNER 2026-09-02], 연구 레인은 전부 `ddof=1`.
같은 창에서 √((w−1)/w) 배 갈리고, 그 차이로 **BSS-3Y 2,958봉 중 9봉이 진입
문턱 반대편**에 섰다. 기본값을 두면 그 선택이 보이지 않으므로 **필수 인자**다.
"""

from __future__ import annotations

import math
from typing import Literal, Sequence

#: 다리 가중치의 **유일한** 자리. 값은 `(짧은 다리 → 긴 다리)` 순서.
#:
#: `mrseries` 는 만기 수로 종류를 가른다(2개면 스프레드, 3개면 플라이).
#: 그 규약을 그대로 적는다 — 이름이 아니라 **다리 수**가 모양을 정한다.
LEG_WEIGHTS: dict[str, tuple[float, ...]] = {
    "spread": (-1.0, +1.0),
    "fly": (-1.0, +2.0, -1.0),
    "outright": (+1.0,),
}

#: `%` 로 선 호가를 bp 로. `mrseries` 가 `* 100.0` 으로 적고 있는 그 수.
PCT_TO_BP = 100.0


def combine_bp(leg_values_pct: Sequence[float]) -> float:
    """다리 값(%)을 가중 합쳐 bp 로. **반올림은 호출자 몫**이다.

    `mrseries.py:409,412` 의 인라인 산술과 같은 답을 내야 한다(T10).
    """
    kind = shape_of(len(leg_values_pct))
    w = LEG_WEIGHTS[kind]
    return sum(x * k for x, k in zip(leg_values_pct, w)) * PCT_TO_BP


def shape_of(n_legs: int) -> str:
    if n_legs == 1:
        return "outright"
    if n_legs == 2:
        return "spread"
    if n_legs == 3:
        return "fly"
    raise ValueError(f"다리 {n_legs}개짜리 묶음은 이 표에 없다")


def zscore(
    values: Sequence[float],
    *,
    window: int,
    ddof: Literal[0, 1],
    center: Literal["mean"] = "mean",
) -> list[float | None]:
    """구르는 z. **`ddof` 는 필수 인자다** — 기본값을 두지 않는다.

    `center` 는 `"mean"` 뿐이다. 중앙값 중심 z 는 이 코퍼스에 한 곳도 없고
    (조사 확인), 없는 선택지를 열어 두면 그 쪽으로 조용히 갈린다.

    창이 안 찬 자리는 **0 이 아니라 `None`** 이다 — 「아직 못 잰다」와 「0」은
    다른 것이고, 이 코퍼스가 여러 번 되풀이한 구별이다.
    """
    if center != "mean":
        raise ValueError("center 는 'mean' 뿐이다")
    if window < 2:
        raise ValueError("창은 2 이상")
    out: list[float | None] = []
    for i in range(len(values)):
        if i + 1 < window:
            out.append(None)
            continue
        w = list(values[i + 1 - window : i + 1])
        m = sum(w) / len(w)
        var = sum((x - m) ** 2 for x in w) / (len(w) - ddof)
        sd = math.sqrt(var)
        out.append(None if sd == 0 else (w[-1] - m) / sd)
    return out
