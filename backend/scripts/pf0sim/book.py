# -*- coding: utf-8 -*-
"""DV01 표 × 엔진 단위손익 → **슬리브 일별 손익**. 그리고 거래비용.

    sleeve[b] = Σ_다리 (dv01[다리][b] / UNIT) x unit_daily[다리][b]  −  cost[b]
    cost[b]   = Σ_다리 |dv01[b] − dv01[b−1]| x 왕복bp / 2

비용 식은 **이 리포에 이미 있는 것**이다(`scripts/pf0/engine.pnl` 의 그 줄,
`costs.yaml` 의 왕복 bp). 엔진은 거래비용을 안 센다 — 평가·캐리·롤다운·조달만
센다. 그래서 비용만 이 자리에서 얹는다. 두 번 세지 않게 **캐리는 안 얹는다**
(엔진의 다리 손익에 이미 들어 있다).
"""
from __future__ import annotations

from . import curves, price

#: 다리 접두 → `costs.yaml` 의 비용 묶음. `pf0/engine.COST_GROUP` 과 같은 사전이다.
COST_GROUP = {"IRS": "irs", "KTB": "ktb_cash", "CREDIT": "credit", "FUT": "ktb_futures"}


def leg_of(key: str, mkt: dict, base) -> dict:
    """`instrument_key` → 엔진이 받는 다리 하나(단위 환산은 `price` 가 한다)."""
    parts = key.split(":")
    if parts[0] == "IRS":
        t = parts[1]
        return price.swap_leg(t, curves.YEARS[t], mkt["irs"][t], mkt["cd"], base)
    if parts[0] == "KTB":
        t = parts[1]
        return price.bond_leg("KTB", t, curves.YEARS[t], mkt["credit"][("KTB", t)], base)
    if parts[0] == "CREDIT":
        sector, t = parts[1], parts[2]
        return price.bond_leg(sector, t, curves.YEARS[t],
                              mkt["credit"][(sector, t)], base)
    if parts[0] == "FUT":
        return price.futures_leg(parts[1], mkt["implied"][parts[1]], base)
    raise KeyError("{}: 엔진에 실을 모양을 모르는 다리".format(key))


def round_trip_bp(key: str) -> float:
    from scripts.pf0.engine import COSTS

    return float(COSTS["round_trip_bp"][COST_GROUP[key.split(":")[0]]])


def sleeve_daily(dv01: dict[str, list[float]], unit: dict[str, list[float]],
                 n: int) -> tuple[list[float], float]:
    """(일별 손익, 기간 총 거래비용). `dv01` 의 길이는 `n` 이다."""
    out = [0.0] * n
    cost_tot = 0.0
    for key, dvs in dv01.items():
        u = unit[key]
        rt = round_trip_bp(key)
        for i in range(n):
            if dvs[i]:
                out[i] += dvs[i] / price.UNIT_DV01 * u[i]
            # ★기준일은 **들고 있는 것**이다 — 새로 산 게 아니므로 비용이 없다.
            #  0 으로 두면 출발 북을 다시 사는 비용이 하루에 다 실린다.
            c = 0.0 if i == 0 else abs(dvs[i] - dvs[i - 1]) * rt / 2.0
            if c:
                out[i] -= c
                cost_tot += c
    return out, cost_tot
