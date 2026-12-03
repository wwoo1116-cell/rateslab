# -*- coding: utf-8 -*-
"""`/api/simulate` 의 **동결 계약이 바이트 동일한가** [W-P2, 2026-12-03].

`includeShockedCurves` 는 추가 전용이고 기본이 꺼져 있다. 「추가 전용」이 말이
아니라 사실이려면 둘을 재야 한다:

  ① 끈 요청의 응답 dict 에 그 열쇠가 **아예 없다**(`None` 조차 없다)
  ② 라우터의 직렬화에서도 빠진다 — pydantic 은 모델에 필드가 있으면
    `"shockedCurves":[]` 를 늘 적으므로 `model_dump_json(exclude=…)` 이 필요하다

그리고 켠 요청에서 그 열쇠만 **빼면 끈 응답과 같은 dict** 여야 한다 — 새 필드가
다른 수를 조용히 움직이지 않았다는 뜻이다.

★기본 응답의 **열쇠 목록을 여기 못 박는다.** 누가 기본 응답에 칸을 더하면 이
시험이 먼저 빨개진다 — 「추가 전용」이라고 적고 기본 응답을 바꾸는 것이 이 리포가
한 번 당한 일이다(`includeDistribution` 이 백엔드에 없어서 조용히 버려지던 그 자리).
"""

from __future__ import annotations

import datetime as dt
import json

from irs_pricer.api.routers.simulate import SimulateResponse
from irs_pricer.services.simulation_service import (
    FrontendPosition, FrontendShockCurves, run_simulation)
from scripts.pf0sim import price, shock

BASE = dt.date(2026, 12, 2)

#: 기본 응답의 열쇠 **전부**. 추가 전용 필드가 여기 들어오면 그건 추가 전용이 아니다.
FROZEN_KEYS = {
    "status", "chartData", "summary", "pvbpSensitivity", "bookDailyPnLs",
    "irsSettlementEvents", "irsDailyReconciliation", "bondDailyReconciliation",
    "futuresDailyReconciliation", "fundingCurve", "distribution", "exclusions",
    "totalReturnDecomposition", "decompositionDaily", "fundingBasis",
    "swapContributions", "lines",
}


def _kw():
    p = shock.build_path("base", "Base", 30.0, BASE, 60)
    leg = price.swap_leg("3Y", 3.0, 2.7, 2.9, BASE)
    return dict(
        positions=[FrontendPosition(**leg)],
        shock_curves=FrontendShockCurves(**p.nodes),
        daily_shock_curves=None, funding_rate=None, funding_events=[],
        sim_days=60, shock_type="ramp", shock_mode="matrix",
        base_shock_bp=p.base_bp, base_date=BASE.isoformat(),
        irs_curves=[{"t": 1.0, "rate": 0.026}, {"t": 3.0, "rate": 0.027},
                    {"t": 10.0, "rate": 0.029}],
        custom_path=[dict(w) for w in p.custom_path], want_distribution=False)


def test_default_response_has_no_new_key_and_frozen_keys_only():
    got = run_simulation(**_kw())
    assert "shockedCurves" not in got
    assert set(got) == FROZEN_KEYS, "기본 응답의 열쇠가 바뀌었어요: {}".format(
        set(got).symmetric_difference(FROZEN_KEYS))


def test_opt_in_adds_only_that_key():
    off = run_simulation(**_kw())
    on = run_simulation(**_kw(), want_shocked_curves=True)
    assert "shockedCurves" in on and on["shockedCurves"]
    rest = {k: v for k, v in on.items() if k != "shockedCurves"}
    # dict 동치 — 새 필드가 다른 수를 한 자도 안 움직였다
    assert json.dumps(rest, sort_keys=True, default=str) == \
        json.dumps(off, sort_keys=True, default=str)


def test_router_serialisation_excludes_the_key_when_off():
    """라우터가 쓰는 그 직렬화 — 끈 요청에서는 글자가 아예 안 나온다."""
    got = run_simulation(**_kw())
    model = SimulateResponse.model_validate(got)
    off_text = model.model_dump_json(exclude={"shockedCurves"})
    on_text = model.model_dump_json()
    assert "shockedCurves" not in off_text
    assert "shockedCurves" in on_text          # exclude 를 안 주면 늘 적힌다
    assert set(json.loads(off_text)) == FROZEN_KEYS


def test_shocked_curve_rows_carry_the_three_factors():
    """줄마다 팩터 셋과 금통위 누적이 실린다 — 짧은 끝을 노드로 읽지 않게."""
    on = run_simulation(**_kw(), want_shocked_curves=True)
    rows = on["shockedCurves"]
    assert rows[0]["day"] == 0 and rows[0]["date"] == BASE.isoformat()
    for r in rows:
        assert set(r) >= {"day", "date", "bondFactor", "swapFactor", "shortFactor",
                          "bokCumBp", "swapCurve", "bondCurves"}
        assert r["bondCurves"]["국채"]
    assert rows[-1]["bondFactor"] == 1.0 or abs(rows[-1]["bondFactor"] - 1.0) < 1.0
