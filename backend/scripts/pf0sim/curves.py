# -*- coding: utf-8 -*-
"""경로 위의 **시장 자료** — 역사 뒤에 시뮬 영업일을 이어 붙인다. 신호 전용.

    level(t, i) = level(t, 기준일) + shocked_bp(t, i) / 100     (%)

`shocked_bp` 는 **엔진이 그날 실제로 쓴 커브**다 — 2026-12-03 개정부터
`shock.Path.daily` 가 `/api/simulate` 의 `shockedCurves` 를 그대로 들고 있고,
`bp_at`·`bond_bp_at` 이 거기서 테너만 고른다(팩터를 다시 곱하지 않는다).
그 전에는 이 레인이 램프를 **영업일**로 다시 유도해 썼는데 엔진의 채권 쪽
팩터는 **달력일**이라 최대 0.0152 갈려 있었다(`shock.py` 머리의 실측).

이 파일의 수로는 **신호만** 돌린다 — 값은 `price.py` 가 엔진으로 낸다.

## 짧은 끝은 안 움직인다 — 그게 이 시나리오의 뜻이다

금통위 이벤트가 없으므로(`events: []`) CD·콜은 지평 내내 그대로다. 「금리가
250bp 오른다」가 아니라 「**기준금리는 그대로인데** 3Y 가 250bp 오른다」다.
`scenario.ts::generateShockCurves` 의 그 주석이 이 사실을 못박아 둔다.
"""
from __future__ import annotations

import datetime as dt
from functools import lru_cache

#: mrseries·IRS 표가 쓰는 테너 → 연. 새 사전을 만들지 않으려 했지만 이 둘의
#: 교집합(`1.5Y` 라벨)이 어느 한쪽에도 통째로 없다.
YEARS = {"3M": 0.25, "6M": 0.5, "9M": 0.75, "1Y": 1.0, "1.5Y": 1.5, "2Y": 2.0,
         "2.5Y": 2.5, "3Y": 3.0, "4Y": 4.0, "5Y": 5.0, "6Y": 6.0, "7Y": 7.0,
         "8Y": 8.0, "9Y": 9.0, "10Y": 10.0, "20Y": 20.0, "30Y": 30.0}


@lru_cache(maxsize=1)
def base_market() -> dict:
    """마지막 자료일의 시장 — IRS par · 국고/크레딧 민평 · 선물 벤더 내재금리.

    ★자료일은 **셋의 교집합의 마지막 날**이다. 한 원천만 보고 날을 정하면 다른
     원천이 그날 비어 있는 채로 「오늘」이 선다.
    """
    from app import creditmatrix as cm
    from app import futures as ft
    from scripts.pf0 import adapter_rv as arv

    cr, ir = arv.marks()
    fut = ft.load()
    f_last = min(fut.series[t].dates[-1] for t in ("3Y", "10Y"))
    asof = max(d for d in cr.index if d in ir.index
               and dt.date.fromisoformat(d) <= f_last)
    implied = {t: ft.implied_on_or_before(fut.series[t], dt.date.fromisoformat(asof), t)
               for t in ("3Y", "10Y")}
    return {
        "asof": asof,
        "irs": {k: float(ir.at[asof, "IRS:" + k])
                for k in ("6M", "9M", "1Y", "1.5Y", "2Y", "3Y", "4Y", "5Y",
                          "6Y", "7Y", "8Y", "9Y", "10Y")},
        "cd": float(ir.at[asof, "cd_rate"]), "call": float(ir.at[asof, "call_rate"]),
        "credit": {(s, t): float(cr.at[asof, (s, t)])
                   for s in cm.BOND_TYPES for _c, t, _y in cm.TENOR_COLS
                   if (s, t) in cr.columns and cr.at[asof, (s, t)] == cr.at[asof, (s, t)]},
        "implied": implied,
        "cr": cr, "ir": ir,
    }


def irs_pct(path, i: int, tenor: str, mkt: dict) -> float:
    return mkt["irs"][tenor] + path.bp_at(YEARS[tenor], i) / 100.0


def bond_pct(path, i: int, sector: str, tenor: str, mkt: dict) -> float:
    return mkt["credit"][(sector, tenor)] + path.bond_bp_at(YEARS[tenor], i) / 100.0


def implied_pct(path, i: int, tenor: str, mkt: dict) -> float:
    """선물 내재금리 — **상장 만기 고정**에서 국채 커브를 읽는다(늙지 않는다)."""
    return mkt["implied"][tenor] + path.bond_bp_at(YEARS[tenor], i) / 100.0


def sim_frames(path, mkt: dict) -> tuple["object", "object"]:
    """역사 + 시뮬 영업일을 이은 `(cr, ir)` — RV 규칙이 그대로 먹는 모양.

    ⚠영업일만 붙인다. `adapter_rv.picks` 는 「그 달의 **마지막 행**」을 결정일로
     보므로 토요일 한 줄이 끼면 그 토요일이 결정일이 된다.
    """
    import pandas as pd

    cr, ir = mkt["cr"], mkt["ir"]
    rows_cr, rows_ir, idx = [], [], []
    for i, (d, _c, _f) in enumerate(path.steps):
        if i == 0:
            continue
        idx.append(d.isoformat())
        rows_cr.append({c: (mkt["credit"][c] + path.bond_bp_at(YEARS[c[1]], i) / 100.0
                            if c in mkt["credit"] else float("nan"))
                        for c in cr.columns})
        r = {"IRS:" + k: irs_pct(path, i, k, mkt) for k in mkt["irs"]}
        r["cd_rate"], r["call_rate"] = mkt["cd"], mkt["call"]
        rows_ir.append(r)
    add_cr = pd.DataFrame(rows_cr, index=idx, columns=cr.columns)
    add_ir = pd.DataFrame(rows_ir, index=idx, columns=ir.columns)
    hist = [d for d in cr.index if d <= mkt["asof"]]
    out_cr = pd.concat([cr.loc[hist], add_cr]).sort_index()
    hist_ir = [d for d in ir.index if d <= mkt["asof"]]
    return out_cr, pd.concat([ir.loc[hist_ir], add_ir]).sort_index()
