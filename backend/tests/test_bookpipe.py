# -*- coding: utf-8 -*-
"""결합 북 파이프라인 시험 — 브리프 §6 「core tests」.

이 시험은 **DB 를 안 본다.** `bookpipe` 가 순수 함수라서 그렇게 할 수 있고,
그래서 자료가 없는 자리에서도 돈다.

재는 것(브리프가 적어 준 목록 그대로):
  한도 산수와 **비대칭 방** · 분위의 **미래 안 봄** · **큰 쪽** 고르기 · 이력 ·
  재배분의 **총합 보존** · RV 20% 천장 · 전략 50% 천장 · 낙폭 절반/복원 ·
  MR 은 **블록으로만** 깎임 · 네팅 비용 ≤ 총비용
"""
from __future__ import annotations

import math
import os
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))

from pf0 import bookpipe as bp  # noqa: E402


# ══════════════════════════════════════════════════════════════════════
# 한도 산수 · 비대칭 방
# ══════════════════════════════════════════════════════════════════════
class TestLimitsAndRoom:
    def test_momentum_room_is_asymmetric(self):
        """브리프 §4: `long = 3,000 − 나머지 순` · `short = 3,000 + 나머지 순`."""
        lim = bp.NET_DV01_LIMIT
        # 나머지가 리시브로 1,000만 들고 있으면 리시브 방은 2,000만, 페이 방은 4,000만
        recv, pay = bp.momentum_room(10_000_000.0)
        assert recv == pytest.approx(lim - 10_000_000.0)
        assert pay == pytest.approx(lim + 10_000_000.0)
        assert pay > recv, "방이 비대칭이어야 한다"

    def test_room_is_symmetric_only_when_others_flat(self):
        recv, pay = bp.momentum_room(0.0)
        assert recv == pay == pytest.approx(bp.NET_DV01_LIMIT)

    def test_room_never_negative(self):
        """나머지가 이미 한도를 넘겼으면 그 쪽 방은 0 이다 — 음수를 돌려주면
        「반대로 걸어라」로 잘못 읽힌다."""
        recv, pay = bp.momentum_room(bp.NET_DV01_LIMIT * 2)
        assert recv == 0.0
        assert pay == pytest.approx(bp.NET_DV01_LIMIT * 3)

    def test_net_dv01_breach_scales_everyone_proportionally(self):
        """순 DV01 이 넘으면 **전략 전체**를 같은 비율로 깎는다."""
        net = {"rv": 20_000_000.0, "mr": 0.0, "momentum": 20_000_000.0}
        out = bp.limit_check(net, {}, {})
        f = out["scale"]["rv"]
        assert f < 1.0
        assert out["scale"]["momentum"] == pytest.approx(f)
        after = sum(net[k] * out["scale"][k] for k in net)
        assert abs(after) == pytest.approx(bp.NET_DV01_LIMIT)
        assert any(b["what"] == "netDv01" for b in out["breach"])

    def test_within_limits_scales_nothing(self):
        net = {"rv": 5_000_000.0, "mr": 0.0, "momentum": -3_000_000.0}
        out = bp.limit_check(net, {"IRS:3Y": 1e6, "KTB:3Y": -1e6}, {"rv": 1e9})
        assert out["scale"] == {"rv": 1.0, "mr": 1.0, "momentum": 1.0}
        assert out["breach"] == []

    def test_cash_breach_hits_rv_only(self):
        """현금은 RV 현금채만 쓴다 — 넘으면 RV 만 깎인다."""
        net = {"rv": 1e6, "mr": 0.0, "momentum": 1e6}
        out = bp.limit_check(net, {}, {"rv": bp.CASH_LIMIT * 2})
        assert out["scale"]["rv"] == pytest.approx(0.5)
        assert out["scale"]["mr"] == 1.0
        assert out["scale"]["momentum"] == 1.0

    def test_mr_net_zero_never_trips_the_net_limit(self):
        """★MR 은 순0 이라 **부호 합**으로는 영원히 안 걸린다. 그래서 다리 한도가
        따로 있는 것이다 — 이 시험이 그 까닭을 못박는다."""
        huge = bp.MR_LEG_DV01_LIMIT * 100
        net = {"mr": 0.0}
        legs = {"IRS:3Y": huge, "KTB:3Y": -huge}
        out = bp.limit_check(net, legs, {})
        assert not any(b["what"] == "netDv01" for b in out["breach"])
        assert any(b["what"] == "mrLeg" for b in out["breach"])


# ══════════════════════════════════════════════════════════════════════
# MR 은 블록으로만 깎인다 (MR 내부 불변 — 절대 금지 조항)
# ══════════════════════════════════════════════════════════════════════
class TestMrBlockOnly:
    def test_breaching_leg_scales_whole_block_and_keeps_net_zero(self):
        over = bp.MR_LEG_DV01_LIMIT * 3
        legs = {"IRS:3Y": over, "KTB:3Y": -over, "IRS:10Y": over / 3, "KTB:10Y": -over / 3}
        out = bp.limit_check({"mr": 0.0}, legs, {})
        f = out["mrBlock"]
        assert f == pytest.approx(1.0 / 3.0)
        scaled = {k: v * f for k, v in legs.items()}
        # 다리 하나하나가 한도 안
        assert max(abs(v) for v in scaled.values()) <= bp.MR_LEG_DV01_LIMIT + 1e-6
        # ★순0 이 유지된다 — 다리마다 다른 배수를 걸면 이게 깨지고, 그건 MR 내부를
        #  바꾼 것이다(금지)
        assert sum(scaled.values()) == pytest.approx(0.0, abs=1e-6)
        # ★다리 사이 **비율**이 보존된다 = 내부 구성이 안 바뀌었다
        assert scaled["IRS:3Y"] / scaled["IRS:10Y"] == pytest.approx(
            legs["IRS:3Y"] / legs["IRS:10Y"])

    def test_block_scale_is_one_number(self):
        """배수가 다리마다 다르면 그건 블록 배율이 아니다."""
        over = bp.MR_LEG_DV01_LIMIT * 2
        out = bp.limit_check({"mr": 0.0}, {"a": over, "b": -over}, {})
        assert out["mrBlock"] == pytest.approx(0.5)
        assert out["scale"]["mr"] == pytest.approx(out["mrBlock"])


# ══════════════════════════════════════════════════════════════════════
# 분위 — 미래 안 봄 · 큰 쪽 · 이력
# ══════════════════════════════════════════════════════════════════════
class TestVolState:
    def test_expanding_pct_has_no_lookahead(self):
        """★핵심 시험: 꼬리를 바꿔도 **앞의 분위가 안 바뀐다**.

        미래를 보는 구현(전체 계열로 분위를 매기는 것)은 이 시험에서 반드시 깨진다.
        """
        base = [1.0, 2.0, 3.0, 4.0, 5.0]
        a = bp.expanding_pct(base + [100.0])
        b = bp.expanding_pct(base + [-100.0])
        assert a[: len(base)] == b[: len(base)]

    def test_expanding_pct_first_point_is_fifty(self):
        """역사가 자기 하나뿐인 날은 50 이다 — 0 이나 100 은 「가장 조용/시끄럽다」는
        거짓 단정이다."""
        assert bp.expanding_pct([7.0])[0] == 50.0

    def test_expanding_pct_is_midrank_for_ties(self):
        """같은 수가 반복되면 분위가 100 에 붙어서는 안 된다."""
        out = bp.expanding_pct([5.0, 5.0, 5.0, 5.0])
        assert all(v == pytest.approx(50.0) for v in out)

    def test_expanding_pct_monotone_rising_series(self):
        out = bp.expanding_pct([1.0, 2.0, 3.0, 4.0])
        assert out[-1] > out[1]
        assert out[-1] < 100.0

    def test_state_is_max_of_the_two(self):
        """보수적 = **큰 쪽**. 평균이면 조용한 쪽이 시끄러운 쪽을 가린다."""
        # 3Y 는 평평(분위 낮음), 10Y 는 뒤에서 터진다(분위 높음)
        d3 = [0.5, -0.5] * 30
        d10 = [0.5, -0.5] * 20 + [20.0, -20.0] * 10
        st = bp.vol_state(d3, d10)
        i = len(d3) - 1
        assert st["state"][i] == pytest.approx(max(st["pct3"][i], st["pct10"][i]))
        assert st["state"][i] == pytest.approx(st["pct10"][i])
        assert st["state"][i] > st["pct3"][i]

    def test_state_falls_back_to_the_one_that_exists(self):
        st = bp.vol_state([None] * 40, [1.0, -1.0] * 20)
        assert st["pct3"][-1] is None
        assert st["state"][-1] == st["pct10"][-1]

    def test_realized_vol_drops_masked_days_rather_than_zeroing_them(self):
        """롤일은 **없는 것으로 센다**. 0 으로 두면 변동성이 내려간다."""
        clean = [2.0, -2.0] * 15
        holed = list(clean)
        holed[10] = None
        v_clean = bp.realized_vol(clean)[-1]
        v_holed = bp.realized_vol(holed)[-1]
        v_zeroed = bp.realized_vol([0.0 if x is None else x for x in holed])[-1]
        assert v_holed == pytest.approx(v_clean, rel=0.25)
        assert v_zeroed < v_holed, "0 으로 두면 변동성이 눌린다 — 그래서 비운다"

    def test_hysteresis_holds_the_regime_between_the_thresholds(self):
        """80 을 넘어 들어간 뒤 **75 위**에 머무는 동안은 「높음」을 유지한다."""
        n = 6
        state = [85.0, 78.0, 76.0, 74.0, 60.0, 60.0]
        vol = [10.0] * n
        pct = list(state)
        out = bp.vol_multiplier(state, vol, vol, pct, pct)
        reg = out["regime"]
        assert reg[0] == "high"
        assert reg[1] == "high", "78 은 80-5=75 위이므로 아직 높음이다"
        assert reg[2] == "high", "76 도 75 위"
        assert reg[3] == "mid", "74 는 75 아래 — 이제 나온다"

    def test_hysteresis_holds_the_low_regime_too(self):
        state = [15.0, 22.0, 24.0, 26.0]
        vol = [10.0] * 4
        out = bp.vol_multiplier(state, vol, vol, list(state), list(state))
        reg = out["regime"]
        assert reg[0] == "low"
        assert reg[1] == "low", "22 는 20+5=25 아래이므로 아직 낮음"
        assert reg[2] == "low"
        assert reg[3] == "mid", "26 은 25 위 — 나온다"

    def test_high_vol_multiplier_is_median_over_current_and_floored(self):
        n = 40
        state = [90.0] * n
        vol3 = [5.0] * (n - 1) + [50.0]        # 지금이 중위의 10배
        pct3 = [90.0] * n
        pct10 = [10.0] * n
        out = bp.vol_multiplier(state, vol3, [5.0] * n, pct3, pct10)
        assert out["mult"][-1] == pytest.approx(bp.VOL_MULT_FLOOR), "바닥 0.5 에서 멈춘다"
        assert all(m <= 1.0 for m in out["mult"]), "높은 변동성에서 1 을 넘지 않는다"

    def test_high_vol_uses_the_adverse_contract(self):
        """불리한 쪽 = **분위가 높은** 계약. 조용한 쪽을 쓰면 보수성이 새어 나간다."""
        n = 30
        state = [90.0] * n
        vol3 = [10.0] * n                       # 조용함 (중위/지금 = 1)
        vol10 = [5.0] * (n - 1) + [20.0]        # 시끄러움
        out = bp.vol_multiplier(state, vol3, vol10, [10.0] * n, [95.0] * n)
        assert out["mult"][-1] < 1.0, "10Y 가 불리한 쪽이므로 그쪽 σ 로 깎여야 한다"

    def test_low_vol_lifts_to_the_ceiling(self):
        n = 30
        out = bp.vol_multiplier([5.0] * n, [1.0] * n, [1.0] * n, [5.0] * n, [5.0] * n)
        assert out["mult"][-1] == pytest.approx(bp.VOL_MULT_CEIL)

    def test_mid_regime_is_exactly_one(self):
        n = 10
        out = bp.vol_multiplier([50.0] * n, [1.0] * n, [1.0] * n, [50.0] * n, [50.0] * n)
        assert all(m == 1.0 for m in out["mult"])


# ══════════════════════════════════════════════════════════════════════
# 재배분 — 총합 보존
# ══════════════════════════════════════════════════════════════════════
class TestRedistribution:
    def test_conserves_total_when_there_is_room(self):
        assigned = {"rv": 40.0, "mr": 30.0, "momentum": 30.0}
        used = {"rv": 10.0, "mr": 30.0, "momentum": 30.0}      # RV 가 30 을 못 썼다
        out = bp.redistribute(assigned, used, cap={"mr": 100.0, "momentum": 100.0,
                                                   "rv": 40.0})
        assert sum(out["final"].values()) == pytest.approx(sum(assigned.values()))
        assert out["unused"] == pytest.approx(0.0)
        assert out["final"]["rv"] == pytest.approx(10.0), "못 쓴 전략에 되돌리지 않는다"
        assert out["final"]["mr"] > assigned["mr"]
        assert out["final"]["momentum"] > assigned["momentum"]

    def test_moves_pro_rata(self):
        assigned = {"a": 50.0, "b": 25.0, "c": 25.0}
        used = {"a": 0.0, "b": 25.0, "c": 25.0}
        out = bp.redistribute(assigned, used, cap={"a": 50.0, "b": 1e9, "c": 1e9})
        # b 와 c 의 방이 같으므로 똑같이 받는다
        assert out["moved"]["b"] == pytest.approx(out["moved"]["c"])
        assert out["moved"]["b"] + out["moved"]["c"] == pytest.approx(50.0)

    def test_leaves_it_unused_rather_than_forcing_it(self):
        """받을 데가 없으면 **남긴다**. 억지로 밀어넣으면 천장이 깨진다."""
        assigned = {"a": 50.0, "b": 50.0}
        used = {"a": 0.0, "b": 50.0}
        out = bp.redistribute(assigned, used, cap={"a": 50.0, "b": 50.0})
        assert out["final"]["b"] == pytest.approx(50.0), "b 는 천장이라 못 받는다"
        assert out["unused"] == pytest.approx(50.0)
        assert sum(out["final"].values()) <= sum(assigned.values()) + 1e-9

    def test_never_exceeds_cap(self):
        assigned = {"a": 60.0, "b": 20.0, "c": 20.0}
        used = {"a": 0.0, "b": 20.0, "c": 20.0}
        cap = {"a": 60.0, "b": 35.0, "c": 35.0}
        out = bp.redistribute(assigned, used, cap=cap)
        for k in out["final"]:
            assert out["final"][k] <= cap[k] + 1e-9

    def test_overuse_counts_as_no_spare(self):
        assigned = {"a": 10.0, "b": 10.0}
        used = {"a": 99.0, "b": 10.0}
        out = bp.redistribute(assigned, used, cap={"a": 1e9, "b": 1e9})
        assert out["final"]["a"] == pytest.approx(10.0), "배정 이상은 못 쓴다"


# ══════════════════════════════════════════════════════════════════════
# 천장 — 전략 50% · RV 거래 20%
# ══════════════════════════════════════════════════════════════════════
class TestCaps:
    def test_strategy_cap_is_fifty_percent(self):
        w = bp.cap_weights({"a": 0.9, "b": 0.05, "c": 0.05})
        assert w["a"] == pytest.approx(0.50)
        assert sum(w.values()) == pytest.approx(1.0)
        assert w["b"] == pytest.approx(w["c"])

    def test_cap_redistribution_does_not_create_a_new_breach(self):
        w = bp.cap_weights({"a": 0.8, "b": 0.19, "c": 0.01})
        for k, v in w.items():
            assert v <= bp.STRATEGY_CAP + 1e-9, f"{k} 가 천장을 넘었다"
        assert sum(w.values()) == pytest.approx(1.0)

    def test_cap_does_not_restretch_past_the_ceiling(self):
        """두 전략뿐이면 둘 다 0.5 이고 합이 1 이다. 셋이 전부 천장이면
        합은 1.5 가 아니라 — 애초에 그런 입력이면 각자 0.5 로 남는다."""
        w = bp.cap_weights({"a": 0.5, "b": 0.5})
        assert w == {"a": pytest.approx(0.5), "b": pytest.approx(0.5)}

    def test_rv_per_trade_cap_is_twenty_percent(self):
        budget = 1000.0
        cands = [{"key": f"K{i}", "edge": 10.0 - i, "dv01": 1e9} for i in range(10)]
        out = bp.rv_pick(cands, budget)
        assert out["perTradeCap"] == pytest.approx(200.0)
        for p in out["picks"]:
            assert p["size"] <= budget * bp.RV_TRADE_CAP + 1e-9
        assert sum(p["size"] for p in out["picks"]) <= budget + 1e-9
        assert len(out["picks"]) == 5, "1000 을 200 씩 = 다섯 자리"

    def test_rv_picks_best_edge_first(self):
        cands = [{"key": "lo", "edge": 1.0, "dv01": 100.0},
                 {"key": "hi", "edge": 9.0, "dv01": 100.0}]
        out = bp.rv_pick(cands, 1000.0)
        assert [p["key"] for p in out["picks"]] == ["hi", "lo"]

    def test_rv_refuses_negative_edge(self):
        out = bp.rv_pick([{"key": "bad", "edge": -0.1, "dv01": 10.0}], 1000.0)
        assert out["picks"] == []
        assert out["waiting"][0]["key"] == "bad"


# ══════════════════════════════════════════════════════════════════════
# 전략 낙폭 — 절반 / 복원
# ══════════════════════════════════════════════════════════════════════
class TestDrawdownControl:
    def test_ds_is_half_the_in_sample_max_drawdown(self):
        # 누적: 10 → -30 → -25 → -20. 고점 10, 저점 **-30** ⇒ MDD 40 ⇒ D_s 20
        daily = [10.0, -40.0, 5.0, 5.0]
        assert bp.ds_threshold(daily) == pytest.approx(20.0)

    def test_halves_when_threshold_is_crossed(self):
        daily = [0.0, -10.0, -10.0, 0.0]
        out = bp.drawdown_control(daily, 15.0)
        assert out["scale"][0] == 1.0
        assert out["scale"][1] == 1.0, "낙폭 10 < 문턱 15"
        assert out["scale"][2] == 0.5, "낙폭 20 ≥ 15 — 걸린다"
        assert out["scale"][3] == 0.5
        assert out["events"][0]["kind"] == "cut"

    def test_restores_after_recovering_half_the_drawdown(self):
        # 낙폭 20 까지 간 뒤 10 을 되찾으면(낙폭 10 = 20 의 절반) 복원
        daily = [0.0, -20.0, 0.0, 10.0, 0.0]
        out = bp.drawdown_control(daily, 15.0)
        assert out["scale"][1] == 0.5
        assert out["scale"][3] == 1.0, "절반 회복 — 복원"
        kinds = [e["kind"] for e in out["events"]]
        assert kinds == ["cut", "restore"]

    def test_does_not_restore_on_a_small_bounce(self):
        daily = [0.0, -20.0, 1.0]
        out = bp.drawdown_control(daily, 15.0)
        assert out["scale"][2] == 0.5, "1 만 튄 것으로는 복원 안 한다"

    def test_the_recovery_line_follows_a_deepening_drawdown(self):
        """★걸린 뒤 더 빠지면 복원선도 깊어진다. 안 그러면 바닥에서 조금 튄 것으로
        복원돼 버린다."""
        daily = [0.0, -20.0, -20.0, 11.0]     # 낙폭 40 까지 → 11 회복은 절반(20) 미달
        out = bp.drawdown_control(daily, 15.0)
        assert out["scale"][3] == 0.5

    def test_can_cut_again_after_restoring(self):
        daily = [0.0, -20.0, 20.0, 0.0, -30.0]
        out = bp.drawdown_control(daily, 15.0)
        kinds = [e["kind"] for e in out["events"]]
        assert kinds[:2] == ["cut", "restore"]
        assert "cut" in kinds[2:], "복원 뒤 또 걸릴 수 있어야 한다"

    def test_zero_threshold_never_cuts(self):
        out = bp.drawdown_control([-100.0] * 5, 0.0)
        assert all(s == 1.0 for s in out["scale"])
        assert out["events"] == []


# ══════════════════════════════════════════════════════════════════════
# 네팅 — 비용 ≤ 총비용
# ══════════════════════════════════════════════════════════════════════
class TestNetting:
    def test_net_cost_never_exceeds_gross(self):
        orders = {"rv": {"IRS:3Y": 1e6}, "momentum": {"IRS:3Y": -0.6e6},
                  "mr": {"IRS:10Y": 2e6}}
        out = bp.net_orders(orders)
        assert out["netCost"] <= out["grossCost"] + 1e-9
        assert out["saved"] >= 0.0

    def test_opposite_orders_net_to_the_difference(self):
        orders = {"a": {"IRS:3Y": 1e6}, "b": {"IRS:3Y": -1e6}}
        out = bp.net_orders(orders)
        assert out["net"]["IRS:3Y"] == pytest.approx(0.0)
        assert out["netCost"] == pytest.approx(0.0), "안 쳤으니 비용이 없다"
        assert out["grossCost"] > 0.0

    def test_same_direction_orders_cost_the_same_as_gross(self):
        """같은 방향이면 네팅이 아낄 것이 없다 — 같아야 한다."""
        orders = {"a": {"IRS:3Y": 1e6}, "b": {"IRS:3Y": 1e6}}
        out = bp.net_orders(orders)
        assert out["netCost"] == pytest.approx(out["grossCost"])
        assert out["saved"] == pytest.approx(0.0)

    def test_attribution_never_exceeds_a_strategy_own_gross(self):
        """★분담은 **종목군 안에서** 나뉘어야 한다.

        전체 순비용을 전체 회전율로 나누면 크레딧(편도 2bp)을 안 치는 전략이
        RV 의 비싼 비용을 나눠 지고, 그 전략의 분담이 제 총비용을 넘는다
        (실측 2026-12-04: MR 순비용 3.15억 > 제 총비용 1.61억).
        """
        orders = {"rv": {"CREDIT:BD:3Y": 4e6},        # 비싼 쪽, 혼자 친다
                  "mr": {"IRS:3Y": 1e6},
                  "momentum": {"IRS:3Y": -0.5e6}}
        out = bp.net_orders(orders)
        for s, per in orders.items():
            own_gross = sum(abs(v) * bp.cost_bp(i) for i, v in per.items())
            assert out["attribution"][s] <= own_gross + 1e-9, (
                f"{s} 의 분담이 제 총비용을 넘었어요")
        # 크레딧을 혼자 치는 RV 는 **아낄 것이 없다** — 제 총비용 그대로다
        assert out["attribution"]["rv"] == pytest.approx(4e6 * bp.ONE_WAY_BP["credit"])

    def test_attribution_sums_to_net_cost(self):
        orders = {"rv": {"CREDIT:BD:3Y": 1e6, "IRS:3Y": -1e6},
                  "momentum": {"IRS:3Y": 0.5e6}}
        out = bp.net_orders(orders)
        assert sum(out["attribution"].values()) == pytest.approx(out["netCost"])

    def test_credit_costs_more_per_dv01(self):
        c = bp.net_orders({"a": {"CREDIT:BD:3Y": 1e6}})
        i = bp.net_orders({"a": {"IRS:3Y": 1e6}})
        assert c["netCost"] > i["netCost"]
        assert bp.cost_bp("CREDIT:BD:3Y") == bp.ONE_WAY_BP["credit"]
        assert bp.cost_bp("IRS:3Y") == bp.ONE_WAY_BP["default"]

    def test_cost_multiplier_is_linear(self):
        orders = {"a": {"IRS:3Y": 1e6}}
        one = bp.net_orders(orders, cost_mult=1.0)["netCost"]
        two = bp.net_orders(orders, cost_mult=2.0)["netCost"]
        assert two == pytest.approx(2.0 * one)

    def test_replacement_needs_to_beat_a_round_trip(self):
        inst = "IRS:3Y"
        rt = 2.0 * bp.cost_bp(inst)
        assert bp.rv_replace(1.0, 1.0 + rt * 1.01, inst) is True
        assert bp.rv_replace(1.0, 1.0 + rt * 0.99, inst) is False
        assert bp.rv_replace(1.0, 0.5, inst) is False, "나빠지는 교체는 안 한다"


# ══════════════════════════════════════════════════════════════════════
# 비중 층 — ERC · 기울임 · 사전 규율
# ══════════════════════════════════════════════════════════════════════
class TestWeights:
    def test_erc_equals_inverse_vol_when_uncorrelated(self):
        """상관이 0 이면 ERC 는 역변동성이다 — 닫힌 해가 있는 특수해로 수렴을 잰다."""
        keys = ["a", "b", "c"]
        sd = {"a": 1.0, "b": 2.0, "c": 4.0}
        cov = {(x, y): (sd[x] ** 2 if x == y else 0.0) for x in keys for y in keys}
        w = bp.erc_weights(keys, cov)
        inv = {k: 1.0 / sd[k] for k in keys}
        tot = sum(inv.values())
        for k in keys:
            assert w[k] == pytest.approx(inv[k] / tot, rel=1e-6)

    def test_erc_equalises_risk_contributions(self):
        keys = ["a", "b"]
        cov = {("a", "a"): 4.0, ("b", "b"): 1.0,
               ("a", "b"): 0.8, ("b", "a"): 0.8}
        w = bp.erc_weights(keys, cov)
        rc = {k: w[k] * sum(cov[(k, j)] * w[j] for j in keys) for k in keys}
        assert rc["a"] == pytest.approx(rc["b"], rel=1e-6)

    def test_erc_drops_a_flat_strategy_instead_of_giving_it_everything(self):
        """분산 0 은 역변동성에서 **무한 비중**이 된다. 0 을 줘야 한다."""
        keys = ["live", "flat"]
        cov = {("live", "live"): 1.0, ("flat", "flat"): 0.0,
               ("live", "flat"): 0.0, ("flat", "live"): 0.0}
        w = bp.erc_weights(keys, cov)
        assert w["flat"] == 0.0
        assert w["live"] == pytest.approx(1.0)

    def test_ewma_cov_excludes_the_decision_day(self):
        """★사전 규율: `upto` 는 배타다. 그날 손익을 바꿔도 공분산이 안 바뀐다."""
        keys = ["a"]
        a = {"a": [1.0, -1.0, 1.0, -1.0, 999.0]}
        b = {"a": [1.0, -1.0, 1.0, -1.0, -999.0]}
        ca = bp.ewma_cov(keys, a, upto=4)
        cb = bp.ewma_cov(keys, b, upto=4)
        assert ca[("a", "a")] == pytest.approx(cb[("a", "a")])

    def test_ewma_weights_recent_more(self):
        """최근이 시끄러워지면 σ 가 커져야 한다 — 가중치 방향이 뒤집히면 안 된다."""
        keys = ["a"]
        quiet_then_loud = {"a": [0.1, -0.1] * 30 + [5.0, -5.0] * 10}
        loud_then_quiet = {"a": [5.0, -5.0] * 10 + [0.1, -0.1] * 30}
        c1 = bp.ewma_cov(keys, quiet_then_loud)[("a", "a")]
        c2 = bp.ewma_cov(keys, loud_then_quiet)[("a", "a")]
        assert c1 > c2

    def test_calmar_tilt_spans_exactly_the_allowed_band(self):
        keys = ["a", "b", "c"]
        t = bp.calmar_tilt(keys, {"a": 0.1, "b": 1.0, "c": 5.0})
        assert t["a"] == pytest.approx(bp.TILT_LO)
        assert t["c"] == pytest.approx(bp.TILT_HI)
        assert bp.TILT_LO < t["b"] < bp.TILT_HI

    def test_calmar_tilt_ties_get_the_same_multiplier(self):
        """같은 Calmar 가 다른 배수를 받으면 사전순 같은 무의미한 것이 비중을 가른다."""
        t = bp.calmar_tilt(["a", "b"], {"a": 1.0, "b": 1.0})
        assert t["a"] == pytest.approx(t["b"])

    def test_calmar_infinite_when_never_drew_down(self):
        assert bp.calmar([1.0] * 30) == math.inf
        assert bp.calmar([0.0] * 30) == 0.0

    def test_inter_strategy_weights_respect_the_cap_and_sum_to_one(self):
        n = 200
        daily = {
            "rv": [0.1 if i % 2 else -0.1 for i in range(n)],
            "mr": [1.0 if i % 3 else -1.0 for i in range(n)],
            "momentum": [2.0 if i % 5 else -2.0 for i in range(n)],
        }
        out = bp.inter_strategy_weights(list(daily), daily, upto=n, tilt=True)
        assert sum(out["final"].values()) == pytest.approx(1.0)
        for k, v in out["final"].items():
            assert v <= bp.STRATEGY_CAP + 1e-9, f"{k} 천장 초과"
            assert v >= 0.0

    def test_tilt_off_matches_pure_erc_after_capping(self):
        n = 150
        daily = {"a": [1.0 if i % 2 else -1.0 for i in range(n)],
                 "b": [0.5 if i % 3 else -0.5 for i in range(n)]}
        out = bp.inter_strategy_weights(["a", "b"], daily, upto=n, tilt=False)
        assert out["tilt"] == {"a": 1.0, "b": 1.0}
        assert out["final"] == pytest.approx(bp.cap_weights(out["erc"]))


# ══════════════════════════════════════════════════════════════════════
# 기본 위험 — 한도의 75%
# ══════════════════════════════════════════════════════════════════════
def test_base_risk_leaves_room_for_the_low_vol_lift():
    """0.75 × 1.25 = 0.9375 < 1 — 낮은 변동성에서 배수를 올려도 한도를 안 넘는다.
    이 곱이 1 을 넘으면 「기본 75%」가 한도를 지키지 못한다."""
    assert bp.BASE_RISK * bp.VOL_MULT_CEIL < 1.0


# ══════════════════════════════════════════════════════════════════════
# 구운 적재물 — RV 무헤지 현금 크레딧 · 수 감사 (A2~A4 · N1~N7)
# ══════════════════════════════════════════════════════════════════════
#
# 여기 시험은 **구운 파일**을 잰다(`backend/output/pfbook.json`). 순수 함수가
# 아니라 「베이크가 실제로 낸 수」가 재는 대상이기 때문이다 — D-13 의 교훈이
# 그것이다(함수는 옳았고 베이크가 빈 사전을 넘겼다).
# 파일이 없으면 **건너뛴다**(DB 없이 돌아야 하는 규율, D-10).

import json as _json

_PFBOOK = os.path.join(os.path.dirname(__file__), "..", "output", "pfbook.json")
LOT = 10_000_000_000.0


def _pay():
    if not os.path.exists(_PFBOOK):
        pytest.skip("pfbook.json 이 없습니다 — `python scripts/pf0/bookpipe_build.py` 먼저")
    with open(_PFBOOK, encoding="utf-8") as fh:
        return _json.load(fh)


@pytest.fixture(scope="module")
def pay():
    return _pay()


class TestRvBookIsUnhedgedCashCredit:
    """A2 — IRS 헤지 레그는 RV 북에 **없다**. 현금은 채권 명목만 쓴다."""

    def test_no_irs_legs_in_the_rv_book(self, pay):
        for c in ("0.5", "1.0", "2.0"):
            holds = pay["strategy"]["rv"][c]["rv"]["holdings"]
            for h in holds:
                assert h["key"].startswith("CREDIT"), f"IRS 레그가 남아 있다: {h['key']}"
                assert "IRS" not in (h["kind"] or ""), h
                assert h["dv01"] > 0, "크레딧은 리시브(+DV01) 한 쪽이다"

    def test_cash_equals_the_bond_notional(self, pay):
        """현금 = 채권 명목의 합. IRS 명목(136.37억)이 더해져 있으면 두 배가 된다."""
        s = pay["strategy"]["rv"]["1.0"]
        holds = s["rv"]["holdings"]
        want = sum(h["amount"] for h in holds)
        cash_row = [r for r in s["limits"] if r["key"] == "cash"][0]
        assert cash_row["value"] == pytest.approx(want, abs=1.0)
        assert s["rv"]["totals"]["amount"] == pytest.approx(want, abs=1.0)
        # 결합 북의 현금 줄도 같은 수여야 한다 — 두 화면이 갈리면 그게 결함이다
        book_cash = [r for r in pay["combined"]["1.0"]["limits"]["rows"]
                     if r["key"] == "cash"][0]
        assert book_cash["value"] == pytest.approx(want, abs=1.0)
        assert want <= bp.CASH_LIMIT

    def test_book_dv01_is_rv_plus_overlay(self, pay):
        """D-23 — 북 델타 = RV + 오버레이. 천장 6,000만, 오버레이 한도 3,000만."""
        for c in ("0.5", "1.0", "2.0"):
            cb = pay["combined"][c]
            b = cb["bookDv01"]
            rows = {r["key"]: r for r in cb["limits"]["rows"]}
            rv_dv = sum(h["dv01"] for h in pay["strategy"]["rv"][c]["rv"]["holdings"])
            assert b["rv"] == pytest.approx(rv_dv, abs=1.0)
            assert b["total"] == pytest.approx(b["rv"] + b["overlay"], abs=2.0)
            assert b["limit"] == bp.BOOK_DV01_LIMIT
            assert abs(b["total"]) <= bp.BOOK_DV01_LIMIT
            # 오버레이는 **제 한도**를 쓴다 — RV 가 그 방을 먹지 않는다
            assert abs(cb["overlay"]["net"]) <= bp.OVERLAY_DV01_LIMIT
            assert cb["overlay"]["limit"] == bp.OVERLAY_DV01_LIMIT
            assert rows["overlay"]["value"] == pytest.approx(b["overlay"], abs=1.0)
            assert rows["book"]["value"] == pytest.approx(b["total"], abs=1.0)

    def test_the_momentum_room_is_overlay_only(self, pay):
        """방 = 3,000만 ∓ **MR 순**(≈0). RV 는 여기 안 들어온다 [D-23]."""
        room = pay["strategy"]["momentum"]["1.0"]["momentum"]["room"]
        assert room["othersNet"] == pytest.approx(0.0, abs=1.0)
        recv, payr = bp.momentum_room(room["othersNet"],
                                      limit=bp.OVERLAY_DV01_LIMIT)
        assert room["receive"] == pytest.approx(recv, abs=1.0)
        assert room["pay"] == pytest.approx(payr, abs=1.0)


class TestCreditLotSizing:
    """A3 — 모든 크레딧은 100억의 정수배(최소 한 장)."""

    def test_every_notional_is_a_whole_lot(self, pay):
        holds = pay["strategy"]["rv"]["1.0"]["rv"]["holdings"]
        assert holds, "보유가 비면 이 시험이 아무것도 안 잰다"
        for h in holds:
            assert h["lots"] >= 1, h
            assert h["amount"] == pytest.approx(h["lots"] * LOT, abs=1.0), h
            assert h["amount"] % LOT == pytest.approx(0.0, abs=1.0), h

    def test_dv01_matches_notional_times_duration(self, pay):
        """DV01 = 명목 x 수정듀레이션 x 1e-4. 100억 1Y 는 100만원/bp 쯤이다."""
        for h in pay["strategy"]["rv"]["1.0"]["rv"]["holdings"]:
            dur = h["dv01"] / (h["amount"] * 1e-4)
            assert 0.2 < dur < 12.0, f"듀레이션이 격자 밖이다: {dur}"
            yrs = float(h["tenor"].rstrip("Y")) if h["tenor"].endswith("Y") else None
            if yrs:
                # 파 듀레이션은 만기보다 **짧다**(쿠폰). 반 이상은 돼야 한다.
                assert 0.5 * yrs <= dur <= yrs + 0.05, (h["tenor"], dur)

    def test_exactly_ten_lots_of_a_hundred_eok(self, pay):
        """D-23 — 상시 캐리 북이다. 늘 10장 x 100억 = 1,000억, 어느 알약에서나."""
        for c in ("0.5", "1.0", "2.0"):
            rv = pay["strategy"]["rv"][c]["rv"]
            holds = rv["holdings"]
            assert sum(h["lots"] for h in holds) == bp.RV_LOTS
            assert sum(h["amount"] for h in holds) == pytest.approx(
                bp.RV_LOTS * LOT, abs=1.0)
            assert rv["totals"]["amount"] == pytest.approx(bp.CASH_LIMIT, abs=1.0)
        rb = pay["combined"]["1.0"]["rvBook"]
        assert rb["lots"] == bp.RV_LOTS and rb["fixed"] is True
        assert rb["notional"] == pytest.approx(bp.CASH_LIMIT, abs=1.0)

    def test_the_hold_rule_only_breaks_early_for_constraints(self):
        """★최소 보유 중에 북이 바뀌는 것은 **오너 제약이 시킬 때만**이다.

        [OWNER 2026-12-08] 규칙 A(최소 보유 3개월)를 쥐면서 「제약이 깨지면
        기다리지 않는다」를 같이 쥐었다. 그 둘이 서로를 먹지 않는지 재는 자리다 —
        순수 함수 `rvbook.holds_up` 이 **까닭을 돌려줄 때만** 일찍 바뀐다.

        재는 것 넷:
          ① 제약이 멀쩡하면 `None` — 들고 간다(일찍 안 바꾼다).
          ② 쥔 칸이 후보에서 빠지면 **까닭을 적는다**(민평이 안 주거나 3년 초과).
          ③ 평균 듀레이션이 밴드를 벗어나면 **까닭을 적는다**.
          ④ 한 종목이 절반 천장을 넘으면 **까닭을 적는다**.
        그리고 까닭은 늘 **사람이 읽을 글자**다 — 빈 문자열로 통과하지 않는다.
        """
        from pf0 import rvbook

        def cands(dur_by_key):
            return [{"key": k, "dur": d, "edge": 1.0, "sector": k, "tenor": "1Y",
                     "rank": 50.0} for k, d in dur_by_key.items()]

        half = bp.RV_LOTS // 2
        lo, hi = bp.RV_DUR_BAND
        mid = (lo + hi) / 2.0

        #: `holds_up` 이 보는 것은 `lots` 뿐이므로, 후보 조회를 그 자리에 끼운다.
        def check(book, dur_by_key):
            rows = list(dur_by_key)
            orig_ranked, orig_eligible = rvbook.ranked, rvbook.eligible
            rvbook.ranked = lambda *a, **k: rows
            rvbook.eligible = lambda *a, **k: cands(dur_by_key)
            try:
                return rvbook.holds_up(book, {}, None, "2026-06-30", {}, 3.0)
            finally:
                rvbook.ranked, rvbook.eligible = orig_ranked, orig_eligible

        held = {"lots": {"A": half, "B": half}}

        # ① 밴드 안이고 천장 안이면 — 들고 간다.
        assert check(held, {"A": mid, "B": mid}) is None

        # ② 쥔 칸이 후보에서 빠졌다 — 까닭이 그 이름을 말해야 한다.
        why = check(held, {"A": mid})
        assert why and "B" in why, why

        # ③ 밴드를 벗어났다 — 아래로도 위로도.
        for bad in (lo / 2.0, hi * 2.0):
            why = check(held, {"A": bad, "B": bad})
            assert why and ("듀레이션" in why), (bad, why)

        # ④ 한 종목이 절반을 넘었다.
        why = check({"lots": {"A": half + 1, "B": half - 1}}, {"A": mid, "B": mid})
        assert why and "천장" in why, why

        # ★보유 기간 상수가 **1 보다 크다** — 아니면 규칙이 꺼진 것이다.
        assert rvbook.HOLD_MONTHS > 1, rvbook.HOLD_MONTHS

    def test_overlay_sizing_does_not_move_when_rv_moves(self):
        """★오버레이 크기는 **RV 와 무관**하다 [OWNER 2026-12-08].

        `book_scale` 의 분모가 셋 평균이던 동안 RV 가 바뀌면 오버레이가 바뀌었다 —
        RV 가 헤지된 추상에서 실제 현물 북이 되자 σ 함의 DV01 이 108만→888만이
        되고 배수가 20.09→6.10 으로 떨어져, 아무도 안 건드린 MR 의 기여가
        5.62억→1.32억이 됐다. 오너 설계는 「RV 가 바뀌어도 오버레이 크기는 안
        바뀐다」이고, 한도도 오버레이의 것(`OVERLAY_DV01_LIMIT`)이다.

        순수 함수라 DB·캐시가 필요 없다 — RV 계열만 흔들어 배수를 두 번 잰다.
        """
        from pf0 import bookpipe_build as bb

        base = {"rv": [1.0, -2.0, 3.0, -1.5] * 8,
                "mr": [5.0, -4.0, 2.0, 1.0] * 8,
                "momentum": [0.5, -0.3, 0.2, -0.1] * 8}
        s0 = bb.book_scale(base, 4.0)["scale"]
        for mult in (0.5, 2.0, 10.0):
            shaken = dict(base, rv=[x * mult for x in base["rv"]])
            s1 = bb.book_scale(shaken, 4.0)["scale"]
            assert s1 == pytest.approx(s0, rel=1e-12), (mult, s0, s1)
        # 그리고 오버레이가 바뀌면 **바뀐다** — 시험이 상수를 재는 것이 아니다.
        louder = dict(base, mr=[x * 2.0 for x in base["mr"]])
        assert bb.book_scale(louder, 4.0)["scale"] < s0 * 0.9

    def test_the_lot_plan_fills_ten_lots_without_breaking_the_half_cap(self):
        """★장수 배분의 순수 함수 판 — 이제 `rvbook.plan_lots` 가 그것이다.

        옛 판은 `bookpipe_build._rv_lot_plan` 을 재면서 **「후보가 어떻게 생겨도
        10장」**을 단정했다. 그 단정이 천장을 스스로 올리는 길을 허락해서,
        2026-12-04 에 은행채 2.5Y **한 종목 10장**(평균 듀레이션 2.365년)이
        됐다. [OWNER 2026-12-08] 「장수 계획이 한 종목 천장을 스스로 올릴 수
        없다. 성립하는 북이 없으면 담을 수 있는 만큼 담고 모자람을 적는다.」

        그래서 이 시험이 재는 것이 **셋**으로 바뀐다 — 느슨해진 것이 아니라
        천장 쪽이 더 엄해졌다:
          ① 후보가 넉넉하면 여전히 **10장을 다 채운다**,
          ② 어떤 경우에도 한 종목이 **절반(5장)을 넘지 않는다**,
          ③ 후보가 모자라면 **10장을 못 채운 채로 돌려준다**(조용히 안 채운다).
        """
        from pf0 import rvbook

        half = bp.RV_LOTS // 2
        # ① 밴드 안에 드는 후보가 둘 이상이면 10장이 찬다.
        for durs in ([1.0, 1.1], [0.9, 1.0, 1.1], [0.8, 1.0, 1.2, 1.1]):
            cands = [{"key": "K%d" % i, "dur": d, "edge": 1.0 + 0.01 * i}
                     for i, d in enumerate(durs)]
            plan, ok = rvbook.plan_lots(cands)
            assert ok, (durs, "밴드 안 후보가 있는데 못 짰어요")
            assert sum(plan.values()) == bp.RV_LOTS, (durs, plan)
            assert max(plan.values()) <= half, (durs, plan)

        # ② 한 종목만 있으면 절반 천장에 걸려 **못 짠다** — 옛 판은 천장을 올려
        #    10장을 담았고, 그것이 12-04 의 한 종목 10장이었다.
        one, ok1 = rvbook.plan_lots([{"key": "K0", "dur": 1.0, "edge": 1.0}])
        assert not ok1 and not one, one

        # ③ 조합이 밴드에 못 들면 **못 지켰다**고 말한다(부르는 쪽이 순위를 더
        #    내려가거나 모자람을 적는다 — 조용히 채우지 않는다).
        bad, ok2 = rvbook.plan_lots(
            [{"key": "K0", "dur": 4.5, "edge": 1.0},
             {"key": "K1", "dur": 8.0, "edge": 0.9}])
        assert not ok2 and not bad, bad

    def test_rv_dv01_hits_the_one_thousand_man_target(self, pay):
        """목표 1,000만원/bp ±15% (= 평균 듀레이션 ≈1Y, 1,000억 기준) [D-24].

        ★3,000만은 RV 의 **천장**이고 목표가 아니다 — 옛 판이 그것을 목표로 잡아
         5Y·10Y 를 샀고 듀레이션이 3.44Y 였다.
        """
        rb = pay["rvBook"]
        assert rb["dv01"] == pytest.approx(bp.RV_TARGET_DV01, rel=0.15), rb["dv01"]
        assert rb["onTarget"] is True
        assert rb["avgDuration"] is not None

    def test_rv_average_duration_sits_in_the_band(self, pay):
        """RV 평균 듀레이션 0.8~1.2Y [D-24]."""
        lo, hi = bp.RV_DUR_BAND
        rb = pay["rvBook"]
        assert lo <= rb["avgDuration"] <= hi, rb["avgDuration"]
        assert lo <= rb["dv01"] / (bp.CASH_LIMIT * 1e-4) <= hi, rb["dv01"]

    def test_rv_holds_nothing_longer_than_three_years(self, pay):
        """RV 만기 ≤ 3Y — 5Y·10Y 는 보유가 아니라 **대기**에 까닥과 함께 선다."""
        from app.creditmatrix import TENOR_YEARS
        rv = pay["strategy"]["rv"]["1.0"]["rv"]
        assert rv["holdings"], "보유가 비면 이 시험이 아무것도 안 잰다"
        for h in rv["holdings"]:
            y = TENOR_YEARS[h["tenor"]]
            assert y <= bp.RV_MAX_TENOR_Y, (h["name"], y)
        for w in rv["waiting"]:
            assert w["why"], w

    def test_rv_always_holds_ten_lots_of_ten_billion(self, pay):
        """RV 10장 상시 보유 — 100억 × 10 = 1,000억, 비용 배수와 무관하다."""
        for c in ("0.5", "1.0", "2.0"):
            rb = pay["combined"][c]["rvBook"]
            assert rb["lots"] == bp.RV_LOTS and rb["fixed"] is True
            assert rb["notional"] == pytest.approx(bp.CASH_LIMIT, abs=1.0)
        hs = pay["strategy"]["rv"]["1.0"]["rv"]["holdings"]
        assert sum(h["lots"] for h in hs) == bp.RV_LOTS
        assert all(h["amount"] == h["lots"] * 10_000_000_000.0 for h in hs)

    def test_book_dv01_total_is_rv_plus_overlay(self, pay):
        """`bookDv01.total = rvBook.dv01 + overlay.net` — 두 곳에서 세지 않는다."""
        for c in ("0.5", "1.0", "2.0"):
            cb = pay["combined"][c]
            b = cb["bookDv01"]
            assert b["rv"] == pytest.approx(cb["rvBook"]["dv01"], abs=1.0)
            assert b["total"] == pytest.approx(b["rv"] + b["overlay"], abs=1.0)

    def test_the_allocator_never_scales_the_rv_book(self, pay):
        """배분기·낙폭·변동성 배수가 RV 를 **안 건드린다** — 비중은 늘 100% 다."""
        rows = {r["strategy"]: r for r in pay["combined"]["1.0"]["allocation"]["rows"]}
        assert "rv" not in rows, "RV 가 배분 도넛에 서면 「줄였다」로 읽힌다"
        rv_dv = [pay["combined"][c]["bookDv01"]["rv"] for c in ("0.5", "1.0", "2.0")]
        assert len(set(rv_dv)) == 1, "비용 배수가 RV 보유를 바꿨다"

    def test_readable_names_not_raw_codes(self, pay):
        for h in pay["strategy"]["rv"]["1.0"]["rv"]["holdings"]:
            assert h["name"] not in ("BD", "CB1", h["key"]), h["name"]
            assert h["tenor"] in h["name"]
            assert h["kind"] and h["kind"] != h["name"]


class TestReconciliation:
    """N1 — Σ기여 − 북층비용 = 결합 손익. `residual` 이 0 이어야 한다."""

    def test_bridge_closes(self, pay):
        for c in ("0.5", "1.0", "2.0"):
            b = pay["combined"][c]["bridge"]
            assert b["sumContrib"] == pytest.approx(sum(b["contributions"].values()),
                                                    abs=1.0)
            assert b["residual"] == pytest.approx(0.0, abs=100.0), (c, b["residual"])
            assert (b["sumContrib"] - b["bookCost"]) == pytest.approx(
                b["combined"], abs=100.0)

    def test_strategy_tabs_carry_the_same_contribution(self, pay):
        b = pay["combined"]["1.0"]["bridge"]
        for k in ("rv", "mr", "momentum"):
            h = pay["strategy"][k]["1.0"]["header"]
            assert h["contribution"] == pytest.approx(b["contributions"][k], abs=1.0)
            # ★§2 — 손익의 출처가 **하나**다. 기여와 연손익이 갈리면 화면이 두
            #  수를 세운다(오너 실측: 0.58+1.40+0.06 = 2.04억 != 10.17억).
            assert h["contribution"] == pytest.approx(h["annualPnl"], rel=1e-3)

    def test_the_strategy_series_is_the_contribution_series(self, pay):
        """§2 — 탭의 누적 손익 **그 선**이 기여다. 셋의 합 − 북 비용 = 결합 선."""
        for c in ("0.5", "1.0", "2.0"):
            cb = pay["combined"][c]
            for k in ("rv", "mr", "momentum"):
                tab = pay["strategy"][k][c]["pnl"]["cum"]
                assert tab[-1] == pytest.approx(cb["pnl"]["byStrategy"][k][-1],
                                                abs=1.0), (k, c)
            s = sum(cb["pnl"]["byStrategy"][k][-1]
                    for k in ("rv", "mr", "momentum"))
            n = len(cb["pnl"]["dates"])
            # 누적 끝점끼리의 대사 — 연 환산하면 `bridge` 와 같은 식이다
            assert (s - cb["bridge"]["bookCost"] * n / 252.0) == pytest.approx(
                cb["pnl"]["cum"][-1], rel=5e-3), c

    def test_the_perf_table_reads_the_same_series(self, pay):
        for c in ("0.5", "1.0", "2.0"):
            cb = pay["combined"][c]
            rows = {r["key"]: r for r in cb["perfRows"]}
            for k in ("rv", "mr", "momentum"):
                assert rows[k]["annualPnl"] == pytest.approx(
                    cb["bridge"]["contributions"][k], abs=1.0), (k, c)


class TestCostShare:
    """N2 — 비용 비중 = (신호 자신 + 북 층) / 총이익. KPI 와 알약이 맞아야 한다."""

    def test_kpi_matches_the_breakdown(self, pay):
        for c in ("0.5", "1.0", "2.0"):
            cb = pay["combined"][c]["costBreakdown"]
            kpi = pay["combined"][c]["kpi"]
            assert kpi["costShare"] == pytest.approx(cb["share"], abs=1e-4)
            assert cb["share"] == pytest.approx(
                (cb["ownCost"] + cb["bookCost"]) / cb["gross"], abs=1e-3)
            assert cb["gross"] == pytest.approx(
                kpi["annualPnl"] + cb["ownCost"] + cb["bookCost"], abs=100.0)

    def test_cost_share_agrees_with_the_pills(self, pay):
        """알약 셋의 기울기가 총비용이다 — 그래서 둘이 구조적으로 맞는다."""
        perf = {p["cost"]: p["annualPnl"] for p in pay["combined"]["1.0"]["performance"]}
        slope = (perf[0.5] - perf[2.0]) / 1.5
        cb = pay["combined"]["1.0"]["costBreakdown"]
        assert cb["ownCost"] + cb["bookCost"] == pytest.approx(slope, rel=1e-6)
        # 옛 수(4.3%)로 돌아가면 이 줄이 잡는다
        assert cb["share"] > 0.10, "비용 비중이 다시 「오른 날의 합」 분모로 돌아갔다"

    def test_cost_share_is_not_the_sum_of_up_days(self, pay):
        """★옛 정의는 Σ비용 / Σ(오른 날)이었다 — 분모가 구간 길이로 커지는 수다."""
        cum = pay["combined"]["1.0"]["pnl"]["cum"]
        ups = sum(max(0.0, b - a) for a, b in zip([0.0] + list(cum), cum))
        cb = pay["combined"]["1.0"]["costBreakdown"]
        assert cb["gross"] < ups, "총이익이 「오른 날의 합」이면 안 된다"


class TestAllocationIsReallyErc:
    """N3 — ERC 가 EWMA 공분산에서 **실제로** 나온다(기본값으로 조용히 떨어지지 않는다)."""

    def test_erc_follows_the_covariance_not_a_default(self):
        daily = {"a": [], "b": [], "c": []}
        for t in range(300):
            daily["a"].append(1.0 * ((-1) ** t))
            daily["b"].append(4.0 * ((-1) ** (t // 2)))
            daily["c"].append(10.0 * ((-1) ** (t // 3)))
        w = bp.inter_strategy_weights(["a", "b", "c"], daily, upto=300, tilt=False)
        # 역변동성이면 σ 가 작은 쪽이 가장 큰 몫 → 1/3 균등이 **아니다**
        assert w["erc"]["a"] > w["erc"]["b"] > w["erc"]["c"]
        assert abs(w["erc"]["a"] - 1 / 3) > 0.05, "ERC 가 균등 기본값으로 떨어졌다"

    def test_the_allocator_only_splits_the_overlay(self, pay):
        """D-23 — 배분기가 나누는 것은 MR·Momentum 둘뿐이다."""
        rows = {r["strategy"]: r for r in pay["combined"]["1.0"]["allocation"]["rows"]}
        assert set(rows) <= {"mr", "momentum", "unused"}, rows
        assert "mr" in rows and "momentum" in rows
        for k in ("mr", "momentum"):
            assert rows[k]["assigned"] <= bp.OVERLAY_CAP + 1e-9
        u = pay["scale"]["dv01Unit"]
        assert u["momentum"] < u["mr"], u

    def test_unused_share_is_emitted_and_the_rows_sum_to_one(self, pay):
        rows = pay["combined"]["1.0"]["allocation"]["rows"]
        assert sum(r["final"] for r in rows) == pytest.approx(1.0, abs=1e-3), \
            "천장에 걸려 아무도 못 받은 몫을 안 실으면 도넛의 합이 안 맞는다"
        keys = [r["strategy"] for r in rows]
        if len(keys) > 3:
            assert "unused" in keys


class TestMomentumScale:
    """N4 — 모멘텀 DV01 의 단위·척도. 들여온 델타가 다른 자에 있으면 안 된다."""

    def test_book_dv01_is_the_weight_times_the_scale(self, pay):
        row = [r for r in pay["combined"]["1.0"]["limits"]["rows"]
               if r["key"] == "momentum"][0]
        h = pay["strategy"]["momentum"]["1.0"]["header"]
        want = (h["finalRisk"] * pay["scale"]["bookScale"]
                * pay["scale"]["dv01Unit"]["momentum"]
                * pay["combined"]["1.0"]["kpi"]["riskMult"])
        assert row["value"] == pytest.approx(want, rel=5e-3), (row["value"], want)

    def test_the_legs_sum_to_the_book_dv01(self, pay):
        """다리 둘의 합이 북 척도의 그 수여야 한다 — 두 자가 한 화면에 서면 결함이다."""
        mom = pay["strategy"]["momentum"]["1.0"]["momentum"]
        row = [r for r in pay["strategy"]["momentum"]["1.0"]["limits"]
               if r["key"] == "net"][0]
        assert sum(l["dv01"] for l in mom["holdings"]) == pytest.approx(
            row["value"], rel=1e-2)

    def test_native_sigma_implies_the_ledger_dv01(self, pay):
        """★단위 점검 — 고유 dv01 = σ / 시장σ. 들여온 델타가 1e4 배 틀렸으면 여기 걸린다."""
        u = pay["scale"]["dv01Unit"]["momentum"]
        assert 1e4 < u < 1e7, f"모멘텀 고유 DV01 이 자릿수 밖이다: {u}"


class TestEntryDatesAndReplacements:
    """N5 · N6 — 진입일은 **진짜**이거나 `null` 이다. 교체는 증거가 있다."""

    def test_no_entry_date_is_the_bake_date(self, pay):
        baked = pay["generated"]
        for h in pay["strategy"]["rv"]["1.0"]["rv"]["holdings"]:
            assert h["entryDate"] != baked, "굽는 날짜를 진입일로 적었다"
        for h in pay["strategy"]["momentum"]["1.0"]["momentum"]["holdings"]:
            assert h["entryDate"] in (None, "") or h["entryDate"] != baked

    def test_entry_dates_are_inside_the_period(self, pay):
        per = pay["period"]
        for h in pay["strategy"]["rv"]["1.0"]["rv"]["holdings"]:
            assert h["entryDate"] is None or h["entryDate"] <= per["to"]

    def test_replacements_exist_with_evidence(self, pay):
        assert pay["rvBook"]["replacements"] > 0, \
            "교체 규칙이 한 번도 안 돌았으면 돈다고 적지 않는다"
        kinds = [t["kind"] for t in pay["strategy"]["rv"]["1.0"]["trades"]]
        assert "교체" in kinds, kinds

    def test_trade_rows_carry_kind_and_amount_keys(self, pay):
        for k in ("rv", "mr", "momentum"):
            for t in pay["strategy"][k]["1.0"]["trades"]:
                assert "kind" in t and "amount" in t, t
                assert t["kind"] in (None, "진입", "청산", "교체"), t


class TestOnePeriod:
    """N7 — 지표와 그림이 **같은 구간**이다."""

    def test_series_span_the_whole_period(self, pay):
        per = pay["period"]
        c = pay["combined"]["1.0"]
        assert len(c["pnl"]["dates"]) == per["bars"]
        assert c["pnl"]["dates"][0] == per["from"]
        assert c["pnl"]["dates"][-1] == per["to"] == pay["asof"]
        for k in ("rv", "mr", "momentum"):
            assert len(c["pnl"]["byStrategy"][k]) == per["bars"]
            s = pay["strategy"][k]["1.0"]
            assert len(s["pnl"]["dates"]) == per["bars"]
            assert len(s["drawdown"]["dates"]) == per["bars"]

    def test_the_period_is_stated(self, pay):
        assert pay["period"]["bars"] > 700
        assert pay["period"]["from"] in pay["period"]["note"]


class TestDecisionLines:
    """패널마다 한 줄. 틀은 코드에, 수는 자료에서 [§3]."""

    FIVE = ("allocation", "limits", "marketVol", "pnl")

    def test_combined_lines_exist_and_are_short(self, pay):
        dl = pay["combined"]["1.0"]["decisionLines"]
        for k in self.FIVE:
            assert dl.get(k), k
            # ★`pnl` 만 천장이 다르다 — 누적과 연 환산을 **둘 다** 적고
            #  RV 쪼개기까지 안으로 들어간다 [OWNER P2].
            assert len(dl[k]) <= (140 if k == "pnl" else 95), (k, len(dl[k]))
            # 변수명·기호를 화면에 세우지 않는다
            for bad in ("**", "D_s", "dv01", "None", "null"):
                assert bad not in dl[k], (k, bad)

    def test_the_strategy_tabs_carry_their_header_line(self, pay):
        want = {"rv": "rvHoldings", "mr": "mrHoldings", "momentum": "momHoldings"}
        for k, key in want.items():
            dl = pay["strategy"][k]["1.0"]["decisionLines"]
            assert dl.get(key), (k, dl)
            assert " · " in dl[key], dl[key]

    def test_the_lines_carry_the_real_numbers(self, pay):
        """★수가 코드에 박혀 있으면 적재물과 갈린다 — 같은 수인지 본다."""
        cb = pay["combined"]["1.0"]
        dl = cb["decisionLines"]
        assert "%d장" % cb["rvBook"]["lots"] in \
            pay["strategy"]["rv"]["1.0"]["decisionLines"]["rvHoldings"]
        assert "%.2f억" % (cb["bridge"]["combined"] / 1e8) in dl["pnl"]
        assert "%.0f분위" % cb["marketVol"]["statePct"] in dl["marketVol"]


class TestTrades3m:
    """P5 — 전략마다 최근 3개월 체결. 빈 칸은 `None` 이고 0 이 아니다."""

    def test_every_strategy_carries_the_window_and_its_count(self, pay):
        from pf0.bookpipe_build import _three_months_before
        asof = pay["asof"]
        lo = _three_months_before(asof)
        for k in ("rv", "mr", "momentum"):
            sp = pay["strategy"][k]["1.0"]
            rows = sp["trades_3m"]
            assert sp["trades_3m_count"] == len(rows), k
            assert all(r["date"] >= lo for r in rows), (k, lo)
            assert [r["date"] for r in rows] == sorted(
                (r["date"] for r in rows), reverse=True), k
            for r in rows:
                for v in r.values():
                    assert v != 0, (k, r)          # 0 은 「안 쟀다」의 자리가 아니다

    def test_mr_says_why_it_is_empty(self, pay):
        sp = pay["strategy"]["mr"]["1.0"]
        assert sp["trades_3m"] == [] and sp["trades_3m_note"]


class TestRvUnhedged:
    """P1b — RV 손익은 **무헤지 현금 북**의 것이다 [D-17]."""

    def test_the_payload_proves_there_is_no_irs_hedge(self, pay):
        rb = pay["rvBook"]
        assert rb["pnlMethod"] == "unhedgedCash", rb["pnlMethod"]
        assert rb["hedged"] is False
        assert rb["fundingSeries"] and "call" in rb["fundingSeries"]

    def test_the_series_moves_with_falling_rates(self, pay):
        """검산① — −Δ(국고 3Y)와의 상관이 **분명히 양수**."""
        c = pay["rvBook"]["corrNegDKtb3y"]
        assert c is not None and c > 0.3, c

    def test_net_carry_matches_the_arithmetic(self, pay):
        """검산② — 연 순캐리 ≈ 1,000억 × (평균수익률 − 조달금리)."""
        rb = pay["rvBook"]
        want = bp.CASH_LIMIT * (rb["avgYieldPct"] - rb["avgFundingPct"]) / 100.0
        parts = pay["strategy"]["rv"]["1.0"]["rvParts"]
        ann = bp.BARS / len(parts["dates"])
        got = parts["carry"][-1] * ann
        assert got == pytest.approx(want, rel=0.05), (got, want)

    def test_the_split_is_three_pieces_with_its_own_labels(self, pay):
        parts = pay["strategy"]["rv"]["1.0"]["rvParts"]
        assert parts["method"] == "unhedgedCash"
        assert parts["labels"] == {"carry": "순캐리", "rate": "금리 변동",
                                   "spread": "스프레드 변동"}
        assert parts["spread"] and parts["roll"] == []
        assert "헤지" in parts["note"]              # 「헤지가 없다」를 적는다


class TestPnlLineIsCumulativeFirst:
    """P2 — 줄의 머리 수가 차트 오른끝 라벨과 **같은 자**여야 한다."""

    def test_the_line_leads_with_the_chart_label_number(self, pay):
        for c in ("0.5", "1.0", "2.0"):
            cb = pay["combined"][c]
            line = cb["decisionLines"]["pnl"]
            assert line.startswith("누적 "), line
            want = f"누적 {cb['pnl']['cum'][-1] / 1e8:+.2f}억"
            assert line.startswith(want), (want, line[:30])
            # 연 환산은 괄호 안에 **같이** 선다
            assert f"(연 {cb['kpi']['annualPnl'] / 1e8:+.2f}억)" in line, line
