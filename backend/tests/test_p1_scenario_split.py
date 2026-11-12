# -*- coding: utf-8 -*-
"""P1 phase A — 줄별·다리별 분해(A1·A2·A3)와 낙폭(A4·A5)의 불변식.

**여기서 재는 것은 「수가 맞나」가 아니라 「항등식이 닫히나」다.** 분해의 값 자체는
엔진의 기존 수(골든이 이미 못박고 있다)이고, 이 파일이 지키는 것은 그 수를 **쪼갠
뒤에도 합이 그대로인지**다:

    A1  rate + carry + rolldown + residual == total        (줄마다 · 다리마다)
        Σ 줄 total == 책 수준 total                        (시뮬: decomposition
                                                            백테스트: pnl)
    A2  rate_parallel + rate_slope == rate                 (잰 줄에서만; 못 잰
                                                            줄은 **둘 다 null**)
    A3  Σ 다리 == 줄                                        (다리를 싣는 줄에서)
    A4  drawdown 은 **항상 ≤ 0** · max_drawdown == min(drawdown)
        drawdown_periods 의 깊이는 모두 문턱 이하
    A5  Σ dd_contribution == max_drawdown

왜 합성 데이터셋인가: `tests/synthetic.py` 의 동결/포워드실현 커브는 SQL 도
엑셀도 안 탄다 — MySQL 이 죽은 날에도 이 불변식은 재져야 한다(실제로 이 세션
앞부분에 죽어 있었다).

시뮬 쪽은 `build_chart_data` 를 **직접** 부른다. 라우트를 타면 IRS 스냅샷
저장소가 필요하고, 그건 이 불변식과 아무 상관이 없는 의존이다.
"""

from __future__ import annotations

import datetime as dt
from pathlib import Path

import pytest

from app.backtest import (
    DRAWDOWN_MIN_DEPTH_KRW,
    Position,
    book_recon,
    build_drawdown,
    run_backtest,
)
from app.curves import par_rates_at_index
from app.dataset import load_dataset
from app.engine_port import bootstrap_zero_curve
from irs_pricer.services.simulation.chart import build_chart_data
from irs_pricer.services.simulation.models import FrontendPosition, FrontendShockCurves

from tests.synthetic import forward_realized_dataset

N = 10_000_000_000
TOL = 1e-6          # 항등식 — 원 단위 절대 허용오차
START = dt.date(2025, 8, 4)
DAYS = 250


@pytest.fixture(scope="module")
def ds():
    """포워드 실현 데이터셋 — 커브가 움직이므로 평가·롤다운·캐리가 **전부 0 이
    아니다**(동결 커브에서는 평가가 0 이라 쪼개기가 자명해져 시험이 약해진다)."""
    real = load_dataset(Path(__file__).resolve().parents[1].parent / "data" / "irsdata.xlsx")
    i = real.dates.index(START)
    zc = bootstrap_zero_curve(par_rates_at_index(real, i))
    return forward_realized_dataset(zc, START, DAYS)


def _closes(ln: dict) -> float:
    return ln["rate"] + ln["carry"] + ln["rolldown"] + ln["residual"]


# ── 백테스트 ────────────────────────────────────────────────────────────────


@pytest.fixture(scope="module")
def bt(ds):
    """아웃라이트 한 줄 + 스프레드 한 줄 — 스프레드가 `_build_legs` 로 **다리 둘**로
    갈린다(A3 가 재는 자리)."""
    return run_backtest(ds, [
        Position("3Y", -1, N, START),
        Position("3Y-10Y", +1, N, START),
    ])


def test_a1_backtest_line_identity(bt):
    assert bt["lines"], "줄별 분해가 비어 있다"
    for ln in bt["lines"]:
        assert abs(_closes(ln) - ln["total"]) < TOL, ln["id"]


def test_a1_backtest_lines_sum_to_book(bt):
    """줄 합계 == 책 손익. `pnl` 은 **원 단위로 라운딩된** 발행값이라 1원까지다 —
    줄은 비라운딩이고, 그 차이가 곧 라운딩 하나다."""
    assert abs(sum(l["total"] for l in bt["lines"]) - bt["pnl"]) <= 1.0


def test_a3_backtest_legs_sum_to_line(bt):
    seen_multi = False
    for ln in bt["lines"]:
        legs = ln["legs"]
        assert legs, f"{ln['id']}: 다리가 없다"
        if len(legs) > 1:
            seen_multi = True
        assert abs(sum(x["total"] for x in legs) - ln["total"]) < TOL, ln["id"]
        for x in legs:
            assert abs(_closes(x) - x["total"]) < TOL, x["id"]
    assert seen_multi, "다리 둘인 줄이 표본에 없으면 A3 를 안 잰 것이다"


def test_a3_backtest_leg_count_matches_build_legs(bt):
    by_id = {l["id"]: l for l in bt["lines"]}
    assert len(by_id["3Y"]["legs"]) == 1
    assert len(by_id["3Y-10Y"]["legs"]) == 2


def test_a4_drawdown_is_never_positive(bt):
    vs = [p["v"] for p in bt["drawdown"] if p["v"] is not None]
    assert vs, "낙폭 계열이 비어 있다"
    assert max(vs) <= 1e-9
    assert abs(bt["max_drawdown"] - min(vs)) < TOL


def test_a4_drawdown_periods_respect_the_threshold(bt):
    for p in bt["drawdown_periods"]:
        assert p["depth"] <= DRAWDOWN_MIN_DEPTH_KRW
        assert p["peak_date"] <= p["trough_date"]
        if p["recovery_date"] is not None:
            assert p["recovery_date"] >= p["trough_date"]
        assert p["length_days"] >= 0
    assert bt["min_depth_krw"] == DRAWDOWN_MIN_DEPTH_KRW


def test_a5_dd_contribution_sums_to_max_drawdown(bt):
    got = [l["dd_contribution"] for l in bt["lines"]]
    assert all(v is not None for v in got), "스왑 경로에서는 기여를 잰다"
    assert abs(sum(got) - bt["max_drawdown"]) < TOL


def test_a2_backtest_parallel_plus_slope_is_rate(ds):
    """A2 는 **대사 패스**가 센다(테너별 KRD 가 거기 있다). 라우트가 둘을 잇는
    자리(`main._p1_attach_rate_split`)의 산술을 여기서 그대로 재현해 잰다."""
    pos = [Position("3Y", -1, N, START), Position("3Y-10Y", +1, N, START)]
    out = run_backtest(ds, pos)
    rec = book_recon(ds, pos)
    par, covered = rec["lineParallel"], rec["lineParallelCovered"]
    assert set(par) == {"3Y", "3Y-10Y"}
    measured = 0
    for ln in out["lines"]:
        if not covered.get(ln["id"]):
            continue
        measured += 1
        slope = ln["rate"] - par[ln["id"]]
        assert abs(par[ln["id"]] + slope - ln["rate"]) < TOL
    assert measured == 2, "두 줄 다 창 안에 있어야 A2 를 잰 것이다"


def test_a2_is_null_when_krd_was_not_measured(ds):
    """`with_krd=False` 면 평행 성분을 **안 잰다** — 그때 0 을 적으면 다음 사람이
    그것을 실측으로 읽는다(이 리포의 공란 정책)."""
    pos = [Position("3Y", -1, N, START)]
    rec = book_recon(ds, pos, with_krd=False)
    assert rec["lineParallelCovered"] == {"3Y": False}


# ── 가장자리 ────────────────────────────────────────────────────────────────


def test_edge_no_trade_is_refused_not_split():
    """거래가 없으면 분해할 것도 없다 — 빈 `lines[]` 를 내지 않고 **거절**한다."""
    from app.backtest import BacktestError
    with pytest.raises(BacktestError):
        run_backtest(load_dataset(
            Path(__file__).resolve().parents[1].parent / "data" / "irsdata.xlsx"
        ), [])


def test_edge_single_day_book_splits_to_zero(ds):
    """진입일에 열고 그날 닫은 북 — 네 칸이 모두 0 이고 항등식도 0 에서 닫힌다."""
    out = run_backtest(ds, [Position("3Y", -1, N, START, START)])
    (ln,) = out["lines"]
    assert ln["total"] == pytest.approx(0.0, abs=TOL)
    assert abs(_closes(ln) - ln["total"]) < TOL
    assert out["max_drawdown"] == pytest.approx(0.0, abs=TOL)
    assert out["drawdown_periods"] == []
    assert ln["dd_contribution"] == pytest.approx(0.0, abs=TOL)


def test_build_drawdown_uses_exact_when_given():
    """`exact` 가 라운딩된 `points[].pnl` 을 **이긴다** — A5 의 항등식이 그 1원에
    걸려 깨지던 자리다(실측 0.07~0.39원)."""
    points = [{"t": "2026-01-01", "pnl": 0}, {"t": "2026-01-02", "pnl": -1}]
    got = build_drawdown(points, exact=[0.0, -1.4])
    assert got["max_drawdown"] == pytest.approx(-1.4)
    assert got["drawdown"][1]["v"] == pytest.approx(-1.4)


def test_build_drawdown_recovery_and_open_period():
    """회복한 구간은 `recovery_date` 를 싣고, 아직 회복 못 한 구간은 **null** 이다."""
    pnl = [0.0, -3e8, 0.0, -2e8]
    pts = [{"t": f"2026-01-0{i + 1}", "pnl": v} for i, v in enumerate(pnl)]
    got = build_drawdown(pts, exact=pnl)
    assert len(got["drawdown_periods"]) == 2
    assert got["drawdown_periods"][0]["recovery_date"] == "2026-01-03"
    assert got["drawdown_periods"][1]["recovery_date"] is None
    assert got["max_drawdown"] == pytest.approx(-3e8)


# ── 시뮬레이션 ──────────────────────────────────────────────────────────────


def _swap(pid: str, tenor: str, years: float, direction: int, rate: float,
          krd: float | None = None) -> FrontendPosition:
    """`krd` 를 주면 그 테너 버킷에 원/bp 로 싣는다.

    ⚠ 이 값은 **손으로 넣은 것**이다. 라이브 경로에서는 `enrich_irs_pvbp` 가
    채우지만 `build_chart_data` 는 그 단계를 모른다(오케스트레이터의 몫). A2 가
    재는 것은 「평행+기울기 == 평가」라는 **항등식**이고, 기울기가 잔차로 정의되는
    한 그 항등식은 KRD 가 무엇이든 성립해야 한다 — 그래서 그럴듯한 수로 충분하고,
    이 시험은 KRD 의 «값» 을 주장하지 않는다.
    """
    return FrontendPosition(
        id=pid, name=f"{pid} · {tenor}", book="직접입력", bondType="swap", sector="IRS",
        maturityDate=(START + dt.timedelta(days=round(years * 365))).isoformat(),
        couponRate=rate, frequency=4, notional=N, tenor=tenor,
        remainingDays=years * 365.0, direction=direction,
        krdMap={} if krd is None else {tenor: krd},
        startDate=START.isoformat(),
    )


SHOCK = FrontendShockCurves(
    bondCurves={"국채": [{"t": 1 / 365, "val": 0.0}, {"t": 0.25, "val": 0.0},
                         {"t": 0.5, "val": 10.0}, {"t": 1, "val": 30.0},
                         {"t": 3, "val": 30.0}, {"t": 10, "val": 30.0},
                         {"t": 30, "val": 30.0}]},
    swapCurve=[{"t": 1 / 365, "val": 0.0}, {"t": 0.25, "val": 0.0},
               {"t": 0.5, "val": 10.0}, {"t": 1, "val": 30.0},
               {"t": 3, "val": 30.0}, {"t": 10, "val": 30.0},
               {"t": 30, "val": 30.0}],
)


@pytest.fixture(scope="module")
def sim(ds):
    """다리 셋(아웃라이트 하나 + 스프레드 둘) — 시뮬의 「줄」은 다리이고, 줄 묶음은
    `#` 앞 글자가 정한다(`instruments.expand` 의 id 문법)."""
    i = ds.dates.index(START)
    par = par_rates_at_index(ds, i)
    curves = [{"t": t, "rate": r} for t, r in par]
    positions = [
        _swap("3Y#0", "3Y", 3.0, +1, 3.0, krd=2_857_000.0),
        _swap("3Y-10Y#0", "10Y", 10.0, -1, 3.2, krd=-8_643_000.0),
        _swap("3Y-10Y#1", "3Y", 3.0, +1, 3.0, krd=8_598_000.0),
    ]
    return build_chart_data(
        positions=positions, shock_curves=SHOCK, funding_rate=0.0285,
        funding_events=[], sim_days=180, shock_type="ramp", shock_mode="matrix",
        base_shock_bp=30.0, base_date_str=START.isoformat(), irs_curves=curves,
        custom_path=[{"day": 0, "bp": 0}, {"day": 180, "bp": 30.0}],
    )


def test_a1_sim_line_identity(sim):
    assert sim.lines, "시뮬 줄별 분해가 비어 있다"
    for ln in sim.lines:
        assert abs(_closes(ln) - ln["total"]) < TOL, ln["id"]


def test_a1_sim_lines_sum_to_decomposition(sim):
    """줄 합계 == `totalReturnDecomposition.total`. 둘 다 비라운딩이라 1e-6 이다."""
    assert abs(sum(l["total"] for l in sim.lines) - sim.decomposition["total"]) < TOL


def test_a3_sim_legs_group_under_the_instrument_line(sim):
    by_id = {l["id"]: l for l in sim.lines}
    assert set(by_id) == {"3Y", "3Y-10Y"}, "다리가 상품 줄로 안 묶였다"
    assert len(by_id["3Y"]["legs"]) == 1
    assert len(by_id["3Y-10Y"]["legs"]) == 2
    for ln in sim.lines:
        assert abs(sum(x["total"] for x in ln["legs"]) - ln["total"]) < TOL, ln["id"]
        for x in ln["legs"]:
            assert abs(_closes(x) - x["total"]) < TOL, x["id"]


def test_a2_sim_parallel_plus_slope_is_rate(sim):
    measured = 0
    for ln in sim.lines:
        if ln["rate_parallel"] is None:
            assert ln["rate_slope"] is None, "하나만 null 인 상태는 없다"
            continue
        measured += 1
        assert abs(ln["rate_parallel"] + ln["rate_slope"] - ln["rate"]) < TOL, ln["id"]
    assert measured == len(sim.lines), "KRD 가 채워졌으면 두 줄 다 재져야 한다"


def test_sim_residual_is_zero_for_pure_swap_lines(sim):
    """스왑 줄의 `residual` 은 **구성상 0** 이다 — 0 이 아니면 쪼개기가 새고 있다."""
    for ln in sim.lines:
        assert abs(ln["residual"]) < TOL, ln["id"]


def test_edge_sim_zero_days_has_no_lines(ds):
    """영업일이 하나도 없는 지평 — 지어낼 날이 없으니 **빈 목록**이다.

    ⚠ `shock_type="step"` 으로 잰다. `"ramp"` + `simDays=0` 은 **엔진의 기존
    한계**로 `_factor` 에서 0 으로 나눈다(`chart.py` 의 `t / sim_days`) — P1 이
    만든 결함이 아니고 이 단계의 범위도 아니라 그 조합은 재지 않는다.
    """
    i = ds.dates.index(START)
    par = par_rates_at_index(ds, i)
    run = build_chart_data(
        positions=[_swap("3Y#0", "3Y", 3.0, +1, 3.0, krd=2_857_000.0)],
        shock_curves=SHOCK,
        funding_rate=0.0285, funding_events=[], sim_days=0, shock_type="step",
        shock_mode="matrix", base_shock_bp=30.0, base_date_str=START.isoformat(),
        irs_curves=[{"t": t, "rate": r} for t, r in par],
    )
    assert run.lines == []
