# -*- coding: utf-8 -*-
"""가짜 백엔드를 **localhost 밖이 막힌 채로** 띄운다 — 증거용 [OWNER 2026-12-10].

    RATESLAB_MOCK=1 python backend/scripts/mock_nonet.py --port 8299

오너 요구: 「스위치를 켰을 때 앱이 DB 연결도 사내 주소도 **안 건드린다**는 것을,
localhost 말고 전부 막은 상태로 돌려서 증명하라.」

## 왜 방화벽이 아니라 **프로세스 안**에서 막나

이 PC 에는 **남의 세션 서버**가 돌고 있다(:3380 · :3900 · :8200 · :8380). 기계
방화벽 규칙을 넣으면 그들의 연결을 끊는다 — 하드라인이 「내가 안 띄운 것을 안
건드린다」다. 프로세스 안에서 막으면 **이 프로세스만** 막히고, 증거는 더 세다:
규칙이 아니라 **코드가** 거절하므로 우회할 길이 없고, 어느 주소를 열려고 했는지
그 자리에서 이름까지 적힌다.

localhost 는 연다 — uvicorn 이 제 소켓을 들어야 하고, 브라우저도 그리로 온다.
"""
from __future__ import annotations

import argparse
import ipaddress
import os
import socket
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

BLOCKED: list[str] = []


class OutboundBlocked(OSError):
    """localhost 밖으로 나가려 한 것. **조용히 넘기지 않는다.**"""


def _is_local(host: object) -> bool:
    if not isinstance(host, str):
        return False
    if host in ("localhost", "", "::1"):
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


def install_guard() -> None:
    """`connect` 와 이름풀이를 감싼다 — 바깥으로 나가면 터진다."""
    real_connect = socket.socket.connect
    real_connect_ex = socket.socket.connect_ex
    real_getaddrinfo = socket.getaddrinfo

    def guard(addr):  # noqa: ANN001
        host = addr[0] if isinstance(addr, tuple) and addr else addr
        if not _is_local(host):
            BLOCKED.append(str(host))
            raise OutboundBlocked(
                "localhost 밖으로 나가려 했어요: %r — 가짜 모드에서는 금지입니다."
                % (host,))

    def connect(self, addr):  # noqa: ANN001
        guard(addr)
        return real_connect(self, addr)

    def connect_ex(self, addr):  # noqa: ANN001
        guard(addr)
        return real_connect_ex(self, addr)

    def getaddrinfo(host, *a, **k):  # noqa: ANN001
        if not _is_local(host):
            BLOCKED.append(str(host))
            raise OutboundBlocked("이름풀이도 막았어요: %r" % (host,))
        return real_getaddrinfo(host, *a, **k)

    socket.socket.connect = connect       # type: ignore[method-assign]
    socket.socket.connect_ex = connect_ex  # type: ignore[method-assign]
    socket.getaddrinfo = getaddrinfo      # type: ignore[assignment]


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8299)
    ap.add_argument("--selftest", action="store_true",
                    help="띄우지 않고, 막힘과 import 청결만 확인한다")
    A = ap.parse_args()

    os.environ.setdefault("RATESLAB_MOCK", "1")
    install_guard()

    from app import mockapp  # noqa: PLC0415 — 가드를 먼저 깔아야 한다

    #: ★**진짜 자료층이 안 들어왔다**는 것을 import 표로 확인한다.
    dirty = sorted(m for m in sys.modules
                   if m.startswith(("app.mysqldb", "app.dataset", "app.main",
                                    "bigfoot", "sqlalchemy", "pymysql")))
    print("가짜 모드: RATESLAB_MOCK=%s" % os.environ.get("RATESLAB_MOCK"))
    print("들어온 진짜 자료층 모듈: %s" % (dirty or "없음 — 연결을 열 코드가 이 프로세스에 없습니다"))
    print("픽스처 끝점 %d개" % len(mockapp._INDEX.get("exact", {})))

    if A.selftest:
        #: 막힘이 정말 도는지 한 번 때려 본다 — 자가 안 돌면 증거가 아니다.
        try:
            socket.create_connection(("example.com", 80), timeout=3)
            print("자가점검 **실패** — 바깥 연결이 열렸어요")
            sys.exit(1)
        except OutboundBlocked as exc:
            print("자가점검 통과 — 바깥 연결이 막혔어요: %s" % exc)
        if dirty:
            print("자가점검 **실패** — 진짜 자료층이 들어왔어요")
            sys.exit(1)
        sys.exit(0)

    import uvicorn  # noqa: PLC0415

    uvicorn.run(mockapp.app, host="127.0.0.1", port=A.port, log_level="warning")
