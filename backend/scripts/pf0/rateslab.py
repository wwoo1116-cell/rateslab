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
from app import mrcarry as mrc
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


#: 엔진이 **실제로 싣는** 성분 이름. 지어낸 이름이 하나도 없다 —
#: 스왑 엔진(`backtest`)은 `carry`·`rolldown`·`startup`, 채권 엔진(`cashbond`)은
#: `carry`·`rolldown`·`funding`·`pullToPar` 를 싣는다. `rate`(평가)는 **잔차**다.
#:
#: ★차례가 화면의 **폭포 차례**다.
BUCKETS = ("rate", "carry", "rolldown", "startup", "funding", "pullToPar")

#: 폭포 막대의 이름표 — Rateslab 말투. `cost` 는 엔진 밖에서 붙는 칸이다.
LABELS = {
    "rate": "평가(금리)",
    "carry": "캐리",
    "rolldown": "롤다운",
    "startup": "개시",
    "funding": "조달",
    "pullToPar": "풀투파",
    "cost": "거래비용",
}

#: MR 의 **커브·플라이** 종류 — 엔진이 접두어를 뗀 id 로 가격한다(아래 함수).
MR_COMBO = ("irc", "irf")


def _components(rows: list[dict]) -> dict[str, dict[str, float]]:
    """대사 행 → 날짜별 `{성분: 돈}`. **합이 `actual` 과 항등이다.**

    `actual` 이 정본이고 **`rate` 가 잔차를 진다** — `_mr_real_accounting` 이
    `v = actual - carry - rolldown - funding` 으로 쓰는 그 규칙이고 근거도 같다
    (서버가 성분마다 따로 반올림하므로 이름을 하나씩 더하면 합이 헤드라인과
    갈린다 · `splitKrw` 2026-08-14). 한쪽이 잔차를 지면 **막대가 반드시 총계로
    더해진다** — 폭포가 안 닫히던 자리가 바로 이것이었다.

    `actual is None` 은 **이월 앵커**다 — 오늘의 돈이 아니라서 0 도 아니고
    빼먹는 것도 아니다(공란 정책).

    ★이름을 **센다**(종전 `_money` 는 안 셌다). 종전 주석의 걱정(「한 칸이 늘면
     조용히 틀린다」)은 잔차가 막는다: 모르는 이름이 늘면 그 돈이 `rate` 에
     남으므로 합은 그대로 닫히고 막대만 뭉친다 — 틀리는 것이 아니라 덜 쪼개진다.
    """
    out: dict[str, dict[str, float]] = {}
    for r in rows:
        if r.get("actual") is None:
            continue
        cur = out.setdefault(r["t"], {})
        named = 0.0
        for b in BUCKETS[1:]:
            v = r.get(b)
            if v is None:
                continue
            v = float(v)
            named += v
            cur[b] = cur.get(b, 0.0) + v
        cur["rate"] = cur.get("rate", 0.0) + float(r["actual"]) - named
    return out


def _add(day: dict[str, dict[str, float]], src: dict[str, dict[str, float]],
         k: float = 1.0) -> None:
    """성분 사전을 **날짜로** 얹는다. `k` 는 그 행을 몰고 간 DV01 비율이다."""
    for d, comp in src.items():
        cur = day.setdefault(d, {})
        for b, v in comp.items():
            cur[b] = cur.get(b, 0.0) + v * k


def _frame(day: dict[str, dict[str, float]], bars: list[str]) -> pd.DataFrame:
    """날짜별 성분 → **봉별** 성분 표 + `total`.

    `stitch` 가 선형이라 성분마다 따로 이월해도 합이 안 샌다. 그래서
    `total == Sigma 성분` 이 **봉마다 항등**이고, 폭포가 그 위에 선다.
    """
    names = [b for b in BUCKETS if any(b in c for c in day.values())]
    f = pd.DataFrame(
        {b: stitch({d: c.get(b, 0.0) for d, c in day.items()}, bars) for b in names},
        index=bars, columns=list(names))
    f["total"] = f[names].sum(axis=1) if names else 0.0
    return f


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

    day: dict[str, dict[str, float]] = {}
    diag = {"segments": 0, "bondRows": 0, "swapRows": 0}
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
                diag["bondRows"] += len(rec["rows"])
                _add(day, _components(rec["rows"]))
            if swaps:
                # `since` 로 **부르는 쪽이 창을 정한다** — 서빙용 250일 캡을 안
                # 건다(`backtest.book_recon` 의 그 손잡이). 상수는 안 건드린다.
                rec = bt.book_recon(dataset(), swaps, with_krd=False, since=e_d)
                if rec.get("truncated"):
                    raise BlockedLeg(f"RV {entry}: 스왑 대사 창이 잘렸습니다")
                diag["swapRows"] += len(rec["rows"])
                _add(day, _components(rec["rows"]))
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
    day: dict[str, dict[str, float]] = {}
    diag = {"segments": 0, "flat": 0}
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
            comp = _components(rec["rows"])
            prev: str | None = None
            for d in sorted(comp):
                # 그 행을 몰고 간 DV01 — 진입 행은 자기 것, 나머지는 전날 것.
                drive = dv_entry if prev is None else float(s.get(prev, 0.0))
                k = (drive / dv_entry) if dv_entry else 0.0
                _add(day, {d: comp[d]}, k)
                prev = d
            diag["segments"] += 1
    return _frame(day, bars), diag


# ── MR 커브·플라이 ────────────────────────────────────────────────────────


def mr_combo_engine(sid: str, kind: str, r: dict, *, since: str,
                    notional: float) -> tuple[pd.DataFrame, dict]:
    """MR 의 **IRC-∗ / IRF-∗ 열두 계열**을 엔진 실가격으로 — 접두어를 떼고 부른다.

    `app/main.py::_mr_real_accounting` 은 `kind not in ("bss","fut","fsw")` 에서
    `False` 를 돌려주고, 그래서 이 열두 계열만 연구 계산값으로 남아 있었다
    (`engineNote`). **엔진은 이 상품을 알고 있다** — 다만 id 가 다르다
    [OWNER 2026-12-03 — 「접두어를 뗀 id 로 가격하니 그 사상을 부르는 쪽에서 해라」]:

        IRC-3Y-10Y      → 엔진 스프레드 `3Y-10Y`   (`_legs_for` → [(10Y,+1), (3Y,−1)])
        IRF-2Y-5Y-10Y   → 엔진 플라이   `2Y-5Y-10Y`(`_legs_for` → [(5Y,+1), (2Y,−1), (10Y,−1)])

    ★**가치 산술은 한 글자도 안 바꾼다.** `app/` 를 안 건드리고, BSS 가 쓰는
     그 이음매 규약을 그대로 다시 쓴다(거래마다 가격 · 달력 이월 · 미청산 꼬리 ·
     「한 건이라도 못 재면 전부 안 바꾼다」).

    ## 방향은 **그대로 간다** — 뒤집지 않는다

    MR `irc` 의 `+1` 은 스티프너(「긴 쪽 페이 · 짧은 쪽 리시브」 · `mr.DIR_LEGS`)이고,
    엔진 스프레드의 `direction=+1` 은 `_legs_for` 의 `+1` 다리(= 긴 쪽)를
    `pay_fixed` 로 세운다(`backtest.py` `leg.sign *= pos.direction` → `pay_fixed=sign>0`).
    같은 거래다. `irf` 도 같다(MR `+1` = 벨리 페이 · 윙 리시브 = 엔진 `+1`).
    ⚠아웃라이트(`engine_direction`)와 **다르다** — 거기서 뒤집는 것은 PF0 의
     `dv01` 부호 규약이고 MR 의 `direction` 은 호가값 규약이다.

    ## 명목: ₩/bp → 엔진 액면 (`share × 원금`)

    MR 의 명목 노브는 **호가값 1bp 당 원**이고 기준 다리는 스프레드는 긴 쪽,
    플라이는 벨리다(`mrcarry._tenor_of`). 엔진의 `notional` 은 그 기준 다리의
    **액면**이고, `_build_legs` 가 나머지를 DV01 비로 맞춘다. 두 쪽의 ₩/bp 를
    적어 맞추면 배수가 나온다 — `d` 를 기준 다리 pv01 이라 하고 액면 `N` 이면

        스프레드  페이(긴) + 리시브(짧) ⇒ 손익 = N·d·(Δr_긴 − Δr_짧) = N·d·Δ호가
                  ⇒ ₩/bp = N·d·1e-4                       ⇒ share = 1
        플라이    윙은 `share=0.5` 로 맞춰지므로(`_build_legs`)
                  손익 = N·d·Δr_벨리 − ½N·d·Δr_윙1 − ½N·d·Δr_윙2
                       = ½·N·d·(2Δr_벨리 − Δr_윙들) = ½·N·d·Δ호가
                  ⇒ ₩/bp = ½·N·d·1e-4                     ⇒ share = 2

    `share = 2` 가 `mrcarry.combo_weights` 의 「벨리 2 · 윙 각 1」과 **같은 북**이다
    (벨리 DV01 = 2·원금·d 로 둘이 일치한다) — 지어낸 배수가 아니다.

    ## 창은 **부르는 쪽이 준다**(`since`)

    이 열두 계열의 값 계열은 2013 년부터인데 IRS 자료는 **2016-01-04** 부터다
    (실측). 그 앞의 거래는 엔진이 원리상 못 재므로, 「전부 안 바꾼다」를 전 표본에
    걸면 열둘이 **모두** 봉쇄된다 — 그런데 이 면이 내보내는 창은
    `[FLOOR, 끝]` 하나뿐이라 그 앞의 봉은 어차피 한 개도 안 나간다. 그래서 창
    **안의** 거래만 재고, 그중 **한 건이라도** 못 재면 그 계열 전체를 봉쇄한다.
    창 밖의 봉은 이 함수가 아예 안 돌려준다(연구 계산값을 섞지 않는다).
    """
    if kind not in MR_COMBO:
        raise BlockedLeg("{}: 커브·플라이가 아니다({})".format(sid, kind))
    sub = sid.split("-", 1)[1]                 # IRC-3Y-10Y → 3Y-10Y
    ref = mrc._tenor_of(sid)                   # noqa: SLF001 — 같은 레인
    share = 2.0 if kind == "irf" else 1.0
    pts = r["points"]
    bars = [p["date"] for p in pts if p["date"] >= since]
    if not bars:
        raise BlockedLeg("{}: {} 이후 봉이 없다".format(sid, since))
    legs = [(t["entryDate"], t["exitDate"], int(t["direction"])) for t in r["trades"]]
    op = r.get("open")
    if op:
        # 미청산 다리 — 청산일 = 마지막 봉(`_mr_real_accounting` 의 그 규율).
        legs.append((op["entryDate"], pts[-1]["date"], int(op["direction"])))

    day: dict[str, dict[str, float]] = {}
    n = 0
    for e_iso, x_iso, direction in legs:
        if x_iso < since:
            continue                           # 창 밖 — 이 면이 안 내보낸다
        try:
            pos = bt.Position(
                series_id=sub, direction=direction,
                notional=share * notional_for_dv01(e_iso, ref, notional),
                entry=dt.date.fromisoformat(e_iso),
                exit=dt.date.fromisoformat(x_iso))
            rec = bt.book_recon(dataset(), [pos], with_krd=False,
                                since=dt.date.fromisoformat(e_iso))
        except (bt.BacktestError, BlockedLeg, KeyError, ValueError,
                IndexError) as exc:
            raise BlockedLeg("{} {}~{}: {}: {}".format(
                sid, e_iso, x_iso, type(exc).__name__, exc))
        if rec.get("truncated"):
            raise BlockedLeg("{} {}: 대사 창이 잘렸다".format(sid, e_iso))
        _add(day, _components(rec["rows"]))
        n += 1

    f = _frame(day, bars)
    # 비용은 **엔진 밖**이다(이 파일 머리) — MR 제 엔진이 봉에 실은 그 칸을 쓴다.
    f["cost"] = [float(p["barCost"]) for p in pts if p["date"] >= since]
    return f, {"series": sub, "ref": ref, "share": share, "trades": n,
               "bars": len(bars)}


# ── 비용 ──────────────────────────────────────────────────────────────────


def cost_series(pos: pd.DataFrame, cost_mult: float) -> pd.Series:
    """`pf0/engine.pnl` 의 **비용 칸만** 꺼낸다 — 엔진에 비용 고리가 없으므로
    (머리의 그 절) 비용은 종전 자리에 그대로 남는다. 양수다(빼는 값)."""
    return approx.pnl(pos, approx.yields(), cost_mult)["cost"]
