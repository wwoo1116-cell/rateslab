# -*- coding: utf-8 -*-
"""결합 북 하나 — 주간 배분 파이프라인 (2026-12-04 개정).

이 파일이 `allocate.py` 를 **대체하지 않는다**. `allocate.py` 의 A/C 두 방식은
기존 화면(`/api/pf-sim/*`·백테스트 레인)이 쓰고 있으므로 그대로 둔다.
여기는 **방식이 하나뿐인 새 북**이다 — 그것이 「A/C 분기를 지운다」의 뜻이다.

## 왜 새 파일인가

`allocate.py` 는 비중만 정하고 **한도를 걸지 않는다**. `DV01_LIMIT`(1억/bp)은 리포
전체에서 정의 한 줄 말고 쓰이는 곳이 없다(진단 DIAG.md §1). 이 파일은 거꾸로
**한도가 먼저**다: 현금·순 DV01·MR 다리가 실제로 수를 깎는다.

## 층 (브리프 §4 의 순서 그대로)

    1. 전략 **사이** 비중   EWMA(반감기 60영업일) 공분산의 등위험기여(ERC)
                            + 월 1회 직전 120영업일 Calmar 기울임 [0.75,1.25]
                            + 전략당 50% 천장
    2. 전략 **안**          RV 기대순엣지 순위(칸당 RV 예산 20%) ·
                            MR **그대로**(블록 배율만) · Momentum 기존 3Y/10Y 로직
    3. 남은 예산            나머지 전략에 비례 재배분 (천장·한도 안에서)
    4. 전략 낙폭            D_s 넘으면 그 전략 예산 절반 · 낙폭 절반 회복 시 복원
    5. 조건부 변동성 타깃   KTB 3Y·10Y 선물내재수익률 20영업일 실현 σ 의
                            2017 이후 **확장창** 분위 · 둘 중 **큰 쪽** · 이력 5%p
    6. 한도 점검            순 DV01 · MR 다리 · 현금 — 넘은 것을 비례로 깎는다
    7. 네팅                 종목/테너로 주문을 합쳐 **순량만** 집행, 비용도 순량에
    8. RV 교체              엣지 개선이 왕복비용을 넘을 때만

## ★부호 규약은 엔진 것을 그대로 쓴다

`+DV01` = **리시브**(금리 내리면 번다) — `pf0/engine.py:6-9`. 이 파일은 그 규약을
바꾸지 않는다. 다만 **순 DV01 한도는 부호 있는 합**에 걸고, MR 다리 한도는
**절댓값**에 건다(MR 은 순0 이라 부호 합으로는 영원히 안 걸린다).

## ★이 파일은 순수 함수다

MySQL·파일·`datetime.now()` 를 안 본다. 그래서 시험이 DB 없이 전부 돈다
(`backend/tests/test_bookpipe.py`). 자료를 읽는 일은 `bookpipe_build.py` 가 한다.
"""
from __future__ import annotations

import math

# ── 한도와 규모 (브리프 §4 「Constraints」) ──────────────────────────────────
#: 현금 한도(원). 1,000억.
CASH_LIMIT = 100_000_000_000.0

#: 순 DV01 한도(원/bp). 3,000만. ★`allocate.DV01_LIMIT`(1억)과 **다른 수**다 —
#: 그쪽은 죽은 상수이고 이쪽이 실제로 걸린다. 같은 이름을 쓰지 않는 까닭이다.
NET_DV01_LIMIT = 30_000_000.0

#: MR 은 순0 이므로 **테너 다리마다** 절댓값으로 건다. 넘으면 블록 전체를 깎는다.
MR_LEG_DV01_LIMIT = 30_000_000.0

#: 기본 위험 = 한도의 75%. 「한도까지 쓰지 않는다」는 뜻이고, 나머지 25%는
#: 변동성 배수가 1.25 까지 올라갈 자리다(0.75 × 1.25 = 0.9375 < 1).
BASE_RISK = 0.75

#: 전략 하나가 가질 수 있는 최대 위험 몫.
STRATEGY_CAP = 0.50

# ── v2 전제 [D-23 2026-12-04] — RV 는 상시 캐리 북, 배분기는 **오버레이만** ───
#
# 배분기(ERC·Calmar 기울임·낙폭 절반·변동성 타깃)가 거는 대상은 MR·Momentum
# 둘뿐이다. RV 는 현금 1,000억을 늘 다 쓰는 캐리 북이라 **줄이지 않는다**.
#: 배분기가 비중을 나누는 전략 — RV 는 여기 없다.
OVERLAY_KEYS = ("mr", "momentum")
#: 오버레이 순 DV01 한도(원/bp). RV 는 이 방을 **안 먹는다**.
OVERLAY_DV01_LIMIT = NET_DV01_LIMIT
#: 북 전체(RV + 오버레이) 천장(원/bp).
BOOK_DV01_LIMIT = 60_000_000.0
#: RV 장수와 목표 DV01 — 100억 10장 = 1,000억, 평균 듀레이션 ≈1Y [D-24 2026-12-04].
#: ★3,000만은 RV 의 **천장**이지 목표가 아니다. 목표는 평균 듀레이션 밴드이고,
#:  DV01 = 1,000억 × 듀레이션 × 1e-4 이므로 1.0Y ⇒ 1,000만원/bp 가 같은 말이다.
RV_LOTS = 10
RV_DUR_BAND = (0.8, 1.2)
RV_TARGET_DV01 = CASH_LIMIT * 1.0 * 1e-4          # 1,000만원/bp
#: 크레딧 **잔존만기** 천장(년)과 최저 등급 — 5Y·10Y 는 후보가 아니다 [D-24].
RV_MAX_TENOR_Y = 3.0
RV_MIN_GRADES = ("AAA", "AA+", "AA", "AA-")
#: ★오버레이 천장은 **둘**을 전제한 수다. 50% 를 그대로 쓰면 둘이 늘 50/50 이
#:  되어 배분기가 아무 말도 안 한다(ERC 가 고른 것이 천장에 지워진다).
OVERLAY_CAP = 0.75

#: RV 한 거래가 가질 수 있는 RV 예산의 최대 몫.
RV_TRADE_CAP = 0.20

# ── 비용 ────────────────────────────────────────────────────────────────────
#: 거래된 DV01 당 비용(bp, **편도**). 브리프 §4 「0.5bp per traded DV01, credit 2bp」.
#:
#: ★`pf0/costs.yaml` 은 **왕복**으로 적혀 있다(irs 1.0 · credit 2.0)고 반쪽을 쓴다
#:  (`engine.py:86-90` 의 `/2.0`). irs 는 왕복 1.0 → 편도 0.5 로 브리프와 **같다**.
#:  credit 은 왕복 2.0 → 편도 1.0 인데 브리프는 2bp 라고 적었다. 둘이 갈리므로
#:  **비싼 쪽(편도 2.0)**을 쓴다 — 비용을 적게 잡으면 북이 실제보다 좋아 보이고,
#:  그 방향의 틀림이 더 비싸다. costs.yaml 은 안 건드린다(기존 레인이 쓴다).
ONE_WAY_BP = {"credit": 2.0, "default": 0.5}

#: 비용 손잡이 — 화면의 알약 셋.
COST_MULTIPLIERS = (0.5, 1.0, 2.0)

# ── 비중 층 ─────────────────────────────────────────────────────────────────
#: EWMA 공분산 반감기(영업일).
EWMA_HALFLIFE = 60

#: Calmar 기울임이 보는 창(영업일)과 그 폭.
CALMAR_LOOKBACK = 120
TILT_LO, TILT_HI = 0.75, 1.25

#: 변동성 상태 — 20영업일 실현 σ, 2017 이후 확장창 분위.
VOL_WINDOW = 20
VOL_PCT_HI = 80.0
VOL_PCT_LO = 20.0
#: 이력(hysteresis). 들어간 상태에서 나오려면 문턱을 이만큼 되돌아와야 한다.
VOL_HYSTERESIS_PP = 5.0
#: 높은 변동성에서 배수의 바닥, 낮은 변동성에서 천장.
VOL_MULT_FLOOR = 0.5
VOL_MULT_CEIL = 1.25

BARS = 252


# ══════════════════════════════════════════════════════════════════════════
# 0. 통계 조각
# ══════════════════════════════════════════════════════════════════════════
def pstdev(xs) -> float:
    """모표준편차. `allocate.pstdev` 와 같은 수를 낸다 — 두 레인의 σ 가 갈리면
    「같은 북인데 크기가 다르다」가 된다."""
    xs = [x for x in xs if x is not None]
    n = len(xs)
    if n < 2:
        return 0.0
    m = sum(xs) / n
    return math.sqrt(sum((x - m) ** 2 for x in xs) / n)


def ewma_cov(keys: list[str], daily: dict[str, list[float]], *,
             halflife: int = EWMA_HALFLIFE, upto: int | None = None) -> dict:
    """EWMA 공분산 — `{(i,j): cov}`. 최근 것에 더 무게를 준다.

    ★`upto` 는 **배타**다: `daily[k][:upto]` 만 본다. 비중을 정하는 날의 손익은
     안 들어간다(`allocate._sigma_before` 와 같은 사전 규율). 이 한 줄이 빠지면
     모든 수가 미래를 쓴 것이 된다.
    """
    lam = 0.5 ** (1.0 / halflife)
    n = len(daily[keys[0]]) if keys else 0
    hi = n if upto is None else max(0, min(upto, n))
    if hi < 2:
        return {(a, b): (1.0 if a == b else 0.0) for a in keys for b in keys}
    # 가중치는 **최근일에 가장 크다**. hi-1 이 가장 최근.
    ws = [lam ** (hi - 1 - t) for t in range(hi)]
    tot = sum(ws)
    mean = {k: sum(ws[t] * daily[k][t] for t in range(hi)) / tot for k in keys}
    cov = {}
    for a in keys:
        for b in keys:
            cov[(a, b)] = sum(
                ws[t] * (daily[a][t] - mean[a]) * (daily[b][t] - mean[b])
                for t in range(hi)
            ) / tot
    return cov


def erc_weights(keys: list[str], cov: dict, *, iters: int = 400) -> dict[str, float]:
    """등위험기여(ERC) 비중 — 각 전략의 위험기여 `w_i·(Σw)_i` 가 같아지는 점.

    닫힌 해가 없으므로 고정점으로 민다: 기여가 평균보다 크면 그 비중을 줄인다
    (`w_i ← w_i·√(평균기여/기여_i)`). 상관이 모두 같으면 역변동성과 같아지고,
    그래서 시험이 그 특수해로 수렴을 잰다.

    ★분산이 0 인 전략(손익이 평평한 것)은 **0 이 아니라 뺀다** — 역변동성에서
     0분산은 무한 비중이 되고, 그러면 그 전략 하나가 북 전체를 먹는다.
    """
    live = [k for k in keys if cov.get((k, k), 0.0) > 0]
    if not live:
        return {k: (1.0 / len(keys) if keys else 0.0) for k in keys}
    w = {k: 1.0 / len(live) for k in live}
    for _ in range(iters):
        mrc = {a: sum(cov[(a, b)] * w[b] for b in live) for a in live}
        rc = {a: w[a] * mrc[a] for a in live}
        avg = sum(rc.values()) / len(live)
        if avg <= 0:
            break
        moved = 0.0
        for a in live:
            if rc[a] > 0:
                nxt = w[a] * math.sqrt(avg / rc[a])
                moved = max(moved, abs(nxt - w[a]))
                w[a] = nxt
        tot = sum(w.values()) or 1.0
        w = {k: v / tot for k, v in w.items()}
        if moved < 1e-14:
            break
    out = {k: 0.0 for k in keys}
    out.update(w)
    return out


def calmar(daily: list[float], *, lookback: int = CALMAR_LOOKBACK,
           upto: int | None = None) -> float:
    """직전 `lookback` 영업일 Calmar = 연환산 손익 / 최대낙폭.

    낙폭이 0 이면(한 번도 안 빠졌으면) Calmar 가 무한이다. 그 자리는 **0 을
    돌려주지 않는다** — 0 은 「나쁘다」는 정반대의 거짓이다. 대신 기울임 상한에
    해당하는 큰 수를 돌려주고, 기울임이 어차피 [0.75,1.25] 로 자른다.
    """
    n = len(daily)
    hi = n if upto is None else max(0, min(upto, n))
    lo = max(0, hi - lookback)
    win = daily[lo:hi]
    if len(win) < 20:
        return 0.0
    run = peak = 0.0
    mdd = 0.0
    for x in win:
        run += x
        peak = max(peak, run)
        mdd = max(mdd, peak - run)
    ann = run * BARS / len(win)
    if mdd <= 0:
        return math.inf if ann > 0 else 0.0
    return ann / mdd


def calmar_tilt(keys: list[str], calmars: dict[str, float]) -> dict[str, float]:
    """Calmar **순위**로 [0.75, 1.25] 배수를 준다.

    ★수준이 아니라 순위로 기울이는 까닭: Calmar 는 꼬리가 두꺼워(낙폭이 작으면
     폭발한다) 수준을 선형으로 쓰면 한 전략이 천장에 붙어 버린다. 순위는
     전략 수가 몇이든 폭이 정확히 [0.75,1.25] 안에 든다.

    같은 Calmar 면 같은 배수다(동순위를 평균 순위로 묶는다) — 안 묶으면
    사전순 같은 무의미한 것이 비중을 가른다.
    """
    if not keys:
        return {}
    if len(keys) == 1:
        return {keys[0]: 1.0}
    order = sorted(keys, key=lambda k: calmars.get(k, 0.0))
    # 동순위 → 평균 순위
    rank: dict[str, float] = {}
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and calmars.get(order[j + 1], 0.0) == calmars.get(order[i], 0.0):
            j += 1
        avg_rank = (i + j) / 2.0
        for t in range(i, j + 1):
            rank[order[t]] = avg_rank
        i = j + 1
    span = len(order) - 1
    return {k: TILT_LO + (TILT_HI - TILT_LO) * (rank[k] / span) for k in keys}


def cap_weights(w: dict[str, float], *, cap: float = STRATEGY_CAP) -> dict[str, float]:
    """전략당 천장을 걸고 남은 것을 **천장에 안 걸린 전략들**에 비례 재배분.

    한 번만 깎으면 재배분이 다른 전략을 천장 위로 올릴 수 있으므로 **굳을 때까지**
    돈다. 전략 수 × cap < 1 이면 전부 천장이 되어 합이 1 에 못 미치는데, 그때는
    합을 1 로 다시 펴지 않는다 — 천장이 깨지기 때문이다. 그 경우 호출부가
    「한도가 묶는다」로 읽는다.
    """
    keys = list(w)
    out = dict(w)
    tot = sum(out.values())
    if tot <= 0:
        return {k: 0.0 for k in keys}
    out = {k: v / tot for k, v in out.items()}
    for _ in range(len(keys) + 2):
        over = [k for k in keys if out[k] > cap + 1e-15]
        if not over:
            break
        spill = sum(out[k] - cap for k in over)
        for k in over:
            out[k] = cap
        room = [k for k in keys if out[k] < cap - 1e-15]
        base = sum(out[k] for k in room)
        if not room or base <= 0:
            break
        for k in room:
            out[k] += spill * out[k] / base
    return out


def inter_strategy_weights(keys: list[str], daily: dict[str, list[float]], *,
                           upto: int, tilt: bool,
                           halflife: int = EWMA_HALFLIFE,
                           cap: float = STRATEGY_CAP) -> dict:
    """§4-1 — ERC → (월 1회) Calmar 기울임 → 재정규화 → 50% 천장.

    `tilt=False` 면 기울임을 건너뛴다(기울임은 **달마다**이고 비중은 주마다라서,
    주 시작이 그 달의 첫 주가 아니면 지난 기울임을 그대로 쓴다 — 호출부가 준다).
    """
    cov = ewma_cov(keys, daily, halflife=halflife, upto=upto)
    base = erc_weights(keys, cov)
    cal = {k: calmar(daily[k], upto=upto) for k in keys}
    mult = calmar_tilt(keys, cal) if tilt else {k: 1.0 for k in keys}
    mixed = {k: base[k] * mult[k] for k in keys}
    tot = sum(mixed.values())
    mixed = {k: (v / tot if tot > 0 else 0.0) for k, v in mixed.items()}
    return {"erc": base, "calmar": cal, "tilt": mult,
            "final": cap_weights(mixed, cap=cap), "cov": cov}


# ══════════════════════════════════════════════════════════════════════════
# 1. 변동성 상태 (§4-5)
# ══════════════════════════════════════════════════════════════════════════
def realized_vol(d_bp: list[float | None], *, window: int = VOL_WINDOW) -> list[float | None]:
    """20영업일 실현 σ(bp). 가려진 날(롤·결측)은 **창에서 뺀다**.

    ★뺀다 ≠ 0 으로 둔다. 롤일의 유령 변화는 최대 27bp 라 0 으로 두면 변동성이
     내려가고, 그대로 두면 올라간다. 둘 다 거짓이므로 **없는 것으로 센다**
     (`build_volstate_csv.py` 가 그 칸을 비워 둔 까닭).
    """
    out: list[float | None] = []
    for i in range(len(d_bp)):
        lo = max(0, i - window + 1)
        win = [x for x in d_bp[lo:i + 1] if x is not None]
        out.append(pstdev(win) if len(win) >= max(5, window // 2) else None)
    return out


def expanding_pct(vals: list[float | None]) -> list[float | None]:
    """확장창 분위(0~100) — **그날까지**의 과거만 본다.

    ★`<=` 가 아니라 `<` 로 센 뒤 동률의 절반을 더한다(중간 순위). 그래야 같은 수가
     여러 번 나오는 계열에서 분위가 100 에 붙어 버리지 않는다.
    ★그날 값은 분모에 든다(그날까지의 역사로 그날을 평가). 미래는 안 본다 —
     그것이 「no lookahead」의 뜻이고 시험이 그것을 잰다.
    """
    out: list[float | None] = []
    hist: list[float] = []
    for v in vals:
        if v is None:
            out.append(None)
            continue
        hist.append(v)
        if len(hist) < 2:
            out.append(50.0)
            continue
        below = sum(1 for h in hist if h < v)
        equal = sum(1 for h in hist if h == v)
        out.append(100.0 * (below + 0.5 * equal) / len(hist))
    return out


def vol_state(d3_bp: list[float | None], d10_bp: list[float | None], *,
              window: int = VOL_WINDOW) -> dict:
    """§4-5 — 두 계약의 분위 중 **큰 쪽**이 상태다(보수적).

    돌려주는 것: `{"pct3","pct10","state","vol3","vol10"}` — 전부 날마다.
    """
    v3, v10 = realized_vol(d3_bp, window=window), realized_vol(d10_bp, window=window)
    p3, p10 = expanding_pct(v3), expanding_pct(v10)
    state: list[float | None] = []
    for a, b in zip(p3, p10):
        if a is None and b is None:
            state.append(None)
        elif a is None:
            state.append(b)
        elif b is None:
            state.append(a)
        else:
            state.append(max(a, b))          # ★큰 쪽 — 보수적
    return {"vol3": v3, "vol10": v10, "pct3": p3, "pct10": p10, "state": state}


def vol_multiplier(state: list[float | None], vol3: list[float | None],
                   vol10: list[float | None], pct3: list[float | None],
                   pct10: list[float | None], *,
                   hysteresis_pp: float = VOL_HYSTERESIS_PP) -> dict:
    """§4-5 — 상태 → 총위험 배수. 주마다 **한 번** 바뀐다(호출부가 주 시작만 준다).

    규칙:
      80분위 **위**  배수 = 중위 σ / 지금 σ, **불리한 쪽 계약**의 것. 바닥 0.5.
      20분위 **아래** 1.25 까지 (한도 안에서 — 한도는 §4-6 이 따로 깎는다)
      그 사이      1.0

    이력 5%p: 「높음」에서 나오려면 75분위 **아래**로, 「낮음」에서 나오려면
    25분위 **위**로 와야 한다. 안 그러면 80 근처에서 배수가 주마다 떤다.

    ★「불리한 쪽」이란 분위가 더 높은 계약이다 — 상태를 만든 그 계약. 둘의 σ 를
     평균하면 조용한 쪽이 시끄러운 쪽을 가려서, 상태를 「큰 쪽」으로 잡은 보수성이
     배수에서 다시 새어 나간다.
    """
    n = len(state)
    regime = "mid"
    mults: list[float] = []
    regimes: list[str] = []
    med3 = _median([x for x in vol3 if x is not None])
    med10 = _median([x for x in vol10 if x is not None])
    for i in range(n):
        s = state[i]
        if s is None:
            mults.append(1.0)
            regimes.append(regime)
            continue
        if regime == "high":
            if s < VOL_PCT_HI - hysteresis_pp:
                regime = "low" if s <= VOL_PCT_LO else "mid"
        elif regime == "low":
            if s > VOL_PCT_LO + hysteresis_pp:
                regime = "high" if s >= VOL_PCT_HI else "mid"
        else:
            if s >= VOL_PCT_HI:
                regime = "high"
            elif s <= VOL_PCT_LO:
                regime = "low"
        if regime == "high":
            # 불리한 쪽 = 분위가 높은 계약
            a3 = pct3[i] if pct3[i] is not None else -1.0
            a10 = pct10[i] if pct10[i] is not None else -1.0
            if a3 >= a10:
                cur, med = vol3[i], med3
            else:
                cur, med = vol10[i], med10
            m = (med / cur) if (cur and med and cur > 0) else 1.0
            mults.append(max(VOL_MULT_FLOOR, min(1.0, m)))
        elif regime == "low":
            mults.append(VOL_MULT_CEIL)
        else:
            mults.append(1.0)
        regimes.append(regime)
    return {"mult": mults, "regime": regimes}


def _median(xs: list[float]) -> float:
    if not xs:
        return 0.0
    s = sorted(xs)
    n = len(s)
    return s[n // 2] if n % 2 else 0.5 * (s[n // 2 - 1] + s[n // 2])


# ══════════════════════════════════════════════════════════════════════════
# 2. 전략 낙폭 통제 (§4-4)
# ══════════════════════════════════════════════════════════════════════════
def ds_threshold(daily: list[float]) -> float:
    """`D_s = 0.5 × 표본내 최대낙폭`. 양수로 돌려준다(문턱이므로)."""
    run = peak = mdd = 0.0
    for x in daily:
        run += x
        peak = max(peak, run)
        mdd = max(mdd, peak - run)
    return 0.5 * mdd


def drawdown_control(daily: list[float], threshold: float) -> dict:
    """전략 예산 절반 / 복원. 날마다 배수(1.0 또는 0.5)와 사건을 돌려준다.

    규칙(브리프 §4-4): 낙폭이 `threshold` 를 넘으면 그 전략 예산이 절반.
    **낙폭의 절반을 되찾으면** 복원한다. 복원 뒤 또 넘으면 또 걸린다(반복 가능).

    ★「낙폭의 절반」은 **걸린 시점의 낙폭**을 기준으로 잡는다. 더 깊어지면 그
     깊이를 따라 기준도 깊어진다 — 안 그러면 더 빠지는 동안 복원선이 위에
     남아서, 바닥에서 조금 튄 것으로 복원돼 버린다.
    ★배수는 그날 손익에 **그날** 걸린다. 걸린 날 종가에 줄이므로 그 다음 날부터
     효과가 보이지만, 낙폭 자체는 **줄이지 않은** 손익으로 센다 — 줄어든 손익으로
     문턱을 다시 재면 스톱이 제 꼬리를 문다(`allocate.apply_stop` 머리의 그 기록).
    """
    n = len(daily)
    scale = [1.0] * n
    events: list[dict] = []
    run = peak = 0.0
    cut = False
    trough = 0.0          # 걸린 뒤 본 가장 깊은 낙폭
    for i, x in enumerate(daily):
        run += x
        peak = max(peak, run)
        dd = peak - run
        if not cut:
            if threshold > 0 and dd >= threshold:
                cut = True
                trough = dd
                events.append({"i": i, "kind": "cut", "dd": dd, "threshold": threshold})
        else:
            trough = max(trough, dd)
            if dd <= trough * 0.5:
                cut = False
                events.append({"i": i, "kind": "restore", "dd": dd, "from": trough})
                trough = 0.0
        scale[i] = 0.5 if cut else 1.0
    return {"scale": scale, "events": events}


# ══════════════════════════════════════════════════════════════════════════
# 3. 재배분 (§4-3)
# ══════════════════════════════════════════════════════════════════════════
def redistribute(assigned: dict[str, float], used: dict[str, float], *,
                 cap: dict[str, float] | None = None) -> dict:
    """못 쓴 예산을 나머지 전략에 **비례**로 넘긴다. 총합은 **보존된다**.

    `used[k] <= assigned[k]` 를 가정하지 않는다 — 넘으면 못 쓴 것이 0 이다.
    `cap[k]` 는 그 전략이 받을 수 있는 최대(한도·천장에서 호출부가 계산해 준다).
    받을 데가 없으면 **남긴다** — 억지로 밀어넣지 않는다. 그래서 돌려주는
    `final` 의 합은 `assigned` 의 합보다 **작거나 같다**.
    """
    keys = list(assigned)
    cap = cap or {}
    final = {k: min(used.get(k, 0.0), assigned[k]) for k in keys}
    spare = sum(assigned[k] - final[k] for k in keys)
    moved: dict[str, float] = {k: 0.0 for k in keys}
    for _ in range(len(keys) + 2):
        if spare <= 1e-9:
            break
        room = {k: max(0.0, min(cap.get(k, math.inf), assigned[k] + moved[k] + spare)
                       - (final[k] + moved[k])) for k in keys}
        # 못 쓴 전략에는 되돌리지 않는다 — 그 전략이 안 쓴 것이 재배분의 까닭이다
        hungry = {k: r for k, r in room.items() if r > 1e-9 and used.get(k, 0.0) >= assigned[k] - 1e-9}
        if not hungry:
            break
        base = sum(hungry.values())
        give = min(spare, base)
        for k in hungry:
            moved[k] += give * hungry[k] / base
        spare -= give
    out = {k: final[k] + moved[k] for k in keys}
    return {"assigned": assigned, "final": out, "moved": moved,
            "unused": round(spare, 9)}


# ══════════════════════════════════════════════════════════════════════════
# 4. 한도 점검 (§4-6) — 여기가 실제로 수를 깎는 곳
# ══════════════════════════════════════════════════════════════════════════
def momentum_room(others_net: float, *,
                  limit: float = NET_DV01_LIMIT) -> tuple[float, float]:
    """Momentum(IRS)이 쓸 수 있는 **비대칭** 방이다.

    브리프 §4: `long = 3,000 − 나머지 순` · `short = 3,000 + 나머지 순`.
    부호 규약이 `+DV01 = 리시브`이므로 「long」은 리시브 쪽 방이다.

    돌려주는 것: `(리시브 방, 페이 방)` 둘 다 **양수 크기**다.
    나머지가 이미 한도를 넘겼으면 그 쪽 방은 0 이다(음수를 안 돌려준다 —
    음수 방은 「반대로 걸어라」로 잘못 읽힌다).
    """
    return (max(0.0, limit - others_net), max(0.0, limit + others_net))


def limit_check(net_dv01: dict[str, float], mr_legs: dict[str, float],
                cash: dict[str, float], *,
                net_limit: float = NET_DV01_LIMIT,
                leg_limit: float = MR_LEG_DV01_LIMIT,
                cash_limit: float = CASH_LIMIT) -> dict:
    """순 DV01 · MR 다리 · 현금을 보고 **넘은 것을 비례로 깎는다**.

    - 순 DV01: **부호 있는 합**에 건다. 넘으면 전략 전체를 같은 비율로 깎는다
      (한 전략만 깎으면 그 전략의 전략 비중이 조용히 달라진다).
    - MR 다리: **절댓값**에 건다. MR 은 순0 이라 부호 합으로는 영원히 안 걸린다.
      가장 많이 넘은 다리의 비율로 **MR 블록 전체**를 깎는다 — 다리 하나만 깎으면
      MR 이 순0 이 아니게 되고, 그건 MR 내부를 바꾼 것이다(금지).
    - 현금: RV 현금채만 쓴다. 넘으면 RV 만 깎는다.

    돌려주는 것: `{"scale": {전략: 배수}, "mrBlock": 배수, "breach": [...], "usage": {...}}`
    """
    keys = list(net_dv01)
    breach: list[dict] = []
    scale = {k: 1.0 for k in keys}

    # MR 다리 — 블록 배율
    mr_block = 1.0
    worst_leg = max((abs(v) for v in mr_legs.values()), default=0.0)
    if worst_leg > leg_limit > 0:
        mr_block = leg_limit / worst_leg
        breach.append({"what": "mrLeg", "value": worst_leg, "limit": leg_limit,
                       "scale": mr_block})
        if "mr" in scale:
            scale["mr"] = mr_block

    # 현금 — RV 만
    cash_total = sum(cash.values())
    if cash_total > cash_limit > 0:
        f = cash_limit / cash_total
        breach.append({"what": "cash", "value": cash_total, "limit": cash_limit,
                       "scale": f})
        if "rv" in scale:
            scale["rv"] *= f

    # 순 DV01 — 위의 깎임을 **반영한 뒤** 본다(순서가 중요하다)
    net = sum(net_dv01[k] * scale[k] for k in keys)
    if abs(net) > net_limit > 0:
        f = net_limit / abs(net)
        breach.append({"what": "netDv01", "value": net, "limit": net_limit,
                       "scale": f})
        for k in keys:
            scale[k] *= f
        net *= f

    return {"scale": scale, "mrBlock": mr_block, "breach": breach,
            "usage": {"netDv01": net, "netLimit": net_limit,
                      "mrWorstLeg": worst_leg * mr_block, "legLimit": leg_limit,
                      "cash": min(cash_total, cash_limit), "cashLimit": cash_limit}}


# ══════════════════════════════════════════════════════════════════════════
# 5. 네팅 (§4-7)
# ══════════════════════════════════════════════════════════════════════════
def cost_bp(instrument: str) -> float:
    """종목 열쇠 → 편도 bp. 크레딧만 다르다."""
    return ONE_WAY_BP["credit"] if instrument.upper().startswith("CREDIT") \
        else ONE_WAY_BP["default"]


def net_orders(orders: dict[str, dict[str, float]], *,
               cost_mult: float = 1.0) -> dict:
    """전략별 주문(ΔDV01)을 종목/테너로 합쳐 **순량만** 집행한다.

    `orders = {전략: {종목열쇠: ΔDV01}}`. 돌려주는 것:
      `net`      종목별 순 ΔDV01 (실제로 치는 것)
      `netCost`  순량에 붙는 비용(원)
      `grossCost` 각자 쳤을 때의 비용 — 화면이 「네팅이 얼마를 아꼈나」를 적는다
      `attribution` 전략별 비용 분담 — **중간값으로 내부 이체**한다

    ★분담이 왜 필요한가: 순량으로 치면 비용이 줄지만 그 이득이 **누구 것인지**
     모호하다. 반대 방향으로 낸 전략이 아꼈으므로, |ΔDV01| 비례로 순비용을
     나눈다. 합은 `netCost` 와 정확히 같다(시험이 잰다).
    ★비용은 **항상 ≤ gross** 다 — 순량의 절댓값이 각자 절댓값의 합을 넘을 수 없다
     (삼각부등식). 시험이 그것을 잰다.
    """
    insts: list[str] = []
    for per in orders.values():
        for k in per:
            if k not in insts:
                insts.append(k)
    net: dict[str, float] = {}
    net_cost = 0.0
    gross_cost = 0.0
    attrib: dict[str, float] = {s: 0.0 for s in orders}
    for inst in insts:
        rate = cost_bp(inst) * cost_mult
        legs = {s: orders[s].get(inst, 0.0) for s in orders}
        nv = sum(legs.values())
        net[inst] = nv
        inst_net = abs(nv) * rate
        net_cost += inst_net
        gross_cost += sum(abs(x) for x in legs.values()) * rate
        # ★분담은 **종목군 안에서** 나눈다. 전체 순비용을 전체 회전율로 나누면
        #  크레딧(편도 2bp)을 안 치는 전략이 RV 의 비싼 비용을 나눠 지고,
        #  그 전략의 분담이 **제 총비용을 넘는다**(실측 2026-12-04: MR 순비용
        #  3.15억 > 제 총비용 1.61억). 그러면 「네팅으로 아꼈다」가 거짓이 된다.
        w = sum(abs(x) for x in legs.values())
        if w > 0:
            for s, v in legs.items():
                attrib[s] += inst_net * abs(v) / w
    return {"net": net, "netCost": net_cost, "grossCost": gross_cost,
            "saved": gross_cost - net_cost, "attribution": attrib}


# ══════════════════════════════════════════════════════════════════════════
# 6. RV 선택과 교체 (§4-2, §4-8)
# ══════════════════════════════════════════════════════════════════════════
def rv_expected_edge(score_pct: float, span_bp: float, inst: str, *,
                     cost_mult: float = 1.0) -> float:
    """RV 기대 순엣지(bp) = 기대 이동폭 − **왕복** 비용.

    ★기대 이동폭은 **보정된 수가 아니다.** 버킷별 보정이 없다(섹터×테너 47칸
     전부 30거래 미달 — DIAG.md §5). 그래서 분위를 선형으로 bp 로 펴는
     **대리값**을 쓴다: `(분위 − 50)/50 × span_bp`. 화면과 REPORT 는 이것을
     「미보정」이라고 적는다. 보정이 생기면 **이 함수 하나만** 갈아 끼운다.
    """
    move = (score_pct - 50.0) / 50.0 * span_bp
    return move - 2.0 * cost_bp(inst) * cost_mult


def rv_pick(cands: list[dict], budget: float, *,
            cap_frac: float = RV_TRADE_CAP) -> dict:
    """기대 순엣지 순으로 담는다. 한 거래는 RV 예산의 `cap_frac` 까지.

    `cands = [{"key","edge","dv01"}...]` — `dv01` 은 그 거래가 원하는 크기.
    엣지가 **0 이하인 것은 안 담는다**(비용을 못 넘는 거래다).
    """
    cap = budget * cap_frac
    picks, waiting = [], []
    left = budget
    for c in sorted(cands, key=lambda x: -x["edge"]):
        if c["edge"] <= 0:
            waiting.append({**c, "why": "엣지가 왕복비용을 못 넘어요"})
            continue
        size = min(c.get("dv01", cap), cap, left)
        if size <= 0:
            waiting.append({**c, "why": "RV 예산이 다 찼어요"})
            continue
        picks.append({**c, "size": size})
        left -= size
    return {"picks": picks, "waiting": waiting, "unused": left, "perTradeCap": cap}


def rv_replace(held_edge: float, cand_edge: float, inst: str, *,
               cost_mult: float = 1.0) -> bool:
    """§4-8 — 엣지 **개선폭**이 왕복비용을 넘을 때만 바꾼다.

    ★개선폭을 왕복과 견주는 까닭: 바꾸려면 하나를 닫고(편도) 하나를 열어야
     (편도) 하므로 실제로 왕복 하나가 더 든다. 편도와 견주면 비용을 반만 보고
     갈아타게 되고, 그러면 회전만 늘고 수는 안 좋아진다.
    """
    return (cand_edge - held_edge) > 2.0 * cost_bp(inst) * cost_mult
