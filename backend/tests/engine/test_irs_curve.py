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

#: 대사 고정물(xlsx). **원천이 아니다** — 원천은 MySQL 이다 [2026-12-09].
PARITY_XLSX = RAW / "krwswapdata.xlsx"


def _db_reachable() -> bool:
    """MySQL 에 닿나. **닿으면 건너뛰지 않는다.**

    ★종전 `needs_data` 는 **xlsx 의 존재**로 건너뛰었다. 원천이 MySQL 로 옮긴
     뒤에도 그대로 두면, xlsx 없는 기계(CI·새 작업트리)에서 OU 잠금과 신선도
     시험이 **영원히 조용히 건너뛴다** — 자료는 멀쩡히 있는데. 이 리포가 다섯
     번 적은 「없어서 통과」가 될 자리라 조건을 **원천**으로 옮긴다.
    """
    try:
        from bigfoot.irs_curve.data import load_clean

        return len(load_clean()) > 0
    except Exception:
        return False


needs_data = pytest.mark.skipif(
    not _db_reachable(),
    reason="MySQL(sim_portfolio.mkt_irs_close) 에 못 닿음 — BW_MYSQL_* 가 필요합니다")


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


# ══════════════════════════════════════════════════════════════════════════
# 원천 대사 — MySQL ↔ 손 내보내기(xlsx) [OWNER 2026-12-09]
# ══════════════════════════════════════════════════════════════════════════

#: xlsx 의 **마지막 행 하루**만 면제한다. 허용오차가 아니라 **이름이 붙은 날짜**다.
#:
#: 까닭(증명함, 추측 아님): 그날 xlsx 의 13개 테너가 장중 틱
#: `infomax_API.irs_infomax` 의 **15:19:26** 값과 **0.00bp** 로 일치하고, 그날
#: 장은 **17:07:42** 까지 돌았으며 그 마지막 틱이 `mkt_irs_close` 의 종가와
#: 같다. 즉 사람이 **장중에 내보냈고** 그 행은 종가가 아니다 — MySQL 이 맞고
#: xlsx 가 틀린 쪽이다.
#:
#: ⚠이 상수를 **늘리지 말 것.** 날짜가 하나 더 필요해지면 그것은 두 원천이
#:  정말로 갈린 것이고, 면제가 아니라 조사가 답이다.
PARITY_INTRADAY_LAST_ROW = "2026-08-05"


@needs_data
def test_mysql_matches_the_hand_export_on_every_overlapping_date():
    """두 원천이 겹치는 날짜에서 **정확히** 같다(허용오차 0).

    xlsx 는 이제 원천이 아니라 **대사 고정물**이다. 이 시험이 그 하나의 일을
    한다 — 둘이 어긋나면 빨개진다.

    xlsx 가 없으면(회사 자료라 gitignore) 건너뛰되 **건너뛴 사실을 적는다** —
    조용히 통과하면 「없어서 통과」가 된다.
    """
    import pandas as pd

    from bigfoot.irs_curve.data import IRS_COLS, load_clean

    if not PARITY_XLSX.exists():
        pytest.skip(
            f"대사 고정물이 없어요({PARITY_XLSX}) — MySQL 쪽만 섰고 "
            "두 원천 대사는 **안 돌았습니다**")

    x = pd.read_excel(PARITY_XLSX, header=None, skiprows=3).iloc[:, : 1 + len(IRS_COLS)]
    x.columns = ["date"] + IRS_COLS
    x["date"] = pd.to_datetime(x["date"], errors="coerce")
    x = x.dropna(subset=["date"]).set_index("date").sort_index()
    for c in IRS_COLS:
        x[c] = pd.to_numeric(x[c], errors="coerce")
    x = x.dropna(how="all")

    s = load_clean()
    both = x.index.intersection(s.index)
    assert len(both) > 2000, f"겹치는 날짜가 너무 적어요({len(both)}) — 스코프가 비면 공짜 통과"

    # xlsx 에만 있는 날짜는 **0 이어야 한다** — MySQL 이 상위집합이다.
    only_x = [str(d.date()) for d in x.index.difference(s.index)]
    assert only_x == [], f"xlsx 에만 있는 날짜가 있어요 — MySQL 이 빠뜨렸습니다: {only_x[:10]}"

    bad = []
    for c in IRS_COLS:
        p = pd.concat([x.loc[both, c], s.loc[both, c]], axis=1, keys=["x", "s"]).dropna()
        d = (p["x"] - p["s"]).abs()
        for ts in d[d > 1e-9].index:
            day = str(ts.date())
            if day == PARITY_INTRADAY_LAST_ROW:
                continue                     # 위 상수의 그 하루
            bad.append(f"{day} {c}: xlsx={p.loc[ts, 'x']} mysql={p.loc[ts, 's']}")

    assert bad == [], (
        "두 원천이 갈렸어요 — 허용오차로 덮지 말고 **어디서 왜**를 보세요:\n  "
        + "\n  ".join(bad[:20]))


@needs_data
def test_the_exempted_day_is_exempt_for_the_measured_reason():
    """면제한 하루가 **그 까닭대로** 어긋나는지 확인한다.

    면제를 상수로 두면 다음 사람이 「왜 이 날짜지?」를 못 묻는다. 그래서
    면제의 **모양**을 여기서 잰다: 그날 xlsx 는 MySQL 보다 **낮고**(장중
    스냅샷이 종가보다 이르다) 차이가 **10bp 안**이다. 둘 중 하나라도 깨지면
    면제의 전제가 바뀐 것이고 다시 조사해야 한다.
    """
    import pandas as pd

    from bigfoot.irs_curve.data import IRS_COLS, load_clean

    if not PARITY_XLSX.exists():
        pytest.skip("대사 고정물이 없어요 — 면제의 모양을 **안 쟀습니다**")

    x = pd.read_excel(PARITY_XLSX, header=None, skiprows=3).iloc[:, : 1 + len(IRS_COLS)]
    x.columns = ["date"] + IRS_COLS
    x["date"] = pd.to_datetime(x["date"], errors="coerce")
    x = x.dropna(subset=["date"]).set_index("date").sort_index()
    for c in IRS_COLS:
        x[c] = pd.to_numeric(x[c], errors="coerce")

    day = pd.Timestamp(PARITY_INTRADAY_LAST_ROW)
    assert day == x.index[-1], (
        f"면제한 날짜가 xlsx 의 **마지막 행이 아니다** — 내보내기가 바뀌었으면 "
        f"면제의 까닭(장중 캡처)도 다시 봐야 합니다. 마지막={x.index[-1].date()}")

    s = load_clean()
    diffs = []
    for c in IRS_COLS:
        a, b = x.loc[day, c], s.loc[day, c]
        if pd.isna(a) or pd.isna(b) or abs(a - b) <= 1e-9:
            continue
        diffs.append((c, float(a - b)))

    assert diffs, "그날이 이제 안 어긋나요 — 면제 상수를 지우세요"
    worst = max(abs(d) for _, d in diffs)
    assert worst < 0.10, f"차이가 10bp 를 넘어요({worst:.4f}%) — 장중 캡처로 설명 안 됩니다"
