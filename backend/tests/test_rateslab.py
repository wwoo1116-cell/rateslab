# -*- coding: utf-8 -*-
"""`scripts/pf0/rateslab.py` — 엔진 가격 층의 불변식 (2026-12-03).

둘로 갈린다:

    **순수** (SQL 없음)  `runs` 맞붙이기 · `stitch` 이월 · `engine_direction` 부호
    **엔진**  (자료 필요) 단일 슬리브 북이 **엔진 직접 호출과 같은가** · 재현성

엔진 쪽은 자료가 없으면 건너뛴다(`_engine_or_skip`) — CI 가 SQL 없이 돌 수 있어야
순수 시험이 제 일을 한다.
"""
from __future__ import annotations

import datetime as dt

import pytest


# ── 순수 ──────────────────────────────────────────────────────────────────


@pytest.fixture(scope="module")
def rl():
    return pytest.importorskip("scripts.pf0.rateslab")


def test_engine_direction_matches_measured_sign(rl):
    """PF0 의 `+dv01`(금리 내릴 때 번다)은 엔진의 **`direction=−1`** 이다.

    ★이 한 줄을 뒤집으면 슬리브 손익이 **상관 −0.99** 로 나온다 — 실제로 그렇게
     나왔고(2026-12-03 첫 판), 부호가 뒤집힌 손익은 터지지 않고 그럴듯해서
     사람 눈으로는 안 잡힌다. 실측 근거는 `engine_direction` 머리에.
    """
    assert rl.engine_direction(+1_000_000.0) == -1    # 리시브 = 금리 내릴 때 번다
    assert rl.engine_direction(-1_000_000.0) == +1    # 페이    = 금리 오를 때 번다
    # 0 은 「안 들고 있다」인데 포지션을 안 세우는 쪽이 부르므로, 값은 안 쓰이지만
    # 예외는 안 난다(부르는 쪽이 `abs(dv) < 1e-9` 로 먼저 걸러낸다).
    assert rl.engine_direction(0.0) in (-1, 1)


def test_runs_abut_so_no_day_is_dropped_or_doubled(rl):
    """구간의 **청산일 == 다음 구간의 진입일**. 마지막만 자료의 끝이다."""
    mem = {"2024-01-02": ("a",), "2024-01-03": ("a",),
           "2024-01-04": ("b",), "2024-01-05": ("b",), "2024-01-08": ("c",)}
    got = rl.runs(mem)
    assert got == [("2024-01-02", "2024-01-04", ("a",)),
                   ("2024-01-04", "2024-01-08", ("b",)),
                   ("2024-01-08", "2024-01-08", ("c",))], got
    # 맞붙었다 = 앞 구간의 끝과 뒤 구간의 시작이 **같은 날**이다.
    for a, b in zip(got, got[1:]):
        assert a[1] == b[0]


def test_runs_one_single_segment_when_nothing_changes(rl):
    mem = {d: ("x",) for d in ("2024-01-02", "2024-01-03", "2024-01-04")}
    assert rl.runs(mem) == [("2024-01-02", "2024-01-04", ("x",))]


def test_stitch_carries_a_missing_calendar_day_to_the_next_bar(rl):
    """달력이 어긋나는 날은 **다음 봉으로 이월**한다 — 버리지 않는다.

    `_mr_real_accounting` 의 그 규율이다. 버리면 거래의 세로합이 대사표의 합과
    갈린다(그 함수의 「달력」 절).
    """
    bars = ["2024-01-02", "2024-01-03", "2024-01-05"]
    day = {"2024-01-02": 10.0, "2024-01-03": 20.0,
           "2024-01-04": 7.0,            # 봉에 없는 날 — 01-05 로 이월
           "2024-01-05": 1.0}
    got = rl.stitch(day, bars)
    assert got == [10.0, 20.0, 8.0], got
    assert sum(got) == sum(day.values()), "한 자도 안 잃어야 한다"


def test_stitch_puts_money_after_the_last_bar_on_the_last_bar(rl):
    bars = ["2024-01-02", "2024-01-03"]
    got = rl.stitch({"2024-01-03": 5.0, "2024-01-09": 3.0}, bars)
    assert got == [0.0, 8.0], got


def test_stitch_drops_money_before_the_window(rl):
    """봉보다 **앞선** 날은 첫 봉에 안 싣는다 — 창 밖의 돈이다.

    싣기 시작하면 창을 자를 때마다 첫날에 몇 달치가 쌓이고, 그 봉 하나가
    낙폭·칼마를 통째로 흔든다.
    """
    bars = ["2024-02-01", "2024-02-02"]
    assert rl.stitch({"2024-01-15": 999.0, "2024-02-02": 2.0}, bars) == [0.0, 2.0]


def test_stitch_is_empty_safe(rl):
    assert rl.stitch({"2024-01-02": 1.0}, []) == []


# ── 엔진 ──────────────────────────────────────────────────────────────────


def _engine_or_skip(rl):
    try:
        return rl.dataset()
    except Exception as exc:                            # noqa: BLE001
        pytest.skip("IRS 자료에 못 닿았습니다: {}".format(exc))


def test_single_sleeve_book_equals_a_direct_rateslab_call(rl):
    """③  슬리브 한 겹 북이 **엔진 직접 호출과 같다** — 1e-9 안으로.

    무엇을 지키나: 이 파일이 엔진 위에 얹은 층은 *세그먼트 자르기 · 날짜로
    얹기 · DV01 비율 배수* 셋이다. 포지션이 **한 겹이고 크기가 안 바뀌면** 그
    셋이 전부 항등이어야 하므로, 그때의 답은 `book_recon` 을 손으로 부른 것과
    **한 자도** 안 달라야 한다. 안 맞으면 그 층이 돈을 만들거나 잃고 있다.
    """
    import pandas as pd

    from app import backtest as bt

    ds = _engine_or_skip(rl)
    # 부호가 안 바뀌고 크기도 안 바뀌는 한 겹 IRS — 세그먼트 하나가 된다.
    bars = [d.isoformat() for d in ds.dates
            if dt.date(2024, 1, 2) <= d <= dt.date(2024, 6, 28)]
    assert len(bars) > 100, "표본이 너무 짧다"
    dv = -1_000_000.0
    pos = pd.DataFrame([{"date": d, "sleeve": "T", "instrument_key": "IRS:3Y",
                         "dv01_krw_per_bp": dv} for d in bars])
    got, diag = rl.momentum_engine(pos)
    assert diag["segments"] == 1, diag

    # ★기대쪽의 방향은 **손으로 박는다**(`engine_direction` 을 안 부른다).
    #  부르면 양쪽이 같은 함수를 타서 부호를 뒤집어도 둘이 같이 뒤집히고, 이
    #  시험이 **조용히 통과한다** — 심은 결함으로 실측했다(2026-12-03). `dv < 0`
    #  = PF0 의 페이 = 엔진 `direction=+1` 이고, 그 등식의 근거는 실측이다
    #  (3Y +6bp 날에 `direction=+1` 10억이 +1,708,631원).
    assert dv < 0
    want_pos = bt.Position(series_id="3Y", direction=+1,
                           notional=rl.notional_for_dv01(bars[0], "3Y", dv),
                           entry=dt.date.fromisoformat(bars[0]),
                           exit=dt.date.fromisoformat(bars[-1]))
    rec = bt.book_recon(ds, [want_pos], with_krd=False,
                        since=dt.date.fromisoformat(bars[0]))
    assert not rec["truncated"]
    want = {r["t"]: float(r["actual"]) for r in rec["rows"]
            if r.get("actual") is not None}

    assert abs(got["total"].sum() - sum(want.values())) <= 1e-9, (
        "총계가 갈린다: {} vs {}".format(got["total"].sum(), sum(want.values())))
    for d, v in want.items():
        assert abs(float(got.at[d, "total"]) - v) <= 1e-9, (d, got.at[d, "total"], v)


def test_a_halved_dv01_halves_the_pnl_exactly(rl):
    """구간 안의 배수가 **명목에 선형**인지 — 그게 되가중을 허용한 근거다.

    브리프의 논증(「손익은 명목에 선형이므로 계열을 배수하는 것이 정확하다」)이
    슬리브 **안**에서도 쓰이므로, 그 선형성을 여기서 실제로 잰다.
    """
    import pandas as pd

    ds = _engine_or_skip(rl)
    bars = [d.isoformat() for d in ds.dates
            if dt.date(2024, 1, 2) <= d <= dt.date(2024, 3, 29)]

    def run(scale: float):
        pos = pd.DataFrame([{"date": d, "sleeve": "T", "instrument_key": "IRS:5Y",
                             "dv01_krw_per_bp": -1_000_000.0 * scale} for d in bars])
        return rl.momentum_engine(pos)[0]["total"]

    one, half = run(1.0), run(0.5)
    # ★허용오차는 **엔진 자신의 원 단위 반올림**이다 — `actual` 이 행마다
    #  `round(...)` 로 나오므로(`backtest.py:1083`·`cashbond.py:1674`) 명목을
    #  반으로 줄이면 행마다 최대 0.5원이 흩어진다. 실측 61행에서 3.5원이고
    #  예산은 그 두 배다. 이보다 크면 반올림이 아니라 **산술이 갈린 것**이다.
    budget = 0.5 * len(bars) + 1.0
    assert abs(one.sum() * 0.5 - half.sum()) <= budget, (one.sum(), half.sum())


def test_a_blocked_leg_raises_instead_of_dropping_it(rl):
    """못 재는 상품은 **올려서** 부르는 쪽이 연구 계산값으로 되돌리게 한다.

    ★조용히 떨구는 것이 이 레인이 고쳐 온 그 결함이다(`_mr_recon_rows` 머리의
     실측 — 캐시 오염으로 162칸 중 87칸이 뒤집혔다). 「없는 상품」은 0 이 아니다.
    """
    import pandas as pd

    _engine_or_skip(rl)
    pos = pd.DataFrame([{"date": "2024-01-02", "sleeve": "RV",
                         "instrument_key": "WAT:NOPE:3Y",
                         "dv01_krw_per_bp": 1_000_000.0,
                         "notional_krw": 1e9, "carry_credit_krw": 0.0,
                         "carry_swap_krw": 0.0, "rank_pct": 0.0}])
    with pytest.raises(rl.BlockedLeg):
        rl.rv_engine(pos)
    assert rl.ENGINE_NOTE == "엔진 미지원 상품 — 연구 계산값"


def test_components_close_on_the_total(rl):
    """`total == Σ 버킷` — **폭포가 서는 자리**다.

    `_components` 가 `rate` 를 잔차로 지우므로 이 항등은 **구성상** 참이어야
    한다. 깨지는 길은 하나뿐이다: `_frame` 이 성분을 봉에 얹는 산술이 `total`
    과 갈리는 것. 폭포가 총계와 안 닫히던 결함이 바로 그 모양이었다.
    """
    ds = _engine_or_skip(rl)
    import pandas as pd

    bars = [d.isoformat() for d in ds.dates
            if dt.date(2024, 1, 2) <= d <= dt.date(2024, 3, 29)]
    pos = pd.DataFrame([{"date": d, "sleeve": "T", "instrument_key": "IRS:10Y",
                         "dv01_krw_per_bp": 500_000.0} for d in bars])
    f, _d = rl.momentum_engine(pos)
    names = [c for c in f.columns if c != "total"]
    assert names, "버킷이 하나도 안 섰다"
    assert (f["total"] - f[names].sum(axis=1)).abs().max() <= 1e-9


# ── MR 커브·플라이 열두 계열의 **패리티 관문** ────────────────────────────
#
# ★`<= 1e-9`. 느슨하게 하지 않는다 [지시 2026-12-03 — "strict"].
#
# 기대쪽을 **이 파일이 손으로 세운다**: 접두어 떼기·방향·기준 만기·배수를
# 사전으로 박아 두고(`COMBO`), 거래마다 `bt.book_recon` 을 직접 부른다. 양쪽이
# 같은 함수를 타면 사상을 뒤집어도 둘이 같이 뒤집혀 **조용히 통과한다** —
# `engine_direction` 에서 실측한 그 덫이다.
#
# `rl.stitch` 만 기대쪽에서 다시 쓴다(위의 순수 시험 넷이 그 함수를 따로
# 잠근다). 이 관문이 재는 것은 **사상과 거래 열거**다.

#: 계열 → (엔진 id, 기준 만기, 액면 배수). 손으로 적었다.
#:   스프레드 = 긴 쪽 기준·배수 1  ·  플라이 = 벨리 기준·배수 2
#:   (근거는 `mr_combo_engine` 머리의 ₩/bp 유도)
COMBO = {
    "IRC-1Y-2Y": ("1Y-2Y", "2Y", 1.0),
    "IRC-1Y-3Y": ("1Y-3Y", "3Y", 1.0),
    "IRC-2Y-3Y": ("2Y-3Y", "3Y", 1.0),
    "IRC-2Y-5Y": ("2Y-5Y", "5Y", 1.0),
    "IRC-2Y-10Y": ("2Y-10Y", "10Y", 1.0),
    "IRC-3Y-5Y": ("3Y-5Y", "5Y", 1.0),
    "IRC-3Y-10Y": ("3Y-10Y", "10Y", 1.0),
    "IRC-5Y-10Y": ("5Y-10Y", "10Y", 1.0),
    "IRF-6M-9M-1Y": ("6M-9M-1Y", "9M", 2.0),
    "IRF-1Y-1.5Y-2Y": ("1Y-1.5Y-2Y", "1.5Y", 2.0),
    "IRF-2Y-3Y-5Y": ("2Y-3Y-5Y", "3Y", 2.0),
    "IRF-2Y-5Y-10Y": ("2Y-5Y-10Y", "5Y", 2.0),
}

FLOOR = "2023-11-13"


@pytest.fixture(scope="module")
def combo_parity(rl):
    """열두 계열의 `(엔진 계열, 손으로 센 기대값)` — 한 번만 돈다(~40초)."""
    import json
    from pathlib import Path

    from app import backtest as bt

    _engine_or_skip(rl)
    try:
        from app import main as app_main
        from app import mrplan as mrp
    except Exception as exc:                            # noqa: BLE001
        pytest.skip("MR 모듈에 못 닿았습니다: {}".format(exc))
    cache = Path(__file__).resolve().parents[1] / ".cache"

    out = {}
    for sid, (sub, ref, share) in sorted(COMBO.items()):
        f = cache / "mr-plan-1y-{}.json".format(sid)
        if not f.is_file():
            pytest.skip("MR 계획면 캐시가 없습니다: {}".format(f.name))
        row = (json.loads(f.read_text(encoding="utf-8")).get("payload") or {})
        leg = app_main._mr_plan_leg(sid, row["cond"], accounting=True)
        got, diag = rl.mr_combo_engine(sid, leg["kind"], leg["r"],
                                       since=FLOOR, notional=mrp.NOTIONAL)
        assert diag["series"] == sub, (sid, diag["series"], sub)

        r = leg["r"]
        pts = r["points"]
        bars = [p["date"] for p in pts if p["date"] >= FLOOR]
        legs = [(t["entryDate"], t["exitDate"], int(t["direction"]))
                for t in r["trades"]]
        op = r.get("open")
        if op:
            legs.append((op["entryDate"], pts[-1]["date"], int(op["direction"])))
        day: dict[str, float] = {}
        seen = 0
        for e_iso, x_iso, direction in legs:
            if x_iso < FLOOR:
                continue
            pos = bt.Position(
                series_id=sub, direction=direction,
                notional=share * rl.notional_for_dv01(e_iso, ref, mrp.NOTIONAL),
                entry=dt.date.fromisoformat(e_iso),
                exit=dt.date.fromisoformat(x_iso))
            rec = bt.book_recon(rl.dataset(), [pos], with_krd=False,
                                since=dt.date.fromisoformat(e_iso))
            for rr in rec["rows"]:
                if rr.get("actual") is None:
                    continue
                day[rr["t"]] = day.get(rr["t"], 0.0) + float(rr["actual"])
            seen += 1
        assert seen == diag["trades"], (sid, seen, diag["trades"])
        out[sid] = (got, rl.stitch(day, bars), bars)
    return out


def _parity(combo_parity, sid: str) -> None:
    got, want, bars = combo_parity[sid]
    assert len(bars) == len(want) == len(got.index), sid
    worst = max(abs(float(got.at[d, "total"]) - w)
                for d, w in zip(bars, want)) if bars else 0.0
    assert worst <= 1e-9, "{}: 엔진 직접 호출과 최대 {:.3e}원 갈린다".format(sid, worst)
    assert abs(float(got["total"].sum()) - sum(want)) <= 1e-9, sid


def test_parity_irc_1y_2y(combo_parity):
    _parity(combo_parity, "IRC-1Y-2Y")


def test_parity_irc_1y_3y(combo_parity):
    _parity(combo_parity, "IRC-1Y-3Y")


def test_parity_irc_2y_3y(combo_parity):
    _parity(combo_parity, "IRC-2Y-3Y")


def test_parity_irc_2y_5y(combo_parity):
    _parity(combo_parity, "IRC-2Y-5Y")


def test_parity_irc_2y_10y(combo_parity):
    _parity(combo_parity, "IRC-2Y-10Y")


def test_parity_irc_3y_5y(combo_parity):
    _parity(combo_parity, "IRC-3Y-5Y")


def test_parity_irc_3y_10y(combo_parity):
    _parity(combo_parity, "IRC-3Y-10Y")


def test_parity_irc_5y_10y(combo_parity):
    _parity(combo_parity, "IRC-5Y-10Y")


def test_parity_irf_6m_9m_1y(combo_parity):
    _parity(combo_parity, "IRF-6M-9M-1Y")


def test_parity_irf_1y_15y_2y(combo_parity):
    _parity(combo_parity, "IRF-1Y-1.5Y-2Y")


def test_parity_irf_2y_3y_5y(combo_parity):
    _parity(combo_parity, "IRF-2Y-3Y-5Y")


def test_parity_irf_2y_5y_10y(combo_parity):
    _parity(combo_parity, "IRF-2Y-5Y-10Y")


def test_a_non_combo_kind_is_refused(rl):
    """BSS·선물을 이 문으로 들이지 않는다 — 그쪽은 `app/` 이 이미 실가격이다."""
    with pytest.raises(rl.BlockedLeg):
        rl.mr_combo_engine("BSS-3Y", "bss", {"points": [], "trades": []},
                           since=FLOOR, notional=1_000_000.0)


# ── 재현성 ────────────────────────────────────────────────────────────────
#
# ①  같은 자료로 **두 번 구우면 같은 해시**다. 엔진을 두 번 통째로 도는 시험이라
#     기본 수트에서는 건너뛴다(실측 한 번에 ~35초) — `PF0_SLOW=1` 로 켠다.
#     `test_portfolio_backtest.py::test_1` 은 **저장된 몸통**과 해시가 맞는지를
#     재고, 이쪽은 **굽는 일 자체가 결정적인지**를 잰다. 둘은 다른 질문이다.


@pytest.mark.skipif(not __import__("os").environ.get("PF0_SLOW"),
                    reason="PF0_SLOW=1 으로 켜세요 (엔진을 두 번 돕니다)")
def test_baking_twice_gives_the_same_hash():
    import sys
    from pathlib import Path

    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from scripts import portfolio_backtest as pb

    a, b = pb.build(), pb.build()
    assert a["hash"] == b["hash"], "두 번 구웠더니 해시가 갈린다"
    # 해시만 같고 몸통이 다를 수는 없지만(해시가 몸통에서 난다), 어느 칸이
    # 갈렸는지를 사람이 보려면 이 줄이 있어야 한다.
    assert a["dates"] == b["dates"]
    for x, y in zip(a["variants"], b["variants"]):
        assert x["daily"] == y["daily"], x["id"]
