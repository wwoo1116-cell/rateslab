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

from _cadence import DAILY_BIZ, fresh_enough                    # noqa: E402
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
    """① 파일이 **지금 규칙의 산물**이다 — 제 as-of 까지 **자른 자료**로 견준다.

    ★2026-12-07 에 가른 시험이다. 전에는 `blob["dates"] == meta["dates"]` 로
     **오늘까지의 자료 전부**와 견줬고, 그래서 장이 하루 열리면 그 날짜가 자료에만
     생겨 **매일 아침 빨개졌다**(실측: 파일 …12-02 · 자료 …12-04 · 자료에만
     ['2026-12-03','2026-12-04']). 그 빨강은 규칙이 틀렸다는 말이 아니라 「구운
     지 이틀 됐다」는 말이었는데, 단정이 그 둘을 구별하지 못했다.

     지금 이 시험은 **날짜와 무관**하다: 파일의 마지막 날까지로 자료를 자르고,
     그 구간에서 규칙이 파일과 한 자도 다르지 않은지 본다. 「구운 지 오래됐다」는
     아래 `test_json_is_fresh_for_its_cadence` 가 따로 말한다.
    """
    blob = _blob()
    held, _bands, trades, meta = _rebuild()
    cut = blob["dates"][-1]

    # 자료는 늘어날 수 있지만, 파일의 날짜들은 자료의 **머리와 같아야** 한다.
    n = len(blob["dates"])
    assert blob["dates"] == meta["dates"][:n], (
        "파일의 날짜가 자료의 머리와 다르다 — 자료가 **고쳐 쓰인** 것이다"
        "(늘어난 것이 아니다). 늘어난 것은 신선도 시험이 본다.")

    for k in TENORS:
        got = [held[k][d] for d in blob["dates"]]
        assert blob["heldFace"][k] == got, f"{k}: 보유 경로가 파일과 다르다"
    # 친 날도 **자른 구간 안에서만** 견준다.
    assert [(t["date"], t["tenor"]) for t in trades if t["date"] <= cut] == \
           [(t["date"], t["tenor"]) for t in blob["trades"]]
    assert blob["minTicket"] == sl.MIN_TICKET
    assert blob["bandFrac"] == sl.BAND_FRAC
    assert blob["bandFrom"] == sl.BAND_FROM


def test_json_is_fresh_for_its_cadence():
    """①b **신선도는 따로 묻는다** — 문턱은 이 계열의 주기에서 나온다.

    모멘텀 원장은 **영업일마다** 다시 굽는다. 하루 늦는 것은 굽는 시각 때문에
    정상이고, 사흘이면 굽기가 멈춘 것이다(`_cadence.DAILY_BIZ`). 90일 같은
    뭉뚱그린 수를 쓰면 일별 계열이 멈춘 것을 못 본다.
    """
    blob = _blob()
    _held, _bands, _tr, meta = _rebuild()
    ok, why = fresh_enough(blob["dates"][-1], meta["dates"][-1], DAILY_BIZ)
    assert ok, why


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
#: 그 상수가 **어느 날의 수인가**. 날짜를 적어 두지 않아서 「마지막 날」과
#: 견주고 있었고, 그래서 하루가 지나면 반드시 빨개졌다 [2026-12-07].
LIVE_BAND_ASOF = "2026-12-02"


def test_band_matches_the_live_rule():
    """③ 밴드가 등록 규칙의 그 함수에서 난다 — **기준일의** 밴드와 견준다.

    ★2026-12-07 에 가른 시험이다. 전에는 「자료의 마지막 날 밴드」를 **2026-12-02
     기준 라이브 상수**와 견줬다. 장이 하루 열리면 왼쪽은 새 날의 밴드가 되고
     상수는 그대로여서 **반드시 빨개진다**(실측 734,011,567 vs 733,451,193).
     그 빨강은 규칙이 아니라 날짜의 말이었다.

     상수는 **그 기준일**(`LIVE_BAND_ASOF`)의 수이므로 그 날의 밴드와 견준다.
     파일이 적어 둔 `bandLast` 는 **파일의 마지막 날** 밴드와 견준다 — 둘 다
     날짜가 고정돼 있어 다시는 날짜 때문에 빨개지지 않는다.
    """
    blob = _blob()
    _held, bands, _tr, _meta = _rebuild()

    # (a) 파일의 수 = 파일이 끝나는 날의 밴드
    file_last = blob["dates"][-1]
    assert blob["bandLast"] == round(bands[file_last], 2), (
        f"파일의 bandLast 가 {file_last} 의 밴드와 다르다")

    # (b) 라이브 상수 = 그 기준일의 밴드
    assert LIVE_BAND_ASOF in bands, f"{LIVE_BAND_ASOF} 가 자료에 없어요"
    rel = abs(bands[LIVE_BAND_ASOF] - LIVE_BAND_2026_12_02) / LIVE_BAND_2026_12_02
    assert rel < 1e-5, f"{LIVE_BAND_ASOF} 라이브 폭과 {rel:.2e} 벌어졌다"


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
    raw_all = json.loads((BACKEND / "output" / "sleeve_daily_ledger.json")
                         .read_text(encoding="utf-8"))["rows"]
    # ★원장은 **자라는 파일**이다. 구운 뒤에 붙은 행까지 세면 「하루가 지나서」
    #  빨개진다(실측 10 vs 12, 2026-12-07). 구운 날까지로 자른다 — 옮겨 적기가
    #  옳았는지는 그 구간에서 판정된다.
    cut = blob["dates"][-1]
    raw = [r for r in raw_all if r["date"] <= cut]
    assert len(blob["ledger"]) == len(raw), (
        f"구운 날({cut})까지의 원장 행 수가 다르다 — "
        f"파일 {len(blob['ledger'])} · 원장 {len(raw)}")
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
