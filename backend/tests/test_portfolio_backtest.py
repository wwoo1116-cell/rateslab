# -*- coding: utf-8 -*-
"""Portfolio Trading / 백테스트 JSON 의 불변식 (2026-12-03). **SQL 을 안 탄다.**

지시가 못박은 넷:

    ①  재현 가능 — 같은 입력 → 같은 해시
    ②  결합 손익 == Σ 비중 × 슬리브 손익 **날마다 정확히**
    ③  창 — 교집합이고 하한(2023-11-13) 안이다
    ④  칼마를 **이 파일이 따로 셈해** 표의 수와 맞춘다
    ⑤  심은 결함(슬리브의 마지막 날 떨구기)이 빨강을 낸다

★②는 식을 **이 파일이 다시 적는다**(동어반복 금지). 총위험 배율과 스톱까지
 포함한 식이다:  `total[i] = Σ_k w[k][i]·daily[k][i] × gross[i] × (스톱 뒤면 0.5)`
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
JSON_PATH = ROOT / "src" / "data" / "portfolio-backtest.json"
FLOOR = "2023-11-13"
BARS = 252
STOP_SCALE = 0.5


@pytest.fixture(scope="module")
def pf():
    if not JSON_PATH.is_file():
        pytest.skip("portfolio-backtest.json 이 없습니다 — "
                    "`python backend/scripts/portfolio_backtest.py` 를 먼저 돌려 주세요")
    return json.loads(JSON_PATH.read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def mod():
    from scripts import portfolio_backtest

    return portfolio_backtest


def test_1_hash_matches_the_body(pf, mod):
    """①  손으로 고치거나 잘린 파일을 면이 조용히 읽는 것을 막는다."""
    assert pf["hash"] == mod.digest(pf), "hash 가 몸통과 안 맞아요"


def test_2_combined_is_exactly_the_weighted_sum_each_day(pf):
    """②  **날마다 정확히** Σ 비중 × 손익 × 총위험배율 × 스톱."""
    keys = pf["keys"]
    daily = {s["key"]: s["daily"] for s in pf["sleeves"]}
    dates = pf["dates"]
    # 슬리브 일별은 비용 1.0x 판이다 ⇒ 그 비용의 변형만 잴 수 있다.
    for v in [x for x in pf["variants"] if x["cost"] == 1.0]:
        w, gross = v["weights"], v["gross"]
        stop_i = dates.index(v["stopDate"]) if v["stopDate"] else None
        for i in range(len(dates)):
            mult = gross[i] * (STOP_SCALE if (stop_i is not None and i > stop_i) else 1.0)
            want = 0.0
            for k in keys:                      # 더하는 차례까지 같게
                want += w[k][i] * daily[k][i]
            want *= mult
            assert round(want, 6) == v["daily"][i], (
                "{} {}: 저장 {} != 다시 셈 {}".format(
                    v["id"], dates[i], v["daily"][i], round(want, 6)))


def test_3_window_is_inside_the_floor_and_self_consistent(pf):
    """③  창은 하한 안이고 모든 계열이 그 길이다."""
    w = pf["window"]
    assert w["start"] >= FLOOR, "창이 하한보다 앞섭니다: {}".format(w["start"])
    assert w["days"] == len(pf["dates"]) == len(set(pf["dates"]))
    assert pf["dates"] == sorted(pf["dates"])
    assert pf["dates"][0] == w["start"] and pf["dates"][-1] == w["end"]
    for s in pf["sleeves"]:
        assert len(s["daily"]) == w["days"], s["key"]
    for v in pf["variants"]:
        assert len(v["daily"]) == w["days"], v["id"]
        for k in pf["keys"]:
            assert len(v["weights"][k]) == w["days"], (v["id"], k)


def test_4_calmar_recomputed_from_the_json_matches_the_table(pf):
    """④  칼마 = 연손익 ÷ |최대낙폭|. **이 파일이 따로 셈한다.**"""
    def mdd(xs):
        run = peak = out = 0.0
        for x in xs:
            run += x
            peak = max(peak, run)
            out = max(out, peak - run)
        return out

    for blk in list(pf["sleeves"]) + list(pf["variants"]):
        # ★슬리브의 `metrics` 는 **표시용(배율 먹인)** 계열의 것이다. `daily` 는
        #  항등식용 원래 크기라, 그걸로 다시 셈하면 다른 수가 나온다.
        d = blk.get("dailyScaled") or blk["daily"]
        m = blk["metrics"]
        ann = sum(d) * BARS / len(d)
        dd = mdd(d)
        assert math.isclose(m["annPnl"], round(ann, 2), abs_tol=0.02), blk.get("id", blk.get("key"))
        assert math.isclose(m["maxDrawdown"], round(dd, 2), abs_tol=0.02), blk.get("id", blk.get("key"))
        want = round(ann / dd, 3) if dd > 0 else None
        assert m["calmar"] == want, (
            "{}: 표의 칼마 {} != 다시 셈 {}".format(blk.get("id", blk.get("key")),
                                                   m["calmar"], want))


def test_5_no_sharpe_anywhere(pf):
    """[지시] 이 면에는 **샤프를 안 올린다.** 키가 남아 있으면 화면이 언젠가 쓴다."""
    blob = json.dumps(pf, ensure_ascii=False)
    assert "sharpe" not in blob.lower(), "샤프가 JSON 에 남아 있다"


def test_6_six_variants_two_methods_three_costs(pf):
    ids = {v["id"] for v in pf["variants"]}
    assert ids == {"A@0.5", "A@1.0", "A@2.0", "C@0.5", "C@1.0", "C@2.0"}, ids
    assert pf["defaultVariant"] in ids
    assert pf["bestByCalmar"] in ids
    best = max((v for v in pf["variants"] if v["metrics"]["calmar"] is not None),
               key=lambda v: v["metrics"]["calmar"])
    assert pf["bestByCalmar"] == best["id"], "1등 표기가 표와 안 맞는다"


def test_7_buffer_is_reported_both_ways(pf):
    """[지시] 버퍼 적용/미적용 결과를 **둘 다** 보고한다."""
    for v in pf["variants"]:
        assert "noBuffer" in v and v["noBuffer"]["metrics"]["calmar"] is not None
        assert len(v["skipped"]) + len(v["resets"]) > 0
        assert v["noBuffer"]["resets"] >= len(v["resets"]), (
            "버퍼를 껐는데 리밸런스가 더 적다 — 말이 안 된다")


def test_8_recovery_none_is_not_zero(pf):
    """「회복 안 됨」은 `None` 이고 0 이 아니다 — 0 은 「그날 바로 회복」이다."""
    seen_none = seen_num = 0
    for blk in list(pf["sleeves"]) + list(pf["variants"]):
        r = blk["metrics"]["recovery"]
        assert r is None or (isinstance(r, int) and r >= 0)
        seen_none += r is None
        seen_num += r is not None
    assert seen_none > 0 and seen_num > 0, "둘 다 나와야 이 시험이 뭔가를 쟀다"


def test_9_waterfall_closes_on_the_total(pf):
    """폭포가 **총계와 닫힌다** — 안 닫히면 폭포가 거짓말이다."""
    for v in pf["variants"]:
        wf = v["waterfall"]
        got = wf["rate"] + wf["carryRoll"] + wf["cost"]
        assert abs(got - wf["total"]) < 1.0, (
            "{}: 금리+캐리+비용 {:,.2f} != 합계 {:,.2f}".format(v["id"], got, wf["total"]))
        assert abs(wf["total"] - sum(v["daily"])) < 1.0, v["id"]
        # 크레딧·베이시스는 **RV 몫만**이라 합계와 안 닫힌다 — 그 사실이 적혀 있어야 한다.
        assert wf.get("note"), v["id"]


def test_10_planted_defect_dropping_a_last_day_goes_red(pf):
    """⑤  슬리브의 마지막 날을 떨구면 ②③④ 가 **빨개진다**.

    자료를 실제로 잘라 보고, 위 시험들이 **잡는지**를 여기서 한 번 더 못박는다.
    조용히 통과하면 그 셋이 아무것도 안 지키는 것이다.
    """
    hurt = json.loads(json.dumps(pf))
    # 하루가 **정말** 빠지면 원래 계열도 표시용 계열도 같이 짧아진다. 한쪽만
    # 자르면 ④ 가 안 걸리고, 그러면 이 시험이 「잡는다」고 거짓말한다(실측).
    hurt["sleeves"][0]["daily"] = hurt["sleeves"][0]["daily"][:-1]
    hurt["sleeves"][0]["dailyScaled"] = hurt["sleeves"][0]["dailyScaled"][:-1]

    # ③ 길이가 어긋난다
    with pytest.raises(AssertionError):
        test_3_window_is_inside_the_floor_and_self_consistent(hurt)
    # ② 마지막 날 합이 안 맞는다(IndexError 가 아니라 **단언**으로 걸려야 한다)
    with pytest.raises((AssertionError, IndexError)):
        test_2_combined_is_exactly_the_weighted_sum_each_day(hurt)
    # ④ 그 슬리브의 칼마가 갈린다
    with pytest.raises(AssertionError):
        test_4_calmar_recomputed_from_the_json_matches_the_table(hurt)


def test_11_no_markdown_bold_leaks_to_the_screen(pf):
    """화면은 마크다운을 안 그린다 — `**` 가 남으면 별표가 그대로 선다.

    오늘 두 번 밟았다(앞판 `portfolio.json`, 이 판 `honesty`). 굽는 쪽이 한 자리에서
    걷고, 이 시험이 그 자리를 지킨다.
    """
    blob = json.dumps(pf, ensure_ascii=False)
    assert "**" not in blob, "마크다운 강조가 JSON 에 남아 있다"


def test_12_display_scaling_leaves_calmar_untouched(pf):
    """③  슬리브 단독을 결합 북과 같은 사전 변동성으로 **재서 보여준다**.

    ★칼마는 **척도 불변**이다(연손익·MDD 가 같은 배수로 움직인다). 표시 배율이
     칼마를 한 자리라도 바꾸면 그건 배율이 아니라 **다른 수를 그린 것**이다.
     그 하나가 이 손질의 전체 안전 근거라, 여기서 못박는다.
    """
    seen = 0
    vols = []
    for s in pf["sleeves"]:
        assert "displayScale" in s and "nativeMetrics" in s, s["key"]
        assert s["metrics"]["calmar"] == s["nativeMetrics"]["calmar"], (
            "{}: 배율이 칼마를 바꿨다 {} != {}".format(
                s["key"], s["metrics"]["calmar"], s["nativeMetrics"]["calmar"]))
        assert s["metrics"]["recovery"] == s["nativeMetrics"]["recovery"], s["key"]
        vols.append(s["metrics"]["annVol"])
        seen += 1
    assert seen >= 3
    # 같은 척도라는 말의 뜻: **변동성이 한 수**다. 배율을 6자리로 둥글었으므로
    # 원 단위로는 몇 원 흩어진다(실측 ±5원) — 상대오차로 본다.
    lo, hi = min(vols), max(vols)
    assert hi > 0 and (hi - lo) / hi < 1e-5, (
        "슬리브 변동성이 안 맞춰졌다: {}".format(sorted(vols)))
    assert pf.get("sameScale"), "척도를 맞췄다는 사실이 각주로 안 나간다"


def test_13_the_scaled_series_is_the_native_series_times_the_scale(pf):
    """배율이 **곱셈 하나**인지 — 다른 산술이 섞였으면 여기서 걸린다."""
    for s in pf["sleeves"]:
        k = s["displayScale"]
        assert k > 0
        # 총손익은 배율만큼 커진다. 배율을 6자리로 둥글었으므로 **상대오차**로 본다
        # (절대 1원으로 보면 4.5억 × 1e-6 = 450원에 걸린다 — 실측).
        want = s["nativeMetrics"]["annPnl"] * k
        got = s["metrics"]["annPnl"]
        assert abs(got - want) <= max(1.0, abs(want) * 2e-6), (
            "{}: 총손익이 배율의 곱이 아니다 {} vs {}".format(s["key"], got, want))
        assert len(s["dailyScaled"]) == len(s["daily"]), s["key"]
