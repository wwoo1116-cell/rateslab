"""동결 원본을 «찾고 · 해시하는» 도구 — 한 벌로.

`CALC_MODULE_DESIGN.md` §6 1단계. 포트 규율을 지키는 유일한 기계 장치가
**경로 의존 때문에 꺼져 있었다**(§2.2):

    @pytest.mark.skipif(not FROZEN.exists(), reason="frozen repo not present")

선언된 경로는 `02_apps\\Rates Portfolio\\…` 였고 실물은
`09_archive\\_archive\\2026\\Rates Portfolio\\…` 에 있다. **치환 전 경로도 그
자리가 아니었다** — 즉 경로치환이 가드를 깨뜨린 게 아니라 이미 깨져 있던 것을
그대로 옮겼고, 이 사본에서 그 가드가 한 번이라도 돈 적이 있는지 확인할 수 없다.

그래서 수리는 「경로를 고치기」가 아니라 **「경로 의존을 없애기」**다:

  ① **정본 검사는 리포 안의 고정 체크섬**과 대조한다. 외부 리포가 있든 없든 돌고,
     경로치환에 면역이다. (`test_engine_port.py`)
  ② 동결 원본과의 대조는 **보조**다. 원본을 못 찾으면 SKIP 이 아니라 **FAIL** —
     「없어서 통과」를 금지한다(§5.1 결정③).

⚠ ②의 예외는 **환경변수 하나뿐**이고 일부러 눈에 띄게 뒀다. 같은 레포의
`braveworld` 브랜치처럼 보관고가 안 닿는 체크아웃에서 쓰라고 둔 문이고,
**사람이 선언해야 열린다** — 파일시스템 사고로 조용히 열리지 않는다.

    SAURON_NO_FROZEN_XCHECK=1 pytest tests/
"""

from __future__ import annotations

import ast
import hashlib
import os
from pathlib import Path

#: 보관고 안의 동결 원본. 홈 디렉터리가 바뀌어도 따라오도록 **상대**로 찾는다.
FROZEN_REL = Path(
    "09_archive/_archive/2026/Rates Portfolio/krw-fi-pms-backend"
    "/irs_pricer/engine/quant_engine.py"
)

#: 「못 찾으면 FAIL」의 **단 하나뿐인 문**. 이름으로 검색되라고 이렇게 적는다.
OPT_OUT = "SAURON_NO_FROZEN_XCHECK"


def find_frozen(start: Path | None = None) -> Path | None:
    """이 파일에서 위로 올라가며 보관고를 찾는다.

    절대경로를 박지 않는 까닭은 §2.2 그대로다 — 박힌 경로는 **옮기는 순간
    조용히 거짓**이 되고, 그 거짓이 `skipif` 와 만나면 초록으로 보인다.
    """
    here = (start or Path(__file__)).resolve()
    for parent in here.parents:
        cand = parent / FROZEN_REL
        if cand.exists():
            return cand
    return None


def opted_out() -> bool:
    return os.environ.get(OPT_OUT) == "1"


def func_sources(path: Path) -> dict[str, str]:
    """모듈 안 **모든** 함수의 본문 그대로(줄바꿈 포함), 자격 이름으로.

    top-level 은 `df`, 메서드는 `IRS_Trade.to_dict`, 중첩은 `outer.inner`.

    ★ **처음엔 top-level 만 봤다**(2026-10-27). 그러면 `quant_engine` 의 37함수
      중 25만 보인다 — 클래스 메서드와 중첩 헬퍼가 통째로 가드 밖이었다.
      「범위가 좁은 가드는 고친 자리만 지킨다」를 이 세션에서 두 번째로 밟았고,
      설계 문서가 적어 둔 「37함수」와 내 측정 「25」가 안 맞는 것을 보고 알았다.
      **문서와 측정이 어긋나면 둘 중 하나가 틀린 것이고, 먼저 의심할 것은 측정이다.**
    """
    src = path.read_text(encoding="utf-8")
    tree = ast.parse(src)
    lines = src.splitlines(keepends=True)

    #: 자격 이름을 붙이려면 **부모**를 알아야 한다. `iter_child_nodes` 로만
    #: 내려가면 `if`/`try` 블록 **안의** `def` 를 놓친다(실측: 34/37).
    owner: dict[int, str] = {}
    for node in ast.walk(tree):
        prefix = owner.get(id(node), "")
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            prefix = f"{prefix}{node.name}."
        for child in ast.iter_child_nodes(node):
            owner[id(child)] = prefix

    out: dict[str, str] = {}
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            name = f"{owner.get(id(node), '')}{node.name}"
            assert name not in out, f"자격 이름이 겹친다: {name}"
            out[name] = "".join(lines[node.lineno - 1 : node.end_lineno])
    return out


def digest(sources: dict[str, str], names: list[str]) -> str:
    """이름과 본문을 **둘 다** 섞는다.

    본문만 해시하면 함수 두 개의 이름을 맞바꿔도 같은 값이 나온다. 구분자(NUL)를
    넣는 까닭은 이어 붙이기의 경계 모호성을 없애기 위해서다.
    """
    h = hashlib.sha256()
    for name in names:
        h.update(name.encode("utf-8"))
        h.update(b"\0")
        h.update(sources[name].encode("utf-8"))
        h.update(b"\0")
    return h.hexdigest()
