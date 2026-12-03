# -*- coding: utf-8 -*-
"""RV·모멘텀 슬리브를 **Rateslab 엔진**으로 가격한다 (2026-12-03).

`pf0/engine.pnl()` 은 한 줄 근사였다(`−DV01×dy + carry − cost`, `engine.py:59`).
이 모듈이 그 자리를 **데스크가 쓰는 그 엔진**으로 바꾼다 —
`cashbond.book_recon`(현금채권)과 `backtest.book_recon`(IRS). 둘은
`app/main.py::_mr_real_accounting` 이 MR 에 쓰는 **바로 그 함수**이고, 이 파일은
그 선례를 그대로 따른다:

  · 거래마다 따로 가격하고 **날짜로** 일별 행을 얹는다
  · 달력이 어긋나는 날은 **다음 봉으로 이월**한다(버리지 않는다)
  · 명목→액면은 **그 거래의 진입일 커브**에서 다시 잰다
  · **한 건이라도 못 재면 그 다리는 전부 안 바꾼다** — 연구 계산값으로 남는다
    (`BlockedLeg` 로 올리고 부르는 쪽이 `engineNote` 를 적는다)

★**엔진 함수는 한 글자도 안 건드린다.** 읽고 부르기만 한다.

## 이음매는 **전략이 실제로 치는 날**에만 둔다

주간 재배분은 **일별 손익 계열의 되가중**이지 북의 재매매가 아니다 — 손익은
명목에 선형이라 계열을 배수하는 것이 정확하고, 재배분의 회전 비용은
`allocate.py` 가 따로 세는 별개 항이다. 그래서 엔진이 보는 이음매는 RV 는
**월초 리밸런스**, 모멘텀은 **부호가 뒤집히는 날**뿐이다.

크기만 바뀌는 날은 **이음매가 아니다**. 모멘텀의 변동성 타깃팅은 날마다 명목을
흔들지만(실측 744봉 중 2,378일 변화) 그것은 되가중이지 왕복이 아니다 — 위
문단의 그 근거가 슬리브 **안**에서도 그대로 산다. 그래서 세그먼트 안에서는
**그날의 DV01 비율로 배수한다**(MTM 은 명목에 선형이므로 정확하다).

⚠이음매마다 **개시(startup) 하룻밤**이 붙는다 — 원화 CD-IRS 는 현물개시라 첫
 밤에 이자가 안 붙는다(`backtest.py:456-466`). 세그먼트를 날마다 끊으면 그
 artifact 가 손익을 삼킨다: **실측 1일 세그먼트 개시 −17,411원 vs 744일 단일
 −2,516원**(3Y 10억). 이음매를 전략의 매매일에만 두는 까닭이 이것이다.

⚠**엔진에는 거래비용 고리가 없다** — `backtest.py` 에 비용 항이 아예 없다(그
 파일의 "cost" 는 범프 예산 카운터뿐이다). 그래서 비용은 `pf0/engine.pnl` 의
 비용 칸(`costs.yaml` 왕복 bp)에 그대로 남고 배수도 거기서 탄다. 지어낸 비용
 고리를 엔진에 넣지 않는다 — 화면이 `assumptions` 로 적는다.

⚠**엔진이 돌려준 dict 는 캐시의 그 객체다**(실측 `r2 is r` → True). 행을 훑어
 고치는 쪽이 캐시를 고치게 되므로 이 파일은 행을 **안 고친다** — 읽어서 더하기만
 한다. 새 dict 가 필요하면 복사한다.
"""
from __future__ import annotations

import datetime as dt

import pandas as pd

from app import backtest as bt
from app import cashbond as cb
from app import creditmatrix as cm
from app import funding as fd
from app.curves import TENOR_T
from app.dataset import load_dataset_merged
from app.dv01 import pv01

#: 엔진 블록이 비용을 안 세므로(머리의 그 절) 비용만 이 근사에서 가져온다.
from . import engine as approx


class BlockedLeg(Exception):
    """이 다리를 엔진으로 못 쟀다 — 부르는 쪽이 연구 계산값으로 되돌린다."""


#: 화면에 그대로 나가는 문구 [지시 2026-12-03 — 봉쇄 규약].
ENGINE_NOTE = "엔진 미지원 상품 — 연구 계산값"

_ds = None
_m = None


def dataset():
    global _ds
    if _ds is None:
        _ds = load_dataset_merged()
    return _ds


def matrix():
    global _m
    if _m is None:
        _m = cm.load()
    return _m


def spec() -> fd.FundingSpec:
    """조달 기준 — **화면 기본값**이다(MR 회계가 쓰는 그 값, `main._mr_plan_leg`)."""
    return fd.FundingSpec(basis=fd.DEFAULT_BASIS,
                          spread_bp=fd.DEFAULT_SPREAD_BP).validated()


# ── 세그먼트 ───────────────────────────────────────────────────────────────


def runs(members: dict[str, tuple]) -> list[tuple[str, str, tuple]]:
    """날짜→보유집합 에서 **집합이 안 바뀌는 구간**을 뽑는다.

    돌려주는 것은 `(진입일, 청산일, 집합)` 이고 **청산일 == 다음 구간의 진입일**
    이다(맞붙인다). 맞붙이면 겹침도 빠짐도 없다: 앞 구간의 마지막 행이 그날의
    시장 이동을 다 싣고, 뒤 구간의 진입 행은 **개시뿐**이라 돈이 두 번 안 선다
    (실측 — 1일 세그먼트의 진입 행은 `valuation=0 · startup` 만이다).

    마지막 구간의 청산일은 자료의 마지막 날이다 — `_mr_real_accounting` 이
    미청산 다리를 「청산일 = 마지막 봉」으로 같이 돌리는 그 규율이다. 안 그러면
    그 구간의 봉이 통째로 0 이 된다.
    """
    ds = sorted(members)
    out: list[list] = []
    for d in ds:
        if not out or out[-1][2] != members[d]:
            out.append([d, d, members[d]])
        out[-1][1] = d
    # 청산일을 **다음 구간의 진입일**로 민다(맞붙이기). 마지막은 그대로 둔다.
    for a, b in zip(out, out[1:]):
        a[1] = b[0]
    return [(a, b, c) for a, b, c in out]


def stitch(day: dict[str, float], bars: list[str]) -> list[float]:
    """대사 날짜의 돈을 **봉에 얹는다** — 봉에 없는 날은 다음 봉으로 이월한다.

    `_mr_real_accounting` 의 「달력이 어긋나는 날」 규율 그대로다. 버리면 거래의
    세로합이 대사표의 합과 갈린다. 마지막 봉 뒤에 남은 돈은 **마지막 봉이 진다**
    — 한 자도 안 잃는다(그 함수의 `left` 처리).

    ⚠봉보다 **앞선** 날의 돈은 첫 봉에 안 얹는다. 그건 이 창 밖의 돈이고,
     부르는 쪽이 창을 자를 때 같이 빠져야 한다(종전 동작과 같다).
    """
    at = {d: i for i, d in enumerate(bars)}
    out = [0.0] * len(bars)
    if not bars:
        return out
    pending = 0.0
    for d in sorted(set(day) | set(bars)):
        if d < bars[0]:
            continue                       # 창 밖 — 첫 봉에 안 싣는다
        pending += day.get(d, 0.0)
        i = at.get(d)
        if i is not None:
            out[i] += pending
            pending = 0.0
    if abs(pending) > 1e-9:
        out[-1] += pending                 # 마지막 봉이 진다
    return out


def _frame(day: dict[str, tuple[float, float]], bars: list[str]) -> pd.DataFrame:
    """`(손익, 평가)` 사전 → `total`·`valuation`·`theta` 일별 표.

    `theta` = 시간이 준 몫 전부(캐리·롤다운·개시·조달·풀투파) = `total − valuation`.
    """
    tot = stitch({d: v[0] for d, v in day.items()}, bars)
    val = stitch({d: v[1] for d, v in day.items()}, bars)
    return pd.DataFrame({"total": tot, "valuation": val,
                         "theta": [a - b for a, b in zip(tot, val)]}, index=bars)


def _money(rows: list[dict]) -> dict[str, tuple[float, float]]:
    """대사 행 → 날짜별 `(그날 손익, 평가)`. `actual` 이 정본이다(엔진의 그 규칙).

    `actual is None` 은 **이월 앵커**다 — 오늘의 돈이 아니라 내일 아침 들고 갈
    리스크라서 0 도 아니고 빼먹는 것도 아니다(공란 정책).

    ★**시간이 준 몫은 `actual − valuation` 으로 낸다** — 성분을 이름으로 하나씩
     더하지 않는다. 두 엔진이 싣는 칸이 다르고(채권은 `funding`·`pullToPar`,
     스왑은 `startup`) 이름을 세는 쪽은 한 칸이 늘면 조용히 틀린다. 실측으로
     닫힌다: 채권 행 101,068+781−458−98,630 = 2,761 = `actual`.
    """
    out: dict[str, tuple[float, float]] = {}
    for r in rows:
        if r.get("actual") is None:
            continue
        a, v = float(r["actual"]), float(r.get("valuation") or 0.0)
        p = out.get(r["t"], (0.0, 0.0))
        out[r["t"]] = (p[0] + a, p[1] + v)
    return out


def _part(rows: list[dict], key: str) -> float:
    return sum(float(r.get(key) or 0.0) for r in rows if r.get("actual") is not None)


# ── 명목 → 액면 ────────────────────────────────────────────────────────────


def engine_direction(dv01: float) -> int:
    """PF0 의 `dv01_krw_per_bp` → 엔진의 `direction`. **부호가 뒤집힌다.**

    PF0 규약:  `+dv01` 은 **금리가 내릴 때** 번다(리시브) — `pf0/engine.py` 머리.
    엔진 규약: `direction=+1` → `pay_fixed=True`(`backtest.py:351`)이라
               **금리가 오를 때** 번다.

    실측으로 박았다(2026-12-03): 3Y 금리가 3.2025→3.2625(+6bp)인 2024-01-03 에
    `direction=+1` 10억이 **+1,708,631원**, `−1` 이 −1,708,631원이다.

    ⚠이 한 줄을 안 뒤집으면 두 슬리브가 **상관 −0.99** 로 나온다(그렇게 나왔다).
     부호가 뒤집힌 손익은 터지지 않고 그럴듯해서, 이 자리는 시험이 지킨다
     (`test_rateslab.py::test_engine_direction_matches_measured_sign`).
    """
    return -1 if dv01 > 0 else 1


def notional_for_dv01(on: str, tenor: str, dv01: float) -> float:
    """그 거래의 **진입일 커브**에서 ₩/bp → 액면 (`main._mr_principal_at` 과 같은 자리).

    ★「지금 커브」 하나로 창 전체를 환산하면 2023년 거래의 액면이 2026년 커브로
     매겨진다 — MR 이 그 자리에서 고친 그 결함(`_mr_pv01_at` 머리)이다.
    """
    ds = dataset()
    d = dt.date.fromisoformat(on)
    i = bt._index_on_or_before(ds.dates, d)          # noqa: SLF001 — 같은 레인
    if i < 0:
        raise BlockedLeg(f"{on} 이 IRS 달력보다 앞섭니다")
    v = float(pv01(bt._curve_at(ds, i), TENOR_T[tenor]))   # noqa: SLF001
    if not v:
        raise BlockedLeg(f"{on} {tenor} pv01 이 0 입니다")
    return abs(dv01) / (v * 1e-4)


# ── RV ────────────────────────────────────────────────────────────────────


def rv_engine(pos: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    """RV 슬리브의 **엔진 일별 손익**(비용 전) + 진단.

    한 세그먼트 = 한 달의 보유(크레딧 3칸 + IRS 헤지 ≤4) ⇒ 포지션 ≤7 로
    `MAX_POSITIONS`(12) 안이다. 채권은 민평 엔진, IRS 는 스왑 엔진으로 각자
    자기 달력 위에서 돌고(`mixedbook` 의 「엔진 단위 분리」) **날짜로** 합친다.
    """
    bars = sorted(pos["date"].unique())
    by_date = {d: g for d, g in pos.groupby("date")}
    members = {d: tuple(sorted(zip(g["instrument_key"], g["dv01_krw_per_bp"].round(6))))
               for d, g in by_date.items()}
    segs = runs(members)

    day: dict[str, tuple[float, float]] = {}
    diag = {"segments": 0, "startup": 0.0, "carry": 0.0, "rolldown": 0.0,
            "funding": 0.0, "pullToPar": 0.0, "bondRows": 0, "swapRows": 0}
    for entry, exit_, _mem in segs:
        g = by_date[entry]
        bonds, swaps = [], []
        for _i, r in g.iterrows():
            key = str(r["instrument_key"])
            dv = float(r["dv01_krw_per_bp"])
            if abs(dv) < 1e-9:
                continue
            e_d, x_d = dt.date.fromisoformat(entry), dt.date.fromisoformat(exit_)
            if key.startswith("CREDIT:"):
                _p, sector, tenor = key.split(":")
                # 액면은 어댑터가 이미 **진입일 듀레이션**에서 냈다 — 그 수를 쓴다.
                # (엔진이 자기 민평으로 다시 DV01 을 내므로 액면이 정본이다.)
                bonds.append(cb.BondPosition(
                    kind=cb.KIND_CASH, bond_type=sector, tenor=tenor,
                    direction=1, notional=abs(float(r["notional_krw"])),
                    entry=e_d, exit=x_d))
            elif key.startswith("IRS:"):
                tenor = key.split(":")[1]
                swaps.append(bt.Position(
                    series_id=tenor, direction=engine_direction(dv),
                    notional=notional_for_dv01(entry, tenor, dv),
                    entry=e_d, exit=x_d))
            else:
                raise BlockedLeg(f"RV: 엔진이 모르는 상품 {key}")
        if len(bonds) > bt.MAX_POSITIONS or len(swaps) > bt.MAX_POSITIONS:
            raise BlockedLeg(f"RV {entry}: 한 북의 포지션 한도({bt.MAX_POSITIONS})를 넘었습니다")
        try:
            if bonds:
                # `max_days=None` = **전 구간**. 회계는 반쪽 창을 총손익이라 안
                # 부른다(`main._mr_recon_rows` 의 그 조항). `with_legs=False` —
                # 돈만 필요하므로 IRS 파 커브 범프(5.55배)를 안 문다.
                rec = cb.book_recon(matrix(), dataset(), bonds, spec(),
                                    with_legs=False, max_days=None)
                if rec.get("truncated"):
                    raise BlockedLeg(f"RV {entry}: 채권 대사 창이 잘렸습니다")
                rows = rec["rows"]
                diag["bondRows"] += len(rows)
                for d, v in _money(rows).items():
                    pv = day.get(d, (0.0, 0.0))
                    day[d] = (pv[0] + v[0], pv[1] + v[1])
                for k in ("carry", "rolldown", "funding", "pullToPar"):
                    diag[k] += _part(rows, k)
            if swaps:
                # `since` 로 **부르는 쪽이 창을 정한다** — 서빙용 250일 캡을 안
                # 건다(`backtest.book_recon` 의 그 손잡이). 상수는 안 건드린다.
                rec = bt.book_recon(dataset(), swaps, with_krd=False, since=e_d)
                if rec.get("truncated"):
                    raise BlockedLeg(f"RV {entry}: 스왑 대사 창이 잘렸습니다")
                rows = rec["rows"]
                diag["swapRows"] += len(rows)
                for d, v in _money(rows).items():
                    pv = day.get(d, (0.0, 0.0))
                    day[d] = (pv[0] + v[0], pv[1] + v[1])
                for k in ("carry", "rolldown", "startup"):
                    diag[k] += _part(rows, k)
        except (cb.CashBondError, cm.CreditMatrixError, bt.BacktestError,
                KeyError, ValueError, IndexError) as exc:
            # **한 건이라도 못 재면 전부 안 바꾼다** — 조용히 근사로 떨어지는
            # 것이 이 결함의 정체였다(`_mr_recon_rows` 머리의 실측).
            raise BlockedLeg(f"RV {entry}~{exit_}: {type(exc).__name__}: {exc}")
        diag["segments"] += 1
    return _frame(day, bars), diag


# ── 모멘텀 ────────────────────────────────────────────────────────────────


def momentum_engine(pos: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    """모멘텀 슬리브의 **엔진 일별 손익**(비용 전) + 진단.

    세그먼트 = **부호가 안 바뀌는 구간**(머리의 그 근거). 구간 안에서는 그날의
    DV01 비율로 배수한다 — 그 행의 돈을 **몰고 간 DV01** 로 잰다:

        행 t (t > 진입)  밤 t−1→t 의 돈 ⇒ `dv01[t−1]` 이 몰았다
        행 t == 진입     개시(밤 t→t+1) ⇒ `dv01[t]` 이 몰았다

    (엔진이 개시를 하루 먼저 싣는 것은 그쪽 규약이고, 여기서 바꾸지 않는다.)
    """
    bars = sorted(pos["date"].unique())
    piv = pos.pivot_table(index="date", columns="instrument_key",
                          values="dv01_krw_per_bp").sort_index()
    day: dict[str, tuple[float, float]] = {}
    diag = {"segments": 0, "startup": 0.0, "carry": 0.0, "rolldown": 0.0,
            "flat": 0}
    for key in piv.columns:
        tenor = str(key).split(":")[1]
        s = piv[key].astype(float)
        sign = s.apply(lambda x: 0 if abs(x) < 1e-9 else (1 if x > 0 else -1))
        members = {str(d): (int(v),) for d, v in sign.items()}
        for entry, exit_, mem in runs(members):
            if mem[0] == 0:
                diag["flat"] += 1
                continue                       # 안 들고 있던 구간 — 가격할 것이 없다
            dv_entry = float(s.loc[entry])
            try:
                p = bt.Position(
                    series_id=tenor, direction=engine_direction(dv_entry),
                    notional=notional_for_dv01(entry, tenor, dv_entry),
                    entry=dt.date.fromisoformat(entry),
                    exit=dt.date.fromisoformat(exit_))
                rec = bt.book_recon(dataset(), [p], with_krd=False,
                                    since=dt.date.fromisoformat(entry))
            except (bt.BacktestError, KeyError, ValueError, IndexError) as exc:
                raise BlockedLeg(f"모멘텀 {tenor} {entry}~{exit_}: "
                                 f"{type(exc).__name__}: {exc}")
            rows = [r for r in rec["rows"] if r.get("actual") is not None]
            prev: str | None = None
            for r in rows:
                d = r["t"]
                # 그 행을 몰고 간 DV01 — 진입 행은 자기 것, 나머지는 전날 것.
                drive = dv_entry if prev is None else float(s.get(prev, 0.0))
                k = (drive / dv_entry) if dv_entry else 0.0
                pv = day.get(d, (0.0, 0.0))
                day[d] = (pv[0] + float(r["actual"]) * k,
                          pv[1] + float(r.get("valuation") or 0.0) * k)
                diag["startup"] += float(r.get("startup") or 0.0) * k
                diag["carry"] += float(r.get("carry") or 0.0) * k
                diag["rolldown"] += float(r.get("rolldown") or 0.0) * k
                prev = d
            diag["segments"] += 1
    return _frame(day, bars), diag


# ── 비용 ──────────────────────────────────────────────────────────────────


def cost_series(pos: pd.DataFrame, cost_mult: float) -> pd.Series:
    """`pf0/engine.pnl` 의 **비용 칸만** 꺼낸다 — 엔진에 비용 고리가 없으므로
    (머리의 그 절) 비용은 종전 자리에 그대로 남는다. 양수다(빼는 값)."""
    return approx.pnl(pos, approx.yields(), cost_mult)["cost"]
