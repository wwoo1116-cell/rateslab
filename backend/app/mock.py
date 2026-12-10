# -*- coding: utf-8 -*-
"""**가짜 모드 스위치 하나** — `RATESLAB_MOCK=1` [OWNER 2026-12-10].

## 왜 있나

디자인·UI 일은 **맥북에서** 하고, 진짜 수는 **데스크 PC 에서만** 난다. 맥북은
사내망에 못 닿으므로 백엔드가 MySQL·자료 파일·사내 주소 **어디에도** 손을 뻗지
않아야 한다. 코드는 GitHub 로 오가고 **자료는 이 기계를 안 떠난다.**

## 왜 미들웨어가 아니라 **다른 앱**인가

`app/main.py` 는 **가져오는 순간** 자료를 읽는다(모듈 수준에서 `_dataset` 을
만들고 그것이 SQL 을 읽는다). 그래서 HTTP 미들웨어로는 이미 늦다 — 미들웨어가
돌기 전에 연결이 열린다.

⇒ 가짜 모드는 `app/mockapp.py` 라는 **다른 ASGI 앱**이다. 그 앱은
`app.main`·`app.mysqldb`·`app.dataset` 을 **한 줄도 가져오지 않는다.** 그래서
「연결을 안 연다」가 규율이 아니라 **구조**다 — 열 코드가 그 프로세스에 없다.

## 이 파일이 지는 것

1. 스위치 하나(`enabled()`).
2. **큰 소리로 터지는 가드** — 가짜 모드인데 진짜 자료층이 불리면 즉시 멈춘다.
   `mysqldb.engine()` 이 이것을 부른다. 구조로 막은 것을 한 번 더 확인하는
   띠이고, 누가 미래에 가짜 앱에서 진짜 모듈을 가져오면 **조용히 사내망에
   나가는 대신** 그 자리에서 죽는다.
"""
from __future__ import annotations

import os

ENV = "RATESLAB_MOCK"

#: 화면이 「가짜 자료」라고 적을 때 쓰는 말. 한 곳에서만 적는다.
BADGE = "가짜 자료"


def enabled() -> bool:
    """가짜 모드인가. `RATESLAB_MOCK=1` 하나만 본다 — 조건이 둘이면 둘이 갈린다."""
    return os.environ.get(ENV, "").strip() == "1"


class RealSourceUnderMock(RuntimeError):
    """가짜 모드에서 진짜 원천을 부른 것. **조용히 넘기지 않는다.**"""


def forbid(what: str) -> None:
    """가짜 모드면 터진다. 아니면 아무 일도 안 한다.

    부르는 쪽은 「무엇을 열려고 했나」를 적는다 — 메시지가 그걸 그대로 보여야
    다음 사람이 어느 자리를 고칠지 안다.
    """
    if enabled():
        raise RealSourceUnderMock(
            "%s=1 인데 %s 를 열려고 했어요. 가짜 모드에서는 진짜 원천에 손을 "
            "뻗지 않습니다 — 가짜 앱(`app/mockapp.py`)으로 띄웠는지 보세요. "
            "진짜 수가 필요하면 데스크 PC 에서 %s 를 끄고 돌리세요."
            % (ENV, what, ENV)
        )
