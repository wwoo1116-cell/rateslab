# -*- coding: utf-8 -*-
"""**가짜 백엔드** — 커밋된 픽스처만 내놓는다 [OWNER 2026-12-10].

    RATESLAB_MOCK=1 python -m uvicorn app.mockapp:app --host 127.0.0.1 --port 8210

## 규율 하나: 이 파일은 진짜 자료층을 **가져오지 않는다**

`app.main`·`app.mysqldb`·`app.dataset`·`bigfoot` 어느 것도 import 하지 않는다.
그래서 이 프로세스에는 **연결을 열 코드가 없다** — 「DB 를 안 연다」가 약속이
아니라 사실이다. `app/mock.py` 머리에 그 까닭이 적혀 있다.

## 어디서 답을 찾나

`backend/fixtures/index.json` 이 `"GET /api/mr/plan"` → 파일 이름을 적는다.
길 매개변수가 있는 자리(`/api/series/{id}`)는 **틀(pattern)** 로 적히고, 들어온
길을 그 틀에 맞춰 찾는다. 질의문(query)은 **열쇠에 안 넣는다** — 같은 끝점이
질의마다 다른 꼴을 주는 일은 이 앱에 없고, 넣으면 픽스처가 조합만큼 불어난다.

## 없는 픽스처는 **501** 이다 — 빈 200 이 아니다

조용히 빈 몸통을 주면 화면이 「자료가 없다」를 그리고, 그건 **픽스처가 없다는
사실을 숨긴다**. 그래서 못 찾으면 501 로 죽고 **어느 열쇠가 없는지** 적는다.
그 메시지가 곧 「다음에 만들 픽스처」 목록이다.
"""
from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import mock

BACKEND = Path(__file__).resolve().parents[1]
FIXTURES = BACKEND / "fixtures"
INDEX_PATH = FIXTURES / "index.json"

app = FastAPI(title="rateslab-mock", version="0.1.0")

#: 가짜 모드는 **개발용**이다 — 맥북의 `next dev` 가 다른 출처에서 온다.
#: 운영 CORS 규칙(`app/cors.py`)은 한 글자도 안 건드린다. 이 앱은 그 파일을
#: 가져오지도 않는다(그것이 자료층을 끌고 올 수 있으므로).
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"\Ahttp://(localhost|127\.0\.0\.1)(:\d+)?\Z",
    allow_methods=["*"],
    allow_headers=["*"],
)


def _load_index() -> dict[str, Any]:
    if not INDEX_PATH.is_file():
        return {"exact": {}, "patterns": []}
    with INDEX_PATH.open(encoding="utf-8") as fh:
        return json.load(fh)


_INDEX = _load_index()


def _match(method: str, path: str) -> str | None:
    """`(method, path)` → 픽스처 파일 이름. 못 찾으면 `None`."""
    key = "%s %s" % (method.upper(), path)
    hit = _INDEX.get("exact", {}).get(key)
    if hit:
        return hit
    for row in _INDEX.get("patterns", []):
        if row.get("method", "GET").upper() != method.upper():
            continue
        if re.fullmatch(row["regex"], path):
            return row["file"]
    return None


@app.get("/version")
def version() -> dict[str, Any]:
    """진짜 앱과 **같은 모양**으로 답한다 — `/verify-prod` 가 이 꼴을 읽는다."""
    return {"commit": os.environ.get("SAURON_COMMIT", "mock"),
            "branch": os.environ.get("SAURON_BRANCH", "mock-mode"),
            "mock": True}


@app.api_route("/{full_path:path}", methods=["GET", "POST"])
async def serve(full_path: str, request: Request) -> JSONResponse:
    if not mock.enabled():
        #: 스위치 없이 이 앱을 띄우는 것은 사고다 — 가짜 자료를 진짜라고
        #: 내놓는 꼴이 되므로 **거절**한다.
        return JSONResponse(
            status_code=503,
            content={"error": "%s=1 없이 가짜 백엔드를 띄웠어요. 스위치를 켜고 "
                              "다시 띄우세요." % mock.ENV},
        )
    path = "/" + full_path.lstrip("/")
    name = _match(request.method, path)
    if not name:
        return JSONResponse(
            status_code=501,
            content={
                "error": "픽스처가 없어요",
                "key": "%s %s" % (request.method, path),
                "how": "데스크 PC 에서 `python backend/scripts/mock_fixtures.py "
                       "--learn --gen` 을 돌리면 이 열쇠가 생깁니다.",
                "have": len(_INDEX.get("exact", {})) + len(_INDEX.get("patterns", [])),
            },
            headers={"X-Rateslab-Mock": "1"},
        )
    with (FIXTURES / name).open(encoding="utf-8") as fh:
        body = json.load(fh)
    return JSONResponse(content=body, headers={"X-Rateslab-Mock": "1"})
