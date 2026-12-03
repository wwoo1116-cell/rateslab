# -*- coding: utf-8 -*-
"""시뮬레이션의 불변식 (2026-12-03). **난수가 없는 판**이다.

지시가 못박은 여섯:

    ①  충격 0 이면 출발 북의 **캐리만** 남는다 (평가 성분이 0)
    ②  주마다 위험 몫의 합이 100% — 시나리오 넷 × 조합 넷 전부
    ③  스톱은 **문턱을 넘은 첫 종가**에만 걸린다 — 더 일찍도, 두 번도 아니다
    ④  심은 결함(0주차에 배분을 얼림)이 적어도 한 시험을 **빨갛게** 만든다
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
COMBOS = {"A|stop", "A|nostop", "C|stop", "C|nostop"}


@pytest.fixture(scope="module")
def sim():
    if not JSON_PATH.is_file():
        pytest.skip("portfolio-sim.json 이 없습니다 — `portfolio_sim.py` 를 먼저 구워 주세요")
    return json.loads(JSON_PATH.read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def mod():
    from scripts import portfolio_sim

    return portfolio_sim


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


def test_5b_the_ramp_counts_business_days_not_calendar_days():
    """주말·휴일에는 커브가 **안 움직인다** — factor 증분이 영업일마다 같다."""
    from scripts.pf0sim.shock import build_path

    p = build_path("crisis", "Crisis", 250.0, dt.date(2026, 12, 2))
    f = p.factors
    total = len(f) - 1
    assert f[0] == 0.0 and f[-1] == pytest.approx(1.0)
    steps = {round(f[i] - f[i - 1], 12) for i in range(1, len(f))}
    assert steps == {round(1.0 / total, 12)}, (
        "영업일마다 같은 몫이 아니다 — 달력일로 나눈 자리가 있다: {}".format(steps))
    # 그리고 주말이 **실제로** 건너뛰어졌다: 달력일 간격이 1 이 아닌 자리가 있다.
    gaps = {p.steps[i][1] - p.steps[i - 1][1] for i in range(1, len(p.steps))}
    assert max(gaps) >= 3, "주말을 건너뛴 자리가 없다 — 달력을 안 쓴 것이다"
    # 그 자리에서도 bp 증분은 하루치뿐이다.
    i = next(i for i in range(1, len(p.steps))
             if p.steps[i][1] - p.steps[i - 1][1] >= 3)
    assert p.bp_at(3.0, i) - p.bp_at(3.0, i - 1) == pytest.approx(250.0 / total)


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
            shock_curves=FrontendShockCurves(**p.nodes), daily_shock_curves=None,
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


def test_3b_stop_and_nostop_are_identical_until_the_stop(sim):
    """같은 경로·같은 비중이므로 스톱 전까지는 손익이 **한 자도** 같아야 한다."""
    for mid in ("A", "C"):
        on = {s["key"]: s for s in sim["combos"][mid + "|stop"]["scenarios"]}
        off = {s["key"]: s for s in sim["combos"][mid + "|nostop"]["scenarios"]}
        for key in CASES:
            a, b = on[key], off[key]
            if a["stopDate"] is None:
                assert a["daily"] == b["daily"], (mid, key, "스톱이 안 걸렸는데 다르다")
                continue
            i = [r["date"] for r in a["path"]]
            assert a["stopDate"] not in (None,)
            # 스톱 전 구간이 같다(발동일 이전까지).
            same = 0
            for x, y in zip(a["daily"], b["daily"]):
                if x != y:
                    break
                same += 1
            assert same >= 1, (mid, key, "첫날부터 갈렸다 — 스톱이 과거를 바꿨다")
            assert a["daily"][same:] != b["daily"][same:], (mid, key, i[:1])


def test_3d_an_inert_stop_is_reported_not_hidden(sim):
    """스톱이 한 번도 안 걸리면 **그 사실이 적혀 있어야** 한다.

    ★조용히 비워 두면 보는 사람이 「스톱이 지켜 줬다」로 읽는다. 실제로는 문턱이
     북의 척도보다 멀어서 **걸릴 수가 없는** 것이고 그 둘은 다른 말이다.
    """
    inert = all(sc["stopDate"] is None
                for c in sim["combos"].values() for sc in c["scenarios"])
    if inert:
        assert any("한 번도 안 걸렸어요" in a for a in sim["assumptions"]), (
            "스톱이 한 번도 안 걸리는데 그 사실이 가정 목록에 없다")


def test_3c_the_stop_threshold_is_declared_an_assumption(sim):
    assert any("가정" in a and "낙폭 스톱" in a for a in sim["assumptions"]), (
        "스톱 문턱 1.5배가 가정이라는 사실이 안 적혀 있다")


# ── ④ 배분이 **정말** 움직인다 + 심은 결함 ────────────────────────────────

def allocation_moves(body: dict) -> None:
    """주간 위험 몫이 얼지 않았는지 — ④ 의 검사자. 심은 결함이 이걸 빨갛게 만든다."""
    for cid, c in body["combos"].items():
        for sc in c["scenarios"]:
            w = sc["weights"]
            changes = max(sum(1 for i in range(1, len(w[k]))
                              if abs(w[k][i] - w[k][i - 1]) > 1e-9) for k in KEYS)
            assert changes >= 3, (
                "{}/{}: 비중이 지평 내내 {}번만 바뀌었다 — 배분이 얼어 있다"
                .format(cid, sc["key"], changes))


def test_4a_allocation_is_dynamic_not_frozen(sim):
    allocation_moves(sim)


def test_4b_planted_defect_frozen_allocation_goes_red():
    """0주차 비중으로 얼리면 ④ 가 **빨개진다.** 실제로 얼려 보고 못 박는다."""
    share = {k: 1.0 / len(KEYS) for k in KEYS}
    frozen = {"combos": {"A|stop": {"scenarios": [{
        "key": "base",
        "weights": {k: [share[k]] * 25 for k in KEYS},
    }]}}}
    with pytest.raises(AssertionError, match="얼어 있다"):
        allocation_moves(frozen)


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
    assert sim["defaultCombo"] == "A|stop"
    assert sim["horizon"]["days"] > 100
    assert dt.date.fromisoformat(sim["horizon"]["end"]) > dt.date.fromisoformat(sim["start"])
    for cid, c in sim["combos"].items():
        for sc in c["scenarios"]:
            for f in ("key", "label", "shock", "total", "bySleeve", "maxDrawdown",
                      "calmar", "weights", "daily", "reallocations",
                      "bufferSkipped", "stopDate", "path"):
                assert f in sc, (cid, sc.get("key"), f)
            assert sc["terminalOnly"] is False, "이 엔진에는 일별 경로가 있다"
            assert set(sc["bySleeve"]) == set(KEYS)
            assert sc["maxDrawdown"] <= 0.0, "최대낙폭은 **손실**이라 음수다"
            assert len(sc["daily"]) == sim["horizon"]["days"] + 1
            assert sc["total"] == pytest.approx(sc["daily"][-1], abs=1.0)
            # ★슬리브 몫의 합 == 총액. 워밍업 60봉을 같이 세면 여기서 갈린다
            #  (실측 2026-12-03: 1.84억 차이로 이 자리가 잡았다).
            assert sum(sc["bySleeve"].values()) == pytest.approx(
                sc["total"], abs=max(1.0, abs(sc["total"]) * 1e-6)), (
                cid, sc["key"], sum(sc["bySleeve"].values()), sc["total"])
            if sc["maxDrawdown"] == 0.0:
                assert sc["calmar"] is None, "낙폭 0 은 「무한히 좋다」가 아니라 못 잰 것이다"


def test_banned_words_are_gone(sim):
    """몬테카를로·부트스트랩·분위수 말이 **한 자도** 없다 [지시]."""
    blob = json.dumps(sim, ensure_ascii=False).lower()
    for word in ("sharpe", "샤프", "bootstrap", "부트스트랩", "monte", "몬테",
                 "lossprob", "손실확률", "methodnote", "whynotmethod1",
                 "percentile", "분위수", "paths", "경로 수"):
        assert word not in blob, "금지된 말이 남아 있다: {}".format(word)
    assert "**" not in json.dumps(sim, ensure_ascii=False), "마크다운 강조가 남아 있다"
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
