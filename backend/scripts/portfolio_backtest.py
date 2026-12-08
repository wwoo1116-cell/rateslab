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

    A Composite        슬리브를 주간 사전 변동성 동일로 섞는다
    C + 변동성 타이밍   거기에 북 전체 총위험을 목표 변동성에 맞춘다

B(신호 통합)는 **뺐다**(지시). AI 배분기도 없다. 배분 층의 산술은 전부
`scripts/pf0/allocate.py` 이고 시험이 따로 잠근다(`tests/test_allocate.py`).

## 세 슬리브가 **같은 모양**으로 들어온다 [2026-12-03 개정]

    buckets  {엔진 버킷: 일별}  — 비용 전. 합이 그 봉의 엔진 손익이다
    cost1    일별 비용(**음수**, 1.0배)
    dv01     일별 **총 DV01**(₩/bp, 음이 아니다)

⇒ 어느 배수에서도  `손익 = Σ 버킷 + m × cost1`  이다. 폭포는 그 식을 **그대로**
비중으로 가중해 더한 것이라 막대의 합이 **총계와 원 단위로 닫힌다**. 비용은 엔진
밖이다(엔진에 비용 고리가 없다 — `rateslab` 머리의 그 절): RV 는 `costs.yaml` 의
왕복 bp, MR·모멘텀은 제 등록 엔진이 이미 뺀 그 칸이다.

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
METHODS = (("A", "A Composite", False),
           ("C", "C 변동성 타이밍", True))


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
        # ★낙폭은 **음수**로 내보낸다 [OWNER 2026-12-03] — 적재물 둘과 타입과
        #  화면이 한 규약을 쓴다. `_mdd` 는 안에서 크기를 돌려주므로 **여기서**
        #  뒤집는다. ⚠아래 칼마가 그 부호에 걸린다(`mdd > 0` 이 영영 거짓이 되어
        #  칼마 열이 통째로 비고, `best = max(...)` 가 빈 열에서 터진다) —
        #  그래서 분모를 `abs` 로 적고 문턱을 `!= 0` 으로 둔다. 둘은 한 몸이다.
        "maxDrawdown": round(-mdd, 2),
        "annVol": round(al.pstdev(daily) * math.sqrt(BARS), 2),
        # MDD 가 0 이면 **null** — 「무한히 좋다」가 아니라 못 잰 것이다.
        "calmar": (round(ann / abs(mdd), 3) if mdd != 0 else None),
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
#
# 슬리브 셋이 **같은 모양**으로 들어온다 [2026-12-03 개정 — 폭포가 안 닫히던 자리]:
#
#     dates    그 슬리브의 봉
#     buckets  {엔진 버킷: 일별}   — 비용 **전**. 합이 그 봉의 엔진 손익이다.
#     cost1    일별 비용(**음수**, 1.0배)   — 비용 배수 m 에서 `m × cost1`
#     dv01     일별 **총 DV01**(₩/bp, 음이 아니다)
#
# 그래서 어느 비용 배수에서도  `손익 = Σ 버킷 + m × cost1`  이고, 폭포는 그
# 식을 **그대로** 비중으로 가중해 더한 것이다 — 두 곳에 산술이 없다.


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

    ★이 그림은 **구성상 거의 1/3** 이다(되맞추는 날은 정확히). 그래서 오너가
     DV01 쌓기 그림으로 갈아타는 것이고, 이 수는 툴팁과 축 각주로 남는다.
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


def _bucket_cols(f, rl) -> dict:
    """엔진 표 → `{버킷: 일별 리스트}`. **있는 칸만** 싣는다(0 으로 안 채운다)."""
    return {b: [float(x) for x in f[b].to_numpy()] for b in rl.BUCKETS
            if b in f.columns}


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

    비용은 **엔진 밖**이다(`rateslab` 머리) — 등록 엔진이 이미 뺀 그 칸
    (`native_pnl − native_gross`)을 `cost1` 로 들고 와서 배수가 거기만 탄다.
    """
    from scripts.pf0 import adapter_momentum as am
    from scripts.pf0 import rateslab as rl

    raw = am.load(end=None)
    pos = raw.drop_duplicates("date").set_index("date")
    nat = pos["native_pnl"].astype(float).dropna().sort_index()
    nat_gross = pos["native_gross"].astype(float).reindex(nat.index).fillna(0.0)
    reg_cost = (nat - nat_gross).reindex(nat.index).fillna(0.0)

    eng, diag = rl.momentum_engine(raw)
    idx = [d for d in nat.index if d in eng.index]
    #: **총 DV01** — 쌓아 그리므로 부호를 지운다(`abs`). 날마다 상품을 더한다.
    dv = raw.groupby("date")["dv01_krw_per_bp"].apply(lambda s: s.abs().sum())
    return {
        "key": "momentum", "label": "Momentum",
        "sub": "등록 IRS 50/50 — 추세 0.5 + 네 테마 각 0.125 · 2026-11-30 재등록 · 재적합 없음",
        "dates": list(idx),
        "buckets": _bucket_cols(eng.loc[idx], rl),
        "cost1": [float(x) for x in reg_cost.reindex(idx).fillna(0.0).to_numpy()],
        "dv01": [float(x) for x in dv.reindex(idx).fillna(0.0).to_numpy()],
        "diag": diag,
    }


def mr_sleeve(*, since: str) -> dict:
    """MR 25계열 — **전부** 엔진 실가격이다 [2026-12-03 개정].

    ## IRC-∗ / IRF-∗ 열두 계열이 연구 계산값에서 나왔다

    `app/main.py::_mr_real_accounting` 은 `kind not in ("bss","fut","fsw")` 에서
    `False` 를 돌려주고, 그 한 줄 때문에 커브 여덟·플라이 넷이 엔진 근사로
    남아 `engineNote` 를 달고 있었다. **엔진은 그 상품을 안다 — id 만 다르다**
    [OWNER 2026-12-03]: 접두어를 떼면 `3Y-10Y`·`2Y-5Y-10Y` 가 그대로
    `backtest._legs_for` 의 스프레드·플라이다. 그 사상을 **부르는 쪽**
    (`rateslab.mr_combo_engine`)에서 하므로 `app/` 는 한 글자도 안 바뀐다.

    못 재는 계열이 생기면 **그 계열만** 연구 계산값으로 남고 `approxIds` 에
    오른다 — 조용히 떨구지도, 지어내지도 않는다.

    ## 성분은 **엔진이 봉에 실은 그 칸**이다

    실가격 회계는 `mtm·barCarry·barRolldown·barFunding·barCost` 를 싣고
    (`_mr_real_accounting` 의 「줄이 가로로 더해진다」), 연구 회계는
    `mtm·barCarry·barCost` 셋을 싣는다(`mrbacktest` — 「셋의 합이 dailyPnl」).
    어느 쪽이든 **합이 그 봉의 손익**이라 폭포가 닫힌다. 그 항등을 이 함수가
    봉마다 실제로 잰다(`assert`) — 엔진이 칸을 하나 더 실으면 여기서 터진다.
    """
    from app import main as app_main
    from app import mrplan as mrp
    from scripts.pf0 import rateslab as rl

    #: 봉 → 성분 → 돈(비용 전) · 봉 → 비용(음수) · 봉 → 총 DV01
    by: dict[str, dict[str, float]] = {}
    cost: dict[str, float] = {}
    dv01: dict[str, float] = {}
    ids: list[str] = []
    real_ids: list[str] = []
    approx_ids: list[str] = []
    blocked: dict[str, str] = {}
    for f in sorted(CACHE_DIR.glob("mr-plan-1y-*.json")):
        row = (json.loads(f.read_text(encoding="utf-8")).get("payload") or {})
        sid, cond = row.get("id"), row.get("cond")
        if not sid or not cond:
            continue
        ids.append(sid)
        leg = app_main._mr_plan_leg(sid, cond, accounting=True)
        pts = leg["r"]["points"]
        real = bool(leg["real"])
        comb = None
        if not real and leg["kind"] in rl.MR_COMBO:
            try:
                comb, _d = rl.mr_combo_engine(sid, leg["kind"], leg["r"],
                                              since=since, notional=mrp.NOTIONAL)
            except rl.BlockedLeg as exc:
                blocked[sid] = str(exc)
            else:
                real = True
        (real_ids if real else approx_ids).append(sid)
        #: DV01 은 **회계와 무관**하다 — 「그 봉에 얼마를 들고 있었나」다.
        #: 명목 노브가 ₩/bp 라 `|포지션| × 노브` 가 그대로 그 계열의 DV01 이다.
        for p in pts:
            d = p["date"]
            dv01[d] = dv01.get(d, 0.0) + abs(int(p["position"])) * mrp.NOTIONAL
        if comb is not None:
            for d in comb.index:
                cur = by.setdefault(d, {})
                for b in rl.BUCKETS:
                    if b in comb.columns:
                        cur[b] = cur.get(b, 0.0) + float(comb.at[d, b])
                cost[d] = cost.get(d, 0.0) + float(comb.at[d, "cost"])
            continue
        for p in pts:
            d = p["date"]
            cur = by.setdefault(d, {})
            tot = 0.0
            for src, b in (("mtm", "rate"), ("barCarry", "carry"),
                           ("barRolldown", "rolldown"), ("barFunding", "funding")):
                v = float(p.get(src) or 0.0)
                tot += v
                if v:
                    cur[b] = cur.get(b, 0.0) + v
            c = float(p["barCost"])
            cost[d] = cost.get(d, 0.0) + c
            # ★성분의 합이 그 봉의 손익과 **같아야 한다**. 안 같으면 엔진이 이
            #  파일이 모르는 칸을 실은 것이고, 그대로 두면 폭포가 조용히 안 닫힌다.
            assert abs(tot + c - float(p["dailyPnl"])) < 1e-6, (sid, d, tot, c)
    if not ids:
        raise SystemExit("MR 계획면 캐시가 없습니다 — `/api/mr/plan` 을 먼저 열어 주세요.")
    dates = sorted(by)
    names = [b for b in rl.BUCKETS if any(b in c for c in by.values())]
    return {
        "key": "mr", "label": "MR",
        "sub": "평균회귀 25계열 동일가중 — 조건은 2025-12-02~2026-12-02 격자에서 고름(표본내)",
        "dates": dates,
        "buckets": {b: [by[d].get(b, 0.0) for d in dates] for b in names},
        "cost1": [cost.get(d, 0.0) for d in dates],
        "dv01": [dv01.get(d, 0.0) for d in dates],
        "n": len(ids),
        "realIds": real_ids,
        "approxIds": approx_ids,
        "blocked": blocked,
    }


def rv_sleeve() -> dict:
    """RV — **Rateslab 엔진**(민평 + 스왑)이 가격한다.

    월초 보유마다 `cashbond.book_recon`(현금채권 매수) + `backtest.book_recon`
    (IRS 헤지)이 실제로 값매기고, 비용만 종전 자리에서 온다 — 엔진에 비용
    고리가 없다(`rateslab` 머리의 그 절).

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

    ★엔진 가격은 **비용과 무관**하므로 한 번만 돈다 — 비용 배수 셋이 같은 표를
     쓴다(`cost1` 에 배수를 곱할 뿐이다).
    """
    from scripts.pf0 import adapter_rv as arv
    from scripts.pf0 import rateslab as rl

    pos = arv.load()
    f, diag = rl.rv_engine(pos)
    dates = [str(x) for x in f.index]
    #: `cost_series` 는 **양수**(빼는 값)다 — 셋을 한 규약으로 묶느라 음수로 돌린다.
    cost1 = rl.cost_series(pos, 1.0).reindex(f.index).fillna(0.0)
    dv = pos.groupby("date")["dv01_krw_per_bp"].apply(lambda s: s.abs().sum())
    return {
        "key": "rv", "label": "RV",
        "sub": ("크레딧 싼 3칸 매수(순위 앵커 KDB) · IRS 테너 매칭 DV01 헤지 · "
                "월초 리밸런스"),
        "dates": dates,
        "buckets": _bucket_cols(f, rl),
        "cost1": [-float(x) for x in cost1.to_numpy()],
        "dv01": [float(x) for x in dv.reindex(dates).fillna(0.0).to_numpy()],
        "diag": diag,
    }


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
    from scripts.pf0 import rateslab as rl

    sl = {s["key"]: s for s in (rv_sleeve(), mr_sleeve(since=FLOOR),
                                momentum_sleeve())}
    keys = ["rv", "mr", "momentum"]

    # ── 공통 창 = 교집합 ∩ [FLOOR, ∞) ─────────────────────────────────────
    common = set.intersection(*(set(sl[k]["dates"]) for k in keys))
    dates = sorted(d for d in common if d >= FLOOR)
    if not dates:
        raise SystemExit("공통 창이 비었습니다.")
    assert dates[0] >= FLOOR, dates[0]
    n = len(dates)

    def on(key: str, values) -> list[float]:
        m = dict(zip(sl[key]["dates"], values))
        return [float(m[d]) for d in dates]

    #: 슬리브마다 **엔진 버킷**(비용 전)·비용(1.0배, 음수)·총 DV01 — 창 위에서.
    bucket = {k: {b: on(k, v) for b, v in sl[k]["buckets"].items()} for k in keys}
    cost1 = {k: on(k, sl[k]["cost1"]) for k in keys}
    dv01n = {k: on(k, sl[k]["dv01"]) for k in keys}
    eng_gross = {k: [sum(bucket[k][b][i] for b in bucket[k]) for i in range(n)]
                 for k in keys}

    #: 막대 차례 = 엔진 버킷 차례 + **비용 맨 끝**. 있는 칸만 선다.
    bar_keys = [b for b in rl.BUCKETS
                if any(b in bucket[k] for k in keys)] + ["cost"]

    # ★`engineNote` = **봉쇄 규약의 그 문구 그대로**다 [지시 — "exactly"]. 어느
    #  계열이 못 쟀는지는 **이 자리에 안 적는다**: 문구가 길어지면 화면이 그것을
    #  툴팁 한 줄로 못 세우고, 무엇보다 지시가 못박은 문장이라 손대면 그 계약이
    #  깨진다. 못 잰 계열의 목록은 굽는 쪽 로그와 인계 보고가 진다.
    #
    #  전부 엔진으로 잰 슬리브는 `null` 이다(빈 문자열이 아니다 — 빈 문자열은
    #  「적을 말이 있는데 비었다」로 읽힌다).
    mr = sl["mr"]
    mr_note = rl.ENGINE_NOTE if mr["approxIds"] else None
    if mr["approxIds"]:
        print("  [engineNote] MR {}/{}계열이 연구 계산값입니다: {}".format(
            len(mr["approxIds"]), mr["n"], "·".join(mr["approxIds"])))
        for sid, why in sorted(mr["blocked"].items()):
            print("    봉쇄 {}: {}".format(sid, why))
    else:
        print("  [engineNote] MR {}계열 **전부** 엔진 실가격입니다.".format(mr["n"]))
    sleeves_meta = [
        {"key": "rv", "label": sl["rv"]["label"], "sub": sl["rv"]["sub"],
         "engineNote": None,
         # ★폭포에서 **빼낸** 그 사실 [지시 2026-12-03]. 막대가 아니라 이 줄로
         #  산다 — 선형 분해는 엔진의 전면 재평가와 같은 양이 아니라서 막대로
         #  세우면 합이 안 닫혔다(그게 이번에 고친 결함이다).
         "basisNote": ("RV 손익의 금리 칸은 국고−IRS 베이시스가 거의 다예요 — "
                       "실측 분산 몫 102.4%(크레딧 스프레드 38.1%, 둘이 서로 "
                       "상쇄). 크레딧 북이라고 읽으면 안 돼요.")},
        {"key": "mr", "label": mr["label"], "sub": mr["sub"],
         "engineNote": mr_note, "basisNote": None},
        {"key": "momentum", "label": sl["momentum"]["label"],
         "sub": sl["momentum"]["sub"], "engineNote": None, "basisNote": None},
    ]

    # ── 비용 배수마다 슬리브 일별 손익 ────────────────────────────────────
    #
    # ★**저장하는 자릿수로 먼저 둥글린다.** 면은 이 수만 갖고 결합을 재현해야
    #  한다(시험 ②). 결합한 뒤에 둥글리면 둘이 몇 원씩 어긋난다.
    per_cost = {c: {k: [round(eng_gross[k][i] + c * cost1[k][i], 6)
                        for i in range(n)] for k in keys} for c in COSTS}

    # ── 변형 여섯 ─────────────────────────────────────────────────────────
    #: 변형별 **명목 배수**와 **총위험 배율** — 폭포·DV01 이 이 둘을 쓴다.
    #: 페이로드의 `weights` 는 위험 몫이라 이 수가 아니다(`risk_shares` 머리).
    mults: dict[str, dict[str, list[float]]] = {}
    books: dict[str, list[float]] = {}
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
            books[vid] = st["mult"]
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
                # ★쌓아 그리는 DV01 — 그 변형이 **실제로 들고 있던** ₩/bp 다:
                #  슬리브의 총 DV01 × 명목 배수 × 그날의 총위험 배율. 셋 다
                #  음이 아니라 합이 곧 북의 총 DV01 이다(쌓기가 말이 된다).
                "dv01": {k: [round(dv01n[k][i] * w["w"][k][i] * st["mult"][i], 2)
                             for i in range(n)] for k in keys},
                # C 만 총위험 배율이 1 이 아니다. A 는 **null** 이다 — 0 이나
                # 1 의 배열을 적으면 화면이 「재 봤더니 1 이었다」로 읽는다.
                # (A 에서 배율을 움직이는 것은 스톱뿐이고 `stopDate` 가 말한다.)
                # 9자리로 둥근다 — 배율은 「6자리 gross x {1, 0.5}」라
                # 7자리가 상한이고, 둥글어도 수가 안 바뀐다(폭포는 날것을 쓴다).
                "riskScale": ([round(x, 9) for x in st["mult"]] if vt else None),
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
    def _scaled(d: list[float]) -> tuple[float, list[float]]:
        sd = al.pstdev(d)
        # ★배율은 **9자리**로 둥근다 [고침 2026-12-08]. 6자리였을 때는 둥글기
        #  오차가 배율 크기에 반비례해서, 배율이 0.034 쯤으로 커지자 맞춰진
        #  변동성이 1.5e-5 만큼 흩어졌다(실측 189원 / 15.87억) — `test_12` 의
        #  1e-5 문턱을 넘겼다. 문턱은 그대로 두고 **수를 더 정확히** 적는다.
        #  ★이 배율은 `bookpipe_build.own_cost_shift` 가 정규화 비용을 네이티브로
        #   되돌리는 환산자이기도 하다. 거기서도 더 정확해진다.
        k = round((al.TARGET_SIGMA / sd) if sd > 0 else 1.0, 9)
        return k, [round(x * k, 6) for x in d]

    sleeves = []
    for s in sleeves_meta:
        d = per_cost[1.0][s["key"]]
        k, scaled = _scaled(d)
        # ★`daily` 는 **원래 크기**다 — 결합 북이 그것으로 섞였으므로 항등식
        #  (합산 == Σ 비중 × 손익)이 이 배열 위에서 선다. 표·그림이 쓰는 것은
        #  `dailyScaled` 다. 화면에서 곱하면 집계가 두 곳에 산다.
        #  `metricsByCost` 는 비용 배수마다 **따로 맞춘** 같은 척도의 지표다
        #  (슬리브도 비용을 타므로 — MR·모멘텀은 비용 칸만, RV 는 엔진 비용).
        sleeves.append({**s, "daily": d, "dailyScaled": scaled,
                        "metrics": metrics(scaled),
                        "displayScale": k,
                        "nativeMetrics": metrics(d),
                        "metricsByCost": {
                            str(c): metrics(_scaled(per_cost[c][s["key"]])[1])
                            for c in COSTS}})

    # ── 폭포 — **엔진 자신의 분해**뿐이다 [지시 2026-12-03] ────────────────
    #
    # 종전 판은 PF0 의 **선형** 분해(크레딧 스프레드 / 베이시스)를 엔진의
    # **잔차** 금리 칸 옆에 세웠다. 두 양이 같은 물건이 아니라 막대가 총계로
    # 안 더해졌고, 각주가 그 사실을 적는 것으로 때우고 있었다. 지금은
    # 「막대는 엔진 버킷만」이고 그래서 **합이 총계와 원 단위로 닫힌다.**
    #
    # 식은 슬리브 손익의 식을 **그대로** 가중한 것이다:
    #     손익_k(i) = Σ_b 버킷_k,b(i) + c · 비용_k(i)
    #     북(i)     = Σ_k 명목배수_k(i) · 손익_k(i) · 총위험배율(i)
    # ⇒ 막대_b = Σ_k Σ_i 명목배수_k(i) · 총위험배율(i) · 버킷_k,b(i)
    #   두 곳에 산술이 없으므로 안 닫히려면 산술이 틀려야 한다.
    def waterfall(v) -> dict:
        c = v["cost"]
        wv, bk = mults[v["id"]], books[v["id"]]
        acc = {b: 0.0 for b in bar_keys}
        for k in keys:
            for i in range(n):
                fac = wv[k][i] * bk[i]
                if fac == 0.0:
                    continue
                for b, series in bucket[k].items():
                    acc[b] += fac * series[i]
                acc["cost"] += fac * c * cost1[k][i]
        return {
            "bars": [{"key": b, "label": rl.LABELS[b], "value": round(acc[b], 2)}
                     for b in bar_keys],
            "total": round(sum(v["daily"]), 2),
            "note": ("막대는 **엔진 자신의 분해**예요 — 평가(금리)·캐리·롤다운·"
                     "개시는 Rateslab 가 센 칸이고, 거래비용만 엔진 밖이에요"
                     "(엔진에 비용 고리가 없어요). 그래서 막대의 합이 총계와 "
                     "**원 단위로 닫혀요**. 「평가」는 **잔차**예요 — 이름 붙은 "
                     "칸을 뺀 나머지라, 엔진이 성분마다 따로 반올림해도 줄이 "
                     "가로로 더해져요."),
        }

    for v in variants:
        v["waterfall"] = waterfall(v)

    best = max((v for v in variants if v["metrics"]["calmar"] is not None),
               key=lambda v: v["metrics"]["calmar"])

    body = {
        "generated": dt.date.today().isoformat(),
        "mode": "backtest",
        #: 손익을 **누가 셌는가** — 이 면의 수는 데스크의 Rateslab 엔진이 센 것이다
        #: (`cashbond.book_recon` · `backtest.book_recon` · MR 은 실가격 회계 +
        #: 커브·플라이 열둘은 `rateslab.mr_combo_engine`).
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
        #: 폭포 막대의 정의 — **실제로 선 막대**에서 난다(따로 적으면 갈린다).
        "buckets": [{"key": b, "label": rl.LABELS[b]} for b in bar_keys],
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
            "모멘텀은 부호가 뒤집히는 날, MR 은 거래마다예요. 주간 재배분은 일별 "
            "손익 계열의 되가중이라(손익이 명목에 선형이에요) 이음매가 아니에요. "
            "이음매마다 **개시 하룻밤**이 붙는데, 날마다 끊으면 그 몫이 손익을 "
            "삼켜요.",
            "DV01 그림은 **총 DV01**이에요(부호를 지운 합) — 쌓아 그리니까요. "
            "`위험 비중은 매주 1/3씩 동일`이라 위험 몫 그림은 되맞추는 날 "
            "구성상 1/3 이고, 벌어지는 것은 주 중간과 버퍼로 건너뛴 주뿐이에요.",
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
                        "크레딧 북이라고 읽으면 안 돼요. ★이 사실은 **폭포의 막대가 "
                        "아니에요** — 선형으로 가른 양이라 엔진의 전면 재평가와 같은 "
                        "물건이 아니고, 막대로 세우면 합이 총계와 안 닫혀요. RV 줄의 "
                        "설명으로만 살아요. 그리고 **순위의 앵커는 국고가 아니라 "
                        "특은채(KDB)**예요 — 이 슬리브가 고르는 네 섹터(은행채·회사채·"
                        "카드·기타금융)가 `rv.SPREAD_BASE` 에서 KDB 대비로 묶여 있어요. "
                        "북에는 앵커 **다리가 없어요**(크레딧 매수 + IRS 페이뿐이에요) "
                        "— 현금채권은 매수만 되니까 국고 매도 다리는 애초에 못 세워요."),
            "mrEngine": ("MR 25계열이 **전부** 엔진 실가격이에요. 커브 여덟·플라이 "
                         "넷은 `_mr_real_accounting` 이 안 받는 종류라 연구 계산값이었는데, "
                         "엔진이 그 상품을 **접두어를 뗀 id**(`3Y-10Y`·`2Y-5Y-10Y`)로 "
                         "이미 알고 있어서 그 사상만 부르는 쪽에서 했어요 — 가치 산술은 "
                         "한 글자도 안 바꿨어요."),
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

    # ── 같은 척도 · 비용 배수 셋 [지시 2026-12-03] ─────────────────────────
    #   슬리브 줄도 비용을 탄다(MR·모멘텀은 비용 칸만, RV 는 엔진 비용) ⇒
    #   배수마다 **따로** 같은 척도에 맞춘 지표를 적는다(`metricsByCost`).
    print("\n  ── 같은 척도(일간 σ 100만원) · 비용 배수별 ──")
    print("  {:<18}{}".format("", "".join(
        "{:>32}".format("{}x".format(c)) for c in COSTS)))
    print("  {:<18}{}".format("", "".join(
        "{:>12}{:>12}{:>8}".format("연손익", "최대낙폭", "Calmar") for _ in COSTS)))
    for s_ in body["sleeves"]:
        cells = ""
        for c in COSTS:
            m = s_["metricsByCost"][str(c)]
            cells += "{:>12,.0f}{:>12,.0f}{:>8}".format(
                m["annPnl"], m["maxDrawdown"], m["calmar"])
        print("  {:<18}{}".format(s_["label"], cells))
    for mid, mlabel, _vt in METHODS:
        cells = ""
        for c in COSTS:
            v = next(x for x in body["variants"]
                     if x["method"] == mid and x["cost"] == c)
            m = v["metrics"]
            cells += "{:>12,.0f}{:>12,.0f}{:>8}".format(
                m["annPnl"], m["maxDrawdown"], m["calmar"])
        print("  {:<18}{}".format(mlabel, cells))

    # ── 폭포가 닫히는가 — 여섯 변형 전부 [지시: 원 단위] ──────────────────
    print("\n  폭포 합 − 총계 (원):")
    for v in body["variants"]:
        wf = v["waterfall"]
        gap = sum(b["value"] for b in wf["bars"]) - wf["total"]
        print("    {:<8}{:>14,.4f}   막대 {}".format(
            v["id"], gap, "·".join(b["key"] for b in wf["bars"])))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
