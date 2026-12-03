# -*- coding: utf-8 -*-
"""손익 원천 가르기의 **항등식** (2026-12-03).

재는 것은 값이 아니라 **합이 닫히는가**다:

    ①  칸 다섯의 합 == 엔진의 `total`   (원 단위, 날마다)
    ②  크레딧 스프레드 + 베이시스 == 금리 변동   (국고를 가운데 넣은 항등식)
    ③  못 가르면 **`None`** 이지 0 이 아니다

★②가 이 파일의 요점이다. `Δ(크레딧−IRS) ≡ Δ(크레딧−국고) + Δ(국고−IRS)` 는
 **항등식**이라 자료가 어떻든 닫혀야 한다. 안 닫히면 국고 마크를 엉뚱한 테너에서
 가져온 것이고, 그때 화면의 「베이시스 80%」가 거짓말이 된다.
"""
from __future__ import annotations

import pytest


def _sql_ok() -> bool:
    try:
        from app import creditmatrix

        creditmatrix.load()
        return True
    except Exception:
        return False


pytestmark = pytest.mark.skipif(not _sql_ok(), reason="SQL 에 닿지 않습니다")


@pytest.fixture(scope="module")
def parts():
    from scripts.pf0 import adapter_rv as arv
    from scripts.pf0 import attribute as at
    from scripts.pf0 import engine as eng

    pos = arv.load()
    y = eng.yields()
    return pos, y, eng, at.rv_buckets(pos, y, cost_mult=1.0), eng.pnl(pos, y, 1.0)


def test_1_buckets_sum_to_the_engine_total(parts):
    """①  칸 다섯의 합이 엔진 손익과 **원 단위로** 같다."""
    _pos, _y, _eng, b, p = parts
    got = b["rate"] + b["carryRoll"] + b["cost"]
    diff = (got - p["total"]).abs()
    assert diff.max() < 1e-6, (
        "칸 합이 엔진 total 과 갈렸다 — 최대 {:,.6f}원".format(diff.max()))


def test_2_credit_spread_plus_basis_is_exactly_the_rate_bucket(parts):
    """②  **항등식** — 국고를 가운데 넣어 가른 둘이 금리 칸으로 정확히 돌아온다."""
    _pos, _y, _eng, b, _p = parts
    if not b["_splittable"]:
        pytest.fail("국고 마크가 없어 못 갈랐다: {}".format(b["_missing"][:5]))
    lhs = b["creditSpread"] + b["basis"]
    diff = (lhs - b["rate"]).abs()
    assert diff.max() < 1e-6, (
        "크레딧 스프레드 + 베이시스 != 금리 변동 — 최대 {:,.6f}원\n"
        "국고 마크를 엉뚱한 테너에서 가져왔을 자리다".format(diff.max()))


def test_3_the_basis_really_is_most_of_the_variance(parts):
    """③  PF0 가 적은 「분산의 약 80%가 베이시스」를 **여기서 다시 센다**.

    화면이 그 문장을 띄우므로, 그 수가 바뀌면 문장도 바뀌어야 한다 — 이 시험이
    그 자리다. 폭을 넓게 잡은 것은 창이 바뀌면 수도 움직이기 때문이고, **방향**이
    뒤집히면(베이시스가 작아지면) 빨개진다.
    """
    _pos, _y, _eng, b, _p = parts
    var_rate = float(b["rate"].var(ddof=1))
    var_basis = float(b["basis"].var(ddof=1))
    share = var_basis / var_rate
    assert 0.5 < share < 1.3, (
        "베이시스 몫이 {:.1%} — 화면의 「약 80%」 문장을 다시 재야 한다".format(share))


def test_4_unsplittable_is_none_not_zero():
    """③  못 가른 칸은 `None` 이다 — 0 은 「베이시스가 0 이었다」는 없는 주장이다."""
    import pandas as pd

    from scripts.pf0 import attribute as at
    from scripts.pf0 import engine as eng

    y = eng.yields()
    # 국고 마크가 없는 테너를 일부러 집어넣는다
    bad = pd.DataFrame([
        {"date": d, "sleeve": "RV", "instrument_key": "CREDIT:BD:99Y",
         "dv01_krw_per_bp": 1.0, "carry_credit_krw": 0.0, "carry_swap_krw": 0.0}
        for d in list(y.index)[:50]
    ])
    y2 = y.copy()
    y2["CREDIT:BD:99Y"] = y2[y2.columns[0]]
    out = at.rv_buckets(bad, y2, cost_mult=1.0)
    assert out["_splittable"] is False
    assert out["creditSpread"] is None and out["basis"] is None
    assert out["rate"] is not None, "금리 칸까지 비우면 안 된다 — 그건 잰 수다"
