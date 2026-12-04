# -*- coding: utf-8 -*-
"""`.ps1` 을 **BOM 달린 UTF-8 + CRLF** 로 다시 쓴다 (2026-12-04).

까닭: Windows PowerShell 5.1 은 BOM 이 없는 `.ps1` 을 **ANSI** 로 읽는다. 한글
주석이 깨지면서 따옴표·괄호가 어긋나 **파서가 죽는다**(실측: `switch_backend.ps1`
첫 실행이 전부 ParserError). 이 리포의 다른 `.ps1`(`serve.ps1`·`prewarm.ps1`·
`release_smoke.ps1`)이 전부 BOM 으로 시작하는 까닭이 그것이다.

한 번 쓰고 버리는 도구다 — 새 `.ps1` 을 만들 때 다시 부른다.
"""
from __future__ import annotations

import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent


def main(names: list[str]) -> int:
    for n in names:
        p = HERE / n
        if not p.exists():
            print(f"  없음: {p}")
            return 1
        raw = p.read_bytes()
        bom = bytes([0xEF, 0xBB, 0xBF])
        had = raw.startswith(bom)
        text = raw.decode("utf-8-sig")
        p.write_text(text, encoding="utf-8-sig", newline="\r\n")
        after = p.read_bytes()
        assert after.startswith(bom), f"{n}: BOM 이 안 붙었다"
        print(f"  {n}: BOM {'이미 있었음' if had else '붙임'} · CRLF · "
              f"{len(after):,} 바이트")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:] or ["switch_backend.ps1", "rollback_backend.ps1"]))
