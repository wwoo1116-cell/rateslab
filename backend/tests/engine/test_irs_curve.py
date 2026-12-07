# -*- coding: utf-8 -*-
"""Phase-5b tests: spread satellite + curve assembler consistency."""
import json
import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from bigfoot.cd_layer.adapter import BDAYS_PER_Q, policy_path_to_cd  # noqa: E402
from bigfoot.irs_curve.assembler import _cd_avg, engine_contribution  # noqa: E402
from bigfoot.irs_curve import satellite  # noqa: E402

OUT = Path(__file__).resolve().parents[2] / "output"
RAW = Path(__file__).resolve().parents[2] / "data" / "krwswapdata" / "raw"

needs_data = pytest.mark.skipif(
    not (RAW / "krwswapdata.xlsx").exists(),
    reason="company IRS export not present (data/krwswapdata/raw)")


def test_flat_policy_spread_at_mu_flat_forecast():
    """Flat policy path + spread at mu -> flat curve forecast."""
    pol = np.full(44, 2.75)
    for ty in (1, 3, 10):
        for hq in (1, 2, 4):
            assert abs(engine_contribution(pol, ty, hq)) < 1e-12
    ou = {"3y": {"mu_bp": -5.0, "phi_daily": 0.995, "latest": -0.05}}
    for h in (63, 126, 252):
        assert abs(satellite.forecast_path(ou, "3y", h) - (-0.05)) < 1e-15


def test_short_end_handshake_1y_vs_quarterly():
    """The 1y engine contribution must match the cd_layer QUARTERLY
    profile within 2bp (daily-vs-quarterly aggregation consistency)."""
    pol = np.full(44, 2.75)
    pol[4:] += 0.25                      # +25bp step at quarter 4
    cdq = policy_path_to_cd(pol, params={"spread": 0.0})["quarterly"]
    for hq in (1, 2, 4):
        daily_route = engine_contribution(pol, 1, hq)
        q_route = cdq[hq: hq + 4].mean() - cdq[0: 4].mean()
        assert abs(daily_route - q_route) < 0.02, (hq, daily_route, q_route)


def test_cd_avg_terminal_extension():
    """Tenor windows beyond the path end hold the terminal value flat."""
    cd = np.linspace(0.0, 1.0, 4 * BDAYS_PER_Q)
    long_avg = _cd_avg(cd, 0, 10)        # needs 40q, path has 4q
    assert 0.5 < long_avg < 1.0
    assert abs(_cd_avg(np.full(300, 2.0), 0, 10) - 2.0) < 1e-12


@needs_data
def test_ou_fit_sane_and_json_locked():
    """OU parameters are stationary and the shipped json matches a refit
    **on the data it was baked from**.

    [개조 2026-08-25 — 감사록 F2] 종전에는 «오늘 데이터 전량» 재적합과
    비교했다 — 데이터는 아침마다 전진하고 산출물 JSON 은 동결이라, 산출물이
    옳아도 하루만 지나면 적색이 되는 설계였다(실측: 10y μ 0.10bp 드리프트로
    상시 실패). 락은 산출물에 박힌 워터마크(`quotes_as_of`)까지 데이터를
    잘라 재적합해야 정확 대조가 되고, 데이터 전진에 면역이 된다. 신선도는
    별도 단언이 진다 — 90일 넘게 재베이크가 없으면 그때는 진짜로 소리친다.
    """
    import datetime as dt

    from bigfoot.irs_curve.data import load_clean, spreads
    j = json.loads((OUT / "irs_curve_forecast.json").read_text("utf-8"))
    wm = j["quotes_as_of"]
    sp = spreads(load_clean()).loc[:wm]
    assert len(sp), f"데이터가 워터마크({wm})까지 없다 — 베이크와 데이터를 같이 커밋했는가"
    ou = satellite.fit_ou(sp)
    for tenor, p in ou.items():
        assert 0.0 < p["phi_daily"] < 1.0
        assert 0.0 < p["phi_quarterly"] < 1.0
        shipped = j["spread_satellite"]["ou"][tenor]
        assert abs(shipped["mu_bp"] - p["mu_bp"]) < 0.05, tenor
        assert abs(shipped["phi_daily"] - p["phi_daily"]) < 1e-3, tenor
    # ★신선도는 **딴 시험**으로 옮겼다 [2026-12-07].
    #
    # 여기 있던 「90일」 한 줄이 이 시험의 유일한 날짜 의존이었고, 위의 결정적
    # 단정(적재된 OU 모수 == 지금 다시 적합한 값)과 **한 몸으로 묶여** 있었다.
    # 그래서 산출물이 늙으면 「모수가 틀렸다」와 구별할 수 없는 빨강이 났다
    # (실측 2026-12-07: 124일 · 모수는 멀쩡했다). 신선도는 아래
    # `test_forecast_artifact_is_fresh_for_its_cadence` 가 **혼자** 진다.


@needs_data
def test_forecast_json_contract():
    j = json.loads((OUT / "irs_curve_forecast.json").read_text("utf-8"))
    assert j["module"] == "irs_curve_forecast"
    for scen in ("baseline", "us_hfl"):
        for tenor in j["tenors"]:
            row = j["scenarios"][scen][tenor]
            for k in ("current", "f3m", "f6m", "f12m",
                      "model_minus_market_bp"):
                assert k in row, (scen, tenor, k)
            lo, hi = row["f12m_band"]
            assert lo <= row["f12m"] <= hi
    assert any("SPREAD_V1_OU" in c for c in j["caveats"])


def test_forecast_artifact_caught_up_with_its_source():
    """①산출물이 **제 원천**을 따라잡았나 — 되굽기로 고치는 것.

    이것이 「재베이크가 필요한가」의 참된 물음이다. 산출물의 워터마크
    (`quotes_as_of`)가 원천(`load_clean()`)의 마지막 날과 같아야 한다.
    빨개지면 고칠 것은 문턱이 아니라 산출물이다:

        python -m bigfoot.irs_curve.assembler

    ★전에는 이 질문과 아래 ②가 **한 단정**(「90일 넘으면 빨강」)에 묶여 있었고,
     그래서 2026-12-07 에 그 빨강을 보고 되굽기를 돌렸는데 워터마크가 한 칸도
     안 움직였다 — 원천이 2026-08-05 에 멈춰 있었기 때문이다. 묶인 단정은
     「무엇을 고쳐야 하는가」를 **틀리게** 말한다.
    """
    from bigfoot.irs_curve.data import load_clean

    j = json.loads((OUT / "irs_curve_forecast.json").read_text("utf-8"))
    src_last = str(load_clean().index[-1])[:10]
    assert j["quotes_as_of"] == src_last, (
        f"산출물 워터마크 {j['quotes_as_of']} 가 원천의 마지막 날 {src_last} 과 "
        f"다르다 — `python -m bigfoot.irs_curve.assembler` 로 다시 구우세요")


@needs_data
def test_the_irs_quote_source_is_fresh_for_its_cadence():
    """②**원천**이 새 것인가 — 사람이 고치는 것(자료 수신).

    회사 IRS 내보내기는 영업일마다 갱신되는 계열이다(`DAILY_BIZ`). 지금
    이 시험은 **빨강이고 그게 맞다**: 원천이 2026-08-05 에서 멈춰 있다
    (파일 `data/krwswapdata/raw/krwswapdata.xlsx` · mtime 2026-08-21).
    그 뒤로 적합·예측은 넉 달 전 시장에 대고 말하는 것이다.

    ★문턱을 올려 초록을 만들지 말 것. 고칠 것은 **자료를 다시 받는 것**이고,
     그 일은 이 리포 밖(회사 터미널 내보내기)에 있다.
    """
    import datetime as dt

    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from _cadence import DAILY_BIZ, fresh_enough

    from bigfoot.irs_curve.data import load_clean

    src_last = str(load_clean().index[-1])[:10]
    ok, why = fresh_enough(src_last, dt.date.today(), DAILY_BIZ)
    assert ok, f"회사 IRS 내보내기가 멈췄어요 — {why}"
