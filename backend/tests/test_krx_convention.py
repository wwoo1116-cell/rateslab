"""룰은 항상 KRX 에 맞춘다 — `CLAUDE.md` 의 같은 이름 절이 규칙 본문이다.

[OWNER 2026-10-27] 「룰은 항상 KRX에 맞춰야 함」

## 왜 가드가 필요한가

2026-08 에 「KRW CD IRS **전 구간**의 공식 보간법을 linear-on-rate 로 통일」
한다고 적어 놓고 **세 소비자가 안 옮겨져** 있었다(`forwards`·`dv01`·
`instruments`). 적어 둔 것과 선 것이 두 달 넘게 달랐고, 아무도 몰랐던 까닭은
**레벨이 0.08bp 안으로 같아서** 가격 점검을 통과했기 때문이다.

그래서 「통일했다」를 **문장이 아니라 시험**으로 둔다.
"""

from __future__ import annotations

import ast
from pathlib import Path

import pytest

APP = Path(__file__).resolve().parents[1] / "app"

#: `df`(log-linear-on-DF)를 **써도 되는** 자리. 하나씩 까닭을 적는다.
#:
#: `engine_port` 는 포팅본이라 두 함수를 **정의**한다(동결 — 지우지 않는다).
#: 정의하는 것과 «쓰는» 것은 다르다.
DEFINES_BOTH = {"engine_port.py"}


def _imports_df(path: Path) -> bool:
    """`from .engine_port import … df …` 가 있는가 (별칭 포함)."""
    tree = ast.parse(path.read_text(encoding="utf-8"))
    for node in ast.walk(tree):
        if isinstance(node, ast.ImportFrom) and node.module and "engine_port" in node.module:
            for a in node.names:
                if a.name == "df":
                    return True
    return False


def test_no_app_module_imports_the_log_linear_df():
    """생산 코드에 `df()` 임포트가 **0** 이어야 한다."""
    hits = [
        p.name
        for p in sorted(APP.glob("*.py"))
        if p.name not in DEFINES_BOTH and _imports_df(p)
    ]
    assert not hits, (
        f"log-linear-on-DF 를 임포트하는 모듈: {hits}. KRX 규정은 "
        "linear-on-rate 다 — `df_linear_rate` 를 쓴다(CLAUDE.md 「룰은 항상 KRX」)."
    )


def test_the_three_consumers_use_the_krx_interpolation():
    """2026-10-27 에 옮긴 셋이 **그대로 있는지**."""
    for name in ("forwards.py", "dv01.py", "instruments.py"):
        src = (APP / name).read_text(encoding="utf-8")
        assert "df_linear_rate" in src, f"{name} 이 KRX 보간을 안 쓴다"


def test_not_imported_under_an_alias():
    """★ `as df` 로 받으면 `df_cache` 가 **못 찾는다**.

    `_importers` 가 모듈의 `df_linear_rate` «이름»을 보고 메모를 심는다 —
    별칭이면 캐시가 설치됐다고 보고하면서 아무것도 안 한다(그 파일의
    `valuation_port` 전례).
    """
    hits = []
    for p in sorted(APP.glob("*.py")):
        tree = ast.parse(p.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if isinstance(node, ast.ImportFrom) and node.module and "engine_port" in node.module:
                for a in node.names:
                    if a.name == "df_linear_rate" and a.asname:
                        hits.append(f"{p.name}: as {a.asname}")
    assert not hits, f"별칭으로 받은 자리: {hits}"


def test_production_roll_sits_on_the_krx_curve():
    """생산 경로(`forward_par_rate`)가 KRX 보간과 **같은 수**를 내는지.

    되돌아가면 여기서 FAIL 한다 — 롤이 최대 **2배** 움직인다.
    """
    from app.engine_port import bootstrap_zero_curve, df_linear_rate
    from app.forwards import forward_par_rate

    nodes = [
        (0.25, 2.78), (0.5, 2.81), (1.0, 2.88), (2.0, 3.00),
        (3.0, 3.09), (5.0, 3.22), (10.0, 3.40),
    ]
    zc = bootstrap_zero_curve([(t, v / 100.0) for t, v in nodes])

    def krx_par(t: float) -> float:
        n = round(t * 4)
        ann = 0.25 * sum(df_linear_rate(0.25 * (i + 1), zc) for i in range(n))
        return (df_linear_rate(0.0, zc) - df_linear_rate(t, zc)) / ann

    for t in (1.0, 1.75, 2.0, 2.75, 5.0, 9.75):
        assert forward_par_rate(zc, t, None) == pytest.approx(krx_par(t), abs=1e-12), (
            f"{t}Y 에서 생산 경로가 KRX 보간과 다르다"
        )
