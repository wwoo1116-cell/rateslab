# -*- coding: utf-8 -*-
"""Stop 훅 — **미커밋 변경**이나 **안 적은 빨강**을 두고 끝내지 못하게 한다.

## 왜 있나

이 리포의 두 사고가 같은 꼴이다:

- 세션이 작업트리를 더럽게 두고 끝났고, 그 변경이 **다음 세션에서 남의 것처럼**
  보였다(그리고 Temp 작업트리가 지워진 날 함께 사라졌다).
- 관문이 **빨강인 채로** 출하 커밋에 올라갔고 아무도 안 보고 있었다. 그때 인계문은
  「전부 PASS」라 적혀 있었다.

그래서 **끝내려는 순간**에 둘을 본다. 사람 규칙으로는 안 지켜졌다 —
`guards/screen-wording` 가 그 판례다(규칙이 글로만 있던 석 달 동안 아홉 자리가
금지어를 계속 썼다).

## 무엇을 보나

1. `git status --porcelain` 이 비어 있는가. 추적 안 되는 파일도 센다(ignore 는 빼고).
2. `_work/` 안의 가장 최근 세션 폴더에 보고 문서가 있고, 그 안에 **빨강을 적은
   자리**가 있는가 — 관문 결과를 적은 파일이 아예 없으면 「안 적었다」로 본다.

## 어떻게 통과시키나

- 커밋하면 1이 풀린다.
- 관문을 돌리고 결과를 `_work/<세션>/` 의 `.md` 에 적으면 2가 풀린다. 빨강이 없으면
  「관문 5/5 초록」이라 적으면 된다 — **적는 행위**가 조건이다.
- 둘 다 못 할 사정이면 `SAURON_STOP_HOOK=off` 로 끈다. 끈 사실이 로그에 남는다.

종료코드: 0 = 끝내도 좋다 · 2 = 막는다(stderr 가 사람에게 간다).
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
WORK = REPO.parent.parent / "_work"


def _git(*args: str) -> str:
    try:
        return subprocess.run(["git", "-C", str(REPO), *args],
                              capture_output=True, text=True, timeout=30).stdout
    except Exception:  # noqa: BLE001 - 훅이 세션을 못 깨뜨리게
        return ""


def dirty() -> list[str]:
    out = _git("status", "--porcelain")
    return [ln for ln in out.splitlines() if ln.strip()]


def red_is_recorded() -> tuple[bool, str]:
    """관문 결과를 **적은 파일**이 있는가."""
    if not WORK.is_dir():
        return False, "증거 폴더(%s)가 없어요" % WORK
    sessions = sorted((p for p in WORK.iterdir() if p.is_dir()),
                      key=lambda p: p.stat().st_mtime, reverse=True)
    if not sessions:
        return False, "증거 폴더에 세션 폴더가 없어요"
    latest = sessions[0]
    for md in latest.glob("*.md"):
        try:
            text = md.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        # 「관문」을 적고 그 판정 글자 가운데 하나가 같이 있으면 적은 것으로 본다.
        if "관문" in text and any(w in text for w in ("PASS", "FAIL", "BLOCKED", "초록", "빨강")):
            return True, "%s/%s" % (latest.name, md.name)
    return False, "%s 에 관문 결과를 적은 .md 가 없어요" % latest.name


def main() -> int:
    if os.environ.get("SAURON_STOP_HOOK", "").lower() == "off":
        print("stop_guard: SAURON_STOP_HOOK=off — 건너뜁니다", file=sys.stderr)
        return 0

    # 훅은 stdin 으로 이벤트를 받는다. 못 읽어도 검사는 한다.
    try:
        json.load(sys.stdin)
    except Exception:  # noqa: BLE001
        pass

    problems: list[str] = []

    d = dirty()
    if d:
        head = "\n".join("    " + ln for ln in d[:12])
        more = "" if len(d) <= 12 else "\n    … 그리고 %d개 더" % (len(d) - 12)
        problems.append(
            "미커밋 변경 %d건을 두고 끝내려 합니다 — 다음 세션은 이것이 누구 것인지 "
            "모릅니다:\n%s%s" % (len(d), head, more))

    ok, why = red_is_recorded()
    if not ok:
        problems.append(
            "관문 결과를 적은 자리가 없습니다 (%s). 돌리고 결과를 "
            "`_work/<세션>/*.md` 에 적어 주세요 — 빨강이 없으면 「관문 5/5 초록」이라 "
            "적으면 됩니다. **적는 행위**가 조건입니다." % why)

    if not problems:
        return 0

    print("", file=sys.stderr)
    print("=== Stop 훅이 막았습니다 (이 리포의 규칙) ===", file=sys.stderr)
    for i, p in enumerate(problems, 1):
        print("%d. %s" % (i, p), file=sys.stderr)
    print("", file=sys.stderr)
    print("끄려면: SAURON_STOP_HOOK=off", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
