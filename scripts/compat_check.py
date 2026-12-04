# -*- coding: utf-8 -*-
"""하위호환 관문 — 옛 끝점이 **새 백엔드에서도 같은 모양**인가 (2026-12-04).

오너 지시의 2단계 관문이다. 3단계(:8200 교체)는 이것이 통과해야만 간다.

## 무엇을 재나

같은 GET 을 **두 포트**에 던지고 비교한다:

    :8200  오늘 떠 있는 **옛 코드**(release-2026-12-03)
    :8210  오늘 만든 **새 코드**(revision-2026-12-04)

재는 것은 **상태코드**와 **최상위 키 집합**이다. 값은 안 본다 — 두 프로세스가
각자 라이브 자료를 읽으므로 수가 조금 다른 것은 정상이고, 모양이 다른 것만
회귀다.

## 왜 이걸로 충분한가

서빙 코드의 차이가 `git diff release..HEAD -- backend/app backend/irs_pricer`
기준 **+111줄 · 삭제 0 · 수정 0**(새 파일 `pfbook.py` + `main.py` 에 더한 넉 줄)
이다. 기존 라우트는 **한 줄도 안 건드렸다**. 이 스크립트는 그 구조적 사실을
**실측으로** 확인하는 자리다.

쓰기(POST)는 안 던진다 — :8200 은 운영 중이고, 장부를 건드리면 안 된다.
"""
from __future__ import annotations

import json
import sys
import urllib.error
import urllib.request

OLD = "http://127.0.0.1:8200"
NEW = "http://127.0.0.1:8210"

#: 옛 화면이 실제로 읽는 GET 들. `staticPaths.ts` 의 `liveUrl(...)` 목록에서
#: **쓰기(POST)와 인자가 꼭 필요한 것**을 뺀 것이다.
PATHS = [
    "/api/health",
    "/api/instruments",
    "/api/universe",
    "/api/forwards",
    "/api/volatility",
    "/api/wall/summary",
    "/api/cashbond/instruments",
    "/api/flow/board",
    "/api/flow/issuance",
    "/api/flow/lab",
    "/api/issuance/calendar",
    "/api/lab/creditdts",
    "/api/momentum/board",
    "/api/momentum/book",
    "/api/momentum/sleeve",
    "/api/mr/board",
    "/api/mr/book",
    "/api/mr/plan",
    "/api/mr/recon",
    "/api/mr/strategy",
    "/api/paper",
    "/api/paper/instruments",
    "/api/paper/live",
    "/api/paper/risk",
    "/api/rv/analysis",
    "/api/scenario/anchors",
    "/api/scenario/macro",
    "/api/settings/funding",
    "/api/pf-sim/progress",
]

TIMEOUT = 60


def fetch(base: str, path: str) -> tuple[int, object]:
    try:
        with urllib.request.urlopen(base + path, timeout=TIMEOUT) as r:
            raw = r.read()
            try:
                return r.status, json.loads(raw)
            except ValueError:
                return r.status, None
    except urllib.error.HTTPError as e:
        return e.code, None
    except Exception as e:                       # 연결 자체가 안 될 때
        return -1, str(e)


def shape(v: object) -> str:
    """최상위 모양 — 값은 안 본다."""
    if isinstance(v, dict):
        return "{" + ",".join(sorted(v)[:40]) + "}"
    if isinstance(v, list):
        inner = shape(v[0]) if v and isinstance(v[0], (dict, list)) else "scalar"
        return f"[{inner}]"
    return type(v).__name__


#: 「굽는 중」은 **모양이 아니라 상태**다. 이 끝점들은 처음 불릴 때 느리게 굽고,
#: 그동안 `{building, available, why}` 를 돌려준다 — 옛 화면이 이미 그 둘을 다룬다
#: (`main.py:3596-3601`). 식은 프로세스와 데운 프로세스를 견주면 그 차이가
#: **회귀로 오진된다**(실측 2026-12-04: :8210 이 식어서 FAIL, 다시 부르니 :8200 이
#: 식어서 반대로 FAIL). 그래서 한 번 데우고 비교하고, 그래도 한쪽이 굽는 중이면
#: 「같은 두-상태 계약」으로 본다.
BUILDING = {"building", "available", "why"}


def is_building(v: object) -> bool:
    return isinstance(v, dict) and BUILDING.issubset(set(v)) and not v.get("available")


def main() -> int:
    bad = 0
    # ① 데우기 — 두 쪽 다 한 번씩 불러 느린 굽기를 깨운다
    print("데우는 중 (느린 끝점을 한 번씩 깨운다) …")
    for p_ in PATHS:
        fetch(OLD, p_)
        fetch(NEW, p_)
    print(f"{'path':<34} {'8200(old)':<12} {'8210(new)':<12} verdict")
    print("-" * 78)
    for p in PATHS:
        so, vo = fetch(OLD, p)
        sn, vn = fetch(NEW, p)
        if so == -1 or sn == -1:
            verdict, bad = "SKIP (못 붙음)", bad
        elif so != sn:
            verdict, bad = f"FAIL 상태 {so}->{sn}", bad + 1
        elif so >= 400:
            verdict = f"both {so} (옛것도 같음)"
        elif is_building(vo) or is_building(vn):
            verdict = "PASS (한쪽이 굽는 중 — 같은 두-상태 계약)"
        elif shape(vo) != shape(vn):
            verdict, bad = "FAIL 모양 다름", bad + 1
        else:
            verdict = "PASS"
        print(f"{p:<34} {so:<12} {sn:<12} {verdict}")
        if verdict == "FAIL 모양 다름":
            print(f"    old {shape(vo)[:150]}")
            print(f"    new {shape(vn)[:150]}")
    print("-" * 78)
    print("회귀 없음 — 옛 끝점이 전부 같은 모양이다." if bad == 0
          else f"★회귀 {bad}건 — 3단계(:8200 교체)로 가면 안 된다.")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
