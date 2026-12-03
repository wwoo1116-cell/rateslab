# -*- coding: utf-8 -*-
"""한 시나리오의 **커브 경로** — 값은 엔진에게 **물어서** 받는다 (2026-12-03 개정).

## 개정 전에는 이 파일이 엔진을 베끼고 있었고, 베낀 것이 틀렸다

종전 판의 머리는 이렇게 적혀 있었다: 「`/api/simulate` 는 충격받은 커브를 **안
돌려준다** ⇒ 엔진의 정의에서 그 커브를 다시 세운다」. 다시 세운 것이 둘 있었고
(`generateShockCurves` 의 열한 마디 · `_ramp_factor` 의 영업일 정규화), 두 번째가
**엔진이 실제로 쓰는 것과 달랐다**:

    채권·선물 평가 · 두 대사표 · rate_path   →  `chart.py::_factor` = **달력일** t/simDays
    IRS 전면재평가                           →  `qe._ramp_factor`   = **영업일** 정규화
    이 파일(신호용 사본)                     →  영업일 정규화 ⇒ **채권 쪽과 어긋남**

실측 2026-12-03: 180일 램프에서 두 팩터의 최대 차이가 **0.0152**(= Crisis +250bp
에서 3.8bp). 값은 엔진이 내고 신호는 이 사본으로 돌았으니 **한 레인이 두 커브에
서 있었다.** 그래서 엔진에 「네가 쓴 커브를 돌려 달라」는 옵트인 필드를 냈고
(`includeShockedCurves`, 추가 전용·기본 꺼짐), 이 파일은 그것을 **받아 적는다.**

## 지금 이 파일이 하는 일 셋

    shock_nodes        시나리오의 **끝값 마디**(요청에 실어 보내는 입력) — 그대로 남는다
    build_path         엔진을 한 번 불러 **일별 커브**를 받아 `Path` 에 담는다
    crosscheck_factors 옛 영업일 재유도 — **대조용으로만** 남는다(시험이 쓴다)

`Path.bp_at`·`bond_bp_at` 는 이제 **받은 커브만** 읽는다. 다리마다 팩터가 다른
것이 사실이므로 IRS 는 `swapCurve`, 크레딧·선물은 `bondCurves["국채"]` 를 읽는다 —
엔진이 그 다리를 값매길 때 쓴 바로 그 줄이다.

## ⚠「평행이동」이 아니다 — 짧은 끝이 0 이다

`shortSpread = shortEndBp − baseShockBp` 라, 금통위가 안 움직이면
(`shortEndBp = 0`) 1D·3M 마디의 최종 값이 **0** 이다:

    1D·3M   0bp          6M  S/3        1Y~30Y  S

`scenario.ts` 의 그 함수 주석이 이 사실을 못박아 둔다("기준금리는 그대로인데 3Y 가
30bp 오른다 이지 커브 전체의 평행이동이 아니다"). 그래서 시험은 **1Y 이상이 평행**
이라고 재고, 짧은 끝이 0 인 것도 같이 잰다 — 가정이 아니라 실측이다.

채권 커브와 스왑 커브는 이 레인에서 **마디마다 같다**(`cdSpreadBp = irsSpread = 0`).
그래도 둘을 따로 싣는다 — 엔진이 둘을 다른 자리에서 읽고, 팩터도 다를 수 있다.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
from dataclasses import dataclass, field
from pathlib import Path as _FsPath

#: 열한 마디 — `generateShockCurves` 의 격자 그대로. 마디를 빼면 엔진의 보간이 달라진다.
NODE_T = (1.0 / 365.0, 0.25, 0.5, 1.0, 2.0, 3.0, 5.0, 7.0, 10.0, 20.0, 30.0)

#: 케이스 넷 — `src/sim/scenario.ts:281-287`·`:338-351` 의 씨앗 그대로.
#: ⚠`src/lab/scenario/presets.ts` 와 옛 `portfolio_sim.py` 에 같은 이름이 또 있다.
#:  저쪽 `crisis` 는 −50bp(정책금리 수준)·2022 역사 창이고 **이 레인의 것이 아니다.**
CASES: tuple[tuple[str, str, float], ...] = (
    ("base", "Base", 30.0),
    ("bull", "Bull", -50.0),
    ("bear", "Bear", 100.0),
    ("crisis", "Crisis", 250.0),
)

#: 넷이 **공유하는** 것 — `scenario.ts:374-380`. 손잡이를 더 만들지 않는다.
ANCHOR_TENOR = "3Y"
SIM_DAYS = 180
SHAPE = "ramp"


def shock_nodes(shock_bp: float, spread1y: float = 0.0, spread10y: float = 0.0,
                short_end_bp: float = 0.0, cd_spread_bp: float = 0.0,
                irs_spread: float = 0.0) -> dict:
    """`generateShockCurves` 의 포팅 — `{"bondCurves": {"국채": [...]}, "swapCurve": [...]}`.

    마디 값은 **bp**, 지평 끝(= factor 1.0)의 값이다.
    """
    short_spread = short_end_bp - shock_bp
    cd_spread = short_spread + cd_spread_bp
    six_m = cd_spread + (spread1y - cd_spread) * (0.5 - 0.25) / (1.0 - 0.25)
    spread30y = spread10y
    s = {
        1.0 / 365.0: short_spread,
        0.25: cd_spread,
        0.5: six_m,
        1.0: spread1y,
        2.0: spread1y * (3 - 2) / (3 - 1),
        3.0: 0.0,
        5.0: spread10y * (5 - 3) / (10 - 3),
        7.0: spread10y * (7 - 3) / (10 - 3),
        10.0: spread10y,
        20.0: spread10y + (spread30y - spread10y) * 0.5,
        30.0: spread30y,
    }
    # 채권의 짧은 끝: 3M 은 CD 가 아니라 기준금리를 따른다 — 스왑 산술에서 CD 항만 뺀 것.
    six_m_bond = short_spread + (spread1y - short_spread) * (0.5 - 0.25) / (1.0 - 0.25)
    bond = {t: (short_spread if t == 0.25 else six_m_bond if t == 0.5 else s[t])
            for t in NODE_T}
    return {
        "bondCurves": {"국채": [{"t": t, "val": shock_bp + bond[t]} for t in NODE_T]},
        "swapCurve": [{"t": t, "val": shock_bp + s[t] + irs_spread} for t in NODE_T],
    }


#: 제출하는 `baseShockBp` 의 바닥. 아래 `normaliser` 머리에 까닭이 있다.
NORMALISER_FLOOR = 50.0


def normaliser(wire_bp: float) -> float:
    """제출할 `baseShockBp` — **경로의 끝값과 달라야 한다** [OWNER 2026-12-03 판정].

    ## 왜 끝값을 그대로 쓰면 안 되나 — 실측 2026-12-03

    엔진은 명시 경로(`customPath`)를 받아도 그것이 **자명하면** 쓰지 않는다:

        chart.py:406  if _sorted_cp and base_shock_bp != 0 and any(
                          abs(p["bp"] - base_shock_bp * p["day"]/sim_days) > 1e-9 …)

    즉 「모든 점이 `baseShockBp × day/simDays` 위에 있으면 그냥 램프로 본다」.
    그러면 `_path_factor` 가 FM 엔진에 **안 실리고**, IRS 다리는 다시 영업일
    램프(`qe._ramp_factor`)로 돌아간다 — 채권 다리의 달력일 램프와 갈린 그 자리다
    (실측 차이 0.0152 = Crisis +250bp 에서 3.8bp).

    ★그래서 「프리셋도 명시 경로를 보내면 둘이 맞는다」는 추론은 **그대로는
     틀렸다**(실측: 2점 정확 램프·30일 격자 램프 둘 다 gap 이 0.0152 로 남았다).
     맞추려면 제출한 점들이 그 직선에서 **벗어나 보여야** 하는데, 벗어나게 하면서
     커브는 한 자도 안 바꾸는 길이 하나 있다:

        제출 노드 = 끝값 노드 × (R / P)        (R = 이 함수가 주는 정규화 수)
        제출 경로 = 앵커 기둥의 bp 경로 (끝값 P)
        ⇒ `_factor(t) = path(t)/R`,  커브(t) = 끝값노드 × path(t)/P   ← 종전과 동일

    `shock_nodes` 는 제 다섯 bp 인자에 **선형 동차**라(상수항이 없다) 노드 스케일이
    정확하다 — 근사가 아니다. 그리고 `R = 2|P| + 50` 이라 `R ≠ P` 가 언제나
    성립하므로(P 가 0 이어도) 자명성 판정이 늘 깨진다 ⇒ `_path_factor` 가 늘 실린다.

    ⚠P = 0 의 덫: 끝값이 0 이면 엔진의 분기가 `base_shock_bp != 0` 에서 막혀
     경유점이 **조용히 전부 무시된다**. R 은 0 이 될 수 없으므로 그 덫도 같이
     닫힌다(시험이 잰다).
    """
    return 2.0 * abs(wire_bp) + NORMALISER_FLOOR


def assert_rescaled_payload(nodes: dict, *, shock_mode: str,
                            want_distribution: bool) -> None:
    """정규화 수 R 을 실은 요청의 **전제 셋** — 주석이 아니라 터지는 검사로 둔다.

    R 은 `baseShockBp` 자리에 **끝값이 아닌 수**를 싣는다. 그것이 안전한 까닭은
    `matrix` 모드에서 그 인자가 `_factor` 의 분모와 자명성 판정에만 쓰이기
    때문이고, 그 조건이 깨지면 **조용히 재앙**이 된다. 감사 2026-12-03 이 네
    자리를 전부 확인했고(`futures_recon.py:69` · `chart.py:167`·`:245`·`:627`,
    넷 다 `if parallel:` 뒤) 남은 세 전제를 여기서 못 박는다:

    1. `shockMode == "matrix"` — `"parallel"` 이면 `base_shock_bp` 자신이 충격이
       되어 시나리오 전체가 R/P 배(2~3배)로 **커진다.**
    2. 노드가 있어야 한다 — `swapCurve` 가 비면 `chart.py:102` 와
       `orchestrator.py:136` 이 IRS 충격 커브를 `base_shock_bp` 로 **지어내고**,
       그 수가 R 이 된다.
    3. `includeDistribution` 은 꺼져 있어야 한다 — `distribution.py:115`
       (`shifted_base = base_shock_bp + off`)가 **덧셈** 이동이라 곱셈 재척도에
       불변이 아니다.

    셋 다 이 레인에서는 구조적으로 참이다. 검사는 **다음 사람**을 위한 것이다 —
    `shockMode` 를 한 글자 바꿔 놓고 수가 틀린 것을 모를 수 있으면 안 된다.
    """
    if shock_mode != "matrix":
        raise ValueError(
            "정규화 수(R)를 실은 요청은 shockMode='matrix' 에서만 쓸 수 있어요 — "
            "지금 '{}' 예요. parallel 에서는 baseShockBp 자신이 충격이라 "
            "시나리오가 R/P 배로 커져요(shock.assert_rescaled_payload).".format(shock_mode))
    if not (nodes or {}).get("swapCurve"):
        raise ValueError(
            "정규화 수(R)를 실은 요청에 swapCurve 가 비었어요 — 엔진이 IRS 충격 "
            "커브를 baseShockBp 로 지어내고 그 수가 R 이 돼요"
            "(chart.py:102 · orchestrator.py:136).")
    if not ((nodes or {}).get("bondCurves") or {}).get("국채"):
        raise ValueError(
            "정규화 수(R)를 실은 요청에 bondCurves['국채'] 가 비었어요 — 채권·선물 "
            "충격이 조회에서 빈 커브로 떨어져요(daily_valuation.get_position_shock_bp).")
    if want_distribution:
        raise ValueError(
            "정규화 수(R)를 실은 요청에서는 분포 팬을 못 켜요 — "
            "distribution.py:115 의 `base_shock_bp + off` 가 덧셈 이동이라 "
            "곱셈 재척도에 불변이 아니에요.")


def ramp_points(wire_bp: float, sim_days: int) -> list[dict]:
    """달력일 선형 램프를 **점으로** 적는다 — 시뮬 탭이 그림에 그리는 그 램프.

    `scenario.ts::lerpDefaultBp` = `target × day / simDays` (달력일) 이고
    `buildWaypoints` 가 두 점 `[{0,0},{simDays,target}]` 을 싣는다. 엔진의
    `_factor` 분기 ①이 그 사이를 달력일 선형으로 읽으므로 둘이 같은 경로다.
    **영업일 정규화(`qe._ramp_factor`)는 어디에도 쓰지 않는다** [OWNER 판정 3].
    """
    return [{"day": 0, "bp": 0.0}, {"day": int(sim_days), "bp": float(wire_bp)}]


def interp_bp(nodes: list[dict], years: float) -> float:
    """마디 사이 **선형 보간** — 엔진의 `interpolate_curve_shift` 와 같은 규칙."""
    if not nodes:
        return 0.0
    xs = [float(n["t"]) for n in nodes]
    ys = [float(n["val"]) for n in nodes]
    if years <= xs[0]:
        return ys[0]
    if years >= xs[-1]:
        return ys[-1]
    for i in range(len(xs) - 1):
        if xs[i] <= years <= xs[i + 1]:
            w = (years - xs[i]) / (xs[i + 1] - xs[i])
            return ys[i] + w * (ys[i + 1] - ys[i])
    return ys[-1]


#: 받은 커브를 디스크에 재워 둔다 — 열쇠는 (마디 · 기준일 · 지평 · 모양 · 경로).
#: 엔진 호출 자체가 0.01초(포지션 0개)지만, 굽기가 같은 경로를 수십 번 묻는다.
_CURVE_CACHE = _FsPath(__file__).resolve().parents[2] / ".cache" / "pf0sim-curves"


def engine_daily_curves(nodes: dict, base_date: dt.date, sim_days: int,
                        shape: str = SHAPE, base_shock_bp: float = 0.0,
                        custom_path: tuple | list = (),
                        events: tuple | list = ()) -> list[dict]:
    """엔진이 **그 경로에서 실제로 쓸** 일별 커브 — `shockedCurves` 그대로.

    포지션을 **하나도 안 싣는다**: 커브 경로는 포지션과 무관하고(팩터 × 마디),
    빈 북은 평가 산술을 통째로 건너뛰므로 실측 0.01초다. 값을 받는 자리가
    아니라 **커브를 묻는 자리**다 — 손익은 `price.py` 가 따로 묻는다.

    `events` 는 `fundingEvents` 와 같은 모양(`[{date, shiftBp}]`)이다. 짧은
    끝(τ≤0.25)은 커브 마디가 아니라 그 계단이 정하므로, 돌려받는 줄의
    `bokCumBp` 가 그 계단의 누적을 싣는다 — 노드만 보고 짧은 끝을 읽으면 안 된다.
    """
    cp = [{"day": int(w["day"]), "bp": float(w["bp"])} for w in (custom_path or [])]
    ev = [{"date": str(e["date"]), "shiftBp": float(e.get("shiftBp", 0.0))}
          for e in (events or []) if e.get("date")]
    blob = json.dumps({"n": nodes, "b": base_date.isoformat(), "d": sim_days,
                       "s": shape, "bp": base_shock_bp, "cp": cp, "ev": ev},
                      ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    f = _CURVE_CACHE / (hashlib.sha256(blob.encode("utf-8")).hexdigest()[:32] + ".json")
    if f.is_file():
        return json.loads(f.read_text(encoding="utf-8"))
    from irs_pricer.services.simulation_service import (
        FrontendShockCurves, run_simulation)

    assert_rescaled_payload(nodes, shock_mode="matrix", want_distribution=False)
    resp = run_simulation(
        positions=[], shock_curves=FrontendShockCurves(**nodes),
        daily_shock_curves=None, funding_rate=None, funding_events=ev,
        sim_days=sim_days, shock_type=shape, shock_mode="matrix",
        base_shock_bp=base_shock_bp, base_date=base_date.isoformat(),
        irs_curves=[], custom_path=cp, want_distribution=False,
        want_shocked_curves=True)
    rows = resp["shockedCurves"]
    if not rows:
        raise RuntimeError("엔진이 일별 커브를 안 줬어요 — includeShockedCurves 경로를 봐 주세요")
    _CURVE_CACHE.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(rows), encoding="utf-8")
    tmp.replace(f)
    return rows


@dataclass(frozen=True)
class Path:
    """한 시나리오의 **경로 하나**. 난수도 경로 수도 없다.

    `daily` 가 이 객체의 **유일한 금리 원천**이다 — 엔진이 돌려준 줄들이고,
    `steps` 는 그 줄에서 뽑은 (날짜, 달력일수, 채권팩터)다. 둘이 어긋날 수 없다.
    """
    key: str
    label: str
    shock_bp: float
    base_date: dt.date
    #: 영업일마다 (날짜, 달력일수, 채권팩터). day 0 = 기준일(factor 0).
    steps: tuple[tuple[dt.date, int, float], ...]
    nodes: dict
    #: 엔진이 돌려준 일별 커브(`shockedCurves`) — 색인이 `steps` 와 같다.
    daily: tuple[dict, ...] = field(default=(), repr=False)
    #: 설계 경유점(`customPath`). 빈 것이 곧 「한 줄 램프」다.
    custom_path: tuple = ()
    #: 금통위 이벤트(`fundingEvents`) — 짧은 끝의 계단. 값 호출에도 같이 실린다.
    events: tuple = ()
    #: 경로 모양 — `shockType`. 값 호출이 같은 것을 써야 한다.
    shape: str = SHAPE
    #: 제출하는 `baseShockBp`(정규화 수 R). `nodes` 가 그 수에 맞춰 스케일돼 있다.
    base_bp: float = 0.0

    @property
    def dates(self) -> list[str]:
        return [d.isoformat() for d, _c, _f in self.steps]

    @property
    def factors(self) -> list[float]:
        return [f for _d, _c, f in self.steps]

    def bp_at(self, years: float, i: int) -> float:
        """영업일 색인 `i`, 테너 `years` 의 **누적** 충격(bp) — IRS 쪽.

        엔진이 IRS 다리에 쓴 `swapCurve` 줄을 그대로 읽는다. `val` 에 이미
        팩터가 곱해져 있으므로 여기서 다시 곱하지 않는다 — 두 번 곱하면 조용히
        틀리고, 그게 이 개정의 뿌리다.
        """
        return interp_bp(self.daily[i]["swapCurve"], years)

    def bond_bp_at(self, years: float, i: int) -> float:
        """크레딧·선물 쪽 — 엔진이 채권 다리에 쓴 `bondCurves["국채"]` 줄."""
        return interp_bp(self.daily[i]["bondCurves"]["국채"], years)


def build_path(key: str, label: str, shock_bp: float, base_date: dt.date,
               sim_days: int = SIM_DAYS, custom_path: tuple | list = (),
               shape: str = SHAPE, nodes: dict | None = None,
               events: tuple | list = ()) -> Path:
    """기준일 + 달력 `sim_days` → **엔진이 쓴 일별 커브를 담은** 경로.

    ★**경로는 늘 명시한다** [OWNER 2026-12-03 판정 2] — 프리셋도 그렇다. 어떤
     런도 `shockType:'ramp'` 하나에 기대지 않는다. 그 까닭과, 명시만으로는 안
     되고 정규화 수 R 이 같이 필요한 까닭은 `normaliser` 머리에 실측으로 있다.

    `custom_path` 가 없으면 **달력일 램프를 점으로 적어** 보낸다(`ramp_points`).
    있으면 구간별 램프다(`[{day, bp}]`, bp 는 앵커 기둥의 누적 변동). 구간 안의
    모양은 엔진의 `_factor` 분기 ①이 정하므로 **새 보간을 만들지 않는다.**

    영업일 달력도 엔진의 것이다 — 돌려준 줄의 날짜를 그대로 `steps` 로 쓴다.
    종전처럼 `_is_kr_business_day` 로 다시 세면 달력이 두 곳에 산다.
    """
    terminal = shock_nodes(shock_bp) if nodes is None else nodes
    pts = [{"day": int(w["day"]), "bp": float(w["bp"])}
           for w in (custom_path or [])] or ramp_points(shock_bp, sim_days)
    p_end = pts[-1]["bp"]
    r = normaliser(p_end)
    # 노드를 R/P 로 스케일한다 — `shock_nodes` 가 선형 동차라 정확하다.
    # P = 0 이면 끝값 노드가 (스프레드·이벤트가 0 인 한) 전부 0 이라 스케일이
    # 정의되지 않으므로, 그때는 기준 목표 R 의 노드를 그대로 쓴다: 동차성 덕에
    # `노드(R) × path(t)/R == 노드(path(t))` 가 성립한다.
    peak = max((abs(w["bp"]) for w in pts), default=0.0)
    if peak == 0.0:
        # 아무 데도 안 가는 경로 — 끝값 노드를 그대로 쓴다(스프레드가 0 이면 전부
        # 0 이고, 커브도 지평 내내 0 이다). 재척도하면 「충격 0」이 아니게 된다.
        sub = terminal
    elif p_end != 0.0:
        k = r / p_end
        sub = {"swapCurve": [{"t": n["t"], "val": n["val"] * k}
                             for n in terminal["swapCurve"]],
               "bondCurves": {ck: [{"t": n["t"], "val": n["val"] * k} for n in cv]
                              for ck, cv in terminal["bondCurves"].items()}}
    else:
        sub = shock_nodes(r)
    ev = tuple({"date": str(e["date"]), "shiftBp": float(e.get("shiftBp", 0.0))}
               for e in (events or []) if e.get("date"))
    rows = engine_daily_curves(sub, base_date, sim_days, shape=shape,
                               base_shock_bp=r, custom_path=pts, events=ev)
    steps = tuple((dt.date.fromisoformat(r_["date"]), int(r_["day"]),
                   float(r_["bondFactor"])) for r_ in rows)
    return Path(key=key, label=label, shock_bp=shock_bp, base_date=base_date,
                steps=steps, nodes=sub, daily=tuple(rows),
                custom_path=tuple(pts), events=ev, shape=shape, base_bp=r)


def all_paths(base_date: dt.date, sim_days: int = SIM_DAYS) -> list[Path]:
    return [build_path(k, lab, bp, base_date, sim_days) for k, lab, bp in CASES]


def crosscheck_factors(base_date: dt.date, sim_days: int = SIM_DAYS) -> list[float]:
    """옛 **영업일** 재유도 — 이제 대조용으로만 쓴다(시험이 부른다).

    `qe._ramp_factor` 와 같은 정의라 엔진의 `swapFactor` 와는 한 자도 같고,
    채권 쪽 `bondFactor`(달력일)와는 **갈린다**. 그 갈림의 크기를 시험이 적는다.
    """
    from irs_pricer.engine.quant_engine import _is_kr_business_day, biz_day_ranks

    ranks = biz_day_ranks(base_date, sim_days)
    total = int(ranks[-1]) or max(sim_days, 1)
    out = [0.0]
    for day in range(1, sim_days + 1):
        if _is_kr_business_day(base_date + dt.timedelta(days=day)):
            out.append(float(ranks[day]) / total)
    return out


#: 음수 기호는 **U+2212** 다 — 이 제품의 모든 수가 그것이고(`fmt::MINUS`),
#: 굽는 쪽 산문만 ASCII 하이픈이라 화면에서 한 칸이 어긋나 있었다. 읽는 자리
#: (`src/pm/trading/data.ts`)에서 세탁하던 블록을 걷기 위해 **뿌리에서** 고친다
#: [W-P1 인계 2026-12-03 D8]. 글자를 만드는 곳이 하나여야 한다.
MINUS = "−"


def _bp(v: float) -> str:
    """부호 붙은 bp 글자 — 음수는 U+2212, 양수는 `+`."""
    return ("+{:g}" if v > 0 else MINUS + "{:g}").format(abs(v)) if v else "0"


def shock_copy(key: str, label: str, shock_bp: float) -> str:
    """회색 한 줄 — **엔진의 정의에서** 나온 글자다. 지어낸 말이 아니다."""
    return "지평 끝 {}bp · 1Y 이상 평행(짧은 끝은 기준금리 고정) · 달력일 램프".format(
        _bp(shock_bp))


def path_copy(shock_bp: float, custom_path: tuple | list) -> str:
    """경로의 회색 한 줄 — **점을 그대로 읽어 준다.**

    지어낸 요약("되돌림 경로")을 적지 않는다: 어떤 모양인지는 점이 말한다.
    경유점이 없는 한 줄 램프는 두 점뿐이라 `shock_copy` 쪽이 더 읽힌다.
    """
    pts = [w for w in (custom_path or []) if 0 < w["day"]]
    if len(pts) <= 1:
        return shock_copy("", "", shock_bp)
    body = " → ".join("D+{:g} {}bp".format(w["day"], _bp(w["bp"]))
                      for w in custom_path)
    return "경유점 구간별 램프 · {} · 1Y 이상 평행(짧은 끝은 기준금리 고정)".format(body)
