"""롤다운 spec 민감도 — **3단계 측정의 첫 산출**.

`CALC_MODULE_DESIGN.md` 6장 3단계 / 5.5 T6.

## 이 시험이 묻는 것

「롤다운이 얼마인가」가 아니라 **「규약을 바꾸면 얼마나 달라지는가」**다.
설계 §1.4 는 코퍼스에 롤다운 구현이 **17벌**, 보간이 **6방식**이라고 센다.
그 17벌의 수치는 각 모듈이 **제 시점·제 커브**에서 잰 것이라 비교가 안 된다 —
여기서 **한 커브** 위에 올린다.

## 커브는 합성이고, 그렇게 적는다

`data/irsdata.xlsx` 가 이 사본에 없다(설계 §7). 그래서 아래 커브는 **원화 IRS
모양을 본뜬 동결 합성 커브**이고 라이브가 아니다. 그래도 목적에는 맞다 —
묻는 것이 «수준»이 아니라 **«규약 사이의 차이»**이기 때문이다. 라이브가 붙으면
같은 함수를 그 커브에 올리면 된다.
"""

from __future__ import annotations

import pytest

from krwcalc.theta import (
    PERIODS_PER_YEAR,
    CarrySpec,
    RollSpec,
    carry_basis_sensitivity,
    carry_from_annual_bp,
    par_reader,
    roll_bp,
    roll_spec_sensitivity,
    spread_of,
)
from krwcalc.units import UnitError

#: 동결 합성 커브 (연수, %). 우상향이고 단기가 촘촘하다 — 원화 IRS 의 모양.
NODES = [
    (0.25, 2.78), (0.5, 2.81), (0.75, 2.84), (1.0, 2.88), (1.5, 2.94),
    (2.0, 3.00), (3.0, 3.09), (4.0, 3.16), (5.0, 3.22), (7.0, 3.31),
    (10.0, 3.40), (15.0, 3.47), (20.0, 3.49),
]

SERIES = {
    "IRC-1Y-2Y": [1.0, 2.0],
    "IRC-2Y-10Y": [2.0, 10.0],
    "IRC-3Y-10Y": [3.0, 10.0],
    "IRF-2Y-5Y-10Y": [2.0, 5.0, 10.0],
    "IRF-1Y-3Y-5Y": [1.0, 3.0, 5.0],
    "OUT-3Y": [3.0],
    "OUT-10Y": [10.0],
}

H = 0.25
#: 네 규약. `zero_bootstrap` 이 **지금 생산이 쓰는 길**이고, 2026-10-27 부터
#: `zero_linrate`(KRX)와 **같은 수**다. `zero_logdf` 는 그날 이전의 생산 경로이고
#: **고침의 크기를 계속 재는 눈금**으로만 남겼다.
SPECS = [
    RollSpec("zero_bootstrap", H),
    RollSpec("zero_linrate", H),
    RollSpec("zero_logdf", H),
    RollSpec("par_linear", H),
]

#: 2026-10-27 실측, 위 커브. **규약을 바꾸면 롤이 11~96% 달라진다.**
#: `carryroll.py` 머리가 다른 커브에서 2.08배를 실은 것과 같은 현상이다 —
#: 수가 다른 것은 커브가 다르기 때문이고, **그래서 한 커브로 다시 재는 것**이다.
#: (생산, KRX, 옛 log-linear-DF, par 선형). 2026-10-27 실측.
EXPECTED = {
    "IRC-1Y-2Y": (1.0037, 1.0037, 1.4277, 1.0000),
    "IRC-2Y-10Y": (2.2541, 2.2541, 2.0267, 2.2500),
    "IRC-3Y-10Y": (1.5140, 1.5140, 1.1047, 1.5000),
    "IRF-2Y-5Y-10Y": (0.7596, 0.7596, 0.5965, 0.7500),
    "IRF-1Y-3Y-5Y": (0.9772, 0.9772, 1.9601, 1.0000),
    "OUT-3Y": (-2.2561, -2.2561, -1.6503, -2.2500),
    "OUT-10Y": (-0.7422, -0.7422, -0.5456, -0.7500),
}


@pytest.fixture(scope="module")
def table():
    return roll_spec_sensitivity(SERIES, NODES, SPECS)


def test_the_table_is_reproducible(table):
    """수가 바뀌면 FAIL — **라이브러리·엔진이 바뀐 것을 알아차린다**(T5 와 같은 뜻).

    바뀐 것이 의도면 EXPECTED 를 갱신하고 **까닭을 커밋에 적는다**.
    """
    for name, expected in EXPECTED.items():
        row = table[name]
        for spec, want in zip(SPECS, expected):
            assert row[spec.label()] == pytest.approx(want, abs=5e-4), f"{name} {spec.label()}"


def test_spec_choice_moves_the_signal(table):
    """★ 이 레인의 주장 — **보간 방식이 통째로 신호에 실린다.**

    「작은 수의 30%」가 아니라 그 수 자체다. 가장 크게 갈리는 계열은 **2배 가까이**
    간다. 이 시험이 초록이면 「규약을 아무거나 써도 된다」가 **거짓**이라는 뜻이다.
    """
    sp = spread_of(table)
    worst = max((abs(v) for v in sp.values() if v is not None), default=1.0)
    assert worst > 1.5, f"spec 사이 차이가 너무 작다 — 측정이 뭔가 잘못됐다 ({sp})"
    #: 한 계열이라도 10% 넘게 갈리면 「규약은 취향」이 아니다.
    movers = [k for k, v in sp.items() if v is not None and abs(abs(v) - 1.0) > 0.10]
    assert len(movers) >= 5, f"갈리는 계열이 적다: {movers}"


def test_production_path_is_the_krx_path(table):
    """★★★ **이 레인의 결론** — 생산의 롤이 KRX 보간 위에 선다.

    [OWNER 2026-10-27] 「**룰은 항상 KRX에 맞춰야 함**」

    근거: KRX 원화 IRS 청산제도 설명자료(2019) 「일별 **무이표금리**는 3개월
    노드 사이 단순 선형보간」. 엔진 평가 경로는 2026-08 에 이미 옮겼는데
    `app/forwards.forward_par_rate` · `app/dv01.py` · `app/instruments.py`
    **셋이 안 옮겨져** 있었고, 롤·포워드 격자가 그 길을 지나고 있었다.

    이 시험이 빨개지면 셋 중 하나가 **되돌아간 것**이다.
    """
    prod, krx = SPECS[0].label(), SPECS[1].label()
    for name in EXPECTED:
        a, b = table[name][prod], table[name][krx]
        assert a is not None and b is not None
        assert a == pytest.approx(b, abs=1e-9), (
            f"{name}: 생산 {a} ↔ KRX {b} — forwards/dv01/instruments 중 하나가 "
            "`df()`(log-linear-DF)로 되돌아갔다."
        )


def test_the_fix_was_not_cosmetic(table):
    """고침의 **크기**를 계속 잰다 — 옛 경로와 얼마나 다른가.

    수를 지우면 「원래 그랬던 것」이 되고, 그러면 되돌아가도 아무도 모른다.
    `IRF-1Y-3Y-5Y` 는 1.96 → 0.98bp, **두 배**였다.
    """
    prod, old = SPECS[0].label(), SPECS[2].label()
    moved = 0
    for name in EXPECTED:
        a, b = table[name][prod], table[name][old]
        assert a is not None and b is not None
        if abs(a - b) / max(abs(a), abs(b)) > 0.10:
            moved += 1
    assert moved >= 5, "고침이 아무것도 안 바꿨다면 측정이 틀린 것이다"
    fly = table["IRF-1Y-3Y-5Y"]
    assert abs(fly[old] / fly[prod]) == pytest.approx(2.0, abs=0.05)


def test_par_linear_lands_near_the_krx_path(table):
    """[OWNER] 「par 선형이 아마 krx ccp 기준일거임」 — **실무 결론은 맞았다**.

    규정이 말하는 선형은 par 가 아니라 **제로금리** 위의 선형이지만, 롤에서는
    두 길이 3% 안에 선다. 「한 걸음 어긋났으나 같은 자리」를 수로 적어 둔다.
    """
    krx, par = SPECS[1].label(), SPECS[3].label()
    for name in EXPECTED:
        a, b = table[name][krx], table[name][par]
        assert abs(a - b) / max(abs(a), abs(b)) < 0.03, f"{name}: KRX {a} ↔ par {b}"


def test_level_agrees_even_though_roll_does_not(table):
    """**레벨은 같고 롤만 갈린다** — 이 결함이 눈에 안 띄는 까닭.

    노드 만기의 par 를 두 보간으로 되읽으면 0.08bp 안으로 같다. 가격·NPV 점검
    으로는 절대 안 걸리고, **노드 사이를 읽는 양**(롤·세타·포워드)에서만 드러난다.
    """
    from krwcalc.theta import par_reader

    a = par_reader(NODES, "zero_logdf")
    b = par_reader(NODES, "zero_linrate")
    for t in (1.0, 2.0, 3.0, 5.0, 10.0):
        va, vb = a(t), b(t)
        assert va is not None and vb is not None
        assert abs(va - vb) * 100 < 0.1, f"{t}Y 에서 레벨이 {abs(va-vb)*100:.3f}bp 갈린다"


def test_par_linear_roll_is_just_slope_times_horizon():
    """`par_linear` 의 롤은 **기울기 × h** 다 — 그것이 이 방식의 정체.

    노드 사이에서 선형이므로 롤에 커브의 «휨»이 전혀 안 들어간다. 제로커브 길과
    구조적으로 다른 까닭이고, 「둘 중 하나가 조금 더 정확하다」가 아니라
    **다른 양을 재고 있다**는 뜻이다.
    """
    read = par_reader(NODES, "par_linear")
    # 3Y~4Y 사이 기울기 (3.16 − 3.09)/1 = 0.07%/년 → 0.25년이면 1.75bp
    r3, r4 = read(3.0), read(4.0)
    assert r3 is not None and r4 is not None
    slope_bp_per_year = (r4 - r3) * 100.0
    got = roll_bp([3.5], NODES, RollSpec("par_linear", H))
    assert got == pytest.approx(-slope_bp_per_year * H, abs=1e-9)


def test_outside_the_curve_is_none_not_a_number():
    """커브 밖은 **외삽이 아니라 `None`**.

    부트스트래퍼는 그 자리에서도 수를 내준다. 그 수는 커브가 아니라 외삽이라
    「롤」이라고 부를 수 없다 — 「못 재는 자리는 빈다」(`carryroll.py` 머리).
    """
    assert roll_bp([25.0], NODES, RollSpec("zero_bootstrap", H)) is None
    assert roll_bp([0.3], NODES, RollSpec("zero_bootstrap", H)) is None


def test_spec_has_no_default_horizon():
    """규약을 **기본값으로 숨기지 않는다** — 설계 5.3 의 규칙."""
    with pytest.raises(TypeError):
        RollSpec("zero_bootstrap")  # type: ignore[call-arg]


def test_percent_curve_is_refused_at_the_boundary():
    """소수를 넣으면 거부한다 — 단위 경계가 여기에도 선다."""
    with pytest.raises(UnitError):
        par_reader([(1.0, 0.0288), (2.0, 0.0300)], "par_linear")


def test_divide_by_tenor_gap_is_a_declared_choice():
    """`divide_by_tenor_gap` 은 설계가 센 **17벌 중 2곳만** 쓰는 규약이다.

    기본값을 False 로 두되, 켜면 값이 실제로 달라지는지 본다 — 안 달라지면
    그 손잡이는 없는 것과 같다.
    """
    plain = roll_bp([2.0, 10.0], NODES, RollSpec("zero_bootstrap", H))
    scaled = roll_bp([2.0, 10.0], NODES, RollSpec("zero_bootstrap", H, divide_by_tenor_gap=True))
    assert plain is not None and scaled is not None
    assert scaled == pytest.approx(plain / 8.0)


# ── 캐리 분모 (설계 D7) ───────────────────────────────────────────────────


def test_denominator_changes_the_carry_by_a_lot():
    """같은 연 캐리인데 분모가 다르면 **1.45배 · 7.0배** 갈린다.

    `macrosynergy-kb` **한 패키지 안에서** `carry.py`(연율 pp)와
    `returns.py`(/252)가 다른 척도를 쓰고 있었다. 숫자에 분모 이름이 없으면
    그 둘이 같은 표에 나란히 서고, 그 표는 틀린다 — D7 이 「분모를 이름에
    적는다」고 한 까닭.
    """
    t = carry_basis_sensitivity(120.0)
    assert t["act365_cal"] == pytest.approx(120.0 / 365.0)
    assert t["bd252"] == pytest.approx(120.0 / 252.0)
    assert t["week52"] == pytest.approx(120.0 / 52.0)
    assert t["bd252"] / t["act365_cal"] == pytest.approx(365 / 252, abs=1e-9)
    assert t["week52"] / t["act365_cal"] == pytest.approx(365 / 52, abs=1e-9)


def test_carry_spec_has_no_defaults():
    """조달도 분모도 호라이즌도 **보이게 적어야** 한다."""
    with pytest.raises(TypeError):
        CarrySpec(funding="none")  # type: ignore[call-arg]


def test_periods_per_year_is_the_whole_story():
    """분모의 정체는 「1년에 몇 기간인가」 하나뿐 — 그 셋 말고는 없다."""
    assert set(PERIODS_PER_YEAR) == {"act365_cal", "bd252", "week52"}
    assert sorted(PERIODS_PER_YEAR.values()) == [52.0, 252.0, 365.0]


def test_carry_scales_linearly_in_horizon():
    """반증 — 호라이즌을 두 배로 하면 캐리도 두 배. 아니면 식이 선형이 아니다."""
    spec1 = CarrySpec(funding="none", day_basis="bd252", horizon_periods=1.0)
    spec5 = CarrySpec(funding="none", day_basis="bd252", horizon_periods=5.0)
    assert carry_from_annual_bp(120.0, spec5) == pytest.approx(
        5 * carry_from_annual_bp(120.0, spec1)
    )
