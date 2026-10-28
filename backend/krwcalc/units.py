"""단위 경계 — **변환은 여기 한 곳에서만.**

`CALC_MODULE_DESIGN.md` 5.3 / 5.4 (D1~D7).

## 막으려는 것: 조용한 실패

`quant_engine` 안에서 단위가 **섞여 있다**. `par_rates` 는 소수이고
`fixed_rate_pct`/`current_float_rate_pct` 는 퍼센트다. 바꿔 넣으면 어떻게 되는지
설계 2.3 이 실측해 뒀다:

    금리 자리에 소수를 넣으면   NPV 8.44배 틀림 · PVBP 는 **5.3% 만** 틀림
    par 자리에 퍼센트를 넣으면  DF 가 5Y 이후 **1e-12 바닥에 고정** — 예외 없음

**위험 보고는 통과하고 손익만 무너진다.** 이것이 이 함정의 진짜 모양이다 —
DV01 점검으로는 안 걸리므로, 「숫자가 그럴듯한가」를 사람이 보는 것으로는 못 막는다.

## 왜 엔진을 안 고치고 여기서 막나

엔진은 동결이다(설계 5.1 결정①). 퍼센트 경계는 그대로 두고, **그 자리에서만**
변환하고 범위를 검사한다(D3). 그래서 이 모듈의 일은 변환이 아니라 **거부**다.

## 범위 문턱의 근거

금리 자리(퍼센트)의 하한 0.5 와 par 자리(소수)의 상한 0.5 는 같은 수의 양면이다 —
**0.5% 미만의 원화 금리도, 50% 초과의 원화 금리도 이 코퍼스의 자료에 없다.**
정책금리 하한은 0.50%(2020-05~2021-07)이고 상한은 1998년 외환위기의 30%대다.
0.5 를 문턱으로 쓰면 둘 다 바깥에 선다. 문턱을 넘는 진짜 값이 생기면 그때
**데이터가 아니라 이 상수를 고친다** — 조용히 통과시키지 않는다.
"""

from __future__ import annotations

from typing import Iterable, NewType

#: 소수 금리. 0.0305 == 3.05%.
Rate = NewType("Rate", float)
#: 베이시스포인트. 1bp == 0.0001 소수.
Bp = NewType("Bp", float)
#: 원. **연금계수가 아니다** — D5 가 둘을 타입으로 가른다.
Won = NewType("Won", float)
#: 단위명목당 연금계수. 원으로 쓰려면 `money_dv01_won` 을 거친다.
Annuity = NewType("Annuity", float)

#: 소수와 퍼센트를 가르는 문턱. 위 「범위 문턱의 근거」 참조.
BOUNDARY = 0.5
#: 퍼센트 금리의 상한. 이보다 크면 소수를 퍼센트 자리에 넣은 것이 아니라 그냥 오류다.
PCT_MAX = 50.0


class UnitError(ValueError):
    """단위 규약 위반. **조용히 넘기지 않으려고** 예외로 둔다."""


def pct_to_dec(x_pct: float) -> Rate:
    """퍼센트 → 소수. `3.05` → `0.0305`.

    `0.5` 미만이면 **이미 소수**를 넣은 것으로 보고 거부한다.
    """
    if not (BOUNDARY <= x_pct <= PCT_MAX):
        raise UnitError(
            f"퍼센트 자리에 {x_pct} 가 왔다. {BOUNDARY}~{PCT_MAX} 밖이다 — "
            "소수를 퍼센트 자리에 넣었거나(= NPV 가 8.4배 틀리고 PVBP 는 "
            "5%만 틀려 위험 점검을 통과한다) 값 자체가 잘못됐다."
        )
    return Rate(x_pct / 100.0)


def dec_to_pct(x_dec: float) -> float:
    """소수 → 퍼센트. `0.0305` → `3.05`."""
    if x_dec > BOUNDARY:
        raise UnitError(
            f"소수 자리에 {x_dec} 가 왔다. {BOUNDARY} 보다 크면 퍼센트다 — "
            "퍼센트를 소수 자리에 넣으면 DF 가 5Y 이후 1e-12 바닥에 고정되고 "
            "**예외가 나지 않는다**."
        )
    return x_dec * 100.0


def check_par_curve(par: Iterable[tuple[float, float]]) -> None:
    """par 커브가 **소수 규약**인지. 어긋나면 예외.

    엔진은 이것을 안 본다 — 퍼센트를 넣어도 DF 를 바닥에 붙인 채 조용히
    숫자를 돌려준다(설계 2.3(b) 실측). 그 조용함을 여기서 깬다.
    """
    rows = list(par)
    if not rows:
        raise UnitError("빈 par 커브")
    bad = [(t, r) for t, r in rows if r > BOUNDARY]
    if bad:
        raise UnitError(
            f"par 커브가 퍼센트로 보인다: {bad[:3]}{' …' if len(bad) > 3 else ''}. "
            "par_rates 의 정본 단위는 **소수**다(D1)."
        )
    neg = [(t, r) for t, r in rows if t <= 0]
    if neg:
        raise UnitError(f"만기가 0 이하인 노드: {neg[:3]}")


def check_par_curve_pct(par_pct: Iterable[tuple[float, float]]) -> None:
    """par 커브가 **퍼센트 규약**인지. 어긋나면 예외.

    ★ `check_par_curve` 의 거울이고, **둘 다 있어야 양쪽이 막힌다.**
      처음엔 소수 쪽만 두고 퍼센트 자리는 「변환해서 소수 검사」로 때웠는데,
      그러면 **소수를 퍼센트 자리에 넣는 경우가 안 걸린다** — 0.0288 을 넣으면
      100 으로 나뉘어 0.000288 이 되고 「소수 규약 통과」가 된다(실측 2026-10-27,
      내 시험이 내 경계의 구멍을 찾았다).
      그리고 그 경우가 바로 설계 §2.3(a) 의 **NPV 8.44배 · PVBP 5.3%** 다 —
      위험 점검을 통과하는 쪽.
    """
    rows = list(par_pct)
    if not rows:
        raise UnitError("빈 par 커브")
    low = [(t, r) for t, r in rows if r < BOUNDARY]
    if low:
        raise UnitError(
            f"퍼센트 par 커브에 {BOUNDARY} 미만이 있다: {low[:3]}"
            f"{' …' if len(low) > 3 else ''}. 소수를 퍼센트 자리에 넣으면 "
            "NPV 가 8.44배 틀리는데 **PVBP 는 5.3%만** 틀려 위험 점검을 통과한다."
        )
    high = [(t, r) for t, r in rows if r > PCT_MAX]
    if high:
        raise UnitError(f"퍼센트 par 커브에 {PCT_MAX} 초과가 있다: {high[:3]}")
    neg = [(t, r) for t, r in rows if t <= 0]
    if neg:
        raise UnitError(f"만기가 0 이하인 노드: {neg[:3]}")


def money_dv01_won(annuity: Annuity | float, notional_won: float) -> Won:
    """연금계수 × 명목 → 원/bp. **변환을 한 군데로** 모으는 자리.

    설계 2.7(e): sauron-v3 가 연금계수를 원/bp 로 안 바꿔 **10⁴배** 틀린
    전례가 있다. 계수와 돈을 타입으로 가르는 까닭(D5)이 그것이다.
    """
    return Won(float(annuity) * notional_won * 1e-4)


def bp_to_dec(x_bp: Bp | float) -> Rate:
    return Rate(float(x_bp) * 1e-4)


def dec_to_bp(x_dec: float) -> Bp:
    return Bp(x_dec * 1e4)
