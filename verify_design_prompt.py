"""인계문 `PROMPT_next_2026-10-28-design.md` 의 «검증 가능한 주장»을 기계로 대조한다.

까닭: 인계문이 코드보다 낡으면 다음 사람이 인계문을 믿고 되돌린다.
문서가 수를 말하면 그 수는 재어진 것이어야 한다.

    python verify_design_prompt.py
"""
from __future__ import annotations

import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent
DOC = ROOT / "PROMPT_next_2026-10-28-design.md"

ok: list[str] = []
bad: list[str] = []


def check(name: str, cond: bool, detail: str = "") -> None:
    (ok if cond else bad).append(f"{name}" + (f" — {detail}" if detail and not cond else ""))


def read(rel: str) -> str:
    p = ROOT / rel
    return p.read_text(encoding="utf-8") if p.exists() else ""


def exists(rel: str) -> bool:
    return (ROOT / rel).exists()


def src_files(suffixes: tuple[str, ...]) -> list[pathlib.Path]:
    out: list[pathlib.Path] = []
    for p in (ROOT / "src").rglob("*"):
        if p.is_file() and p.suffix in suffixes and ".test." not in p.name:
            out.append(p)
    return out


# ── §0 인계문 자체 ────────────────────────────────────────────────────
check("인계문이 있다", DOC.exists())
doc = DOC.read_text(encoding="utf-8") if DOC.exists() else ""

# ── §2 파일 지도 — 적어 둔 파일이 실제로 있다 ──────────────────────────
for rel in [
    "measure/cdp.mjs",
    "measure/measure.mjs",
    "measure/probe.js",
    "guards/screen-arithmetic.test.ts",
    "guards/direction-cue.test.ts",
    "guards/recon-totals.test.ts",
    "src/lib/reconTotals.ts",
    "src/backtest/legRows.ts",
    "src/mr/reconBlocks.ts",
    "src/lab/issuance/totals.ts",
]:
    check(f"있다: {rel}", exists(rel))

# ── §0 `pnpm measure` 가 등록돼 있다 ──────────────────────────────────
pkg = read("package.json")
check("package.json 에 measure 스크립트", '"measure"' in pkg and "measure/measure.mjs" in pkg)

# ── §3① 컴포넌트 안의 접기가 0 이다 ───────────────────────────────────
FOLD = re.compile(r"\.reduce\s*\(")
EXEMPT = {
    "FlowPage.tsx",
    "WiringGraph.tsx",
    "TimelineApp.tsx",
}
folds = []
for p in src_files((".tsx",)):
    if p.name in EXEMPT:
        continue
    n = len(FOLD.findall(p.read_text(encoding="utf-8")))
    if n:
        folds.append(f"{p.relative_to(ROOT)}:{n}")
check("컴포넌트 접기 0 (면제 셋 제외)", not folds, " · ".join(folds))

# 면제 셋은 «여전히» 접는다 — 0 이면 목록이 죽은 것이다
for name in sorted(EXEMPT):
    hit = [p for p in src_files((".tsx",)) if p.name == name]
    n = len(FOLD.findall(hit[0].read_text(encoding="utf-8"))) if hit else 0
    check(f"면제 항목이 살아 있다: {name}", n > 0, "접기 0 — 목록에서 지워라")

# ── §3② 0 이 방향색을 먹는 자리가 0 이다 ──────────────────────────────
ZERO = re.compile(r"[<>]=\s*0\s*\?[^;\n]{0,60}sr-(up|down)")
zero_hits = []
for p in src_files((".ts", ".tsx")):
    if "theme" in p.parts:
        continue
    if ZERO.search(p.read_text(encoding="utf-8")):
        zero_hits.append(str(p.relative_to(ROOT)))
check("0 이 방향색을 먹는 자리 0", not zero_hits, " · ".join(zero_hits))

# ── §3② directionClass 를 식으로 다시 만든 자리가 0 이다 ──────────────
CLONE = re.compile(
    r">\s*0\s*\?\s*'sr-up'\s*:\s*[A-Za-z0-9_.?\[\]]+\s*<\s*0\s*\?\s*'sr-down'\s*:\s*(undefined|'sr-flat')"
)
clone_hits = [str(p.relative_to(ROOT)) for p in src_files((".tsx",)) if CLONE.search(p.read_text(encoding="utf-8"))]
check("directionClass 복제 0", not clone_hits, " · ".join(clone_hits))

# ── §2 toneClass 가 정본 모듈에 있다 ──────────────────────────────────
check("tint.ts 에 toneClass", "export function toneClass" in read("src/table/tint.ts"))

# ── §4 하네스가 적어 둔 손잡이를 실제로 받는다 ────────────────────────
meas = read("measure/measure.mjs")
for knob in ("SAURON_PATHS", "SAURON_W", "SAURON_MODE"):
    check(f"하네스가 {knob} 를 읽는다", knob in meas)
check("하네스에 자기검사가 있다", "selfTest" in read("measure/probe.js"))
check("하네스가 예열한다", "예열" in meas)

# ── §4 표면 수 — 문서가 말한 35 와 코드가 맞나 ────────────────────────
surfaces = meas.count("{ name: '")
check("표면 35개", surfaces == 35, f"코드에 {surfaces}개")
m = re.search(r"\*\*범위가 넷에서 (\d+)로\.\*\*", doc)
check("문서의 표면 수가 코드와 같다", bool(m) and int(m.group(1)) == surfaces,
      f"문서 {m.group(1) if m else '?'} ↔ 코드 {surfaces}")

# ── §9 자기검사 상수 — 되살아남 방지 ──────────────────────────────────
check("color(srgb) 를 0~1 로 읽는다", "* 255" in read("measure/probe.js"))

# ── 보고 ──────────────────────────────────────────────────────────────
print(f"\n통과 {len(ok)} · 실패 {len(bad)}  (주장 {len(ok) + len(bad)})")
for b in bad:
    print(f"  ✘ {b}")
sys.exit(1 if bad else 0)
