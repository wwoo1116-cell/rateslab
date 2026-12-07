# -*- coding: utf-8 -*-
"""Portfolio Trading / 시뮬 **입력 패널의 요청 하나**를 돌린다 (2026-12-03).

    run(inputs) -> {"scenario": {...SimScenario...}, "hash": ..., "wallMs": ...}

사전굽기(`scripts/portfolio_sim.py`)는 Rateslab 의 케이스 **넷**을 돌려
`src/data/portfolio-sim.json` 에 적는다. 이 모듈은 그 넷에 없는 입력 — 사람이
패널에서 만든 경로 — 를 **그때그때** 돌린다. 산술은 한 줄도 새로 안 적는다:
배분 층(`run_combo`·`weekly_shares`·`weekly_dv01`·`mdd_of`)을 그 파일에서
**임포트해서** 쓴다.

## ⚠`portfolio_sim.warmup` 은 HEAD 에서 깨져 있다

`scripts.portfolio_backtest` 에서 `rv_sleeve_factory` 가 커밋 884e12b8 에 없어
졌고 `mr_sleeve` 가 `since=` 를 요구하게 됐는데, `portfolio_sim.warmup`(165줄)
이 아직 옛 이름을 부른다 ⇒ 굽기가 거기서 죽는다. 그 파일은 W-P1 소유라 손대지
않고, **같은 뜻의 워밍업을 이 파일이 지금 API 로** 세운다(`_warmup`). 보고에
W-P1 이 고칠 줄을 적는다.

## 경유점 — 「구간별 램프」

`waypoints` 는 `[{day, bp}]`(bp 는 **앵커 기둥**의 누적 변동)이고, 그대로
`customPath` 로 나간다. 구간 안의 모양은 **엔진의 `_factor` 분기**가 정한다
(점 사이 선형, 앵커 기둥 bp ÷ `baseShockBp`) — 새 보간을 만들지 않는다.
단조가 아니어도 된다는 것이 이 칸의 존재 이유다: 한 줄 램프는 추세 추종에
구성상 유리하고 평균회귀에 불리하다 [OWNER 2026-12-03].

⚠**목표가 0 이면 경유점이 통째로 무시된다** — 엔진의 그 분기가
`base_shock_bp != 0` 을 요구한다(0 으로 나눌 수 없다). 그래서 `prerun_error`
가 그 조합을 요청 전에 막는다: 조용히 평평해지는 것이 제일 나쁘다.

## 캐시

열쇠는 **입력 전부**의 해시다(기준일·판 꼬리표까지). 바뀐 입력이 하나라도 있으면
열쇠가 갈린다 — 시험이 그것을 잰다. 무거운 몫(다리별 엔진 손익)은 그 아래에서
`price.cached_leg` 가 다리·경로마다 또 캐시하므로, 조합 A·C 는 같은 엔진 호출을
나눠 쓴다.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import time
from pathlib import Path as _FsPath

from . import shock

#: 이 모듈이 내는 수의 **판 꼬리표**. 산술이 바뀌면 올린다 — 안 올리면 낡은
#: 캐시가 새 코드의 답이라고 거짓말한다.
CODE_TAG = "bpanel-1"

CACHE_DIR = _FsPath(__file__).resolve().parents[2] / ".cache" / "pf0sim-runs"

#: 앵커로 고를 수 있는 기둥 — `scenario.ts::ANCHOR_TENORS` 그대로.
ANCHOR_TENORS = ("1Y", "3Y", "5Y", "10Y")
#: 앵커 환산이 무너지는 하한 — `scenario.ts::ANCHOR_FLOOR_BP`.
ANCHOR_FLOOR_BP = 0.5
#: 케이스 넷의 씨앗 목표 — `shock.CASES` 에서 읽는다(두 번 안 적는다).
CASE_BP = {k: bp for k, _lab, bp in shock.CASES}
CASE_LABEL = {k: lab for k, lab, _bp in shock.CASES}

DEFAULTS = {
    "days": shock.SIM_DAYS,
    "case": "base",
    "anchorTenor": shock.ANCHOR_TENOR,
    "shockBp": CASE_BP["base"],
    "spread1yBp": 0.0,
    "spread10yBp": 0.0,
    "shape": shock.SHAPE,
    "waypoints": [],
    "events": [],
    "method": "A",
    "stop": "stop",
}

#: 지금 돌고 있는 런의 **단계와 경과** — 면이 1초마다 묻는다(`GET /api/pf-sim/progress`).
#:
#: shortcut: **슬롯이 하나다**, 동시에 두 런이 돌면 뒤 것이 앞 것을 덮는다 —
#: 패널은 한 번에 하나만 돌리므로(실행 단추가 돌면서 꺼진다) 지금은 맞다.
#: 여러 사람이 같은 백엔드를 쓰게 되면 해시별 사전으로 올린다.
PROGRESS: dict = {"step": None, "startedAt": None, "hash": None, "done": True}

#: 단계 글자 — 면이 그대로 세운다. 지어낸 비율(%) 대신 **무엇을 하는 중인지**를
#: 말한다: 이 레인의 단계는 길이가 입력에 따라 크게 달라서 비율이 거짓말을 한다.
STEPS = {
    "curves": "엔진에게 이 경로의 일별 커브를 묻는 중",
    "mr-history": "MR 25계열의 역사를 읽는 중",
    "signal-rv": "RV 월초 규칙을 경로 위에서 다시 돌리는 중",
    "signal-mr": "MR 25계열의 z 규칙을 다시 돌리는 중",
    "signal-momentum": "모멘텀 등록 북을 날마다 다시 돌리는 중",
    "price": "다리마다 엔진으로 값을 받는 중",
    "allocate": "주간 배분과 손익을 세우는 중",
}


def _mark(step: str | None, h: str | None = None) -> None:
    import time as _t

    if step is None:
        PROGRESS["done"] = True
        PROGRESS["step"] = None
        return
    if PROGRESS.get("done") or PROGRESS.get("hash") != h:
        PROGRESS["startedAt"] = _t.time()
    PROGRESS.update({"step": step, "hash": h, "done": False})


def progress() -> dict:
    """면이 1초마다 읽는 한 줄 — 단계 글자와 **실제 경과 초**."""
    import time as _t

    started = PROGRESS.get("startedAt")
    return {
        "step": PROGRESS.get("step"),
        "label": STEPS.get(PROGRESS.get("step") or "", None),
        "elapsedMs": int(((_t.time() - started) * 1000) if started else 0),
        "hash": PROGRESS.get("hash"),
        "done": bool(PROGRESS.get("done", True)),
        "steps": list(STEPS.values()),
    }


# ── 입력 ───────────────────────────────────────────────────────────────────

def normalize(inputs: dict) -> dict:
    """요청 → **정규형**. 해시는 이 정규형에서만 뜬다.

    정규화가 해시 앞에 서는 까닭: `60` 과 `60.0`, 순서가 다른 경유점이 서로 다른
    열쇠가 되면 같은 시나리오를 두 번 굽는다. 거꾸로 **값이 다르면 반드시
    갈려야** 하므로 버리는 칸은 없다 — 모르는 칸도 그대로 들고 간다.
    """
    d = dict(DEFAULTS)
    d.update({k: v for k, v in (inputs or {}).items() if v is not None})
    case = str(d["case"])
    if case not in CASE_BP and case != "custom":
        raise ValueError("모르는 시나리오예요: {}".format(case))
    out = {
        "days": int(d["days"]),
        "case": case,
        "anchorTenor": str(d["anchorTenor"]),
        "shockBp": float(d["shockBp"]),
        "spread1yBp": float(d["spread1yBp"]),
        "spread10yBp": float(d["spread10yBp"]),
        "shape": str(d["shape"]),
        "waypoints": sorted(
            ({"day": int(w["day"]), "bp": float(w["bp"])} for w in d["waypoints"]),
            key=lambda w: w["day"]),
        "events": sorted(
            ({"date": str(e["date"]), "shiftBp": float(e.get("shiftBp", 0.0)),
              "cdSpreadBp": float(e.get("cdSpreadBp", 0.0))}
             for e in d["events"] if e.get("date")),
            key=lambda e: e["date"]),
        "method": str(d["method"]),
        # 낙폭 스톱 — 조합 열쇠의 **둘째 칸**이다(`A|stop`). 적재물이 네 조합을
        # 싣게 되면서(2026-12-03 통합) 이 칸이 입력에 들어왔다.
        "stop": str(d["stop"]),
    }
    return out


def combo_key(inp: dict) -> str:
    """적재물의 조합 열쇠 — 화면이 보는 그 글자(`A|stop`)."""
    return "{}|{}".format(inp["method"], inp["stop"])


#: ── 「demo inputs」 — **프리셋이 아니다** [OWNER 2026-12-03 항목 3·5] ───────
#:
#: 프리셋 넷은 Rateslab 의 케이스 그대로이고(`shock.CASES`) 여기 둘은 **사람이
#: 패널에서 만든 입력**이다. 섞어 두면 다음 사람이 「되돌림도 Rateslab 의
#: 시나리오」로 읽는다 — 그래서 자료 구조를 따로 둔다. 쓰는 곳은 둘이다:
#: 프리웜(`backend/prewarm.ps1`)이 미리 돌려 캐시에 올리고, 보고의 표가 Bear
#: 프리셋과 나란히 읽는다.
#:
#: 까닭은 하나다: **한 줄 램프는 추세 추종에 구성상 유리하고 평균회귀에 불리하다.**
#: 경로가 되돌아오면 그 편향이 어떻게 되는지를 보려면 되돌아오는 경로가 있어야 한다.
DEMO_INPUTS: tuple[tuple[str, dict], ...] = (
    ("반전 (상승 후 일부 반납)",
     {"case": "custom", "shockBp": 20.0, "days": 180,
      "waypoints": [{"day": 60, "bp": 60.0}, {"day": 121, "bp": 20.0}]}),
    ("반전 거울 (하락 후 반등)",
     {"case": "custom", "shockBp": -20.0, "days": 180,
      "waypoints": [{"day": 60, "bp": -60.0}, {"day": 121, "bp": -20.0}]}),
)


def tenor_spread_at(tenor: str, spread1y: float, spread10y: float) -> float:
    """`scenario.ts::tenorSpreadAt` — 3Y 대비 스프레드(s(3Y) ≡ 0)."""
    if tenor == "1Y":
        return spread1y
    if tenor == "3Y":
        return 0.0
    if tenor == "5Y":
        return spread10y * (5 - 3) / (10 - 3)
    if tenor == "10Y":
        return spread10y
    raise ValueError("모르는 앵커 테너예요: {}".format(tenor))


def wire_bp(inp: dict) -> float:
    """앵커 기둥의 목표 → **전선에 싣는 3Y 기준 값** (`scenario.ts::toWireBp`)."""
    if inp["anchorTenor"] == "3Y":
        return inp["shockBp"]
    return inp["shockBp"] - tenor_spread_at(
        inp["anchorTenor"], inp["spread1yBp"], inp["spread10yBp"])


def in_window(inp: dict, base_date: str) -> list[dict]:
    """창(0 ≤ day ≤ days) 안의 이벤트만 — `scenario.ts::inWindow` 와 같은 창."""
    b = dt.date.fromisoformat(base_date)
    out = []
    for e in inp["events"]:
        try:
            n = (dt.date.fromisoformat(e["date"]) - b).days
        except ValueError:
            continue
        if 0 <= n <= inp["days"]:
            out.append(e)
    return out


def prerun_error(inp: dict, base_date: str) -> str | None:
    """요청 전에 막을 **정직한 이유** 하나. 조용히 빠지는 것을 막는 자리다."""
    if inp["days"] < 1 or inp["days"] > 730:
        return "기간은 1~730일이에요 — 지금 {}일이에요.".format(inp["days"])
    if inp["anchorTenor"] not in ANCHOR_TENORS:
        return "앵커 테너는 {} 중 하나예요.".format(" · ".join(ANCHOR_TENORS))
    if inp["method"] not in ("A", "C"):
        return "결합 방식은 A 또는 C 예요."
    if inp["stop"] not in ("stop", "nostop"):
        return "낙폭 스톱은 켬(stop) 또는 끔(nostop)이에요."
    if inp["shape"] not in ("ramp", "step"):
        return "경로 모양은 경유지(ramp) 또는 첫날 한 번에(step)예요."
    w = wire_bp(inp)
    # 앵커 환산의 하한은 **3Y 앵커가 아닐 때만** 본다 — 3Y 는 항등 경로라
    # 막지 않는다(`scenario.ts::anchorError` 의 그 규율). 목표 0bp 자체는 이제
    # 쓸 수 있다: 명시 경로 + 정규화 수 R 이 「0 으로 돌아오는 경로」를 연다
    # (`shock.normaliser` 머리의 그 덫이 닫혔다).
    if inp["anchorTenor"] != "3Y" and abs(w) < ANCHOR_FLOOR_BP:
        return ("앵커 {} 목표({:g}bp)가 그 테너 스프레드와 상쇄돼 3Y 환산이 "
                "{:.2f}bp (< {}bp)예요 — 목표나 스프레드를 조정해 주세요."
                .format(inp["anchorTenor"], inp["shockBp"], w, ANCHOR_FLOOR_BP))
    if w == 0.0 and (inp["spread1yBp"] or inp["spread10yBp"] or inp["events"]):
        return ("목표가 0bp 인데 커브 스프레드나 금통위 이벤트가 있어요 — 그러면 "
                "지평 끝 커브의 스케일이 정의되지 않아요. 목표를 0 이 아닌 값으로 "
                "두거나 스프레드·이벤트를 비워 주세요.")
    if w == 0.0 and not inp["waypoints"]:
        return "목표가 0bp 이고 경유점도 없어요 — 금리가 아무 데도 안 가는 경로예요."
    if inp["waypoints"]:
        if inp["shape"] != "ramp":
            return "경유점은 「경유지」 모양에서만 써요 — 첫날 한 번에는 경로가 없어요."
        for p in inp["waypoints"]:
            if not (0 < p["day"] < inp["days"]):
                return ("경유점 D+{:g} 가 구간 밖이에요 — 0 과 D+{} 사이여야 해요"
                        "(그 둘은 고정 핀이에요).".format(p["day"], inp["days"]))
        days = [p["day"] for p in inp["waypoints"]]
        if len(set(days)) != len(days):
            return "경유점의 날이 겹쳐요 — 한 날에 하나만 둘 수 있어요."
    return None


def build_custom_path(inp: dict) -> list[dict]:
    """`customPath` — **앵커 기둥** 기준의 점들을 3Y 전선 값으로 환산해서.

    ★**늘 명시한다** [OWNER 2026-12-03 판정 2]: 경유점이 없어도 달력일 램프를
     두 점으로 적어 보낸다(`shock.ramp_points`). 어떤 런도 `shockType:'ramp'`
     하나에 기대지 않는다 — 그러면 IRS 다리가 영업일 램프로 샌다.

    `buildWaypoints` 와 같은 규율이다: D+0 은 0 에 고정, 마지막 점은 D+days 의
    목표. 환산 비율은 `wireBp / shockBp` — 앵커 3Y 면 1 이라 항등식이다.

    `step`(첫날 한 번에)은 경로가 없는 모양이라 빈 목록이다 — 엔진의 분기 ③이
    그 자리를 진다(점과 계단을 같이 보내면 엔진이 점을 따르고 계단을 버린다).
    """
    if inp["shape"] != "ramp":
        return []
    w, a = wire_bp(inp), inp["shockBp"]
    if not inp["waypoints"]:
        return shock.ramp_points(w, inp["days"])
    ratio = 1.0 if a == 0 else w / a
    out = [{"day": 0, "bp": 0.0}]
    out += [{"day": p["day"], "bp": p["bp"] * ratio} for p in inp["waypoints"]]
    out.append({"day": inp["days"], "bp": w})
    return out


def input_hash(inp: dict, base_date: str) -> str:
    """입력 **전부**의 해시 — 기준일과 판 꼬리표까지 든다."""
    blob = json.dumps({"i": inp, "asof": base_date, "tag": CODE_TAG},
                      ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(blob.encode("utf-8")).hexdigest()


def path_hash(inp: dict, base_date: str) -> str:
    """**경로만**의 해시 — `method`·`stop` 을 뺀 것.

    네 조합(`A|stop`…`C|nostop`)은 같은 경로 위에서 돈다(배분 층만 다르다).
    무거운 몫(신호 재실행 + 다리별 엔진 손익)을 넷이 나눠 쓰게 하는 열쇠다.
    결과 캐시는 둘까지 든 `input_hash` 라, 「입력 하나만 바뀌어도 열쇠가
    갈린다」는 계약은 그대로다.
    """
    skip = ("method", "stop")
    return input_hash({k: v for k, v in inp.items() if k not in skip}, base_date)


# ── 워밍업 (HEAD 의 깨진 `portfolio_sim.warmup` 대신) ──────────────────────

_WARM: dict[str, tuple] = {}
#: 경로별 (경로, 슬리브 셀) 메모 — 조합 A·C 가 나눠 쓴다. 프로세스 안에서만 산다.
#: 경로별 슬리브 칸 메모 — **크기를 막는다** [2026-12-03 보안 점검].
#  이 백엔드는 Funnel 로 공개돼 있고 인증이 없어서, 안 막으면 서로 다른
#  입력을 계속 보내 메모리를 불릴 수 있다. 가장 오래된 것부터 버린다
#  (삽입 순서를 쓰는 간단한 LRU — 파이썬 dict 가 순서를 지킨다).
_CELL_MAX = 64
_CELL: dict[str, tuple] = {}


def _cell_put(k: str, v: tuple) -> None:
    _CELL[k] = v
    while len(_CELL) > _CELL_MAX:
        _CELL.pop(next(iter(_CELL)))


def _warmup(al, keys: list[str]) -> tuple[list[str], dict]:
    """창 앞에 붙이는 **실제 과거** 60영업일 — 첫 주의 σ 를 재는 자리.

    슬리브 일별 순손익 = **엔진 버킷의 합 + 비용**(비용은 음수로 온다) —
    `portfolio_backtest.build` 가 `eng_gross`·`cost1` 로 하는 그 셈이다.
    세 슬리브를 다 구우므로 비싸다 ⇒ 기준일마다 한 번만 돌고 그 뒤로는 메모다.
    """
    from scripts.portfolio_backtest import (
        FLOOR, momentum_sleeve, mr_sleeve, rv_sleeve)

    sl = {s["key"]: s for s in (rv_sleeve(), mr_sleeve(since=FLOOR),
                                momentum_sleeve())}
    series = {}
    for k in keys:
        s = sl[k]
        net = [sum(b[i] for b in s["buckets"].values()) + s["cost1"][i]
               for i in range(len(s["dates"]))]
        series[k] = dict(zip(s["dates"], net))
    common = sorted(set.intersection(*(set(series[k]) for k in keys)))
    tail = common[-al.VOL_LOOKBACK:]
    return tail, {k: [series[k][d] for d in tail] for k in keys}


def warmup_cached(al, keys: list[str], asof: str) -> tuple[list[str], dict]:
    hit = _WARM.get(asof)
    if hit is None:
        f = CACHE_DIR / "warm-{}-{}.json".format(CODE_TAG, asof)
        if f.is_file():
            got = json.loads(f.read_text(encoding="utf-8"))
            hit = (got["dates"], got["warm"])
        else:
            dates, warm = _warmup(al, keys)
            CACHE_DIR.mkdir(parents=True, exist_ok=True)
            tmp = f.with_suffix(".tmp")
            tmp.write_text(json.dumps({"dates": dates, "warm": warm}),
                           encoding="utf-8")
            tmp.replace(f)
            hit = (dates, warm)
        _WARM[asof] = hit
    return hit


# ── 한 입력 = 한 시나리오 ──────────────────────────────────────────────────

def _scenario(al, ps, inp: dict, path, cell, wdates, warm, sigma,
              keys: list[str]) -> dict:
    """`portfolio_sim.build` 의 시나리오 조립 — **같은 함수들로** 한 경로만.

    ⚠이 블록은 그 파일의 367~440줄과 같은 모양이다. 2026-12-03 발표를 위한
     **의도된 중복**이고, 발표 뒤에 그 파일에서 꺼내 한 벌로 합쳐야 한다
     (지금 합칠 수 없는 까닭은 그 파일이 다른 레인의 소유라서다).
    """
    pad = len(wdates)
    dates = wdates + [d.isoformat() for d, _c, _f in path.steps]
    series = {k: warm[k] + cell["daily"][k] for k in keys}
    vt = inp["method"] == "C"
    r = ps.run_combo(al, dates, series, sigma, vol_timing=vt,
                     stop=inp["stop"] == "stop", since=pad)
    d_path = r["daily"]
    shares, starts = ps.weekly_shares(al, dates, r["w"], sigma)
    keep = [j for j, i in enumerate(starts) if i >= pad]
    weights = {k: [round(shares[j][k], 6) for j in keep] for k in keys}
    dv01_wk = ps.weekly_dv01(al, cell["dv01"], r["w"],
                             [starts[j] for j in keep], pad)
    risk_scale = ([round(r["gross"][starts[j] - pad], 6) for j in keep]
                  if vt else None)
    resets = [i for i in r["resets"] if i >= pad]
    skipped = [i for i in r["skipped"] if i >= pad]
    stop_i = r["stopAt"]
    stop_week = None
    if stop_i is not None:
        for j in keep:
            if starts[j] - pad <= stop_i:
                stop_week = starts[j]
    reset_at, skip_at = set(resets), set(skipped)
    from .curves import irs_pct

    mkt = cell["mkt"]
    rows = []
    for wn, j in enumerate(keep):
        i = starts[j]
        t = ("재배분" if i in reset_at
             else "버퍼로 건너뜀" if i in skip_at else None)
        if stop_week == i:
            t = "{} · 낙폭 스톱".format(t) if t else "낙폭 스톱"
        rows.append({"week": wn, "date": dates[i],
                     "irs10y": round(irs_pct(path, i - pad, "10Y", mkt), 4),
                     "trigger": t})
    cum, acc = [], 0.0
    for x in d_path:
        acc += x
        cum.append(round(acc, 2))
    # 주 끝마다의 **슬리브별 누적 손익** — `portfolio_sim.build` 의 그 블록과
    # **같은 셈**이다(마디는 주 **끝**). 굽는 쪽에만 있어서 주문형 런의 시나리오는
    # `cumBySleeve` 가 없었고, 타입(`types.ts::SimScenario`)은 그것을 **필수**로
    # 적는다 — 화면이 `?? {}` 로 받아 사용자 런에서만 「경로 위 누적 손익」이
    # 조용히 비었다. 아래 `assert` 가 그림의 끝점과 표의 손익을 묶는다.
    wk = [starts[j] - pad for j in keep]
    seg_end = [(wk[i + 1] - 1) if i + 1 < len(wk) else len(d_path) - 1
               for i in range(len(wk))]
    cum_sleeve = {}
    for k in keys:
        acc_k, pre = 0.0, []
        for x in r["bySleeveDaily"][k]:
            acc_k += x
            pre.append(acc_k)
        cum_sleeve[k] = [round(pre[e], 2) for e in seg_end]
    assert abs(sum(cum_sleeve[k][-1] for k in keys) - sum(d_path)) < 1.0, \
        "슬리브 누적의 끝이 북 손익과 안 맞아요 — 그림과 표가 갈린다"
    assert all(len(weights[k]) == len(rows) for k in keys), \
        "주간 비중과 path 의 길이가 안 맞아요 — 화면이 조용히 잘린 그림을 그린다"
    assert all(len(dv01_wk[k]) == len(rows) for k in keys), \
        "슬리브 DV01 과 path 의 길이가 안 맞아요"
    return {
        "key": path.key, "label": path.label,
        "shock": shock.path_copy(path.shock_bp, path.custom_path),
        "total": round(sum(d_path), 2),
        "bySleeve": {k: round(r["bySleeve"][k], 2) for k in keys},
        "maxDrawdown": round(-ps.mdd_of(d_path), 2),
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
        "path": rows,
    }


def _sleeve_cell(mkt: dict, path, keys: list[str], h: str) -> dict:
    """경로 하나의 세 슬리브 — `portfolio_sim.sleeve_paths` 와 **같은 함수들**로.

    그 함수를 안 부르는 까닭은 하나다: **단계를 적어야** 한다. 저쪽은 열다섯 줄
    안에서 신호 셋과 다리 값을 한 번에 돌려서, 화면에 「30초 동안 뭔가 하는 중」
    말고는 적을 것이 없다. 부르는 함수는 같고(`signal.*`·`price.cached_leg`·
    `book.sleeve_daily`) 더한 것은 `_mark` 뿐이다. 이것도 발표 뒤 정리 대상이다 —
    저쪽이 단계 고리를 받으면 이 함수는 사라진다.
    """
    from scripts.pf0.adapter_rv import IRS_COL, IRS_YEARS

    from . import book, price, signal

    base = path.base_date
    irs_curves = [{"t": IRS_YEARS[k], "rate": mkt["irs"][k] / 100.0} for k in IRS_COL]
    n = len(path.steps)
    _mark("mr-history", h)
    hist = signal.mr_history()
    dv, diag = {}, {}
    _mark("signal-rv", h)
    dv["rv"], diag["rv"] = signal.rv_dv01(path, mkt)
    _mark("signal-mr", h)
    dv["mr"], diag["mr"] = signal.mr_dv01(hist, path, mkt)
    _mark("signal-momentum", h)
    dv["momentum"], diag["momentum"] = signal.mom_dv01(path, mkt)
    _mark("price", h)
    keys_needed = sorted({k for s in keys for k, v in dv[s].items() if any(v)})
    unit = {k: price.cached_leg(book.leg_of(k, mkt, base), path, irs_curves)
            for k in keys_needed}
    daily, costs = {}, {}
    for s in keys:
        thin = {k: v for k, v in dv[s].items() if any(v)}
        daily[s], costs[s] = book.sleeve_daily(thin, unit, n)
    return {"path": path, "daily": daily, "dv01": dv, "diag": diag,
            "cost": costs, "legs": keys_needed, "mkt": mkt}


def run(inputs: dict, *, use_cache: bool = True) -> dict:
    """패널의 입력 하나 → `{scenario, hash, wallMs, cached, inputs}`."""
    import sys

    root = _FsPath(__file__).resolve().parents[2]
    if str(root) not in sys.path:
        sys.path.insert(0, str(root))
    from scripts import portfolio_sim as ps
    from scripts.pf0 import allocate as al

    from .curves import base_market

    t0 = time.time()
    inp = normalize(inputs)
    mkt = base_market()
    asof = mkt["asof"]
    err = prerun_error(inp, asof)
    if err:
        raise ValueError(err)

    h = input_hash(inp, asof)
    f = CACHE_DIR / "{}.json".format(h[:32])
    if use_cache and f.is_file():
        got = json.loads(f.read_text(encoding="utf-8"))
        got["cached"] = True
        got["wallMs"] = int((time.time() - t0) * 1000)
        return got

    keys = list(ps.KEYS)
    base = dt.date.fromisoformat(asof)
    w = wire_bp(inp)
    ev_win = in_window(inp, asof)
    # 끝값 노드 — `generateShockCurves` 의 그 산술. 제출용 스케일은
    # `shock.build_path` 가 정규화 수 R 로 맞춘다(그쪽 머리의 그 까닭).
    nodes = shock.shock_nodes(
        w, inp["spread1yBp"], inp["spread10yBp"],
        short_end_bp=sum(e["shiftBp"] for e in ev_win),
        cd_spread_bp=sum(e["cdSpreadBp"] for e in ev_win))
    is_preset = (inp["case"] in CASE_BP
                 and inp["shockBp"] == CASE_BP[inp["case"]]
                 and inp["anchorTenor"] == shock.ANCHOR_TENOR
                 and inp["days"] == shock.SIM_DAYS
                 and inp["shape"] == shock.SHAPE
                 and not inp["waypoints"] and not inp["events"]
                 and inp["spread1yBp"] == 0.0 and inp["spread10yBp"] == 0.0)
    label = CASE_LABEL.get(inp["case"], "사용자") if is_preset else "사용자"
    # ★고친 입력의 열쇠는 **`custom`** 이다. 케이스 열쇠를 그대로 달면, 받는 쪽이
    #  `key` 로 줄을 찾을 때 구워진 Base 와 방금 돌린 줄이 **같은 줄**로 읽힌다.
    key = inp["case"] if is_preset else "custom"
    # 조합 A·C 가 **같은 경로**를 나눠 쓴다 — 무거운 몫(신호 재실행 + 다리별
    # 엔진 손익)을 두 번 돌리지 않는다. `method` 를 뺀 해시가 그 열쇠다.
    # shortcut: 프로세스 안에서만 산다, 재시작마다 다시 돈다 — 다리별 엔진
    # 손익은 그 아래에서 디스크 캐시라 재시작 뒤 비용은 신호 몫뿐이다.
    pk = path_hash(inp, asof)
    hit = _CELL.get(pk)
    try:
        if hit is None:
            _mark("curves", h)
            path = shock.build_path(
                key, label, w, base, inp["days"],
                custom_path=build_custom_path(inp), shape=inp["shape"],
                nodes=nodes, events=[{"date": e["date"],
                                      "shiftBp": e["shiftBp"] + e["cdSpreadBp"]}
                                     for e in inp["events"] if e["date"]])
            hit = (path, _sleeve_cell(mkt, path, keys, h))
            _cell_put(pk, hit)
        path, cell = hit

        _mark("allocate", h)
        wdates, warm = warmup_cached(al, keys, asof)
        sigma = ps.frozen_sigma(al, warm)
        scen = _scenario(al, ps, inp, path, cell, wdates, warm, sigma, keys)
    finally:
        _mark(None)

    out = {"scenario": scen, "hash": h, "inputs": inp, "asof": asof,
           "isPreset": is_preset, "keys": keys, "combo": combo_key(inp),
           "horizon": {"end": path.steps[-1][0].isoformat(),
                       "days": path.steps[-1][1]},
           "cached": False, "wallMs": int((time.time() - t0) * 1000)}
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    tmp.replace(f)
    return out
