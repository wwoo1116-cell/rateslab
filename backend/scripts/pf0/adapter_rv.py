# -*- coding: utf-8 -*-
"""RV sleeve adapter — SCRATCH trading rule. The RV screen has none.

The screen (backend/app/rv.py) is a credit-attractiveness RANKER and says so
("랭킹이지 투자판단이 아니다"). PF0's brief supplies the default rule; this file
implements exactly that and nothing else:

  * monthly rebalance on the first business day, decision at the PRIOR close
    -> the DV01 row is stamped on the last business day of the previous month,
       and PnL accrues from that close forward (engine convention).
  * long the K=3 cheapest sector x tenor buckets by the screen's own
    attractiveness metric = rv.rank_pct of the sector-vs-anchor spread over the
    screen's 52-week window (rv.ANNUAL_OBS = 252 observations). Cheap = wide
    = high percentile.
  * ANCHOR: rv.base_of — the screen anchors the spread sectors on KDB, not on
    KTB. PF0's brief says "spread vs KTB" parenthetically; the screen's own metric
    is the anchored one, and reusing it (rather than re-deriving a KTB-only
    spread) is what "the existing RV attractiveness metric" means. Deviation logged.
  * hedge each credit DV01 with IRS pay-fixed, split across the two nearest IRS
    tenors by remaining maturity -> parallel AND bucket neutral by construction.
  * carry kept as TWO separate terms: (credit yield - RP funding) and
    (CD91 received - IRS fixed paid).

★2026-12-03 — 이 파일은 하루에 두 번 뒤집혔다. 기록을 남긴다:
   오전 지시 「Outright 로 ㄱㄱ」 → 헤지 다리를 걷었다. 실측: 칼마 0.009 → **-0.141**,
   MDD 3.5억 → **10.5억**(2022 금리 급등에서만 -6.8억). 듀레이션이 그대로 남아서다.
   오후 지시(확정) 「DV01 hedged with IRS tenor-matched」 → **헤지판으로 되돌렸다.**
   ⇒ 지금 이 파일은 **헤지판**이고, 아웃라이트 판은 어디에도 안 남아 있다.

⚠이 북은 **크레딧 북이 아니다**: PF0 가 잰 대로 손익 분산의 약 80%가
 **국고-IRS 베이시스**다. 화면이 그 사실을 폭포의 한 칸으로 **드러낸다**(숨기지 않는다).

Universe restriction (data, not taste): credit tenors must sit inside the IRS grid
[6M, 10Y] to be hedgeable at all. 3M (below IRS 6M) and 20Y/30Y (above IRS 10Y)
are dropped. KTB itself is the ultimate anchor and is not a candidate.

Sizing: unit risk — every bucket carries UNIT_DV01 KRW/bp. The sleeve has no
registered size, so this is FLAGGED as a PF0 choice. It only sets the level;
every probe here is risk-normalised.
"""
from __future__ import annotations

import warnings

from pathlib import Path

import pandas as pd

from app.mysqldb import engine  # noqa: E402  (IRS half only; credit goes through creditmatrix)

from app import creditmatrix as cm                           # noqa: E402
from app import rv as rvscreen                               # noqa: E402

#: IRS tenors in mkt_irs_close, in years.
IRS_YEARS = {"6M": 0.5, "9M": 0.75, "1Y": 1.0, "1.5Y": 1.5, "2Y": 2.0, "3Y": 3.0,
             "4Y": 4.0, "5Y": 5.0, "6Y": 6.0, "7Y": 7.0, "8Y": 8.0, "9Y": 9.0,
             "10Y": 10.0}
IRS_COL = {"6M": "irs_6m", "9M": "irs_9m", "1Y": "irs_1y", "1.5Y": "irs_18m",
           "2Y": "irs_2y", "3Y": "irs_3y", "4Y": "irs_4y", "5Y": "irs_5y",
           "6Y": "irs_6y", "7Y": "irs_7y", "8Y": "irs_8y", "9Y": "irs_9y",
           "10Y": "irs_10y"}
#: hedgeable credit tenors = inside the IRS grid.
CREDIT_TENORS = [lab for _c, lab, y in cm.TENOR_COLS if 0.5 <= y <= 10.0]
K = 3
UNIT_DV01 = 1_000_000.0          # KRW/bp per bucket — PF0 choice, flagged
DAYS = 252
CACHE = Path(__file__).resolve().parents[2] / ".cache" / "pf0_rv.parquet"
CACHE.parent.mkdir(parents=True, exist_ok=True)


def marks() -> tuple[pd.DataFrame, pd.DataFrame]:
    """(credit yields: date x (sector,tenor) in %, rates: date x IRS/CD/call in %).

    The credit half goes through `creditmatrix._fetch()` rather than raw SQL, because
    that loader carries two rules a raw read silently breaks:
      * **a yield of 0 is MISSING**, not a rate (`rate_or_none`; the module calls this
        "이 리포에서 0 을 금리로 읽는 것이 가장 비싼 실수"), and
      * a (sector, tenor) only exists if it is observed on >= 50% of days
        (`_COVERAGE_FLOOR`) — which is how 통안채 5Y/7Y/10Y, a curve that does not
        exist, is kept out of the universe.
    Reading raw SQL instead cost this pass a 65-bar hole (2024-06-28 .. 2024-09-27):
    MSB 5/7/10Y came through as 0.000, scored a 99th-percentile "spread", were picked
    for three straight months, and then produced zero duration, so every row was
    dropped and the sleeve silently held nothing.
    """
    e = engine()
    m = cm._fetch()
    cr = pd.DataFrame(
        {(bt, tn): pd.Series(vals, index=[d.isoformat() for d in m.dates], dtype=float)
         for (bt, tn), vals in m.values.items()})
    cr.columns = pd.MultiIndex.from_tuples(list(cr.columns))
    ir = pd.read_sql("SELECT irs_date, " + ", ".join(IRS_COL.values())
                     + ", cd_rate, call_rate FROM sim_portfolio.mkt_irs_close "
                     "ORDER BY irs_date", e)
    ir["irs_date"] = pd.to_datetime(ir["irs_date"]).dt.strftime("%Y-%m-%d")
    ir = ir.set_index("irs_date").rename(
        columns={v: f"IRS:{k}" for k, v in IRS_COL.items()})
    return cr.sort_index(axis=1), ir.astype(float)


def hedge_split(years: float) -> list[tuple[str, float]]:
    """The two nearest IRS tenors and their weights. Exact at a grid point."""
    grid = sorted(IRS_YEARS.items(), key=lambda kv: kv[1])
    for (a, ya), (b, yb) in zip(grid, grid[1:]):
        if ya <= years <= yb:
            if years == ya:
                return [(a, 1.0)]
            if years == yb:
                return [(b, 1.0)]
            w = (yb - years) / (yb - ya)
            return [(a, w), (b, 1.0 - w)]
    raise ValueError(f"{years}y is outside the IRS grid")


def _spreads(cr: pd.DataFrame) -> dict[tuple[str, str], pd.Series]:
    """sector - its own anchor, in bp, on the credit calendar.

    Universe = `creditmatrix.BOND_TYPES`, the screen's own eight. credit_matrix also
    holds CB2..CB5 (AA+..A corporates) but the screen says in so many words that they
    are not its universe, so ranking them here would be a different screen.
    """
    sectors = sorted({s for s, _t in cr.columns} & set(cm.BOND_TYPES))
    out = {}
    for s in sectors:
        base = rvscreen.base_of(s)
        if base == s or base not in sectors:
            continue
        for t in CREDIT_TENORS:
            if (s, t) not in cr.columns or (base, t) not in cr.columns:
                continue
            sp = (cr[(s, t)] - cr[(base, t)]) * 100.0
            if sp.notna().sum() >= rvscreen.ANNUAL_OBS + 1:
                out[(s, t)] = sp
    return out


def picks(cr: pd.DataFrame) -> dict[str, list[tuple[str, str, float]]]:
    """decision date (last business day of each month) -> K cheapest buckets."""
    sp = _spreads(cr)
    dates = list(cr.index)
    at = {d: i for i, d in enumerate(dates)}
    last: dict[str, str] = {}
    for d in dates:
        last[d[:7]] = d                                      # last obs of each month
    out = {}
    for _m, d in sorted(last.items()):
        i = at[d]
        cand = []
        for key, s in sp.items():
            hist = s.iloc[max(0, i - rvscreen.ANNUAL_OBS + 1):i + 1].dropna()
            now = s.iloc[i]
            if pd.isna(now) or len(hist) < rvscreen.ANNUAL_OBS:
                continue
            cand.append((-rvscreen.rank_pct(list(hist), float(now)), key[0], key[1]))
        if len(cand) < K:
            continue
        cand.sort()
        out[d] = [(s, t, -r) for r, s, t in cand[:K]]
    return out


def _build() -> pd.DataFrame:
    cr, ir = marks()
    chosen = picks(cr)
    dates = [d for d in cr.index if d in ir.index]            # common calendar
    held, rows, skipped = None, [], []
    for d in dates:
        if d in chosen:
            held = chosen[d]
        if held is None:
            continue
        for sector, tenor, pct in held:
            years = cm.TENOR_YEARS[tenor]
            y_cr = cr.at[d, (sector, tenor)]
            if pd.isna(y_cr):
                skipped.append((d, sector, tenor, "no mark"))
                continue
            dur = rvscreen.par_duration(float(y_cr) / 100.0, years)
            if dur <= 0:
                skipped.append((d, sector, tenor, f"duration {dur}"))
                continue
            face = UNIT_DV01 / (dur * 1e-4)
            rp = float(ir.at[d, "call_rate"])
            cd = float(ir.at[d, "cd_rate"])
            rows.append({"date": d, "sleeve": "RV",
                         "instrument_key": f"CREDIT:{sector}:{tenor}",
                         "dv01_krw_per_bp": UNIT_DV01,
                         "carry_credit_krw": face * (float(y_cr) - rp) / 100.0 / DAYS,
                         "carry_swap_krw": 0.0, "notional_krw": face, "rank_pct": pct})
            for itn, w in hedge_split(years):
                y_ir = ir.at[d, f"IRS:{itn}"]
                if pd.isna(y_ir):
                    continue
                d_ir = rvscreen.par_duration(float(y_ir) / 100.0, IRS_YEARS[itn])
                face_ir = (UNIT_DV01 * w) / (d_ir * 1e-4) if d_ir > 0 else 0.0
                rows.append({"date": d, "sleeve": "RV",
                             "instrument_key": f"IRS:{itn}",
                             "dv01_krw_per_bp": -UNIT_DV01 * w,
                             "carry_credit_krw": 0.0,
                             "carry_swap_krw": face_ir * (cd - float(y_ir)) / 100.0 / DAYS,
                             "notional_krw": -face_ir, "rank_pct": float("nan")})
    df = pd.DataFrame(rows)
    # Silence is the failure mode to avoid here: a bucket the rule picked but could not
    # be marked used to vanish without a word. Dropping any is a defect, so say so.
    if skipped:
        raise RuntimeError(
            f"RV: {len(skipped)} picked bucket-days had no usable mark, e.g. "
            f"{skipped[:3]}. The universe filter let through a series the screen "
            f"excludes — fix the filter, do not drop the days.")
    gap = [(a, b) for a, b in zip(sorted(df["date"].unique()),
                                  sorted(df["date"].unique())[1:])
           if (pd.Timestamp(b) - pd.Timestamp(a)).days > 10]
    if gap:
        raise RuntimeError(f"RV: holding gaps longer than 10 days: {gap}")
    agg = {"dv01_krw_per_bp": "sum", "carry_credit_krw": "sum",
           "carry_swap_krw": "sum", "notional_krw": "sum", "rank_pct": "mean"}
    return df.groupby(["date", "sleeve", "instrument_key"], as_index=False).agg(agg)


def load(rebuild: bool = False) -> pd.DataFrame:
    """캐시는 **자료보다 새로울 때만** 쓴다.

    ★2026-12-07: 종전에는 `CACHE.exists()` 하나로 끝이었다. 그래서 장이 이틀
     열린 뒤에도 RV 가 **12-02 에 멈춘 캐시**를 돌려줬고, 합치는 쪽이 세 신호의
     교집합을 쓰므로 **북 전체의 as-of 가 거기 묶였다**(MR·Momentum 은 12-04 까지
     있었다). 되굽기를 아무리 돌려도 수가 안 움직이는 모양이고, 「굽기가 돌았다」와
     「새 자료로 돌았다」를 구별할 수 없었다.

     판정은 **캐시의 마지막 날 vs 민평 자료의 마지막 날**이다 — 자료가 앞서면
     다시 짓는다. 자료를 못 읽으면(오프라인) 캐시를 쓴다 — 그건 「모른다」이지
     「새 것」이 아니므로, 쓰되 조용히 지나가지 않게 경고를 남긴다.
    """
    if rebuild or not CACHE.exists():
        df = _build()
        df.to_parquet(CACHE, index=False)
        return df

    cached = pd.read_parquet(CACHE)
    try:
        src_last = str(max(cm.load().dates))[:10]   # `cm` 은 모듈 머리에서 이미 받았다
    except Exception as exc:  # noqa: BLE001 — 자료를 못 읽는 것은 판정 불가다
        warnings.warn(
            f"RV 캐시의 신선도를 판정할 수 없어요({type(exc).__name__}: {exc}) — "
            f"캐시를 그대로 씁니다. 마지막 날 {str(cached['date'].max())[:10]}",
            stacklevel=2)
        return cached

    if str(cached["date"].max())[:10] >= src_last:
        return cached
    df = _build()
    df.to_parquet(CACHE, index=False)
    return df


if __name__ == "__main__":
    d = load(rebuild=True)
    print(d.head(10).to_string())
    print("days", d["date"].nunique(), d["date"].min(), d["date"].max())
    print("rebalances", len(picks(marks()[0])))
