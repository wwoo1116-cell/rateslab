"""krwcalc 계약 층 — **T4 단위 가드**와 KRD 품질.

`CALC_MODULE_DESIGN.md` 5.5 T3·T4. 소비자는 아직 하나도 안 바꿨다(2단계) —
여기서 재는 것은 **새 층이 약속한 것을 지키는가**뿐이다.

## T4 가 막는 것

설계 2.3 이 실측한 **조용한 실패** 둘:

    금리 자리에 소수를 넣으면   NPV 8.44배 틀림 · PVBP 는 5.3% 만 틀림 · 예외 없음
    par 자리에 퍼센트를 넣으면  DF 가 5Y 이후 1e-12 바닥 고정 · 예외 없음

「PVBP 가 5% 만 틀린다」가 이 함정의 핵심이다 — **위험 점검을 통과한다.**
사람이 숫자를 봐서는 못 걸러내므로 경계에서 거부한다.
"""

from __future__ import annotations

import pytest

from krwcalc.risk import RATIO_TOLERANCE, krd_label_coverage, krd_quality
from krwcalc.units import (
    UnitError,
    check_par_curve,
    dec_to_pct,
    money_dv01_won,
    pct_to_dec,
)

#: 표준 12노드 와이어 커브 — 6Y/8Y/9Y 가 없다(유령 버킷이 나던 그 모양).
WIRE_12 = [0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 3.0, 4.0, 5.0, 7.0, 10.0, 15.0]
#: KRD 라벨을 1:1 로 덮는 커브(1D 앵커는 엔진이 넣는다).
FULL_15 = [0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 9.0, 10.0]

TRADE = dict(
    notional_won=100_000_000_000,
    fixed_rate_dec=0.0330,
    direction=1,
    t_next_payment=0.25,
    float_rate_dec=0.0330,
)


def par(nodes, rate=0.0330):
    return [(t, rate) for t in nodes]


# ── T4 단위 가드 ──────────────────────────────────────────────────────────


def test_percent_slot_rejects_a_decimal():
    """금리(퍼센트) 자리에 소수가 오면 예외. 통과하면 NPV 가 8.4배 틀린다."""
    with pytest.raises(UnitError, match="퍼센트 자리"):
        pct_to_dec(0.0283)


def test_decimal_slot_rejects_a_percent():
    """소수 자리에 퍼센트가 오면 예외. 통과하면 DF 가 1e-12 에 바닥 고정된다."""
    with pytest.raises(UnitError, match="소수 자리"):
        dec_to_pct(3.05)


def test_par_curve_in_percent_is_refused():
    """par 커브가 퍼센트면 예외 — **엔진은 이것을 안 본다.**"""
    with pytest.raises(UnitError, match="퍼센트로 보인다"):
        check_par_curve(par(WIRE_12, rate=3.30))


def test_par_curve_in_decimal_passes():
    check_par_curve(par(WIRE_12))


def test_krd_quality_refuses_a_percent_curve():
    """계약 층을 거치면 **조용히 숫자가 나오지 않는다.**"""
    with pytest.raises(UnitError):
        krd_quality(par(WIRE_12, rate=3.30), t_maturity=9.5, **TRADE)


@pytest.mark.parametrize("bad_rate", [0.0, 0.4, 50.1, 99.0])
def test_percent_bounds(bad_rate):
    with pytest.raises(UnitError):
        pct_to_dec(bad_rate)


@pytest.mark.parametrize("good_pct", [0.5, 2.81, 3.30, 30.0])
def test_percent_round_trip(good_pct):
    assert dec_to_pct(pct_to_dec(good_pct)) == pytest.approx(good_pct)


def test_annuity_is_not_won():
    """연금계수를 원으로 바꾸는 자리를 **한 곳**으로 모은다.

    설계 2.7(e): sauron-v3 가 이 변환을 빼먹어 **10⁴배** 틀린 전례가 있다.
    """
    assert money_dv01_won(1.0, 100_000_000_000) == pytest.approx(10_000_000.0)


# ── T3 KRD 품질 ───────────────────────────────────────────────────────────


@pytest.mark.parametrize("t_maturity", [1.5, 3.0, 6.5, 7.5, 8.5, 9.5])
def test_krd_quality_ratio_is_one_on_both_curves(t_maturity):
    """12노드든 15노드든 **파티션이면 비율이 1**이다."""
    for nodes in (WIRE_12, FULL_15):
        q = krd_quality(par(nodes), t_maturity=t_maturity, **TRADE)
        assert q.ok, f"{len(nodes)}노드 · 만기 {t_maturity}Y — {q.why()}"
        assert abs(q.ratio - 1.0) < RATIO_TOLERANCE


def test_label_coverage_names_the_gap():
    """설계 7장의 **유일한 미지수**를 날마다 물을 수 있게 한 함수."""
    assert krd_label_coverage(par(WIRE_12), float_rate_dec=0.0330) == ("6Y", "8Y", "9Y")
    assert krd_label_coverage(par(FULL_15), float_rate_dec=0.0330) == ()


def test_missing_labels_carry_no_value():
    """안 덮는 라벨에 값이 서면 유령 버킷이다 — `ghost_buckets` 가 비어야 한다."""
    q = krd_quality(par(WIRE_12), t_maturity=9.5, **TRADE)
    assert q.missing_labels == ("6Y", "8Y", "9Y")
    assert q.ghost_buckets == (), q.why()


def test_quality_object_explains_itself():
    """`ok` 가 False 인 상태를 **말로 설명**할 수 있어야 한다.

    숫자만 돌려주는 품질 지표는 아무도 안 본다. 반증 — 억지로 나쁜 값을
    만들어 `why()` 가 실제로 까닭을 적는지 본다.
    """
    from dataclasses import replace

    good = krd_quality(par(WIRE_12), t_maturity=9.5, **TRADE)
    bad = replace(good, ratio=2.0245, ghost_buckets=("6Y", "8Y", "9Y"))
    assert not bad.ok
    assert "2.02" in bad.why()
    assert "6Y" in bad.why()
