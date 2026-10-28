"""대조 등록부 — **T8(등록부 완전성)** · **T9(ddof 명시)** · **T10(다리 가중치 단일 출처)**.

`CALC_MODULE_DESIGN.md` 5.5.

설계가 이 과제의 주제로 꼽은 문장:

    «Two modules in one package disagreed on the sign of the same quantity
      and nothing ever compared them.»

그래서 여기서 재는 것은 「값이 맞나」보다 **「비교가 실제로 돌고 있나」**다.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from krwcalc.recon import KNOWN_ELSEWHERE, SAME_QUANTITY, run_all
from krwcalc.signal import LEG_WEIGHTS, combine_bp, shape_of, zscore

BACKEND = Path(__file__).resolve().parents[1]


# ── T8 등록부 완전성 ──────────────────────────────────────────────────────


def test_every_registered_pair_has_a_comparison():
    """**등록만 하고 대조하지 않는 항목이 하나라도 있으면 FAIL.**

    등록부의 값어치는 목록이 아니라 「돌고 있다」는 사실이다. 대조 없는 등록은
    「안다」를 「잰다」로 착각하게 만들어, 없는 안전을 느끼게 한다.
    """
    missing = [c.quantity for c in SAME_QUANTITY if c.compare is None]
    assert not missing, f"대조가 안 붙은 등록: {missing}"


def test_registry_is_not_empty():
    assert len(SAME_QUANTITY) >= 3


def test_all_comparisons_agree():
    rep = run_all()
    assert not rep.unchecked, f"안 돌린 대조: {rep.unchecked}"
    assert not rep.failed, "갈린 대조:\n" + "\n".join(rep.failed)
    assert rep.ok and rep.passed


def test_tolerances_carry_a_reason():
    """허용오차에 **근거가 없으면** 그 수는 다음 사람이 마음대로 늘린다."""
    for c in SAME_QUANTITY:
        assert c.why_tol.strip(), f"{c.quantity}: 허용오차의 근거가 비었다"
        if c.rel_tol == 0.0:
            assert "같" in c.why_tol, f"{c.quantity}: 0 허용오차의 까닭을 적을 것"


def test_known_elsewhere_inventory_does_not_shrink():
    """다른 레포의 구현 수 — **줄면 FAIL.**

    「중복이 있다」는 사실이 조용히 사라지는 것을 막는다. 실제로 통합해서
    줄였다면 이 수를 **의도적으로** 내리고 까닭을 커밋에 적는다.
    """
    assert KNOWN_ELSEWHERE == {"캐리": 21, "롤다운": 17, "DV01": 15, "영업일·결제일 달력": 13}


# ── T10 다리 가중치 단일 출처 ─────────────────────────────────────────────


def test_leg_weights_match_the_inline_arithmetic():
    """`mrseries` 의 인라인 산술과 **같은 수**인지 — 식 둘이 갈리지 않게."""
    a, bb, mid = 3.1420, 3.3870, 3.2680
    assert combine_bp([a, bb]) == pytest.approx(round((bb - a) * 100.0, 4))
    assert combine_bp([a, mid, bb]) == pytest.approx(round((2 * mid - a - bb) * 100.0, 4))


def test_leg_weights_shapes():
    assert shape_of(1) == "outright"
    assert shape_of(2) == "spread"
    assert shape_of(3) == "fly"
    with pytest.raises(ValueError):
        shape_of(4)


def test_weights_sum_to_zero_for_relative_value():
    """스프레드·플라이는 **수준이 아니라 모양**을 재므로 가중치 합이 0 이다.

    합이 0 이 아니면 커브가 평행이동할 때 신호가 움직인다 — 그것은 RV 가 아니다.
    """
    for kind in ("spread", "fly"):
        assert sum(LEG_WEIGHTS[kind]) == 0.0
    assert sum(LEG_WEIGHTS["outright"]) == 1.0


def test_inline_leg_arithmetic_still_lives_where_the_registry_says():
    """등록부가 가리키는 **그 줄이 실제로 거기 있는지**.

    파일이 바뀌면 등록부가 유령을 가리킨다 — 이 세션에서 포트 가드가 바로
    그런 모양으로 꺼져 있었다(없는 경로 + SKIP).
    """
    src = (BACKEND / "app" / "mrseries.py").read_text(encoding="utf-8")
    assert re.search(r"\(bb - a\)\s*\*\s*100", src), "mrseries 의 스프레드 산술을 못 찾았다"
    assert re.search(r"\(2 \* mid - a - c\)\s*\*\s*100", src), "mrseries 의 플라이 산술을 못 찾았다"


# ── T9 ddof 를 숨기지 않는다 ──────────────────────────────────────────────


def test_zscore_requires_ddof():
    with pytest.raises(TypeError):
        zscore([1.0, 2.0, 3.0], window=3)  # type: ignore[call-arg]


def test_zscore_ddof_actually_changes_the_answer():
    """반증 — `ddof` 가 결과를 안 바꾸면 그 인자를 강제하는 의미가 없다.

    창 w 에서 두 값은 √((w−1)/w) 배 갈린다. BSS-3Y 2,958봉 중 **9봉이 진입
    문턱 반대편**에 섰던 그 차이다.
    """
    xs = [1.0, 2.0, 4.0, 7.0, 11.0, 16.0]
    z0 = zscore(xs, window=5, ddof=0)[-1]
    z1 = zscore(xs, window=5, ddof=1)[-1]
    assert z0 is not None and z1 is not None
    assert z0 != z1
    assert z1 / z0 == pytest.approx((4 / 5) ** 0.5)


def test_zscore_reports_not_measurable_as_none():
    """창이 안 찼으면 **0 이 아니라 `None`**. 「없다」와 「0」은 다른 것이다."""
    out = zscore([1.0, 2.0, 3.0, 4.0], window=3, ddof=0)
    assert out[0] is None and out[1] is None
    assert out[2] is not None


def test_zscore_flat_window_is_none_not_zero():
    """표준편차가 0 인 창 — 나눗셈이 아니라 **못 잰다**로 답한다."""
    assert zscore([5.0, 5.0, 5.0], window=3, ddof=0)[-1] is None
