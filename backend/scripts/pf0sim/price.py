# -*- coding: utf-8 -*-
"""**엔진이 값을 낸다** — `/api/simulate` 로 단위 다리 하나를 180일 경로에 재운다.

    unit_daily(inst, path)[b]  =  그 다리 **1,000,000원/bp** 가 영업일 b 에 번 돈

슬리브 손익은 그 단위 손익에 **그날의 DV01 몫**을 곱해 더한 것이다:

    sleeve[b] = Σ_다리  (dv01[다리][b] / UNIT) × unit_daily[다리][b]

## 왜 다리마다 따로 돌리나 — 합이 **정확히** 맞아서다

실측 2026-12-03: 스왑+채권+선물 셋을 한 요청으로 돌린 끝값과 하나씩 돌린 끝값의
합이 **0.0000원** 차이다. NPV 가 명목에 선형이라 구성상 그렇다. 그래서 다리마다
한 번 돌려 두면 어떤 비중 조합도 **엔진 재실행 없이** 선다 — 16조합 × 25주를
다시 돌릴 필요가 없다. 응답에는 다리별 **일별** 손익이 없으므로(`lines` 는 끝값만,
`decompositionDaily` 는 북 합계) 다리마다 한 요청이 유일한 길이다.

## 값은 엔진으로만 낸다

`shock.py` 가 커브를 되살리지만 그것은 **신호용**이다. 손익은 한 푼도 그 커브로
세지 않는다 — 두 번째 가격 정의를 두지 않는다는 이 리포의 규율이다.

## DV01 의 정의는 **엔진의 것**을 쓴다

단위 환산의 분모는 엔진이 day 0 대사줄에 적어 둔 `pvbp` 의 합이다(스왑은
`irsDailyReconciliation`, 채권·선물은 각자의 표). 내가 듀레이션으로 다시 재면
같은 수가 두 곳에 산다.

shortcut: 다리를 기준일에 세워 180일을 **그대로 들고 간다** — 엔진이 잔존을
깎으므로 3Y 는 지평 끝에 DV01 이 약 16% 줄어 있다. 슬리브 규약은 상시만기라
그만큼 뒷날의 민감도를 덜 잡는다. 지평이 길어지거나 회전이 더 빨라지면
「그날 새로 세운 다리」로 올려야 한다.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
from pathlib import Path

#: 단위 다리 하나의 DV01(원/bp). 슬리브 DV01 을 이것으로 나눠 곱한다.
UNIT_DV01 = 1_000_000.0
#: 엔진에 보낼 명목. 단위 환산이 뒤에 서므로 크기 자체는 자유다.
PROBE_NOTIONAL = 1e10

#: 섹터 글자 — 엔진의 `get_sector_curve_key` 가 읽는 말. 시나리오에 크레딧 칸이
#: 없으므로 `bondCurves` 에는 「국채」 하나뿐이고 나머지는 거기로 폴백한다
#: (조용한 0 이 아니라 **설계상 그렇다** — 이 시나리오는 금리 시나리오다).
SECTOR_LABEL = {"KTB": "국고채", "MSB": "통안채", "KDB": "특은채", "SPB": "공사채",
                "BD": "은행채", "CB1": "회사채", "CARD": "카드채", "OFB": "여전채"}

CACHE_DIR = Path(__file__).resolve().parents[2] / ".cache" / "pf0sim"


# ── 다리 하나를 엔진이 받는 모양으로 ───────────────────────────────────────

def swap_leg(tenor: str, years: float, par_pct: float, cd_pct: float,
             base: dt.date) -> dict:
    """IRS 리시브픽스 — DV01 이 **양수**(금리가 내리면 번다)."""
    mat = base + dt.timedelta(days=round(years * 365))
    return {"id": "IRS:" + tenor, "name": "IRS " + tenor, "book": "sim",
            "bondType": "swap", "sector": "IRS", "maturityDate": mat.isoformat(),
            "couponRate": par_pct, "frequency": 4, "notional": PROBE_NOTIONAL,
            "entryYield": par_pct, "evaluationAmount": 0.0, "tenor": tenor,
            "remainingDays": round(years * 365), "direction": 1,
            "currentFloatRate": cd_pct, "startDate": base.isoformat()}


def bond_leg(sector: str, tenor: str, years: float, y_pct: float,
             base: dt.date) -> dict:
    """현물 — 매수. 듀레이션은 화면(`rv.par_duration`)의 그 함수를 쓴다."""
    from app import rv as rvscreen

    dur = rvscreen.par_duration(y_pct / 100.0, years)
    pvbp = PROBE_NOTIONAL * dur * 1e-4
    key = "KTB:" + tenor if sector == "KTB" else "CREDIT:{}:{}".format(sector, tenor)
    return {"id": key, "name": "{} {}".format(SECTOR_LABEL[sector], tenor),
            "book": "sim", "bondType": "bond", "sector": SECTOR_LABEL[sector],
            "maturityDate": (base + dt.timedelta(days=round(years * 365))).isoformat(),
            "couponRate": y_pct, "frequency": 2, "notional": PROBE_NOTIONAL,
            "entryYield": y_pct, "evaluationAmount": PROBE_NOTIONAL,
            "mtmYield": y_pct, "duration": dur, "pvbp": pvbp, "tenor": tenor,
            "remainingDays": round(years * 365), "krdMap": {tenor: pvbp},
            "direction": 1}


def futures_leg(tenor: str, implied_pct: float, base: dt.date) -> dict:
    """국채선물 — **매수**(가격 롱 = 금리 하락에 번다) ⇒ DV01 양수.

    ★`mtmYield` 가 **벤더 내재금리**다(`app/futures.py` 의 그 규약 — 조정가 역산은
     최대 182bp 틀렸다). 엔진은 이 수준에서 KRX 표준물을 폐형으로 다시 값매김한다.
    """
    from irs_pricer.services.simulation.futures_pricing import FUT_YEARS, synth_pvbp

    years = FUT_YEARS[tenor]
    pvbp = PROBE_NOTIONAL / 100.0 * synth_pvbp(implied_pct, years)
    return {"id": "FUT:" + tenor, "name": "KTB{} 선물".format(years), "book": "sim",
            "bondType": "futures", "sector": "국채선물", "couponRate": 5.0,
            "notional": PROBE_NOTIONAL, "entryYield": implied_pct,
            "mtmYield": implied_pct, "evaluationAmount": 0.0,
            "duration": 0.0, "pvbp": pvbp, "tenor": tenor,
            "remainingDays": years * 365.0, "krdMap": {tenor: pvbp},
            "direction": 1, "startDate": base.isoformat()}


# ── 엔진 호출 ──────────────────────────────────────────────────────────────

def _dv01_base(resp: dict) -> float:
    """엔진 **자신이** day 0 대사줄에 적은 pvbp 합 — 내가 다시 재지 않는다."""
    for key in ("irsDailyReconciliation", "bondDailyReconciliation",
                "futuresDailyReconciliation"):
        v = resp.get(key)
        rows = v if isinstance(v, list) else (v or {}).get("rows")
        if rows:
            return float(sum(rows[0]["pvbp"].values()))
    raise RuntimeError("엔진이 대사줄을 안 줬어요 — DV01 을 못 셉니다")


def run_leg(leg: dict, path, irs_curves: list[dict]) -> list[float]:
    """다리 하나 × 경로 하나 → **일별** 단위 손익(원/영업일), UNIT_DV01 기준.

    돌려주는 길이는 `len(path.steps)` 이고 `[0] == 0.0` 이다(기준일은 안 번다).
    """
    from irs_pricer.services.simulation_service import (
        FrontendPosition, FrontendShockCurves, run_simulation)

    from .shock import assert_rescaled_payload

    # 값 호출도 같은 **재척도 노드**를 싣는다 ⇒ 전제 셋을 여기서도 못 박는다
    # (아래 `shock_mode`·`want_distribution` 상수가 그 검사의 입력이다).
    assert_rescaled_payload(path.nodes, shock_mode="matrix",
                            want_distribution=False)
    # ★경로의 **모든** 손잡이가 같이 실려야 한다 — 모양·경유점·금통위 이벤트.
    #  셋 중 하나라도 빠뜨리면 「신호는 되돌림 경로를 보는데 값은 한 줄 램프로
    #  난다」가 되고, 그것이 조용하다(2026-12-03 개정의 그 덫).
    resp = run_simulation(
        positions=[FrontendPosition(**leg)],
        shock_curves=FrontendShockCurves(**path.nodes),
        daily_shock_curves=None, funding_rate=None,
        funding_events=[dict(e) for e in getattr(path, "events", ())],
        sim_days=path.steps[-1][1], shock_type=getattr(path, "shape", "ramp"),
        shock_mode="matrix",
        # ★제출하는 `baseShockBp` 는 **정규화 수 R** 이다(`shock.normaliser`) —
        #  `path.nodes` 가 이미 그 수에 맞춰 스케일돼 있으므로 둘은 한 벌이다.
        base_shock_bp=(getattr(path, "base_bp", 0.0) or path.shock_bp),
        base_date=path.base_date.isoformat(),
        irs_curves=irs_curves,
        custom_path=[dict(w) for w in getattr(path, "custom_path", ())],
        want_distribution=False)
    dv01 = _dv01_base(resp)
    if dv01 == 0.0:
        raise RuntimeError("{}: 엔진 DV01 이 0 이에요".format(leg["id"]))
    k = UNIT_DV01 / dv01
    cum = [float(p["total"]) for p in resp["decompositionDaily"]]
    if len(cum) != len(path.steps):
        raise RuntimeError("{}: 엔진이 {}일, 경로가 {}일".format(
            leg["id"], len(cum), len(path.steps)))
    # 누적 → 일별. 둥글리지 않는다 — 합산이 뒤에 서고, 자릿수는 내보낼 때 한 번만.
    return [0.0] + [(cum[i] - cum[i - 1]) * k for i in range(1, len(cum))]


def _key(leg: dict, path, irs_curves: list[dict]) -> str:
    # ⚠열쇠에 **경로의 손잡이 셋**도 든다 — 안 넣으면 되돌림 경로가 한 줄 램프의
    #  캐시를 조용히 재사용한다(열쇠가 모르는 입력은 거짓을 되돌려 준다).
    blob = json.dumps({"leg": leg, "nodes": path.nodes, "bp": path.shock_bp,
                       "base": path.base_date.isoformat(),
                       "days": path.steps[-1][1], "curve": irs_curves,
                       "normbp": getattr(path, "base_bp", 0.0),
                       "shape": getattr(path, "shape", "ramp"),
                       "cp": [dict(w) for w in getattr(path, "custom_path", ())],
                       "ev": [dict(e) for e in getattr(path, "events", ())]},
                      ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(blob.encode("utf-8")).hexdigest()[:32]


def cached_leg(leg: dict, path, irs_curves: list[dict]) -> list[float]:
    """디스크 캐시 — 열쇠는 (다리 · 커브 마디 · 기준일 · 지평 · par 커브)다.

    ⚠**실패는 안 적는다.** 터진 호출을 캐시에 넣으면 다음 굽기가 그 거짓을
     조용히 재사용한다(이 PC 에서 MR 굽기가 그 덫으로 162칸 중 87칸을 뒤집은
     기록이 있다). 예외는 그대로 올린다.
    """
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    f = CACHE_DIR / "{}.json".format(_key(leg, path, irs_curves))
    if f.is_file():
        return json.loads(f.read_text(encoding="utf-8"))
    out = run_leg(leg, path, irs_curves)
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(out), encoding="utf-8")
    tmp.replace(f)
    return out
