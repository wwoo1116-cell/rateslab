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


def risk_shares(keys: list[str], dates: list[str], daily: dict[str, list[float]],
                mult: dict[str, list[float]]) -> dict[str, list[float]]:
    """명목 배수 → **위험 몫**. 날마다 셋을 더하면 1 이다 [출력 계약].

    ## 왜 명목이 아니라 위험인가

    `allocate.weights` 가 내는 수는 **명목 배수**(`TARGET_SIGMA / σ`)다. 그것을
    정규화해 그리면 「모멘텀 85%」 같은 그림이 나오는데, 그건 **명목의 몫**이고
    배분 규칙이 맞추려는 양이 아니다 — 변동성이 작은 슬리브가 같은 위험을 지려면
    명목이 커야 하므로, 그 85%는 「모멘텀에 위험이 쏠렸다」가 아니라 **「모멘텀이
    제일 조용하다」**는 뜻이다. 둘을 같은 글자로 적으면 화면이 거꾸로 읽힌다.

    위험 몫은 **사전 변동성 기여**의 비율이다:

        몫_k(i) = |배수_k(i)| · σ_k(i)  ÷  Σ_j |배수_j(i)| · σ_j(i)

    σ 는 `allocate._sigma_before` — **그날을 안 보는** 그 창이다(사전 규율).
    되맞추는 날에는 배수가 `TARGET_SIGMA/σ_k` 이므로 분자가 전부 `TARGET_SIGMA`
    로 같아져 **몫이 정확히 1/3** 이다(그게 「사전 변동성 동일」의 정의다).
    주 중간과 버퍼로 건너뛴 주에는 배수가 지난주 것인데 σ 는 오늘 것이라 몫이
    1/3 에서 **벗어난다** — 그 벌어짐이 이 그림이 말하는 것이다.

    ⚠분모가 0 인 날(창 첫 주 — 되돌아볼 봉이 없어 σ 가 전부 0)은 **고르게**
     나눈다. 그날은 아무것도 안 들고 있어서 위험이 없는데, 계약이 「날마다 합이
     1」이라 0 셋을 적을 수 없다. 「위험이 셋에 고르게 있다」가 아니라 **「나눌
     위험이 없다」**는 뜻이고, 그 며칠의 손익은 0 이다.
    """
    from scripts.pf0 import allocate as al

    out = {k: [0.0] * len(dates) for k in keys}
    for i in range(len(dates)):
        c = {k: abs(mult[k][i]) * al._sigma_before(daily[k], i, al.VOL_LOOKBACK)
             for k in keys}
        tot = sum(c.values())
        for k in keys:
            out[k][i] = round((c[k] / tot) if tot > 0 else 1.0 / len(keys), 6)
    return out


def momentum_sleeve() -> dict:
    """등록 IRS 모멘텀 — **Rateslab 엔진**으로 다시 가격한다.

    ## 어느 모멘텀 북인가 [실측으로 가름 2026-12-03]

    등록된 모멘텀 북이 **둘**이고 둘은 다른 상품을 친다:

      A `app/momentum.py` — **국채선물** 3Y/10Y, 추세+거시 50/50
      B `scripts/pf0/adapter_momentum` — **IRS** 3Y/10Y, 추세 0.5 + 네 테마 0.125

    여기서 쓰는 것은 **B** 다. 까닭은 A 가 창을 못 채운다는 **실측**이다:
    `momentum.build_book` 이 `p["t"] <= FREEZE` 로 자르고(`momentum.py:416`)
    `FREEZE = "2026-09-08"` 이라, 2026-12-02 로 끝나는 창의 **마지막 한 분기가
    통째로 빈다**. 게다가 A 의 등록 각주가 스스로 「2026-09-15 에 따로 동결된
    IRS 모멘텀 슬리브는 계기도 거시 다리 구성도 다른 **별개의 북**이고 여기
    숫자로 그 북을 읽지 말라」고 적는다(`momentum.py:323`) — 그 «별개의 북» 이
    바로 B 이고, PF0 가 처음부터 소비하는 쪽이다.

    ⚠**모멘텀 규칙은 동결이다** — 읽기만 하고 재적합하지 않는다. 바꾼 것은
     「얼마」(회계)뿐이고 「언제·얼마나」(신호·크기)는 한 글자도 안 건드렸다.

    ## `net`/`gross` 의 뜻이 바뀌었다

    `gross` 는 이제 **엔진의 비용 전 손익**이고 `net` 은 거기에 **등록된 비용**을
    한 번 얹은 것이다. 그래서 `_rescale_cost` 가 종전 그대로 돌고
    (`gross + m×(net−gross)` = 엔진손익 + m×등록비용) 비용 배수가 **등록된 비용
    칸만** 탄다 — 엔진에는 비용 고리가 없으므로(`rateslab` 머리) 그 자리가 맞다.
    """
    from scripts.pf0 import adapter_momentum as am
    from scripts.pf0 import rateslab as rl

    raw = am.load(end=None)
    pos = raw.drop_duplicates("date").set_index("date")
    nat = pos["native_pnl"].astype(float).dropna().sort_index()
    nat_gross = pos["native_gross"].astype(float).reindex(nat.index).fillna(0.0)
    #: 등록된 비용 칸(음수) — 엔진이 안 세는 것이라 등록 엔진에서 그대로 가져온다.
    reg_cost = nat - nat_gross

    eng, diag = rl.momentum_engine(raw)
    idx = [d for d in nat.index if d in eng.index]
    gross = eng.loc[idx, "total"].astype(float)
    return {
        "key": "momentum", "label": "Momentum",
        "sub": "등록 IRS 50/50 — 추세 0.5 + 네 테마 각 0.125 · 2026-11-30 재등록 · 재적합 없음",
        "dates": list(idx),
        "net": [float(x) for x in (gross + reg_cost.reindex(idx).fillna(0.0)).to_numpy()],
        "gross": [float(x) for x in gross.to_numpy()],
        "theta": [float(x) for x in eng.loc[idx, "theta"].to_numpy()],
        "diag": diag,
        "research": [float(x) for x in nat.reindex(idx).fillna(0.0).to_numpy()],
    }


def mr_sleeve() -> dict:
    from app import main as app_main

    by_net: dict[str, float] = {}
    by_gross: dict[str, float] = {}
    ids: list[str] = []
    #: 엔진 실가격으로 잰 계열 / 연구 계산값으로 남은 계열. `leg["real"]` 이 정본이다.
    real_ids: list[str] = []
    approx_ids: list[str] = []
    for f in sorted(CACHE_DIR.glob("mr-plan-1y-*.json")):
        row = (json.loads(f.read_text(encoding="utf-8")).get("payload") or {})
        sid, cond = row.get("id"), row.get("cond")
        if not sid or not cond:
            continue
        ids.append(sid)
        leg = app_main._mr_plan_leg(sid, cond, accounting=True)
        (real_ids if leg["real"] else approx_ids).append(sid)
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
        "realIds": real_ids,
        "approxIds": approx_ids,
    }


def rv_sleeve_factory():
    """RV — **Rateslab 엔진**(민평 + 스왑)이 가격한다.

    종전에는 `pf0/engine.pnl` 의 한 줄 근사(`−DV01×dy + carry − cost`)였다. 지금은
    월초 보유마다 `cashbond.book_recon`(현금채권 매수) + `backtest.book_recon`
    (IRS 헤지)이 실제로 값매기고, 이 함수는 **비용만** 종전 자리에서 얹는다 —
    엔진에 비용 고리가 없다(`rateslab` 머리의 그 절).

    ## 앵커 — 코드가 하는 것은 **KDB** 다 [불일치 보고 2026-12-03]

    브리프는 「크레딧 싼 칸을 **국고 대비** 산다」고 적었지만 화면의 지표는
    섹터마다 앵커가 갈린다(`rv.SPREAD_BASE`): MSB·KDB·SPB 는 국고 대비,
    **BD·CB1·CARD·OFB 는 특은채(KDB) 대비**다. 이 슬리브가 실제로 고르는 네
    섹터가 뒤쪽이라 **순위의 앵커는 KDB** 다.

    그리고 북에는 **앵커 다리가 아예 없다** — 「대비」는 *순위를 매기는 자*이고,
    포지션은 「크레딧 매수 + IRS 테너매칭 페이」다. 국고 **매도** 다리를 넣는
    길도 없다: `cashbond.run_backtest` 가 `direction != 1` 을 거절한다
    (`cashbond.py:427` — 「현금채권은 매수만 됩니다」, 대차료가 없어서다).
    그래서 없는 다리를 지어내지 않고 **코드가 하는 그대로** 둔다.
    """
    from scripts.pf0 import adapter_rv as arv
    from scripts.pf0 import attribute as at
    from scripts.pf0 import engine as eng
    from scripts.pf0 import rateslab as rl

    pos = arv.load()
    y = eng.yields()
    #: 엔진 가격은 **비용과 무관**하므로 한 번만 돈다(배수 셋이 같은 표를 쓴다).
    f, diag = rl.rv_engine(pos)

    def at_cost(mult: float):
        cost = rl.cost_series(pos, mult).reindex(f.index).fillna(0.0)
        p = (f["total"] - cost).dropna().sort_index()
        b = at.rv_buckets(pos, y, mult)
        # ★폭포의 **캐리·롤과 비용 칸을 엔진의 것으로 바꿔 끼운다.** `rv_buckets`
        #  가 낸 캐리는 어댑터의 근사(크레딧−RP, CD−IRS)이고, 엔진은 캐리·롤다운·
        #  개시·조달·풀투파를 실제로 센다 — 그 합이 `theta` 다. 안 바꿔 끼우면
        #  폭포의 「금리」 칸이 잔차라서 **엔진이 센 롤다운을 금리라고 적는다.**
        #  ⚠`creditSpread`·`basis` 두 칸은 **그대로 PF0 의 선형 분해**다(금리
        #   이동을 국고를 가운데 넣어 가른 항등식). 엔진의 전면 재평가와 같은
        #   양이 아니므로 둘의 합이 엔진 「금리」 칸과 꼭 맞지는 않는다 — 그
        #   사실을 폭포의 각주가 적는다.
        b["carryRoll"] = f["theta"].reindex(b["_dates"]).fillna(0.0)
        b["cost"] = -cost.reindex(b["_dates"]).fillna(0.0)
        return p, b

    return at_cost, diag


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
    rv_at, rv_diag = rv_sleeve_factory()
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

    # ★`engineNote` = **봉쇄 규약의 그 문구 그대로**다 [지시 — "exactly"]. 어느
    #  계열이 못 쟀는지는 **이 자리에 안 적는다**: 문구가 길어지면 화면이 그것을
    #  툴팁 한 줄로 못 세우고, 무엇보다 지시가 못박은 문장이라 손대면 그 계약이
    #  깨진다. 못 잰 계열의 목록은 굽는 쪽 로그와 인계 보고가 진다.
    #
    #  엔진이 못 재는 다리를 **조용히 떨구거나 지어내지 않는다** — 연구 계산값으로
    #  남기고 화면이 그렇게 적는다. 전부 엔진으로 잰 슬리브는 `null` 이다(빈
    #  문자열이 아니다 — 빈 문자열은 「적을 말이 있는데 비었다」로 읽힌다).
    from scripts.pf0 import rateslab as rl

    mr_note = rl.ENGINE_NOTE if mr["approxIds"] else None
    if mr["approxIds"]:
        print("  [engineNote] MR {}/{}계열이 연구 계산값입니다: {}".format(
            len(mr["approxIds"]), mr["n"], "·".join(mr["approxIds"])))
    sleeves_meta = [
        {"key": "rv", "label": "RV",
         "sub": ("크레딧 싼 3칸 매수(순위 앵커 KDB) · IRS 테너 매칭 DV01 헤지 · "
                 "월초 리밸런스"),
         "engineNote": None},
        {"key": "mr", "label": mr["label"], "sub": mr["sub"],
         "engineNote": mr_note},
        {"key": "momentum", "label": mom["label"], "sub": mom["sub"],
         "engineNote": None},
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
    #: 변형별 **명목 배수** — 폭포와 항등식이 쓴다. 페이로드의 `weights` 는
    #: 위험 몫이라 이 수가 아니다(`risk_shares` 머리).
    mults: dict[str, dict[str, list[float]]] = {}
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
            vid = "{}@{}".format(mid, c)
            mults[vid] = w["w"]
            variants.append({
                "id": vid, "method": mid, "cost": c,
                "label": mlabel,
                "sub": ("슬리브를 주간 사전 변동성 동일로" if not vt
                        else "거기에 북 전체 총위험을 목표 변동성에 맞춤"),
                "daily": st["daily"],
                "metrics": metrics(st["daily"]),
                "turnover": al.turnover(keys, w["w"]),
                "weights": risk_shares(keys, dates, daily, w["w"]),
                "weightBasis": "risk",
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
        # ★**명목 배수**로 싣는다 — `variant["weights"]` 는 위험 몫이라 이 자리에
        #  쓰면 안 된다(합이 1 이라 폭포가 북의 1/3 크기로 나온다).
        wv = mults[variant["id"]]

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
                     "쪼개지 않아 그 두 칸에 안 실려요. 그리고 그 두 칸은 금리 "
                     "이동을 **선형으로** 가른 값이라(국고를 가운데 넣은 항등식) "
                     "엔진이 전면 재평가로 낸 「금리 변동」 칸과 **딱 안 맞아요** "
                     "— 그 차이가 선형화 잔차예요."),
        }

    for v in variants:
        v["waterfall"] = waterfall(v)

    best = max((v for v in variants if v["metrics"]["calmar"] is not None),
               key=lambda v: v["metrics"]["calmar"])

    body = {
        "generated": dt.date.today().isoformat(),
        "mode": "backtest",
        #: 손익을 **누가 셌는가** — 이 면의 수는 데스크의 Rateslab 엔진이 센 것이다
        #: (`cashbond.book_recon` · `backtest.book_recon` · MR 은 `_mr_real_accounting`).
        #: 종전 판은 `pf0/engine.pnl` 의 한 줄 근사였고, 둘이 같은 화면에 섞이면
        #: 화면이 어느 쪽인지 말해야 한다.
        "engine": "rateslab",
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
        "assumptions": al.ASSUMPTIONS + [
            "손익은 **Rateslab 엔진**이 세요 — 현금채권은 `cashbond`, IRS 는 "
            "`backtest`, MR 은 계획면의 실가격 회계예요. 평가·캐리·롤다운·조달·"
            "풀투파가 다 들어가요.",
            "★**엔진에는 거래비용 고리가 없어요** — `backtest.py` 에 비용 항이 "
            "아예 없어요. 그래서 비용 배수(0.5·1.0·2.0배)는 엔진이 아니라 각 "
            "슬리브가 **원래 쓰던 비용 칸**에 걸려요: RV 는 `costs.yaml` 의 왕복 "
            "bp, MR·모멘텀은 제 등록 엔진이 이미 뺀 그 칸이에요. 엔진 안에 비용을 "
            "지어 넣지 않았어요.",
            "엔진 이음매는 **전략이 실제로 치는 날**에만 둬요 — RV 는 월초, "
            "모멘텀은 부호가 뒤집히는 날이에요. 주간 재배분은 일별 손익 계열의 "
            "되가중이라(손익이 명목에 선형이에요) 이음매가 아니에요. 이음매마다 "
            "**개시 하룻밤**이 붙는데, 날마다 끊으면 그 몫이 손익을 삼켜요.",
            "`weights` 는 **위험 몫**이에요(사전 변동성 기여) — 명목 비중이 "
            "아니에요. 날마다 셋을 더하면 1 이에요.",
        ],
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
                        "크레딧 북이라고 읽으면 안 돼요. 폭포의 그 칸이 이 사실이에요. "
                        "그리고 **순위의 앵커는 국고가 아니라 특은채(KDB)**예요 — "
                        "이 슬리브가 고르는 네 섹터(은행채·회사채·카드·기타금융)가 "
                        "`rv.SPREAD_BASE` 에서 KDB 대비로 묶여 있어요. 북에는 앵커 "
                        "**다리가 없어요**(크레딧 매수 + IRS 페이뿐이에요) — 현금채권은 "
                        "매수만 되니까 국고 매도 다리는 애초에 못 세워요."),
            "mrSelection": ("MR 조건은 2025-12-02~2026-12-02 격자에서 골랐어요. 창이 "
                            "그보다 앞까지 가니 앞 구간은 **미래를 본 문턱**으로 돈 거예요."),
            "mrSource": ("MR 만 PF0 원천이 아니에요 — PF0 의 MR 레인이 2026-09-16 에 "
                         "멈춰서, 「오늘까지」를 지키려고 Rateslab 25계열을 썼어요."),
            "momentumFresh": ("모멘텀은 등록된 북이 **둘**이에요. 여기 쓴 것은 "
                              "**IRS 3Y/10Y** 슬리브(2026-09-15 동결)예요 — 국채선물 "
                              "북(`app/momentum.py`)은 2026-09-08 동결일 이후를 "
                              "사전등록 잠금이 잘라내서 이 창의 **마지막 한 분기가 "
                              "통째로 비어요**. 선물 북 스스로도 「IRS 슬리브는 별개의 "
                              "북이니 여기 숫자로 읽지 말라」고 적어요. 규칙은 동결이고 "
                              "**재적합은 안 했어요** — 바꾼 건 회계뿐이에요."),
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
