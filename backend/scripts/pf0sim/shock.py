# -*- coding: utf-8 -*-
"""엔진의 **커브 경로**를 파이썬에서 되살린다 — 신호를 돌리기 위해서다.

`/api/simulate` 는 충격받은 커브를 **안 돌려준다**(면이 제 손으로 다시 그린다).
그런데 전략 신호는 「그날 금리가 얼마냐」를 알아야 돈다 ⇒ 엔진의 정의에서
그 커브를 다시 세운다. **값은 엔진으로만 낸다** — 이 파일의 커브로는 신호만
돌리고 손익은 한 푼도 안 센다.

## 두 자리를 그대로 옮긴다

    `generateShockCurves`   src/sim/scenario.ts:463-510 — 열한 마디
    `_ramp_factor`          engine/quant_engine.py:1222-1225 — **영업일 정규화**

영업일 정규화는 `quant_engine.biz_day_ranks` 를 **그대로 불러** 쓴다. 같은 달력을
두 번 적으면 주말의 자리가 갈린다.

## ⚠「평행이동」이 아니다 — 짧은 끝이 0 이다

인계문은 「스프레드 0 · 금통위 이벤트 없음이면 모든 테너가 평행」이라 적었는데
**실측은 다르다**. `shortSpread = shortEndBp − baseShockBp` 라, 금통위가 안 움직이면
(`shortEndBp = 0`) 1D·3M 마디의 최종 값이 **0** 이다:

    1D·3M   0bp          6M  S/3        1Y~30Y  S

`scenario.ts` 의 그 함수 주석이 이 사실을 못박아 둔다("기준금리는 그대로인데 3Y 가
30bp 오른다 이지 커브 전체의 평행이동이 아니다"). 그래서 시험은 **1Y 이상이 평행**
이라고 재고, 짧은 끝이 0 인 것도 같이 잰다 — 가정이 아니라 실측이다.

채권 커브와 스왑 커브는 이 레인에서 **마디마다 같다**(`cdSpreadBp = irsSpread = 0`).
그래도 둘을 따로 싣는다 — 엔진이 둘을 다른 자리에서 읽는다.
"""
from __future__ import annotations

import datetime as dt
from dataclasses import dataclass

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


@dataclass(frozen=True)
class Path:
    """한 시나리오의 **경로 하나**. 난수도 경로 수도 없다."""
    key: str
    label: str
    shock_bp: float
    base_date: dt.date
    #: 영업일마다 (날짜, 달력일수, factor). day 0 = 기준일(factor 0).
    steps: tuple[tuple[dt.date, int, float], ...]
    nodes: dict

    @property
    def dates(self) -> list[str]:
        return [d.isoformat() for d, _c, _f in self.steps]

    @property
    def factors(self) -> list[float]:
        return [f for _d, _c, f in self.steps]

    def bp_at(self, years: float, i: int) -> float:
        """영업일 색인 `i` 에서 테너 `years` 의 **누적** 충격(bp)."""
        return interp_bp(self.nodes["swapCurve"], years) * self.steps[i][2]

    def bond_bp_at(self, years: float, i: int) -> float:
        return interp_bp(self.nodes["bondCurves"]["국채"], years) * self.steps[i][2]


def build_path(key: str, label: str, shock_bp: float, base_date: dt.date,
               sim_days: int = SIM_DAYS) -> Path:
    """기준일 + 달력 `sim_days` → **영업일 경로**. factor 는 영업일로 정규화된다."""
    from irs_pricer.engine.quant_engine import _is_kr_business_day, biz_day_ranks

    ranks = biz_day_ranks(base_date, sim_days)
    total = int(ranks[-1]) or max(sim_days, 1)
    steps = [(base_date, 0, 0.0)]
    for day in range(1, sim_days + 1):
        d = base_date + dt.timedelta(days=day)
        if _is_kr_business_day(d):
            steps.append((d, day, float(ranks[day]) / total))
    return Path(key=key, label=label, shock_bp=shock_bp, base_date=base_date,
                steps=tuple(steps), nodes=shock_nodes(shock_bp))


def all_paths(base_date: dt.date, sim_days: int = SIM_DAYS) -> list[Path]:
    return [build_path(k, lab, bp, base_date, sim_days) for k, lab, bp in CASES]


def shock_copy(key: str, label: str, shock_bp: float) -> str:
    """회색 한 줄 — **엔진의 정의에서** 나온 글자다. 지어낸 말이 아니다."""
    return "지평 끝 {}{:g}bp · 1Y 이상 평행(짧은 끝은 기준금리 고정) · 영업일 램프".format(
        "+" if shock_bp > 0 else "", shock_bp)
