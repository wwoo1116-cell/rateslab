# -*- coding: utf-8 -*-
"""★**가족 선택 자체를 전진시킨다** — 「BSS 만」이 두 번째 선택편의인가 [OWNER 2026-12-10].

## 물음

`mr.TRADED_KINDS = ("bss",)` 는 **전 역사 결과를 보고** 고른 것이다. 그러니
「조건은 전진으로 골랐다」고 해도 **가족은 표본내로 고른** 셈이고, 북의 9.46억 /
1.38 이 그 두 번째 선택에서 나온 수일 수 있다.

그걸 가리려면 **가족 결정도 폴드마다** 내려야 한다: 폴드 t 에서 그 가족의
**t 이전 실현 손익**만 보고, 양수인 가족만 다음 구간을 거래한다.

## 왜 다시 시뮬 안 해도 되나

가족 문(gate)은 **「그 폴드의 손익을 장부에 넣느냐」**만 정한다 — 칸을 고르는
규칙도, 그 칸이 내는 수도 **한 자도 안 바꾼다**(칸 선택은 그 계열의 직전 252봉만
보고, 가족 문과 무관하다). 그래서 폴드별 손익을 한 번 구해 두고 **마스크**만
씌우면 그것이 정확히 「가족도 전진으로 고른 북」이다. 근사가 아니다.

## 관찰과 거래를 가른다

제외된 가족도 **계속 관찰**한다(종이 기록). 안 그러면 한 번 음수가 된 가족이
영영 못 돌아오는 흡수상태가 되고, 그건 「전진」이 아니라 「영구 제외」다.

차가운 시작: 그 가족에 **완료된 폴드가 없으면** 거래한다(아직 가릴 근거가 없다).

⚠**한계 하나를 적어 둔다.** 이 모듈은 `_mr_real_accounting` 을 쓰므로 bss·fut·fsw
는 실가격이고 **irc·irf 는 엔진 근사**다(그 함수가 그 종류를 안 받는다 —
`main.py:1944`). 연구 레인은 그 열둘을 `rateslab.mr_combo_engine` 으로 실가격화했다.
그래서 여기 irc·irf 의 돈은 제품 장부의 그것과 **같은 자가 아니다**. 가리려는 것이
「가족 선택이 수를 만들었나」의 **방향과 크기**라 그 차이를 안고 읽는다.
"""
from __future__ import annotations

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
BACKEND = os.path.abspath(os.path.join(HERE, "..", ".."))
SCRIPTS = os.path.abspath(os.path.join(HERE, ".."))
for _p in (BACKEND, SCRIPTS):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from app import mr as mr_mod  # noqa: E402
from pf0 import mr_walkforward as wf  # noqa: E402

#: 가족 = `mr.SERIES` 의 kind.
FAMILIES = ("bss", "fut", "fsw", "irc", "irf")


def per_fold(sid: str, kind: str, *, step: int = wf.STEP) -> list[dict]:
    """한 계열의 폴드마다 `{t, to, pnl: {날짜: 원}, by, cost, dv01}`.

    `mr_walkforward.one_series` 와 **같은 구성**을 쓰되, 합치지 않고 폴드별로
    남긴다 — 가족 문이 폴드 단위로 마스크를 씌워야 하기 때문이다.
    """
    leg = wf.base_leg(sid)
    S = wf._Sim(leg)
    n = len(S.d)
    tenor = wf.mrc._tenor_of(sid)
    first = wf.BARS + wf.WARM
    out: list[dict] = []
    for t in range(first, n, step):
        a = t - wf.BARS - wf.WARM
        scored = [(c, wf.mrm.score(S.d[a:t], r["points"], r["trades"], wf.WARM, S.cost_bp))
                  for c, r in ((c, S.run(c, a, t)) for c in wf.CELLS)]
        chosen = wf._pick(scored) or (dict(wf.mrp.BASE_KNOBS), {})
        cell = chosen[0]
        b = min(t + step, n)
        k0 = t - a
        gfold = [False] * k0 + [True] * (b - t)
        r = S.run(cell, a, b, open_as_trade=True, gate_override=gfold)
        wf.M._mr_real_accounting(r, sid=sid, kind=kind, tenor=tenor,
                                 notional=wf.mrp.NOTIONAL, cost_bp=S.cost_bp,
                                 spec=wf._spec())
        pts = r["points"]
        pnl: dict[str, float] = {}
        by: dict[str, dict[str, float]] = {}
        cost: dict[str, float] = {}
        dv01: dict[str, float] = {}
        for p in pts[k0:]:
            d = p["date"]
            pnl[d] = pnl.get(d, 0.0) + float(p["dailyPnl"])
            dv01[d] = dv01.get(d, 0.0) + abs(int(p["position"])) * wf.mrp.NOTIONAL
            cur = by.setdefault(d, {})
            for src, bucket in (("mtm", "rate"), ("barCarry", "carry"),
                                ("barRolldown", "rolldown"), ("barFunding", "funding")):
                v = float(p.get(src) or 0.0)
                if v:
                    cur[bucket] = cur.get(bucket, 0.0) + v
            cost[d] = cost.get(d, 0.0) + float(p.get("barCost") or 0.0)
        out.append({"t": S.d[t], "to": S.d[b - 1], "pnl": pnl, "by": by,
                    "cost": cost, "dv01": dv01,
                    "total": round(sum(pnl.values()), 0)})
    return out


def gated_sleeve(*, step: int = wf.STEP, log=None) -> dict:
    """가족도 전진으로 고른 슬리브. 돌려주는 모양은 `mr_walkforward.sleeve` 와 같다."""
    kinds = {s: kd for s, _l, kd in mr_mod.SERIES}
    folds_by_sid = {}
    for sid, _label, kind in mr_mod.SERIES:
        folds_by_sid[sid] = per_fold(sid, kind, step=step)
        if log:
            log("%-16s %-4s folds=%d  관찰합 %.0f만"
                % (sid, kind, len(folds_by_sid[sid]),
                   sum(f["total"] for f in folds_by_sid[sid]) / 1e4))

    #: 가족마다 폴드 시작일을 모아 **날짜 순서**로 결정을 내린다. 가족의 계열들이
    #: 같은 날 시작하지 않을 수 있으므로 (bss 는 2021~, irc 는 2013~) 날짜로 센다.
    fam_dates: dict[str, list[str]] = {f: [] for f in FAMILIES}
    for sid, folds in folds_by_sid.items():
        for f in folds:
            fam_dates[kinds[sid]].append(f["t"])
    for f in fam_dates:
        fam_dates[f] = sorted(set(fam_dates[f]))

    #: 가족의 «관찰» 누적 — 거래 여부와 무관하게 쌓는다(흡수상태 방지).
    observed: dict[str, dict[str, float]] = {f: {} for f in FAMILIES}
    for sid, folds in folds_by_sid.items():
        fam = kinds[sid]
        for f in folds:
            observed[fam][f["t"]] = observed[fam].get(f["t"], 0.0) + float(f["total"])

    decisions: dict[str, dict[str, bool]] = {f: {} for f in FAMILIES}
    for fam in FAMILIES:
        run = 0.0
        seen = 0
        for t in fam_dates[fam]:
            #: 차가운 시작 — 완료된 폴드가 없으면 거래한다.
            decisions[fam][t] = (run > 0.0) if seen else True
            run += observed[fam].get(t, 0.0)
            seen += 1

    pnl: dict[str, float] = {}
    by: dict[str, dict[str, float]] = {}
    cost: dict[str, float] = {}
    dv01: dict[str, float] = {}
    traded_folds = 0
    skipped_folds = 0
    fam_traded: dict[str, int] = {f: 0 for f in FAMILIES}
    fam_total: dict[str, int] = {f: 0 for f in FAMILIES}

    for sid, folds in folds_by_sid.items():
        fam = kinds[sid]
        for f in folds:
            fam_total[fam] += 1
            if not decisions[fam].get(f["t"], True):
                skipped_folds += 1
                continue
            traded_folds += 1
            fam_traded[fam] += 1
            for d, v in f["pnl"].items():
                pnl[d] = pnl.get(d, 0.0) + v
            for d, comp in f["by"].items():
                cur = by.setdefault(d, {})
                for bucket, v in comp.items():
                    cur[bucket] = cur.get(bucket, 0.0) + v
            for d, v in f["cost"].items():
                cost[d] = cost.get(d, 0.0) + v
            for d, v in f["dv01"].items():
                dv01[d] = dv01.get(d, 0.0) + v

    return {"pnl": pnl, "by": by, "cost": cost, "dv01": dv01,
            "tradedFolds": traded_folds, "skippedFolds": skipped_folds,
            "familyTraded": fam_traded, "familyTotal": fam_total,
            "decisions": {f: decisions[f] for f in FAMILIES},
            "observed": {f: observed[f] for f in FAMILIES},
            "window": {"bars": wf.BARS, "warm": wf.WARM, "step": step,
                       "rank": wf.RANK, "cells": len(wf.CELLS)}}


if __name__ == "__main__":
    import json

    r = gated_sleeve(log=lambda s: print(s, flush=True))
    ds = sorted(r["pnl"])
    print()
    print("가족 문: 거래한 폴드 %d · 건너뛴 폴드 %d"
          % (r["tradedFolds"], r["skippedFolds"]))
    for f in FAMILIES:
        print("  %-4s 거래 %3d / %3d 폴드" % (f, r["familyTraded"][f], r["familyTotal"][f]))
    print()
    print("표본밖 %s..%s  봉 %d  손익 %.2f억"
          % (ds[0], ds[-1], len(ds), sum(r["pnl"].values()) / 1e8))
    out = os.path.join(BACKEND, "output", "mr_family_wf.json")
    json.dump({"pnl": r["pnl"], "cost": r["cost"], "dv01": r["dv01"],
               "tradedFolds": r["tradedFolds"], "skippedFolds": r["skippedFolds"],
               "familyTraded": r["familyTraded"], "familyTotal": r["familyTotal"]},
              open(out, "w", encoding="utf-8"), ensure_ascii=False)
    print("wrote %s" % out)
