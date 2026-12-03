# -*- coding: utf-8 -*-
"""시뮬레이션의 불변식 (2026-12-03). **SQL 을 안 탄다.**

지시가 못박은 것:

    ①  변동성 배율 0 · 무드리프트면 **출발이 그대로** 재현된다
    ②  심은 결함(0주차에 배분을 얼림)이 **적어도 한 시험을 빨갛게** 만든다
    ③  구운 JSON 이 자기 자신과 맞는다(해시 · 경로 수 · 분위수 차례)

★①은 방법 2 에 맞게 **읽는다**: 이 판은 커브를 안 돌리고 슬리브 손익을 뽑으므로,
 「변동성 0」의 자리에 해당하는 것은 **손익이 전부 0 인 자료**다. 그때 경로의
 손익도 0 이고 낙폭도 0 이어야 한다 — 배분 층이 없는 수를 지어내지 않는다는 뜻이다.
"""
from __future__ import annotations

import json
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
JSON_PATH = ROOT / "src" / "data" / "portfolio-sim.json"
KEYS = ["rv", "mr", "momentum"]


@pytest.fixture(scope="module")
def sim():
    if not JSON_PATH.is_file():
        pytest.skip("portfolio-sim.json 이 없습니다")
    d = json.loads(JSON_PATH.read_text(encoding="utf-8"))
    if not d.get("ready"):
        pytest.skip("시뮬레이션이 아직 안 구워졌습니다")
    return d


@pytest.fixture(scope="module")
def mod():
    from scripts import portfolio_sim

    return portfolio_sim


def test_1_hash_and_shape(sim, mod):
    assert sim["hash"] == mod.digest(sim), "hash 가 몸통과 안 맞아요"
    assert sim["method"] in (1, 2)
    assert sim["methodNote"], "어느 방법으로 돌았는지 화면이 말해야 한다"
    assert sim["keys"] == KEYS
    assert sim["scenarios"], "시나리오가 없다"


def test_2_percentiles_are_ordered_and_paths_are_reported(sim):
    """분위수가 뒤집히면 그림의 수염이 거짓말이 된다. 경로 수도 **실제로** 적는다."""
    for sc in sim["scenarios"]:
        for hk, h in sc["horizons"].items():
            p = h["pnl"]
            assert p["5"] <= p["25"] <= p["50"] <= p["75"] <= p["95"], (sc["key"], hk)
            m = h["mdd"]
            assert m["5"] <= m["50"] <= m["95"], (sc["key"], hk)
            assert h["paths"] >= 1000, "경로가 너무 적다: {}".format(h["paths"])
            assert 0.0 <= h["lossProb"] <= 1.0
            for k in KEYS:
                s = h["sleeves"][k]
                assert s["5"] <= s["25"] <= s["50"] <= s["75"] <= s["95"], (k, hk)


def test_3_calmar_is_median_pnl_over_median_mdd(sim):
    """머리 툴팁이 그렇게 적는다 — 식이 맞는지 여기서 다시 센다."""
    for sc in sim["scenarios"]:
        for hk, h in sc["horizons"].items():
            med_p, med_m = h["pnl"]["50"], h["mdd"]["50"]
            want = round(med_p / med_m, 3) if med_m > 0 else None
            assert h["calmar"] == want, (sc["key"], hk, h["calmar"], want)


def test_4_zero_input_produces_zero_path(mod):
    """①  손익이 전부 0 이면 경로도 0 — 배분 층이 없는 수를 지어내지 않는다."""
    from scripts.pf0 import allocate as al

    n = 252
    keys = list(KEYS)
    zero = {k: [0.0] * n for k in keys}
    warm = {k: [0.0] * al.VOL_LOOKBACK for k in keys}
    r = mod.run_path(keys, ["2026-01-{:02d}".format(1 + i % 28) for i in range(n)],
                     zero, warm=warm, al=al)
    assert all(x == 0.0 for x in r["daily"]), "0 자료에서 손익이 났다"
    assert mod.mdd_of(r["daily"]) == 0.0


def test_5_allocation_is_dynamic_not_frozen(sim):
    """②  배분이 **정말 움직인다.** 0주차에 얼었으면 주간 몫이 상수다."""
    for sc in sim["scenarios"]:
        weeks = [w for w in (sc["horizons"]["1y"]["weightWeeks"] or [])
                 if w.get("share")]
        assert weeks, (sc["key"], "주간 비중이 없다")
        changes = max(
            sum(1 for i in range(1, len(weeks))
                if weeks[i]["share"][k] != weeks[i - 1]["share"][k])
            for k in KEYS)
        assert changes >= 3, (
            "{}: 비중이 1년 내내 {}번만 바뀌었다 — 배분이 얼어 있다"
            .format(sc["key"], changes))


def test_6_planted_defect_frozen_allocation_goes_red():
    """②  **심은 결함** — 0주차 비중으로 얼리면 ⑤ 가 빨개진다.

    실제로 얼려 보고, 위 시험이 그것을 잡는지 여기서 못박는다.
    """
    share = {k: 1.0 / len(KEYS) for k in KEYS}
    frozen = {
        "scenarios": [{
            "key": "base",
            "horizons": {"1y": {"weightWeeks": [
                {"week": i + 1, "share": dict(share), "bands": None}
                for i in range(52)]}},
        }],
    }
    with pytest.raises(AssertionError):
        test_5_allocation_is_dynamic_not_frozen(frozen)


def test_6b_an_inert_stop_is_reported_not_hidden(sim):
    """스톱이 한 번도 안 걸리면 **그 사실이 적혀 있어야** 한다.

    ★조용히 0% 를 내면 보는 사람이 「스톱이 지켜 줬다」로 읽는다. 실제로는 문턱이
     북의 척도보다 훨씬 멀어서 **걸릴 수가 없는** 것이고, 그 둘은 다른 말이다.
    """
    inert = all(sc["horizons"][h]["stopProb"] == 0.0
                for sc in sim["scenarios"] for h in sc["horizons"])
    if inert:
        assert any("한 번도 안 걸려요" in a for a in sim["assumptions"]), (
            "스톱이 한 번도 안 걸리는데 그 사실이 가정 목록에 없다")


def test_7_rebalance_and_buffer_are_reported(sim):
    """「재배분 횟수 / 52주 · 버퍼로 건너뛴 주」를 화면이 적어야 한다."""
    for sc in sim["scenarios"]:
        rb = sc["horizons"]["1y"]["rebalance"]
        assert rb["weeks"] > 0
        assert 0 <= rb["median"] <= rb["weeks"] + 1
        assert rb["skippedMedian"] >= 0
        assert rb["median"] + rb["skippedMedian"] >= rb["weeks"] - 2, (
            "친 주 + 건너뛴 주가 전체 주와 안 맞는다: {}".format(rb))
        assert 0.0 <= sc["horizons"]["1y"]["stopProb"] <= 1.0


def test_8_scenarios_are_not_invented(sim):
    """지어낸 시나리오가 없다 — 방법 2 는 **실재한 창**으로만 조건을 건다."""
    keys = {sc["key"] for sc in sim["scenarios"]}
    assert "base" in keys
    for sc in sim["scenarios"]:
        assert sc["note"], "{}: 어떻게 뽑았는지 안 적혀 있다".format(sc["key"])
    if sim["method"] == 2:
        assert not ({"bull", "bear"} & keys), (
            "방법 2 에서 Bull/Bear 를 만들었다 — 그건 과거를 보고 라벨을 붙인 것이다")
        assert any("Bull/Bear" in a for a in sim["assumptions"]), (
            "Bull/Bear 를 왜 안 만들었는지가 안 적혀 있다")


def test_9_no_sharpe_and_no_markdown(sim):
    blob = json.dumps(sim, ensure_ascii=False)
    assert "sharpe" not in blob.lower(), "샤프가 남아 있다"
    assert "**" not in blob, "마크다운 강조가 남아 있다"
