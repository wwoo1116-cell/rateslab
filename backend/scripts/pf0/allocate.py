# -*- coding: utf-8 -*-
"""배분 층 — 슬리브 일별 손익 셋 → 결합 북 (2026-12-03).

[OWNER 2026-12-03] 배분은 **두 층**이다:

    슬리브 **안**   그 전략 제 주기로 돈다 (RV 월초 · MR·모멘텀 제 주기)
                    ⇒ 이 파일은 **안 건드린다.** 일별 손익을 받기만 한다.
    슬리브 **사이** 비중을 **주마다** 사전 변동성 동일로 되맞춘다

그 위에 손잡이 둘: **무거래 버퍼** · **낙폭 스톱**(북 단위).

## 「사전(ex-ante)」이 무슨 뜻인가 — 그날을 안 본다

비중을 정하는 날 `t` 의 σ 는 **`t` 이전** 창에서만 잰다(`daily[t-lookback:t]`).
그날 손익을 보고 그날 비중을 정하면 미래를 쓴 것이고, 그 한 줄이 모든 수를
못 쓰게 만든다. `_sigma_before` 가 그 자리이고 시험이 그것을 잰다.

## 방식 둘 [OWNER — B 는 뺀다]

    A 콤포지트        슬리브를 사전 변동성 동일로 섞는다. 그게 전부다.
    C + 변동성 타이밍  거기에 **북 전체**의 총위험을 목표 변동성에 맞춘다
                      (결합 북의 직전 변동성이 높으면 줄이고 낮으면 늘린다)

C 의 배율도 **그날을 안 본다** — 직전 창의 결합 변동성으로만 잰다.

## ★스톱은 **가정이다**

「직전 변동성의 1.5배에서 총위험 절반」의 1.5 도, 그 변동성을 60영업일로 재는 것도
등록된 수가 아니다. 화면이 **가정이라고 적는다**(`ASSUMPTIONS` 를 그대로 내보낸다).

⚠앞판은 「자본의 −3%」였고 그 자본을 DV01 한도에서 유도했다 — 북보다 척도가 훨씬
 커서 **한 번도 안 걸렸다.** 그 기록은 `apply_stop` 머리에 있다.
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

#: 낙폭 스톱 — **북 자신의 단위**로 잰다 [OWNER 2026-12-03 개정].
#:
#: ★왜 바꿨나: 앞판은 「자본의 −3%」였고 그 자본을 DV01 한도 1억/bp 의 100배로
#:  환산했다. 문턱이 낙폭 **3억**인데 경로의 MDD 95분위가 6~9천만이라 **한 번도
#:  안 걸렸다**(실측 2026-12-03 · 네 조합 전부 발동 0%). 북은 일간 σ 100만원짜리
#:  단위 크기이고 DV01 한도는 데스크 전체의 것이라 **척도가 달랐다.**
#:
#: 지금 규칙: 고점 대비 낙폭이 **북의 직전 연환산 변동성 × 1.5** 를 넘으면 건다.
#: 변동성은 `STOP_VOL_LOOKBACK` 영업일로 재고, 걸린 뒤 총위험이 `STOP_SCALE` 배다.
#: ★이 1.5 도 **가정이다** — 등록된 수가 아니고 화면이 그렇게 적는다.
STOP_VOL_MULT = 1.5
STOP_VOL_LOOKBACK = 60
STOP_SCALE = 0.5

#: DV01 한도(원/bp). 데스크가 쓰는 수. 지금은 **스톱에 안 쓴다** — 위 개정으로
#: 스톱이 북 단위가 됐다. 남겨 두는 것은 화면이 가정으로 적기 위해서다.
DV01_LIMIT = 100_000_000.0

ASSUMPTIONS = [
    "사전 변동성은 직전 {}영업일로 재요 — `momentum.VOL_WINDOW` 와 같은 창이에요."
    .format(VOL_LOOKBACK),
    "무거래 버퍼 기본값은 {:.1%}p 예요 — 모든 슬리브 변화가 그보다 작으면 그 주는 안 쳐요."
    .format(BUFFER_PP),
    "낙폭 스톱은 **북 자신의 단위**로 재요 — 고점 대비 낙폭이 직전 {}영업일로 잰 "
    "연환산 변동성의 **{}배**를 넘으면 총위험을 절반으로 줄여요. 그 배수도 "
    "가정이에요(등록된 수가 아니에요)."
    .format(STOP_VOL_LOOKBACK, STOP_VOL_MULT),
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
               vol_mult: float = STOP_VOL_MULT, scale: float = STOP_SCALE,
               lookback: int = STOP_VOL_LOOKBACK, enabled: bool = True) -> dict:
    """낙폭 스톱 — **그날 종가에** 걸린다(달력과 무관하다).

    문턱은 **북 자신의 단위**다: 고점 대비 낙폭 ≥ `vol_mult` × 직전 `lookback`
    영업일의 **연환산 변동성**. 앞판은 「자본의 −3%」였는데 그 자본이 DV01 한도에서
    유도돼 북보다 훨씬 커서 한 번도 안 걸렸다(머리의 그 기록).

    한 번 걸리면 그 뒤로 총위험이 `scale` 배다. 되돌리는 규칙은 **없다** — 등록된
    적이 없으므로 지어내지 않는다. 화면이 「스톱 발동일」을 적는다.

    ★여기서 `peak - run` 은 **내부 크기**(양수)이고 **내보내는 칸이 아니다.**
     적재물의 `maxDrawdown` 은 음수 규약이지만(OWNER 2026-12-03) 이 함수는 낙폭을
     문턱과 견주기만 하므로 부호를 뒤집지 않는다 — 「통일」하려고 손대면 비교가
     뒤집혀 스톱이 영영 안 걸린다.

    ⚠문턱은 **걸리기 전의** 손익으로 잰다. 걸린 뒤 총위험이 반이 되면 변동성도
     반이 되는데, 그 줄어든 변동성으로 문턱을 다시 재면 스톱이 제 꼬리를 문다.
    """
    n = len(dates)
    out = [0.0] * n
    #: 그날 북에 실제로 걸린 **총위험 배율** — 총위험 타이밍 × 스톱.
    #: ★돌려준다: 폭포(막대가 총계로 닫혀야 한다)와 DV01 그림이 **이 수**를
    #:  써야 하고, 부르는 쪽이 다시 유도하면 두 곳이 조용히 갈린다.
    muls = [1.0] * n
    g = list(gross)
    run = peak = 0.0
    hit: int | None = None
    for i in range(n):
        mult = g[i] * (scale if hit is not None else 1.0)
        muls[i] = mult
        pnl = sum(w[k][i] * daily[k][i] for k in keys) * mult
        out[i] = pnl
        run += pnl
        peak = max(peak, run)
        if enabled and hit is None:
            lo = max(0, i - lookback + 1)
            win = out[lo:i + 1]
            if len(win) >= 20:
                thr = vol_mult * pstdev(win) * math.sqrt(BARS)
                if thr > 0 and (peak - run) >= thr:
                    hit = i              # 그날 **종가에** 걸린다
    return {"daily": [round(x, 6) for x in out], "stopAt": hit,
            "stopDate": (dates[hit] if hit is not None else None),
            # ★배율은 **안 둥근다** — 위의 `pnl` 이 쓴 그 수 그대로여야 폭포가
            #  닫힌다. 6자리로 둥글었더니 C@2.0 에서 **30.5원** 벌어졌다(실측
            #  2026-12-03): 스톱이 걸린 뒤 배율이 `6자리 gross x 0.5` 라 7자리가
            #  되고, 그 한 자리가 북 1.1억에 곱해진다. 내보내는 쪽이 둥근다.
            "mult": muls}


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
