# -*- coding: utf-8 -*-
"""Shared PF0 PnL engine, metrics and the stationary bootstrap.

PnL identity (one line, every sleeve):

    pnl[t+1] = -DV01[t] * dy(bp)[t->t+1] + carry_accrual[t] - cost[t]

Sign: +DV01 gains when yields fall. DV01 is stamped on the DECISION date t and
earns the move into t+1, so nothing on date t uses a t+1 mark.

Marks all come from MySQL:
    IRS:<tenor>              sim_portfolio.mkt_irs_close
    KTB:<tenor>              sim_portfolio.credit_matrix, bond_type='KTB'
    CREDIT:<sector>:<tenor>  sim_portfolio.credit_matrix, bond_type=<sector>

Costs are round-trip bp from costs.yaml; a trade of |dDV01| pays
|dDV01| * round_trip_bp / 2 (one way), looked up per column by `rt_bp`.

★2026-12-08: credit is no longer a placeholder. `credit_by_sector` carries the
owner's 2026-07 KRW-LCS measurement (median one-way `eff_half` per sector x
rating, remaining maturity <=3Y). Two sectors were never measured (MSB, CB1) and
stand on the universe median as a declared proxy -- see `costs.yaml::unvalidated`.
IRS / KTB / futures remain the desk convention (0.5bp one way).
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd
import yaml

from app.mysqldb import engine

from .adapter_rv import IRS_COL

HERE = Path(__file__).resolve().parent
ANN = 252
COSTS = yaml.safe_load((HERE / "costs.yaml").read_text(encoding="utf-8"))
COST_GROUP = {"IRS": "irs", "KTB": "ktb_cash", "CREDIT": "credit", "FUT": "ktb_futures"}


def rt_bp(col: str) -> float:
    """그 열의 **왕복 bp**. 크레딧은 섹터마다 다르다 [OWNER 2026-12-08].

    `CREDIT:<섹터>:<테너>` 는 `credit_by_sector` 를 **먼저** 본다 — 오너의
    2026-07 KRW-LCS 실측이 섹터×등급마다 다른 수를 줬다(금융채 AAA 편도
    1.400bp ↔ 금융채 AA− 2.325bp, 1.66배). 한 수로 뭉개면 은행채만 쥔 달은
    비싸게, 캐피탈채를 쥔 달은 싸게 센다. 섹터를 못 알면 `credit` 로 떨어진다.

    ★`unvalidated` 에 든 섹터(통안채·회사채)는 실측이 없어 전체 유니버스 중위를
     **대용**으로 쓴다. 그 사실은 `costs.yaml` 과 화면이 글자로 적는다 — 수를
     지어낸 것이 아니라 **대용임을 밝힌** 것이다.
    """
    head, _, rest = col.partition(":")
    group = COST_GROUP[head]
    if group == "credit" and rest:
        sector = rest.split(":")[0]
        by = COSTS.get("credit_by_sector") or {}
        if sector in by:
            return float(by[sector])
    return float(COSTS["round_trip_bp"][group])


def yields() -> pd.DataFrame:
    """date x instrument_key, in PERCENT. Columns are the engine's whole universe."""
    e = engine()
    ir = pd.read_sql("SELECT irs_date, " + ", ".join(IRS_COL.values())
                     + " FROM sim_portfolio.mkt_irs_close ORDER BY irs_date", e)
    ir["irs_date"] = pd.to_datetime(ir["irs_date"]).dt.strftime("%Y-%m-%d")
    ir = ir.set_index("irs_date").rename(columns={v: f"IRS:{k}" for k, v in IRS_COL.items()})

    from app.creditmatrix import TENOR_COLS
    cols = ", ".join(c for c, _lab, _yrs in TENOR_COLS)
    cr = pd.read_sql(f"SELECT bas_dt, bond_type, {cols} FROM sim_portfolio.credit_matrix "
                     "ORDER BY bas_dt", e)
    cr["bas_dt"] = pd.to_datetime(cr["bas_dt"]).dt.strftime("%Y-%m-%d")
    frames = [ir]
    for bt, g in cr.groupby("bond_type"):
        g = g.set_index("bas_dt").drop(columns=["bond_type"])
        g.columns = [lab for _col, lab, _yrs in TENOR_COLS]
        pre = "KTB" if bt == "KTB" else f"CREDIT:{bt}"
        frames.append(g.rename(columns={t: f"{pre}:{t}" for t in g.columns}))
    return pd.concat(frames, axis=1).sort_index().astype(float)


def pnl(pos: pd.DataFrame, y: pd.DataFrame, cost_mult: float = 1.0) -> pd.DataFrame:
    """Long position table -> (date x [mtm, carry, cost, total]) for one sleeve.

    `pos` needs date / instrument_key / dv01_krw_per_bp; carry columns are optional.
    """
    dv = pos.pivot_table(index="date", columns="instrument_key",
                         values="dv01_krw_per_bp", aggfunc="sum").fillna(0.0)
    missing = [c for c in dv.columns if c not in y.columns]
    if missing:
        raise KeyError(f"no mark for {missing}")
    # ONE calendar = the intersection of the marks this sleeve needs. Carrying a
    # missing mark forward would invent a price; dropping the row instead keeps the
    # cumulative PnL (the diff spans the gap) and only moves its attribution to the
    # next common day. Same rule as `mixedbook.py` ("한 달력 = 민평 ∩ IRS").
    need = y[list(dv.columns)].dropna(how="any")
    first = str(dv.index.min())             # 색인은 "YYYY-MM-DD" **글자**다
    dates = [d for d in need.index if str(d) >= first]
    dv = dv.reindex(dates).fillna(0.0)      # no ffill: a missing date means flat
    ybp = need.loc[dates] * 100.0
    dy = ybp.diff().shift(-1)                      # move from t close to t+1 close
    mtm = (-dv * dy).sum(axis=1).shift(1)          # booked on t+1

    carry = pd.Series(0.0, index=dates)
    for col in ("carry_credit_krw", "carry_swap_krw"):
        if col in pos.columns:
            s = pos.groupby("date")[col].sum().reindex(dates).fillna(0.0)
            carry = carry.add(s.shift(1).fillna(0.0), fill_value=0.0)

    rt = {c: rt_bp(c) for c in dv.columns}
    turn = dv.diff()
    turn.iloc[0] = dv.iloc[0]
    # the trade decided at t is executed into t+1, so its cost books with that mtm
    cost = (sum((turn[c].abs() * rt[c] / 2.0 for c in dv.columns),
                start=pd.Series(0.0, index=dv.index)) * cost_mult).shift(1)

    out = pd.DataFrame({"mtm": mtm, "carry": carry, "cost": cost}).fillna(0.0)
    out["total"] = out["mtm"] + out["carry"] - out["cost"]
    return out


# ── metrics ────────────────────────────────────────────────────────────────────

def metrics(x: pd.Series) -> dict:
    a = np.asarray(x, dtype=float)
    a = a[~np.isnan(a)]
    if len(a) < 2 or a.std(ddof=1) == 0:
        return {"ann_pnl": float("nan"), "ann_vol": float("nan"),
                "sharpe": float("nan"), "max_dd": float("nan"), "n": len(a)}
    cum = np.cumsum(a)
    dd = np.maximum.accumulate(cum) - cum
    return {"ann_pnl": float(a.mean() * ANN), "ann_vol": float(a.std(ddof=1) * np.sqrt(ANN)),
            "sharpe": float(a.mean() / a.std(ddof=1) * np.sqrt(ANN)),
            "max_dd": float(dd.max()), "n": int(len(a))}


def stationary_bootstrap(n: int, block: int, rng: np.random.Generator) -> np.ndarray:
    """Politis-Romano index path: geometric block lengths, mean `block`, wrap-around."""
    p = 1.0 / block
    idx = np.empty(n, dtype=int)
    i = rng.integers(0, n)
    for k in range(n):
        idx[k] = i
        i = rng.integers(0, n) if rng.random() < p else (i + 1) % n
    return idx


def boot_ci(x: pd.Series, stat, *, block: int = 20, n: int = 2000, seed: int = 20261202,
            lo: float = 2.5, hi: float = 97.5) -> tuple[float, float]:
    a = np.asarray(x, dtype=float)
    a = a[~np.isnan(a)]
    rng = np.random.default_rng(seed)
    vals = np.array([stat(a[stationary_bootstrap(len(a), block, rng)]) for _ in range(n)])
    vals = vals[np.isfinite(vals)]
    return float(np.percentile(vals, lo)), float(np.percentile(vals, hi))


def sharpe_of(a: np.ndarray) -> float:
    s = a.std(ddof=1)
    return float(a.mean() / s * np.sqrt(ANN)) if s > 0 else float("nan")


def ann_pnl_of(a: np.ndarray) -> float:
    return float(a.mean() * ANN)


def max_dd_of(a: np.ndarray) -> float:
    cum = np.cumsum(a)
    return float((np.maximum.accumulate(cum) - cum).max())


def min_trl(x: pd.Series, conf: float = 0.95) -> float:
    """Bailey & Lopez de Prado minimum track record length, in YEARS.

    MinTRL = 1 + (1 - g3*SR + (g4-1)/4 * SR^2) * (Z_conf / SR)^2, SR non-annualised.
    """
    from scipy import stats as sps
    a = np.asarray(x, dtype=float)
    a = a[~np.isnan(a)]
    sd = a.std(ddof=1)
    if len(a) < 10 or sd == 0:
        return float("nan")
    sr = a.mean() / sd
    if sr <= 0:
        return float("inf")
    g3 = float(sps.skew(a))
    g4 = float(sps.kurtosis(a, fisher=False))
    z = float(sps.norm.ppf(conf))
    obs = 1.0 + (1.0 - g3 * sr + (g4 - 1.0) / 4.0 * sr ** 2) * (z / sr) ** 2
    return float(obs / ANN)


def deflated_sharpe(x: pd.Series, trials: int, sr_trials_std: float | None = None) -> float:
    """Bailey & Lopez de Prado DSR: P(true SR > 0) after deflating for `trials`."""
    from scipy import stats as sps
    a = np.asarray(x, dtype=float)
    a = a[~np.isnan(a)]
    sd = a.std(ddof=1)
    if len(a) < 10 or sd == 0:
        return float("nan")
    sr = a.mean() / sd                       # per-bar
    n = len(a)
    g3, g4 = float(sps.skew(a)), float(sps.kurtosis(a, fisher=False))
    v = sr_trials_std if sr_trials_std is not None else abs(sr)
    eg = 0.5772156649
    sr0 = v * ((1 - eg) * sps.norm.ppf(1 - 1.0 / trials)
               + eg * sps.norm.ppf(1 - 1.0 / (trials * np.e)))
    den = np.sqrt((1 - g3 * sr + (g4 - 1) / 4 * sr ** 2) / (n - 1))
    return float(sps.norm.cdf((sr - sr0) / den)) if den > 0 else float("nan")
