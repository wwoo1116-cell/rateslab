# -*- coding: utf-8 -*-
"""Portfolio Trading / **시뮬레이션** 모드의 오프라인 굽기 (2026-12-03).

    python backend/scripts/portfolio_sim.py            # 굽고 쓴다
    python backend/scripts/portfolio_sim.py --stdout   # 안 쓰고 내보낸다

→ `src/data/portfolio-sim.json`.

## 난수는 **없다.** 시나리오 넷이 각자 한 경로다

앞판은 정상 블록 부트스트랩(「방법 2」)이었고 [OWNER 2026-12-03] 가 그것을
물렸다. 경로 수·분위수·손실확률 같은 말은 이 파일에 한 자도 없다. 대신
Rateslab **시뮬레이션 엔진의 시나리오 넷**을 그대로 쓴다
(`src/sim/scenario.ts:281-287`·`:338-351`):

    base  +30bp · bull −50bp · bear +100bp · crisis +250bp
    넷이 공유: 앵커 3Y · 180 달력일 · ramp · 스프레드 0 · 금통위 이벤트 없음

⚠같은 이름이 `src/lab/scenario/presets.ts`(정책금리 수준, crisis = −50bp)와
 **옛 이 파일**(2022 역사 창)에도 있다. 그 둘은 이 레인의 케이스가 아니다.

## 값은 **엔진이** 낸다 — `/api/simulate`

`irs_pricer` 의 시뮬 엔진(`POST /api/simulate` 의 몸통인 `run_simulation`)으로
다리마다 **단위 포지션 하나**를 180일 경로에 재워 일별 손익을 받는다. 백테스트
엔진(`app/backtest.py`)과 **다른 가격기이고 그게 설계다** — 저쪽은 경로 시뮬을
일부러 뺀 포트다(`engine_port`·`valuation_port`). 둘을 합치지 않는다.

다리마다 따로 돌리는 까닭: 실측 2026-12-03 — 스왑+채권+선물을 한 요청으로 돈
끝값과 하나씩 돈 끝값의 합이 **0.0000원** 차이다(NPV 가 명목에 선형). 그래서
다리마다 한 번 돌려 두면 **16조합 × 25주를 엔진 재실행 없이** 세운다.

★**국채선물·퓨처스왑이 엔진에서 값이 난다.** 옛 `whyNotMethod1` 은 「FUT 2 ·
 FSW 2 가 국채선물 내재금리를 요구하는데 그건 커브 인자가 아니다」라고 적고
 거기서 멈췄다. 엔진에는 선물 쪽이 있다 — `bondType: "futures"` 가
 `tenor`·`mtmYield`(벤더 내재금리)·명목·방향만 받아 **KRX 표준물을 폐형으로
 다시 값매김한다**(`simulation/futures_pricing.py`, 컨벡시티 포함·SQL 0회).
 필요한 것은 모형이 아니라 **기준일 내재금리 한 수**였고 그건 자료다
 (`app/futures.py`). ⇒ 거래하는 계열 전부 엔진이 값을 낸다. `engineNote` 는 전부 비었다.

## 무엇이 **동적**인가 — 슬리브 안까지 다시 돈다

    슬리브 안   RV 월초 · MR **거래하는 아홉** 제 z 규칙 · 모멘텀 날마다
               (`pf0sim/signal.py` — 유니버스는 `mr.TRADED_KINDS`)
    슬리브 사이  **주마다** 사전 변동성 동일 · 무거래 버퍼 2.5%p · 낙폭 스톱

★그런데 그 σ 는 **경로에서 재지 않는다** — 시작일까지의 실제 과거 60영업일로
 재서 지평 내내 얼린다 [OWNER 2026-12-03]. 직선 램프 위에서 σ 를 다시 재면
 그것이 0 으로 꺼져 명목이 터지고, 손익이 충격 크기에 **반비례**한다
 (`frozen_sigma` 머리에 실측이 있다). ⇒ 위험 몫은 지평 내내 셋 다 1/3 이고,
 주마다 움직이는 것은 슬리브 **안**의 DV01 이다.

주 경계는 `pf0/allocate.week_starts` 가 **실제 영업일 달력**의 ISO 주로 가른다 —
`i // 5` 로 세면 한국 휴일이 든 주가 어긋난다(실측: 역사 창에서 744영업일에
ISO 주 첫 영업일이 160개다 — 5일로 나눈 148.8 이 아니다).

## 칼마는 **걷었다** [OWNER 2026-12-03]

경로가 결정적인 영업일 직선이라 **구성상 낙폭이 얕다** — 앞판에서 Bear 의
칼마가 127 로 찍혔다. 분모가 인공물이면 비율이 뜻이 없으므로 이 면은 `total` ·
`bySleeve` · `cumBySleeve` · `maxDrawdown` · `stopDate` 만 적는다.

## 낙폭은 **음수**로 담는다 [OWNER 2026-12-03]

`maxDrawdown` 은 손실이라 음수이고 **화면이 있는 그대로 적는다**. 한때 두 적재물이
서로 반대였고(이쪽 음수 · 백테스트 양수), 그래서 면이 「가장 깊은 낙폭」을 고르는
정렬이 **제일 얕은 것**을 집었다(머리줄이 Crisis −0.15억 대신 Base −0.02억을 적고
있었다). 화면 쪽에 `Math.abs` 를 두는 길도 있었지만 그러면 **부호가 틀린 적재물이
멀쩡한 손실로 세탁된다** — 그게 이 결함이 안 보이던 까닭이다.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "backend"
OUT_PATH = ROOT / "src" / "data" / "portfolio-sim.json"

BARS = 252
KEYS = ["rv", "mr", "momentum"]
#: 조합 **하나** — (이름, 방법, 변동성 타이밍, 낙폭 스톱).
#:
#: ★★★**C 가 빠졌다** [OWNER 2026-12-03 밤]. 이 면에서 C 는 A 의 **상수배**다.
#:  까닭은 σ 를 시작일에 얼린 데 있다: `weights_frozen` 의 변동성 타이밍 블록이
#:  `daily[k][j] (j < warm_n)` — 즉 **얼린 과거 창**으로만 σ 를 재므로(이 파일의
#:  그 루프는 주 색인 `i` 를 안 본다) `cur_gross` 가 주마다 같은 수가 된다.
#:  실측: riskScale 이 26주 내내 **0.617067 한 값**이고, C/A 가 네 프리셋 ×
#:  세 슬리브 × 낙폭까지 **전부 0.617067** 이었다.
#:  ⇒ 순위를 못 바꾸는 손잡이는 손잡이가 아니다(스톱과 같은 판정). 면은 A 만
#:  싣고 한 줄로 그 사실을 적는다. **백테스트의 A·C 는 그대로다** — 거기는
#:  σ 가 날마다 다시 재져서 C 가 진짜로 다른 북이다.
#:
#: ★스톱 차원이 **다시 걷혔다** [OWNER 2026-12-03 저녁 · 두 번째]. 되살렸던
#:  까닭은 「σ 를 얼린 뒤로 Crisis 에서 걸린다」였는데, 램프를 **달력일**로
#:  바로잡자(엔진이 자명한 경로를 버려 IRS 다리만 영업일 램프에 서 있었다)
#:  Crisis 의 낙폭이 −16,333,922 → −14,958,003 으로 얕아져 문턱에 **안 닿는다**.
#:  16칸 중 0칸이고 `A|stop` 과 `A|nostop` 이 한 원까지 같았다 ⇒ 죽은 축이다.
#:  그 2027-05-26 발동은 **고치기 전 램프의 인공물**이었다.
#:
#: ★다만 스톱은 **늘 켠 채로 싣는다**(튜플의 마지막 `True`) — 걷은 것은
#:  «손잡이»이지 «규칙»이 아니다. 화면에 적힌 가정이고, 사용자가 만든 경유점
#:  경로는 여전히 걸 수 있다. 문턱(1.5×)은 안 건드렸다.
#:
#: ★네 칸을 **한 줄로 펼쳐 둔 까닭**: 이름이 적재물의 열쇠(`A|stop`)이고, 굽는
#:  루프는 하나다. 중첩 루프로 적으면 그 아래 70줄이 한 칸 더 들어가고, 그 들여쓰기
#:  차이가 diff 를 통째로 덮어 리뷰가 안 된다.
COMBOS = (
    ("A", "A", False, True),
)
DEFAULT_COMBO = "A"


def _plain(obj):
    """`**강조**` → `강조`. 화면은 마크다운을 안 그린다."""
    if isinstance(obj, str):
        return re.sub(r"\*\*(.+?)\*\*", r"\1", obj)
    if isinstance(obj, list):
        return [_plain(x) for x in obj]
    if isinstance(obj, dict):
        return {k: _plain(v) for k, v in obj.items()}
    return obj


def canonical(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def digest(body: dict) -> str:
    return hashlib.sha256(
        canonical({k: v for k, v in body.items() if k != "hash"}).encode("utf-8")
    ).hexdigest()


def mdd_of(daily: list[float]) -> float:
    """최대낙폭의 **크기**(양수) — 셈이 `peak - run` 이라 여기서는 양수가 자연스럽다.

    ★**내보내는 칸은 음수다** [OWNER 2026-12-03]: 적재물 둘(`portfolio-sim.json` ·
     `portfolio-backtest.json`)과 `types.ts` 와 두 화면이 한 규약을 쓴다 —
     「낙폭은 손실이라 음수로 담고 있는 그대로 적는다」. 부호를 뒤집는 자리는
     `build()` 의 `"maxDrawdown"` **한 줄**이니 이 함수의 양수를 「고치지」 말 것.
     규약이 깨졌는지는 `guards/portfolio-trading-drawdown-sign.test.ts` 가
     **실물 적재물 둘**을 걸어 잰다.
    """
    run = peak = out = 0.0
    for x in daily:
        run += x
        peak = max(peak, run)
        out = max(out, peak - run)
    return out


# ── 경로 하나 × 슬리브 셋 ──────────────────────────────────────────────────

def sleeve_paths(mkt, paths, hist) -> dict:
    """시나리오마다 세 슬리브의 **일별 손익 + 주간 DV01 진단**.

    엔진 호출은 (다리 × 시나리오)마다 한 번이고 디스크에 캐시된다.
    """
    from scripts.pf0sim import book, price, signal
    from scripts.pf0.adapter_rv import IRS_COL, IRS_YEARS

    base = dt.date.fromisoformat(mkt["asof"])
    irs_curves = [{"t": IRS_YEARS[k], "rate": mkt["irs"][k] / 100.0} for k in IRS_COL]
    out = {}
    calls = 0
    for p in paths:
        n = len(p.steps)
        dv = {}
        diag = {}
        dv["rv"], diag["rv"] = signal.rv_dv01(p, mkt)
        dv["mr"], diag["mr"] = signal.mr_dv01(hist, p, mkt)
        dv["momentum"], diag["momentum"] = signal.mom_dv01(p, mkt)
        keys_needed = sorted({k for s in KEYS for k, v in dv[s].items() if any(v)})
        unit = {}
        for key in keys_needed:
            unit[key] = price.cached_leg(book.leg_of(key, mkt, base), p, irs_curves)
            calls += 1
        daily, costs = {}, {}
        for s in KEYS:
            thin = {k: v for k, v in dv[s].items() if any(v)}
            daily[s], costs[s] = book.sleeve_daily(thin, unit, n)
        out[p.key] = {"path": p, "daily": daily, "dv01": dv, "diag": diag,
                      "cost": costs, "legs": keys_needed}
    out["_calls"] = calls
    return out


# ── 배분 층 ────────────────────────────────────────────────────────────────

def warmup(al) -> tuple[list[str], dict]:
    """창 앞에 붙이는 **실제 과거** 60영업일 — 첫 주의 σ 를 재기 위해서다.

    없으면 비중이 0 이고 경로가 「처음 한 달은 아무것도 안 들고 있었다」로
    시작한다 — 출발이 「마지막 자료일의 실제 포지션」이라는 지시와 어긋난다.
    """
    from scripts.portfolio_backtest import (
        FLOOR, momentum_sleeve, mr_sleeve, rv_sleeve)

    # ★**옆 굽는 쪽의 함수를 그대로 부른다** — 세 슬리브의 하루 손익이 무엇인지를
    #  두 곳에서 정의하면 한쪽이 낡는다. 그 모양이 2026-12-03 오후에 바뀌었고
    #  (`rv_sleeve_factory` 가 없어지고 `mr_sleeve` 가 `since=` 를 요구한다)
    #  이 함수가 **낡은 쪽**에 서 있다가 굽기가 통째로 죽었다. 아무 시험도 먼저
    #  빨개지지 않았으므로 `test_warmup_runs_against_the_live_sleeves` 를 뒀다.
    sl = {x["key"]: x for x in (rv_sleeve(), mr_sleeve(since=FLOOR),
                               momentum_sleeve())}
    # 하루 손익 = **엔진 버킷의 합 + 비용**(비용은 음수로 담겨 온다). 비용 배수
    # 1.0 자리이고, 그것이 `portfolio_backtest.build` 의 `per_cost[1.0]` 과 같은 셈이다.
    series = {}
    for k in KEYS:
        x = sl[k]
        net = [sum(col[i] for col in x["buckets"].values()) + x["cost1"][i]
               for i in range(len(x["dates"]))]
        series[k] = dict(zip(x["dates"], net))
    common = sorted(set(series["momentum"]) & set(series["mr"]) & set(series["rv"]))
    tail = common[-al.VOL_LOOKBACK:]
    return tail, {k: [series[k][d] for d in tail] for k in KEYS}


def frozen_sigma(al, warm: dict) -> dict:
    """슬리브별 **시작일에 얼린** 사전 변동성(원/일) — 실제 과거 60영업일.

    배분 층이 볼 수 있는 σ 는 **이 수 하나**다 [OWNER 2026-12-03].

    ## 왜 경로의 손익에서 σ 를 재면 안 되나 — 실측

    시나리오 경로는 영업일 직선 램프라 **날마다 같은 폭**이 움직인다. 그 위에서
    슬리브 손익의 σ 를 재면 그것이 0 으로 꺼진다 — 모멘텀 σ 가 실제 과거의
    516,493원/일에서 **1,223원/일(Bear 마지막 주)로 422배** 줄었다. `TARGET_SIGMA/σ`
    로 크기를 정하는 규칙에 그 수를 먹이면 명목배수가 1.52 → 119.4 로 **78배** 뛴다.
    「변동성이 없으니 더 걸어라」가 **없는 변동성**에 걸린 것이고, 결과가 둘이었다:

        ① 손익이 충격 크기에 **반비례**한다 — 손익 ∝ 충격, 배수 ∝ 1/충격 이라
          약분돼 Crisis(+250bp) 가 Bear(+100bp) 보다 작게 찍혔다.
        ② 버퍼가 **위험 몫**(2.5%p)을 보는데 크기는 **배수**에 사니, 버퍼를 뚫은
          그 한 주가 남은 지평의 배수를 정했다 — Bear 13주차(119.4) vs
          Crisis 12주차(31.4), **한 주 차이가 크기를 3.8배** 갈랐다.

    같은 병이 모멘텀 슬리브 **안**에도 있다(`pf0sim/signal.mom_dv01` 의 그 절 —
    `ctabacktest` 가 실현변동성으로 두 번 나누다 DV01 이 1.1e19원/bp 로 터졌다).
    거기는 커브 경로에서 σ 를 재는 자리라 이 층의 고침이 닿지 않는다 — 그래서
    **총위험 동결을 그대로 둔다**(가정으로 적는다).
    """
    return {k: al.pstdev(warm[k]) for k in KEYS}


def weights_frozen(al, dates, daily, sigma, *, buffer_pp, vol_timing,
                   warm_n: int) -> dict:
    """주간 사전 변동성 동일 — **σ 는 얼어 있다.** `allocate.weights` 의 한 가지만 다름.

    돌려주는 모양은 그 함수와 같다(`w`·`resets`·`skipped`·`gross`). 규칙도 같다:
    주 첫 영업일에 `TARGET_SIGMA/σ_k` 를 목표로 두고, 모든 슬리브의 **위험 몫**
    변화가 `buffer_pp` 보다 작으면 그 주는 안 친다.

    ★σ 가 얼었으므로 목표가 안 움직인다 ⇒ **되맞춤은 첫 주 한 번**이고 위험 몫은
     지평 내내 **정확히 1/3** 이다(`|배수_k|·σ_k = TARGET_SIGMA` 가 셋 다 같다).
     주마다 움직이는 것은 슬리브 **안**의 DV01 이고, 그게 `dv01` 계열이 말하는 것이다.

    C 의 북 배율도 **실제 과거**에서만 잰다 — 워밍업 창의 결합 손익에 얼린 배수를
    씌워 그 σ 를 재고, 천장 3.0 은 `allocate` 의 그 수를 그대로 쓴다.
    """
    n = len(dates)
    week_at = al.week_starts(dates)
    starts = set(week_at)
    # ★지평의 **첫 주 첫 영업일** — `warm_n` 자신이 아니다. 기준일(수요일)은 워밍업
    #  마지막 날(화요일)과 **같은 ISO 주**라 주 경계가 아니다(실측 2026-12-03:
    #  `warm_n` 에 걸었더니 재배분이 0 번으로 남았다).
    first_week = min((i for i in week_at if i >= warm_n), default=-1)
    want = {k: (al.TARGET_SIGMA / sigma[k]) if sigma[k] > 0 else 0.0 for k in KEYS}
    w = {k: [0.0] * n for k in KEYS}
    gross = [1.0] * n
    cur = {k: 0.0 for k in KEYS}
    resets: list[int] = []
    skipped: list[int] = []
    cur_gross = 1.0
    for i in range(n):
        if i in starts:
            prev = sum(abs(cur[k]) * sigma[k] for k in KEYS)
            if prev == 0.0:
                move = 1.0
            else:
                tgt = sum(want[k] * sigma[k] for k in KEYS)
                move = max(abs(want[k] * sigma[k] / tgt - abs(cur[k]) * sigma[k] / prev)
                           for k in KEYS)
            # ★지평의 첫 주는 **늘 친다** — 그 주가 시나리오용으로 북을 세우는 주다.
            #  버퍼는 「바꿀지」의 규칙이지 「설지」의 규칙이 아니다(`allocate.weights`
            #  가 창 첫 주에 같은 예외를 둔다). 이걸 안 두면 σ 가 얼려 있어 목표가
            #  안 움직이므로 **지평 안 재배분이 0 번**으로 적히고, 화면이 「한 번도
            #  안 되맞췄다」로 읽힌다 — 실제로는 첫 주에 세운 것이다.
            #  (`first_week` 가 그 주이고 `warm_n` 이 아니다 — 위의 그 실측.)
            if move >= buffer_pp or i == first_week:
                cur = dict(want)
                resets.append(i)
            else:
                skipped.append(i)
            if vol_timing:
                # ★**실제 과거**의 결합 손익으로만 잰다 — 경로 손익은 안 본다.
                comb = [sum(cur[k] * daily[k][j] for k in KEYS)
                        for j in range(max(0, warm_n - al.VOL_LOOKBACK), warm_n)]
                sd = al.pstdev(comb)
                cur_gross = min((al.TARGET_SIGMA / sd) if sd > 0 else 1.0, 3.0)
        for k in KEYS:
            w[k][i] = cur[k]
        gross[i] = cur_gross if vol_timing else 1.0
    return {"w": w, "resets": resets, "skipped": skipped, "gross": gross}


def run_combo(al, dates, daily, sigma, *, vol_timing, stop, since: int = 0) -> dict:
    """`since` = **워밍업 뒤 첫 칸**(= 지평의 첫날).

    비중은 **전 구간**에서 잰다(워밍업이 첫 주의 σ 를 주는 자리다). 그런데 손익과
    스톱은 **지평 안에서만** 센다 — 까닭 둘:

    1. 워밍업은 실제 과거이고 시나리오의 일부가 아니다. 거기서 스톱이 걸리면
       발동일이 `start` 보다 앞서고, 화면은 그걸 적을 자리가 없다.
    2. 슬리브 몫을 워밍업부터 세면 지평 밖 60봉이 끼어 `Σ bySleeve != total` 이
       된다(실측 2026-12-03: 1.84억 차이).

    ★그리고 배율은 `apply_stop` 과 **한 칸까지** 같아야 한다: 그 함수는 `hit` 을
     루프 안에서 세우므로 **발동일 그 자신은 안 줄인다**(`i > hit`). `i >= hit` 로
     적었더니 심은 결함이 스톱을 발동시킨 판에서 0.64% 가 갈렸다 — 그 결함이
     잡아 준 자리다.
    """
    w = weights_frozen(al, dates, daily, sigma, buffer_pp=al.BUFFER_PP,
                       vol_timing=vol_timing, warm_n=since)
    pdates = dates[since:]
    pdaily = {k: daily[k][since:] for k in KEYS}
    pw = {k: w["w"][k][since:] for k in KEYS}
    pg = w["gross"][since:]
    st = al.apply_stop(KEYS, pdates, pdaily, pw, pg, enabled=stop)
    hit = st["stopAt"]
    # 슬리브마다 **일별 기여**를 들고 있는다 — 끝값(`bySleeve`)은 그 합이고,
    # 「경로 위 누적 손익」 카드가 주 끝마다 이 누적을 집는다. 두 수가 같은
    # 곱셈에서 나오므로 그림의 마지막 점이 표의 끝값과 어긋날 길이 없다.
    byd = {k: [] for k in KEYS}
    for i in range(len(pdates)):
        mult = pg[i] * (al.STOP_SCALE if (hit is not None and i > hit) else 1.0)
        for k in KEYS:
            byd[k].append(pw[k][i] * pdaily[k][i] * mult)
    return {"daily": st["daily"], "stopAt": hit, "stopDate": st["stopDate"],
            "w": w["w"], "resets": w["resets"], "skipped": w["skipped"],
            "bySleeve": {k: sum(v) for k, v in byd.items()},
            "bySleeveDaily": byd, "gross": pg}


def weekly_shares(al, dates, w, sigma) -> tuple[list[dict], list[int]]:
    """주마다의 **위험 몫**(합 1) + 그 주의 첫 영업일 색인.

        몫_k(i) = |배수_k(i)|·σ_k  ÷  Σ_j |배수_j(i)|·σ_j      (σ 는 얼린 것)

    ★★★**앞판은 명목 몫을 위험 몫이라 적고 있었다** — 백테스트 카드(`risk_shares`)와
     **다른 양**을 같은 이름으로 실었다(실측 2026-12-03). `TARGET_SIGMA/σ` 를 그냥
     정규화하면 「모멘텀 78.7% → 99.8%」가 나오는데, 그것은 **「모멘텀이 제일
     조용하다」**는 뜻이고 「위험이 쏠렸다」가 아니다.

    백테스트의 그 함수를 못 부르는 까닭 하나: 저쪽은 σ 를 **그 자리에서 다시 잰다**
    (`_sigma_before` — 역사에서는 그게 맞다). 이 면의 σ 는 **얼린 수**라 같은 셈을
    같은 입력으로 못 먹인다. 식은 한 자도 같다.
    """
    starts = al.week_starts(dates)
    rows = []
    for i in starts:
        c = {k: abs(w[k][i]) * sigma[k] for k in KEYS}
        tot = sum(c.values())
        rows.append({k: (c[k] / tot if tot > 0 else 1.0 / len(KEYS)) for k in KEYS})
    return rows, starts


def weekly_dv01(al, dv01: dict, w, starts: list[int], pad: int) -> dict:
    """주마다의 **슬리브별 총 DV01**(원/bp, 음수 없음) — 쌓아 그리는 자리.

        dv01[슬리브][주] = 명목배수_슬리브(그 주) × Σ_다리 |DV01_다리(그 주)|

    쌓이는 그림이므로 **부호를 뺀다**(다리끼리 상쇄시키면 「북이 작다」로 읽히는데
    쌓은 막대의 뜻은 「얼마를 걸고 있나」다). C 의 북 배율은 **따로** 싣는다
    (`riskScale`) — 여기에 곱해 두면 두 수가 한 막대에 섞인다.
    """
    out = {}
    for s in KEYS:
        row = []
        for i in starts:
            gross = sum(abs(v[i - pad]) for v in dv01[s].values())
            row.append(round(w[s][i] * gross, 2))
        out[s] = row
    return out


# ── 굽기 ───────────────────────────────────────────────────────────────────

def build(verbose: bool = True) -> dict:
    from scripts.pf0 import allocate as al
    from scripts.pf0sim import price, shock, signal
    from scripts.pf0sim.curves import base_market, irs_pct

    t0 = time.time()
    mkt = base_market()
    asof = mkt["asof"]
    base = dt.date.fromisoformat(asof)
    paths = shock.all_paths(base)
    hist = signal.mr_history()
    t_sig = time.time()
    per = sleeve_paths(mkt, paths, hist)
    calls = per.pop("_calls")
    t_price = time.time()

    wdates, warm = warmup(al)
    pad = len(wdates)
    sigma = frozen_sigma(al, warm)

    combos: dict[str, dict] = {}
    rows_log = []
    for cid, mid, vt, stop_on in COMBOS:
        scen = []
        for p in paths:
            cell = per[p.key]
            dates = wdates + [d.isoformat() for d, _c, _f in p.steps]
            series = {k: warm[k] + cell["daily"][k] for k in KEYS}
            r = run_combo(al, dates, series, sigma, vol_timing=vt, stop=stop_on,
                          since=pad)
            d_path = r["daily"]        # 이미 지평만이다
            shares, starts = weekly_shares(al, dates, r["w"], sigma)
            keep = [j for j, i in enumerate(starts) if i >= pad]
            weights = {k: [round(shares[j][k], 6) for j in keep] for k in KEYS}
            dv01_wk = weekly_dv01(al, cell["dv01"], r["w"],
                                  [starts[j] for j in keep], pad)
            risk_scale = ([round(r["gross"][starts[j] - pad], 6) for j in keep]
                          if vt else None)
            skipped = [i for i in r["skipped"] if i >= pad]
            resets = [i for i in r["resets"] if i >= pad]
            total = sum(d_path)
            mdd = mdd_of(d_path)
            stop_i = r["stopAt"]       # 경로 기준 색인이다(워밍업을 안 센다)
            cum, acc = [], 0.0
            for x in d_path:
                acc += x
                cum.append(round(acc, 2))
            # 주 끝마다의 **슬리브별 누적 손익** — 「경로 위 누적 손익」 카드가 쓴다.
            #
            # ★마디를 주 **끝**에 둔다. 주 시작에 두면 마지막 주의 손익이 그림에서
            #  빠져 **그림의 끝점이 표의 끝값과 달라진다** — 한 화면에서 두 수가
            #  서로를 반박하는 모양이고, 그게 제일 나쁜 실패다. 아래 `assert` 가
            #  그 항등식을 굽는 자리에서 잰다.
            wk = [starts[j] - pad for j in keep]
            seg_end = [(wk[i + 1] - 1) if i + 1 < len(wk) else len(d_path) - 1
                       for i in range(len(wk))]
            cum_sleeve = {}
            for k in KEYS:
                acc_k, pre = 0.0, []
                for x in r["bySleeveDaily"][k]:
                    acc_k += x
                    pre.append(acc_k)
                cum_sleeve[k] = [round(pre[e], 2) for e in seg_end]
            assert abs(sum(cum_sleeve[k][-1] for k in KEYS) - total) < 1.0, \
                "슬리브 누적의 끝이 북 손익과 안 맞아요 — 그림과 표가 갈린다"
            # ★주마다의 **사연** — 화면에 그 주의 일을 적을 자리가 여기 하나다.
            #  재배분 꼬리표의 개수가 `reallocations` 와 **같아야** 한다(계약).
            reset_at, skip_at = set(resets), set(skipped)
            stop_week = None
            if stop_i is not None:
                for j in keep:
                    if starts[j] - pad <= stop_i:
                        stop_week = starts[j]
            rows = []
            for wn, j in enumerate(keep):
                i = starts[j]
                t = ("재배분" if i in reset_at
                     else "버퍼로 건너뜀" if i in skip_at else None)
                if stop_week == i:
                    t = "{} · 낙폭 스톱".format(t) if t else "낙폭 스톱"
                rows.append({"week": wn, "date": dates[i],
                             "irs10y": round(irs_pct(p, i - pad, "10Y", mkt), 4),
                             "trigger": t})
            assert sum(1 for r in rows if (r["trigger"] or "").startswith("재배분")) \
                == len(resets), "재배분 꼬리표 수가 reallocations 와 안 맞아요"
            assert all(len(weights[k]) == len(rows) for k in KEYS), \
                "주간 비중과 path 의 길이가 안 맞아요 — 화면이 조용히 잘린 그림을 그린다"
            scen.append({
                "key": p.key, "label": p.label,
                "shock": shock.shock_copy(p.key, p.label, p.shock_bp),
                "total": round(total, 2),
                "bySleeve": {k: round(r["bySleeve"][k], 2) for k in KEYS},
                "maxDrawdown": round(-mdd, 2),  # ★**음수**로 내보낸다 — `mdd_of` 머리의 그 규약
                "weights": weights,
                "cumBySleeve": cum_sleeve,
                "dv01": dv01_wk,
                "riskScale": risk_scale,
                "daily": cum,
                "reallocations": len(resets),
                "bufferSkipped": len(skipped),
                "stopDate": r["stopDate"],
                "terminalOnly": False,
                "engineNote": None,
            })
            rows_log.append((cid, p.label, total, -mdd, weights["momentum"][-1],
                             len(resets), len(skipped), scen[-1]["stopDate"]))
            scen[-1]["path"] = rows
            assert all(len(dv01_wk[k]) == len(rows) for k in KEYS),                 "슬리브 DV01 과 path 의 길이가 안 맞아요"
            assert risk_scale is None or len(risk_scale) == len(rows),                 "riskScale 과 path 의 길이가 안 맞아요"
        combos[cid] = {"scenarios": scen}

    d0 = per[paths[0].key]["diag"]
    # ★스톱이 **한 번도 안 걸리면 그 사실을 적는다.** 조용히 비워 두면 보는 사람이
    #  「스톱이 지켜 줬다」로 읽는데, 실제로는 문턱이 북의 척도보다 멀어서 걸릴 수가
    #  없는 것이고 그 둘은 다른 말이다(옛 시험 `test_6b` 가 세운 규율).
    fired = sorted({"{} / {}".format(cid, sc["label"])
                    for cid, c in combos.items() for sc in c["scenarios"]
                    if sc["stopDate"]})
    # 스톱을 켠 칸의 수 — 「n칸 중 m칸」의 분모. 조합 이름이 열쇠라 셈이 한 줄이다.
    on_cells = sum(len(combos[cid]["scenarios"]) for cid, _m, _v, on in COMBOS if on)
    def ratio(k: str) -> str:
        """Crisis ÷ Bear 의 슬리브 손익 비 — **적재물에서 낸다.**

        손으로 적어 두면 다시 구운 날 가정문만 옛 수를 말한다(2026-12-03 에 실제로
        그랬다). 시나리오 이름이 바뀌거나 분모가 0 에 붙으면 「n/a」다.
        """
        by = {sc["label"]: sc["bySleeve"] for sc in combos[DEFAULT_COMBO]["scenarios"]}
        a, b = by.get("Crisis", {}).get(k), by.get("Bear", {}).get(k)
        if a is None or not b or abs(b) < 1.0:
            return "n/a"
        return "{:.2f}".format(a / b)

    stop_note = ([
        "낙폭 스톱은 **손잡이로 실어요** — 끔·켬 두 판이 다 구워져 있어요. 그런데 "
        "이번 적재물에서는 {}칸 어디서도 **한 번도 안 걸려요**: 지켜 준 게 아니라 "
        "문턱이 멀어서 못 걸리는 거예요(경로가 직선이라 낙폭이 작고, 문턱은 북의 "
        "연환산 변동성 1.5배). 그래서 두 판의 수가 한 자도 같아요."
        .format(on_cells)
    ] if not fired else [
        "낙폭 스톱은 **손잡이로 실어요** — 끔·켬 두 판이 다 구워져 있어요. 켠 판 "
        "{}칸 중 **{}칸**에서 걸려요: {}. 걸린 날 종가부터 총위험이 절반이에요"
        "(`stopDate` 가 그 날이고 표의 「스톱 발동」 칸이 그 날짜예요). 그 배수 1.5 도 "
        "가정이에요. 끈 판을 고르면 같은 경로를 **안 줄인 채로** 끝까지 들고 간 수예요."
        .format(on_cells, len(fired), " · ".join(fired))
    ])
    body = {
        "generated": dt.date.today().isoformat(),
        "mode": "sim",
        "engine": "rateslab",
        "start": asof,
        "horizon": {"end": paths[0].steps[-1][0].isoformat(),
                    "days": len(paths[0].steps) - 1},
        "keys": KEYS,
        "combos": combos,
        "defaultCombo": DEFAULT_COMBO,
        "assumptions": al.ASSUMPTIONS + stop_note + [
            "값은 Rateslab **시뮬레이션 엔진**(`POST /api/simulate`)이 내요 — 백테스트와 "
            "**다른 가격기**이고 그게 설계예요(백테스트 포트는 경로 시뮬을 일부러 빼요). "
            "다리마다 단위 포지션 하나를 180일 경로에 재워 받은 일별 손익에, 그날의 "
            "DV01 몫을 곱해 더했어요. 세 다리를 한 요청으로 돈 값과 하나씩 돈 값의 "
            "합이 0.0000원 차이라 이 합성이 구성상 정확해요.",
            "시나리오 넷은 시뮬 화면의 씨앗 그대로예요(지평 끝 +30 · −50 · +100 · "
            "+250bp · 앵커 3Y · 180일 · ramp). 제가 고른 수가 아니에요.",
            "커브는 **평행이동이 아니에요**: 금통위 이벤트가 없으니 1D·3M 마디는 "
            "0bp 이고 6M 은 목표의 1/3, 1Y 이상이 목표예요. 「기준금리는 그대로인데 "
            "3Y 가 오른다」는 시나리오예요.",
            "램프는 **영업일로** 정규화돼요 — 주말·휴일에는 커브가 안 움직여요.",
            "스프레드 성분이 0 인 금리 시나리오라 25계열 중 값이 움직이는 건 "
            "**{}개**뿐이에요(선물 아웃라이트 둘). 스프레드가 안 움직이면 z 가 사그라들어 "
            "나머지는 지평 안에서 포지션을 접어요 — 지어낸 게 아니라 규칙이 그렇게 돌아요."
            .format(d0["mr"]["seriesMoved"]),
            "모멘텀 네 테마의 **부호는 지평 내내 고정**이에요 — 거시 사본을 미래로 "
            "늘리지 않았어요(늘리면 제가 거시를 예측한 거예요). 등록 가중의 절반이 "
            "그래서 변동성 타깃만으로 움직여요.",
            "다리는 기준일에 세워 180일을 그대로 들고 가요 — 엔진이 잔존을 깎으니 "
            "3Y 는 지평 끝에 DV01 이 약 16% 줄어 있어요. 슬리브 규약은 상시만기라 "
            "그만큼 뒷날 민감도를 덜 잡아요.",
            "거래비용은 `pf0/costs.yaml` 의 왕복 bp 를 |ΔDV01| 에 반쪽 물려요 — "
            "엔진은 거래비용을 안 세고 캐리·롤다운·조달만 세요(두 번 안 먹어요).",
            "★**낙폭을 백테스트와 나란히 읽지 마세요.** 경로가 결정적인 영업일 "
            "직선이라 **구성상 낙폭이 거의 없어요**. 그래서 **칼마를 이 면에서 "
            "걷었어요** — 분모가 인공물이면 비율이 뜻이 없어요. 이 칸이 말하는 건 "
            "「이 시나리오가 그대로 오면 어떤 모양이냐」이고 「성적이 이만큼이냐」가 "
            "아니에요.",
            "`weights` 는 **위험 몫**이에요(`|명목배수|·σ` 의 비율) — 되맞추는 주에는 "
            "셋이 정확히 1/3 이고, 버퍼로 건너뛴 주에 벌어져요. 백테스트 카드와 **같은 "
            "양**이에요. ⚠앞판은 이 자리에 **명목 몫**을 실었고(모멘텀 78.7%→99.8%) "
            "그건 「모멘텀이 제일 조용하다」는 뜻이지 「위험이 쏠렸다」가 아니었어요.",
            "`dv01[슬리브]` 는 그 슬리브의 **총 DV01**(원/bp)이에요 — 다리별 DV01 의 "
            "**절댓값 합**에 그 주의 명목배수를 곱한 것이고, 쌓아 그리는 자리라 부호를 "
            "뺐어요. C 의 북 전체 배율은 여기 안 곱하고 `riskScale` 로 따로 실어요"
            "(A 는 `null` 이에요).",
            "★★★**사전 변동성은 「시작일 기준 과거 60영업일」로 얼려요** "
            "[OWNER 2026-12-03] — **가상 경로로 다시 재지 않아요.** 경로가 영업일 직선 "
            "램프라 그 위에서 σ 를 재면 0 으로 꺼지고, `목표σ/σ` 로 크기를 정하는 규칙이 "
            "**없는 변동성**에 명목을 걸어요. 얼린 덕에 위험 몫이 지평 내내 셋 다 "
            "**정확히 1/3** 이에요.",
            "그래서 충격이 커지면 추세 슬리브의 손익도 **같이** 커져요 — 모멘텀 손익이 "
            "Crisis ÷ Bear = **{}** 로 램프 배수 2.5 에 맞아요.".format(ratio("momentum")),
            "⚠**북 전체**는 충격에 비례하지 않아요 — 세 슬리브가 금리 방향에 "
            "다르게 반응해서예요(Crisis÷Bear: 모멘텀 {} · MR {} · RV {}). RV 는 "
            .format(ratio("momentum"), ratio("mr"), ratio("rv")) + 
            "크레딧 매수 + IRS 페이라 금리가 많이 오를 때 캐리·롤 쪽으로 손익이 나므로 "
            "충격에 선형이 아니에요. 비례를 기대할 수 있는 건 **추세 슬리브** 하나예요.",
            "⚠`dv01` 중 **주마다 움직이는 건 MR 하나**예요(0.0012~0.0136억/bp). RV 는 "
            "매달 고르기가 바뀌어도 **총 DV01 이 구성상 일정**해요(단위 DV01 짜리 세 칸 + "
            "합이 1 인 테너매칭 헤지). 모멘텀은 바로 아래 적은 **총위험 동결** 때문에 "
            "일정해요. 쌓은 막대에서 움직이는 띠는 MR 이에요 — 셋이 다 움직인다고 읽지 "
            "마세요.",
            "★모멘텀의 **총위험은 기준일에 묶었어요**(가정). 이 슬리브는 **커브 경로**에서 "
            "실현변동성을 재 두 번 나누는데(`ctabacktest`), 직선 경로에는 그 변동성이 없어서 "
            "배율이 터져요(실측: 안 묶으면 지평 끝 DV01 이 1.1e19원/bp — 가격 차분의 "
            "표준편차가 4.3e-14 로 **부동소수점 잡음**이에요). 이건 슬리브 **안**의 자리라 "
            "배분 층의 σ 동결이 안 닿아요 ⇒ 동결을 그대로 뒀어요. 테너 배분과 부호는 "
            "날마다 그대로 다시 돌아요.",
        ],
        "diagnostics": {
            "engineCalls": calls,
            "calendarDays": shock.SIM_DAYS,
            "legs": sorted({k for p in paths for k in per[p.key]["legs"]}),
            "mrSeries": d0["mr"],
            "momentum": d0["momentum"],
            "rv": {p.key: per[p.key]["diag"]["rv"] for p in paths},
            # ★굽는 데 걸린 시간은 **몸통에 안 적는다** — 해시에 들어가면 같은
            #  자료로 두 번 구운 결과가 다른 해시가 된다(재현성 시험의 그 자리).
            #  시간은 stdout 으로만 말한다.
        },
    }
    body = _plain(body)
    body["hash"] = digest(body)
    if verbose:
        print("\n  {:<12}{:<8}{:>16}{:>16}{:>8}{:>7}{:>7}  {}".format(
            "조합", "케이스", "손익", "최대낙폭", "모멘위험몫", "재배분", "버퍼", "스톱"))
        for cid, lab, tot, mdd, shr, res, skp, sd in rows_log:
            print("  {:<12}{:<8}{:>16,.0f}{:>16,.0f}{:>8.4f}{:>7}{:>7}  {}".format(
                cid, lab, tot, mdd, shr, res, skp, sd or "-"))
        print("\n  엔진 호출 {}회 · 신호 {:.1f}s · 가격 {:.1f}s · 전체 {:.1f}s".format(
            calls, t_sig - t0, t_price - t_sig, time.time() - t0))
    return body


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--stdout", action="store_true")
    args = ap.parse_args(argv)
    sys.path.insert(0, str(BACKEND))
    body = build(verbose=not args.stdout)
    text = json.dumps(body, ensure_ascii=False, sort_keys=True, indent=1) + "\n"
    if args.stdout:
        sys.stdout.write(text)
        return 0
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(text, encoding="utf-8", newline="\n")
    print("\nwrote {} ({:,} bytes) · hash {}".format(
        OUT_PATH, len(text.encode("utf-8")), body["hash"][:16]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
