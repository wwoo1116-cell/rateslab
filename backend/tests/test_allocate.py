# -*- coding: utf-8 -*-
"""배분 층의 불변식 (2026-12-03). **SQL 을 안 탄다** — 합성 입력으로만 잰다.

지시가 못박은 셋:

    ①  주간 비중의 **합이 100%** 다
    ②  버퍼는 **변화가 문턱 미만인 주만** 건너뛴다 (더도 덜도 아니다)
    ③  스톱은 **문턱을 처음 깬 종가에** 걸리고 **그 자리에서만** 걸린다

그리고 이 파일이 따로 지는 둘:

    ④  **사전**이다 — 비중을 정하는 날의 손익을 안 본다(미래 금지)
    ⑤  회복 기간의 `None` 은 **「회복 안 됨」**이고 0 이 아니다
"""

from __future__ import annotations

import datetime as dt

import pytest

from scripts.pf0 import allocate as al

KEYS = ["a", "b", "c"]


def _dates(n: int, start="2024-01-01") -> list[str]:
    """영업일 n 개 — 주말을 건너뛴다(주 경계가 생겨야 ①②를 잰다)."""
    out, d = [], dt.date.fromisoformat(start)
    while len(out) < n:
        if d.weekday() < 5:
            out.append(d.isoformat())
        d += dt.timedelta(days=1)
    return out


def _flat(n: int, sigma_by_key: dict[str, float]) -> dict[str, list[float]]:
    """σ 가 서로 다른 톱니 — 결정적이고, 창마다 σ 가 상수다."""
    return {k: [(sd if i % 2 == 0 else -sd) for i in range(n)]
            for k, sd in sigma_by_key.items()}


def test_1_weekly_weights_sum_to_one_in_share_terms():
    """①  비중의 **몫**은 날마다 1 이다(규모는 σ 가 정한다)."""
    n = 200
    dates = _dates(n)
    daily = _flat(n, {"a": 1000.0, "b": 2000.0, "c": 4000.0})
    got = al.weights(KEYS, dates, daily, lookback=20, buffer_pp=0.0)
    seen = 0
    for i in range(n):
        tot = sum(got["w"][k][i] for k in KEYS)
        if tot == 0.0:
            continue            # 창이 덜 찬 앞부분 — σ 를 못 재 비중이 없다
        seen += 1
        assert abs(sum(got["w"][k][i] / tot for k in KEYS) - 1.0) < 1e-12
    assert seen > 100, "비중이 선 날이 너무 적어 ① 이 아무것도 안 쟀다"


def test_1b_equal_ex_ante_vol_means_risk_shares_are_equal():
    """①b 「사전 변동성 동일」이 정말 동일한가 — σ 가 셋 다 달라도 **위험 몫**이 같다."""
    n = 200
    dates = _dates(n)
    daily = _flat(n, {"a": 1000.0, "b": 2000.0, "c": 4000.0})
    got = al.weights(KEYS, dates, daily, lookback=20, buffer_pp=0.0)
    i = n - 1
    risk = {k: got["w"][k][i] * al._sigma_before(daily[k], i, 20) for k in KEYS}
    lo, hi = min(risk.values()), max(risk.values())
    assert hi > 0 and (hi - lo) / hi < 1e-9, risk


def test_4_weights_never_look_at_the_day_they_are_set():
    """④  **사전** — 비중을 정하는 날의 손익을 바꿔도 그날 비중이 안 바뀐다."""
    n = 120
    dates = _dates(n)
    base = _flat(n, {"a": 1000.0, "b": 2000.0, "c": 4000.0})
    w0 = al.weights(KEYS, dates, base, lookback=20, buffer_pp=0.0)
    i = w0["resets"][-1]
    bumped = {k: list(v) for k, v in base.items()}
    bumped["a"][i] = 10_000_000.0          # 그날 하루만 크게 흔든다
    w1 = al.weights(KEYS, dates, bumped, lookback=20, buffer_pp=0.0)
    for k in KEYS:
        assert w0["w"][k][i] == w1["w"][k][i], (
            "{}: 비중이 **그날** 손익을 봤다 — 미래를 쓴 것이다".format(k))


def test_2_buffer_skips_exactly_the_weeks_below_the_threshold():
    """②  버퍼가 건너뛴 주 == 변화가 문턱 미만인 주. **더도 덜도 아니다.**

    버퍼 0 으로 한 번 돌려 주마다의 «원하는 몫»을 얻고, 그 몫의 변화가 문턱
    미만인 주를 이 파일이 **스스로 세어** 버퍼판의 `skipped` 와 맞춘다.
    """
    n = 300
    dates = _dates(n)
    rng = [0.6 + 0.4 * ((i * 37) % 11) / 10.0 for i in range(n)]
    daily = {"a": [1000.0 * rng[i] * (1 if i % 2 == 0 else -1) for i in range(n)],
             "b": [2000.0 * (1 if i % 3 else -1) for i in range(n)],
             "c": [4000.0 * (1 if i % 2 else -1) for i in range(n)]}
    thr = 0.05
    free = al.weights(KEYS, dates, daily, lookback=20, buffer_pp=0.0)
    got = al.weights(KEYS, dates, daily, lookback=20, buffer_pp=thr)

    # 버퍼판이 실제로 들고 있던 몫을 따라가며 「그 주에 쳤어야 했나」를 다시 센다
    want_skip, cur = [], None
    for i in al.week_starts(dates):
        tot_free = sum(free["w"][k][i] for k in KEYS)
        share = {k: (free["w"][k][i] / tot_free if tot_free else 0.0) for k in KEYS}
        if cur is None:
            if tot_free > 0:
                cur = share
            continue
        move = max(abs(share[k] - cur[k]) for k in KEYS)
        if move < thr:
            want_skip.append(i)
        else:
            cur = share
    assert got["skipped"] == want_skip, (
        "건너뛴 주가 안 맞는다\n  got  {}\n  want {}".format(got["skipped"], want_skip))
    assert set(got["resets"]) & set(got["skipped"]) == set(), "친 주와 건너뛴 주가 겹친다"


def test_2b_a_zero_buffer_skips_nothing_and_a_huge_buffer_skips_all_but_the_first():
    n = 200
    dates = _dates(n)
    daily = _flat(n, {"a": 1000.0, "b": 2000.0, "c": 4000.0})
    assert al.weights(KEYS, dates, daily, lookback=20, buffer_pp=0.0)["skipped"] == []

    big = al.weights(KEYS, dates, daily, lookback=20, buffer_pp=10.0)
    # ★기대값을 고쳤다 [2026-12-03]: 처음엔 `resets == 1` 을 적었는데 `[0, 5]` 가
    #  났다. **코드가 맞다** — σ 창이 덜 차는 동안 비중은 0 이고, 그 상태를 버퍼로
    #  막으면 북이 **영영 0 에 언다**. 「아직 아무것도 안 서 있으면 늘 다시 본다」가
    #  옳고, 버퍼는 「이미 선 것을 바꿀지」의 규칙이다.
    #  ⇒ 재는 것: **북이 실제로 선 뒤로는 한 번도 안 바꾼다.**
    stood = next(i for i in range(len(dates))
                 if sum(big["w"][k][i] for k in KEYS) > 0)
    after = [i for i in big["resets"] if i > stood]
    assert after == [], "선 뒤에도 비중을 바꿨다 — 버퍼가 안 듣는다: {}".format(after)
    first = big["w"]["a"][stood]
    assert all(big["w"]["a"][i] == first for i in range(stood, len(dates))), (
        "선 뒤에 비중이 움직였다")


def test_3_stop_fires_on_the_first_close_below_the_trigger_and_nowhere_else():
    """③  스톱은 **처음** 깬 종가에 걸리고 그 자리에서만 걸린다."""
    n = 60
    dates = _dates(n)
    cap = 1_000_000.0
    # 하루 -2% 씩 떨어지는 한 슬리브 — 두 번째 날에 -4% 라 -3% 를 처음 깬다
    daily = {"a": [-0.02 * cap] * n}
    w = {"a": [1.0] * n}
    got = al.apply_stop(["a"], dates, daily, w, [1.0] * n,
                        drawdown=0.03, scale=0.5, capital=cap)
    assert got["stopAt"] == 1, got["stopAt"]
    assert got["stopDate"] == dates[1]
    # 걸린 **다음 날부터** 절반이다(그날 손익은 이미 적혔다)
    assert got["daily"][0] == pytest.approx(-0.02 * cap)
    assert got["daily"][1] == pytest.approx(-0.02 * cap)
    assert got["daily"][2] == pytest.approx(-0.01 * cap)


def test_3b_stop_off_means_the_series_is_untouched():
    n = 40
    dates = _dates(n)
    cap = 1_000_000.0
    daily = {"a": [-0.02 * cap] * n}
    w = {"a": [1.0] * n}
    off = al.apply_stop(["a"], dates, daily, w, [1.0] * n, capital=cap, enabled=False)
    assert off["stopAt"] is None
    assert all(x == pytest.approx(-0.02 * cap) for x in off["daily"])


def test_3c_a_book_that_never_breaches_never_stops():
    n = 40
    dates = _dates(n)
    daily = {"a": [+1000.0] * n}
    w = {"a": [1.0] * n}
    got = al.apply_stop(["a"], dates, daily, w, [1.0] * n, capital=1_000_000.0)
    assert got["stopAt"] is None and got["stopDate"] is None


def test_5_recovery_is_none_when_it_never_recovers_and_zero_means_no_drawdown():
    """⑤  `None` = 「회복 안 됨」 · 0 = 「낙폭이 없었다」. 섞으면 안 된다."""
    assert al.recovery_days([1.0, 1.0, 1.0]) == 0
    assert al.recovery_days([1.0, -5.0, 1.0]) is None          # 못 돌아온다
    # ★`[1,-5,1,1,1,1]` 의 누적은 `[1,-4,-3,-2,-1,0]` — 직전 고점 **1** 로 못
    #  돌아오므로 `None` 이 맞다(처음에 4 라 적은 내가 틀렸다). 봉 둘을 더해 실제로
    #  회복시키면 i=6 에서 1 을 되찾고, 바닥이 i=1 이라 **5**다.
    assert al.recovery_days([1.0, -5.0, 1.0, 1.0, 1.0, 1.0]) is None
    assert al.recovery_days([1.0, -5.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0]) == 5


def test_6_vol_timing_scales_the_book_and_plain_composite_does_not():
    n = 200
    dates = _dates(n)
    daily = _flat(n, {"a": 1000.0, "b": 2000.0, "c": 4000.0})
    a = al.weights(KEYS, dates, daily, lookback=20, buffer_pp=0.0, vol_timing=False)
    c = al.weights(KEYS, dates, daily, lookback=20, buffer_pp=0.0, vol_timing=True)
    assert set(a["gross"]) == {1.0}, "A 가 총위험을 건드렸다"
    assert any(x != 1.0 for x in c["gross"]), "C 가 총위험을 안 건드렸다"
    assert max(c["gross"]) <= 3.0, "배율 천장이 안 걸렸다"
