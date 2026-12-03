# -*- coding: utf-8 -*-
"""손익의 **원천**을 가른다 — RV 의 **선형** 분해 (2026-12-03).

⚠**이 모듈은 더 이상 폭포를 먹이지 않는다** [지시 2026-12-03]. 폭포의 막대는
 이제 **엔진 자신의 버킷뿐**이다(`pf0/rateslab.BUCKETS`) — 아래의 선형 분해는
 엔진의 전면 재평가와 **같은 양이 아니라서** 막대로 세우면 합이 총계와 안 닫혔다.
 그게 이번에 고친 결함이고, 굽는 쪽(`portfolio_backtest`)은 이제 안 부른다.

 남겨 두는 까닭은 하나다: 화면이 RV 줄에 띄우는 「손익 변동 대부분이 국고−IRS
 베이시스」가 **이 분해로 잰 수**이고 `test_attribute.py` 가 그 수를 다시 센다.
 그 문장이 살아 있는 동안 측정도 살아 있어야 한다.

칸 다섯 + 합계: **금리 변동 · 캐리·롤 · 크레딧 스프레드 · 국고−IRS 베이시스 · 거래비용**

## ★★★RV 의 두 칸을 가르는 식 — 지어낸 것이 아니라 **항등식**이다

헤지판 RV 는 크레딧을 사고 IRS 를 같은 DV01 로 판다. 그 북의 금리 손익은

    −DV01 · Δ(크레딧 − IRS)

이고, 국고를 **가운데 넣으면** 두 칸으로 정확히 갈린다:

    Δ(크레딧 − IRS) ≡ Δ(크레딧 − 국고) + Δ(국고 − IRS)
                        └ 크레딧 스프레드 ┘  └ 국고−IRS 베이시스 ┘

더하면 원래 수로 **정확히** 돌아온다(`test_attribute.py` 가 그것을 잰다). 국고
마크는 `engine.yields()` 의 `KTB:<테너>` 이고, 없는 테너는 **그 칸을 비운다** —
0 으로 채우면 「베이시스가 0 이었다」는 없는 주장이 된다.

★PF0 가 「RV 손익 분산의 약 80%가 베이시스」라 쟀고, 이 표가 그 사실을 **화면에
 드러내는** 자리다 [지시 2026-12-03 — 「Show it, do not hide it」].

## 모멘텀·MR 은 왜 두 칸이 비나

둘은 **포지션이 아니라 제 엔진의 일별 손익**으로 들어온다. 모멘텀은 IRS 아웃라이트라
크레딧도 국고도 안 탄다 ⇒ 그 두 칸이 **구성상 0** 이다(못 잰 것이 아니다).
MR 은 BSS·커브·선물이 섞여 있어 엔진이 `mtm / barCarry / barCost` 셋까지만 가른다 ⇒
그보다 더 쪼갠 칸은 **`null`**(못 쟀다)이고, 0 이 아니다.
"""
from __future__ import annotations

BUCKETS = ("rate", "carryRoll", "creditSpread", "basis", "cost")

LABELS = {
    "rate": "금리 변동",
    "carryRoll": "캐리·롤",
    "creditSpread": "크레딧 스프레드",
    "basis": "국고−IRS 베이시스",
    "cost": "거래비용",
}


def rv_buckets(pos, y, cost_mult: float = 1.0) -> dict:
    """RV 포지션 표 → 칸별 **일별** 계열. 합은 엔진의 `total` 과 같아야 한다."""
    import pandas as pd

    from .engine import COSTS, COST_GROUP

    dv = pos.pivot_table(index="date", columns="instrument_key",
                         values="dv01_krw_per_bp", aggfunc="sum").fillna(0.0)
    need = y[list(dv.columns)].dropna(how="any")
    dates = [d for d in need.index if d >= dv.index.min()]
    dv = dv.reindex(dates).fillna(0.0)
    ybp = need.loc[dates] * 100.0
    dy = ybp.diff().shift(-1)

    credit = [c for c in dv.columns if c.startswith("CREDIT:")]
    irs = [c for c in dv.columns if c.startswith("IRS:")]

    #: 크레딧 칸마다 **같은 테너의 국고**. 없으면 그 칸은 못 가른다.
    ktb_of, missing = {}, []
    for c in credit:
        tenor = c.split(":")[2]
        k = "KTB:{}".format(tenor)
        if k in y.columns:
            ktb_of[c] = k
        else:
            missing.append(c)

    zero = pd.Series(0.0, index=dates)
    spread = zero.copy()
    basis = zero.copy()
    splittable = True
    if missing:
        splittable = False
    else:
        kcols = sorted({ktb_of[c] for c in credit})
        kbp = y[kcols].reindex(dates).astype(float) * 100.0
        dk = kbp.diff().shift(-1)
        # 크레딧 다리: −DV01 · Δ(크레딧 − 국고)
        for c in credit:
            spread = spread.add(-dv[c] * (dy[c] - dk[ktb_of[c]]), fill_value=0.0)
        # 국고−IRS 베이시스는 **크레딧 다리의 국고 몫 + IRS 다리**가 함께 만든다.
        for c in credit:
            basis = basis.add(-dv[c] * dk[ktb_of[c]], fill_value=0.0)
        for c in irs:
            basis = basis.add(-dv[c] * dy[c], fill_value=0.0)

    rate_total = sum((-dv[c] * dy[c]) for c in dv.columns)

    carry = zero.copy()
    for col in ("carry_credit_krw", "carry_swap_krw"):
        if col in pos.columns:
            carry = carry.add(
                pos.groupby("date")[col].sum().reindex(dates).fillna(0.0), fill_value=0.0)

    rt = {c: COSTS["round_trip_bp"][COST_GROUP[c.split(":")[0]]] for c in dv.columns}
    turn = dv.diff()
    turn.iloc[0] = dv.iloc[0]
    cost = sum(turn[c].abs() * rt[c] / 2.0 for c in dv.columns) * cost_mult

    # 엔진과 **같은 자리에 싣는다** — 결정은 t, 회계는 t+1.
    out = {
        "rate": rate_total.shift(1).fillna(0.0),
        "carryRoll": carry.shift(1).fillna(0.0),
        "creditSpread": (spread.shift(1).fillna(0.0) if splittable else None),
        "basis": (basis.shift(1).fillna(0.0) if splittable else None),
        "cost": (-cost).shift(1).fillna(0.0),
    }
    out["_dates"] = dates
    out["_splittable"] = splittable
    out["_missing"] = missing
    return out
