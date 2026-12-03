# -*- coding: utf-8 -*-
"""배분 층 — 슬리브 일별 손익 셋 → 결합 북 (2026-12-03).

[OWNER 2026-12-03] 배분은 **두 층**이다:

    슬리브 **안**   그 전략 제 주기로 돈다 (RV 월초 · MR·모멘텀 제 주기)
                    ⇒ 이 파일은 **안 건드린다.** 일별 손익을 받기만 한다.
    슬리브 **사이** 비중을 **주마다** 사전 변동성 동일로 되맞춘다

그 위에 손잡이 셋: **무거래 버퍼** · **낙폭 스톱** · **DV01 한도**.

## 「사전(ex-ante)」이 무슨 뜻인가 — 그날을 안 본다

비중을 정하는 날 `t` 의 σ 는 **`t` 이전** 창에서만 잰다(`daily[t-lookback:t]`).
그날 손익을 보고 그날 비중을 정하면 미래를 쓴 것이고, 그 한 줄이 모든 수를
못 쓰게 만든다. `_sigma_before` 가 그 자리이고 시험이 그것을 잰다.

## 방식 둘 [OWNER — B 는 뺀다]

    A 콤포지트        슬리브를 사전 변동성 동일로 섞는다. 그게 전부다.
    C + 변동성 타이밍  거기에 **북 전체**의 총위험을 목표 변동성에 맞춘다
                      (결합 북의 직전 변동성이 높으면 줄이고 낮으면 늘린다)

C 의 배율도 **그날을 안 본다** — 직전 창의 결합 변동성으로만 잰다.

## ★스톱과 한도는 **가정이다**

「−3% 에서 총위험 절반」의 3% 도, DV01 한도 1억/bp 도 등록된 수가 아니다.
화면이 그것을 **가정이라고 적는다**(`ASSUMPTIONS` 를 그대로 내보낸다).
"""
from __future__ import annotations

import math

BARS = 252

#: 사전 변동성을 재는 창. 고른 값이 아니라 **모멘텀 레인이 북 크기에 쓰는 창**이다
#: (`app/momentum.VOL_WINDOW`). 새 상수를 만들면 같은 뜻이 두 수를 갖는다.
VOL_LOOKBACK = 60

#: 결합 북의 목표 일간 σ(원). `momentum.TARGET_VOL` 과 같은 수.
TARGET_SIGMA = 1_000_000.0

#: 무거래 버퍼 — 모든 슬리브의 비중 변화가 이것보다 작으면 **그 주는 안 친다**.
#: [OWNER 2026-12-03 기본 2.5%p · 「버퍼 적용/미적용 결과를 둘 다 보고」]
BUFFER_PP = 0.025

#: 낙폭 스톱 — 자본 대비 이만큼 빠지면 총위험을 **절반**으로. ★가정이다.
STOP_DRAWDOWN = 0.03
STOP_SCALE = 0.5

#: DV01 한도(원/bp). 데스크가 쓰는 수(`ktb-macro-ta-sql` 레인의 그 한도). ★가정이다.
DV01_LIMIT = 100_000_000.0

#: 한도에서 유도하는 자본 — 스톱의 분모다. 1bp 당 한도의 100배를 자본으로 본다
#: (100bp 움직임 = 자본 전액). ★이 환산 자체가 가정이고, 화면이 그렇게 적는다.
CAPITAL = DV01_LIMIT * 100

ASSUMPTIONS = [
    "낙폭 스톱은 **가정이에요** — 자본의 −{:.0%} 에서 총위험을 절반으로 줄여요."
    .format(STOP_DRAWDOWN),
    "자본은 DV01 한도 {:,.0f}원/bp 의 100배로 봤어요(100bp = 전액). 이 환산도 가정이에요."
    .format(DV01_LIMIT),
    "사전 변동성은 직전 {}영업일로 재요 — `momentum.VOL_WINDOW` 와 같은 창이에요."
    .format(VOL_LOOKBACK),
    "무거래 버퍼 기본값은 {:.1%}p 예요 — 모든 슬리브 변화가 그보다 작으면 그 주는 안 쳐요."
    .format(BUFFER_PP),
    "★스톱 문턱은 낙폭 {:,.0f}원인데 실제 낙폭이 그 근처에 못 가요 — 백테스트에서도 "
    "시뮬 경로에서도 **한 번도 안 걸려요**(발동 확률 0%). 북은 일간 σ 100만원짜리 "
    "단위 크기이고 DV01 한도 1억/bp 는 데스크 전체의 한도라, 두 가정의 척도가 "
    "달라요. 문턱을 작게 고치면 화면이 동적으로 보이지만 그건 제가 수를 고른 "
    "거예요 — 안 고쳤어요."
    .format(STOP_DRAWDOWN * CAPITAL),
]


def pstdev(xs: list[float]) -> float:
    n = len(xs)
    if n < 2:
        return 0.0
    m = sum(xs) / n
    return math.sqrt(sum((x - m) ** 2 for x in xs) / n)


def _sigma_before(series: list[float], i: int, lookback: int) -> float:
    """`i` **직전** `lookback` 봉의 σ. ★`i` 는 안 들어간다(사전 규율)."""
    lo = max(0, i - lookback)
    return pstdev(series[lo:i])


def week_starts(dates: list[str]) -> list[int]:
    """주가 바뀌는 첫 **영업일**의 색인. ISO 주 번호로 가른다 — 달력의 월요일이
    휴일이면 그 주의 첫 거래일이 그 자리를 맡는다(그게 「주마다」의 실제 뜻이다)."""
    import datetime as dt

    out, seen = [], None
    for i, d in enumerate(dates):
        iso = dt.date.fromisoformat(d).isocalendar()
        key = (iso[0], iso[1])
        if key != seen:
            out.append(i)
            seen = key
    return out


def weights(keys: list[str], dates: list[str], daily: dict[str, list[float]], *,
            lookback: int = VOL_LOOKBACK, buffer_pp: float = BUFFER_PP,
            vol_timing: bool = False) -> dict:
    """주간 사전 변동성 동일 비중 — 버퍼까지.

    돌려주는 것: `{"w": {key: [날마다]}, "resets": [색인], "skipped": [색인],
                  "gross": [날마다 배율]}`.

    `gross` 는 C(변동성 타이밍)가 쓰는 **북 전체 배율**이다. A 에서는 전부 1.0 이다.
    """
    n = len(dates)
    starts = week_starts(dates)
    w = {k: [0.0] * n for k in keys}
    gross = [1.0] * n
    cur = {k: 0.0 for k in keys}
    cur_gross = 1.0
    resets: list[int] = []
    skipped: list[int] = []

    for i in range(n):
        if i in starts:
            want = {}
            for k in keys:
                sd = _sigma_before(daily[k], i, lookback)
                want[k] = (TARGET_SIGMA / sd) if sd > 0 else 0.0
            tot = sum(want.values())
            share = {k: (want[k] / tot if tot > 0 else 0.0) for k in keys}
            prev_tot = sum(cur.values())
            prev_share = {k: (cur[k] / prev_tot if prev_tot > 0 else 0.0) for k in keys}
            move = max(abs(share[k] - prev_share[k]) for k in keys) if keys else 0.0
            # ★첫 주는 **늘 친다** — 버퍼는 「바꿀지」의 규칙이지 「설지」의 규칙이 아니다.
            if prev_tot == 0.0 or move >= buffer_pp:
                cur = want
                resets.append(i)
            else:
                skipped.append(i)
            if vol_timing:
                # C — 결합 북의 **직전** 변동성으로 총위험을 되맞춘다.
                comb = [sum(cur[k] * daily[k][j] for k in keys)
                        for j in range(max(0, i - lookback), i)]
                sd = pstdev(comb)
                cur_gross = (TARGET_SIGMA / sd) if sd > 0 else 1.0
                # 지어낸 레버리지를 막는다 — 배율에 천장을 둔다(그 사실도 가정이다).
                cur_gross = min(cur_gross, 3.0)
        for k in keys:
            w[k][i] = cur[k]
        gross[i] = cur_gross if vol_timing else 1.0

    return {"w": w, "resets": resets, "skipped": skipped, "gross": gross}


def apply_stop(keys: list[str], dates: list[str], daily: dict[str, list[float]],
               w: dict[str, list[float]], gross: list[float], *,
               drawdown: float = STOP_DRAWDOWN, scale: float = STOP_SCALE,
               capital: float = CAPITAL, enabled: bool = True) -> dict:
    """낙폭 스톱 — **그날 종가에** 걸린다(달력과 무관하다).

    한 번 걸리면 그 뒤로 총위험이 `scale` 배다. 되돌리는 규칙은 **없다** — 등록된
    적이 없으므로 지어내지 않는다. 화면이 「스톱 발동일」을 적는다.
    """
    n = len(dates)
    out = [0.0] * n
    g = list(gross)
    run = peak = 0.0
    hit: int | None = None
    for i in range(n):
        mult = g[i] * (scale if hit is not None else 1.0)
        pnl = sum(w[k][i] * daily[k][i] for k in keys) * mult
        out[i] = pnl
        run += pnl
        peak = max(peak, run)
        if enabled and hit is None and (peak - run) >= drawdown * capital:
            hit = i                      # 그날 **종가에** 걸린다
    return {"daily": [round(x, 6) for x in out], "stopAt": hit,
            "stopDate": (dates[hit] if hit is not None else None)}


def recovery_days(daily: list[float]) -> int | None:
    """최대낙폭의 **회복 기간**(영업일). 아직 못 올라왔으면 `None` 이다.

    ★`None` 은 **「회복 안 됨」**이고 0 이 아니다 — 0 은 「그날 바로 회복」이라는
     정반대의 거짓이다. 화면이 그 둘을 다른 글자로 적는다.
    """
    run = peak = 0.0
    mdd = 0.0
    trough = peak_i = 0
    best_peak_i = 0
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


def turnover(keys: list[str], w: dict[str, list[float]]) -> float:
    """연 환산 회전율 — Σ|Δ비중| 을 비중 합으로 나눠 연으로 편다."""
    n = len(w[keys[0]]) if keys else 0
    if n < 2:
        return 0.0
    moved = 0.0
    for i in range(1, n):
        tot = sum(w[k][i] for k in keys) or 1.0
        moved += sum(abs(w[k][i] - w[k][i - 1]) for k in keys) / tot
    return round(moved * BARS / n, 3)
