# -*- coding: utf-8 -*-
"""결합 북 적재물을 **한 번** 굽는다 → `backend/output/pfbook.json` (2026-12-04).

`bookpipe.py` 는 순수 함수고, 자료를 읽는 일은 전부 여기서 한다. 그 가름이
시험을 DB 없이 돌게 하고, 화면을 빠르게 한다(요청마다 어댑터를 안 돈다).

## 무엇을 읽나 — 전부 **이미 커밋된 산출물**이다 (DB 없이 재현된다)

| 쓰임 | 자료 |
|---|---|
| 전략별 일별 손익 | `src/data/portfolio-backtest.json` → `sleeves[].daily` (744영업일) |
| 변동성 상태 | `backend/data/ktb_futures_implied_daily.csv` (오늘 뜬 스냅샷) |
| RV 보유 | `backend/.cache/pf0_rv.parquet` 의 마지막 날 |
| Momentum 다리 | `backend/output/sleeve_daily_ledger.json` 의 마지막 줄 |

★**없는 것은 지어내지 않는다.** MR 의 25계열 z 는 값싸게 읽을 산출물이 없어서
 `zBars` 를 **빈 목록**으로 두고 적재물에 그 사실을 적는다. 화면이 「자료 없음」을
 세운다. 가짜 z 를 넣으면 발표에서 그게 진짜로 읽힌다.

## 비용을 어디에 거나 — **북이 되맞출 때**

전략 **안**의 거래비용은 이미 슬리브 손익에 들어 있다(DIAG §1: RV 는 `costs.yaml`
이 걸고, MR·모멘텀은 제 엔진 비용을 뺀 순수치로 들어온다). 그래서 여기서 또 걸면
**두 번** 세는 것이다.

여기서 거는 것은 **북 층의 되맞춤 비용**이다: 주마다 전략별 DV01 배분이 바뀌면
그 차이만큼 친다. 그 주문을 종목군으로 **네팅**해서 순량에만 비용을 물린다
(`bookpipe.net_orders`). 적재물의 `allocation.note` 가 그 사실을 적는다.
"""
from __future__ import annotations

import csv
import datetime as dt
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))          # backend/scripts
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
BACKEND = os.path.join(REPO, "backend")
# ★스크립트로 돌리면 `sys.path[0]` 이 **이 파일의 폴더**라 `backend` 가 안 들어간다
#  (`-c`/`-m` 과 다르다). 그래서 `app.creditmatrix` 의 종목군 이름 사상이 조용히
#  빗나가 화면에 「BD 1Y」가 섰다(실측 2026-12-04). 한 줄로 못 박는다.
sys.path.insert(0, BACKEND)

from pf0 import bookpipe as bp  # noqa: E402
# 주 시작 색인은 **이미 있는 것**을 쓴다 — `allocate.week_starts` 는 ISO 주로 가르고
# 휴일이면 그 주 첫 거래일을 집는다. 다시 적으면 두 레인의 「주」가 갈린다.
from pf0.allocate import week_starts  # noqa: E402

KEYS = ["rv", "mr", "momentum"]
#: 연 환산 영업일 — `bookpipe.BARS` 와 같은 수여야 한다.
BARS_Y = 252
LABEL = {"rv": "RV", "mr": "MR", "momentum": "Momentum"}
COSTS = (0.5, 1.0, 2.0)

BACKTEST_JSON = os.path.join(REPO, "src", "data", "portfolio-backtest.json")
VOL_CSV = os.path.join(BACKEND, "data", "ktb_futures_implied_daily.csv")
RV_PARQUET = os.path.join(BACKEND, ".cache", "pf0_rv.parquet")
LEDGER_JSON = os.path.join(BACKEND, "output", "sleeve_daily_ledger.json")
OUT_JSON = os.path.join(BACKEND, "output", "pfbook.json")

#: 전략별 DV01 배분의 기준 크기. 순 DV01 한도의 기본 위험(75%)을 셋이 나눠 쓴다.
#: 비중(0~1)을 DV01(원/bp)로 옮기는 **단 하나의 환산자**다.
DV01_SCALE = bp.NET_DV01_LIMIT * bp.BASE_RISK

# ── ★척도를 맞추는 상수 하나 ────────────────────────────────────────────────
#
# 슬리브 손익은 **제 고유 크기**로 들어온다(RV `UNIT_DV01`=100만, MR `NOTIONAL`=100만 …).
# 그 크기의 북은 일간 σ 가 수백만원이고 **내재 DV01 이 100만원/bp 쯤**이다.
# 그런데 브리프의 한도는 3,000만원/bp 짜리 데스크 북이다 — **스무 배 넘게 다르다.**
#
# 이걸 안 맞추면 두 수가 조용히 거짓이 된다:
#   ① 한도 사용 — 늘 한도의 2% 라 패널이 아무것도 말하지 않는다
#   ② 되맞춤 비용 — 한도 크기 DV01 로 비용을 물리고 고유 크기 손익에서 빼므로
#      **비용이 손익을 먹는다**(실측 2026-12-04 첫 베이크: 비용 비중 96%, Calmar 음수.
#      비용을 0 으로 두면 같은 엔진이 Calmar 2.371 이었다 — 엔진이 아니라 척도였다)
#
# 그래서 **상수 하나**로 고유 크기를 한도 크기로 올린다. 이것은 신호가 아니라
# **단위 선택**이다 — Calmar·비용 비중·낙폭 비율은 이 수에 **안 변한다**(분자·분모가
# 같이 곱해진다). 바뀌는 것은 「억」으로 읽는 절대 크기와, 한도·비용이 손익과
# 같은 자에 놓이는 것뿐이다.
#
# 유도: 일간 σ 가 X원인 포지션은 시장 일간 σ 가 Y bp 일 때 DV01 이 X/Y 다.
#   dv01_고유[k] = σ[k] / MARKET_SIGMA_BP
#   gross_고유    = 셋을 동일비중으로 섞은 것의 Σ|dv01_고유|
#   BOOK_SCALE    = DV01_SCALE / gross_고유
#
# ★**순** DV01 이 아니라 **총(gross)** DV01 로 맞추는 까닭: MR 은 순0 이라 순 DV01 에
#  아무것도 안 보태면서 위험의 절반을 진다. 순 DV01 을 한도에 맞추려 하면 MR 을
#  무시한 채 레버리지가 **167배**까지 올라간다(실측). 한도는 **제약**이고 목표가
#  아니다 — 총 DV01 로 맞추면 보수적인 쪽으로 틀린다.
#
#: 레벨 환산에 쓰는 시장 일간 σ(bp). `load_vol` 이 실측 중위값으로 덮어쓴다.
MARKET_SIGMA_BP = 5.0

#: 전략별 되맞춤 주문이 어느 종목군으로 **합쳐지나**.
#:
#: ★처음에 전략마다 제 열쇠를 줬다(`IRS:MR`·`IRS:MOM`). 그러면 **네팅이 영영
#:  안 일어난다** — 합칠 상대가 없으니 순량 = 각자의 합이고 아낀 것이 늘 0 이다
#:  (실측 2026-12-04: 화면이 「네팅으로 0.00억을 아꼈어요」를 세웠다).
#:  네팅의 뜻은 **같은 것을 치는 둘을 상쇄한다**는 것이고, MR 과 Momentum 은
#:  둘 다 IRS 로 되맞춘다. 그래서 그 둘은 **한 바구니**다.
#:  RV 는 크레딧 쪽이라(편도 2bp) 따로 둔다 — 비용이 다르고 상쇄되지도 않는다.
ORDER_INST = {"rv": "CREDIT", "mr": "IRS", "momentum": "IRS"}

#: MR 25계열의 오늘 밴드 상태와 단위명목 다리 — **한 번만** 읽는다(파일 25개).
MR_BARS: list[dict] = []
MR_UNIT_LEGS: dict[str, float] = {}
MR_WHY: str | None = None

#: 구간 전체 RV 교체 건수 — 배분 패널의 셋째 줄이 쓴다. load_rv_holdings 가 채운다.
RV_REPL_COUNT: int = 0

# ── RV 보유 — **한 번만** 장수로 재단한다 ────────────────────────────────────
#
# ★장수로 반올림한 뒤의 DV01·현금이 **실제로 쥔 것**이고, 한도·순 델타·모멘텀의
#  방은 그 수를 봐야 한다(A2/A3). 비중에서 유도한 「예산」을 보면 한도 패널이
#  쥐지도 않은 위험을 세운다 — 실측 2026-12-04: 예산 273만/bp 대 실보유 98만/bp.
#  파케이를 자리마다 다시 읽지 않도록(그렇게 네 번 읽고 있었다) 전역에 한 번 담는다.
RV_HOLD: list[dict] = []
RV_WAIT: list[dict] = []
RV_WHY: str | None = None
RV_FLAGS: dict = {}


def rv_dv01() -> float:
    """장수로 재단한 **실보유** RV DV01(원/bp). 한도·순 델타·방이 이 수를 본다."""
    return sum(h["dv01"] for h in RV_HOLD)


def rv_cash() -> float:
    """RV 현금 사용 = **채권 명목만**(IRS 명목은 현금을 안 쓴다 — A2)."""
    return sum(h["amount"] for h in RV_HOLD)


# ══════════════════════════════════════════════════════════════════════
# 자료 읽기
# ══════════════════════════════════════════════════════════════════════
def load_daily() -> tuple[list[str], dict[str, list[float]], dict]:
    with open(BACKTEST_JSON, encoding="utf-8") as fh:
        d = json.load(fh)
    dates = list(d["dates"])
    daily = {}
    meta = {}
    for s in d["sleeves"]:
        k = s["key"]
        if k in KEYS:
            daily[k] = [float(x) for x in s["daily"]]
            meta[k] = {"sub": s.get("sub"), "basisNote": s.get("basisNote"),
                       "metricsByCost": s.get("metricsByCost") or {}}
    missing = [k for k in KEYS if k not in daily]
    if missing:
        raise SystemExit(f"적재물에 슬리브가 없습니다: {missing}")
    n = len(dates)
    for k in KEYS:
        if len(daily[k]) != n:
            raise SystemExit(f"{k} 의 길이가 날짜와 다릅니다: {len(daily[k])} != {n}")
    return dates, daily, meta


def own_cost_shift(meta: dict, cost: float) -> dict[str, float]:
    """비용 배수 `cost` 에서 **전략 자신의** 일별 손익 보정(원/일).

    ## 왜 필요한가 — 손잡이가 북 층만 움직이면 거짓이다

    적재물의 `sleeves[].daily` 는 **비용 1.0× 한 벌뿐**이다. 그걸 그대로 쓰고
    북 층 되맞춤 비용만 배수에 태우면, 화면의 「비용 2.0×」가 **전략 안쪽 비용은
    그대로 둔 채** 북 층만 두 배로 만든 수가 된다 — 실측으로 그 차이가 크다
    (MR 연손익이 등록값 기준 0.5× 2.57억 → 2.0× 0.13억인데, 북 층만 태우면
    거의 안 움직인다).

    ## 어떻게 — **등록된 수**로 옮긴다

    같은 적재물에 `metricsByCost` 가 전략마다 세 배수의 연손익을 들고 있다.
    그 차이를 영업일로 나눠 **일별 평탄 보정**으로 더한다:

        shift[k] = (annPnl[k][cost] - annPnl[k]["1.0"]) / BARS

    ★비례로 **곱하지** 않고 **더하는** 까닭: 곱하면 변동성까지 같이 줄어 Calmar 가
     공짜로 좋아진다. 비용은 손익을 깎지 변동성을 깎지 않는다.
    ★연 단위로는 등록값과 **정확히** 맞고, 하루하루의 모양은 1.0× 것을 그대로
     쓴다(그날 실제로 얼마를 쳤는지는 적재물에 없다 — 지어내지 않는다).
    """
    out: dict[str, float] = {}
    key = f"{cost:.1f}"
    for k in KEYS:
        mb = (meta.get(k) or {}).get("metricsByCost") or {}
        base = (mb.get("1.0") or {}).get("annPnl")
        now = (mb.get(key) or {}).get("annPnl")
        out[k] = ((float(now) - float(base)) / BARS_Y
                  if base is not None and now is not None else 0.0)
    return out


def load_vol(dates: list[str]) -> dict:
    """선물내재수익률 일변화 → 날짜축에 맞춘 변동성 상태.

    ★CSV 의 빈 칸(롤일·결측)은 `None` 으로 읽는다. 0 으로 읽으면 변동성이 눌린다.
    """
    rows: dict[str, tuple[float | None, float | None]] = {}
    with open(VOL_CSV, encoding="utf-8") as fh:
        for r in csv.DictReader(fh):
            def num(x):
                x = (x or "").strip()
                return float(x) if x else None
            rows[r["date"]] = (num(r["d_3y_bp"]), num(r["d_10y_bp"]))
    # 변동성과 분위는 **CSV 전체 역사**(2017~)로 잰다 — 확장창 분위의 뜻이 그것이다.
    all_dates = sorted(rows)
    d3 = [rows[d][0] for d in all_dates]
    d10 = [rows[d][1] for d in all_dates]
    st = bp.vol_state(d3, d10)
    mult = bp.vol_multiplier(st["state"], st["vol3"], st["vol10"],
                             st["pct3"], st["pct10"])
    by_date = {
        d: {"pct3": st["pct3"][i], "pct10": st["pct10"][i], "state": st["state"][i],
            "vol3": st["vol3"][i], "vol10": st["vol10"][i],
            "mult": mult["mult"][i], "regime": mult["regime"][i]}
        for i, d in enumerate(all_dates)
    }
    # 북 날짜축에 맞춘다. 그날이 없으면 **직전 영업일**을 쓴다(앞으로 채우기).
    out, last = [], None
    for d in dates:
        last = by_date.get(d, last)
        out.append(last or {"pct3": None, "pct10": None, "state": None,
                            "vol3": None, "vol10": None, "mult": 1.0, "regime": "mid"})
    # 레벨 환산용 시장 일간 σ — **둘 중 큰 쪽**의 중위값(상태를 큰 쪽으로 잡은 것과 같은 보수성)
    worst = [max(a, b) for a, b in zip(st["vol3"], st["vol10"])
             if a is not None and b is not None]
    sigma_bp = bp._median(worst) if worst else MARKET_SIGMA_BP
    return {"byDate": by_date, "aligned": out, "allDates": all_dates,
            "sigmaBp": sigma_bp,
            "hist": {"dates": all_dates, "pct3": st["pct3"], "pct10": st["pct10"],
                     "state": st["state"]}}


#: 크레딧 한 장 = 100억. 「장」은 오너가 정한 거래 단위다 [OWNER 2026-12-04 A3].
LOT_KRW = 10_000_000_000.0


def _credit_name(sector: str, tenor: str) -> tuple[str, str, str | None]:
    """`BD`·`CB1` → (읽을 이름, 종류, 등급). 코드를 화면에 그대로 세우지 않는다.

    사상은 `app/creditmatrix.BOND_TYPES` **그것**을 읽는다 — 여기 다시 적으면
    두 곳이 갈린다. 그 값은 「은행채 AAA」처럼 **종류 + 등급**이 붙어 있어서
    마지막 낱말이 등급이면 떼어 낸다.
    """
    try:
        from app.creditmatrix import BOND_TYPES
        full = BOND_TYPES.get(sector, sector)
    except Exception:                              # pragma: no cover - 배관
        full = sector
    bits = full.split()
    if len(bits) > 1 and bits[-1][0] in "ABC":
        return (f"{full} {tenor}", bits[0], bits[-1])
    return (f"{full} {tenor}", full, None)


def _rv_entry_dates(df, keys, last) -> dict:
    """지금 쥔 것이 **언제 들어왔나** — 캐시 역사에서 끊기지 않은 구간의 첫 날.

    ★굽는 날짜를 진입일로 적지 않는다(N5). 열쇠가 날마다 실리는 캐시라
     「지금 구간의 시작」이 진짜 진입일이다.
    """
    out: dict = {}
    all_dates = sorted(df["date"].unique())
    pos = {d: i for i, d in enumerate(all_dates)}
    held = {d: set(g["instrument_key"]) for d, g in df.groupby("date")}
    for k in keys:
        i = pos[last]
        while i > 0 and k in held.get(all_dates[i - 1], ()):
            i -= 1
        out[k] = str(all_dates[i])
    return out


def rv_credit_trades(df, limit: int = 8) -> tuple[list, int]:
    """크레딧 보유가 **갈린 자리** — 진입 · 청산 · 교체 (N6).

    증거는 캐시 그 자체다: 날마다의 보유 열쇠 집합을 견줘, 같은 날 나간 것과
    들어온 것이 **둘 다 있으면 교체**다(RV 규칙의 월 K=3 재선정이 그 모양이다).

    ★`bookpipe.rv_replace`(엣지 문턱으로 거는 교체)는 베이크에 **안 꿰여 있다**.
     여기 교체는 그 함수가 아니라 `adapter_rv.picks` 의 월 재선정에서 온 것이고,
     DECISIONS 가 그 사실을 적는다 — 안 도는 규칙을 돈다고 적지 않는다.
    """
    cred = df[df["instrument_key"].str.startswith("CREDIT")]
    by_date = {d: set(g["instrument_key"]) for d, g in cred.groupby("date")}
    dates = sorted(by_date)
    rows: list = []
    n_repl = 0
    for a, b in zip(dates, dates[1:]):
        out_k, in_k = by_date[a] - by_date[b], by_date[b] - by_date[a]
        if not out_k and not in_k:
            continue
        swap = bool(out_k and in_k)
        if swap:
            n_repl += min(len(out_k), len(in_k))
        for k in sorted(in_k):
            nm = _credit_name(k.split(":")[1], k.split(":")[-1])[0]
            rows.append({
                "date": str(b), "instrument": nm,
                "kind": "교체" if swap else "진입",
                "amount": None, "deltaDv01": None, "cost": None,
                # 사유는 **꼬리표**다 — 문장이 아니다 [OWNER 카피 패스 규칙 7].
                "reason": ("교체" if swap else "신규 편입")})
        if not swap:
            for k in sorted(out_k):
                nm = _credit_name(k.split(":")[1], k.split(":")[-1])[0]
                rows.append({"date": str(b), "instrument": nm, "kind": "청산",
                             "amount": None, "deltaDv01": None, "cost": None,
                             "reason": "재선정 제외"})
    return rows[-limit:], n_repl


def load_rv_holdings(budget_dv01: float = 0.0):
    """RV 마지막 날 보유 — **헤지 없는 현금 크레딧, 100억 장 단위** [OWNER 2026-12-04 A].

    ## 왜 IRS 다리를 뺐나 (A1/A2)

    캐시는 `adapter_rv.py:188-196` 의 `hedge_split` 이 크레딧 DV01 마다 IRS
    페이 다리를 붙여 둔 것이라, 마지막 날 여섯 줄 = 크레딧 셋 + IRS 셋이다.
    그 **명목을 현금으로 세면 두 번 센다** — 실측 2026-12-04: 현금 273.62억
    = 크레딧 137.25억 + IRS 136.37억. IRS 는 스왑이라 현금을 안 쓴다.
    그래서 여기서 **IRS 줄을 버린다.** `adapter_rv.py` 는 **안 건드린다**
    (다른 레인이 그 헤지판 손익을 쓴다 — 아래 ★).

    ★**손익 계열은 아직 헤지판이다.** 일별 손익은
     `src/data/portfolio-backtest.json` 에서 오고 거기엔 헤지가 들어 있다.
     여기서 벗긴 것은 **보유·DV01·현금·한도 층**뿐이다. DECISIONS 가 그 선을 적는다.

    ## 100억 장 (A3)

    모든 크레딧은 100억의 **정수배**(최소 한 장)다. 후보마다 RV 위험예산의
    1/K 를 목표로 잡아 장수로 **반올림**하고(목표 50억 미만 → 0장),
    한 거래 천장(RV 예산의 20%)과 순 DV01·현금 1,000억을 **반올림 뒤에** 다시 본다.
    한 장만으로 천장을 넘으면 **딱 한 장**을 허용하고 깃발을 세운다.
    순위가 같으면 **짧은 쪽**을 먼저 — 평균 듀레이션 ≈1Y 가 목표다.

    돌려주는 것: `(보유, 대기, 못 읽은 까닭, 깃발)`.
    """
    flags = {"singleLotOverCap": [], "unusedBudget": 0.0, "avgDuration": None,
             "replacements": 0, "trades": [], "creditNotional": 0.0}
    try:
        import pandas as pd
    except Exception:
        return [], [], "pandas 가 없어서 RV 보유를 못 읽었어요.", flags
    if not os.path.exists(RV_PARQUET):
        return [], [], "RV 보유 캐시(`pf0_rv.parquet`)가 없어요.", flags
    df = pd.read_parquet(RV_PARQUET)
    last = df["date"].max()
    # ★A2 — IRS 헤지 레그를 버린다. 현금은 **채권 명목만** 쓴다.
    sub = df[(df["date"] == last) & df["instrument_key"].str.startswith("CREDIT")]
    if sub.empty:
        return [], [], "마지막 날에 크레딧 보유가 없어요.", flags

    cands = []
    for _, r in sub.iterrows():
        key = str(r["instrument_key"])
        parts = key.split(":")
        amt = abs(float(r.get("notional_krw") or 0.0))
        dv = abs(float(r["dv01_krw_per_bp"]))
        # 수정 듀레이션은 캐시의 두 수가 **이미** 함의한다: dv01 = 명목 x 듀 x 1e-4
        dur = (dv / (amt * 1e-4)) if amt > 0 else 0.0
        rank = r.get("rank_pct")
        cands.append({
            "key": key, "sector": parts[1], "tenor": parts[-1], "dur": dur,
            "rank": (float(rank) if rank == rank and rank is not None else None),
            # 캐시의 캐리는 **하루치**다(`adapter_rv` 가 `/DAYS` 한다). 3개월 =
            # 63영업일. 그대로 적으면 63배 작다(실측 2026-12-04: 29만원이 섰다).
            "carryPerKrwDay": (float(r.get("carry_credit_krw") or 0.0) / amt
                               if amt > 0 else 0.0),
        })
    flags["creditNotional"] = round(sum(abs(float(r.get("notional_krw") or 0.0))
                                        for _, r in sub.iterrows()), 0)
    # 순위 높은 순 → 같으면 **짧은 쪽** 먼저 (평균 듀레이션 1Y 목표)
    cands.sort(key=lambda c: (-(c["rank"] or 0.0), c["dur"]))

    cap = bp.RV_TRADE_CAP * budget_dv01
    target = budget_dv01 / max(1, len(cands))
    holds: list = []
    waiting: list = []
    used_dv01 = 0.0
    for c in cands:
        name, kind, grade = _credit_name(c["sector"], c["tenor"])
        dv_lot = LOT_KRW * c["dur"] * 1e-4          # 한 장의 DV01(원/bp)
        if dv_lot <= 0:
            waiting.append({"key": c["key"], "name": name,
                            "why": "듀레이션을 못 구해 장수를 못 정했어요."})
            continue
        lots = int(round(target / dv_lot))
        if lots * dv_lot > cap:
            if dv_lot > cap:
                # 한 장만으로 천장을 넘는다 → 딱 한 장. 깃발을 세운다.
                lots = 1 if target >= 0.5 * dv_lot else 0
                if lots:
                    flags["singleLotOverCap"].append(name)
            else:
                lots = int(cap // dv_lot)
        # 반올림 뒤 재점검 — 순 DV01 한도와 현금 1,000억
        cash_now = sum(h["amount"] for h in holds)
        while lots >= 1 and (used_dv01 + lots * dv_lot > bp.NET_DV01_LIMIT
                             or cash_now + lots * LOT_KRW > bp.CASH_LIMIT):
            lots -= 1
        if lots < 1:
            waiting.append({
                "key": c["key"], "name": name,
                "why": (f"목표 {target / dv_lot * LOT_KRW / 1e8:.0f}억이 반 장(50억)에 "
                        f"못 미쳐 한 장도 못 샀어요."
                        if target < 0.5 * dv_lot
                        else "순 DV01 또는 현금 한도가 남지 않아 못 샀어요.")})
            continue
        amount = lots * LOT_KRW
        dv01 = lots * dv_lot
        used_dv01 += dv01
        holds.append({
            "key": c["key"], "name": name, "grade": grade, "kind": kind,
            "tenor": c["tenor"],
            # 캐시는 수익률을 안 담는다(캐리와 RP 만 담는다) → 모른다
            "yieldPct": None,
            # ★스크린이 주는 것은 **분위**(0~100)이고 z 가 아니다. 지금 셋은
            #  전부 100분위라 z 가 정의되지 않는다 → null. 지어내지 않는다.
            "zScore": None,
            "carry3m": round(c["carryPerKrwDay"] * amount * 63.0, 0),
            "dv01": round(dv01, 0), "amount": amount, "lots": lots,
            "entryDate": None, "pnl": None,
        })
    # 진입일 — 캐시 역사에서 지금 구간의 첫 날 (N5)
    if holds:
        ed = _rv_entry_dates(df, [h["key"] for h in holds], last)
        for h in holds:
            h["entryDate"] = ed.get(h["key"])
    global RV_REPL_COUNT
    flags["trades"], flags["replacements"] = rv_credit_trades(df)
    RV_REPL_COUNT = int(flags["replacements"])
    flags["unusedBudget"] = round(max(0.0, budget_dv01 - used_dv01), 0)
    tot = sum(h["amount"] for h in holds)
    flags["avgDuration"] = (round(used_dv01 / (tot * 1e-4), 3) if tot > 0 else None)
    holds.sort(key=lambda h: -abs(h["dv01"]))
    return holds, waiting, None, flags


def _mom_entry_date(rows: list[dict], tenor: str) -> str | None:
    """이 다리의 **지금 방향**이 시작된 날. 원장 안에 뒤집힘이 없으면 `None`.

    ★`None` 은 「모른다」이고 「오늘 들어왔다」가 아니다 — 원장이 11줄뿐이라
     그보다 전의 진입은 자료가 없다(N5).
    """
    def side(r: dict) -> float | None:
        leg = (r.get("legs") or {}).get(tenor)
        if not leg:
            return None
        s = leg.get("side")
        if s is None:
            dv = leg.get("dv01")
            s = (1.0 if (dv or 0.0) >= 0 else -1.0) if dv is not None else None
        return None if s is None else float(s)

    cur = side(rows[-1])
    if cur is None:
        return None
    for i in range(len(rows) - 1, 0, -1):
        prev = side(rows[i - 1])
        if prev is not None and prev != cur:
            return str(rows[i].get("date") or "") or None
    return None


def load_mom_legs() -> tuple[list[dict], str | None]:
    """Momentum 3Y/10Y 다리 — 원장 마지막 줄."""
    if not os.path.exists(LEDGER_JSON):
        return [], "모멘텀 원장(`sleeve_daily_ledger.json`)이 없어요."
    with open(LEDGER_JSON, encoding="utf-8") as fh:
        d = json.load(fh)
    rows = d.get("rows") or []
    if not rows:
        return [], "모멘텀 원장이 비어 있어요."
    last = rows[-1]
    legs = last.get("legs") or {}
    out = []
    for tenor in ("3Y", "10Y"):
        leg = legs.get(tenor)
        if not leg:
            continue
        out.append({
            "key": f"mom{tenor}",
            "tenor": tenor,
            "dv01": float(leg.get("dv01") or 0.0),
            "entryRatePct": None,
            "currentRatePct": None,
            # ★N5 — 굽는 날짜를 진입일로 적지 않는다. 원장에서 **방향이 뒤집힌
            #  마지막 날**이 지금 자리의 진입일이고, 원장 안에 뒤집힘이 없으면
            #  그건 「11줄보다 전에 들어왔다」는 뜻이므로 `null` 이다.
            "entryDate": _mom_entry_date(rows, tenor),
            "pnl": None,
        })
    return out, (None if out else "원장 마지막 줄에 3Y/10Y 다리가 없어요.")


#: MR 계열 계획 캐시 — 25개, 계열마다 `id`·`kind`·`z`·`state`·`cond`.
MR_PLAN_GLOB = ".cache/mr-plan-1y-*.json"


def load_mr_series() -> tuple[list[dict], dict[str, float], str | None]:
    """MR 25계열의 **오늘 밴드 상태**와 그것이 함의하는 **다리별 DV01**.

    ## MR 내부는 한 글자도 안 바꾼다 — **읽기만 한다**

    - 계열·조건·z·상태는 `backend/.cache/mr-plan-1y-*.json` 을 **그대로 읽는다**
      (`app/mrplan` 이 구운 것).
    - 다리 산술은 `pf0sim/signal.mr_leg_dv01` **그 함수**를 부른다. 스프레드/
      플라이의 다리 사상을 여기서 다시 적지 않는다(적으면 두 곳이 갈린다).

    ## ★「보유」가 아니라 「밴드 밖」이다

    `app/mr.py:440` 의 `_state` 는 **판정만 있고 행동이 없다**고 제 머리에 적어
    뒀다. 그래서 여기 `held` 는 **체결된 보유가 아니라 밴드를 벗어난 상태**이고,
    적재물의 글이 그렇게 적는다. 방향은 그 파일이 정한 그대로다
    (`app/mr.py:451` — `below` = `+1` · `above` = `-1`).
    `reentry-*` 는 최근에 들어왔다 나간 자리라 **대기**, `inside` 는 **없음**.

    돌려주는 것: `(zBars, 단위명목 다리별 DV01, 못 읽은 까닭)`.
    """
    import glob
    root = os.path.join(BACKEND, "")
    files = sorted(glob.glob(os.path.join(root, MR_PLAN_GLOB)))
    if not files:
        return [], {}, "MR 계열 캐시(`.cache/mr-plan-1y-*.json`)가 없어요."
    try:
        from pf0sim.signal import mr_leg_dv01
    except Exception as exc:                       # pragma: no cover - 배관
        return [], {}, f"MR 다리 산술을 못 불렀어요 ({exc})."

    bars: list[dict] = []
    legs: dict[str, float] = {}
    for f in files:
        try:
            pay = (json.load(open(f, encoding="utf-8")).get("payload") or {})
        except (OSError, ValueError):
            continue
        sid, kind = pay.get("id"), pay.get("kind")
        if not sid or not kind:
            continue
        st = (pay.get("state") or {}).get("kind")
        hold = 1.0 if st == "below" else (-1.0 if st == "above" else 0.0)
        state = ("held" if hold else
                 ("waiting" if str(st).startswith("reentry") else "none"))
        bars.append({"series": sid, "z": float(pay.get("z") or 0.0), "state": state})
        if hold:
            for leg, v in mr_leg_dv01(sid, kind, hold).items():
                legs[leg] = legs.get(leg, 0.0) + v
    bars.sort(key=lambda b: b["series"])
    return bars, legs, None


def mr_tenor_legs(unit_legs: dict[str, float], mr_dv01: float) -> list[dict]:
    """단위명목 다리 → **북 척도**의 테너별 다리. 한도는 절댓값에 걸린다.

    `IRS:3Y`·`KTB:3Y` 처럼 상품이 달라도 **같은 테너면 한 다리**로 본다 —
    한도가 테너별이기 때문이다(브리프 §4 「each tenor leg」).

    척도: 스프레드는 순0 이라 한쪽 다리의 크기가 곧 그 블록의 DV01 이다.
    그래서 `Σ|다리| = 2 x (MR 이 쥔 DV01)` 이 되게 맞춘다.
    """
    gross_unit = sum(abs(v) for v in unit_legs.values())
    if gross_unit <= 0 or mr_dv01 <= 0:
        return []
    f = (2.0 * mr_dv01) / gross_unit
    by_tenor: dict[str, float] = {}
    for leg, v in unit_legs.items():
        tenor = leg.split(":", 1)[1] if ":" in leg else leg
        by_tenor[tenor] = by_tenor.get(tenor, 0.0) + v * f
    # ★0 인 다리는 안 싣는다 — 한 칸을 먹으면서 말하는 것이 없다(실측: 3Y 가
    #  0.00억으로 서서 결합 북의 한도 패널이 59px 넘쳤다).
    return [{"tenor": t, "dv01": round(v, 0), "limit": bp.MR_LEG_DV01_LIMIT}
            for t, v in sorted(by_tenor.items(), key=lambda kv: -abs(kv[1]))
            if abs(v) >= 1.0]


def load_macro_signals() -> list[dict]:
    """매크로 신호 넷 — 실제 바탕 계열 이름을 함께 적는다 (DIAG §6).

    ★CSV 의 구운 칸을 읽는다. 등록 IRS 슬리브는 `policy`·`risk` 를 **다시 계산**
     하므로(`msb_2y`·KOSPI−콜), 여기 적는 출처 이름은 **CSV 판**의 것이다.
    """
    path = os.path.join(BACKEND, "data", "macro_themes_daily.csv")
    src = {
        "cycle": ("경기순환", "OECD 빈티지 수출·CPI 성장률의 1년 변화"),
        "policy": ("통화정책", "국고 1년 (ECOS 817Y002/010190000) 250일 변화"),
        "trade": ("국제교역", "krw-neer 수출가중 NEER 바스켓 250일 로그변화"),
        "risk": ("위험선호", "KOSPI − 국고10년 근사 채권수익 (듀레이션 8)"),
    }
    if not os.path.exists(path):
        return []
    last: dict | None = None
    with open(path, encoding="utf-8-sig") as fh:
        for r in csv.DictReader(fh):
            if all((r.get(k) or "").strip() for k in src):
                last = r
    if not last:
        return []
    out = []
    for k, (label, source) in src.items():
        try:
            v = float(last[k])
        except (TypeError, ValueError):
            continue
        out.append({"key": k, "label": label, "value": v, "source": source})
    return out


# ══════════════════════════════════════════════════════════════════════
# 파이프라인 — 주마다 돈다
# ══════════════════════════════════════════════════════════════════════
def dv01_of(w: dict[str, float], k: str, mult: float, sc: dict) -> float:
    """비중 → DV01(원/bp). **환산이 여기 한 곳**이다 — 두 군데서 유도하면 갈린다."""
    return w[k] * sc["scale"] * sc["dv01Unit"][k] * mult


def month_of(d: str) -> tuple[int, int]:
    return (int(d[:4]), int(d[5:7]))


def book_scale(daily: dict[str, list[float]], sigma_bp: float) -> dict:
    """고유 크기 → 한도 크기. 머리의 그 유도를 그대로 코드로 옮긴 것.

    돌려주는 것: `{"dv01Unit": {전략: 원/bp}, "scale": 배수, "sigmaBp": 시장 σ}`.
    ★이 수는 **단위 선택**이고 신호가 아니다 — Calmar·비용 비중은 안 변한다.
    """
    sigma_bp = sigma_bp or MARKET_SIGMA_BP
    dv01_unit = {k: bp.pstdev(daily[k]) / sigma_bp for k in KEYS}
    gross_unit = sum(dv01_unit.values()) / len(KEYS)      # 동일비중 기준 총 DV01
    scale = (DV01_SCALE / gross_unit) if gross_unit > 0 else 1.0
    return {"dv01Unit": dv01_unit, "scale": scale, "sigmaBp": sigma_bp,
            "grossUnit": gross_unit}


def run_pipeline(dates: list[str], daily_raw: dict[str, list[float]], vol: dict,
                 cost_mult: float, sc: dict, meta: dict) -> dict:
    """§4 의 1~7 을 주마다 돌린다. 날마다의 비중·배수·손익과 사건을 낸다."""
    n = len(dates)
    starts = set(week_starts(dates))
    #: 마지막 주 — MR 다리 한도를 거는 유일한 자리(까닭은 아래 주석).
    starts_last = max(starts) if starts else -1
    # 전략 자신의 비용을 이 배수로 옮긴 일별 손익. 아래는 전부 이것을 본다.
    shift = own_cost_shift(meta, cost_mult)
    daily = {k: [x + shift[k] for x in daily_raw[k]] for k in KEYS}

    # 전략 낙폭 문턱 D_s — **표본내** MDD 의 절반 (전 구간으로 한 번 잰다)
    ds = {k: bp.ds_threshold(daily[k]) for k in KEYS}
    ddc = {k: bp.drawdown_control(daily[k], ds[k]) for k in KEYS}

    w_hist = {k: [0.0] * n for k in KEYS}
    assigned_hist = {k: [0.0] * n for k in KEYS}
    mult_hist = [1.0] * n
    book_daily = [0.0] * n
    cost_daily = [0.0] * n
    events: list[dict] = []
    prev_dv01 = {k: 0.0 for k in KEYS}
    cur_w = {k: 0.0 for k in KEYS}
    cur_assigned = {k: 0.0 for k in KEYS}
    cur_mult = 1.0
    last_tilt_month: tuple[int, int] | None = None
    # ★`redistributed` 는 **이번 주**의 것이다. 처음엔 누적으로 더했는데 화면이
    #  「누적 2006%p」를 세웠다(150주를 더한 수다) — 「이번 주에 무슨 일이
    #  있었나」를 적는 줄이므로 마지막 주의 수가 맞다.
    notes: dict = {"redistributed": 0.0, "netSaved": 0.0, "netGross": 0.0,
                   "breaches": [], "unused": 0.0, "replacements": 0}
    #: 전략별 — 북 층 되맞춤의 총비용(합치기 전) · 분담된 순비용 · 친 DV01 총량
    per: dict[str, dict[str, float]] = {
        k: {"gross": 0.0, "net": 0.0, "traded": 0.0} for k in KEYS}

    for i, d in enumerate(dates):
        if i in starts:
            mth = month_of(d)
            tilt = mth != last_tilt_month
            if tilt:
                last_tilt_month = mth
            # ① 전략 사이 비중 (ERC + 월 Calmar 기울임 + 50% 천장)
            iw = bp.inter_strategy_weights(KEYS, daily, upto=i, tilt=tilt)
            assigned = dict(iw["final"])
            # ④ 전략 낙폭 — 걸린 전략은 제 예산의 절반만 쓴다
            used = {k: assigned[k] * ddc[k]["scale"][i] for k in KEYS}
            # ③ 못 쓴 예산을 나머지에 비례 재배분 (천장 안에서)
            rd = bp.redistribute(assigned, used,
                                 cap={k: bp.STRATEGY_CAP for k in KEYS})
            final_w = rd["final"]
            notes["redistributed"] = sum(abs(v) for v in rd["moved"].values())
            notes["unused"] = rd["unused"]
            # ⑤ 조건부 변동성 타깃
            cur_mult = float(vol["aligned"][i]["mult"])
            # ⑥ 한도 점검 — 비중을 DV01 로 옮겨 실제로 건다
            net = {k: dv01_of(final_w, k, cur_mult, sc) for k in KEYS}
            net["mr"] = 0.0                       # MR 은 순0 (다리 한도로 따로 본다)
            # ★MR 다리 한도를 **실제로** 건다. 여기 다리는 `load_mr_series` 가
            #  읽어 온 **오늘의 밴드 구성**이라, 지난 주들에도 같은 구성을 씌우는
            #  것은 거짓이 된다(그날의 구성은 캐시에 없다). 그래서 **마지막 주에만**
            #  건다 — 화면의 한도 패널이 보여 주는 바로 그 주다. 지난 경로에
            #  다리 한도가 **안 걸렸다는 사실**은 적재물과 인계문이 적는다.
            mr_dv01_now = abs(dv01_of(final_w, "mr", cur_mult, sc))
            legs_now = (mr_tenor_legs(MR_UNIT_LEGS, mr_dv01_now)
                        if i == starts_last else [])
            lc = bp.limit_check(
                net, {r["tenor"]: r["dv01"] for r in legs_now}, {})
            for b in lc["breach"]:
                notes["breaches"].append({"i": i, **b})
            final_w = {k: final_w[k] * lc["scale"][k] for k in KEYS}
            # ⑦ 네팅 — 되맞춤 주문을 종목군으로 합쳐 순량에만 비용
            dv01_now = {k: dv01_of(final_w, k, cur_mult, sc) for k in KEYS}
            orders = {k: {ORDER_INST[k]: dv01_now[k] - prev_dv01[k]} for k in KEYS}
            netted = bp.net_orders(orders, cost_mult=cost_mult)
            for k in KEYS:
                # ★`d` 로 받지 않는다 — 바깥 루프의 **날짜**가 `d` 다. 가렸더니
                #  사건의 `date` 칸에 DV01 숫자가 들어갔다(실측 2026-12-04).
                traded = abs(orders[k][ORDER_INST[k]])
                per[k]["traded"] += traded
                per[k]["gross"] += traded * bp.cost_bp(ORDER_INST[k]) * cost_mult
                per[k]["net"] += netted["attribution"].get(k, 0.0)
            cost_daily[i] = netted["netCost"]
            # ★네팅 절감만 **누적**이다. 마지막 주에 되맞춤이 없으면 그 주의 수는
            #  0 이고, 「네팅으로 0.00억 아꼈어요」는 네팅이 안 듣는다는 뜻으로
            #  잘못 읽힌다(실측 2026-12-04). 절감은 구간 전체로 세는 것이 맞다.
            notes["netSaved"] += netted["saved"]
            notes["netGross"] += netted["grossCost"]
            prev_dv01 = dv01_now
            cur_w, cur_assigned = final_w, assigned
            # 사건 기록
            for k in KEYS:
                for e in ddc[k]["events"]:
                    if e["i"] == i:
                        events.append({
                            "date": d, "kind": "ddCut" if e["kind"] == "cut" else "ddRestore",
                            "strategy": k,
                            # ★화면에 **내부 이름**(D_s)을 적지 않는다 [OWNER 카피 패스].
                            #  화면은 상태를 말한다 — 규칙은 패널의 ⓘ 가 진다.
                            "text": ("예산 절반" if e["kind"] == "cut" else "예산 복원"),
                        })
        for k in KEYS:
            w_hist[k][i] = cur_w[k]
            assigned_hist[k][i] = cur_assigned[k]
        mult_hist[i] = cur_mult
        book_daily[i] = (sum(cur_w[k] * daily[k][i] for k in KEYS)
                         * sc["scale"] * cur_mult) - cost_daily[i]

    # 배수가 바뀐 자리를 사건으로
    for i in range(1, n):
        if abs(mult_hist[i] - mult_hist[i - 1]) > 1e-9:
            events.append({
                "date": dates[i], "kind": "volMult", "strategy": None,
                "from": round(mult_hist[i - 1], 4), "to": round(mult_hist[i], 4),
                "text": (f"변동성 상태가 바뀌어 총위험 배수를 "
                         f"{mult_hist[i - 1]:.2f} → {mult_hist[i]:.2f} 로 옮겼어요."),
            })

    return {"w": w_hist, "assigned": assigned_hist, "mult": mult_hist,
            "daily": book_daily, "cost": cost_daily, "events": events,
            "ds": ds, "ddc": ddc, "notes": notes, "per": per,
            "ownShift": shift, "dailyAdj": daily}


def metrics(daily: list[float]) -> dict:
    run = peak = mdd = 0.0
    for x in daily:
        run += x
        peak = max(peak, run)
        mdd = max(mdd, peak - run)
    ann = run * bp.BARS / max(1, len(daily))
    cal = (ann / mdd) if mdd > 0 else None
    return {"annPnl": round(ann, 2), "maxDrawdown": round(-mdd, 2),
            "calmar": (round(cal, 3) if cal is not None else None),
            "recoveryDays": recovery_days(daily)}


def recovery_days(daily: list[float]) -> int | None:
    """최대낙폭의 회복 기간(영업일). **`None` 은 「아직 회복 안 됨」**이고 0 이 아니다."""
    run = peak = mdd = 0.0
    trough = peak_i = best_peak_i = 0
    for i, x in enumerate(daily):
        run += x
        if run > peak:
            peak, peak_i = run, i
        if peak - run > mdd:
            mdd, trough, best_peak_i = peak - run, i, peak_i
    if mdd <= 0:
        return 0
    target = None
    run = 0.0
    for i, x in enumerate(daily):
        run += x
        if i == best_peak_i:
            target = run
        if target is not None and i > trough and run >= target:
            return i - trough
    return None


def cum_and_dd(daily: list[float]) -> tuple[list[float], list[float]]:
    cum, dd = [], []
    run = peak = 0.0
    for x in daily:
        run += x
        peak = max(peak, run)
        cum.append(round(run, 2))
        dd.append(round(run - peak, 2))
    return cum, dd


def thin(dates: list[str], *series: list, keep: int | None = None) -> tuple[list, list[list]]:
    """계열을 **전 구간** 그대로 낸다 [N7 2026-12-04].

    ★처음에는 뒤에서 260개만 남겼다. 그러면 KPI 는 744영업일로 재는데 그림은
     2026년만 보여 주고, 화면에 **두 개의 구간**이 돌았다(실측 2026-12-04:
     「연손익 10.17억」 밑에 1년치 그림). 같은 구간을 보게 하는 쪽이 맞고,
     744점은 그릴 수 있는 길이다(적재물 258KB → 측정은 베이크 출력에 찍힌다).
    `keep` 는 시험용으로만 남긴다.
    """
    if keep is None:
        return dates, [list(s) for s in series]
    lo = max(0, len(dates) - keep)
    return dates[lo:], [s[lo:] for s in series]


def contributions(r: dict, dates: list[str], sc: dict) -> dict[str, float]:
    """★N1 — 전략이 **북 안에서** 낸 기여(원/년, 북 척도).

    전략 탭의 「연손익」은 슬리브 **고유 크기**의 수라서(RV 0.58 · MR 1.40 ·
    Mom 0.06 = 2.04억) 결합 북의 10.17억과 안 맞는다 — 실측 2026-12-04 에
    오너가 그 자리를 짚었다. 둘은 다른 자의 수이고, 화면이 한 줄에 세우면 거짓이다.

    기여는 **북이 실제로 쥔 만큼**이다:

        기여[k] = (252/n) x Σ_i w[k][i] x BOOK_SCALE x 배수[i] x 손익[k][i]

    그러면 `book_daily` 의 정의상 **Σ기여 − 북층비용 = 결합 손익**이 되고,
    `bridge.residual` 이 0 이어야 한다(반올림 말고는 남을 것이 없다).
    """
    n = max(1, len(dates))
    out = {}
    for k in KEYS:
        tot = sum(r["w"][k][i] * sc["scale"] * r["mult"][i] * r["dailyAdj"][k][i]
                  for i in range(len(dates)))
        out[k] = tot * bp.BARS / n
    return out


def cost_slope(runs: dict) -> float:
    """비용 배수 1.0× 에서의 **총비용**(원/년) = 알약 셋이 그리는 직선의 기울기.

    ★N2 — 전에는 비용 비중을 `Σ비용 / Σ(오른 날)` 로 쟀고 4.3% 가 나왔다.
     분모가 「총이익」이 아니라 **오른 날의 합**이라 아무 뜻이 없는 수였다
     (오른 날의 합은 구간이 길면 그냥 커진다). 알약은 같은 화면에서
     0.5× 11.66억 · 2.0× 6.92억 을 세우고 있었으니, **그 기울기**가 비용이다:

        총비용(1.0×) = (연손익@0.5 − 연손익@2.0) / 1.5

    이 수는 모형이 아니라 **엔진 자신의 세 실행**에서 읽은 것이고, 그래서 KPI 와
    알약이 **구조적으로** 맞는다. 선형성은 실측으로 1% 안이다(세 점의 총이익이
    13.24 · 13.33 · 13.24억).
    """
    lo = metrics(runs[0.5]["daily"])["annPnl"]
    hi = metrics(runs[2.0]["daily"])["annPnl"]
    return (lo - hi) / 1.5


def _rv_note() -> str:
    """RV 탭의 한 줄 — 미보정 표기 + 장수 재단에서 생긴 사실들."""
    bits = ["Cheap 점수는 미보정이에요 — 칸마다 거래가 30건에 못 미쳐요",
            "싸다(σ) 칸은 스크린이 분위(0~100)만 주고 z 를 주지 않아서 비워 뒀어요"]
    f = RV_FLAGS or {}
    if f.get("singleLotOverCap"):
        bits.append(f"{', '.join(f['singleLotOverCap'])} 는 100억 한 장만으로도 "
                    f"한 거래 천장(RV 예산의 20%)을 넘어서, 딱 한 장만 세웠어요")
    if (f.get("unusedBudget") or 0) > 0:
        bits.append(f"100억 장 단위라 RV 위험예산의 "
                    f"{f['unusedBudget'] / 1e4:.0f}만원/bp 은 못 썼어요")
    if f.get("avgDuration") is not None:
        bits.append(f"평균 듀레이션은 {f['avgDuration']:.2f}년이에요")
    bits.append("IRS 헤지 다리는 이 북에서 빠졌어요 — 현금은 채권 명목만 써요. "
                "다만 일별 손익 계열은 아직 헤지가 들어간 엔진 결과예요")
    return ". ".join(bits) + "."


# ══════════════════════════════════════════════════════════════════════
# 적재물
# ══════════════════════════════════════════════════════════════════════
def monthly_weights(dates: list[str], w: dict[str, list[float]],
                    assigned: dict[str, list[float]], events: list[dict]) -> dict:
    """배정 · 달마다 월말 · 현재. **열마다 합이 1** 이어야 한다."""
    last_of: dict[tuple[int, int], int] = {}
    for i, d in enumerate(dates):
        last_of[month_of(d)] = i
    months = sorted(last_of)[-12:]
    # 앞 0 을 안 붙인다 — 열 14개에 기둥이 31px 라 「01월」은 이웃과 붙는다.
    cols = ["배정"] + [f"{m[1]}월" for m in months] + ["현재"]
    rows: dict[str, list[float]] = {k: [] for k in KEYS}
    # 배정 = 가장 최근 주의 **배정** 몫
    tot0 = sum(assigned[k][-1] for k in KEYS) or 1.0
    for k in KEYS:
        rows[k].append(round(assigned[k][-1] / tot0, 4))
    for m in months:
        i = last_of[m]
        tot = sum(w[k][i] for k in KEYS) or 1.0
        for k in KEYS:
            rows[k].append(round(w[k][i] / tot, 4))
    totl = sum(w[k][-1] for k in KEYS) or 1.0
    for k in KEYS:
        rows[k].append(round(w[k][-1] / totl, 4))
    markers = []
    for e in events:
        if e["kind"] == "ddCut":
            m = month_of(e["date"])
            if m in months:
                markers.append({"column": 1 + months.index(m),
                                "text": f"{LABEL[e['strategy']]} 낙폭 절감"})
    # 같은 달에 여러 번이면 한 번만
    seen, uniq = set(), []
    for mk in markers:
        if mk["column"] not in seen:
            seen.add(mk["column"])
            uniq.append(mk)
    return {"columns": cols, "rows": rows, "markers": uniq}


def build(cost: float, dates, daily, vol, meta, runs, sc) -> dict:
    r = runs[cost]
    cum, dd = cum_and_dd(r["daily"])
    m = metrics(r["daily"])
    n = max(1, len(dates))
    # ★N1/N2 — 대사와 비용 분해. 둘 다 **연 환산 원**이다(KPI 와 같은 자).
    contrib = contributions(r, dates, sc)
    book_cost = sum(r["cost"]) * bp.BARS / n
    total_cost = cost_slope(runs) * cost
    own_cost = total_cost - book_cost
    gross = m["annPnl"] + total_cost
    tot_cost = total_cost
    last = len(dates) - 1
    v = vol["aligned"][last]
    pct3, pct10 = v["pct3"] or 0.0, v["pct10"] or 0.0

    d_thin, (cum_t, dd_t) = thin(dates, cum, dd)
    vh = vol["hist"]
    vlo = max(0, len(vh["dates"]) - 520)

    combined = {
        "asof": dates[last],
        "cost": cost,
        "kpi": {
            "calmar": m["calmar"], "annualPnl": m["annPnl"],
            "maxDrawdown": m["maxDrawdown"], "recoveryDays": m["recoveryDays"],
            "costShare": round(tot_cost / gross, 4) if gross > 0 else 0.0,
            "riskMult": round(r["mult"][last], 4),
        },
        "allocation": {
            "rows": [
                {"strategy": k,
                 "assigned": round(r["assigned"][k][last], 4),
                 "redistribution": round(r["w"][k][last] - r["assigned"][k][last], 4),
                 "final": round(r["w"][k][last], 4)}
                for k in KEYS
            ] + _unused_row(r, last),
            # ★별표(`**`)를 쓰지 않는다 — 화면은 이 글자를 **그대로** 세우므로
            #  마크다운 강조가 날글자로 보인다(실측 2026-12-04).
            "note": _alloc_note(r),
            # 구간 전체 교체 건수 — 배분 패널의 셋째 줄.
            "replaceCount": RV_REPL_COUNT,
        },
        # 목업: 누적 손익에 **네 선**(결합 북 + 신호 셋)과 KPI 칸마다 작은 계열.
        # 전략 선은 **북 척도**로 올려 같은 자에 놓는다(안 그러면 바닥에 붙는다).
        "pnl": {
            "dates": d_thin, "cum": cum_t, "drawdown": dd_t,
            "byStrategy": {
                k: thin(dates, cum_and_dd([x * r["w"][k][-1] * sc["scale"]
                                           for x in daily[k]])[0])[1][0]
                for k in KEYS
            },
        },
        # KPI 스파크라인 — 60점으로 줄인 계열. 지표마다 하나.
        "spark": _spark(dates, r, daily, sc),
        "marketVol": {
            "mult": round(r["mult"][last], 4),
            "regime": v["regime"],
            "statePct": round(v["state"] or 0.0, 1),
            "gauges": [
                {"tenor": "3Y", "pct": round(pct3, 1),
                 "volBp": round(v["vol3"] or 0.0, 2), "adverse": pct3 >= pct10},
                {"tenor": "10Y", "pct": round(pct10, 1),
                 "volBp": round(v["vol10"] or 0.0, 2), "adverse": pct10 > pct3},
            ],
            "history": {
                "dates": vh["dates"][vlo:],
                "pct3": [None if x is None else round(x, 1) for x in vh["pct3"][vlo:]],
                "pct10": [None if x is None else round(x, 1) for x in vh["pct10"][vlo:]],
                "state": [None if x is None else round(x, 1) for x in vh["state"][vlo:]],
            },
        },
        "limits": {
            "rows": limit_rows(r, last, sc),
            "mrLegs": mr_tenor_legs(
                MR_UNIT_LEGS, abs(dv01_of({k: r["w"][k][last] for k in KEYS},
                                          "mr", r["mult"][last], sc))),
        },
        "monthly": monthly_weights(dates, r["w"], r["assigned"], r["events"]),
        # ★계약의 열쇠는 `annualPnl` 인데 `metrics()` 는 `annPnl` 을 낸다.
        #  펼쳐 넣었더니 화면의 연손익 칸이 통째로 **n/a** 였다(실측 2026-12-04).
        #  그래서 **한 칸씩 적는다** — 펼치기는 이름이 갈리는 것을 숨긴다.
        # 목업의 성과 패널은 **전략 행**이다(결합 북 + 셋). 비용은 알약이 진다.
        "perfRows": [
            _perf_row("book", "결합 북", metrics(runs[cost]["daily"])),
        ] + [
            _perf_row(k, LABEL[k], metrics(runs[cost]["dailyAdj"][k])) for k in KEYS
        ],
        # 거래비용 합계와 상계로 줄인 몫 — 성과 패널 아래 두 줄.
        "costTotals": {
            "traded": round(-sum(runs[cost]["cost"]), 0),
            "savedPct": (round(100.0 * runs[cost]["notes"]["netSaved"]
                               / runs[cost]["notes"]["netGross"], 1)
                         if runs[cost]["notes"]["netGross"] > 0 else 0.0),
        },
        # ★N1 — 전략 기여 합이 결합 손익과 어떻게 맞는가. 화면이 한 줄로 세운다.
        "bridge": {
            "contributions": {k: round(contrib[k], 2) for k in KEYS},
            "sumContrib": round(sum(contrib.values()), 2),
            "bookCost": round(book_cost, 2),
            "combined": m["annPnl"],
            "residual": round(sum(contrib.values()) - book_cost - m["annPnl"], 2),
            "text": _plain(
                f"신호 기여 {sum(contrib.values()) / 1e8:.2f}억 "
                f"(RV {contrib['rv'] / 1e8:.2f} · MR {contrib['mr'] / 1e8:.2f} · "
                f"Momentum {contrib['momentum'] / 1e8:.2f}) 에서 북 층 되맞춤 비용 "
                f"{book_cost / 1e8:.2f}억을 빼면 결합 북 {m['annPnl'] / 1e8:.2f}억이에요. "
                f"전략 탭의 「연손익」은 그 신호 **혼자의** 크기이고, 여기 기여는 "
                f"북이 실제로 쥔 몫만큼이라 둘이 다른 수예요."),
        },
        # ★N2 — 비용 비중의 분해. 분모는 「오른 날의 합」이 아니라 **총이익**이다.
        "costBreakdown": {
            "ownCost": round(own_cost, 2),
            "bookCost": round(book_cost, 2),
            "gross": round(gross, 2),
            "share": round(tot_cost / gross, 4) if gross > 0 else 0.0,
        },
        "performance": [
            {"cost": c,
             "annualPnl": metrics(runs[c]["daily"])["annPnl"],
             "maxDrawdown": metrics(runs[c]["daily"])["maxDrawdown"],
             "recoveryDays": metrics(runs[c]["daily"])["recoveryDays"],
             "calmar": metrics(runs[c]["daily"])["calmar"]}
            for c in COSTS
        ],
    }
    return combined


def _unused_row(r: dict, i: int) -> list[dict]:
    """**천장에 걸려 아무도 못 받은 몫** 한 줄 — 있을 때만 싣는다.

    셋의 최종 몫 합이 1 에 못 미치는 자리가 그것이다(실측 2026-12-04:
    0.1252 + 0.5 + 0.25 = 0.8752 → 12.48%p 가 아무에게도 안 갔다). 도넛에서
    그 조각이 빠지면 합이 안 맞는 그림이 된다.
    """
    left = 1.0 - sum(r["w"][k][i] for k in KEYS)
    if left <= 5e-4:
        return []
    return [{"strategy": "unused", "assigned": 0.0,
             "redistribution": round(left, 4), "final": round(left, 4)}]


def _plain(s: str) -> str:
    """적재물에 싣는 글에서 **마크다운 강조를 뗀다.**

    화면은 이 글자를 **그대로** 세운다(문장은 백엔드가 쓴다는 계약의 뒷면이다).
    그래서 `**…**` 를 남기면 별표가 날글자로 보인다 — 실측 2026-12-04 에
    결합 북의 배분 줄이 그렇게 섰다. 문장마다 조심하는 대신 **나가는 자리
    한 곳**에서 뗀다.
    """
    return s.replace("**", "")


def _alloc_note(r: dict) -> str:
    """「이번 주에 무슨 일이 있었나」 한 줄 — 재배분 · 네팅 · 교체.

    문장은 **백엔드가 쓴다**(계약 §API.md). 화면이 조립하면 같은 규칙이 두 곳에
    적히고 한쪽만 낡는다.
    """
    nt = r["notes"]
    moved = nt["redistributed"] * 100.0
    saved = nt["netSaved"]
    gross = nt["netGross"]
    unused = nt["unused"] * 100.0
    bits: list[str] = []
    if moved > 0.05:
        bits.append(f"이번 주 재배분으로 위험 몫 {moved:.1f}%p 가 옮겨 갔어요")
    else:
        bits.append("이번 주에는 재배분이 없었어요")
    if unused > 0.05:
        bits.append(f"천장에 걸려 {unused:.1f}%p 는 아무도 못 받았어요")
    if gross > 0:
        bits.append(f"구간 전체로 보면 되맞춤 주문을 합쳐 비용 {saved / 1e8:.2f}억을 "
                    f"아꼈어요(합치기 전 {gross / 1e8:.2f}억)")
    bits.append("신호 안쪽의 거래비용은 이미 각 신호 손익에 들어 있어요 — "
                "여기 비용은 북이 주마다 되맞출 때 치는 것만이에요")
    return _plain(". ".join(bits) + ".")


def _spark(dates, r, daily, sc) -> dict:
    """KPI 칸 옆 작은 계열 — **60점**으로 줄인다.

    목업의 KPI 줄은 수 옆에 작은 선이 하나씩 붙는다. 그림이 아니라 **방향**을
    말하는 것이라 점이 많을 필요가 없다 — 60점이면 모양이 남는다.
    """
    def pick(series: list[float], n: int = 60) -> list[float]:
        if len(series) <= n:
            return [round(x, 2) for x in series]
        step = len(series) / n
        return [round(series[int(i * step)], 2) for i in range(n)]

    cum, dd = cum_and_dd(r["daily"])
    # 비용 비중과 배수는 수준이 아니라 **경로**를 보여 준다
    run_cost, acc = [], 0.0
    for x in r["cost"]:
        acc += x
        run_cost.append(acc)
    return {
        "calmar": pick(cum),
        "annualPnl": pick(cum),
        "maxDrawdown": pick(dd),
        "recoveryDays": pick(dd),
        "costShare": pick(run_cost),
        "riskMult": pick(r["mult"]),
    }


def _perf_row(key: str, label: str, m: dict) -> dict:
    """성과 표 한 줄 — `metrics()` 의 `annPnl` 을 **계약 이름**으로 옮긴다."""
    return {"key": key, "label": label, "annualPnl": m["annPnl"],
            "maxDrawdown": m["maxDrawdown"], "recoveryDays": m["recoveryDays"],
            "calmar": m["calmar"]}


def limit_rows(r: dict, i: int, sc: dict) -> list[dict]:
    dv = {k: dv01_of({kk: r["w"][kk][i] for kk in KEYS}, k, r["mult"][i], sc)
          for k in KEYS}
    dv["mr"] = 0.0
    # ★RV 는 **장수로 재단한 실보유**가 순 델타에 든다(A2/A3) — 비중에서 유도한
    #  예산이 아니다. 예산을 세우면 쥐지도 않은 위험이 한도 패널에 선다.
    dv["rv"] = rv_dv01()
    net = sum(dv.values())
    lim = bp.NET_DV01_LIMIT
    rows = [{"key": "net", "label": "순 델타", "value": round(net, 0), "limit": lim,
             "signed": True, "breach": abs(net) > lim, "unit": "krwPerBp"}]
    for k in ("rv", "momentum"):
        rows.append({"key": k, "label": LABEL[k], "value": round(dv[k], 0),
                     "limit": lim, "signed": True, "breach": abs(dv[k]) > lim,
                     "unit": "krwPerBp"})
    # 현금 — RV 현금채만 쓴다. 브리프 §row2-1 이 이 줄을 요구하고, 없으면
    # 한도 패널 아래가 통째로 빈다(실측 2026-12-04 스크린샷).
    cash = rv_cash()
    rows.append({"key": "cash", "label": "현금", "value": round(cash, 0),
                 "limit": bp.CASH_LIMIT, "signed": False,
                 "breach": cash > bp.CASH_LIMIT, "unit": "krw"})
    return rows


def build_strategy(key: str, cost: float, dates, daily, vol, meta, runs, sc) -> dict:
    r = runs[cost]
    last = len(dates) - 1
    sd = r["dailyAdj"][key]
    cum, dd = cum_and_dd(sd)
    m = metrics(sd)
    d_thin, (cum_t, dd_t) = thin(dates, cum, dd)
    cut_now = r["ddc"][key]["scale"][last] < 1.0
    ds = r["ds"][key]

    out = {
        "asof": dates[last],
        "cost": cost,
        "strategy": key,
        "header": {
            "finalRisk": round(r["w"][key][last], 4),
            "assigned": round(r["assigned"][key][last], 4),
            "delta": round(r["w"][key][last] - r["assigned"][key][last], 4),
            # ★N1 — 북 안에서의 기여(북 척도). `annualPnl` 은 신호 혼자의 크기다.
            "contribution": round(contributions(r, dates, sc)[key], 2),
            "calmar": m["calmar"], "annualPnl": m["annPnl"],
            "maxDrawdown": m["maxDrawdown"], "recoveryDays": m["recoveryDays"],
        },
        "pnl": {"dates": d_thin, "cum": cum_t},
        "limits": [],
        "drawdown": {
            "dates": d_thin, "drawdown": dd_t, "threshold": round(ds, 2),
            "cut": cut_now,
            "rule": (f"표본내 최대낙폭의 절반({ds / 1e8:.2f}억)을 넘으면 이 신호의 예산이 "
                     "절반이 되고, 낙폭의 절반을 되찾으면 돌아와요. 북 전체의 낙폭 스톱은 "
                     "그 바깥에 따로 있어요."),
        },
        "trades": [
            # ★수를 **모른다** → `null`. 0 을 적으면 「안 쳤다」로 읽힌다.
            #  이 줄들은 북 층의 사건(낙폭 절감·복원)이라 체결 수량이 없다.
            # ★`kind` 도 `null` 이다 — 낙폭 절감/복원은 진입도 청산도 교체도
            #  아니다(예산 배율이 바뀐 것이다). 셋 중 하나를 고르면 거짓이 된다.
            {"date": e["date"], "instrument": LABEL[key], "kind": None,
             "amount": None, "deltaDv01": None, "cost": None, "reason": e["text"]}
            for e in r["events"] if e.get("strategy") == key
        ][-8:],
    }
    dv = dv01_of({k: r["w"][k][last] for k in KEYS}, key, r["mult"][last], sc)

    if key == "rv":
        holds, waiting, why = RV_HOLD, RV_WAIT, RV_WHY
        cash = rv_cash()
        dv = rv_dv01()                             # 실보유(장수로 재단) — A2/A3
        out["limits"] = [
            {"key": "net", "label": "순 DV01", "value": round(dv, 0),
             "limit": bp.NET_DV01_LIMIT, "signed": True,
             "breach": abs(dv) > bp.NET_DV01_LIMIT, "unit": "krwPerBp"},
            {"key": "cash", "label": "현금", "value": round(cash, 0),
             "limit": bp.CASH_LIMIT, "signed": False,
             "breach": cash > bp.CASH_LIMIT, "unit": "krw"},
        ]
        # ★거래 줄 — 북 층 사건 + **크레딧 월 재선정**(진입·청산·교체, N6).
        out["trades"] = (RV_FLAGS.get("trades") or []) + out["trades"]
        out["trades"] = out["trades"][-10:]
        out["rv"] = {
            "holdings": holds, "waiting": waiting,
            "totals": {
                "dv01": round(dv, 0),
                "amount": round(cash, 0),
                "pnl": None,
                "carry3m": round(sum(h["carry3m"] for h in holds), 0),
            },
            "calibrationNote": _plain(_rv_note()),
        }
    elif key == "mr":
        mr_dv01 = abs(dv01_of({k: r["w"][k][last] for k in KEYS}, "mr",
                              r["mult"][last], sc))
        legs = mr_tenor_legs(MR_UNIT_LEGS, mr_dv01)
        out["limits"] = [
            {"key": f"leg{l['tenor']}", "label": f"{l['tenor']} 다리",
             "value": l["dv01"], "limit": l["limit"], "signed": True,
             "breach": abs(l["dv01"]) > l["limit"], "unit": "krwPerBp"}
            for l in legs
        ] + [
            {"key": "block", "label": "블록 배율",
             "value": round(r["ddc"]["mr"]["scale"][last], 3),
             "limit": 1.0, "signed": False, "breach": False, "unit": "frac"},
        ]
        worst = max((abs(l["dv01"]) for l in legs), default=0.0)
        out["mr"] = {
            "holdings": [], "zBars": MR_BARS, "entryZ": 2.0,
            "blockMult": round(r["ddc"]["mr"]["scale"][last], 3),
            "unchangedNote": _plain(
                "MR 내부 규칙은 바뀌지 않았어요 — 북은 블록 배율만 조정해요."
            ),
        }
    else:
        legs, why = load_mom_legs()
        # ★나머지의 순 = **RV 실보유**(장수 재단) + MR(순0). 예산이 아니다 — 방은
        #  쥔 것에 대해 열려야 한다(A2).
        others = rv_dv01()
        recv, pay = bp.momentum_room(others)
        out["limits"] = [
            {"key": "net", "label": "순 DV01", "value": round(dv, 0),
             "limit": bp.NET_DV01_LIMIT, "signed": True,
             "breach": abs(dv) > bp.NET_DV01_LIMIT, "unit": "krwPerBp"},
        ]
        # ★다리를 **북 척도로** 옮긴다. 원장의 날 DV01 은 슬리브 제 크기(7만/bp)라
        #  같은 화면의 한도 패널(북 척도 100만/bp)과 자릿수가 다르다 — 한 화면에
        #  두 척도가 서면 읽는 사람이 둘을 견준다(실측 2026-12-04: 보유가 전부
        #  「0.00억」으로 섰다). 테너 사이 **비율은 원장 그대로** 두고 크기만 맞춘다.
        gross_legs = sum(abs(l["dv01"]) for l in legs) or 1.0
        for l in legs:
            share = l["dv01"] / gross_legs
            l["dv01"] = round(dv * share, 0) if dv else round(share * 0.0, 0)
        out["momentum"] = {
            "holdings": legs,
            "trend": [],
            "macro": load_macro_signals(),
            # 목표와 보유가 같다 — 원장 마지막 줄은 **체결 뒤**의 상태라 둘을
            # 가를 자료가 없다. 지어내지 않고 같은 수를 적고, 차이는 0 이 된다.
            "target": [{"tenor": l["tenor"], "targetDv01": l["dv01"], "heldDv01": l["dv01"]}
                       for l in legs],
            "room": {"receive": round(recv, 0), "pay": round(pay, 0),
                     "othersNet": round(others, 0)},
        }
        if why:
            out["momentum"]["note"] = why
    return out


def main() -> None:
    global MR_BARS, MR_UNIT_LEGS, MR_WHY, RV_HOLD, RV_WAIT, RV_WHY, RV_FLAGS
    MR_BARS, MR_UNIT_LEGS, MR_WHY = load_mr_series()
    dates, daily, meta = load_daily()
    vol = load_vol(dates)
    sc = book_scale(daily, vol.get("sigmaBp") or MARKET_SIGMA_BP)
    runs = {c: run_pipeline(dates, daily, vol, c, sc, meta) for c in COSTS}
    # RV 보유는 **1.0× 의 마지막 주 예산**으로 한 번 재단한다(A3). 비용 배수는
    # 보유를 바꾸지 않는다 — 손잡이는 손익에 걸리는 것이고 체결 장수가 아니다.
    _r, _i = runs[1.0], len(dates) - 1
    rv_budget = abs(dv01_of({k: _r["w"][k][_i] for k in KEYS}, "rv",
                            _r["mult"][_i], sc))
    RV_HOLD, RV_WAIT, RV_WHY, RV_FLAGS = load_rv_holdings(rv_budget)
    payload = {
        "generated": dt.date.today().isoformat(),
        "asof": dates[-1],
        # ★N7 — 지표와 그림이 **같은 구간**을 본다. 여기 적어 화면이 말할 수 있게 한다.
        "period": {"from": dates[0], "to": dates[-1], "bars": len(dates),
                   "note": (f"모든 지표와 그림이 {dates[0]} ~ {dates[-1]} "
                            f"{len(dates)}영업일 전 구간이에요.")},
        "rvBook": {"creditNotional": RV_FLAGS.get("creditNotional"),
                   "lotKrw": LOT_KRW, "lots": sum(h["lots"] for h in RV_HOLD),
                   "dv01": round(rv_dv01(), 0), "cash": round(rv_cash(), 0),
                   "budgetDv01": round(rv_budget, 0),
                   "unusedBudgetDv01": RV_FLAGS.get("unusedBudget"),
                   "avgDuration": RV_FLAGS.get("avgDuration"),
                   "singleLotOverCap": RV_FLAGS.get("singleLotOverCap"),
                   "replacements": RV_FLAGS.get("replacements"),
                   "note": ("IRS 헤지 레그는 이 북에서 빠졌어요(A2) — 현금은 채권 "
                            "명목만 써요. 일별 손익 계열은 아직 헤지가 들어간 "
                            "엔진 결과예요(★정직 규칙).")},
        "keys": KEYS,
        "source": {
            "daily": "src/data/portfolio-backtest.json (sleeves[].daily)",
            "vol": "backend/data/ktb_futures_implied_daily.csv",
            "rv": "backend/.cache/pf0_rv.parquet",
            "momentum": "backend/output/sleeve_daily_ledger.json",
        },
        "costs": {str(c): {
            "ownAnnualShiftPerDay": {k: round(v, 2)
                                     for k, v in runs[c]["ownShift"].items()},
            "book": {k: {"gross": round(runs[c]["per"][k]["gross"], 0),
                         "net": round(runs[c]["per"][k]["net"], 0),
                         "tradedDv01": round(runs[c]["per"][k]["traded"], 0)}
                     for k in KEYS},
            "note": _plain(
                     "`book` 은 **북 층 되맞춤** 비용이에요(구간 전체 합). "
                     "신호 자신의 진입·청산 비용은 거기 안 들어 있고, 각 신호의 "
                     "손익에 이미 빠져 있어요 — `ownAnnualShiftPerDay` 가 비용 "
                     "배수를 그 등록된 수로 옮긴 양이에요."),
        } for c in COSTS},
        "scale": {"bookScale": round(sc["scale"], 4),
                  "marketSigmaBp": round(sc["sigmaBp"], 4),
                  "dv01Unit": {k: round(v, 1) for k, v in sc["dv01Unit"].items()},
                  "note": ("슬리브 고유 크기를 한도 크기로 올리는 단위 상수예요. "
                           "Calmar 와 비용 비중은 이 수에 변하지 않아요.")},
        "combined": {str(c): build(c, dates, daily, vol, meta, runs, sc) for c in COSTS},
        "strategy": {
            k: {str(c): build_strategy(k, c, dates, daily, vol, meta, runs, sc) for c in COSTS}
            for k in KEYS
        },
    }
    os.makedirs(os.path.dirname(OUT_JSON), exist_ok=True)
    with open(OUT_JSON, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, separators=(",", ":"))
    size = os.path.getsize(OUT_JSON)
    c1 = payload["combined"]["1.0"]
    print(f"wrote {OUT_JSON} ({size / 1024:.0f} KB)")
    print(f"  dates {dates[0]}..{dates[-1]} ({len(dates)}영업일)")
    print(f"  Calmar {c1['kpi']['calmar']} · 연손익 {c1['kpi']['annualPnl'] / 1e8:.2f}억 "
          f"· MDD {c1['kpi']['maxDrawdown'] / 1e8:.2f}억 "
          f"· 회복 {c1['kpi']['recoveryDays']} · 비용비중 {c1['kpi']['costShare']:.1%} "
          f"· 배수 {c1['kpi']['riskMult']}")
    print(f"  배분 {[(r['strategy'], r['final']) for r in c1['allocation']['rows']]}")
    print(f"  변동성 상태 {c1['marketVol']['regime']} {c1['marketVol']['statePct']}분위")
    print(f"  월별 열 {len(c1['monthly']['columns'])} · 사건 {len(runs[1.0]['events'])}")
    print(f"  척도 BOOK_SCALE {sc['scale']:.2f}x · 시장 σ {sc['sigmaBp']:.2f}bp "
          f"· 고유 dv01 {{k: round(v/1e6,2) for k,v in sc['dv01Unit'].items()}}".replace("{k: round(v/1e6,2) for k,v in sc['dv01Unit'].items()}", str({k: round(v / 1e6, 2) for k, v in sc["dv01Unit"].items()})))
    for c in COSTS:
        mm = metrics(runs[c]["daily"])
        print(f"  cost x{c}: 연손익 {mm['annPnl'] / 1e8:.2f}억 · Calmar {mm['calmar']}")


if __name__ == "__main__":
    main()
