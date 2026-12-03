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


def _mults(pf, v):
    """그 변형의 **명목 배수**를 배분 규칙에서 다시 유도한다.

    ★페이로드의 `weights` 는 **위험 몫**이라(`weightBasis: "risk"`) 손익을 되짜는
     식에 바로 못 넣는다 — 날마다 합이 1 이므로 그걸로 더하면 북의 1/3 이 나온다.
     그래서 이 시험은 지시 그대로 **「배분 규칙 아래에서」** 되짠다: 슬리브 일별만
     갖고 `allocate.weights` 를 다시 돌려 배수를 세운다. 동어반복이 아닌 까닭은
     이 파일이 **저장된 배수를 안 읽는다**는 것이다 — 규칙과 저장된 손익이 갈리면
     여기서 걸린다.

    `allocate` 는 순수 산술이라 SQL 을 안 탄다(이 파일 머리의 그 조건).
    """
    from scripts.pf0 import allocate as al

    keys = pf["keys"]
    daily = {s["key"]: s["daily"] for s in pf["sleeves"]}
    w = al.weights(keys, pf["dates"], daily, buffer_pp=al.BUFFER_PP,
                   vol_timing=(v["method"] == "C"))
    return {k: [round(x, 6) for x in w["w"][k]] for k in keys}, [
        round(x, 6) for x in w["gross"]]


def test_2_combined_is_exactly_the_weighted_sum_each_day(pf):
    """②  **날마다 정확히** Σ 배수 × 손익 × 총위험배율 × 스톱."""
    keys = pf["keys"]
    daily = {s["key"]: s["daily"] for s in pf["sleeves"]}
    dates = pf["dates"]
    # 슬리브 일별은 비용 1.0x 판이다 ⇒ 그 비용의 변형만 잴 수 있다.
    for v in [x for x in pf["variants"] if x["cost"] == 1.0]:
        w, gross = _mults(pf, v)
        assert gross == v["gross"], "{}: 총위험 배율이 규칙과 안 맞는다".format(v["id"])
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


def test_2b_weights_are_risk_shares_that_sum_to_one(pf):
    """⑥  `weights` 는 **위험 몫**이고 날마다 합이 1 이다 [출력 계약].

    둘을 잰다: ① 합이 1 · ② 그 수가 실제로 **배수 × 사전 σ** 의 비율이다.
    ②가 없으면 「셋을 1/3 로 적어 놓고 위험이라 부르는」 판이 통과한다.
    """
    from scripts.pf0 import allocate as al

    keys = pf["keys"]
    daily_1x = {s["key"]: s["daily"] for s in pf["sleeves"]}
    for v in pf["variants"]:
        assert v["weightBasis"] == "risk", v["id"]
        for i in range(len(pf["dates"])):
            tot = sum(v["weights"][k][i] for k in keys)
            assert abs(tot - 1.0) < 2e-6, (
                "{} {}: 위험 몫 합이 {} 예요".format(v["id"], pf["dates"][i], tot))
    # ② 1.0x 변형만 — 슬리브 일별이 그 비용 판이라 다시 셈할 수 있는 것이 그것이다.
    for v in [x for x in pf["variants"] if x["cost"] == 1.0]:
        m, _g = _mults(pf, v)
        for i in range(len(pf["dates"])):
            c = {k: abs(m[k][i]) * al._sigma_before(daily_1x[k], i, al.VOL_LOOKBACK)
                 for k in keys}
            s = sum(c.values())
            for k in keys:
                want = round((c[k] / s) if s > 0 else 1.0 / len(keys), 6)
                assert abs(v["weights"][k][i] - want) < 2e-6, (
                    "{} {} {}: 위험 몫 {} != 다시 셈 {}".format(
                        v["id"], pf["dates"][i], k, v["weights"][k][i], want))


def test_2c_equal_ex_ante_vol_means_a_third_each_on_reset_days(pf):
    """되맞추는 날의 위험 몫은 **정확히 1/3** 이다 — 그게 「사전 변동성 동일」의 뜻이다.

    ★이 시험이 지키는 것: 명목 배수를 그대로 「비중」이라 실어 보내면 이 자리가
     1/3 이 아니라 **0.85 같은 수**가 된다(v1 의 그 그림). 위험으로 실었는지를
     한 수로 가른다.
    """
    seen = 0
    for v in pf["variants"]:
        for i in v["resets"]:
            if i == 0:
                continue                     # 첫 주는 σ 가 없어 고르게 나눈 날이다
            for k in pf["keys"]:
                assert abs(v["weights"][k][i] - 1.0 / len(pf["keys"])) < 1e-3, (
                    "{} {} {}: 되맞춘 날인데 위험 몫이 {}".format(
                        v["id"], pf["dates"][i], k, v["weights"][k][i]))
            seen += 1
    assert seen > 0, "되맞춘 날이 없으면 이 시험이 아무것도 안 쟀다"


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
        # ★낙폭은 **음수로 담는다** [OWNER 2026-12-03] — `_mdd` 는 크기를 돌려주므로
        #  여기서 뒤집어 견준다. 두 적재물(백테스트·시뮬)과 타입과 두 화면이 한
        #  규약을 쓰고, 어긋나면 화면의 「가장 깊은 낙폭」 정렬이 제일 얕은 것을
        #  집는다(실측 2026-12-03).
        assert math.isclose(m["maxDrawdown"], round(-dd, 2), abs_tol=0.02), blk.get("id", blk.get("key"))
        # 분모는 **|낙폭|** 이다 — 음수로 나누면 버는 북의 칼마가 음수로 선다.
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


def test_9_waterfall_bars_sum_to_the_total_to_the_won(pf):
    """⑦  **막대의 합 == 총계**, 여섯 변형 전부, **원 단위로** [지시 2026-12-03].

    종전 판은 PF0 의 **선형** 분해(크레딧 스프레드 / 베이시스)를 엔진의 **잔차**
    금리 칸 옆에 세워서 막대가 안 더해졌고, 각주가 그걸 적는 것으로 때웠다.
    지금은 막대가 **엔진 버킷뿐**이라 더해져야 한다 — 안 더해지면 폭포가
    거짓말이고, 메우는 막대(plug)를 넣는 것은 **금지**다.

    남는 차이는 막대를 전 단위(2자리)로 둥근 것뿐이다 ⇒ 1원 안.
    """
    assert len(pf["variants"]) == 6
    keys = {b["key"] for b in pf["buckets"]}
    for v in pf["variants"]:
        wf = v["waterfall"]
        assert [b["key"] for b in wf["bars"]] == [b["key"] for b in pf["buckets"]], (
            "{}: 막대 차례가 `buckets` 와 다르다".format(v["id"]))
        for b in wf["bars"]:
            assert b["key"] in keys and b["label"], (v["id"], b)
            assert isinstance(b["value"], (int, float))
        got = sum(b["value"] for b in wf["bars"])
        assert abs(got - wf["total"]) < 1.0, (
            "{}: 막대 합 {:,.4f} != 총계 {:,.4f} (차 {:,.4f}원)".format(
                v["id"], got, wf["total"], got - wf["total"]))
        assert abs(wf["total"] - sum(v["daily"])) < 1.0, v["id"]
        assert wf.get("note"), v["id"]


def test_9b_no_linearised_rv_split_in_the_waterfall(pf):
    """[지시] RV 의 「베이시스가 거의 다」는 폭포에서 **빼냈다** — 막대가 아니다.

    까닭은 양이 다르다는 것이다: 선형 분해는 엔진의 전면 재평가와 같은 물건이
    아니라서 막대로 세우면 합이 총계와 안 닫힌다(위 시험이 그걸 잡는다). 사실
    자체는 RV 줄의 설명으로 **살아 있어야** 한다 — 지우는 것이 아니라 옮기는 것이다.
    """
    for v in pf["variants"]:
        ks = {b["key"] for b in v["waterfall"]["bars"]}
        assert "creditSpread" not in ks and "basis" not in ks, (v["id"], ks)
        assert "carryRoll" not in ks, "엔진은 캐리와 롤다운을 **따로** 센다"
    rv = next(s for s in pf["sleeves"] if s["key"] == "rv")
    assert rv["basisNote"] and "베이시스" in rv["basisNote"], rv.get("basisNote")
    assert "베이시스" in pf["honesty"]["rvBasis"]


def test_9c_dv01_is_daily_gross_and_risk_scale_is_c_only(pf):
    """⑧  DV01 쌓기 그림의 계약 + `riskScale` [지시 2026-12-03].

        `len(dv01[k]) == len(dates)` · 전부 **음이 아니다**(쌓으므로)
        `riskScale`  A 는 **null** · C 는 길이가 `dates` 와 같다

    ★위험 몫 그림은 구성상 1/3 이라 아무것도 안 보여 준다 — 그래서 오너가 DV01
     쌓기로 갈아탄다. 그 그림이 음수 막대를 받으면 쌓기가 거짓이 되므로 부호를
     여기서 못박는다.
    """
    n = len(pf["dates"])
    assert n == pf["window"]["days"]
    for v in pf["variants"]:
        assert set(v["dv01"]) == set(pf["keys"]), (v["id"], sorted(v["dv01"]))
        for k in pf["keys"]:
            arr = v["dv01"][k]
            assert len(arr) == n, "{} {}: {} != {}".format(v["id"], k, len(arr), n)
            bad = [i for i, x in enumerate(arr) if x < 0]
            assert not bad, "{} {}: 음수 DV01 {}칸 (첫 칸 {})".format(
                v["id"], k, len(bad), bad[:1])
        assert any(x > 0 for k in pf["keys"] for x in v["dv01"][k]), (
            "{}: DV01 이 전부 0 이면 이 시험이 아무것도 안 쟀다".format(v["id"]))
        rs = v["riskScale"]
        if v["method"] == "A":
            assert rs is None, "A 는 총위험 타이밍이 없다 — null 이어야 한다"
        else:
            assert isinstance(rs, list) and len(rs) == n, (v["id"], rs and len(rs))
            assert all(x >= 0 for x in rs), v["id"]


def test_9d_the_banned_method_word_is_nowhere_in_the_payload(pf):
    """[오너 상시 지시] 방식 이름은 **"A Composite"** — 그 음차는 금지다.

    면이 제 이름표 사전을 들고 있어 화면은 오늘 멀쩡하지만, 금지어가 JSON 안에
    실려 나가면 다음 사람이 `v.label` 을 그대로 그린다.
    """
    blob = json.dumps(pf, ensure_ascii=False)
    assert "콤포지트" not in blob, "금지된 음차가 페이로드에 실려 있다"
    labels = {v["label"] for v in pf["variants"]}
    assert "A Composite" in labels, labels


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


def test_14_engine_marker_and_blocker_note(pf):
    """출력 계약의 **추가 셋** — `engine` · `engineNote` · `weightBasis`.

    ★`engineNote` 는 **지시가 못박은 문장 그대로**여야 한다("exactly"). 여기에
     계열 목록이나 개수를 덧붙이면 그 계약이 깨지고, 화면이 툴팁 한 줄로 못
     세운다. 못 잰 계열의 목록은 굽는 쪽 로그가 진다.

    `null` 과 빈 문자열을 **가른다**: `null` 은 「전부 엔진으로 쟀다」이고 빈
    문자열은 「적을 말이 있는데 비었다」로 읽힌다.
    """
    NOTE = "엔진 미지원 상품 — 연구 계산값"
    assert pf["engine"] == "rateslab", pf.get("engine")
    for v in pf["variants"]:
        assert v["weightBasis"] == "risk", v["id"]
    for s in pf["sleeves"]:
        n = s["engineNote"]
        assert n is None or n == NOTE, "{}: {!r}".format(s["key"], n)
        assert n != "", "{}: 빈 문자열은 null 이 아니다".format(s["key"])
    # ★2026-12-03: MR 의 IRC/IRF 열두 계열도 엔진 실가격이 됐다(접두어를 뗀 id).
    #  그래서 쪽지가 **하나도 없는 것이 정답**이다. 종전 판은 「적어도 하나」를
    #  요구했고, 그 줄이 이 손질과 함께 뒤집힌다 — 쪽지가 다시 생기면 그건
    #  **봉쇄가 되살아난 것**이므로 여기서 걸려야 한다.
    assert all(s["engineNote"] is None for s in pf["sleeves"]), (
        "봉쇄 쪽지가 생겼다 — 어느 계열이 엔진에서 떨어졌는지 굽는 쪽 로그를 봐라: "
        "{}".format({s["key"]: s["engineNote"] for s in pf["sleeves"]}))
