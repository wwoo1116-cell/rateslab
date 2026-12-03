# -*- coding: utf-8 -*-
"""Momentum sleeve adapter — wraps the REGISTERED IRS 50/50 sleeve. No refitting.

Rule, weights, lookbacks, vol targets and the no-trade band all come from the
sleeve's own modules; this file only reshapes their output into the PF0 contract
(date, sleeve, instrument_key, dv01_krw_per_bp) and reads back the native PnL.

Sign: `momentum_irs_evaluate.load_irs_series` feeds the engine px = -rate_bp, and
`ctabacktest.book_simulate` books pnl = pos/100 * dpx, so dv01 := pos/100 gives
pnl = -dv01 * dy(bp) -> +dv01 gains when yields fall. Same identity
`sleeve_allocation.py` uses when it writes sl_dv01_*.
"""
from __future__ import annotations

from pathlib import Path

import pandas as pd

from app import momentum as mo                             # noqa: E402
from scripts import momentum_irs_books as mib              # noqa: E402
from scripts import momentum_irs_evaluate as mie           # noqa: E402
from scripts import momentum_irs_legs as ml                # noqa: E402
from scripts.momentum_theme_books import pnl_of            # noqa: E402

#: the registered 50/50 split: trend half, four macro themes sharing the other half.
BOOKS = ("trend", "cycle", "policy", "trade", "risk")
BW = {"trend": 0.5, "cycle": 0.125, "policy": 0.125, "trade": 0.125, "risk": 0.125}
#: 굽는 자리 — `backend/.cache/` 는 gitignore 돼 있다(`dev_marker` 선례).
CACHE = Path(__file__).resolve().parents[2] / ".cache" / "pf0_momentum.parquet"
CACHE.parent.mkdir(parents=True, exist_ok=True)


def _build(end: str | None = None) -> pd.DataFrame:
    # ★`end=None` = 자료가 있는 마지막 봉까지 [OWNER 2026-12-03 — 「데이터는
    #  오늘까지」]. 이 손잡이는 `load_irs_series` 가 **그 쓰임을 위해** 가진
    #  것이다(그 독스트링: 「None = 라이브 … 슬리브 집행 경로만 이것이다」).
    #  ⚠선물 북의 09-08 동결(`app/momentum.py::FREEZE`)과는 **다른 벽**이고,
    #   그쪽은 안 건드린다 — 같은 상수를 옮기면 그 등록의 채점이 샌다.
    series = mie.load_irs_series(end=end)
    sig = mib.registered_signals(series)
    books = {"trend": ml._book(series, signal=mo.SIGNAL, vol_window=mo.VOL_WINDOW),
             **mib.macro_books(series, sig, mo.VOL_WINDOW)}
    start = mib.start_of(sig)
    dates = [str(x)[:10] for x in books["trend"]["dates"]]

    rows = []
    for i, d in enumerate(dates):
        if d < start or (end is not None and d > end):
            continue
        for k in ("3Y", "10Y"):
            rows.append({"date": d, "sleeve": "MOM", "instrument_key": f"IRS:{k}",
                         "dv01_krw_per_bp": sum(BW[b] * books[b]["pos"][k][i] / 100.0
                                                for b in BOOKS)})
    pos = pd.DataFrame(rows)

    net = sum(BW[b] * pnl_of(books[b]) for b in BOOKS)
    gross = sum(BW[b] * pd.Series([p["dailyPnl"] + p["barCost"] for p in books[b]["points"]],
                                  index=[p["t"] for p in books[b]["points"]], dtype=float)
                for b in BOOKS)
    nat = pd.DataFrame({"native_pnl": net, "native_gross": gross})
    nat.index = [str(x)[:10] for x in nat.index]
    nat = nat.loc[(nat.index >= start)
                  & ((nat.index <= end) if end is not None else True)]
    nat.index.name = "date"
    out = pos.merge(nat.reset_index(), on="date", how="left")
    return out


def load(rebuild: bool = False, end: str | None = None) -> pd.DataFrame:
    """Long positions + the sleeve's native daily PnL (KRW), cached."""
    if False and CACHE.exists() and not rebuild:  # 창이 손잡이라 캐시를 안 쓴다
        return pd.read_parquet(CACHE)
    df = _build()
    df.to_parquet(CACHE, index=False)
    return df


if __name__ == "__main__":
    d = load(rebuild=True)
    print(d.head(4).to_string(), "\n...\n", d.tail(4).to_string())
    print("days", d["date"].nunique(), d["date"].min(), d["date"].max())
