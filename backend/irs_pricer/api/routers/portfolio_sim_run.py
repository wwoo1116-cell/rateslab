"""POST /api/pf-sim/run — Portfolio Trading 시뮬 패널의 **입력 하나**를 돌린다.

사전굽기(`scripts/portfolio_sim.py`)가 Rateslab 케이스 넷을 `portfolio-sim.json`
으로 적고, 면은 그 넷을 **즉시** 그린다. 이 라우트는 그 넷에 없는 입력 — 사람이
패널에서 만든 경로(기간·목표·스프레드·금통위 이벤트·**경유점**) — 를 그때그때
돌린다. 산술은 `scripts/pf0sim/ondemand.py` 가 지고, 이 파일은 배관만이다.

응답은 **스트리밍**이다. `/api/simulate` 가 그렇게 된 것과 같은 까닭이고(그쪽
머리 주석의 Cloudflare 100초 벽) 여기는 더하다: 한 경로가 31~53초 걸린다(신호
재실행 + 다리별 엔진 호출). 머리와 공백 한 바이트를 먼저 흘리고 30초마다 또
흘려, 어느 쪽 시한에도 안 걸린다. 클라이언트의 `res.json()` 은 앞선 공백을
무시하므로 페이로드는 평범한 JSON 이다.

`async def` 는 의도다 — 계산은 `run_in_executor`(워커 스레드)에서 돌고 이
코루틴은 심박만 흘린다. 여기서 `ondemand.run()` 을 직접 부르면 이벤트 루프가
런 내내 멈춘다(`simulate.py` 의 그 NOTE 와 같은 규율).

입력이 틀렸을 때는 `{"detail": …}` 로 사람 말을 돌려준다 — 머리가 이미 나갔으니
깨끗한 4xx 가 불가능하고, 그 모양은 FastAPI 가 쓰는 것과 같아서 클라이언트가
이미 읽을 줄 안다(`simulate.py` 가 같은 결정을 했다).
"""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path as _FsPath

from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api/pf-sim")

HEARTBEAT_INTERVAL_S = 20.0

#: `backend/` — `scripts.*` 가 거기 산다. 라우터가 임포트될 때 한 번만 꽂는다.
_BACKEND = _FsPath(__file__).resolve().parents[3]


class Waypoint(BaseModel):
    """경유점 하나 — 달력일 `D+day` 에서 **앵커 기둥**의 누적 변동(bp).

    구간 안의 모양은 엔진의 `_factor` 분기가 정한다(점 사이 달력일 선형) —
    새 보간을 만들지 않는다.
    """
    day: int = Field(ge=0, le=730)
    bp: float = Field(ge=-1000.0, le=1000.0)


class RateEvent(BaseModel):
    date: str
    shiftBp: float = Field(default=0.0, ge=-1000.0, le=1000.0)
    cdSpreadBp: float = Field(default=0.0, ge=-1000.0, le=1000.0)


class RunRequest(BaseModel):
    """패널 입력 전부. 해시가 이것 **전체**에서 뜨므로 칸을 몰래 빼면 안 된다."""
    days: int = Field(default=180, ge=1, le=730)
    case: str = "base"
    anchorTenor: str = "3Y"
    # bp 크기도 막는다 — `Waypoint.bp` 와 **같은 범위**로 맞춘다(한쪽만 막으면
    # 다른 쪽으로 들어온다).
    shockBp: float = Field(default=30.0, ge=-1000.0, le=1000.0)
    spread1yBp: float = Field(default=0.0, ge=-1000.0, le=1000.0)
    spread10yBp: float = Field(default=0.0, ge=-1000.0, le=1000.0)
    shape: str = "ramp"
    # ★길이를 **막는다** [2026-12-03 보안 점검]. 이 백엔드는 Tailscale Funnel 로
    #  **공개**돼 있고 인증이 없다 — CORS 는 브라우저만 막지 curl 은 못 막는다.
    #  한 번 돌리는 데 10~55초가 걸리므로, 길이를 안 막으면 아무나 긴 경유점
    #  목록으로 엔진을 묶어 둘 수 있다. 여덟은 화면이 만들 수 있는 수보다 넉넉하다
    #  (패널의 경유점은 사람이 손으로 더한다).
    waypoints: list[Waypoint] = Field(default=[], max_length=8)
    events: list[RateEvent] = Field(default=[], max_length=8)
    method: str = "A"
    #: 조합 열쇠의 둘째 칸 — `A|stop` 의 그 자리(적재물이 네 조합을 싣는다).
    stop: str = "stop"


def _run(body: dict) -> dict:
    if str(_BACKEND) not in sys.path:
        sys.path.insert(0, str(_BACKEND))
    from scripts.pf0sim import ondemand

    return ondemand.run(body)


@router.post("/run")
async def run(req: RunRequest) -> StreamingResponse:
    loop = asyncio.get_running_loop()
    fut = loop.run_in_executor(None, lambda: _run(req.model_dump()))

    async def body_stream():
        yield b" "   # 머리를 지금 흘린다 — 시한 벽이 TTFB 에서 못 터진다
        while True:
            try:
                result = await asyncio.wait_for(
                    asyncio.shield(fut), HEARTBEAT_INTERVAL_S)
                break
            except asyncio.TimeoutError:
                yield b" "
            except Exception as e:  # noqa: BLE001 — 머리가 이미 나갔다(위 머리 주석)
                yield json.dumps({"detail": str(e)},
                                 ensure_ascii=False).encode("utf-8")
                return
        yield json.dumps(result, ensure_ascii=False).encode("utf-8")

    return StreamingResponse(body_stream(), media_type="application/json")


@router.get("/progress")
async def progress() -> dict:
    """지금 돌고 있는 런의 **단계 글자와 실제 경과 초**.

    면이 1초마다 읽는다. 왜 스트림에 안 싣나: 몸통이 하나의 JSON 이라 중간에
    글자를 끼우면 `res.json()` 이 깨진다(앞선 **공백**만 파서가 무시한다).
    그래서 심박은 공백으로 두고 단계는 이 작은 GET 이 진다.

    ★비율(%)을 안 돌려준다. 단계 길이가 입력에 따라 몇 배로 달라져서(경유점이
     많으면 다리 수가 늘고, 다리가 캐시에 있으면 그 단계가 0초다) 비율을 적으면
     그것이 거짓말을 한다 — 적을 수 있는 참된 수는 **경과 초**뿐이다.
    """
    if str(_BACKEND) not in sys.path:
        sys.path.insert(0, str(_BACKEND))
    from scripts.pf0sim import ondemand

    return ondemand.progress()
