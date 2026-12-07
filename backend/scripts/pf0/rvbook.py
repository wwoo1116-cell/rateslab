# -*- coding: utf-8 -*-
"""RV 북을 **한 곳에서** 짠다 — 화면과 백테스트가 같은 포트폴리오를 본다.

## 왜 이 모듈이 생겼나 [OWNER 2026-12-08]

어제까지 RV 는 **세 가지**였다:

  ① 백테스트가 채점한 것 — 싼 3칸에 **단위 DV01 100만원/bp** 씩 + IRS 테너매칭
     헤지(추상). 실제 장수도, 실제 명목도 아니었다.
  ② 화면이 보여 준 것 — 100억 10장의 **현물 북**(`_rv_lot_plan`).
  ③ 그 둘 사이에 아무 계약도 없었다 — 다른 포트폴리오를 한 이름으로 불렀고,
     12-04 에 화면의 평균 듀레이션이 2.37년이 되었을 때 백테스트는 **그 사실을
     모르는 채** 계속 1년짜리 헤지 북을 채점하고 있었다.

오너 결정: **「트레이더가 보는 북」과 「백테스트가 채점하는 북」은 같은 것이어야
한다.** 그래서 장수 배분을 이 모듈 하나가 지고, 적재 캐시에 **실제 장수·명목·
DV01 이 적힌 보유표**가 들어간다. 백테스트는 그 표를 값매기고(`rateslab.rv_engine`
→ `cashbond`), 화면은 그 표의 마지막 날을 세운다. 갈리면 `guards/rv-book-single-source`
가 빨개진다.

## 규칙 (오너 제약)

  · 잔존만기 **≤3Y** · 등급 **AA− 이상** (`bookpipe.RV_MIN_GRADES`)
  · 티켓 **100억** · 늘 **10장** = 현금 1,000억 전액
  · 평균 듀레이션 **0.8~1.2Y** (= DV01 800만~1,200만원/bp)
  · 한 종목 **절반(5장) 초과 금지** — ★**천장을 스스로 올리지 않는다.**
    옛 `_rv_lot_plan` 은 후보가 적으면 천장을 올려 10장을 한 종목에 넣었다
    (12-04 실측: 은행채 2.5Y ×10 · 평균 듀레이션 2.365년). 그것이 집중위험이고
    「우량 회사채 10장」의 뜻이 아니다.
  · **O1 — 순위를 더 내려간다**: 싼 순서 위에서 후보를 K=3 부터 아래로 넓혀,
    위 제약을 **모두** 만족하는 북이 처음 성립하는 깊이에서 멈춘다. 「싸다」는
    신호를 바꾸지 않는다 — 같은 순위를 더 읽을 뿐이다.
  · 성립하는 북이 없으면 **담을 수 있는 만큼만 담고 모자람을 적는다**
    (`shortfall`). 조용히 천장을 올려 채우지 않는다.

## 결정일 — 완성된 달만 백테스트에 들어간다

결정일은 그 달의 마지막 관측일이다. **미완성 달의 결정일은 「자료의 끝날」**이라
날마다 움직인다(2026-12 실측: 12-01·02·03·04 에 네 번 다른 셋). 그래서
`monthly_books(... include_provisional=False)` 가 기본이고 백테스트는 **완성된
달만** 쥔다. 미완성 달은 `provisional_book()` 으로 따로 내서 화면이 「잠정」으로
세운다(기준일과 「월말에 확정」을 함께 적는다).
"""
from __future__ import annotations

import itertools

from app import creditmatrix as cm
from app import rv as rvscreen

from scripts.pf0 import bookpipe as bp

#: 티켓 하나. `bookpipe_build.LOT_KRW` 와 같은 수이고, 그 모듈이 이 값을 쓴다.
LOT_KRW = 10_000_000_000.0
#: 한 종목 천장 — **절대** 올리지 않는다.
MAX_LOTS_PER_NAME = bp.RV_LOTS // 2
#: 평균 듀레이션 밴드 → 목표 DV01 의 허용폭. 0.8~1.2Y = 800만~1,200만원/bp.
DUR_BAND = bp.RV_DUR_BAND
#: 순위를 내려가는 깊이 사다리 — 얕은 쪽이 먼저다(싼 것을 먼저 쥔다).
DEPTHS = (3, 4, 5, 6, 8, 10, 12, 16, 20)
#: 3개월 캐리를 적을 때 쓰는 영업일 수(화면의 `carry3m`).
BARS_Q = 63.0
DAYS_Y = 252


def grade_of(sector: str) -> str | None:
    """`BD` → `AAA`. 사상은 `creditmatrix.BOND_TYPES` 그것이다(두 곳에 안 적는다)."""
    full = cm.BOND_TYPES.get(sector, sector)
    bits = full.split()
    if len(bits) > 1 and bits[-1][0] in "ABC":
        return bits[-1]
    return None


def ranked(spreads: dict, cr, date: str, at: dict[str, int]) -> list[dict]:
    """그 날의 **싼 순서** — 신호 그대로(`rv.rank_pct`), 손대지 않는다."""
    i = at[date]
    rows = []
    for (sector, tenor), s in spreads.items():
        hist = s.iloc[max(0, i - rvscreen.ANNUAL_OBS + 1):i + 1].dropna()
        now = s.iloc[i]
        if now != now or len(hist) < rvscreen.ANNUAL_OBS:      # NaN 또는 짧은 역사
            continue
        rows.append({"sector": sector, "tenor": tenor,
                     "pct": float(rvscreen.rank_pct(list(hist), float(now)))})
    rows.sort(key=lambda r: -r["pct"])
    return rows


def eligible(cr, date: str, rows: list[dict], call_rate: float) -> list[dict]:
    """제약을 통과한 후보만 — ≤3Y · AA− 이상 · 값매김 가능.

    `edge`(고르는 점수)는 옛 `_rv_lot_plan` 과 **같은 식**이다: 「싸다」(0~1) +
    연 캐리(%). 신호를 바꾸지 않으려고 그 식을 그대로 들고 온다.
    """
    out = []
    for r in rows:
        tenor = r["tenor"]
        years = cm.TENOR_YEARS.get(tenor)
        if years is None or years > bp.RV_MAX_TENOR_Y:
            continue
        gr = grade_of(r["sector"])
        if gr is not None and gr not in bp.RV_MIN_GRADES:
            continue
        y = cr.at[date, (r["sector"], tenor)]
        if y != y:
            continue
        dur = rvscreen.par_duration(float(y) / 100.0, years)
        if dur <= 0:
            continue
        carry_day = (float(y) - call_rate) / 100.0 / DAYS_Y     # 1원당 하루 캐리
        out.append({
            "key": f"CREDIT:{r['sector']}:{tenor}", "sector": r["sector"],
            "tenor": tenor, "years": years, "grade": gr,
            "dur": float(dur), "yieldPct": float(y), "rank": r["pct"],
            "carryPerKrwDay": carry_day,
            "edge": r["pct"] / 100.0 + carry_day * DAYS_Y * 100.0,
        })
    return out


#: 설계 목표 DV01(1,000만원/bp = 평균 1년)의 **좁은 창** — 릴리스 점검이 쥔 북에
#: 거는 그 창(±15%)이고, 오너 밴드(0.8~1.2Y = ±20%) **안쪽**이다. 둘 다 만족하는
#: 조합이 있으면 그것을 먼저 고른다 — 더 좁은 쪽을 고르는 것은 느슨해지는 것이
#: 아니고, 그래야 화면의 북이 관문을 그냥 통과한다.
TIGHT = 0.15


def plan_lots(cands: list[dict], *, window: float | None = None) -> tuple[dict[str, int], bool]:
    """후보 → 장수. **밴드 안 + 한 종목 절반 이하**인 조합 중 점수가 가장 큰 것.

    돌려주는 둘째 값은 「제약을 다 지켰나」다. 못 지키면 빈 사전을 돌려준다 —
    **부분으로 채우는 판단은 호출부**(`book_at`)가 내린다.
    """
    cands = sorted(cands, key=lambda c: -c["edge"])[:8]
    n = len(cands)
    if not n:
        return {}, False
    lot_dv01 = [LOT_KRW * c["dur"] * 1e-4 for c in cands]
    if window is None:
        lo = LOT_KRW * bp.RV_LOTS * DUR_BAND[0] * 1e-4
        hi = LOT_KRW * bp.RV_LOTS * DUR_BAND[1] * 1e-4
    else:
        mid = LOT_KRW * bp.RV_LOTS * 1.0 * 1e-4       # 평균 1년 = 1,000만원/bp
        lo, hi = mid * (1.0 - window), mid * (1.0 + window)
    best = None
    for combo in itertools.product(range(MAX_LOTS_PER_NAME + 1), repeat=n):
        if sum(combo) != bp.RV_LOTS:
            continue
        dv = sum(c * d for c, d in zip(combo, lot_dv01))
        if not (lo <= dv <= hi):
            continue
        score = sum(c * x["edge"] for c, x in zip(combo, cands))
        if best is None or score > best[0]:
            best = (score, combo)
    if best is None:
        return {}, False
    return ({c["key"]: k for c, k in zip(cands, best[1]) if k}, True)


def _partial(cands: list[dict]) -> dict[str, int]:
    """성립하는 북이 없을 때 — **담을 수 있는 만큼**. 싼 것부터 한 종목 5장까지.

    밴드를 못 맞추는 상황에서 10장을 억지로 채우면 그것이 12-04 의 쏠림이다.
    그래서 여기서는 **장수를 덜 채운다**(현금이 남는 것을 `shortfall` 이 적는다).
    """
    lots: dict[str, int] = {}
    left = bp.RV_LOTS
    for c in sorted(cands, key=lambda x: -x["edge"]):
        if left <= 0:
            break
        take = min(MAX_LOTS_PER_NAME, left)
        if take > 0:
            lots[c["key"]] = take
            left -= take
    return lots


def summarise(cands: list[dict], lots: dict[str, int]) -> dict:
    by = {c["key"]: c for c in cands}
    n = sum(lots.values())
    dur = (sum(by[k]["dur"] * v for k, v in lots.items()) / n) if n else None
    dv01 = sum(LOT_KRW * by[k]["dur"] * 1e-4 * v for k, v in lots.items())
    return {
        "lots": dict(lots), "lotsTotal": n,
        "avgDur": (round(dur, 4) if dur is not None else None),
        "dv01": round(dv01, 2), "notional": n * LOT_KRW,
        "maxShare": (round(max(lots.values()) / n, 4) if n else None),
    }


def book_at(spreads: dict, cr, date: str, at: dict[str, int],
            call_rate: float) -> dict:
    """한 결정일의 북 — **O1**: 제약이 성립하는 가장 얕은 깊이에서 멈춘다."""
    rows = ranked(spreads, cr, date, at)
    tried = []
    for depth in DEPTHS:
        cands = eligible(cr, date, rows[:depth], call_rate)
        if not cands:
            tried.append(depth)
            continue
        # 좁은 창(±15%) 먼저, 안 되면 오너 밴드(0.8~1.2Y).
        lots, ok = plan_lots(cands, window=TIGHT)
        if not ok:
            lots, ok = plan_lots(cands)
        if ok:
            out = summarise(cands, lots)
            out.update({"date": date, "depth": depth, "cands": cands,
                        "shortfall": None})
            return out
        tried.append(depth)
    # 어느 깊이에서도 제약이 안 선다 — 담을 수 있는 만큼 담고 **적는다**.
    cands = eligible(cr, date, rows[:max(DEPTHS)], call_rate)
    if not cands:
        return {"date": date, "depth": None, "cands": [], "lots": {},
                "lotsTotal": 0, "avgDur": None, "dv01": 0.0, "notional": 0.0,
                "maxShare": None,
                "shortfall": "후보가 없어요 — 3년 이하·AA− 이상에서 값매길 칸이 "
                             "하나도 없습니다."}
    lots = _partial(cands)
    out = summarise(cands, lots)
    #: 무엇이 모자랐나를 **구별해서** 적는다 — 장수가 모자란 것과 밴드를 못 맞춘
    #  것은 다른 일이고, 고치는 방법도 다르다(후보를 늘리기 vs 천장을 다시 보기).
    short_lots = bp.RV_LOTS - out["lotsTotal"]
    if short_lots > 0:
        short = (f"후보가 적어 {out['lotsTotal']}장만 담았어요 — 한 종목 "
                 f"{MAX_LOTS_PER_NAME}장 천장을 지키면 "
                 f"{short_lots * LOT_KRW / 1e8:,.0f}억이 남습니다"
                 f"(순위 {max(DEPTHS)}칸까지 내려갔습니다).")
    else:
        short = (f"평균 듀레이션 {out['avgDur']}년으로 밴드 "
                 f"{DUR_BAND[0]}~{DUR_BAND[1]}Y 밖입니다 — 한 종목 "
                 f"{MAX_LOTS_PER_NAME}장 천장을 지키며 10장을 담았고, 순위 "
                 f"{max(DEPTHS)}칸까지 내려가도 밴드에 드는 조합이 없었어요.")
    out.update({"date": date, "depth": None, "cands": cands, "shortfall": short})
    return out


def decision_dates(cr, *, include_provisional: bool = False) -> list[str]:
    """달마다의 결정일 = 그 달의 마지막 관측일.

    `include_provisional=False`(기본)면 **마지막 달이 아직 안 끝났을 때** 그 달의
    결정일을 뺀다 — 미완성 달의 결정일은 자료가 하루 늘 때마다 움직이므로
    백테스트가 그것을 쥐면 **채점이 날마다 바뀐다**(2026-12 실측: 나흘에 네 번).
    """
    dates = list(cr.index)
    last: dict[str, str] = {}
    for d in dates:
        last[d[:7]] = d
    out = sorted(last.values())
    if include_provisional or not out:
        return out
    tail = out[-1]
    month = tail[:7]
    # 그 달 뒤에 다른 달의 관측이 없고, 그 달의 관측이 15일 미만이면 미완성이다.
    if not [d for d in dates if d[:7] > month] and \
            len([d for d in dates if d[:7] == month]) < 15:
        return out[:-1]
    return out


def monthly_books(cr, rates, *, include_provisional: bool = False) -> dict[str, dict]:
    """결정일 → 북. 백테스트와 화면이 **같은 이 표**를 쓴다."""
    from scripts.pf0 import adapter_rv as arv          # 지연 임포트(순환 방지)

    spreads = arv._spreads(cr)
    at = {d: i for i, d in enumerate(cr.index)}
    out = {}
    for d in decision_dates(cr, include_provisional=include_provisional):
        if d not in rates.index:
            continue
        out[d] = book_at(spreads, cr, d, at, float(rates.at[d, "call_rate"]))
    return out


def provisional_book(cr, rates) -> dict | None:
    """미완성 달의 **잠정** 북 — 화면이 「월말에 확정」이라 적고 세운다."""
    final = set(decision_dates(cr, include_provisional=False))
    alld = decision_dates(cr, include_provisional=True)
    if not alld or alld[-1] in final:
        return None
    d = alld[-1]
    if d not in rates.index:
        return None
    from scripts.pf0 import adapter_rv as arv

    spreads = arv._spreads(cr)
    at = {i_d: i for i, i_d in enumerate(cr.index)}
    book = book_at(spreads, cr, d, at, float(rates.at[d, "call_rate"]))
    book["provisional"] = True
    return book
