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

from app import mr as mr_mod  # noqa: E402  (거래하는 종류 술어)
from app.creditmatrix import TENOR_YEARS  # noqa: E402  (만기 천장 판정용)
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

#: RV 최소 보유 달 수와 크레딧 비용의 **출처** — 북 층이 정하는 수가 아니라
#: `rvbook`·`costs.yaml` 이 정하는 수다. 화면이 그 둘을 그대로 적는다.
try:
    from scripts.pf0.rvbook import HOLD_MONTHS as RV_HOLD_MONTHS
except Exception:                                    # pragma: no cover
    RV_HOLD_MONTHS = 1
try:
    import yaml as _yaml
    _COSTS = _yaml.safe_load(
        open(os.path.join(os.path.dirname(os.path.abspath(__file__)),
                          "costs.yaml"), encoding="utf-8").read())
except Exception:                                    # pragma: no cover
    _COSTS = {}
#: 실측이 없는 섹터(화면이 「미검증」을 적는 자리) 와 실측의 출처 한 줄.
CREDIT_UNVALIDATED = list(_COSTS.get("unvalidated") or [])
CREDIT_SOURCE = _COSTS.get("credit_source") or ""
CREDIT_BY_SECTOR = dict(_COSTS.get("credit_by_sector") or {})
OUT_JSON = os.path.join(BACKEND, "output", "pfbook.json")

#: 오버레이 DV01 배분의 기준 크기. 오버레이 한도의 기본 위험(75%)을 **둘**이
#: 나눠 쓴다 — RV 는 이 방을 안 먹는다(`bookpipe.OVERLAY_DV01_LIMIT` 의 그 뜻).
#: 비중(0~1)을 DV01(원/bp)로 옮기는 **단 하나의 환산자**다.
DV01_SCALE = bp.OVERLAY_DV01_LIMIT * bp.BASE_RISK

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
#   gross_고유    = **오버레이 둘**을 동일비중으로 섞은 것의 Σ|dv01_고유|
#                   (RV 를 섞으면 RV 가 바뀔 때 오버레이가 바뀐다 — 2026-12-08)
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

#: MR 계열의 오늘 밴드 상태(**25계열 전부** — 화면이 커브를 통째로 읽는다)와
#: 단위명목 다리 DV01(**거래하는 아홉만** — `mr.TRADED_KINDS`). 한 번만 읽는다.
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
                       "metricsByCost": s.get("metricsByCost") or {},
                       # ★`daily` 는 **네이티브**, `metricsByCost` 는 **정규화**
                       #  (일간 σ 100만원)다. 둘을 섞지 않으려면 환산자가
                       #  필요하고, 적재물이 이미 들고 있다 — `own_cost_shift`.
                       "displayScale": s.get("displayScale")}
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

        shift[k] = (annPnl[k][cost] - annPnl[k]["1.0"]) / BARS / displayScale[k]

    ★비례로 **곱하지** 않고 **더하는** 까닭: 곱하면 변동성까지 같이 줄어 Calmar 가
     공짜로 좋아진다. 비용은 손익을 깎지 변동성을 깎지 않는다.
    ★연 단위로는 등록값과 **정확히** 맞고, 하루하루의 모양은 1.0× 것을 그대로
     쓴다(그날 실제로 얼마를 쳤는지는 적재물에 없다 — 지어내지 않는다).
    """
    ## ★`displayScale` 로 나누는 까닭 [고침 2026-12-08]
    #
    # `metricsByCost` 는 **정규화** 척도(일간 σ 100만원 — 적재물의 `sameScale`)
    # 이고, 우리가 더하는 `daily` 는 **네이티브**다. 척도비가 슬리브마다 달라서
    # (실측 RV 33.58× · MR 7.62× · Momentum 0.63×) 그냥 더하면 비용 손잡이가
    # 슬리브마다 **다른 배수**로 움직인다 — RV 의 실제 교체비용 2.03억이 0.06억
    # 으로 들어갔고, 거기서 읽는 `ownCost`·`costShare`·0.5×/2.0× 알약이 전부
    # 그 위에 섰다. 적재물의 `displayScale` 이 「네이티브 × 이것 = 정규화」라서
    # 나누면 네이티브로 돌아온다.
    out: dict[str, float] = {}
    key = f"{cost:.1f}"
    for k in KEYS:
        mb = (meta.get(k) or {}).get("metricsByCost") or {}
        base = (mb.get("1.0") or {}).get("annPnl")
        now = (mb.get(key) or {}).get("annPnl")
        ds = (meta.get(k) or {}).get("displayScale")
        if base is None or now is None:
            out[k] = 0.0
            continue
        if not ds:
            # 환산자가 없으면 **조용히 틀린 척도로 더하지 않는다** — 그게 이
            # 함수가 하던 일이다.
            raise SystemExit(
                f"{k}: 적재물에 `displayScale` 이 없어요 — 비용 보정을 네이티브로 "
                f"환산할 수 없습니다. 백테스트를 다시 구우세요.")
        out[k] = (float(now) - float(base)) / BARS_Y / float(ds)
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


# ★옛 `_rv_lot_plan` 은 여기서 **사라졌다** [OWNER 2026-12-08].
#
#  장수 배분은 `scripts/pf0/rvbook.py` 하나가 진다 — 화면과 백테스트가 같은
#  북을 보게 하려면 짜는 자리가 하나여야 한다. 그리고 옛 판에는 「후보가 적으면
#  한 종목 천장을 올린다」가 있었고, 그래서 2026-12-04 에 은행채 2.5Y 한 종목
#  10장(평균 듀레이션 2.365년)이 됐다 — 새 규칙은 그 길을 아예 두지 않는다.
#  화면은 보유표의 `lots` 를 **그대로 읽는다**.
#  `guards/rv-book-single-source` 가 이 자리가 되살아나지 않는지 잰다.

def load_rv_holdings():
    """RV 마지막 날 보유 — **상시 캐리 북**. 늘 100억 10장 [D-23 2026-12-04].

    ## 바뀐 것 (D-15 → D-23)

    옛 판은 RV 위험예산(배분기가 준 비중)에서 장수를 유도했다 — 그래서 어떤
    날은 세 장, 어떤 날은 열 장이었고 현금이 137억만 돌았다. 새 전제는
    **현금 1,000억을 늘 다 쓴다**는 것이고, 배분기·낙폭·변동성 타깃은 RV 를
    **안 건드린다**. 그래서 이 함수는 예산을 **안 받는다**.

    - 장수는 **늘 10장**(100억 × 10 = 1,000억).
    - 목표 DV01 1,000만원/bp = 평균 듀레이션 ≈1Y (`_rv_lot_plan`) — 3,000만은
      RV 의 **천장**이고 목표가 아니다 [D-24].
    - 후보는 **잔존만기 3Y 이하 · AA− 이상**만. 5Y·10Y 는 안 본다 [D-24].
    - 고르는 기준은 **싸다(순위) + 캐리**. 헤지는 없다 — 아웃라이트 캐리 북이다.
    - RV_TRADE_CAP(예산의 20%)은 **안 건다** — 예산이 없어졌다. 대신 한 이름
      최대 5장이라는 집중 천장을 둔다.

    ★IRS 헤지 레그는 여전히 **버린다**(A2) — 현금은 채권 명목만 쓴다. 그리고
     일별 손익 계열은 아직 헤지가 들어간 엔진 결과다(★정직 규칙, D-15).

    돌려주는 것: `(보유, 대기, 못 읽은 까닭, 깃발)`.
    """
    flags = {"onTarget": False, "avgDuration": None, "replacements": 0,
             "trades": [], "creditNotional": 0.0, "carryPerKrwDay": None,
             # 캐시 마지막 날의 크레딧 DV01 합 — 손익 척도의 **분모**다.
             "nativeDv01": 0.0,
             #: 이 북을 언제부터 들고 있나 — 최소 보유 규칙(`rvbook.HOLD_MONTHS`).
             "heldSince": None}
    try:
        import pandas as pd
    except Exception:
        return [], [], "pandas 가 없어서 RV 보유를 못 읽었어요.", flags
    if not os.path.exists(RV_PARQUET):
        return [], [], "RV 보유 캐시(`pf0_rv.parquet`)가 없어요.", flags
    df = pd.read_parquet(RV_PARQUET)
    global RV_HAS_SWAP
    RV_HAS_SWAP = bool(df["instrument_key"].astype(str).str.startswith("IRS:").any())
    last = df["date"].max()
    # ★A2 — IRS 헤지 레그를 버린다. 현금은 **채권 명목만** 쓴다.
    sub = df[(df["date"] == last) & df["instrument_key"].str.startswith("CREDIT")]
    if sub.empty:
        return [], [], "마지막 날에 크레딧 보유가 없어요.", flags
    if "held_since" in sub.columns:
        hs = [str(x)[:10] for x in sub["held_since"].dropna().unique()]
        flags["heldSince"] = min(hs) if hs else None

    cands, excluded = [], []
    for _, r in sub.iterrows():
        key = str(r["instrument_key"])
        parts = key.split(":")
        amt = abs(float(r.get("notional_krw") or 0.0))
        dv = abs(float(r["dv01_krw_per_bp"]))
        # 수정 듀레이션은 캐시의 두 수가 **이미** 함의한다: dv01 = 명목 x 듀 x 1e-4
        dur = (dv / (amt * 1e-4)) if amt > 0 else 0.0
        rank = r.get("rank_pct")
        # 캐시의 캐리는 **하루치**다(`adapter_rv` 가 `/DAYS` 한다). 3개월 = 63영업일.
        carry_day = (float(r.get("carry_credit_krw") or 0.0) / amt) if amt > 0 else 0.0
        if dur <= 0:
            continue
        # ★D-24 — 잔존만기 3Y 천장 · AA− 이상. 떨어진 것은 **버리지 않고** 대기에
        #  까닥과 함께 세운다(조용히 사라지는 것이 이 리포의 실패 모양이다).
        years = TENOR_YEARS.get(parts[-1])
        nm, _kind, gr = _credit_name(parts[1], parts[-1])
        if years is None or years > bp.RV_MAX_TENOR_Y:
            excluded.append({"key": key, "name": nm,
                             "why": (f"잔존만기 {parts[-1]} — 3년 천장을 넘어서 "
                                     f"후보가 아니에요.")})
            continue
        if gr is not None and gr not in bp.RV_MIN_GRADES:
            excluded.append({"key": key, "name": nm,
                             "why": f"등급 {gr} — AA− 아래라 후보가 아니에요."})
            continue
        cands.append({
            "key": key, "sector": parts[1], "tenor": parts[-1], "dur": dur,
            "rank": (float(rank) if rank == rank and rank is not None else None),
            "carryPerKrwDay": carry_day,
            # 고르는 점수 — 「싸다」(0~1) + 연 캐리(%). 둘 다 큰 쪽이 좋다.
            "edge": (float(rank or 0.0) / 100.0) + carry_day * BARS_Y * 100.0,
        })
    flags["creditNotional"] = round(sum(abs(float(r.get("notional_krw") or 0.0))
                                        for _, r in sub.iterrows()), 0)
    flags["nativeDv01"] = round(sum(abs(float(r["dv01_krw_per_bp"]))
                                    for _, r in sub.iterrows()), 0)
    # ★장수를 **다시 짜지 않는다** [OWNER 2026-12-08]. 보유표(`.cache/pf0_rv.parquet`)
    #  가 정본이고 그것을 짠 것은 `rvbook` 하나다 — 백테스트가 값매긴 바로 그 북이다.
    #  종전에는 이 자리에서 `_rv_lot_plan` 을 **다시** 돌렸고, 그래서 화면과
    #  백테스트가 다른 포트폴리오를 한 이름으로 부를 수 있었다.
    plan = {str(r["instrument_key"]): int(r["lots"])
            for _, r in sub.iterrows() if int(r.get("lots") or 0) > 0}
    _dv = sum(abs(float(r["dv01_krw_per_bp"])) for _, r in sub.iterrows())
    _amt = sum(abs(float(r["notional_krw"])) for _, r in sub.iterrows())
    _dur = (_dv / (_amt * 1e-4)) if _amt > 0 else None
    on_target = bool(_dur is not None
                     and bp.RV_DUR_BAND[0] <= _dur <= bp.RV_DUR_BAND[1])
    flags["onTarget"] = on_target
    #: 그 달 북이 제약을 다 못 지켰으면 **그 말을 들고 간다**(숨기지 않는다).
    _short = sub["shortfall"].dropna().unique().tolist() if "shortfall" in sub else []
    flags["shortfall"] = (str(_short[0]) if _short else None)
    flags["lotsTotal"] = int(sum(plan.values()))
    holds: list = []
    waiting: list = []
    for c in sorted(cands, key=lambda c: -c["edge"]):
        name, kind, grade = _credit_name(c["sector"], c["tenor"])
        lots = int(plan.get(c["key"], 0))
        if lots < 1:
            waiting.append({
                "key": c["key"], "name": name,
                "why": ("이번 달 북에 안 들어갔어요 — 평균 듀레이션 "
                        f"{bp.RV_DUR_BAND[0]}~{bp.RV_DUR_BAND[1]}년과 한 종목 "
                        "절반 천장을 지키는 조합에서 더 싸거나 캐리가 큰 "
                        "후보가 먼저입니다.")})
            continue
        amount = lots * LOT_KRW
        dv01 = lots * LOT_KRW * c["dur"] * 1e-4
        holds.append({
            "key": c["key"], "name": name, "grade": grade, "kind": kind,
            "tenor": c["tenor"],
            # 캐시는 수익률을 안 담는다(캐리와 RP 만 담는다) → 모른다
            "yieldPct": None,
            # ★스크린이 주는 것은 **분위**(0~100)이고 z 가 아니다 → null.
            "zScore": None,
            "carry3m": round(c["carryPerKrwDay"] * amount * 63.0, 0),
            "dv01": round(dv01, 0), "amount": amount, "lots": lots,
            "entryDate": None, "pnl": None,
        })
    waiting.extend(excluded)
    # 진입일 — 캐시 역사에서 지금 구간의 첫 날 (N5)
    if holds:
        ed = _rv_entry_dates(df, [h["key"] for h in holds], last)
        for h in holds:
            h["entryDate"] = ed.get(h["key"])
    global RV_REPL_COUNT
    flags["trades"], flags["replacements"] = rv_credit_trades(df)
    # 3개월 창은 8줄 자르기 **전**의 역사를 쓴다 (P5)
    flags["tradesAll"] = rv_credit_trades(df, limit=10_000)[0]
    RV_REPL_COUNT = int(flags["replacements"])
    tot = sum(h["amount"] for h in holds)
    used_dv01 = sum(h["dv01"] for h in holds)
    flags["avgDuration"] = (round(used_dv01 / (tot * 1e-4), 3) if tot > 0 else None)
    # 캐리 수익률(원/원/일) — 늘 1,000억이 투자돼 있다는 전제의 「스프레드 캐리」 계열이 쓴다.
    flags["carryPerKrwDay"] = rv_carry_history(df)
    holds.sort(key=lambda h: -abs(h["dv01"]))
    flags["provisional"] = _rv_provisional()
    return holds, waiting, None, flags


def _rv_provisional() -> dict | None:
    """**잠정** 북 — 아직 안 끝난 달의 선택 [OWNER 2026-12-08].

    현재 보유는 「마지막으로 **끝난** 결정」의 것이다(보유표가 그렇게 짜여 있다).
    아직 안 끝난 달의 선택은 자료가 하루 늘 때마다 움직이므로(2026-12 실측:
    나흘에 네 번) 북에 넣지 않고 **이 칸으로 따로** 낸다 — 화면이 기준일과
    「월말에 확정」을 함께 적는다.

    자료를 못 읽으면 `None` 이다 — 지어내지 않는다.
    """
    global RV_DECISION_DATE
    try:
        from scripts.pf0 import adapter_rv as arv
        from scripts.pf0 import rvbook

        cr, ir = arv.marks()
        done = rvbook.decision_dates(cr, include_provisional=False)
        RV_DECISION_DATE = (done[-1] if done else None)
        prov = rvbook.provisional_book(cr, ir)
    except Exception as exc:                        # pragma: no cover - 배관
        print(f"  [RV 잠정] 못 읽었어요: {type(exc).__name__}: {exc}")
        return None
    if not prov:
        return None
    by = {c["key"]: c for c in prov["cands"]}
    rows = []
    for key, lots in sorted(prov["lots"].items(), key=lambda kv: -kv[1]):
        c = by[key]
        name, kind, grade = _credit_name(c["sector"], c["tenor"])
        rows.append({"key": key, "name": name, "kind": kind, "grade": grade,
                     "tenor": c["tenor"], "lots": int(lots),
                     "amount": lots * LOT_KRW,
                     "dv01": round(lots * LOT_KRW * c["dur"] * 1e-4, 0)})
    return {
        "asof": prov["date"], "holdings": rows,
        "avgDuration": prov["avgDur"], "dv01": prov["dv01"],
        "notional": prov["notional"], "lotsTotal": prov["lotsTotal"],
        "maxShare": prov["maxShare"], "shortfall": prov.get("shortfall"),
        #: 화면이 그대로 세우는 꼬리표 — 「확정이 아니다」를 글자로 말한다.
        "note": "월말에 확정돼요",
    }


#: 보유표에 IRS(스왑) 다리가 있나. 손익 모형 이름을 이 수가 정한다.
RV_HAS_SWAP: bool = False

#: 현재 보유가 **언제 정해졌나** — 마지막으로 끝난 결정일. 화면이 머리에 적는다.
RV_DECISION_DATE: str | None = None

#: 무헤지 RV 손익 캐시 — DB 없이도 다시 구울 수 있게 적어 둔다.
RV_UNHEDGED_JSON = os.path.join(BACKEND, ".cache", "pf0_rv_unhedged.json")
#: 채워지면 RV 손익 계열이 **무헤지 현금 북**의 것이다 [D-17 2026-12-04].
RV_UNHEDGED: dict = {}


def rv_unhedged(dates: list[str], holds: list) -> dict:
    """RV **무헤지** 일별 손익 — 버킷 수익률 계열 그것으로 직접 센다 [P1b].

        순캐리   = 명목 x (채권수익률 - 조달금리) / 100 / 365 x 경과일수
        금리변동 = -DV01 x d(같은 만기 IRS, bp)
        스프레드 = -DV01 x d(채권수익률 - 같은 만기 IRS, bp)

    - **조달금리는 `call_rate`**(RP/콜 오버나이트)다 — `mkt_irs_close` 에 있어서
      CD91 로 내려갈 까닥이 없다. `adapter_rv` 의 캐리도 같은 수를 쓴다.
    - **IRS 헤지 레그가 경로에 없다.** 이 함수는 IRS 금리를 *커브*로만 읽는다
      (금리와 스프레드를 가르기 위해) — 포지션으로 쥐지 않는다.
    - 롤다운은 **순캐리에 섞여 있다**: 버킷은 테너 꼬리표(1Y·3Y)라 같은 채권이
      날마다 짧아지는 커브가 없다. 따로 못 내므로 안 낸다(0 을 적지 않는다).
    - 비용은 **0**이다 — 이 계열은 지금 북을 **그대로** 과거에 세운 것이라
      교체가 없다. 교체·만기재투자 비용은 북 층 비용이 따로 센다.

    자료가 없으면 `{}` 를 돌려주고 파이프라인은 헤지판 계열을 그대로 쓴다.
    """
    key = "|".join(["%s:%s" % (h["key"], h["lots"]) for h in holds]) + \
        "@%s..%s" % (dates[0], dates[-1])
    if os.path.exists(RV_UNHEDGED_JSON):
        try:
            with open(RV_UNHEDGED_JSON, encoding="utf-8") as fh:
                c = json.load(fh)
            if c.get("key") == key:
                return c
        except Exception:
            pass
    try:
        from pf0.adapter_rv import marks
        import pandas as pd
        cr, ir = marks()
    except Exception as e:                        # DB 없는 세션
        print("  (무헤지 RV: 자료를 못 읽었어요 — %s)" % e)
        return {}
    # 같은 만기 IRS — 버킷 테너와 **정확히 같은** 꼬리표만 쓴다(보간하지 않는다).
    legs = []
    for h in holds:
        sec, tn = h["key"].split(":")[1], h["key"].split(":")[-1]
        col = "IRS:" + tn
        if (sec, tn) not in cr.columns or col not in ir.columns:
            print("  (무헤지 RV: %s 의 수익률/IRS 계열이 없어요)" % h["key"])
            return {}
        legs.append((h["key"], cr[(sec, tn)], ir[col], h["amount"], h["dv01"]))
    fund = ir["call_rate"]
    idx = [d for d in dates if d in fund.index
           and all(d in y.index and y[d] == y[d] and d in g.index and g[d] == g[d]
                   for _k, y, g, _a, _v in legs)]
    if len(idx) < 100:
        print("  (무헤지 RV: 공통 날짜가 %d일뿐이에요)" % len(idx))
        return {}
    carry, rate, spread = [0.0], [0.0], [0.0]
    for a, b in zip(idx, idx[1:]):
        days = (pd.Timestamp(b) - pd.Timestamp(a)).days
        c = r = sp = 0.0
        for _k, y, g, amt, dv in legs:
            c += amt * (float(y[a]) - float(fund[a])) / 100.0 / 365.0 * days
            dg = (float(g[b]) - float(g[a])) * 100.0
            dy = (float(y[b]) - float(y[a])) * 100.0
            r += -dv * dg
            sp += -dv * (dy - dg)
        carry.append(c)
        rate.append(r)
        spread.append(sp)
    wsum = sum(h["amount"] for h in holds) or 1.0
    wy = sum(sum(float(y[d]) for d in idx) / len(idx) * amt
             for _k, y, _g, amt, _dv in legs) / wsum
    out = {"key": key, "dates": idx, "carry": carry, "rate": rate, "spread": spread,
           "daily": [x + y2 + z for x, y2, z in zip(carry, rate, spread)],
           "avgYieldPct": round(wy, 4),
           "avgFundingPct": round(sum(float(fund[d]) for d in idx) / len(idx), 4),
           "fundingSeries": "call_rate (RP/콜 오버나이트, mkt_irs_close)",
           "notional": sum(h["amount"] for h in holds),
           "dv01": sum(h["dv01"] for h in holds),
           "corrNegDKtb3y": None}
    if ("KTB", "3Y") in cr.columns:
        k3 = cr[("KTB", "3Y")]
        pn, dk = [], []
        for i, (a, b) in enumerate(zip(idx, idx[1:])):
            if (a in k3.index and b in k3.index
                    and k3[a] == k3[a] and k3[b] == k3[b]):
                pn.append(out["daily"][i + 1])
                dk.append(-(float(k3[b]) - float(k3[a])) * 100.0)
        if len(pn) > 30:
            mp, mk = sum(pn) / len(pn), sum(dk) / len(dk)
            cov = sum((x - mp) * (z - mk) for x, z in zip(pn, dk))
            den = (sum((x - mp) ** 2 for x in pn)
                   * sum((z - mk) ** 2 for z in dk)) ** 0.5
            out["corrNegDKtb3y"] = round(cov / den, 4) if den > 0 else None
    with open(RV_UNHEDGED_JSON, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False)
    return out


def rv_carry_history(df) -> dict:
    """날마다의 **캐리 수익률**(원/원/일) — 그날 보유 바스켓의 캐리 / 명목.

    ★자료는 캐시의 `carry_credit_krw`(하루치)와 `notional_krw` **그것**이다.
     장수를 날마다 다시 재단하지 않는 까닭: 캐리는 **수익률**이라 명목에 비례하고,
     현금이 늘 1,000억이면 캐리 = 수익률 × 1,000억이다. 어느 장이 몇 장이었는지는
     그 수를 바꾸지만(바스켓 구성), 바스켓 자체는 캐시가 날마다 들고 있다.
    """
    cred = df[df["instrument_key"].str.startswith("CREDIT")]
    g = cred.groupby("date").agg(c=("carry_credit_krw", "sum"),
                                 n=("notional_krw", "sum"))
    return {str(d): (float(r.c) / float(r.n) if float(r.n) > 0 else 0.0)
            for d, r in g.iterrows()}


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
    """MR 의 **오늘 밴드 상태**와 그것이 함의하는 **다리별 DV01**.

    ★상태는 **25계열 전부**, DV01 은 **거래하는 아홉만**이다 [OWNER 2026-12-09] —
    거래도 북 손익도 없는 계열이 DV01 을 보태면 한도·여력이 거래하지 않는 자리를
    재게 된다. 까닭은 `app/mr.py::TRADED_KINDS` 머리에.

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
        #: ★`bars` 는 **스물다섯 전부**(화면이 커브를 통째로 읽는 자리다).
        #:  `legs` 는 **거래하는 아홉만** — 거래도 북 손익도 없는 계열이 DV01 을
        #:  보태면 한도·여력이 거래하지 않는 자리를 재게 된다 [OWNER 2026-12-09].
        #:  근거는 `app/mr.py::TRADED_KINDS` 머리에.
        bars.append({"series": sid, "z": float(pay.get("z") or 0.0), "state": state,
                     "traded": mr_mod.is_traded(kind)})
        if hold and mr_mod.is_traded(kind):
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

    ## ★바구니는 **총량(gross)** 으로 더한다 [OWNER 2026-12-10]

    종전에는 테너 바구니를 **서명합**으로 모았다. 그런데 위 줄이 이미
    `Σ|다리| = 2 x DV01` 이라 적고 있어서 **함수 안에 모순**이 있었고, 그
    모순이 MR 을 BSS 로 좁히는 순간 드러났다: BSS 한 건의 다리는 **같은
    테너의 반대 방향 둘**(`IRS:2Y −1e6` · `KTB:2Y +1e6`)이라 서명합이
    **정확히 0** 이 되고, 다리가 **하나도 안 실렸다**. 그러면 테너 다리
    한도가 원리상 영영 안 걸리고 그것을 지키던 검사가 공허해진다.

    ⇒ **BSS 의 위험은 두 다리 «사이의 스프레드»** 이고, 아웃라이트 테너
      순노출이 아니다 [OWNER]. 한도가 재야 하는 양은 **쥔 다리의 크기**다.
      그래서 `abs(v)` 로 모은다 — 상쇄시키지 않는다.

    한도 **값은 한 자도 안 바꿨다**(`bp.MR_LEG_DV01_LIMIT`). 바뀐 것은
    「무엇을 그 한도에 견주나」 하나다.
    """
    gross_unit = sum(abs(v) for v in unit_legs.values())
    if gross_unit <= 0 or mr_dv01 <= 0:
        return []
    f = (2.0 * mr_dv01) / gross_unit
    by_tenor: dict[str, float] = {}
    for leg, v in unit_legs.items():
        tenor = leg.split(":", 1)[1] if ":" in leg else leg
        by_tenor[tenor] = by_tenor.get(tenor, 0.0) + abs(v) * f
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
    """비중 → DV01(원/bp). **환산이 여기 한 곳**이다 — 두 군데서 유도하면 갈린다.

    ★RV 는 비중의 함수가 아니다 [D-23] — 늘 10장이라 **실보유**가 그 수다.
     예전에는 호출부마다 `rv` 를 따로 덮어썼고(한도·방·탭 셋), 한 자리를
     잊으면 쥐지도 않은 위험이 화면에 섰다. 여기 한 곳에서 가른다.
    """
    if k == "rv":
        return rv_dv01()
    return w[k] * sc["scale"] * sc["dv01Unit"][k] * mult


def rv_scale(sc: dict) -> float:
    """RV 손익 계열을 **실보유 DV01**에 맞추는 배수.

    RV 슬리브 손익은 고유 크기로 들어온다 — 캐시 마지막 날 **크레딧 DV01 합**
    (버킷 셋 × `UNIT_DV01`)이 그 크기다. 실제 북은 1,000억 10장이므로 배수는
    `실보유 DV01 / 캐시 크레딧 DV01` 이고, 뜻은 「같은 바스켓을 그만큼 더 쥔다」다.

    ★`scale.dv01Unit["rv"]`(= σ / 시장σ)를 쓰지 않는 까닭: 그 수는 **헤지된**
     북의 위험이 함의하는 DV01(108만/bp)이라 분모가 너무 작아 배수가 31.8배로
     튄다. 분모는 **같은 단위의 크레딧 DV01**이어야 한다(실측: 11.5배).
    """
    # ★2026-12-08: 판정은 **보유표**다. 백테스트가 값매긴 것이 이미 그 북이면
    #  (실제 장수·명목) 배수는 1.0 이다 — 분자와 분모가 같은 수이므로 아래 식이
    #  그대로 1.0 을 돌려준다. 종전의 `if RV_UNHEDGED: return 1.0` 은 자료 사정에
    #  따라 분기해서, 재구성이 실패한 날 **레버리지가 되살아났다**.
    native = RV_FLAGS.get("nativeDv01") or 0.0
    return (rv_dv01() / native) if native > 0 else 0.0


def month_of(d: str) -> tuple[int, int]:
    return (int(d[:4]), int(d[5:7]))


def book_scale(daily: dict[str, list[float]], sigma_bp: float) -> dict:
    """고유 크기 → 한도 크기. 머리의 그 유도를 그대로 코드로 옮긴 것.

    돌려주는 것: `{"dv01Unit": {전략: 원/bp}, "scale": 배수, "sigmaBp": 시장 σ}`.
    ★이 수는 **단위 선택**이고 신호가 아니다 — Calmar·비용 비중은 안 변한다.
    """
    sigma_bp = sigma_bp or MARKET_SIGMA_BP
    dv01_unit = {k: bp.pstdev(daily[k]) / sigma_bp for k in KEYS}
    # ★분모는 **오버레이뿐**이다 [OWNER 2026-12-08]. 이 배수가 키우는 것이
    #  오버레이 하나이고(`dv01_of` 의 `k == "rv"` 가지가 RV 를 빼 놓는다), 재는
    #  한도도 오버레이의 것(`OVERLAY_DV01_LIMIT`)이다. RV 를 분모에 섞으면
    #  **RV 가 바뀔 때 오버레이 크기가 바뀐다** — 2026-12-08 실측: RV 가 헤지된
    #  추상에서 실제 현물 북이 되자 σ 함의 DV01 이 108만→888만이 되어 배수가
    #  20.09→6.10 으로 떨어졌고, 아무도 안 건드린 MR 기여가 5.62억→1.32억이
    #  됐다. 오너 설계: 「RV 가 바뀌어도 오버레이 크기는 안 바뀐다.」
    ovl = [k for k in KEYS if k in bp.OVERLAY_KEYS]
    gross_unit = sum(dv01_unit[k] for k in ovl) / len(ovl)   # 동일비중 총 DV01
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
    OVL = bp.OVERLAY_KEYS
    rv_sc = rv_scale(sc)                       # RV 는 날마다 같은 배수다(고정 보유)
    prev_dv01 = {k: 0.0 for k in OVL}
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
            # ★배분기는 **오버레이만** 본다 [D-23]. RV 는 상시 캐리 북이라
            #  비중이 없다 — 늘 1,000억 10장이고 아래 어느 층도 안 깎는다.
            iw = bp.inter_strategy_weights(list(OVL), daily, upto=i, tilt=tilt,
                                           cap=bp.OVERLAY_CAP)
            assigned = dict(iw["final"])
            # ④ 전략 낙폭 — 걸린 전략은 제 예산의 절반만 쓴다
            used = {k: assigned[k] * ddc[k]["scale"][i] for k in OVL}
            # ③ 못 쓴 예산을 나머지에 비례 재배분 (천장 안에서)
            rd = bp.redistribute(assigned, used,
                                 cap={k: bp.OVERLAY_CAP for k in OVL})
            final_w = rd["final"]
            notes["redistributed"] = sum(abs(v) for v in rd["moved"].values())
            notes["unused"] = rd["unused"]
            # ⑤ 조건부 변동성 타깃
            cur_mult = float(vol["aligned"][i]["mult"])
            # ⑥ 한도 점검 — 비중을 DV01 로 옮겨 실제로 건다
            net = {k: dv01_of(final_w, k, cur_mult, sc) for k in OVL}
            net["mr"] = 0.0                       # MR 은 순0 (다리 한도로 따로 본다)
            # ★MR 다리 한도를 **실제로** 건다. 여기 다리는 `load_mr_series` 가
            #  읽어 온 **오늘의 밴드 구성**이라, 지난 주들에도 같은 구성을 씌우는
            #  것은 거짓이 된다(그날의 구성은 캐시에 없다). 그래서 **마지막 주에만**
            #  건다 — 화면의 한도 패널이 보여 주는 바로 그 주다. 지난 경로에
            #  다리 한도가 **안 걸렸다는 사실**은 적재물과 인계문이 적는다.
            mr_dv01_now = abs(dv01_of(final_w, "mr", cur_mult, sc))
            legs_now = (mr_tenor_legs(MR_UNIT_LEGS, mr_dv01_now)
                        if i == starts_last else [])
            # ★한도는 **오버레이 순**에 건다(±3,000만). RV 는 이 방을 안 먹는다 —
            #  북 전체 천장(6,000만)은 둘의 합에 따로 걸고 패널이 그것을 적는다.
            lc = bp.limit_check(
                net, {r["tenor"]: r["dv01"] for r in legs_now}, {},
                net_limit=bp.OVERLAY_DV01_LIMIT)
            for b in lc["breach"]:
                notes["breaches"].append({"i": i, **b})
            final_w = {k: final_w[k] * lc["scale"][k] for k in OVL}
            # ⑦ 네팅 — 되맞춤 주문을 종목군으로 합쳐 순량에만 비용
            # ★되맞춤 비용은 **오버레이만** 낸다 — RV 는 주마다 크기를 안 바꾼다
            #  (교체는 제 엣지 문턱이 정하고 그 비용은 RV 손익에 이미 들어 있다).
            dv01_now = {k: dv01_of(final_w, k, cur_mult, sc) for k in OVL}
            orders = {k: {ORDER_INST[k]: dv01_now[k] - prev_dv01[k]} for k in OVL}
            netted = bp.net_orders(orders, cost_mult=cost_mult)
            for k in OVL:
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
            # RV 는 비중이 아니라 **고정 보유**다 — 1.0 을 적어 「늘 100%」를 말한다.
            cur_w = {**final_w, "rv": 1.0}
            cur_assigned = {**assigned, "rv": 1.0}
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
        # ★한 자리에서만 센다 [§2] — 북 손익 = 오버레이 기여 + RV 기여 − 북 비용.
        #  `contributions()` 가 같은 식을 연 환산으로 재므로 `residual` 이 0 이다.
        book_daily[i] = (sum(cur_w[k] * daily[k][i] for k in OVL)
                         * sc["scale"] * cur_mult
                         + rv_sc * daily["rv"][i]) - cost_daily[i]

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
    return {k: sum(contrib_daily(r, sc, k)) * bp.BARS / n for k in KEYS}


def contrib_daily(r: dict, sc: dict, k: str) -> list[float]:
    """★§2 — 전략의 **유일한** 손익 계열(원/일, 북 척도, 제 비용 뺀 뒤).

    탭 KPI · 손익 차트 · 누적 손익의 선 · 성과 표 · 대사가 **전부 이것**을 읽는다.
    옛 판은 탭이 슬리브 고유 크기를 읽고 결합 북은 척도를 올린 수를 읽어서,
    한 화면에 0.58+1.40+0.06 = 2.04억과 10.17억이 같이 섰다(오너 실측).

    RV 는 **고정 보유**라 비중도 변동성 배수도 안 걸린다 [D-23].
    """
    if k == "rv":
        rv_sc = rv_scale(sc)
        return [rv_sc * x for x in r["dailyAdj"]["rv"]]
    return [r["w"][k][i] * sc["scale"] * r["mult"][i] * r["dailyAdj"][k][i]
            for i in range(len(r["dailyAdj"][k]))]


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


def credit_oneway_bp() -> tuple[float, float] | None:
    """`costs.yaml::credit_by_sector` 의 **왕복**을 편도로 돌려 최소~최대를 준다.

    `_rv_note` 와 적재물의 `costs.basis` 가 **같은 수**를 적어야 하므로 셈은
    여기 한 곳에 둔다(둘이 따로 세면 한쪽이 조용히 낡는다).
    """
    v = sorted(float(x) / 2.0 for x in CREDIT_BY_SECTOR.values())
    return (v[0], v[-1]) if v else None


def _desk_oneway_bp() -> list[float]:
    """IRS·국고의 **편도** bp — 데스크 규약(`round_trip_bp` 의 절반)."""
    rt = _COSTS.get("round_trip_bp") or {}
    return sorted({round(float(rt[k]) / 2.0, 3)
                   for k in ("irs", "ktb_cash", "ktb_futures") if k in rt})


def costs_block() -> dict:
    """적재물의 `costs` — 화면이 요약 띠에 그대로 세운다 [D-32 ②③].

    종전 화면은 「0.5bp · 크레딧 2bp」를 **하드코딩**했고 그 2bp 는 D-28 이
    폐기한 왕복 자리값이었다(실측의 절반). 수는 전부 `costs.yaml` 에서 온다.
    """
    desk, cr = _desk_oneway_bp(), credit_oneway_bp()
    bits = []
    if desk:
        bits.append("IRS·국고 편도 "
                    + ("~".join(f"{x:.2f}bp" for x in (desk[0], desk[-1]))
                       if desk[0] != desk[-1] else f"{desk[0]:.2f}bp"))
    if cr:
        src = f" — {CREDIT_SOURCE}" if CREDIT_SOURCE else ""
        bits.append(f"크레딧 편도 {cr[0]:.2f}~{cr[1]:.2f}bp{src}")
    unval = None
    if CREDIT_UNVALIDATED:
        from app.creditmatrix import BOND_TYPES     # 이름 사상은 **거기**가 정본
        names = "·".join(BOND_TYPES.get(s, s) for s in CREDIT_UNVALIDATED)
        n = len(CREDIT_UNVALIDATED)
        who = "이 둘의" if n == 2 else f"이 {n}개의"
        unval = _plain(f"{names} 는 실측 표본에 없어 전 유니버스 중위를 대신 "
                       f"썼어요 — {who} 비용은 미검증이에요")
    #: 열쇠가 바뀌어 `costs.yaml` 을 못 읽으면 화면의 비용 줄이 **조용히 빈다** —
    #  그게 D-32 가 잡은 결함(읽을 데가 없어 하드코딩이 남았다)이라 여기서 멈춘다.
    assert bits or not (CREDIT_BY_SECTOR or _COSTS.get("round_trip_bp")),         "costs.yaml 을 읽었는데 비용 근거 한 줄이 비었어요 — 열쇠 이름을 보세요"
    return {"basis": _plain(" · ".join(bits)) or None, "unvalidated": unval}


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
    #: ★크레딧 비용의 **출처**와 **미검증 섹터**를 화면이 글자로 적는다
    #  [OWNER 2026-12-08]. 종전에는 「편도 1.0bp 자리값」이 조용히 들어가 있었다.
    rng = credit_oneway_bp()
    if CREDIT_SOURCE and rng:
        bits.append(f"거래비용은 섹터마다 편도 {rng[0]:.2f}~{rng[1]:.2f}bp 예요 — "
                    f"{CREDIT_SOURCE}")
    if CREDIT_UNVALIDATED:
        from app.creditmatrix import BOND_TYPES     # 이름 사상은 **거기**가 정본
        names = ", ".join(BOND_TYPES.get(s, s) for s in CREDIT_UNVALIDATED)
        bits.append(f"다만 {names} 는 그 실측 표본에 없어서 전 유니버스 중위를 "
                    f"대신 썼어요 — 이 둘의 비용은 **미검증**이에요")
    bits.append(f"최소 보유는 {RV_HOLD_MONTHS}개월이고, 제약이 깨지면 기다리지 "
                f"않고 바꿔요")
    #: ★뒷문장을 걷었다 [고침 2026-12-08] — D-25 에서 보유표가 실제 티켓이
    #  되고 백테스트가 그 표를 값매기므로, 일별 계열에 IRS 다리가 **없다**.
    #  관문의 「RV 에 IRS 레그 없음」 줄이 그걸 매번 잰다.
    bits.append("IRS 헤지 다리는 이 북에 없어요 — 현금은 채권 명목만 쓰고, "
                "일별 손익도 그 현물 북을 값매긴 거예요")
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
    # ★오버레이 위험 몫이다 [D-23]. RV 는 비중이 없으므로 **0 으로 싣는다** —
    #  열을 빼면 계약(세 열쇠)이 깨지고, 1.0 을 적으면 기둥을 RV 가 다 먹는다.
    OVL = bp.OVERLAY_KEYS
    rows: dict[str, list[float]] = {k: [] for k in KEYS}
    rows["rv"] = [0.0] * (len(months) + 2)
    tot0 = sum(assigned[k][-1] for k in OVL) or 1.0
    for k in OVL:
        rows[k].append(round(assigned[k][-1] / tot0, 4))
    for m in months:
        i = last_of[m]
        tot = sum(w[k][i] for k in OVL) or 1.0
        for k in OVL:
            rows[k].append(round(w[k][i] / tot, 4))
    totl = sum(w[k][-1] for k in OVL) or 1.0
    for k in OVL:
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

    bdv = book_dv01(r, last, sc)
    rvp = rv_parts(dates, contrib_daily(r, sc, "rv"))
    combined = {
        "asof": dates[last],
        "cost": cost,
        # ── v2 [D-23] — RV 캐리 북 · 오버레이 · 북 델타 · 패널마다 한 줄 ──
        "rvBook": rv_book_contract(),
        "overlay": {"net": bdv["overlay"], "limit": bdv["overlayLimit"],
                    "mrNet": bdv["mrNet"], "room": bdv["room"]},
        "bookDv01": {"rv": bdv["rv"], "overlay": bdv["overlay"],
                     "total": bdv["total"], "limit": bdv["limit"]},
        # ★비용 근거 한 줄 + 미검증 섹터 — 전부 `costs.yaml` 에서 온다 [D-32 ②③].
        "costs": costs_block(),
        "decisionLines": {
            "allocation": line_allocation(r, last),
            "limits": line_limits(bdv),
            # ★줄은 적재물이 찍는 그 수를 쓴다 [고침 2026-12-08] — 날 값을
            #  넘기면 줄이 「75분위」, `marketVol.statePct` 가 74.5 가 된다.
            "marketVol": line_market_vol(r["mult"][last],
                                         round(vol["aligned"][last]["state"] or 0.0, 1),
                                         vol["aligned"][last]["regime"]),
            "pnl": line_pnl(contrib, book_cost, m["annPnl"], rvp, n),
        },
        "kpi": {
            "calmar": m["calmar"], "annualPnl": m["annPnl"],
            "maxDrawdown": m["maxDrawdown"], "recoveryDays": m["recoveryDays"],
            "costShare": round(tot_cost / gross, 4) if gross > 0 else 0.0,
            "riskMult": round(r["mult"][last], 4),
        },
        # ★배분은 **오버레이만**이다 [D-23] — RV 는 비중이 아니라 고정 100% 다.
        #  RV 행을 끼우면 도넛이 「RV 를 줄였다」로 읽힌다.
        "allocation": {
            "rows": [
                {"strategy": k,
                 "assigned": round(r["assigned"][k][last], 4),
                 "redistribution": round(r["w"][k][last] - r["assigned"][k][last], 4),
                 "final": round(r["w"][k][last], 4)}
                for k in bp.OVERLAY_KEYS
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
            # ★§2 — 선 셋이 **기여 계열**이다. 셋의 합 − 북 비용 = 결합 선.
            "byStrategy": {
                k: thin(dates, cum_and_dd(contrib_daily(r, sc, k))[0])[1][0]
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
            # ★§2 — 성과 표도 **기여 계열**을 읽는다(슬리브 고유 크기가 아니다).
            _perf_row(k, LABEL[k], metrics(contrib_daily(runs[cost], sc, k)))
            for k in KEYS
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
    left = 1.0 - sum(r["w"][k][i] for k in bp.OVERLAY_KEYS)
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


def book_dv01(r: dict, i: int, sc: dict) -> dict:
    """북 델타 한 벌 — **RV + 오버레이** [D-23]. 한 곳에서만 센다."""
    w = {k: r["w"][k][i] for k in KEYS}
    mom = dv01_of(w, "momentum", r["mult"][i], sc)
    mr = 0.0                                    # MR 은 순0 (다리 한도로 따로 본다)
    rv = rv_dv01()
    recv, pay = bp.momentum_room(mr, limit=bp.OVERLAY_DV01_LIMIT)
    return {"rv": round(rv, 0), "overlay": round(mom + mr, 0),
            "total": round(rv + mom + mr, 0), "limit": bp.BOOK_DV01_LIMIT,
            "mrNet": round(mr, 0), "momentum": round(mom, 0),
            "overlayLimit": bp.OVERLAY_DV01_LIMIT,
            "room": {"receive": round(recv, 0), "pay": round(pay, 0)}}


def limit_rows(r: dict, i: int, sc: dict) -> list[dict]:
    b = book_dv01(r, i, sc)
    rows = [
        {"key": "book", "label": "북 델타", "value": b["total"],
         "limit": bp.BOOK_DV01_LIMIT, "signed": True,
         "breach": abs(b["total"]) > bp.BOOK_DV01_LIMIT, "unit": "krwPerBp"},
        # ★한도는 오버레이에 걸린다 — RV 는 이 방을 안 먹는다 [D-23].
        {"key": "overlay", "label": "오버레이 순", "value": b["overlay"],
         "limit": bp.OVERLAY_DV01_LIMIT, "signed": True,
         "breach": abs(b["overlay"]) > bp.OVERLAY_DV01_LIMIT, "unit": "krwPerBp"},
        {"key": "rv", "label": "RV(고정)", "value": b["rv"],
         "limit": bp.RV_TARGET_DV01, "signed": True, "breach": False,
         "unit": "krwPerBp"},
        {"key": "momentum", "label": LABEL["momentum"], "value": b["momentum"],
         "limit": bp.OVERLAY_DV01_LIMIT, "signed": True,
         "breach": abs(b["momentum"]) > bp.OVERLAY_DV01_LIMIT, "unit": "krwPerBp"},
    ]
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
    # ★§2 — **기여 계열 하나**가 이 탭의 모든 손익이다(KPI·그림·낙폭·성과).
    sd = contrib_daily(r, sc, key)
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
            # ★§2 — 기여와 연손익은 **같은 수**다(계열이 하나이므로).
            "contribution": round(contributions(r, dates, sc)[key], 2),
            "calmar": m["calmar"], "annualPnl": m["annPnl"],
            "maxDrawdown": m["maxDrawdown"], "recoveryDays": m["recoveryDays"],
        },
        "pnl": {"dates": d_thin, "cum": cum_t},
        # 패널 머리말 한 줄 — 자료에서 날마다 계산한다(코드에 틀만).
        "decisionLines": {},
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
        # P5 — 최근 3개월 체결. 전략마다 아래에서 채운다(없으면 빈 목록).
        "trades_3m": [],
    }
    dv = dv01_of({k: r["w"][k][last] for k in KEYS}, key, r["mult"][last], sc)

    if key == "rv":
        holds, waiting, why = RV_HOLD, RV_WAIT, RV_WHY
        cash = rv_cash()
        dv = rv_dv01()                             # 실보유(장수로 재단) — A2/A3
        out["limits"] = [
            # ★RV 는 한도가 아니라 **목표**다 — 상시 캐리 북이라 깎이지 않는다.
            {"key": "rv", "label": "RV DV01(고정)", "value": round(dv, 0),
             "limit": bp.RV_TARGET_DV01, "signed": True, "breach": False,
             "unit": "krwPerBp"},
            {"key": "cash", "label": "현금", "value": round(cash, 0),
             "limit": bp.CASH_LIMIT, "signed": False,
             "breach": cash > bp.CASH_LIMIT, "unit": "krw"},
        ]
        out["rvParts"] = rv_parts(dates, sd)
        # ★비용 근거 — 화면이 하드코딩했던 「크레딧 2bp」를 적재물이 대신한다 [D-32].
        out["costs"] = costs_block()
        # ★장수·체결수익률·비용은 캐시에 **없다**(장수는 마지막 날만 재단된다) → None
        rv3 = [{**t, "lots": None, "fillYield": None}
               for t in (RV_FLAGS.get("tradesAll") or [])]
        out["trades_3m"] = trades_3m(rv3, dates[last])
        out["decisionLines"]["rvHoldings"] = line_rv_holdings(dates[last])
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
            # ★현재 보유가 **언제 정해졌나** + 아직 안 끝난 달의 **잠정** 선택
            #  [OWNER 2026-12-08]. 둘을 한 표에 섞지 않는다 — 하나는 쥔 것이고
            #  하나는 미리보기다(월말에 확정된다).
            "asof": RV_DECISION_DATE,
            "avgDuration": RV_FLAGS.get("avgDuration"),
            "maxShare": (round(max(h["lots"] for h in holds)
                               / sum(h["lots"] for h in holds), 4)
                         if holds else None),
            "shortfall": RV_FLAGS.get("shortfall"),
            "provisional": RV_FLAGS.get("provisional"),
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
        out["decisionLines"]["mrHoldings"] = line_mr_holdings()
        # ★mrplan 캐시는 **지금 한 장면**이다(z·밴드·asof) — 체결 역사가 없다.
        #  지어내지 않고 빈 목록과 까닥을 싣는다.
        out["trades_3m"] = []
        out["trades_3m_note"] = _plain(
            "MR 체결 역사가 캐시에 없어요 — mrplan 캐시는 계열마다 지금의 z와 "
            "밴드만 담은 한 장면이에요. MR 내부는 읽기만 해서 비워 뒀어요.")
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
        # ★나머지의 순 = **MR 순**(≈0)뿐이다 [D-23] — RV 는 오버레이 방을
        #  안 먹는다(제 한도가 따로 있다). 옛 판은 RV 실보유를 여기 넣어서
        #  모멘텀의 리시브 방이 RV 만큼 좁아져 있었다.
        others = 0.0
        recv, pay = bp.momentum_room(others, limit=bp.OVERLAY_DV01_LIMIT)
        out["limits"] = [
            {"key": "net", "label": "오버레이 순 DV01", "value": round(dv, 0),
             "limit": bp.OVERLAY_DV01_LIMIT, "signed": True,
             "breach": abs(dv) > bp.OVERLAY_DV01_LIMIT, "unit": "krwPerBp"},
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
        out["decisionLines"]["momHoldings"] = line_mom_holdings(legs, dates[last])
        out["trades_3m"] = trades_3m(mom_trades(dates[last]), dates[last])
        if why:
            out["momentum"]["note"] = why
    out["trades_3m_count"] = len(out["trades_3m"])
    # ★패널 셋의 「왜 이것인가」 — `out` 이 이미 담은 수만 읽는다(다시 세지 않는다).
    #  낙폭 키는 화면마다 다르다: RV 는 `rvDrawdown`, 오버레이 둘은 `overlayDrawdown`.
    dd_when = next((e["date"] for e in reversed(r["events"])
                    if e.get("strategy") == key and e["kind"] == "ddCut"), None)
    out["decisionLines"]["limits"] = _plain(line_strategy_limits(out["limits"]))
    out["decisionLines"]["rvDrawdown" if key == "rv" else "overlayDrawdown"] = _plain(
        line_strategy_drawdown(dd_t[-1] if dd_t else 0.0, ds, cut_now, dd_when))
    out["decisionLines"]["pnl"] = _plain(
        line_strategy_pnl(key, cum[-1] if cum else 0.0, m["annPnl"],
                          m["calmar"], dates[0]))
    tr = line_strategy_trades(key, out["trades"])
    if tr:
        out["decisionLines"]["trades"] = _plain(tr)
    return out


# ══════════════════════════════════════════════════════════════════════
# 전략마다 **최근 3개월 체결** (P5) — 자료가 있는 칸만 싣는다
# ══════════════════════════════════════════════════════════════════════
def _three_months_before(asof: str) -> str:
    y, m, d = (int(x) for x in asof.split("-"))
    m -= 3
    if m <= 0:
        y, m = y - 1, m + 12
    return f"{y:04d}-{m:02d}-{min(d, 28):02d}"


def trades_3m(rows: list, asof: str) -> list:
    """as-of −3개월 · **최신이 먼저**. 빈 칸은 `None` 이고 0 을 적지 않는다."""
    lo = _three_months_before(asof)
    return sorted([t for t in rows if str(t.get("date") or "") >= lo],
                  key=lambda t: t["date"], reverse=True)


def mom_trades(limit_from: str) -> list:
    """Momentum 체결 — 원장(`sleeve_daily_ledger.json`) 줄 사이의 다리 DV01 변화.

    ★DV01 은 **원장 제 척도**(슬리브 고유 7만/bp 급)다. 북 척도로 옮기려면
     마지막 날의 배율을 과거에 소급해야 하는데 그것은 지어내는 것이라 안 한다 —
     `dv01Unit: "ledger"` 로 적어 화면이 무엇인지 알게 한다.
    ★체결 금리는 원장에 **없다** → `fillRate: None`.
    """
    try:
        with open(LEDGER_JSON, encoding="utf-8") as fh:
            rows = json.load(fh).get("rows") or []
    except Exception:
        return []
    out: list = []
    for a, b in zip(rows, rows[1:]):
        for tn, lb in (b.get("legs") or {}).items():
            la = (a.get("legs") or {}).get(tn) or {}
            f, t = la.get("dv01"), lb.get("dv01")
            if f is None or t is None or abs(float(t) - float(f)) < 1.0:
                continue
            f, t = float(f), float(t)
            sign_a = (la.get("side") or 0), (lb.get("side") or 0)
            flip = sign_a[0] and sign_a[1] and sign_a[0] != sign_a[1]
            out.append({
                "date": str(b.get("date")), "tenor": tn,
                "side": ("리시브" if (lb.get("side") or 0) >= 0 else "페이"),
                "deltaDv01": {"from": round(f, 0), "to": round(t, 0)},
                "dv01Unit": "ledger", "fillRate": None, "cost": None,
                "reason": ("방향 전환" if flip else "크기 조정"),
            })
    return out

# ══════════════════════════════════════════════════════════════════════
# RV 손익 두 조각 · 패널마다 결정 한 줄
# ══════════════════════════════════════════════════════════════════════
def rv_parts(dates: list[str], sd: list[float]) -> dict:
    """RV 손익을 **순캐리 / 금리 변동 / 스프레드 변동** 셋으로 가른다 [P1b].

    무헤지 계열은 세 조각을 제가 만들면서 세어 뒀으므로 여기서는 **그것을 쌓기만**
    한다(두 곳에서 세지 않는다). 롤다운은 순캐리에 섞여 있다 — 버킷이 테너
    꼬리표라 같은 채권이 짧아지는 커브가 없다.

    무헤지 계열이 없는 세션은 옛 두 조각(스프레드 캐리 / 헤지 후 잔여)으로
    떨어지고, `method` 가 어느 쪽인지 적는다.
    """
    if RV_UNHEDGED:
        byd = {d: i for i, d in enumerate(RV_UNHEDGED["dates"])}
        a = b = c = 0.0
        ca, ra, sa = [], [], []
        for d in dates:
            i = byd.get(d)
            if i is not None:
                a += RV_UNHEDGED["carry"][i]
                b += RV_UNHEDGED["rate"][i]
                c += RV_UNHEDGED["spread"][i]
            ca.append(round(a, 2))
            ra.append(round(b, 2))
            sa.append(round(c, 2))
        return {"dates": dates, "method": "unhedgedCash",
                "carry": ca, "rate": ra, "spread": sa, "roll": [],
                "labels": {"carry": "순캐리", "rate": "금리 변동",
                           "spread": "스프레드 변동"},
                "note": _plain(
                    "순캐리는 명목 x (채권수익률 - 콜금리) / 365 이고, 금리 변동은 "
                    "-DV01 x 같은 만기 IRS 변화, 스프레드 변동은 -DV01 x (채권수익률 "
                    "- 그 IRS) 변화예요. IRS 헤지는 이 손익 경로에 없어요. 롤다운은 "
                    "따로 가를 커브가 없어서 순캐리에 섞여 있어요.")}
    rate_by_date = RV_FLAGS.get("carryPerKrwDay") or {}
    cash = rv_cash()
    carry_c, rate_c = [], []
    a = b = 0.0
    for i, d in enumerate(dates):
        c = float(rate_by_date.get(d, 0.0)) * cash
        a += c
        b += sd[i] - c
        carry_c.append(round(a, 2))
        rate_c.append(round(b, 2))
    return {"dates": dates, "method": "hedgedResidual",
            "carry": carry_c, "rate": rate_c, "roll": [], "spread": [],
            "labels": {"carry": "스프레드 캐리", "rate": "헤지 후 잔여"},
            "note": _plain("스프레드 캐리는 캐시의 실측 캐리 수익률 x 투자 원금이고, "
                           "헤지 후 잔여는 나머지(금리·스프레드 평가손익)예요. 롤과 "
                           "스프레드를 따로 가를 자료가 없어서 그 둘은 비워 뒀어요.")}

def rv_book_contract() -> dict:
    """계약의 `RvBook` — 늘 10장. 화면은 이것을 「고정」으로 적는다 [D-23].

    ★두 곳에서 세지 않는다 — 꼭대기의 진단용 `rvBook` 도 이 함수를 쓴다.
    """
    lots = sum(h["lots"] for h in RV_HOLD)
    u = RV_UNHEDGED
    return {"lots": lots, "notional": round(rv_cash(), 0),
            "dv01": round(rv_dv01(), 0),
            "durationY": RV_FLAGS.get("avgDuration"), "fixed": True,
            # ★릴리스 점검이 읽는 증거 — 이 북의 손익에 IRS 헤지가 없다.
            #
            #  이름은 **보유표**가 정한다 [2026-12-08]. 종전에는 「무헤지 재구성이
            #  섰나」로 정해서, 재구성이 자료 때문에 실패하면 **헤지판이라고
            #  적었다** — 실제로는 IRS 다리가 한 줄도 없는 북인데.
            "pnlMethod": ("unhedgedCash" if not RV_HAS_SWAP else "hedgedCash"),
            "hedged": bool(RV_HAS_SWAP),
            "fundingSeries": (u.get("fundingSeries") if u else None),
            "corrNegDKtb3y": (u.get("corrNegDKtb3y") if u else None),
            "avgYieldPct": (u.get("avgYieldPct") if u else None),
            "avgFundingPct": (u.get("avgFundingPct") if u else None),
            # ★현재 보유는 **마지막으로 끝난 결정**의 것이고, 아직 안 끝난 달의
            #  선택은 `provisional` 로 따로 간다 [OWNER 2026-12-08]. 둘을 한 칸에
            #  섞으면 화면이 「확정된 북」과 「움직이는 미리보기」를 같은 무게로
            #  말한다 — 2026-12 에 나흘 동안 네 번 바뀐 그 선택이다.
            "asof": RV_DECISION_DATE,
            "shortfall": RV_FLAGS.get("shortfall"),
            "maxShare": (round(max(h["lots"] for h in RV_HOLD) / lots, 4)
                         if RV_HOLD and lots else None),
            "provisional": RV_FLAGS.get("provisional")}


def _pct(x: float) -> str:
    return f"{x * 100:.0f}%"


def _eok(x: float) -> str:
    """원 → 「+1.23억」. 결정 한 줄은 **수와 함께** 말한다."""
    return f"{x / 1e8:+.2f}억"


def _man(x: float) -> str:
    """원/bp → 「+3,000만」. 북 델타 줄이 쓰는 꼴."""
    return f"{x / 1e4:+,.0f}만"


def _md(date: str) -> str:
    return date[5:].replace("-", "-") if len(date) >= 10 else date


def line_allocation(r: dict, last: int) -> str:
    OVL = bp.OVERLAY_KEYS
    tot = sum(r["w"][k][last] for k in OVL) or 1.0
    # 반올림이 합 101% 가 되지 않게 **마지막 하나는 잔액**으로 적는다.
    sh = [round(r["w"][k][last] / tot * 100) for k in OVL]
    sh[-1] = 100 - sum(sh[:-1])
    head = " · ".join(f"{LABEL[k]} {v}%" for k, v in zip(OVL, sh))
    cut = [k for k in OVL if r["ddc"][k]["scale"][last] < 1.0]
    if cut:
        k = cut[0]
        when = next((e["date"] for e in reversed(r["events"])
                     if e.get("strategy") == k and e["kind"] == "ddCut"), None)
        other = " · ".join(LABEL[x] for x in OVL if x != k)
        why = (f"{LABEL[k]} 낙폭 감축 중({_md(when)}부터)이라 남은 예산을 {other}로"
               if when else f"{LABEL[k]} 낙폭 감축 중이라 남은 예산을 {other}로")
    else:
        left = 1.0 - sum(r["w"][k][last] for k in OVL)
        why = (f"천장에 걸려 {left * 100:.0f}%p 는 미배정"
               if left > 5e-3 else "두 신호 다 감축 없음, 위험 기여가 같아지는 몫")
    return f"오버레이 {head} — {why}"


def line_limits(b: dict) -> str:
    use = abs(b["overlay"]) / b["overlayLimit"] if b["overlayLimit"] else 0.0
    return (f"북 델타 {_man(b['total'])}/bp = RV {_man(b['rv'])} · "
            f"오버레이 {_man(b['overlay'])} — 오버레이 한도 "
            f"{b['overlayLimit'] / 1e4:,.0f}만 중 {use * 100:.0f}%")


def line_market_vol(mult: float, pct: float, regime: str) -> str:
    tail = {"high": "80분위를 넘어 절반으로 줄임",
            "low": "20분위 아래라 1.25배까지 올림"}.get(
        regime, "80분위를 넘으면 줄임")
    return f"선물 위험 {mult:.2f}배 유지 — 변동성 {pct:.0f}분위, {tail}"


def line_pnl(contrib: dict, book_cost: float, combined: float,
             parts: dict | None, bars: int) -> str:
    """★누적이 먼저, 연 환산은 괄호 안 [OWNER P2 2026-12-04].

    차트 오른끝 라벨은 **누적**을 적는데 이 줄은 연 환산을 적어서 같은 화면에
    두 수가 섰다(실측: 라벨 결합 +22.88억 ↔ 줄 +7.75억). 둘은 같은 자여야 하므로
    여기서도 누적을 머리에 세운다 — 누적 = 연 환산 ÷ (252/영업일수).
    """
    ann = bp.BARS / max(1, bars)                  # 연 환산 배수
    cum = {k: v / ann for k, v in contrib.items()}
    rv = f"RV {_eok(cum['rv'])}"
    if parts and parts["carry"]:
        # 조각은 **이미 누적**이다(날마다 쌓은 계열의 마지막 값).
        two = parts.get("method") == "unhedgedCash"
        mv = parts["rate"][-1] + (parts["spread"][-1] if parts.get("spread") else 0.0)
        rv += (f"({'순캐리' if two else '스프레드 캐리'} {_eok(parts['carry'][-1])}"
               f" · {'금리·스프레드' if two else '헤지 후 잔여'} {_eok(mv)})")
    return (f"누적 {_eok(combined / ann)} (연 {_eok(combined)}) = {rv} + "
            f"MR {_eok(cum['mr'])} + Momentum {_eok(cum['momentum'])} − 비용 "
            f"{abs(book_cost / ann) / 1e8:.2f}억")

def line_rv_holdings(asof: str) -> str:
    lots = sum(h["lots"] for h in RV_HOLD)
    trades = RV_FLAGS.get("trades") or []
    today = [t for t in trades if t["date"] == asof]
    if today:
        return (f"우량 회사채 {lots}장 보유 · 오늘 {today[0]['kind']} {len(today)}건 — "
                f"월 재선정이 더 싼 칸으로 옮김")
    #: ★교체가 없는 **참된 까닭**을 적는다 [고침 2026-12-08]. 종전에는 「더 싼
    #  후보와의 차이가 왕복 2bp 를 못 넘음」이라 적었는데, 이 규칙은 후보와의
    #  차이를 그렇게 재지 않는다 — **최소 보유 기간**(`rvbook.HOLD_MONTHS`)
    #  안이면 들고 가고, 기간이 차거나 제약이 깨질 때만 다시 고른다. 화면이
    #  없는 규칙을 설명하고 있었다.
    since = RV_FLAGS.get("heldSince")
    when = f"{since}부터 들고 있어요 · " if since else ""
    return (f"우량 회사채 {lots}장 보유 · 오늘 교체 없음 — {when}"
            f"최소 보유 {RV_HOLD_MONTHS}개월 안이라 들고 가요"
            f"(제약이 깨지면 기다리지 않아요)")


def line_mr_holdings() -> str:
    held = [b["series"] for b in MR_BARS if b["state"] == "held"]
    wait = sum(1 for b in MR_BARS if b["state"] == "waiting")
    if not MR_BARS:
        return "계열 상태 자료가 없어요 — 25계열 캐시를 못 읽었어요"
    names = " · ".join(held[:3]) if held else "없음"
    return (f"{len(held)}개 계열 밴드 밖({names}) · 대기 {wait} — "
            f"z가 ±2를 넘은 계열만 진입")


def line_mom_holdings(legs: list[dict], asof: str) -> str:
    if not legs:
        return "원장에서 3Y/10Y 다리를 못 읽었어요"
    pos = " · ".join(f"{l['tenor']} {'리시브' if l['dv01'] >= 0 else '페이'}"
                     for l in legs)
    # 금일 주문 — 원장 **마지막 두 줄**의 다리 DV01 이 같으면 주문이 없다.
    order = "금일 주문 없음"
    try:
        with open(LEDGER_JSON, encoding="utf-8") as fh:
            rows = (json.load(fh).get("rows") or [])
        if len(rows) >= 2:
            a, b = (rows[-2].get("legs") or {}), (rows[-1].get("legs") or {})
            same = all(abs(float((a.get(t) or {}).get("dv01") or 0.0)
                           - float((b.get(t) or {}).get("dv01") or 0.0)) < 1.0
                       for t in ("3Y", "10Y"))
            order = "금일 주문 없음" if same else "금일 주문 있음"
    except (OSError, ValueError):
        pass
    days = [l["entryDate"] for l in legs if l.get("entryDate")]
    held = (f"{max(days)}부터 유지" if days else "진입일은 원장 밖")
    return f"지금 포지션 {pos} 유지 · {order} · 목표와 차이 없음 · {held}"


# ── 전략 화면의 남은 패널 셋 — 한도 · 낙폭 · 손익 [D-32 결정 ①] ───────────────
#
# 계약(`types.ts::DecisionLines`)에 키는 처음부터 있었는데 끝점이 보유 한 줄만
# 채웠다. 셋 다 **전략마다 글을 따로 쓰지 않는다** — 같은 적재물 조각(`limits`
# 줄 · `drawdown` 패널 · 기여 계열)을 읽으므로 한 함수가 세 화면을 댄다.


def line_strategy_limits(rows: list[dict]) -> str:
    """한도 패널 — 적재물의 `limits` 행을 그대로 읽는다(수를 다시 세지 않는다)."""
    if not rows:
        return "한도 자료가 없어요"
    bits = []
    for r in rows:
        if r["unit"] == "krwPerBp":
            v = f"{_man(r['value'])}/bp"
        elif r["unit"] == "krw":
            v = f"{r['value'] / 1e8:,.0f}억"
        else:
            v = f"{r['value']:.2f}배"
        use = abs(r["value"]) / r["limit"] * 100 if r["limit"] else 0.0
        bits.append(f"{r['label']} {v}({use:.0f}% 사용)")
    bad = [r["label"] for r in rows if r["breach"]]
    #: ★100% 를 넘었는데 `breach` 가 거짓인 행은 **한도가 아니라 목표**다
    #  (D-23: RV 는 상시 캐리 북이라 깎이지 않아서 `breach` 를 안 켠다). 그 행에
    #  「104% 사용」과 「넘긴 칸 없음」이 같이 서면 화면이 틀린 것처럼 읽힌다
    #  — 까닭을 적는다. 행이 스스로 말해 주므로 새 설정이 필요 없다.
    goal = [r["label"] for r in rows
            if r["limit"] and abs(r["value"]) > r["limit"] and not r["breach"]]
    if bad:
        tail = f"{' · '.join(bad)} 가 한도를 넘었어요"
    elif goal:
        tail = f"{' · '.join(goal)} 행은 한도가 아니라 목표라 넘어도 깎이지 않아요"
    else:
        tail = "한도를 넘긴 칸이 없어요"
    return " · ".join(bits) + " — " + tail


def line_strategy_drawdown(dd_last: float, ds: float, cut: bool,
                           when: str | None) -> str:
    """낙폭 패널 — 지금 낙폭 · 문턱까지의 거리 · 감축이 **언제부터**인가."""
    head = (f"지금 낙폭 {dd_last / 1e8:.2f}억 · 점선 문턱 "
            f"{ds / 1e8:.2f}억")
    if cut:
        since = f"{when}부터 " if when else ""
        return f"{head} — {since}이 신호의 예산이 절반이에요"
    return f"{head} — 예산 감축은 걸려 있지 않아요"


def line_strategy_pnl(key: str, cum_last: float, ann: float,
                      calmar: float | None, first: str) -> str:
    """손익 패널 — ★누적이 먼저, 연 환산은 괄호 안(`line_pnl` 과 같은 규칙)."""
    cal = f" · Calmar {calmar:.2f}" if calmar is not None else ""
    return (f"{LABEL[key]} 누적 {_eok(cum_last)} (연 {_eok(ann)}){cal} — "
            f"{first}부터 북 척도로 센 기여고, 이 신호 자신의 거래비용은 "
            f"이미 빠진 수예요")


def line_strategy_trades(key: str, rows: list[dict]) -> str | None:
    """「최근 거래」(예산만이면 「예산 변경 이력」) 패널 — 몇 줄인가 · 가장 최근은
    무엇이었나 · 그 줄이 **무슨 기록인가**.

    ★`rows` 는 **날짜순이 아니다** — 전략 체결 뒤에 북 층 사건을 이어 붙인다.
     `rows[-1]` 을 「가장 최근」이라 읽으면 틀린다(실측 2026-12-08: RV 의 마지막
     줄이 2026-03-23 인데 그 위에 2026-09-30 이 있다). 그래서 날짜로 집는다.
    """
    if not rows:
        return None                     # 줄이 없으면 화면이 패널을 아예 안 띄운다
    last = max(rows, key=lambda r: r["date"])
    fills = [r for r in rows if r.get("kind")]
    head = (f"{len(rows)}건 중 체결 {len(fills)}건 · 예산 변경 "
            f"{len(rows) - len(fills)}건" if fills
            else f"예산 변경 {len(rows)}건")
    what = (f"{last['instrument']} {last['kind']}" if last.get("kind")
            else last["reason"])
    tail = (f"교체는 월 결정일에만 생기고, 최소 보유 {RV_HOLD_MONTHS}개월 안이면 "
            f"그대로 들고 가요" if key == "rv"
            else "북 층이 이 신호의 예산을 바꾼 기록이라 체결 수량이 없어요")
    return f"{head} · 가장 최근은 {last['date']} {what} — {tail}"


def main() -> None:
    global MR_BARS, MR_UNIT_LEGS, MR_WHY, RV_HOLD, RV_WAIT, RV_WHY, RV_FLAGS
    MR_BARS, MR_UNIT_LEGS, MR_WHY = load_mr_series()
    dates, daily, meta = load_daily()
    vol = load_vol(dates)
    sc = book_scale(daily, vol.get("sigmaBp") or MARKET_SIGMA_BP)
    # ★RV 를 **먼저** 읽는다 [D-23] — 늘 10장이라 예산을 안 받고, 거꾸로
    #  파이프라인이 RV 실보유 DV01 을 손익 척도로 쓴다(`rv_scale`).
    RV_HOLD, RV_WAIT, RV_WHY, RV_FLAGS = load_rv_holdings()
    # ★P1b — RV 손익은 **무헤지 현금 북**의 것이다. 버킷 수익률에서 직접 세고,
    #  못 세면 헤지판 계열을 그대로 둔다(지어내지 않는다).
    global RV_UNHEDGED
    RV_UNHEDGED = rv_unhedged(dates, RV_HOLD)
    # ★2026-12-08: 이 계열로 `daily["rv"]` 를 **덮지 않는다.**
    #
    #  종전에는 백테스트의 RV 가 「단위 DV01 + IRS 헤지」 추상이어서, 북 층이
    #  그것을 무헤지 현물로 **다시 세워** 덮었다(D-17/P1b). 지금은 백테스트가
    #  값매긴 것이 **이미 그 현물 북**이다(실제 장수·명목, IRS 다리 없음) —
    #  여기서 또 덮으면 **같은 북을 두 모형으로** 세우고, 어느 쪽이 쓰였는지는
    #  「계열이 있느냐」라는 자료 사정이 정한다(2026-12-08 실측: 은행채 2.5Y 가
    #  들어오자 조용히 엔진판으로 떨어졌다). 한 북에 한 모형이다.
    #
    #  이 계열은 **쪼갬과 보조 수치**(순캐리/금리/스프레드 · 평균수익률 ·
    #  조달금리 · 국고3Y 상관)로만 쓴다 — 그 셋은 화면이 읽는다.
    runs = {c: run_pipeline(dates, daily, vol, c, sc, meta) for c in COSTS}
    payload = {
        "generated": dt.date.today().isoformat(),
        "asof": dates[-1],
        # ★N7 — 지표와 그림이 **같은 구간**을 본다. 여기 적어 화면이 말할 수 있게 한다.
        "period": {"from": dates[0], "to": dates[-1], "bars": len(dates),
                   "note": (f"모든 지표와 그림이 {dates[0]} ~ {dates[-1]} "
                            f"{len(dates)}영업일 전 구간이에요.")},
        "rvBook": {**rv_book_contract(),
                   "creditNotional": RV_FLAGS.get("creditNotional"),
                   "lotKrw": LOT_KRW, "cash": round(rv_cash(), 0),
                   "targetDv01": bp.RV_TARGET_DV01,
                   "onTarget": RV_FLAGS.get("onTarget"),
                   "avgDuration": RV_FLAGS.get("avgDuration"),
                   "replacements": RV_FLAGS.get("replacements"),
                   # 별표 금지 — 화면이 이 글자를 그대로 세운다(guards/book-payload-copy).
                   "note": _plain("상시 캐리 북이에요 — 현금 1,000억을 100억 10장으로 "
                            "늘 다 쓰고, 배분기·낙폭·변동성 타깃이 줄이지 않아요"
                            "(D-23). 손익도 **무헤지 현금 북**의 것이에요 — "
                            "버킷 수익률과 콜금리에서 직접 셌고 IRS 헤지가 "
                            "경로에 없어요(D-17).")},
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
