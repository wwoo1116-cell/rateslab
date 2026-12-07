# -*- coding: utf-8 -*-
"""**신선도의 문턱은 계열의 갱신 주기에서 나온다** [OWNER 2026-12-07].

## 까닭

2026-12-07 감사에서 백엔드 시험 아홉 개 중 **여섯이 「하루가 지나서」** 빨개져
있었다. 그 여섯은 두 가지 서로 다른 질문을 **한 단정에 섞어** 물었다:

  ① 「구운 산출물이 제 자료와 맞나」 — 날짜와 무관한 **결정적** 질문
  ② 「그 자료가 아직 새 것인가」    — 날짜가 **전부**인 질문

섞으면 ①의 빨강과 ②의 빨강을 구별할 수 없고, 그래서 아침마다 뜨는 빨강을
사람이 **전부 무시하게 된다**(실측: 인계문이 「9 실패」를 「알려진 것」으로
세 번 넘겼다).

그리고 ②의 문턱이 **90일 한 개**였다 — 일별 계열에도 90일, 분기 계열에도 90일.
일별 계열이 3일 멈춘 것은 사고인데 90일 문턱은 그것을 못 본다. 그래서 문턱을
**계열마다** 둔다.

## 쓰는 법

    from _cadence import DAILY_BIZ, stale_business_days, fresh_enough

    gap = stale_business_days(artifact_asof, data_asof)
    assert gap <= DAILY_BIZ.max_gap, DAILY_BIZ.explain(gap)
"""
from __future__ import annotations

import datetime as dt
from dataclasses import dataclass


@dataclass(frozen=True)
class Cadence:
    """한 계열의 갱신 주기와, 그래서 허용되는 지연."""

    name: str
    #: 사람이 읽는 주기 설명.
    rhythm: str
    #: 허용 지연 — **영업일**.
    max_gap: int

    def explain(self, gap: int) -> str:
        return (
            f"{self.name}: {gap} 영업일 뒤처졌어요 (허용 {self.max_gap}). "
            f"주기는 {self.rhythm} 이고, 문턱은 그 주기에서 나온 수예요 — "
            f"문턱을 올리지 말고 자료나 산출물을 다시 받으세요."
        )


#: 장이 열리면 매일 바뀌는 것 — IRS·민평 종가, 모멘텀 원장, 시뮬 적재물.
#: 하루 늦는 것은 굽는 시각(장 마감 전) 때문에 **정상**이고, 사흘은 사고다.
DAILY_BIZ = Cadence("일별 종가 계열", "영업일마다", 3)

#: 주 1회 도는 것 — 주간 재배분 산출물.
WEEKLY = Cadence("주간 산출물", "주마다", 7)

#: 한 달에 한 번 굽는 모형 산출물 — OU 적합·예측 위성.
#: 한 달 주기이므로 두 달(≈44 영업일)이면 **한 번을 건너뛴** 것이다.
MONTHLY_MODEL = Cadence("월간 모형 산출물", "달마다", 44)


def business_days_between(a: dt.date, b: dt.date) -> int:
    """`a` 다음 날부터 `b` 까지의 영업일 수(월~금). 공휴일은 안 센다 —
    문턱이 며칠 단위라 공휴일 한둘은 판정을 바꾸지 않는다(그래서 달력을
    들여오지 않는다)."""
    if b <= a:
        return 0
    n, d = 0, a
    while d < b:
        d += dt.timedelta(days=1)
        if d.weekday() < 5:
            n += 1
    return n


def as_date(v: str | dt.date) -> dt.date:
    return v if isinstance(v, dt.date) else dt.date.fromisoformat(str(v)[:10])


def stale_business_days(artifact_asof: str | dt.date,
                        data_asof: str | dt.date) -> int:
    """산출물이 자료보다 **몇 영업일** 뒤처졌나."""
    return business_days_between(as_date(artifact_asof), as_date(data_asof))


def fresh_enough(artifact_asof: str | dt.date, data_asof: str | dt.date,
                 cadence: Cadence) -> tuple[bool, str]:
    gap = stale_business_days(artifact_asof, data_asof)
    return gap <= cadence.max_gap, cadence.explain(gap)
