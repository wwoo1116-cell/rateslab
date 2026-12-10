# -*- coding: utf-8 -*-
"""가짜 모드가 **무엇을 흉내 내야 하나** — 라우트 목록을 뽑는다.

    python backend/scripts/mock_routes.py            # 목록만
    python backend/scripts/mock_routes.py --json out.json

실제 앱(`app.main`)을 **불러서** 라우트 표를 읽는다. 그래서 이 스크립트는
**데스크 PC 에서만** 돈다(가져오는 순간 MySQL 을 읽는다 — 그게 애초에 가짜
모드가 필요한 까닭이다). 뽑은 목록은 커밋되고, Mac 은 그 목록만 쓴다.
"""
from __future__ import annotations

import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
BACKEND = os.path.abspath(os.path.join(HERE, ".."))
if BACKEND not in sys.path:
    sys.path.insert(0, BACKEND)


def collect() -> list[dict]:
    from app.main import app  # noqa: PLC0415 — 가져오는 것 자체가 비용이다

    out = []
    for r in app.routes:
        path = getattr(r, "path", None)
        methods = sorted(getattr(r, "methods", None) or [])
        if not path or not methods:
            continue
        if path.startswith("/openapi") or path in ("/docs", "/redoc", "/docs/oauth2-redirect"):
            continue
        out.append({
            "path": path,
            "methods": [m for m in methods if m not in ("HEAD", "OPTIONS")],
            "name": getattr(r, "name", None),
            "params": sorted(getattr(r, "param_convertors", {}) or {}),
        })
    return [o for o in out if o["methods"]]


if __name__ == "__main__":
    rows = collect()
    gets = [r for r in rows if "GET" in r["methods"]]
    print("라우트 %d개 (GET %d)" % (len(rows), len(gets)))
    for r in sorted(rows, key=lambda x: x["path"]):
        mark = "*" if r["params"] else " "
        print(" %s %-46s %s" % (mark, r["path"], ",".join(r["methods"])))
    if "--json" in sys.argv:
        dest = sys.argv[sys.argv.index("--json") + 1]
        json.dump(rows, open(dest, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print("wrote %s" % dest)
