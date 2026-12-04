# -*- coding: utf-8 -*-
"""KTB 선물 **벤더 내재수익률**의 일별 스냅샷 (2026-12-04).

    cd backend && python scripts/pf0/build_volstate_csv.py
    → backend/data/ktb_futures_implied_daily.csv

## 왜 이 파일이 있나

1. **수준의 정본은 벤더 내재수익률 하나뿐이다.** 같은 표의 `종가`는 계약별
   가격이고, 엔진이 손익에 쓰는 `price_adj`(`mkt_futures_investor_close`)는
   **후방조정** 계열이다 — 조정가는 *차분*에만 유효하고 수준으로 읽으면
   안 된다. 그래서 수준은 `선물내재수익률` 을 **그대로**(퍼센트, 변환·역산
   없이) 싣는다.
2. **롤일의 차분은 유령이다.** 분기 롤일의 Δ내재는 앞 계약 마지막 값과 뒷
   계약 첫 값의 차라 아무도 실현할 수 없다(실측 최대 25.6bp/거래 —
   `app/futures.py::roll_days` 머리). 그 날과 전일 관측이 없는 날의 Δ는
   **빈칸**으로 둔다. 0 으로 채우면 「거래 가능한 무변화」와 구별이 사라진다.
3. **스냅샷**이라서 오늘 이후의 작업이 DB 자격증명 없이 재현된다. 이 스크립트가
   라이브 MySQL 을 읽는 유일한 단계다.

롤 탐지는 `app.futures.roll_days` 를 **그대로 부른다**(달력 규약·휴장 보정이
거기 들어 있다). 질의는 `app/futures.py:171-174` 의 벤더 패턴과 같다.
"""

from __future__ import annotations

import csv
import datetime as dt
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "backend"))

from app.futures import VENDOR_TABLE, roll_days  # noqa: E402
from app.mysqldb import read_sql  # noqa: E402

START = dt.date(2017, 1, 1)
OUT = REPO / "backend" / "data" / "ktb_futures_implied_daily.csv"


def _load(tbl: str) -> dict[dt.date, float]:
    rows = read_sql(
        f"SELECT 일자, 종가, 선물내재수익률 FROM {tbl} "
        "WHERE 종가 IS NOT NULL AND 선물내재수익률 IS NOT NULL"
    )
    return {(d.date() if hasattr(d, "date") else d): float(y) for d, _p, y in rows}


def main() -> int:
    series = {t: _load(tbl) for t, tbl in VENDOR_TABLE.items()}
    # 롤 달력은 **전 이력**의 거래일 위에서 잰다 — 2017 로 자른 뒤 재면 첫 분기의
    # 「직전 거래일」이 잘린 자료의 끝으로 밀릴 수 있다.
    rolls = {t: roll_days(sorted(obs)) for t, obs in series.items()}

    dates = sorted(d for obs in series.values() for d in obs if d >= START)
    dates = sorted(set(dates))

    masked = {t: {"first": 0, "prev": 0, "roll": 0} for t in VENDOR_TABLE}
    out_rows = []
    for i, d in enumerate(dates):
        row = {"date": d.isoformat()}
        for t in ("3Y", "10Y"):
            key = t.lower()
            lvl = series[t].get(d)
            row[f"implied_{key}"] = "" if lvl is None else lvl
            row[f"roll_{key}"] = 1 if d in rolls[t] else 0
            prev = series[t].get(dates[i - 1]) if i else None
            if lvl is None:
                diff = ""           # 그날 관측 자체가 없다 (빈 수준 칸이 말해 준다)
            elif i == 0:
                diff, masked[t]["first"] = "", masked[t]["first"] + 1
            elif d in rolls[t]:
                diff, masked[t]["roll"] = "", masked[t]["roll"] + 1
            elif prev is None:
                diff, masked[t]["prev"] = "", masked[t]["prev"] + 1
            else:
                diff = round((lvl - prev) * 100.0, 4)
            row[f"d_{key}_bp"] = diff
        out_rows.append(row)

    cols = ["date", "implied_3y", "implied_10y", "d_3y_bp", "d_10y_bp", "roll_3y", "roll_10y"]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=cols)
        w.writeheader()
        w.writerows(out_rows)

    # ── 자기점검 ──────────────────────────────────────────────────────────
    lvls = [r[f"implied_{k}"] for r in out_rows for k in ("3y", "10y") if r[f"implied_{k}"] != ""]
    assert lvls and max(lvls) < 20.0, f"수준이 퍼센트가 아니다(가격 역산?): max={max(lvls)}"
    assert min(lvls) > 0.0, f"음수/0 수준: min={min(lvls)}"
    for t in ("3Y", "10Y"):
        k = t.lower()
        assert not [r for r in out_rows if r[f"roll_{k}"] == 1 and r[f"d_{k}_bp"] != ""], \
            f"{t} 롤일에 Δ 가 남아 있다"

    print(f"rows={len(out_rows)}  range={out_rows[0]['date']}..{out_rows[-1]['date']}")
    for t in ("3Y", "10Y"):
        k = t.lower()
        n = sum(1 for r in out_rows if r[f"d_{k}_bp"] != "")
        nl = sum(1 for r in out_rows if r[f"implied_{k}"] != "")
        nr = sum(1 for r in out_rows if r[f"roll_{k}"] == 1)
        print(f"{t}: levels={nl}  d_bp non-empty={n}  rolls={nr}  "
              f"masked first={masked[t]['first']} prev={masked[t]['prev']} roll={masked[t]['roll']}")
    gaps = [(dates[i - 1], dates[i], (dates[i] - dates[i - 1]).days)
            for i in range(1, len(dates)) if (dates[i] - dates[i - 1]).days > 5]
    print(f"gaps>5d: {len(gaps)}")
    for a, b, n in gaps:
        print(f"  {a} -> {b} ({n}d)")
    print(f"wrote {OUT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
