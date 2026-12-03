# -*- coding: utf-8 -*-
"""Momentum 매매 이력 JSON 의 불변식 (2026-12-03). **SQL 도 네트워크도 안 탄다.**

재는 것 넷:

    ① 구운 JSON 이 **지금 규칙으로 다시 구워도 같다** — 집행 CSV + 등록 규칙에서
       보유 경로와 거래 집합을 다시 세워 파일과 맞댄다. 금리는 파일에 실린 것을
       도로 먹여서(그 라우트는 라이브다) 네트워크 없이 돈다.
    ② **보유가 바뀐 날 = 거래한 날** — 프런트 가드와 같은 명제를 자료 쪽에서.
    ③ 밴드가 **등록 규칙의 그 함수**에서 난다 — 라이브 payload 의 폭과 맞는다
       (실측 734,011,688원 · CSV 가 pv01 을 정수로 반올림해 상대 1.6e-7 차이).
    ④ 심은 결함(보유 경로에서 최소 티켓 가드를 빼기)이 **빨강을 낸다**.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "backend"
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from app import sleeve as sl                                    # noqa: E402
from scripts.momentum_sleeve_history import (                   # noqa: E402
    TENORS, _Frame, _Lane, read_path,
)

JSON_PATH = ROOT / "src" / "momentum" / "history.json"


def _blob() -> dict:
    return json.loads(JSON_PATH.read_text(encoding="utf-8"))


def _rebuild(*, ticket_guard: bool = True) -> tuple[dict, dict, list[dict], dict]:
    """보유 경로·거래 집합을 **등록 규칙의 함수로** 다시 세운다.

    `ticket_guard` 는 ④ 를 위한 손잡이다 — 끄면 치지 않은 움직임이 경로에 쌓인다.
    """
    dates, dv, pv = read_path()
    net_dv, rp, lane = _Frame(dv, dates), _Frame(pv, dates), _Lane()
    held: dict[str, dict[str, float]] = {k: {} for k in TENORS}
    bands: dict[str, float] = {}
    trades: list[dict] = []
    prev = {k: 0.0 for k in TENORS}
    for d in dates:
        band = sl.band_width(lane, net_dv, rp, d, 1.0)
        bands[d] = band
        for k in TENORS:
            dv01, pv01 = dv[k][d], pv[k][d]
            side = 1 if dv01 > 0 else (-1 if dv01 < 0 else 0)
            face = (abs(dv01) / pv01 * 1e8) if pv01 else 0.0
            order = sl.clip_to_band(face * side - prev[k], band)
            hit = abs(order) >= sl.MIN_TICKET
            if ticket_guard and not hit:
                order = 0.0
            if hit:
                trades.append({"date": d, "tenor": k})
            prev[k] += order
            held[k][d] = round(prev[k], 2)
    return held, bands, trades, {"dates": dates}


def test_json_is_what_the_rule_builds():
    """① 파일이 **지금 규칙의 산물**이다."""
    blob = _blob()
    held, bands, trades, meta = _rebuild()
    assert blob["dates"] == meta["dates"]
    for k in TENORS:
        got = [held[k][d] for d in blob["dates"]]
        assert blob["heldFace"][k] == got, f"{k}: 보유 경로가 파일과 다르다"
    assert [(t["date"], t["tenor"]) for t in trades] == \
           [(t["date"], t["tenor"]) for t in blob["trades"]]
    assert blob["minTicket"] == sl.MIN_TICKET
    assert blob["bandFrac"] == sl.BAND_FRAC
    assert blob["bandFrom"] == sl.BAND_FROM


def test_held_change_days_are_exactly_the_trades():
    """② 보유가 바뀐 날과 친 날이 **같은 집합**이다."""
    blob = _blob()
    for k in TENORS:
        held = blob["heldFace"][k]
        changed = {d for i, d in enumerate(blob["dates"])
                   if i and held[i] != held[i - 1]}
        traded = {t["date"] for t in blob["trades"] if t["tenor"] == k}
        assert changed == traded, f"{k}: {sorted(changed ^ traded)[:5]}"
        assert changed


#: 라이브 payload 의 폭 — `/api/momentum/sleeve` 의 `standalone.legs[].band`,
#: 기준일 2026-12-02 실측. CSV 가 pv01 을 정수로 반올림해 딱 떨어지지 않는다.
LIVE_BAND_2026_12_02 = 734_011_688.85


def test_band_matches_the_live_rule():
    """③ 밴드가 등록 규칙의 그 함수에서 난다."""
    blob = _blob()
    _held, bands, _tr, meta = _rebuild()
    last = meta["dates"][-1]
    assert blob["bandLast"] == round(bands[last], 2)
    rel = abs(bands[last] - LIVE_BAND_2026_12_02) / LIVE_BAND_2026_12_02
    assert rel < 1e-5, f"라이브 폭과 {rel:.2e} 벌어졌다"


def test_planted_defect_goes_red():
    """④ 최소 티켓 가드를 빼면 ② 가 깨진다 — 가드가 그 자리를 실제로 잰다."""
    held, _b, trades, meta = _rebuild(ticket_guard=False)
    broke = False
    for k in TENORS:
        xs = [held[k][d] for d in meta["dates"]]
        changed = {d for i, d in enumerate(meta["dates"]) if i and xs[i] != xs[i - 1]}
        traded = {t["date"] for t in trades if t["tenor"] == k}
        if changed != traded:
            broke = True
    assert broke, "가드를 빼도 집합이 같다면 ② 가 아무것도 안 재고 있다"


def test_ledger_is_carried_verbatim():
    """⑤ 원장은 **옮겨 적기만** 한다 — 굽기가 체결을 셈하지 않는다."""
    blob = _blob()
    raw = json.loads((BACKEND / "output" / "sleeve_daily_ledger.json")
                     .read_text(encoding="utf-8"))["rows"]
    assert len(blob["ledger"]) == len(raw)
    for got, src in zip(blob["ledger"], raw):
        assert got["date"] == src["date"]
        assert got["scored"] == bool(src.get("scored"))
        for k, leg in src["legs"].items():
            assert got["legs"][k]["heldFace"] == leg["signed_face"]
            assert got["legs"][k]["order"] == leg.get("order", leg.get("delta"))


def test_ledger_covers_the_live_registration_but_not_the_void_one():
    """⑥ **어느 등록부터 원장이 실물인가** — 이 수가 면의 갈림을 정한다.

    ★이 시험은 명제가 아니라 **실측을 못 박는 자리**다. 2026-12-03 에 「등록 후는
     원장, 그 전은 재현」을 세우려다 걸린 사실이 이것이다:

         옛 동결일 2026-09-15 뒤   거래일 56 · 원장 5  → **51일 구멍**(09-17~11-27)
         재등록   2026-11-30 뒤   거래일  3 · 원장 3  → 구멍 없음

     09-15 등록은 `sleeve_monitor.py:60-73` 이 **무효**라 적고 그 줄들은 영영
     채점되지 않는다. 그래서 「등록 후 = 원장」이 성립하는 등록은 **재등록**뿐이다.
    """
    blob = _blob()
    axis = blob["dates"]
    have = {r["date"] for r in blob["ledger"]}
    live_from = min(r["date"] for r in blob["ledger"] if r["scored"])
    live_days = [d for d in axis if d >= live_from]
    assert [d for d in live_days if d not in have] == [], "살아 있는 등록 창에 구멍이 있다"

    void_from = min(r["date"] for r in blob["ledger"] if not r["scored"])
    void_days = [d for d in axis if d >= void_from]
    gap = [d for d in void_days if d not in have]
    assert len(gap) > 40, "무효 등록 창의 구멍이 사라졌다 — 면의 갈림을 다시 보라"
