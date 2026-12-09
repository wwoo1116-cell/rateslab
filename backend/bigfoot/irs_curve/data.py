# -*- coding: utf-8 -*-
"""Phase-5b Step 0/1 data layer — KRW IRS 종가 + KTB pairing.

원천은 **MySQL `sim_portfolio.mkt_irs_close`** 다 [OWNER 2026-12-09].

## 2026-12-09 까지 이 파일만 손 내보내기(xlsx)를 읽고 있었다

이 리포에는 IRS 종가를 읽는 자가 **둘** 있었다:

    app/dataset.py          → mysqldb.irs_close_rows()   (2026-08-07 에 옮겼다)
    bigfoot/irs_curve/data  → data/krwswapdata/raw/*.xlsx (안 옮겼다)

그래서 화면이 보는 수(`/api/health` asof)는 **최신 영업일**인데 이 쪽 산출물은
**2026-08-05 에 멈춰** 있었다 — 사람이 다시 내보내지 않으면 영영 멈춘다.
캐논 「자를 두 벌 만들지 않는다」가 바로 이 모양을 금지한다. 둘째 자를 없앤다.

## 왜 새 리더를 안 쓰고 `app.mysqldb` 를 지나나

그 모듈이 이미 **집 layer** 다 — 풀(`engine()`), 읽기 전용 가드
(`read_sql()` 은 select/show/describe/explain/with 가 아니면 `WriteAttempted`),
워터마크, 그리고 `irs_close_rows()` 가 **이 함수가 필요한 바로 그것**(전량,
날짜 오름차순)을 이미 돌려준다. 아홉 모듈이 그 길을 쓴다. 여기서 두 번째
연결을 만들면 같은 표에 길이 둘이 되고, 다음 사람이 어느 쪽이 정본인지 모른다
(`app/mr.py:343` 의 「한 출처」 규칙).

## 계약은 **한 글자도 안 바뀐다**

반환은 그대로 «날짜 인덱스 오름차순 · `IRS_COLS` 15열 · float» 다. 하위
(`assembler`·`spreads`·`scenario_basis.replay_ref`)가 그 모양을 읽는다.
⚠특히 **tz-naive** 를 유지해야 한다 — `spreads()` 가 ECOS KTB(tz 없음)와
`join="inner"` 를 하는데, 한쪽만 tz-aware 가 되면 **에러가 아니라 빈 프레임**이
나온다. 조용히 비는 실패라 제일 나쁘다.

## 캐시(`clean.parquet`)를 **없앴다**

종전 캐시 조건이 `CLEAN.exists() and (not RAW_XLSX.exists() or ...)` 였다 —
즉 **xlsx 가 없는 기계에서는 낡은 parquet 이 영원히 「신선」** 이었다. CI·새
작업트리처럼 아무도 안 보는 자리에서 옛 자료에 고정되는 모양이고, 그건 이
파일이 2026-12-07 에 고치려던 바로 그 병의 더 나쁜 판이다. 전량이 2,704행 ×
16열(수백 KB)이라 캐시가 벌어 주는 것도 거의 없다.
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

from bigfoot.data.ecos import daily

ROOT = Path(__file__).resolve().parents[2]

#: 대사 고정물 — **산 원천이 아니다**. `tests/engine/test_irs_curve.py` 의
#: 대사 시험만 이것을 읽고, 있으면 겹치는 날짜를 MySQL 과 맞춘다(없으면 건너뛰되
#: 건너뛴 사실을 적는다). 회사 자료라 gitignore 다.
PARITY_XLSX = ROOT / "data" / "krwswapdata" / "raw" / "krwswapdata.xlsx"

#: data-column order in the export (after the date column)
IRS_COLS = ["irs_6m", "irs_9m", "irs_1y", "irs_18m", "irs_2y", "irs_3y",
            "irs_4y", "irs_5y", "irs_6y", "irs_7y", "irs_8y", "irs_9y",
            "irs_10y", "call", "cd91"]

#: spread tenors: IRS leg -> (ECOS KTB series, label)
KTB_LEGS = {
    "1y": ("irs_1y", "bigfoot_ktb1y_d", "KTB 1y"),
    "2y": ("irs_2y", "bigfoot_ktb2y_d", "KTB 2y (from 2021-03 only)"),
    "3y": ("irs_3y", "bigfoot_ktb3y_d", "KTB 3y"),
    "5y": ("irs_5y", "bigfoot_ktb5y_d", "KTB 5y"),
    "10y": ("irs_10y", "bigfoot_ktb10y_d", "KTB 10y"),
}

#: stress episodes visible in the span (define the satellite's honesty
#: bounds; also the mu-trim windows)
STRESS_WINDOWS = {
    "covid_2020": ("2020-02-15", "2020-06-30"),
    "legoland_2022": ("2022-09-15", "2023-01-31"),
}


#: MySQL 열 이름 → 이 모듈의 계약 이름. 열 **열셋은 이름이 같고** 둘만 다르다.
#: (`app/dataset.py::SQL_COLUMN_TENOR` 가 같은 두 열을 제 화면 어휘인 `1D`·`3M`
#:  으로 옮긴다 — 목적지가 달라 이름도 다르다. 둘 다 같은 표를 본다.)
SQL_RENAME = {"call_rate": "call", "cd_rate": "cd91"}


def load_clean(rebuild: bool = False) -> pd.DataFrame:
    """MySQL 종가 전량 → 날짜 인덱스 오름차순 프레임.

    `rebuild` 는 **아무것도 안 한다**(서명 호환으로만 남는다) — 캐시가 없으니
    다시 지을 것도 없다. 위 머리글의 「캐시를 없앴다」 절 참조.

    못 읽으면 **던진다.** xlsx 로 떨어지지 않는다 — 조용히 옛 자료로 돌아가는
    것이 이 수리가 없애려는 고장 그 자체다(`mysqldb.MissingCredentials` 나
    드라이버 예외가 그대로 올라온다).
    """
    # ★늦은 임포트인 까닭: `bigfoot` 은 `app` 없이도 임포트되는 나무다(연구
    #  스크립트가 그렇게 쓴다). 모듈 꼭대기에서 끌어오면 `app` 의 의존성
    #  전부가 `bigfoot` 의 임포트 조건이 된다. 자격증명도 `engine()` 첫 호출에
    #  가서야 필요하므로(`mysqldb` 는 임포트 때 안 죽는다) 여기가 맞다.
    from app import mysqldb

    rows = mysqldb.irs_close_rows()
    if not rows:
        raise RuntimeError(
            f"{mysqldb.IRS_CLOSE_TABLE} 가 비어 있어요 — 원천이 비었는데 "
            "조용히 빈 커브를 내지 않습니다."
        )
    df = pd.DataFrame(rows).rename(columns=SQL_RENAME)
    df["date"] = pd.to_datetime(df["irs_date"])   # tz-naive 유지 — 머리글 ⚠
    df = df.set_index("date").sort_index()
    for c in IRS_COLS:
        df[c] = pd.to_numeric(df[c], errors="coerce")
    return df[IRS_COLS].dropna(how="all")


def schema_report(df: pd.DataFrame) -> dict:
    out = {"rows": int(len(df)),
           "span": f"{df.index[0].date()}..{df.index[-1].date()}",
           "span_years": round((df.index[-1] - df.index[0]).days / 365.25, 1),
           "frequency": "daily (business days)",
           "quote_convention": "MID close (시세산출 종가, MID종가)",
           "columns": {}}
    for c in df.columns:
        s = df[c].dropna()
        out["columns"][c] = {
            "n": int(len(s)),
            "first": str(s.index[0].date()) if len(s) else None,
            "last_value": round(float(s.iloc[-1]), 4) if len(s) else None,
        }
    return out


def spreads(df: pd.DataFrame = None) -> pd.DataFrame:
    """Swap spreads s_tau = IRS_tau - KTB_tau (pp), daily, per tenor."""
    if df is None:
        df = load_clean()
    out = {}
    for tenor, (irs_col, ktb_name, _label) in KTB_LEGS.items():
        ktb = daily(ktb_name)
        pair = pd.concat([df[irs_col], ktb], axis=1, join="inner").dropna()
        out[tenor] = pair.iloc[:, 0] - pair.iloc[:, 1]
    return pd.DataFrame(out)


def stress_mask(idx: pd.DatetimeIndex) -> pd.Series:
    m = pd.Series(False, index=idx)
    for a, b in STRESS_WINDOWS.values():
        m.loc[a:b] = True
    return m
