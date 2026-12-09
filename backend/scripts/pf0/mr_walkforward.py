# -*- coding: utf-8 -*-
"""MR 슬리브를 **전진**으로 고른다 — 조건은 «지나간 자료»로만 [OWNER 2026-12-09].

## 무엇이 틀려 있었나

종전 적재물의 MR 슬리브는 `portfolio_backtest.py` 가 `.cache/mr-plan-1y-*.json`
의 `cond` 를 읽어 **3년 역사 전체에 그 조건을 통째로 적용**했다. 그 `cond` 는
«마지막 1년 격자에서 1등»이라 — 고른 창과 채점한 창이 같다. 그래서 화면의 손익은
「그 조건으로 벌었을 돈」이 아니라 「그 조건을 **알고 있었다면** 벌었을 돈」이었다.

실측(연구 레인 `research/mr-mom-fitness`, 25계열 전진검정):

    표본내 1년  +4.97억   →   표본밖  **−4.45억**
    거래하는 아홉(BSS)만:  표본내 +1.27억 → 표본밖 **+2.31억** (양수 8/9)

## 이 모듈의 구성 — 사전등록된 것과 같은 꼴

폴드마다 **직전 252봉**(+웜업 130)으로 144칸을 채점해 1등을 고르고, 그 칸으로
**다음 63봉**을 거래한다. 채점 구간 `[a, t)` 과 거래 구간 `[t, b)` 는 겹치지 않는다.

★**폴드는 평평하게 시작한다.** 고른 칸이 훈련창에서 들고 있던 포지션을 물려받으면,
그 진입은 «그 창을 보고 고른» 칸의 것이라 그 뒤 평가손익을 표본밖으로 세는 것이
내 쪽에 유리한 누수가 된다. 엔진의 `gate` 는 **진입만** 막으므로 진입을 폴드 안으로
게이트해 그 누수를 없앤다 — 사전등록된 `scripts/mr_live_wfo.py::walk_forward` 의
`entry_from` 과 같은 구성이다. 대가는 폴드 끝에 열린 다리의 **청산 비용 한 번**이고,
엔진은 그 거래를 모르므로 여기서 따로 문다.

## 선택은 엔진 근사로, 장부는 실가격으로

채점은 `accounting=False`(엔진 근사)다 — `_mr_optimize` 가 그렇고, 회계는 격자의
칸을 한 자도 안 바꾸는데 실가격은 계열 하나가 초 단위다. 그러나 **장부에 적는 돈은
실가격**이어야 하므로, 고른 칸의 폴드 시뮬 위에 `_mr_real_accounting` 을 얹는다
(그 함수가 `r` 을 제자리에서 고쳐 평가·캐리·롤다운·조달을 실제 자산스왑으로 받는다).
그래서 **언제**는 엔진이, **얼마**는 실가격이 정한다 — 적재물의 규약 그대로다.

규칙·격자·순위는 제품 것을 그대로 쓴다: `mr.STRATEGY_PRESETS` + `mr.grid_excludes`
(144칸) · `mrmetrics.score` · `mrplan.PLAN_RANK_KEY`('calmar'). 여기서 새로 정하는
것은 **무엇을 보고 고르는가** 하나다.
"""
from __future__ import annotations

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
BACKEND = os.path.abspath(os.path.join(HERE, "..", ".."))
if BACKEND not in sys.path:
    sys.path.insert(0, BACKEND)

from app import funding  # noqa: E402
from app import main as M  # noqa: E402
from app import mr as mr_mod  # noqa: E402
from app import mrbacktest as mrbt  # noqa: E402
from app import mrmetrics as mrm  # noqa: E402
from app import mrplan as mrp  # noqa: E402
from app import mrcarry as mrc  # noqa: E402

#: 채점 창 — 사전등록과 같은 252봉.
BARS = 252
#: 웜업 — 최장 룩백 120 + 여유. 밴드가 trailing 이라 이만큼이면 채점 구간의 z 가
#: 전 표본 시뮬과 **같은 수**다(이 자르기는 선택을 바꾸지 않고 미래만 못 보게 한다).
WARM = 130
#: 거래 구간 — 분기.
STEP = 63
RANK = mrp.PLAN_RANK_KEY


def cells() -> list[dict]:
    """144칸 — `_mr_optimize` 의 그 차례·그 배제 규칙."""
    P = mr_mod.STRATEGY_PRESETS
    out = []
    for lb in P["lookback"]:
        for ez in P["entryZ"]:
            for xz in P["exitZ"]:
                for sz in P["stopZ"]:
                    for md in M.MR_ENTRY_MODES_ALL:
                        if mr_mod.grid_excludes(ez, sz):
                            continue
                        out.append({"lookback": int(lb), "entryZ": ez, "exitZ": xz,
                                    "stopZ": sz, "entryMode": md})
    return out


CELLS = cells()


def _spec():
    return M._funding_spec(funding.DEFAULT_BASIS, funding.DEFAULT_SPREAD_BP)


def base_leg(sid: str) -> dict:
    """계열의 **재료** 한 벌 — 노브는 아무 값이나(배열만 쓴다), 회계는 끈다."""
    return M._mr_leg(
        sid, lookback=60, entryZ=2.0, exitZ=0.5, stopZ=2.5,
        costBp=mrp.COST_BP, notional=mrp.NOTIONAL, carry=True, entryMode="level",
        timeStop=0, costModel="flat", regime="none", countOpen=False,
        spec=_spec(), accounting=False)


class _Sim:
    """조각 시뮬 — 룩백별 밴드를 조각마다 한 번만 잰다(폴드가 144칸을 돈다)."""

    def __init__(self, leg: dict) -> None:
        self.d, self.v = leg["dates"], leg["vals"]
        self.cost_bp, self.cost_s = leg["costBp"], leg["costSeries"]
        self.carry, self.gate = leg["carryKrw"], leg["gate"]
        self.trad = leg["tradable"]
        self.allow = tuple(leg["dirs"]["allowed"])
        self._roll: dict = {}

    @staticmethod
    def _sl(x, a, b):
        return None if x is None else x[a:b]

    def run(self, cell: dict, a: int, b: int, *, open_as_trade: bool = False,
            gate_override=None) -> dict:
        lb = cell["lookback"]
        key = (lb, a, b)
        rs = self._roll.get(key)
        if rs is None:
            rs = mrbt.rolling_series(self.v[a:b], lb)
            self._roll[key] = rs
        g = self._sl(self.gate, a, b) if gate_override is None else gate_override
        return mrbt.simulate(
            self.d[a:b], self.v[a:b], lookback=lb, entry_z=cell["entryZ"],
            exit_z=cell["exitZ"], stop_z=cell["stopZ"], cost_bp=self.cost_bp,
            notional=mrp.NOTIONAL, allow_dirs=self.allow,
            carry=self._sl(self.carry, a, b), entry_mode=cell["entryMode"],
            gate=g, time_stop=None, cost_bp_series=self._sl(self.cost_s, a, b),
            close_open_at_end=open_as_trade, tradable_dv=self._sl(self.trad, a, b),
            roll=rs)


def _pick(scored: list[tuple[dict, dict]]) -> tuple[dict, dict] | None:
    """`mrplan.pick_cell` 의 규약 — `None` 은 후보가 아니고, 동점은 차례가 이긴다."""
    best = None
    for cell, sc in scored:
        v = sc.get(RANK)
        if v is None:
            continue
        if best is None or v > best[1][RANK]:
            best = (cell, sc)
    return best


def one_series(sid: str, kind: str, *, step: int = STEP) -> dict:
    """한 계열의 전진 슬리브.

    돌려주는 것: `{"pnl": {날짜: 원}, "cost": {날짜: 원}, "dv01": {날짜: 원/bp},
    "folds": [...], "flattenCost": 원, "trades": [...], "real": bool}`.

    `pnl` 은 **비용을 포함한** 그날 손익이다(엔진의 `dailyPnl` 규약 그대로).
    """
    leg = base_leg(sid)
    S = _Sim(leg)
    n = len(S.d)
    tenor = mrc._tenor_of(sid)
    first = BARS + WARM
    pnl: dict[str, float] = {}
    by: dict[str, dict[str, float]] = {}
    cost: dict[str, float] = {}
    dv01: dict[str, float] = {}
    folds: list[dict] = []
    trades: list[dict] = []
    flatten = 0.0
    all_real = True
    folds_priced = 0

    for t in range(first, n, step):
        a = t - BARS - WARM
        scored = [(c, mrm.score(S.d[a:t], r["points"], r["trades"], WARM, S.cost_bp))
                  for c, r in ((c, S.run(c, a, t)) for c in CELLS)]
        chosen = _pick(scored)
        if chosen is None:
            # 훈련창에서 아무 칸도 점수를 못 내면 **기본 노브**로 간다. 조용히
            # 거래를 멈추면 그 폴드가 역사에서 사라져 손익이 좋아 보인다.
            chosen = (dict(mrp.BASE_KNOBS), {})
        cell = chosen[0]
        b = min(t + step, n)
        k0 = t - a
        gfold = [False] * k0 + [True] * (b - t)
        r = S.run(cell, a, b, open_as_trade=True, gate_override=gfold)
        #: **얼마**를 실가격으로 — `r` 을 제자리에서 고친다.
        real = M._mr_real_accounting(
            r, sid=sid, kind=kind, tenor=tenor, notional=mrp.NOTIONAL,
            cost_bp=S.cost_bp, spec=_spec())
        #: ★거래가 없는 폴드는 `_mr_real_accounting` 이 **거짓**을 준다 — 다시 가격할
        #:  것이 없기 때문이고(그 함수 `if not trades: return False`), 그 폴드의 돈은
        #:  0 이라 회계를 안 갈린다. 그래서 **거래가 있는 폴드만** 세야 한다.
        #:  안 그러면 아무 일도 없던 분기 하나가 계열 전체를 「엔진 근사」로 적는다.
        if r["trades"]:
            all_real = all_real and bool(real)
            folds_priced += 1
        pts = r["points"]
        for p in pts[k0:]:
            d = p["date"]
            pnl[d] = pnl.get(d, 0.0) + float(p["dailyPnl"])
            #: DV01 은 회계와 무관하다 — 「그 봉에 얼마를 들고 있었나」다.
            dv01[d] = dv01.get(d, 0.0) + abs(int(p["position"])) * mrp.NOTIONAL
            #: 성분 — 실가격 회계는 다섯 칸을, 엔진 근사는 셋을 싣는다. 어느
            #: 쪽이든 **합이 그 봉의 손익**이라 폭포가 닫힌다.
            cur = by.setdefault(d, {})
            tot = 0.0
            for src, bucket in (("mtm", "rate"), ("barCarry", "carry"),
                                ("barRolldown", "rolldown"), ("barFunding", "funding")):
                v = float(p.get(src) or 0.0)
                tot += v
                if v:
                    cur[bucket] = cur.get(bucket, 0.0) + v
            c = float(p.get("barCost") or 0.0)
            cost[d] = cost.get(d, 0.0) + c
            # ★성분의 합이 그 봉의 손익과 **같아야 한다**. 안 같으면 엔진이 이
            #  파일이 모르는 칸을 실은 것이고, 그대로 두면 폭포가 조용히 안 닫힌다.
            assert abs(tot + c - float(p["dailyPnl"])) < 1e-6, (sid, d, tot, c)
        endpos = int(pts[-1]["position"])
        if endpos:
            #: 폴드 끝에 열린 다리는 다음 폴드가 안 받는다 — 청산 비용 한 번.
            flatten += (abs(endpos) * mrp.NOTIONAL * S.cost_bp
                        * mrp.cost_multiple(sid))
        since = S.d[t]
        fold_trades = [tr for tr in r["trades"] if tr["exitDate"] >= since]
        trades += fold_trades
        folds.append({"t": since, "to": S.d[b - 1], "cell": cell,
                      "trainRank": chosen[1].get(RANK),
                      "trainTrades": chosen[1].get("numTrades"),
                      "oosPnl": round(sum(float(p["dailyPnl"]) for p in pts[k0:]), 0),
                      "oosTrades": len(fold_trades)})

    return {"id": sid, "kind": kind, "pnl": pnl, "by": by, "cost": cost, "dv01": dv01,
            "folds": folds, "trades": trades, "flattenCost": round(flatten, 0),
            "real": all_real, "nFolds": len(folds), "foldsPriced": folds_priced,
            "cellChanges": sum(1 for i in range(1, len(folds))
                               if folds[i]["cell"] != folds[i - 1]["cell"])}


def sleeve(sids: list[str] | None = None, *, step: int = STEP,
           log=None) -> dict:
    """거래하는 계열 전부의 전진 슬리브를 하나로 더한다.

    `sids` 가 비면 `mr.TRADED_IDS` — 즉 **BSS 아홉**이다.
    """
    kinds = {s: kd for s, _lab, kd in mr_mod.SERIES}
    want = sorted(sids if sids is not None else mr_mod.TRADED_IDS)
    pnl: dict[str, float] = {}
    by: dict[str, dict[str, float]] = {}
    cost: dict[str, float] = {}
    dv01: dict[str, float] = {}
    per: list[dict] = []
    flatten = 0.0
    real_ids, approx_ids = [], []
    for sid in want:
        r = one_series(sid, kinds[sid], step=step)
        for d, v in r["pnl"].items():
            pnl[d] = pnl.get(d, 0.0) + v
        for d, comp in r["by"].items():
            cur = by.setdefault(d, {})
            for bucket, v in comp.items():
                cur[bucket] = cur.get(bucket, 0.0) + v
        for d, v in r["cost"].items():
            cost[d] = cost.get(d, 0.0) + v
        for d, v in r["dv01"].items():
            dv01[d] = dv01.get(d, 0.0) + v
        flatten += r["flattenCost"]
        (real_ids if r["real"] else approx_ids).append(sid)
        per.append({k: r[k] for k in ("id", "kind", "folds", "flattenCost",
                                      "real", "nFolds", "cellChanges")})
        if log:
            log("%-10s folds=%d chg=%d pnl=%.0f만 flatten=%.0f만"
                % (sid, r["nFolds"], r["cellChanges"],
                   sum(r["pnl"].values()) / 1e4, r["flattenCost"] / 1e4))
    return {"ids": want, "pnl": pnl, "by": by, "cost": cost, "dv01": dv01,
            "flattenCost": round(flatten, 0), "perSeries": per,
            "realIds": real_ids, "approxIds": approx_ids,
            "window": {"bars": BARS, "warm": WARM, "step": step,
                       "rank": RANK, "cells": len(CELLS)}}


if __name__ == "__main__":
    # 자가 점검 — 구성이 성립하는지만 본다(한 계열, 빠른 쪽).
    assert len(CELLS) == 144, "격자가 144칸이 아니에요: %d" % len(CELLS)
    r = one_series("BSS-2Y", "bss")
    ds = sorted(r["pnl"])
    assert r["nFolds"] > 0, "폴드가 없어요"
    assert ds, "표본밖 봉이 없어요"
    # 채점 창과 거래 창이 겹치지 않는다 = 첫 표본밖 봉이 웜업+252 뒤다.
    leg = base_leg("BSS-2Y")
    assert ds[0] == leg["dates"][BARS + WARM], (
        "첫 표본밖 봉이 %s 인데 %s 여야 해요" % (ds[0], leg["dates"][BARS + WARM]))
    assert r["real"], "BSS 는 실가격 회계여야 해요"
    print("자가점검 통과 — %s..%s  폴드 %d  칸바뀜 %d  손익 %.0f만  청산 %.0f만"
          % (ds[0], ds[-1], r["nFolds"], r["cellChanges"],
             sum(r["pnl"].values()) / 1e4, r["flattenCost"] / 1e4))
