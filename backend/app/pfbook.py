# -*- coding: utf-8 -*-
"""GET /api/pfbook/* — 결합 북 화면이 읽는 적재물 (2026-12-04).

배관만이다. 산술은 `scripts/pf0/bookpipe.py` 가 지고, 자료 읽기와 조립은
`scripts/pf0/bookpipe_build.py` 가 **미리** 해서 `backend/output/pfbook.json` 에
적어 둔다. 이 파일은 그것을 읽어 화면별로 잘라 준다.

## 왜 미리 굽나

요청마다 파이프라인을 돌리면 MySQL·어댑터·파케 캐시에 묶이고(747영업일 × 세 비용),
화면이 수 초 걸린다. 이 리포는 이미 같은 패턴을 쓴다
(`src/data/portfolio-backtest.json`·`portfolio-sim.json`).

다시 구우려면: `python backend/scripts/pf0/bookpipe_build.py`.

## 파일이 없으면 404 다 — 그리고 **원인을 단정하지 않는다**

CLAUDE.md 「오류 문구는 원인을 단정하지 않는다」를 따른다. 404 가 말해 주는
사실은 「그 라우트/자료가 없다」 하나뿐이고, 백엔드가 낡아서인지 안 구워서인지
화면은 구별할 방법이 없다. 그래서 **무엇을 하면 되는지**만 적는다.
"""
from __future__ import annotations

import json
import os
import threading

from fastapi import APIRouter, HTTPException, Query

router = APIRouter(prefix="/api/pfbook")

_BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BAKED = os.path.join(_BACKEND, "output", "pfbook.json")

#: 허용 비용 배수. 화면의 알약 셋과 같은 수여야 한다(`src/pm/book/types.ts`).
COSTS = ("0.5", "1.0", "2.0")
KEYS = ("rv", "mr", "momentum")

#: 다시 구우면 바뀌므로 **mtime 으로 캐시를 깬다**. 안 깨면 구운 뒤에도 옛것을
#: 돌려주고, 그게 「베이크가 안 먹었다」로 오래 오진된다.
_lock = threading.Lock()
_cache: dict = {"mtime": None, "data": None}

_MISSING = (
    "결합 북 적재물(`backend/output/pfbook.json`)이 없어요. "
    "`python backend/scripts/pf0/bookpipe_build.py` 로 구우면 생겨요."
)


def _load() -> dict:
    try:
        mtime = os.path.getmtime(BAKED)
    except OSError:
        raise HTTPException(status_code=404, detail=_MISSING)
    with _lock:
        if _cache["mtime"] != mtime:
            with open(BAKED, encoding="utf-8") as fh:
                _cache["data"] = json.load(fh)
            _cache["mtime"] = mtime
        return _cache["data"]


def _cost_key(cost: float) -> str:
    """`0.5`·`1.0`·`2.0` 중 하나로 맞춘다. 아니면 **400** 이다.

    ★`str(cost)` 를 그냥 쓰지 않는 까닭: `1` 과 `1.0` 이 다른 글자가 되고
     `2.0` 을 `2` 로 보내는 클라이언트에서 조용히 404 가 난다.
    """
    key = f"{float(cost):.1f}"
    if key not in COSTS:
        raise HTTPException(
            status_code=400,
            detail=f"비용 배수는 {', '.join(COSTS)} 중 하나예요 (받은 것: {cost}).",
        )
    return key


@router.get("/combined")
def combined(cost: float = Query(1.0)) -> dict:
    data = _load()
    key = _cost_key(cost)
    out = (data.get("combined") or {}).get(key)
    if out is None:
        raise HTTPException(status_code=404, detail=_MISSING)
    return out


@router.get("/strategy/{key}")
def strategy(key: str, cost: float = Query(1.0)) -> dict:
    if key not in KEYS:
        raise HTTPException(
            status_code=400,
            detail=f"트레이딩 신호는 {', '.join(KEYS)} 중 하나예요 (받은 것: {key}).",
        )
    data = _load()
    ck = _cost_key(cost)
    out = ((data.get("strategy") or {}).get(key) or {}).get(ck)
    if out is None:
        raise HTTPException(status_code=404, detail=_MISSING)
    return out


@router.get("/meta")
def meta() -> dict:
    """언제 구웠나 · 무엇을 읽었나 · 척도. 화면 밑줄과 REPORT 가 쓴다."""
    data = _load()
    return {k: data.get(k) for k in ("generated", "asof", "keys", "source", "scale")}
