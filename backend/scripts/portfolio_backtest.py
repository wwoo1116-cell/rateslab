# -*- coding: utf-8 -*-
"""Portfolio Trading / **백테스트** 모드의 오프라인 굽기 (2026-12-03).

    python backend/scripts/portfolio_backtest.py            # 굽고 쓴다
    python backend/scripts/portfolio_backtest.py --stdout   # 안 쓰고 내보낸다

→ `src/data/portfolio-backtest.json`. 면은 **이 파일만 읽는다** — 열 때 엔진을
안 부른다(지시).

## 슬리브 셋과 그 원천

    RV        `scripts/pf0/adapter_rv`  — 크레딧 싼 3칸 매수 · **IRS 테너 매칭 헤지**
    MR        `app.main._mr_plan_leg`   — 계획면 25계열 (라이브 MySQL)
    Momentum  `scripts/pf0/adapter_momentum` — 등록 IRS 50/50 · **읽기만, 재적합 없음**

★MR 만 PF0 원천이 아니다. PF0 의 MR(`03_data/krw-crs` BSS 9테너)은 손으로 받는
 레인이라 **2026-09-16 에 멈췄다** — 「오늘까지」를 그 원천으로는 못 지킨다.

## 변형 여섯 = {A, C} × 비용 {0.5, 1.0, 2.0}

    A 콤포지트         슬리브를 주간 사전 변동성 동일로 섞는다
    C + 변동성 타이밍   거기에 북 전체 총위험을 목표 변동성에 맞춘다

B(신호 통합)는 **뺐다**(지시). AI 배분기도 없다. 배분 층의 산술은 전부
`scripts/pf0/allocate.py` 이고 시험이 따로 잠근다(`tests/test_allocate.py`).

## 비용 배수가 슬리브마다 **다른 자리를 탄다**

    RV        포지션이 있으므로 엔진이 비용을 다시 센다(`engine.pnl(cost_mult=)`)
    MR·모멘텀  **제 엔진이 이미 비용을 뺀 손익**으로 들어온다 ⇒ 그 비용 칸만 배수로
              다시 얹는다:  net(m) = gross + m × (net − gross)
              (MR 은 `barCost`, 모멘텀은 `native_gross − native_pnl` 이 그 칸이다)

## 판정 자는 **칼마**다 — 샤프는 이 면에 안 올린다 [지시]

    Calmar = 연손익 ÷ |최대낙폭|   (둘 다 원)
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "backend"
OUT_PATH = ROOT / "src" / "data" / "portfolio-backtest.json"
CACHE_DIR = BACKEND / ".cache"

BARS = 252
#: 창의 왼쪽 하한 — **지시가 못박은 수**다. 교집합이 이보다 앞서면 여기서 자른다.
FLOOR = "2023-11-13"
COSTS = (0.5, 1.0, 2.0)
METHODS = (("A", "A 콤포지트", False), ("C", "C 변동성 타이밍", True))


# ── 지표 ───────────────────────────────────────────────────────────────────


def _mdd(daily: list[float]) -> float:
    run = peak = out = 0.0
    for x in daily:
        run += x
        peak = max(peak, run)
        out = max(out, peak - run)
    return out


def metrics(daily: list[float]) -> dict:
    """★샤프는 **없다**(지시). 칼마가 판정 자다."""
    from scripts.pf0 import allocate as al

    n = len(daily)
    if n < 2:
        return {"annPnl": None, "maxDrawdown": None, "annVol": None,
                "calmar": None, "recovery": None, "days": n}
    ann = sum(daily) * BARS / n
    mdd = _mdd(daily)
    return {
        "annPnl": round(ann, 2),
        "maxDrawdown": round(mdd, 2),
        "annVol": round(al.pstdev(daily) * math.sqrt(BARS), 2),
        # MDD 가 0 이면 **null** — 「무한히 좋다」가 아니라 못 잰 것이다.
        "calmar": (round(ann / mdd, 3) if mdd > 0 else None),
        # None = 「회복 안 됨」 · 0 = 「낙폭이 없었다」. 섞지 않는다.
        "recovery": al.recovery_days(daily),
        "days": n,
    }


def canonical(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def digest(body: dict) -> str:
    return hashlib.sha256(
        canonical({k: v for k, v in body.items() if k != "hash"}).encode("utf-8")
    ).hexdigest()


# ── 슬리브 ─────────────────────────────────────────────────────────────────


def _rescale_cost(net: list[float], gross: list[float], mult: float) -> list[float]:
    """제 엔진이 이미 비용을 뺀 계열에 **비용 배수만** 다시 얹는다."""
    return [g + mult * (n - g) for n, g in zip(net, gross)]


def momentum_sleeve() -> dict:
    from scripts.pf0 import adapter_momentum as am

    pos = am.load(end=None).drop_duplicates("date").set_index("date")
    net = pos["native_pnl"].astype(float).dropna().sort_index()
    gross = pos["native_gross"].astype(float).reindex(net.index).fillna(0.0)
    return {
        "key": "momentum", "label": "Momentum",
        "sub": "등록 IRS 50/50 — 추세 0.5 + 네 테마 각 0.125 · 2026-11-30 재등록 · 재적합 없음",
        "dates": list(net.index),
        "net": [float(x) for x in net.to_numpy()],
        "gross": [float(x) for x in gross.to_numpy()],
    }


def mr_sleeve() -> dict:
    from app import main as app_main

    by_net: dict[str, float] = {}
    by_gross: dict[str, float] = {}
    ids: list[str] = []
    for f in sorted(CACHE_DIR.glob("mr-plan-1y-*.json")):
        row = (json.loads(f.read_text(encoding="utf-8")).get("payload") or {})
        sid, cond = row.get("id"), row.get("cond")
        if not sid or not cond:
            continue
        ids.append(sid)
        leg = app_main._mr_plan_leg(sid, cond, accounting=True)
        for p in leg["r"]["points"]:
            d = p["date"]
            by_net[d] = by_net.get(d, 0.0) + p["dailyPnl"]
            # `barCost` 는 음수다 — gross = net − barCost.
            by_gross[d] = by_gross.get(d, 0.0) + p["dailyPnl"] - p.get("barCost", 0.0)
    if not ids:
        raise SystemExit("MR 계획면 캐시가 없습니다 — `/api/mr/plan` 을 먼저 열어 주세요.")
    dates = sorted(by_net)
    return {
        "key": "mr", "label": "MR",
        "sub": "평균회귀 25계열 동일가중 — 조건은 2025-12-02~2026-12-02 격자에서 고름(표본내)",
        "dates": dates,
        "net": [by_net[d] for d in dates],
        "gross": [by_gross[d] for d in dates],
        "n": len(ids),
    }


def rv_sleeve_factory():
    """비용 배수마다 다시 세는 RV — 포지션이 있어 엔진이 직접 센다."""
    from scripts.pf0 import adapter_rv as arv
    from scripts.pf0 import attribute as at
    from scripts.pf0 import engine as eng

    pos = arv.load()
    y = eng.yields()

    def at_cost(mult: float):
        p = eng.pnl(pos, y, mult)["total"].dropna().sort_index()
        b = at.rv_buckets(pos, y, mult)
        return p, b

    return at_cost


# ── 굽기 ───────────────────────────────────────────────────────────────────


def _plain(obj):
    """`**강조**` → `강조`. 화면은 마크다운을 안 그린다.

    ★굽는 쪽에서 걷는 까닭: 화면마다 걷으면 한 자리를 빠뜨린다(실측 2026-12-03 —
     두 번 밟았다). 내보내기 직전 **한 자리**에서 걷고 시험이 별표를 금지한다.
    """
    if isinstance(obj, str):
        return re.sub(r"\*\*(.+?)\*\*", r"\1", obj)
    if isinstance(obj, list):
        return [_plain(x) for x in obj]
    if isinstance(obj, dict):
        return {k: _plain(v) for k, v in obj.items()}
    return obj


def build() -> dict:
    from scripts.pf0 import allocate as al
    from scripts.pf0 import attribute as at

    mom, mr = momentum_sleeve(), mr_sleeve()
    rv_at = rv_sleeve_factory()
    rv0, _b0 = rv_at(1.0)

    # ── 공통 창 = 교집합 ∩ [FLOOR, ∞) ─────────────────────────────────────
    common = set(mom["dates"]) & set(mr["dates"]) & set(str(x) for x in rv0.index)
    dates = sorted(d for d in common if d >= FLOOR)
    if not dates:
        raise SystemExit("공통 창이 비었습니다.")
    assert dates[0] >= FLOOR, dates[0]

    def on(series_dates, values):
        m = dict(zip(series_dates, values))
        return [float(m[d]) for d in dates]

    sleeves_meta = [
        {"key": "rv", "label": "RV",
         "sub": "크레딧 싼 3칸 매수 vs 국고 · IRS 테너 매칭 DV01 헤지 · 월초 리밸런스"},
        {"key": "mr", "label": mr["label"], "sub": mr["sub"]},
        {"key": "momentum", "label": mom["label"], "sub": mom["sub"]},
    ]
    keys = [s["key"] for s in sleeves_meta]

    # ── 비용 배수마다 슬리브 일별 손익 ────────────────────────────────────
    per_cost: dict[float, dict[str, list[float]]] = {}
    rv_buckets: dict[float, dict] = {}
    for c in COSTS:
        rv_p, rv_b = rv_at(c)
        # ★**저장하는 자릿수로 먼저 둥글린다.** 면은 이 수만 갖고 결합을 재현해야
        #  한다(시험 ②). 결합한 뒤에 둥글리면 둘이 몇 원씩 어긋난다.
        per_cost[c] = {
            k: [round(x, 6) for x in v] for k, v in {
                "rv": on([str(x) for x in rv_p.index], list(rv_p.to_numpy())),
                "mr": on(mr["dates"], _rescale_cost(mr["net"], mr["gross"], c)),
                "momentum": on(mom["dates"], _rescale_cost(mom["net"], mom["gross"], c)),
            }.items()
        }
        rv_buckets[c] = rv_b

    # ── 변형 여섯 ─────────────────────────────────────────────────────────
    variants = []
    for mid, mlabel, vt in METHODS:
        for c in COSTS:
            daily = per_cost[c]
            w = al.weights(keys, dates, daily, buffer_pp=al.BUFFER_PP, vol_timing=vt)
            # 비중·배율도 **저장하는 자릿수로** 먼저 둥근다(위와 같은 까닭).
            w["w"] = {k: [round(x, 6) for x in w["w"][k]] for k in keys}
            w["gross"] = [round(x, 6) for x in w["gross"]]
            st = al.apply_stop(keys, dates, daily, w["w"], w["gross"])
            no_buf = al.weights(keys, dates, daily, buffer_pp=0.0, vol_timing=vt)
            no_buf["w"] = {k: [round(x, 6) for x in no_buf["w"][k]] for k in keys}
            no_buf["gross"] = [round(x, 6) for x in no_buf["gross"]]
            st_nb = al.apply_stop(keys, dates, daily, no_buf["w"], no_buf["gross"])
            variants.append({
                "id": "{}@{}".format(mid, c), "method": mid, "cost": c,
                "label": mlabel,
                "sub": ("슬리브를 주간 사전 변동성 동일로" if not vt
                        else "거기에 북 전체 총위험을 목표 변동성에 맞춤"),
                "daily": st["daily"],
                "metrics": metrics(st["daily"]),
                "turnover": al.turnover(keys, w["w"]),
                "weights": w["w"],
                "gross": w["gross"],
                "resets": w["resets"], "skipped": w["skipped"],
                "stopDate": st["stopDate"],
                # 지시: 버퍼 적용/미적용을 **둘 다** 보고한다.
                "noBuffer": {"metrics": metrics(st_nb["daily"]),
                             "resets": len(no_buf["resets"]),
                             "turnover": al.turnover(keys, no_buf["w"])},
            })

    # ── 슬리브 단독 ───────────────────────────────────────────────────────
    #
    # ★**결합 북과 같은 척도로 보여준다** [OWNER 2026-12-03].
    #   슬리브는 제 명목으로 돌고(MR 은 계열마다 1bp=100만원 × 25), A/C 는 일간 σ
    #   100만원짜리 단위 북이다. 그대로 한 표에 세우면 「MR 1.40억 대 C 0.20억」이
    #   **성적 차이로 읽히는데 사실은 크기 차이**다.
    #   ⇒ 슬리브마다 `TARGET_SIGMA / σ(전 구간)` 을 곱해 **같은 사전 변동성**에 맞춘다.
    #
    # ⚠칼마는 **척도 불변**이라 이 배율로 안 바뀐다(연손익·MDD 가 같은 배수로 움직인다).
    #   그게 이 표시가 안전한 까닭이고 `test_portfolio_backtest.py` 가 그걸 잰다.
    #   보이는 수가 바뀌는 칸은 **연손익·최대낙폭·변동성** 셋뿐이다.
    sleeves = []
    for s in sleeves_meta:
        d = per_cost[1.0][s["key"]]
        sd = al.pstdev(d)
        k = round((al.TARGET_SIGMA / sd) if sd > 0 else 1.0, 6)
        scaled = [round(x * k, 6) for x in d]
        # ★`daily` 는 **원래 크기**다 — 결합 북이 그것으로 섞였으므로 항등식
        #  (합산 == Σ 비중 × 손익)이 이 배열 위에서 선다. 표·그림이 쓰는 것은
        #  `dailyScaled` 다. 화면에서 곱하면 집계가 두 곳에 산다.
        sleeves.append({**s, "daily": d, "dailyScaled": scaled,
                        "metrics": metrics(scaled),
                        "displayScale": k,
                        "nativeMetrics": metrics(d)})

    # ── 폭포 — 선택 변형의 **전 기간** 원천 ────────────────────────────────
    idx = {d: i for i, d in enumerate(dates)}

    def waterfall(variant) -> dict:
        c = variant["cost"]
        b = rv_buckets[c]
        bd = [str(x) for x in b["_dates"]]
        wv = variant["weights"]

        def pick(col):
            if b[col] is None:
                return None
            m = dict(zip(bd, [float(x) for x in b[col].to_numpy()]))
            return sum(m.get(d, 0.0) * wv["rv"][idx[d]] for d in dates)

        # MR·모멘텀은 제 엔진이 `mtm/carry/cost` 까지만 가른다 ⇒ 금리·캐리로만 싣고
        # 크레딧·베이시스 칸은 **구성상 0**(모멘텀) 또는 **null**(MR)이다.
        mom_cost = sum((per_cost[c]["momentum"][i]
                        - on(mom["dates"], mom["gross"])[i]) * wv["momentum"][i]
                       for i in range(len(dates)))
        mr_cost = sum((per_cost[c]["mr"][i] - on(mr["dates"], mr["gross"])[i])
                      * wv["mr"][i] for i in range(len(dates)))
        rv_cost = pick("cost") or 0.0
        total = sum(variant["daily"])
        cost = rv_cost + mom_cost + mr_cost
        cs, ba = pick("creditSpread"), pick("basis")
        carry = pick("carryRoll") or 0.0
        rate = total - carry - cost
        return {
            "rate": round(rate, 2), "carryRoll": round(carry, 2),
            "creditSpread": (None if cs is None else round(cs, 2)),
            "basis": (None if ba is None else round(ba, 2)),
            "cost": round(cost, 2), "total": round(total, 2),
            "note": ("크레딧 스프레드·베이시스 칸은 **RV 몫만**이에요 — 모멘텀은 "
                     "IRS 아웃라이트라 구성상 0 이고, MR 은 엔진이 그보다 더 "
                     "쪼개지 않아 그 두 칸에 안 실려요."),
        }

    for v in variants:
        v["waterfall"] = waterfall(v)

    best = max((v for v in variants if v["metrics"]["calmar"] is not None),
               key=lambda v: v["metrics"]["calmar"])

    body = {
        "generated": dt.date.today().isoformat(),
        "mode": "backtest",
        "inSample": True,
        "window": {"start": dates[0], "end": dates[-1], "days": len(dates),
                   "floor": FLOOR},
        "dates": dates,
        "keys": keys,
        "sleeves": sleeves,
        "variants": variants,
        "defaultVariant": "A@1.0",
        "bestByCalmar": best["id"],
        "buckets": [{"key": k, "label": at.LABELS[k]} for k in at.BUCKETS],
        "assumptions": al.ASSUMPTIONS,
        "sameScale": (
            "슬리브 단독 줄은 결합 북과 **같은 사전 변동성**(일간 σ {:,.0f}원)으로 "
            "맞춰서 보여줘요 — 안 맞추면 크기 차이가 성적 차이로 읽혀요. "
            "Calmar 는 척도 불변이라 **안 바뀌어요**; 바뀌는 건 연손익·최대낙폭·"
            "변동성 세 칸이에요."
            .format(al.TARGET_SIGMA)),
        "honesty": {
            "sample": "표본내",
            "calmarDefn": "Calmar = 연손익 ÷ |최대낙폭| (둘 다 원)",
            "rvBasis": ("RV 손익의 금리 칸은 **국고−IRS 베이시스가 거의 다**예요 — "
                        "실측 분산 몫 102.4%(크레딧 스프레드 38.1%, 둘이 서로 상쇄). "
                        "크레딧 북이라고 읽으면 안 돼요. 폭포의 그 칸이 이 사실이에요."),
            "mrSelection": ("MR 조건은 2025-12-02~2026-12-02 격자에서 골랐어요. 창이 "
                            "그보다 앞까지 가니 앞 구간은 **미래를 본 문턱**으로 돈 거예요."),
            "mrSource": ("MR 만 PF0 원천이 아니에요 — PF0 의 MR 레인이 2026-09-16 에 "
                         "멈춰서, 「오늘까지」를 지키려고 Rateslab 25계열을 썼어요."),
            "momentumFresh": ("모멘텀은 거시 사본이 2026-09-07→12-02 로 갱신된 뒤 다시 "
                              "구웠어요. 겹치는 2,388봉은 **0원 차이**, 새로 생긴 60봉 "
                              "합이 −2,910,332원이에요."),
            "noDenominator": ("원화 손익이에요. AUM 이 없어서 퍼센트 수익률을 만들려면 "
                              "자본을 지어내야 해요 — 안 지어냈어요."),
        },
    }
    # ★별표를 **여기 한 자리**에서 걷는다 — 화면이 마크다운을 안 그린다.
    body = _plain(body)
    body["hash"] = digest(body)
    return body


def main(argv: list[str]) -> int:
    sys.path.insert(0, str(BACKEND))
    body = build()
    text = json.dumps(body, ensure_ascii=False, sort_keys=True, indent=1) + "\n"
    if "--stdout" in argv:
        sys.stdout.write(text)
        return 0
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(text, encoding="utf-8", newline="\n")
    print("wrote {} ({:,} bytes)".format(OUT_PATH, len(text.encode("utf-8"))))
    w = body["window"]
    print("window {} ~ {} ({}봉) · hash {}".format(
        w["start"], w["end"], w["days"], body["hash"][:16]))
    print("\n  {:<18}{:>14}{:>14}{:>10}{:>14}{:>9}{:>9}".format(
        "", "연손익", "최대낙폭", "회복", "변동성", "회전율", "Calmar"))
    for s in body["sleeves"]:
        m = s["metrics"]
        print("  {:<18}{:>14,.0f}{:>14,.0f}{:>10}{:>14,.0f}{:>9}{:>9}".format(
            s["label"], m["annPnl"], m["maxDrawdown"],
            ("회복안됨" if m["recovery"] is None else m["recovery"]),
            m["annVol"], "-", m["calmar"]))
    for v in body["variants"]:
        m = v["metrics"]
        print("  {:<18}{:>14,.0f}{:>14,.0f}{:>10}{:>14,.0f}{:>9}{:>9}".format(
            v["id"], m["annPnl"], m["maxDrawdown"],
            ("회복안됨" if m["recovery"] is None else m["recovery"]),
            m["annVol"], v["turnover"], m["calmar"]))
    print("\n  Calmar 1등: {}".format(body["bestByCalmar"]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
