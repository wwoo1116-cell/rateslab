# -*- coding: utf-8 -*-
"""한 경로 · 한 원천 — 엔진이 쓴 커브와 신호가 보는 커브가 같은가 [W-P2, 2026-12-03].

## 이 시험이 막는 결함

`/api/simulate` 가 충격받은 커브를 안 돌려줘서 `scripts/pf0sim/shock.py` 가 그것을
파이썬으로 **다시 적었고**, 다시 적은 램프가 엔진의 채권 쪽 램프와 갈려 있었다
(영업일 vs 달력일, 최대 0.0152 = Crisis +250bp 에서 3.8bp). 값은 엔진이 내고
신호는 사본으로 돌았으니 **한 레인이 두 커브에 서 있었다.**

고침은 둘이다:
  ① 엔진이 자기가 쓴 일별 커브를 돌려준다(`includeShockedCurves`, 기본 꺼짐)
  ② 경로를 **늘 명시**하고 `baseShockBp` 에 정규화 수 R 을 실어, 엔진이 그 경로를
    FM 쪽에도 꽂게 만든다 ⇒ 채권 다리와 IRS 다리가 **같은 커브**에 선다

그래서 재는 것이 둘이다 [OWNER 판정 5]:
  (a) 날마다 `bondFactor == swapFactor` (≤1e-9) — 두 다리가 한 커브에
  (b) 날마다·테너마다 엔진 커브 == 신호가 읽는 값 (≤1e-9) — 원천이 하나

프리셋 넷과 **경유점 경로**에 다 건다. 엔진 호출은 포지션 0개라 0.01초이고
디스크에 캐시되므로 이 파일은 빠르다(손익은 안 센다 — 그건 굽기의 몫이다).
"""

from __future__ import annotations

import datetime as dt

import pytest

from irs_pricer.services.simulation.daily_valuation import interpolate_curve_shift
from scripts.pf0sim import ondemand, shock
from scripts.pf0sim.curves import YEARS

TOL = 1e-9
BASE = dt.date(2026, 12, 2)

#: 재는 테너 — 마디 위(11개)와 **마디 사이**(보간이 갈리는 자리)를 섞는다.
TENORS = sorted(set(list(YEARS.values()) + [t for t in shock.NODE_T]
                    + [0.1, 1.25, 3.5, 6.0, 12.0, 25.0, 40.0]))

#: 프리셋 넷 — `shock.CASES` 그대로(두 번 안 적는다).
PRESETS = [(k, lab, bp) for k, lab, bp in shock.CASES]

#: 입력 셋 셋 — 「무작위」 대신 **씨앗 고정**이다. 시험이 날마다 다른 것을 재면
#: 빨강이 재현되지 않는다(이 리포의 결정성 규율).
RANDOM_SETS = [
    # 되돌림: 올랐다 일부 반납 — 오너의 그 경로
    {"case": "custom", "shockBp": 20.0, "days": 180,
     "waypoints": [{"day": 60, "bp": 60.0}, {"day": 121, "bp": 20.0}]},
    # 내렸다 반등, 그리고 **0 으로 복귀**(옛 코드로는 불가능했다)
    {"case": "custom", "shockBp": 0.0, "days": 150,
     "waypoints": [{"day": 40, "bp": -70.0}, {"day": 100, "bp": -10.0}]},
    # 스프레드 + 금통위 이벤트 + 앵커 10Y + 짧은 기간
    {"case": "custom", "shockBp": 45.0, "days": 90, "anchorTenor": "10Y",
     "spread1yBp": -15.0, "spread10yBp": 25.0,
     "waypoints": [{"day": 30, "bp": 70.0}],
     "events": [{"date": "2027-01-15", "shiftBp": -25.0, "cdSpreadBp": 5.0}]},
]


def _path_for(inp: dict):
    """입력 한 벌 → 경로. `ondemand` 의 그 환산을 그대로 쓴다(두 번 안 적는다)."""
    i = ondemand.normalize(inp)
    assert ondemand.prerun_error(i, BASE.isoformat()) is None
    w = ondemand.wire_bp(i)
    ev = ondemand.in_window(i, BASE.isoformat())
    nodes = shock.shock_nodes(
        w, i["spread1yBp"], i["spread10yBp"],
        short_end_bp=sum(e["shiftBp"] for e in ev),
        cd_spread_bp=sum(e["cdSpreadBp"] for e in ev))
    return shock.build_path(
        i["case"], "L", w, BASE, i["days"],
        custom_path=ondemand.build_custom_path(i), shape=i["shape"], nodes=nodes,
        events=[{"date": e["date"], "shiftBp": e["shiftBp"] + e["cdSpreadBp"]}
                for e in i["events"]])


ALL_PATHS = ([("preset:" + k, {"case": k, "shockBp": bp}) for k, _l, bp in PRESETS]
             + [("waypoint:%d" % n, s) for n, s in enumerate(RANDOM_SETS)])


# ── (a) 두 다리가 한 커브에 ────────────────────────────────────────────────

@pytest.mark.parametrize("name,inp", ALL_PATHS, ids=[n for n, _ in ALL_PATHS])
def test_bond_and_swap_legs_share_one_curve(name, inp):
    """채권·선물 다리와 IRS 다리가 **날마다 같은 커브** 위에 있다 (≤1e-9).

    이것이 참이 되는 까닭은 명시 경로 + 정규화 수 R 이고, R 이 없으면 참이 아니다
    — 그 반례를 `test_exact_ramp_without_normaliser_splits_the_legs` 가 못 박는다.
    """
    p = _path_for(inp)
    worst = max(abs(r["bondFactor"] - r["swapFactor"]) for r in p.daily)
    assert worst <= TOL, "%s: 두 다리의 팩터가 %.3e 갈렸어요" % (name, worst)
    for i, r in enumerate(p.daily):
        for y in TENORS:
            a = interpolate_curve_shift(y, r["swapCurve"])
            b = interpolate_curve_shift(y, r["bondCurves"]["국채"])
            # 이 레인은 `cdSpreadBp = irsSpread = 0` 이라 마디가 같다 — 짧은 끝
            # (τ ≤ 0.5)만 채권 쪽이 CD 항을 안 받아 갈린다(설계다). 1Y 이상을 잰다.
            if y >= 1.0:
                assert abs(a - b) <= TOL, \
                    "%s: day %d · %gY 에서 커브가 %.3e 갈렸어요" % (name, r["day"], y, a - b)


def test_exact_ramp_without_normaliser_splits_the_legs():
    """★정규화 수 R 이 **왜 필요한가** 를 수로 못 박는다.

    끝값을 그대로 `baseShockBp` 에 실으면, 명시 경로를 보내도 엔진이 그 경로를
    **자명하다**고 보고 버린다(`chart.py:406`) ⇒ IRS 다리가 영업일 램프로 돌아가
    채권 다리와 갈린다. 「명시만 하면 된다」는 추론이 틀렸다는 그 실측이다.
    """
    nodes = shock.shock_nodes(100.0)
    for cp in ([], [{"day": 0, "bp": 0.0}, {"day": 180, "bp": 100.0}],
               [{"day": d, "bp": 100.0 * d / 180} for d in range(0, 181, 30)]):
        rows = shock.engine_daily_curves(nodes, BASE, 180, shape="ramp",
                                         base_shock_bp=100.0, custom_path=cp)
        gap = max(abs(r["bondFactor"] - r["swapFactor"]) for r in rows)
        assert gap > 1e-3, "정규화 수 없이도 맞았어요 — 이 시험의 전제가 바뀌었어요"


# ── (b) 엔진 커브 == 신호가 읽는 값 ────────────────────────────────────────

@pytest.mark.parametrize("name,inp", ALL_PATHS, ids=[n for n, _ in ALL_PATHS])
def test_engine_curve_equals_signal_curve(name, inp):
    """신호가 읽는 값이 **엔진의 줄 그 자체**다 — 날마다·테너마다 (≤1e-9).

    `Path.bp_at`·`bond_bp_at` 이 `daily` 에서 테너만 고르고 팩터를 다시 곱하지
    않는다는 것이 이 항등의 내용이다. 재유도가 돌아오면 여기서 터진다.
    """
    p = _path_for(inp)
    assert len(p.daily) == len(p.steps)
    for i, r in enumerate(p.daily):
        assert p.steps[i][0].isoformat() == r["date"]
        for y in TENORS:
            want_s = interpolate_curve_shift(y, r["swapCurve"])
            want_b = interpolate_curve_shift(y, r["bondCurves"]["국채"])
            assert abs(p.bp_at(y, i) - want_s) <= TOL, \
                "%s: IRS day %d · %gY" % (name, r["day"], y)
            assert abs(p.bond_bp_at(y, i) - want_b) <= TOL, \
                "%s: 채권 day %d · %gY" % (name, r["day"], y)


@pytest.mark.parametrize("name,inp", ALL_PATHS, ids=[n for n, _ in ALL_PATHS])
def test_planted_anchor_shift_turns_it_red(name, inp, monkeypatch):
    """심은 결함이 **반드시** 빨개진다 — 신호 쪽에서만 앵커 테너를 민다.

    위 두 시험이 초록인 것은 「대조가 실제로 재고 있다」는 뜻이어야 한다. 그걸
    증명하는 방법은 하나뿐이다: 거짓을 심어 빨개지는 것을 보는 것. 미는 값은
    0.5bp 로, 공차(1e-9)보다 8자리 크지만 사람 눈에는 안 보이는 크기다.
    """
    p = _path_for(inp)
    anchor = 3.0
    real = shock.Path.bp_at

    def shifted(self, years, i):
        v = real(self, years, i)
        return v + 0.5 if years == anchor else v

    monkeypatch.setattr(shock.Path, "bp_at", shifted)
    worst = 0.0
    for i, r in enumerate(p.daily):
        worst = max(worst, abs(p.bp_at(anchor, i)
                               - interpolate_curve_shift(anchor, r["swapCurve"])))
    assert worst > TOL, "%s: 결함을 심었는데 대조가 안 걸렸어요" % name


# ── 독립 검증 — 정규화 수를 **안 쓴** 엔진 계산과 맞춘다 [OWNER 2026-12-03] ─
#
# 위 두 시험은 「두 다리가 **서로** 같은 커브에 선다」를 재는 것이고, 그것만으로는
# 정규화 수가 옳다는 증거가 못 된다 — 둘이 같이 틀릴 수 있다. 그래서 **다른
# 종류의 증거**를 하나 더 둔다: 정규화 수를 실은 램프 런의 그날 평가가, 그날
# 커브를 **평범하게**(정규화 없이, `shockType='step'`, 끝값 = 그날 값) 넣어 돌린
# 엔진의 전면 재평가와 같은가.
#
# 채권·선물로 재는 까닭: 그 둘의 평가는 (그날 커브, 그날 경과) 만의 함수다
# (`calculate_daily_mtm` — 감쇠 pvbp × 누적 충격 · 선물은 폐형 재값매김).
# 스왑은 경로 위의 정산 현금흐름이 섞여 경로 의존이라 이 비교의 대상이 아니다.

def _bond_only_leg(base):
    from scripts.pf0sim import price

    return price.bond_leg("KTB", "5Y", 5.0, 3.1, base)


def _fut_leg(base):
    from scripts.pf0sim import price

    return price.futures_leg("3Y", 3.05, base)


@pytest.mark.parametrize("key,bp", [(k, bp) for k, _l, bp in PRESETS])
def test_normalised_run_matches_a_plain_single_date_revaluation(key, bp):
    """정규화 런의 **그날 평가** == 그날 커브를 평범하게 넣은 전면 재평가 (≤1e-9).

    비교 상대에는 정규화 수가 **한 번도 안 들어간다**: `baseShockBp` 가 그날의
    3Y 값이고 `customPath` 가 비어 있고 모양이 `step` 이다. 그래서 둘이 갈리면
    정규화 수가 틀린 것이고, 위의 다리-간 시험은 그것을 못 잡는다.
    """
    from irs_pricer.services.simulation_service import (
        FrontendPosition, FrontendShockCurves, run_simulation)

    p = _path_for({"case": key, "shockBp": bp})
    legs = [_bond_only_leg(BASE), _fut_leg(BASE)]
    ramp = run_simulation(
        positions=[FrontendPosition(**lg) for lg in legs],
        shock_curves=FrontendShockCurves(**p.nodes), daily_shock_curves=None,
        funding_rate=None, funding_events=[], sim_days=p.steps[-1][1],
        shock_type="ramp", shock_mode="matrix", base_shock_bp=p.base_bp,
        base_date=BASE.isoformat(), irs_curves=[],
        custom_path=[dict(w) for w in p.custom_path], want_distribution=False)

    # 지평 중간쯤의 영업일 하나 — 끝날은 factor 1 이라 자명하다(중간이 더 세다).
    i = len(p.steps) // 2
    day = p.steps[i][1]
    row = next(r for r in ramp["decompositionDaily"] if r["day"] == day)
    # 그날의 커브를 **끝값으로** 넣고, 그날까지를 step 으로 돌린다 — 정규화 없음.
    plain_nodes = {
        "swapCurve": [dict(n) for n in p.daily[i]["swapCurve"]],
        "bondCurves": {k: [dict(n) for n in v]
                       for k, v in p.daily[i]["bondCurves"].items()},
    }
    ktb3 = interpolate_curve_shift(3.0, plain_nodes["bondCurves"]["국채"])
    plain = run_simulation(
        positions=[FrontendPosition(**lg) for lg in legs],
        shock_curves=FrontendShockCurves(**plain_nodes), daily_shock_curves=None,
        funding_rate=None, funding_events=[], sim_days=day,
        shock_type="step", shock_mode="matrix", base_shock_bp=ktb3,
        base_date=BASE.isoformat(), irs_curves=[], custom_path=[],
        want_distribution=False)
    prow = plain["decompositionDaily"][-1]
    assert prow["day"] == day, (prow["day"], day)
    for comp in ("bondMtm", "futMtm"):
        a, b = float(row[comp]), float(prow[comp])
        assert abs(a - b) <= 1e-9 * max(1.0, abs(a)), \
            "{} day {}: 정규화 런 {:.6f} vs 평범한 재평가 {:.6f}".format(
                key, day, a, b)
        assert abs(a) > 1.0, "{} {} 가 0 이라 비교가 아무 말도 안 해요".format(key, comp)


@pytest.mark.parametrize("key,bp", [(k, bp) for k, _l, bp in PRESETS])
def test_normalised_curve_equals_the_plainly_built_curve(key, bp):
    """커브 **자체**도 평범하게 세운 것과 같다 — 재척도가 노드를 안 망쳤다.

        엔진이 돌려준 그날 노드  ==  `shock_nodes(그날의 앵커 bp)`      (≤1e-9)

    `shock_nodes` 가 제 bp 인자에 선형 동차라 성립해야 하는 항등이고, 이것이
    깨지면 `R/P` 스케일이 어긋난 것이다.
    """
    p = _path_for({"case": key, "shockBp": bp})
    for i, r in enumerate(p.daily):
        anchor = interpolate_curve_shift(3.0, r["bondCurves"]["국채"])
        want = shock.shock_nodes(anchor)
        for which in ("swapCurve",):
            got = {round(n["t"], 6): n["val"] for n in r[which]}
            exp = {round(n["t"], 6): n["val"] for n in want[which]}
            for t, v in exp.items():
                assert abs(got[t] - v) <= 1e-9 * max(1.0, abs(v)), \
                    "{} day {} · t={}: {} vs {}".format(key, r["day"], t, got[t], v)


# ── 전제 셋 — 재척도 요청이 안전한 조건 [OWNER 판정] ──────────────────────

def test_normaliser_preconditions_raise():
    """`shockMode`·노드·분포 셋이 전제다. 주석이 아니라 **터지는 검사**여야 한다."""
    nodes = shock.shock_nodes(100.0)
    with pytest.raises(ValueError, match="matrix"):
        shock.assert_rescaled_payload(nodes, shock_mode="parallel",
                                      want_distribution=False)
    with pytest.raises(ValueError, match="swapCurve"):
        shock.assert_rescaled_payload({"swapCurve": [], "bondCurves": nodes["bondCurves"]},
                                      shock_mode="matrix", want_distribution=False)
    with pytest.raises(ValueError, match="bondCurves"):
        shock.assert_rescaled_payload({"swapCurve": nodes["swapCurve"], "bondCurves": {}},
                                      shock_mode="matrix", want_distribution=False)
    with pytest.raises(ValueError, match="분포"):
        shock.assert_rescaled_payload(nodes, shock_mode="matrix",
                                      want_distribution=True)
    # 전제가 다 맞으면 조용하다
    shock.assert_rescaled_payload(nodes, shock_mode="matrix", want_distribution=False)


def test_normaliser_is_never_zero_and_never_the_terminal():
    """목표 0 의 덫이 **구성상** 닫혔다 — R ≥ 50 이고 R ≠ P 다.

    옛 길에서는 끝값이 0 이면 `base_shock_bp != 0` 에서 막혀 경유점이 조용히
    전부 무시됐다(시뮬 탭은 아직 그 자리다).
    """
    for p in (0.0, 0.3, -50.0, 30.0, 100.0, 250.0, -1000.0):
        r = shock.normaliser(p)
        assert r >= shock.NORMALISER_FLOOR
        assert r != p


def test_zero_target_reversal_path_actually_moves():
    """0 으로 돌아오는 되돌림 경로가 **실제로 움직인다**(옛 길에서는 평평했다)."""
    p = _path_for({"case": "custom", "shockBp": 0.0, "days": 180,
                   "waypoints": [{"day": 60, "bp": 60.0}]})
    mid = max(p.bond_bp_at(3.0, i) for i in range(len(p.steps)))
    assert mid > 50.0, "경유점이 무시됐어요 — 3Y 최대가 %.2fbp 예요" % mid
    assert abs(p.bond_bp_at(3.0, len(p.steps) - 1)) <= 1e-6


# ── 입력 해시 ──────────────────────────────────────────────────────────────

def test_input_hash_changes_for_every_single_input():
    """입력 **하나**만 바뀌어도 열쇠가 갈린다. 안 갈리면 캐시가 거짓을 돌려준다."""
    base = {"case": "bear", "shockBp": 100.0, "days": 180, "anchorTenor": "3Y",
            "spread1yBp": 0.0, "spread10yBp": 0.0, "shape": "ramp",
            "waypoints": [{"day": 60, "bp": 60.0}],
            "events": [{"date": "2027-01-15", "shiftBp": -25.0, "cdSpreadBp": 0.0}],
            "method": "A"}
    asof = BASE.isoformat()
    h0 = ondemand.input_hash(ondemand.normalize(base), asof)
    variants = {
        "days": {"days": 181},
        "case": {"case": "base"},
        "anchorTenor": {"anchorTenor": "10Y"},
        "shockBp": {"shockBp": 100.5},
        "spread1yBp": {"spread1yBp": 1.0},
        "spread10yBp": {"spread10yBp": 1.0},
        "shape": {"shape": "step"},
        "method": {"method": "C"},
        "waypoint day": {"waypoints": [{"day": 61, "bp": 60.0}]},
        "waypoint bp": {"waypoints": [{"day": 60, "bp": 60.5}]},
        "waypoint count": {"waypoints": [{"day": 60, "bp": 60.0}, {"day": 90, "bp": 40.0}]},
        "event date": {"events": [{"date": "2027-01-16", "shiftBp": -25.0, "cdSpreadBp": 0.0}]},
        "event shiftBp": {"events": [{"date": "2027-01-15", "shiftBp": -24.0, "cdSpreadBp": 0.0}]},
        "event cdSpreadBp": {"events": [{"date": "2027-01-15", "shiftBp": -25.0, "cdSpreadBp": 1.0}]},
    }
    seen = {h0}
    for what, patch in variants.items():
        h = ondemand.input_hash(ondemand.normalize({**base, **patch}), asof)
        assert h != h0, "%s 를 바꿨는데 열쇠가 같아요" % what
        assert h not in seen, "%s 의 열쇠가 다른 입력과 겹쳐요" % what
        seen.add(h)
    # 기준일도 열쇠에 든다 — 날이 바뀌면 같은 입력이라도 다른 답이다
    assert ondemand.input_hash(ondemand.normalize(base), "2026-12-01") != h0
    # 정규형이 앞에 서므로 꼴만 다른 입력은 **같은** 열쇠다
    assert ondemand.input_hash(ondemand.normalize({**base, "days": 180.0}), asof) == h0
    # `method` 만 뺀 경로 열쇠는 조합 A·C 가 나눠 쓴다
    pk = ondemand.path_hash(ondemand.normalize(base), asof)
    assert pk == ondemand.path_hash(ondemand.normalize({**base, "method": "C"}), asof)
    assert pk != h0


def test_prerun_blocks_what_would_be_silent():
    """조용히 빠질 것들을 요청 **전에** 막는다 — 사람 말로, 한 번에 한 이유."""
    asof = BASE.isoformat()

    def err(**kw):
        return ondemand.prerun_error(ondemand.normalize(kw), asof)

    assert err(days=0) and "기간" in err(days=0)
    assert err(method="B") and "결합" in err(method="B")
    assert err(anchorTenor="2Y")
    assert err(shape="jump")
    # 경유점이 구간 밖
    assert err(shockBp=30.0, waypoints=[{"day": 180, "bp": 10.0}], days=180)
    assert err(shockBp=30.0, waypoints=[{"day": 0, "bp": 10.0}], days=180)
    # 날이 겹침
    assert err(shockBp=30.0, days=180,
               waypoints=[{"day": 60, "bp": 10.0}, {"day": 60, "bp": 20.0}])
    # step 인데 경유점
    assert err(shockBp=30.0, days=180, shape="step",
               waypoints=[{"day": 60, "bp": 10.0}])
    # 목표 0 + 스프레드 → 끝값 스케일이 정의되지 않는다
    assert err(shockBp=0.0, spread10yBp=20.0, days=180,
               waypoints=[{"day": 60, "bp": 60.0}])
    # 목표 0 인데 경유점도 없다 = 아무 데도 안 가는 경로
    assert err(shockBp=0.0, days=180)
    # 앵커 환산 상쇄 (10Y 목표 20 · 10Y 스프레드 20 ⇒ 3Y 환산 0)
    assert err(anchorTenor="10Y", shockBp=20.0, spread10yBp=20.0, days=180)
    # 멀쩡한 것은 통과한다
    assert err(case="bear", shockBp=100.0, days=180) is None
    assert err(shockBp=20.0, days=180,
               waypoints=[{"day": 60, "bp": 60.0}, {"day": 121, "bp": 20.0}]) is None


def test_demo_inputs_are_not_presets_and_actually_reverse():
    """「demo inputs」는 **프리셋이 아니다** [OWNER 2026-12-03 항목 3·5].

    섞어 두면 다음 사람이 「되돌림도 Rateslab 의 시나리오」로 읽는다. 그리고
    둘은 실제로 **되돌아와야** 한다 — 되돌아오지 않는 「반전」은 이름이 거짓이다.
    """
    assert len(ondemand.DEMO_INPUTS) == 2
    for name, inp in ondemand.DEMO_INPUTS:
        i = ondemand.normalize(inp)
        assert i["case"] == "custom", "{}: 프리셋 열쇠를 쓰고 있어요".format(name)
        assert i["case"] not in ondemand.CASE_BP
        assert ondemand.prerun_error(i, BASE.isoformat()) is None
        p = _path_for(inp)
        bps = [p.bond_bp_at(3.0, k) for k in range(len(p.steps))]
        peak = max(bps, key=abs)
        assert abs(peak) > abs(bps[-1]) * 1.5, \
            "{}: 꼭대기 {:.1f}bp 가 끝값 {:.1f}bp 를 안 되돌려요".format(
                name, peak, bps[-1])
        # 단조가 아니다 — 그게 이 입력이 존재하는 까닭이다
        d = [bps[k] - bps[k - 1] for k in range(1, len(bps))]
        assert any(x > 1e-9 for x in d) and any(x < -1e-9 for x in d), \
            "{}: 경로가 단조예요 — 되돌림이 아니에요".format(name)
    # 그리고 프리셋 넷은 **건드리지 않았다**
    assert [(k, bp) for k, _l, bp in shock.CASES] == [
        ("base", 30.0), ("bull", -50.0), ("bear", 100.0), ("crisis", 250.0)]


def test_combo_key_matches_the_payload_spelling():
    """조합 열쇠가 적재물의 글자 그대로다(`A|stop`) — 면이 그걸로 줄을 찾는다."""
    for m in ("A", "C"):
        for s in ("stop", "nostop"):
            i = ondemand.normalize({"case": "base", "shockBp": 30.0,
                                    "method": m, "stop": s})
            assert ondemand.combo_key(i) == "{}|{}".format(m, s)


def test_progress_reports_elapsed_not_a_made_up_ratio():
    """진행 표기에 **비율이 없다** — 단계 글자와 경과 밀리초뿐이다.

    단계 길이가 입력마다 몇 배로 달라져서(다리가 캐시에 있으면 그 단계가 0초다)
    비율을 적으면 그것이 거짓말을 한다.
    """
    p = ondemand.progress()
    assert set(p) == {"step", "label", "elapsedMs", "hash", "done", "steps"}
    assert all(not k.lower().startswith(("pct", "percent", "ratio")) for k in p)
    assert p["done"] is True and p["step"] is None
    ondemand._mark("signal-mr", "deadbeef")
    q = ondemand.progress()
    assert q["done"] is False and q["label"] == ondemand.STEPS["signal-mr"]
    assert q["elapsedMs"] >= 0
    ondemand._mark(None)
    assert ondemand.progress()["done"] is True


def test_shock_copy_uses_the_minus_sign_not_an_ascii_hyphen():
    """음수 기호는 **U+2212** 다 — 읽는 자리에서 세탁하지 않게 뿌리에서 고쳤다.

    [W-P1 인계 2026-12-03 D8] `src/pm/trading/data.ts` 가 `shock` 칸의 ASCII
    하이픈을 바꿔 끼우고 있었다. 글자를 만드는 곳이 하나여야 한다.
    """
    for _k, lab, bp in shock.CASES:
        line = shock.shock_copy("", lab, bp)
        assert "-" not in line.replace("2026-", "").replace("-12-", ""), line
        if bp < 0:
            assert "−" in line, line
    rev = shock.path_copy(20.0, [{"day": 0, "bp": 0.0}, {"day": 60, "bp": -60.0},
                                 {"day": 180, "bp": 20.0}])
    assert "−60bp" in rev and "-60bp" not in rev, rev


def test_explicit_path_is_always_submitted():
    """어떤 런도 `shockType:'ramp'` 하나에 기대지 않는다 [OWNER 판정 2].

    경유점이 없어도 달력일 램프를 **점으로** 적어 보낸다. `step` 만 빈 목록이고,
    그건 경로가 없는 모양이라서다(엔진의 분기 ③이 그 자리를 진다).
    """
    for case, bp in (("base", 30.0), ("bull", -50.0), ("bear", 100.0), ("crisis", 250.0)):
        i = ondemand.normalize({"case": case, "shockBp": bp})
        cp = ondemand.build_custom_path(i)
        assert cp == [{"day": 0, "bp": 0.0}, {"day": 180, "bp": bp}]
        # 그리고 그 점들이 달력일 램프 그대로다 — `lerpDefaultBp` 의 그 정의
        p = _path_for({"case": case, "shockBp": bp})
        for i2, (_d, cal, _f) in enumerate(p.steps):
            assert abs(p.bond_bp_at(3.0, i2) - bp * cal / 180.0) < 1e-9
    i = ondemand.normalize({"case": "base", "shockBp": 30.0, "shape": "step"})
    assert ondemand.build_custom_path(i) == []
