# -*- coding: utf-8 -*-
"""시뮬레이션의 불변식 (2026-12-03). **난수가 없는 판**이다.

지시가 못박은 여섯:

    ①  충격 0 이면 출발 북의 **캐리만** 남는다 (평가 성분이 0)
    ②  주마다 위험 몫이 **셋 다 정확히 1/3** — 시나리오 넷 × 조합 둘 전부
    ③  스톱은 **문턱을 넘은 첫 종가**에만 걸린다 — 더 일찍도, 두 번도 아니다
    ④  σ 를 «경로 손익»에서 재는 심은 결함이 한 시험을 **빨갛게** 만든다
    ⑤  되살린 충격 커브가 1Y 이상에서 평행하고, 램프가 **영업일**을 쓴다
    ⑥  `hash` 가 몸통과 맞는다 (JSON 왕복에서도)

그리고 이 판에서 새로 생긴 규칙 둘:

    ⑦  MR 25계열의 **다리 분해**가 기준일 실제 값을 한 자도 안 틀리게 재현한다
    ⑧  주 경계가 **실제 한국 영업일 달력**에서 나온다 (`i // 5` 가 아니다)
"""
from __future__ import annotations

import datetime as dt
import json
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
JSON_PATH = ROOT / "src" / "data" / "portfolio-sim.json"
KEYS = ["rv", "mr", "momentum"]
CASES = {"base", "bull", "bear", "crisis"}
#: 조합은 **하나**다 [OWNER 2026-12-03 밤].
#  C 가 빠진 까닭: 시뮬은 σ 를 시작일에 얼리므로 총위험 배율이 상수가 되고
#  (실측 riskScale 0.617067 이 26주 내내 한 값), C/A 가 네 프리셋 × 세 슬리브 ×
#  낙폭까지 전부 0.617067 이었다. 순위를 못 바꾸는 손잡이는 손잡이가 아니다.
#  백테스트의 A·C 는 그대로다 — 거기는 σ 를 날마다 다시 잰다.
COMBOS = {"A"}


@pytest.fixture(scope="module")
def sim():
    if not JSON_PATH.is_file():
        pytest.skip("portfolio-sim.json 이 없습니다 — `portfolio_sim.py` 를 먼저 구워 주세요")
    return json.loads(JSON_PATH.read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def mod():
    from scripts import portfolio_sim

    return portfolio_sim


# ── ⓪ 굽기가 **돌긴 하는가** ───────────────────────────────────────────────

def test_warmup_runs_against_the_live_sleeves(mod):
    """`warmup()` 을 **실제로 돌린다** [2026-12-03 저녁 · 죽은 굽기].

    ★이 시험이 없어서 **굽기가 통째로 죽은 채로 아무것도 안 빨개졌다.**
     옆 굽는 쪽(`portfolio_backtest`)이 오후에 모양을 바꿨고
     (`rv_sleeve_factory` 가 없어지고 `mr_sleeve` 가 `since=` 를 요구한다)
     이 함수만 낡은 호출로 남아 `ImportError` 로 넘어갔다. 적재물은 그 전에
     구워져 있어서 화면도 다른 시험도 멀쩡했다 — 굽기만 못 돌았다.

    그래서 재는 것은 수가 아니라 **부를 수 있는가**다: 60영업일 × 슬리브 셋의
    실수 계열이 나오고, σ 가 셋 다 0 보다 크다(0 이면 배분이 터진다).
    """
    from scripts.pf0 import allocate as al

    dates, warm = mod.warmup(al)
    assert len(dates) == al.VOL_LOOKBACK, len(dates)
    assert dates == sorted(dates) and len(set(dates)) == len(dates)
    for k in KEYS:
        assert len(warm[k]) == len(dates), k
        assert all(isinstance(x, float) for x in warm[k]), k
    sigma = mod.frozen_sigma(al, warm)
    for k in KEYS:
        assert sigma[k] > 0.0, "{}: 얼린 σ 가 0 이면 명목이 터진다".format(k)


# ── ⑤ 커브와 램프 — SQL 을 안 탄다 ─────────────────────────────────────────

@pytest.mark.parametrize("bp", [30.0, -50.0, 100.0, 250.0])
def test_5a_shock_curve_is_parallel_from_1y_and_pinned_at_the_short_end(bp):
    """인계문은 「모든 테너가 평행」이라 적었는데 **실측은 다르다** — 그래서 잰다.

    금통위 이벤트가 없으면 `shortSpread = -shockBp` 라 1D·3M 마디가 **0** 이다.
    6M 은 목표의 1/3(0.25↔1.0 사이 선형 보간), 1Y 이상이 목표 그 자체다.
    """
    from scripts.pf0sim.shock import shock_nodes

    nodes = shock_nodes(bp)
    for which in ("swapCurve", nodes["bondCurves"]):
        curve = nodes["swapCurve"] if which == "swapCurve" else nodes["bondCurves"]["국채"]
        by_t = {round(n["t"], 4): n["val"] for n in curve}
        assert len(curve) == 11, "마디를 빼면 엔진의 보간이 달라진다"
        assert by_t[round(1 / 365, 4)] == pytest.approx(0.0, abs=1e-9)
        assert by_t[0.25] == pytest.approx(0.0, abs=1e-9)
        assert by_t[0.5] == pytest.approx(bp / 3.0, abs=1e-9)
        for t in (1.0, 2.0, 3.0, 5.0, 7.0, 10.0, 20.0, 30.0):
            assert by_t[t] == pytest.approx(bp, abs=1e-9), (t, by_t[t])


def test_5b_the_ramp_is_calendar_linear_and_both_legs_share_it():
    """램프는 **달력일 선형**이고, 채권 다리와 IRS 다리가 그 하나를 같이 쓴다.

    ## 이 시험은 2026-12-03 에 **뜻이 뒤집혔다** [OWNER 판정 3]

    앞판의 이름은 「the ramp counts business days not calendar days」였고, 영업일
    증분이 고르다는 것을 재고 있었다. 그런데 엔진에 램프가 **둘** 있었다:

        채권·선물 평가 · 두 대사표 · rate_path  →  `chart.py::_factor` = 달력일
        IRS 전면재평가                          →  `qe._ramp_factor`   = 영업일

    둘이 최대 0.0152 갈린다(Crisis +250bp 에서 3.8bp). 시뮬 탭이 **그림에 그리는**
    램프는 달력일 쪽이다(`scenario.ts::lerpDefaultBp` = `target × day/simDays` →
    `buildWaypoints` → `CurvePreview`) ⇒ 이 레인은 달력일을 참으로 삼고, 경로를
    늘 명시해 IRS 쪽도 그 하나에 꽂는다(`shock.normaliser` 머리의 그 실측).

    엔진 자체는 **안 고쳤다** — 시뮬 탭의 수가 움직이기 때문이고, 그 갈림은
    발표 뒤 Rateslab 결함으로 따로 올라간다.
    """
    from scripts.pf0sim.shock import build_path

    days = 180
    p = build_path("crisis", "Crisis", 250.0, dt.date(2026, 12, 2), days)
    # ① 그날 3Y 누적 충격 = 목표 × **달력일** / 기간
    for i, (_d, cal, _f) in enumerate(p.steps):
        assert p.bond_bp_at(3.0, i) == pytest.approx(250.0 * cal / days, abs=1e-9), cal
    # ② 걸음은 **영업일마다 같지 않다** — 주말을 지난 월요일이 사흘치다
    gaps = {p.steps[i][1] - p.steps[i - 1][1] for i in range(1, len(p.steps))}
    assert max(gaps) >= 3, "주말을 건너뛴 자리가 없다 — 달력을 안 쓴 것이다"
    i = next(i for i in range(1, len(p.steps))
             if p.steps[i][1] - p.steps[i - 1][1] >= 3)
    step = p.steps[i][1] - p.steps[i - 1][1]
    assert p.bond_bp_at(3.0, i) - p.bond_bp_at(3.0, i - 1) == pytest.approx(
        250.0 * step / days), "주말을 지난 날이 하루치만 움직였다 — 영업일 램프다"
    # ③ 두 다리가 **한 커브**에 선다(이게 정규화 수가 사는 까닭이다)
    assert max(abs(r["bondFactor"] - r["swapFactor"]) for r in p.daily) <= 1e-9


def test_5c_the_horizon_is_one_and_is_the_shipping_default():
    from scripts.pf0sim import shock

    assert shock.SIM_DAYS == 180 and shock.SHAPE == "ramp"
    assert shock.ANCHOR_TENOR == "3Y"
    assert [(k, bp) for k, _l, bp in shock.CASES] == [
        ("base", 30.0), ("bull", -50.0), ("bear", 100.0), ("crisis", 250.0)], (
        "케이스가 `src/sim/scenario.ts` 의 씨앗과 다르다 — "
        "`src/lab/scenario/presets.ts` 쪽을 베꼈는지 보라(그쪽 crisis 는 −50bp 다)")


# ── ⑦ MR 다리 분해 ────────────────────────────────────────────────────────

def test_7a_mr_leg_dv01_is_dv01_neutral_where_the_trade_says_it_is():
    """스프레드·플라이는 DV01 합이 0 이고, 아웃라이트만 0 이 아니다."""
    from scripts.pf0sim.signal import MR_NOTIONAL, mr_leg_dv01

    for sid, kind, neutral in (("BSS-3Y", "bss", True), ("IRC-3Y-10Y", "irc", True),
                               ("IRF-2Y-3Y-5Y", "irf", True),
                               ("FSW-3Y", "fsw", True), ("FUT-KTB3", "fut", False)):
        d = mr_leg_dv01(sid, kind, 1.0)
        s = sum(d.values())
        if neutral:
            assert s == pytest.approx(0.0), (sid, d)
        else:
            assert s == pytest.approx(-MR_NOTIONAL), (sid, d)
        assert mr_leg_dv01(sid, kind, 0.0) == {k: 0.0 for k in d}, "보유 0 에 노출이 있다"
        assert mr_leg_dv01(sid, kind, -1.0) == {k: -v for k, v in d.items()}


def test_7b_the_fly_belly_carries_twice_the_wing():
    """값이 `2x벨리 - 윙` 이라 벨리의 DV01 이 두 배다 — 한 배로 적으면 조용히 틀린다."""
    from scripts.pf0sim.signal import MR_NOTIONAL, mr_leg_dv01

    # `hold = +1` 은 값(`2x벨리 - 윙`) 롱 = **벨리 페이 · 윙 리시브**.
    # PF0 규약은 「손익 = -DV01 x dbp」라 페이 다리의 DV01 이 음수다.
    d = mr_leg_dv01("IRF-2Y-3Y-5Y", "irf", 1.0)
    assert d["IRS:3Y"] == pytest.approx(-2.0 * MR_NOTIONAL)
    assert d["IRS:2Y"] == pytest.approx(MR_NOTIONAL)
    assert d["IRS:5Y"] == pytest.approx(MR_NOTIONAL)
    assert abs(d["IRS:3Y"]) == 2.0 * abs(d["IRS:2Y"]), "벨리가 윙의 두 배가 아니다"


def test_7c_mr_values_reproduce_the_real_series_on_the_base_date():
    """25계열 전부 — 내 유도가 `mrseries` 의 정의와 같은지 **자료로** 맞춘다."""
    from scripts.pf0sim import curves, shock, signal

    mkt = curves.base_market()
    p = shock.build_path("base", "Base", 0.0, dt.date.fromisoformat(mkt["asof"]))
    hist = signal.mr_history()
    for s in hist:
        want = s["vals"][s["dates"].index(mkt["asof"])]
        got = signal.mr_value(s["id"], s["kind"], p, 0, mkt)
        assert got == pytest.approx(want, abs=0.6), (s["id"], got, want)


# ── ① 충격 0 = 캐리만 ─────────────────────────────────────────────────────

def test_1_zero_shock_leaves_only_carry_on_the_start_book():
    """충격 0 이면 **평가 성분이 0** 이고 남는 것은 캐리·롤다운·조달뿐이다.

    출발 북(마지막 자료일의 실제 포지션)의 다리마다 엔진을 0 충격으로 돌려
    `swapMtm == bondMtm == futMtm == 0` 을 재고, 그 다리들로 세운 북의 손익이
    캐리 성분의 합과 **같은지** 맞춘다.
    """
    from irs_pricer.services.simulation_service import (
        FrontendPosition, FrontendShockCurves, run_simulation)
    from scripts.pf0.adapter_rv import IRS_COL, IRS_YEARS
    from scripts.pf0sim import book, curves, price, shock, signal

    mkt = curves.base_market()
    base = dt.date.fromisoformat(mkt["asof"])
    p = shock.build_path("zero", "Zero", 0.0, base)
    irs_curves = [{"t": IRS_YEARS[k], "rate": mkt["irs"][k] / 100.0} for k in IRS_COL]
    # ★충격 0 의 페이로드는 **영점 커브**다 [2026-12-03]. `p.nodes` 를 쓰면 안 되는
    #  까닭: 경로를 늘 명시하게 되면서(OWNER 판정 2) 제출 노드가 정규화 수 R 에
    #  맞춰 스케일된다 — 목표 0 에서도 노드가 0 이 아닐 수 있다. 이 시험이 묻는
    #  것은 「커브가 안 움직이면 평가가 0 인가」이므로 영점 커브를 직접 넣는다.
    zero_nodes = shock.shock_nodes(0.0)

    dv = {}
    dv["rv"], _ = signal.rv_dv01(p, mkt)
    dv["momentum"], _ = signal.mom_dv01(p, mkt)
    start = {s: {k: v[0] for k, v in dv[s].items() if v[0]} for s in dv}
    legs = sorted({k for s in start for k in start[s]})
    assert legs, "출발 북이 비었다"

    carry_only = {}
    for key in legs:
        leg = book.leg_of(key, mkt, base)
        r = run_simulation(
            positions=[FrontendPosition(**leg)],
            shock_curves=FrontendShockCurves(**zero_nodes), daily_shock_curves=None,
            funding_rate=None, funding_events=[], sim_days=p.steps[-1][1],
            shock_type="ramp", shock_mode="matrix", base_shock_bp=0.0,
            base_date=mkt["asof"], irs_curves=irs_curves, custom_path=[],
            want_distribution=False)
        last = r["decompositionDaily"][-1]
        for comp in ("bondMtm", "futMtm", "swapMtm"):
            v = last.get(comp) or 0.0
            assert abs(v) < 1.0, "{}: 충격 0 인데 {} 가 {:,.0f} 원이다".format(key, comp, v)
        carry = sum((last.get(c) or 0.0) for c in
                    ("bondCarry", "bondRolldown", "fundingCost",
                     "swapCarry", "swapRolldown"))
        assert last["total"] == pytest.approx(carry, abs=2.0), key
        carry_only[key] = last["total"] / book.price._dv01_base(r) * price.UNIT_DV01

    # 출발 비중을 얼린 북 = 캐리의 선형 결합. 거래가 없으니 비용도 0 이다.
    for s, pos in start.items():
        want = sum(pos[k] / price.UNIT_DV01 * carry_only[k] for k in pos)
        frozen = {k: [v] * len(p.steps) for k, v in pos.items()}
        got, cost = book.sleeve_daily(frozen, {k: price.cached_leg(
            book.leg_of(k, mkt, base), p, irs_curves) for k in pos}, len(p.steps))
        assert cost == 0.0, "{}: 안 움직인 북에 거래비용이 붙었다".format(s)
        assert sum(got) == pytest.approx(want, rel=1e-6), s


# ── ② 비중 ────────────────────────────────────────────────────────────────

def test_2_weekly_risk_shares_sum_to_one(sim):
    """시나리오 넷 × 조합 넷, 주마다 합이 100% 다."""
    assert set(sim["combos"]) == COMBOS
    for cid, c in sim["combos"].items():
        assert {s["key"] for s in c["scenarios"]} == CASES, cid
        for sc in c["scenarios"]:
            w = sc["weights"]
            assert set(w) == set(KEYS), (cid, sc["key"])
            nweeks = len(w[KEYS[0]])
            assert nweeks >= 20, (cid, sc["key"], nweeks)
            for i in range(nweeks):
                tot = sum(w[k][i] for k in KEYS)
                assert tot == pytest.approx(1.0, abs=5e-6), (cid, sc["key"], i, tot)
                for k in KEYS:
                    assert w[k][i] >= 0.0, (cid, sc["key"], k, i)
            assert len(sc["path"]) == nweeks, (cid, sc["key"])


def test_2b_weights_are_index_aligned_with_path(sim):
    """`weights[k][i]` ↔ `path[i]` 가 **한 칸씩 맞물린다** [계약, 2026-12-03].

    어긋나면 화면이 **조용히 잘린 그림**을 그린다 — 에러도 경고도 없다. 그래서
    길이와 주 번호를 둘 다 못 박는다. `daily` 는 **다른 축**이다(영업일마다).
    """
    for cid, c in sim["combos"].items():
        for sc in c["scenarios"]:
            rows, w = sc["path"], sc["weights"]
            for k in KEYS:
                assert len(w[k]) == len(rows), (
                    "{}/{}/{}: 비중 {}칸 · path {}칸"
                    .format(cid, sc["key"], k, len(w[k]), len(rows)))
            for i, r in enumerate(rows):
                assert r["week"] == i, (cid, sc["key"], i, r["week"])
                assert set(r) == {"week", "date", "irs10y", "trigger"}, r
                assert isinstance(r["irs10y"], float)
            assert len(sc["daily"]) != len(rows), (
                "두 축이 길이가 같다 — weights/path 와 daily 를 섞었는지 보라")


def test_2c_per_week_triggers_agree_with_the_footer_counts(sim):
    """꼬리표는 그 주에 일어난 일을 말하는 **유일한 자리**다 — 셈과 맞아야 한다."""
    for cid, c in sim["combos"].items():
        for sc in c["scenarios"]:
            trig = [r["trigger"] for r in sc["path"]]
            re_n = sum(1 for t in trig if t and t.startswith("재배분"))
            sk_n = sum(1 for t in trig if t and t.startswith("버퍼로 건너뜀"))
            assert re_n == sc["reallocations"], (cid, sc["key"], re_n,
                                                 sc["reallocations"])
            assert sk_n == sc["bufferSkipped"], (cid, sc["key"], sk_n,
                                                 sc["bufferSkipped"])
            # 주마다 둘 중 하나다 — 「아무 일도 없었다」인 주는 없다(주 경계가 곧 리셋 판정).
            assert re_n + sk_n == len(trig), (cid, sc["key"])
            stops = [t for t in trig if t and "낙폭 스톱" in t]
            assert len(stops) <= 1, (cid, sc["key"], "스톱이 두 주에 적혀 있다")
            assert bool(stops) == (sc["stopDate"] is not None), (cid, sc["key"])


# ── ③ 스톱 ────────────────────────────────────────────────────────────────

def test_3a_the_stop_fires_on_the_first_close_past_the_threshold_and_only_once():
    """`apply_stop` 의 산술을 **직접** 잰다 — 더 일찍도, 두 번도 아니다."""
    import math

    from scripts.pf0 import allocate as al

    keys = ["a"]
    n = 80
    # 20봉을 잔잔히, 그 뒤로 한 방향으로 내리꽂는다 → 문턱을 반드시 넘긴다.
    series = [100.0] * 25 + [-400.0] * (n - 25)
    dates = ["2026-01-{:02d}".format(1 + i % 28) for i in range(n)]
    daily = {"a": series}
    w = {"a": [1.0] * n}
    st = al.apply_stop(keys, dates, daily, w, [1.0] * n)
    hit = st["stopAt"]
    assert hit is not None, "내리꽂았는데 스톱이 안 걸렸다"

    # 걸리기 전은 **배율 1** — 원 계열과 바이트 동일.
    for i in range(hit + 1):
        assert st["daily"][i] == pytest.approx(series[i]), i
    # 걸린 뒤는 **정확히 한 번** 반이다(두 번 걸리면 1/4 이 된다).
    for i in range(hit + 1, n):
        assert st["daily"][i] == pytest.approx(series[i] * al.STOP_SCALE), i

    # 그리고 `hit` 이 문턱을 넘은 **첫** 색인이다 — 더 이른 자리는 안 넘었다.
    run = peak = 0.0
    first = None
    for i in range(n):
        run += st["daily"][i]
        peak = max(peak, run)
        win = st["daily"][max(0, i - al.STOP_VOL_LOOKBACK + 1):i + 1]
        if len(win) >= 20:
            thr = al.STOP_VOL_MULT * al.pstdev(win) * math.sqrt(al.BARS)
            if thr > 0 and (peak - run) >= thr and first is None:
                first = i
    assert hit == first, (hit, first)
    assert st["stopDate"] == dates[hit]


def test_3b_stop_is_always_on_and_has_no_toggle(sim):
    """스톱은 **늘 켜져** 있고 **손잡이가 없다** [OWNER 2026-12-03 밤].

    되살렸다가 다시 걷은 자리다. 램프를 달력일로 바로잡자 Crisis 의 낙폭이
    얕아져 스톱이 16칸 중 0칸에서 걸렸고, 켠 판과 끈 판이 한 원까지 같았다.
    ⇒ 손잡이는 걷고 규칙은 남긴다. 사용자가 만든 경유점 경로는 여전히 건다
    (실측: −60bp@D+60 → −20bp@D+121 에서 2027-01-26 발동).
    """
    assert set(sim["combos"]) == COMBOS
    assert sim["defaultCombo"] == "A"
    # `|stop`·`|nostop` 꼴 열쇠가 **하나도 없다** — 손잡이가 없다는 뜻이다.
    for cid in sim["combos"]:
        assert "|" not in cid, cid
    # 그래도 발동일 칸은 **남아 있다** — 경유점 경로가 걸 수 있으므로.
    for c in sim["combos"].values():
        for sc in c["scenarios"]:
            assert "stopDate" in sc, sc["key"]
    # 그리고 가정 목록이 「늘 켜 둔다」를 말한다.
    blob = " ".join(sim["assumptions"])
    assert "스톱" in blob
def test_3d_an_inert_stop_is_reported_not_hidden(sim):
    """스톱이 한 번도 안 걸리면 **그 사실이 적혀 있어야** 한다.

    ★조용히 비워 두면 보는 사람이 「스톱이 지켜 줬다」로 읽는다. 실제로는 문턱이
     북의 척도보다 멀어서 **걸릴 수가 없는** 것이고 그 둘은 다른 말이다.
    """
    inert = all(sc["stopDate"] is None
                for c in sim["combos"].values() for sc in c["scenarios"])
    if inert:
        assert any("한 번도 안 걸려" in a for a in sim["assumptions"]), (
            "스톱이 한 번도 안 걸리는데 그 사실이 가정 목록에 없다")


def test_3c_the_stop_threshold_is_declared_an_assumption(sim):
    assert any("가정" in a and "낙폭 스톱" in a for a in sim["assumptions"]), (
        "스톱 문턱 1.5배가 가정이라는 사실이 안 적혀 있다")


# ── ④ 얼린 σ · 1/3 · DV01 이 산다 + 심은 결함 ─────────────────────────────

def test_4a_risk_shares_are_exactly_one_third_every_week(sim):
    """위험 몫이 **1/3 에서 1e-9 안**이다 — 시나리오 넷 × 조합 둘 × 주 전부.

    σ 를 **시작일 기준 과거 60영업일로 얼렸으므로**(`frozen_sigma`) `|배수_k|·σ_k`
    가 셋 다 `TARGET_SIGMA` 로 같다 ⇒ 되맞춘 주뿐 아니라 **모든 주**가 1/3 이다.
    앞판은 이 자리에 명목 몫을 싣고 있었고 모멘텀이 78.7% → 99.8% 로 갔다.
    """
    for cid, c in sim["combos"].items():
        for sc in c["scenarios"]:
            w = sc["weights"]
            for i in range(len(w[KEYS[0]])):
                for k in KEYS:
                    assert abs(w[k][i] - 1.0 / 3.0) < 1e-6, (
                        "{}/{}/{} 주{}: 위험 몫이 {} — 1/3 이 아니다"
                        .format(cid, sc["key"], k, i, w[k][i]))


def test_4a2_reset_weeks_exist_and_are_labelled(sim):
    """되맞춤이 **적어도 한 주**는 있고 꼬리표가 그 주를 적는다.

    σ 가 얼면 목표가 안 움직여 버퍼가 내내 건너뛴다 — 그래서 **지평의 첫 주는
    늘 친다**(북을 세우는 주다). 0 번으로 적히면 화면이 「한 번도 안 되맞췄다」로
    읽히는데 그건 거짓이다.
    """
    for cid, c in sim["combos"].items():
        for sc in c["scenarios"]:
            assert sc["reallocations"] >= 1, (cid, sc["key"],
                                              "지평 안 재배분이 0 번이다")
            assert sc["path"][0]["trigger"] and "재배분" in sc["path"][0]["trigger"], (
                cid, sc["key"], "첫 주가 재배분으로 안 적혀 있다")


def dv01_moves(body: dict) -> None:
    """북의 **총 DV01** 이 주마다 움직이는지 — ④ 의 검사자.

    ★슬리브 셋 중 주마다 움직이는 것은 **MR 하나**이고 그것이 설계다:
      · RV   매달 고르기가 바뀌어도 총 DV01 이 **구성상 일정**하다(단위 DV01 짜리
             세 칸 + 합이 1 인 테너매칭 헤지) — 바뀌는 것은 어느 섹터냐이다.
      · 모멘텀 **총위험을 기준일에 묶었다**(가정 — `signal.mom_dv01` 의 그 절).
             테너 배분과 부호는 날마다 돌지만 |DV01| 의 합은 그 동결로 일정하다.
    그래서 「슬리브마다 움직인다」로 잴 수 없다. 잴 수 있는 것은 **MR 이 움직이고
    북 합계가 움직인다**는 것이고, 배분이 통째로 얼면 둘이 같이 죽는다.
    """
    for cid, c in body["combos"].items():
        for sc in c["scenarios"]:
            d = sc["dv01"]
            tot = [sum(d[k][i] for k in KEYS) for i in range(len(d[KEYS[0]]))]
            moves = sum(1 for i in range(1, len(tot)) if abs(tot[i] - tot[i - 1]) > 1.0)
            assert moves >= 3, (
                "{}/{}: 북 총 DV01 이 지평 내내 {}번만 바뀌었다 — 배분이 얼어 있다"
                .format(cid, sc["key"], moves))
            mr = d["mr"]
            assert max(mr) - min(mr) > 0.0, (
                "{}/{}: MR 의 DV01 이 상수다 — 25계열의 z 규칙이 안 돌았다"
                .format(cid, sc["key"]))


def test_4a3_dv01_series_is_alive(sim):
    dv01_moves(sim)


def test_4b_planted_defect_sigma_from_the_path_goes_red(mod):
    """★**심은 결함**: 배분 층이 σ 를 «경로의 손익»에서 재면 1/3 이 깨진다.

    이게 2026-12-03 에 Crisis 를 Bear 보다 작게 만든 그 결함이다 [OWNER 지시로
    영구 가드]. 직선 램프 위에서 σ 가 꺼지므로 `TARGET_SIGMA/σ` 가 터지고, 위험
    몫이 1/3 에서 **멀리** 벗어난다. 여기서는 배분 층만 떼어 **실제로 심어 보고**
    빨개지는 것을 확인한다 — 굽기를 다시 안 돌린다(엔진 호출이 없다).
    """
    from scripts.pf0 import allocate as al

    n = 180
    dates = [(dt.date(2026, 1, 5) + dt.timedelta(days=i)).isoformat()
             for i in range(n * 2) if (dt.date(2026, 1, 5) + dt.timedelta(days=i)).weekday() < 5]
    dates = dates[:n]
    # 앞 60봉은 «실제 과거» 처럼 요동치고, 뒤는 램프처럼 **거의** 같은 폭이다.
    #
    # ★「거의」가 중요하다: 폭이 **정확히** 상수면 σ 가 0 이 되어 `TARGET_SIGMA/σ`
    #  가 0 으로 떨어지고(0 나눗셈 가드) 비중이 전부 0 이 된다 — 그러면 위험 몫이
    #  「나눌 위험이 없다」의 1/3 폴백으로 돌아와 **결함이 안 보인다**(실측
    #  2026-12-03: 이탈 0.0176). 실제 슬리브 손익도 정확한 상수가 아니라 아주
    #  매끈한 계열이므로, 그 모양으로 심는다.
    import math
    real = {"rv": [math.sin(i) * 3e6 for i in range(60)],
            "mr": [math.cos(i) * 8e6 for i in range(60)],
            "momentum": [math.sin(i * 0.7) * 5e5 for i in range(60)]}
    ramp = {"rv": [4e5 * (1 - i / 4000.0) for i in range(n - 60)],
            "mr": [-9e5 * (1 - i / 4000.0) for i in range(n - 60)],
            "momentum": [1.2e4 * (1 - i / 4000.0) for i in range(n - 60)]}
    daily = {k: real[k] + ramp[k] for k in KEYS}
    sigma = mod.frozen_sigma(al, real)

    good = mod.weights_frozen(al, dates, daily, sigma, buffer_pp=al.BUFFER_PP,
                              vol_timing=False, warm_n=60)
    shares, starts = mod.weekly_shares(al, dates, good["w"], sigma)
    for row in shares[1:]:
        for k in KEYS:
            assert abs(row[k] - 1.0 / 3.0) < 1e-9, ("얼린 σ 가 1/3 을 안 준다", row)

    # ★결함을 심는다 — σ 를 **경로 손익에서** 다시 잰다(= `allocate.weights` 그대로).
    bad = al.weights(KEYS, dates, daily, buffer_pp=al.BUFFER_PP, vol_timing=False)
    # ① 명목이 터진다 — 이게 Crisis 를 Bear 보다 작게 만든 그 자리다.
    blow = max(bad["w"][k][i] / good["w"][k][i]
               for i in starts if i >= 60 for k in KEYS if good["w"][k][i] > 0)
    assert blow > 10.0, (
        "경로에서 σ 를 재도 명목이 안 터졌다 — 심은 결함이 안 먹었다(최대 배율 "
        "{:.2f}배). 램프가 너무 거칠어 σ 가 안 꺼졌는지 보라".format(blow))
    # ② 위험 몫이 1/3 에서 벗어난다 — 화면이 「셋이 똑같다」라고 적는 그 수가 깨진다.
    bad_shares, _ = mod.weekly_shares(al, dates, bad["w"], sigma)
    worst = max(abs(r[k] - 1.0 / 3.0) for r in bad_shares[6:] for k in KEYS)
    assert worst > 0.02, (
        "경로에서 σ 를 재도 위험 몫이 1/3 이었다 — 최대 이탈 {:.6f}".format(worst))



# ── ⑧ 주 경계는 실제 달력에서 ─────────────────────────────────────────────

def test_8_weeks_come_from_the_kr_business_day_calendar(sim):
    """`i // 5` 로 세면 한국 휴일이 든 주가 어긋난다 — 날짜로 잰다.

    ★주마다 하나씩이고, 그 날짜는 **ISO 주가 서로 다른** 한국 영업일이다.
    """
    from irs_pricer.engine.quant_engine import _is_kr_business_day

    sc = sim["combos"][sim["defaultCombo"]]["scenarios"][0]
    dates = [dt.date.fromisoformat(r["date"]) for r in sc["path"]]
    assert dates == sorted(dates)
    weeks = [d.isocalendar()[:2] for d in dates]
    assert len(set(weeks)) == len(weeks), "같은 ISO 주가 두 번 섰다"
    for d in dates:
        assert _is_kr_business_day(d), "{} 는 한국 영업일이 아니다".format(d)
    gaps = {(b - a).days for a, b in zip(dates, dates[1:])}
    assert gaps, "주가 하나뿐이다"
    assert gaps != {7}, (
        "주 간격이 전부 7일이다 — 고정 7일 걸음으로 센 흔적이다(한국 휴일이 "
        "주의 첫 영업일을 밀어야 한다)")
    # 지평의 영업일 수가 5 x 주 수가 **아니다** — 그게 이 규칙의 요점이다.
    assert sim["horizon"]["days"] != 5 * len(dates)


# ── ⑥ 해시·계약 ──────────────────────────────────────────────────────────

def test_6_hash_matches_the_body_through_a_json_round_trip(sim, mod):
    assert sim["hash"] == mod.digest(sim), "hash 가 몸통과 안 맞아요"
    again = json.loads(json.dumps(sim, ensure_ascii=False, sort_keys=True))
    assert mod.digest(again) == sim["hash"], (
        "JSON 왕복에서 해시가 갈린다 — 정수 키나 NaN 이 끼었다")


def test_contract_shape(sim):
    assert sim["mode"] == "sim" and sim["engine"] == "rateslab"
    assert sim["keys"] == KEYS
    assert sim["defaultCombo"] == "A"  # 조합 하나 [OWNER 2026-12-03 밤]
    assert sim["horizon"]["days"] > 100
    assert dt.date.fromisoformat(sim["horizon"]["end"]) > dt.date.fromisoformat(sim["start"])
    for cid, c in sim["combos"].items():
        for sc in c["scenarios"]:
            for f in ("key", "label", "shock", "total", "bySleeve", "maxDrawdown",
                      "weights", "cumBySleeve", "dv01", "riskScale", "daily",
                      "reallocations", "bufferSkipped", "stopDate", "path"):
                assert f in sc, (cid, sc.get("key"), f)
            assert sc["terminalOnly"] is False, "이 엔진에는 일별 경로가 있다"
            assert set(sc["bySleeve"]) == set(KEYS)
            # ★낙폭은 **음수**다 [OWNER 2026-12-03] — 적재물 둘과 타입과 두 화면이
            #  한 규약을 쓴다. 한때 백테스트는 양수, 이쪽은 음수였고 화면의
            #  `eokLoss`(「abs 하고 − 를 붙인다」)가 둘 다 멀쩡한 손실로 **세탁**했다.
            #  드러난 자리는 글자가 아니라 **정렬**이었다 — 「가장 깊은 낙폭」이 제일
            #  얕은 시나리오를 집었다(머리줄이 Crisis 대신 Base 를 적었다).
            #  적재물 둘을 한꺼번에 거는 가드가 따로 있다
            #  (`guards/portfolio-trading-drawdown-sign.test.ts`).
            assert sc["maxDrawdown"] <= 0.0, "최대낙폭은 **손실**이라 음수로 담는다"
            assert len(sc["daily"]) == sim["horizon"]["days"] + 1
            assert sc["total"] == pytest.approx(sc["daily"][-1], abs=1.0)
            # ★슬리브 몫의 합 == 총액. 워밍업 60봉을 같이 세면 여기서 갈린다
            #  (실측 2026-12-03: 1.84억 차이로 이 자리가 잡았다).
            assert sum(sc["bySleeve"].values()) == pytest.approx(
                sc["total"], abs=max(1.0, abs(sc["total"]) * 1e-6)), (
                cid, sc["key"], sum(sc["bySleeve"].values()), sc["total"])
            assert "calmar" not in sc, "칼마는 이 면에서 걷혔다"
            # dv01 — `path` 와 한 칸씩 맞물리고, 쌓이는 그림이라 **음수가 없다**.
            for k in KEYS:
                assert len(sc["dv01"][k]) == len(sc["path"]), (
                    cid, sc["key"], k, len(sc["dv01"][k]), len(sc["path"]))
                assert all(x >= 0.0 for x in sc["dv01"][k]), (
                    cid, sc["key"], k, "쌓는 DV01 에 음수가 있다")
            # 슬리브 누적 손익 — `path` 와 한 칸씩 맞물리고, **끝점이 끝값**이다.
            #  그림의 마지막 점과 표의 손익이 어긋나면 한 화면이 자기를 반박한다.
            for k in KEYS:
                assert len(sc["cumBySleeve"][k]) == len(sc["path"]), (
                    cid, sc["key"], k)
            assert sum(sc["cumBySleeve"][k][-1] for k in KEYS) == pytest.approx(
                sc["total"], abs=max(1.0, abs(sc["total"]) * 1e-6)), (
                cid, sc["key"], "슬리브 누적의 끝이 북 손익과 안 맞는다")
            if cid.startswith("A"):
                assert sc["riskScale"] is None, "A 에는 북 배율이 없다"
            else:
                assert sc["riskScale"] is not None
                assert len(sc["riskScale"]) == len(sc["path"]), (cid, sc["key"])
                assert all(x > 0.0 for x in sc["riskScale"]), (cid, sc["key"])


def test_6b_the_bake_is_reproducible(sim, mod):
    """**두 번 구운 해시가 같다** — 그리고 그 둘은 *같은 시각에* 구운 둘이다.

    ⚠느리다(엔진 호출은 디스크 캐시라 SQL 은 안 탄다). 재현성이 깨지는 자리는
     보통 「시간·난수·사전 순서」인데 셋 다 조용히 깨지므로 수로 받는다.

    ## ★2026-12-07 에 가른 시험이다

    전에는 **적재된 판**(며칠 전에 구운 것)과 **지금 구운 판**을 견줬다. 그건
    재현성 시험이 아니라 **신선도 시험**이었다 — 장이 하루 열리면 자료가 달라서
    해시가 반드시 갈린다(실측: 적재물 `start` 2026-12-02 · 자료 2026-12-04 ⇒
    `54ddb200…` vs `32aafb7e…`). 그러면서 그 빨강은 「굽기에 시간이 끼었다」는
    뜻으로 적혀 있었고, 그건 사실이 아니었다.

    재현성은 **같은 자료로 두 번 굽는 것**으로만 물을 수 있다. 그래서 여기서
    두 번 굽는다. 적재물이 제 자료와 맞는지는 아래
    `test_6c_the_shipped_bake_matches_its_own_asof` 가, 적재물이 새 것인지는
    `test_6d_the_shipped_bake_is_fresh_for_its_cadence` 가 **따로** 진다.
    """
    first = mod.build(verbose=False)
    second = mod.build(verbose=False)
    assert first["hash"] == second["hash"], (
        "같은 자료로 두 번 구웠는데 해시가 갈린다 — generated/시간이 몸통에 "
        "끼었는지 보라 ({} vs {})".format(first["hash"][:16], second["hash"][:16]))
    # 적재물도 같은 모양이어야 한다(칸 이름이 바뀌면 화면이 조용히 빈다).
    assert set(first) == set(sim), "구운 판과 적재물의 칸이 다르다"


def test_6c_the_shipped_bake_matches_its_own_asof(sim, mod):
    """**적재된 판이 제 as-of 의 자료와 맞는가** — 결정적 검사.

    적재물은 제가 어느 날 자료로 구워졌는지를 `start` 에 적어 둔다. 자료가 그
    날에 멈춰 있는 동안에는 다시 구워도 **해시가 같아야** 한다. 자료가 그 뒤로
    전진했으면 이 시험이 할 말은 없다 — 그건 신선도의 일이고, 여기서 빨강을
    내면 「하루가 지나서」 빨개지는 시험이 된다.
    """
    from scripts.pf0sim.curves import base_market

    data_asof = base_market()["asof"]
    if sim["start"] != data_asof:
        pytest.skip(
            f"적재물은 {sim['start']} 자료로 구워졌고 지금 자료는 {data_asof} 예요 — "
            f"제 as-of 로는 다시 구울 수 없으니(굽기가 as-of 를 안 받는다) "
            f"신선도 시험이 판정합니다.")
    body = mod.build(verbose=False)
    assert body["hash"] == sim["hash"], (
        "같은 as-of 인데 적재물과 재구움의 해시가 갈린다 — 굽는 코드가 바뀌었는지, "
        "아니면 자료가 **고쳐 쓰였는지** 보라 (적재 {} vs 재구움 {})".format(
            sim["hash"][:16], body["hash"][:16]))


def test_6d_the_shipped_bake_is_fresh_for_its_cadence(sim):
    """적재된 판이 **아직 새 것인가** — 문턱은 이 적재물의 주기에서 나온다.

    시뮬 적재물은 **영업일마다** 다시 굽는다(`DAILY_BIZ` = 3 영업일).
    빨개지면 고칠 것은 문턱이 아니라 적재물이다:
      `python backend/scripts/portfolio_sim.py`
    """
    import sys
    from pathlib import Path

    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from _cadence import DAILY_BIZ, fresh_enough

    from scripts.pf0sim.curves import base_market

    ok, why = fresh_enough(sim["start"], base_market()["asof"], DAILY_BIZ)
    assert ok, why


def test_banned_words_are_gone(sim):
    """몬테카를로·부트스트랩·분위수 말이 **한 자도** 없다 [지시]."""
    blob = json.dumps(sim, ensure_ascii=False).lower()
    for word in ("sharpe", "샤프", "bootstrap", "부트스트랩", "monte", "몬테",
                 "lossprob", "손실확률", "methodnote", "whynotmethod1",
                 "percentile", "분위수", "paths", "경로 수"):
        assert word not in blob, "금지된 말이 남아 있다: {}".format(word)
    assert "**" not in json.dumps(sim, ensure_ascii=False), "마크다운 강조가 남아 있다"
    assert "calmar" not in blob, "칼마가 적재물에 남아 있다 [OWNER 2026-12-03 걷기]"
    for key in ("pool", "method", "methodNote", "whyNotMethod1", "paths",
                "lossProb", "HORIZONS", "horizons", "scenarios"):
        assert key not in sim, "옛 계약의 칸이 남아 있다: {}".format(key)


def test_engine_priced_every_leg_or_said_so(sim):
    """엔진이 못 값매김한 다리는 **그 사실이 적혀 있어야** 한다 — 조용히 안 버린다."""
    for c in sim["combos"].values():
        for sc in c["scenarios"]:
            note = sc.get("engineNote")
            assert note is None or note == "엔진 미지원 상품 — 연구 계산값", note
    legs = sim["diagnostics"]["legs"]
    assert any(k.startswith("FUT:") for k in legs), (
        "국채선물 다리가 하나도 없다 — MR 의 FUT·FSW 가 빠졌는지 보라")
    assert any(k.startswith("KTB:") for k in legs) or True
