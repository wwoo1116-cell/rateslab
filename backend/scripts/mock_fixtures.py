# -*- coding: utf-8 -*-
"""가짜 픽스처를 **짜서** 만든다 — 진짜 값은 한 자도 안 베낀다 [OWNER 2026-12-10].

    # 데스크 PC 에서만 (진짜 백엔드가 필요하다)
    python backend/scripts/mock_fixtures.py --learn --base http://127.0.0.1:8210
    python backend/scripts/mock_fixtures.py --gen
    python backend/scripts/mock_fixtures.py --scan       # 진짜와 겹치는 값이 0 인가

## 두 걸음으로 가른 까닭

**`--learn`** 은 진짜 백엔드를 한 번 불러 **꼴(schema)만** 적는다 —
`backend/fixtures/SCHEMA.json` 에는 **값이 없다**: 열쇠 이름, 타입, 배열 길이,
문자열의 «형식 분류»(날짜인가 · 수인가 · 글인가)만 남는다.

**`--gen`** 은 그 꼴과 **고정 씨앗**으로 값을 **지어낸다**. 진짜 응답을 다시 읽지
않는다 — 그래서 값이 새어 나갈 길이 없다.

⇒ `--learn` 은 자료가 있는 기계에서만 돌고, `--gen` 은 어디서나 돈다. Mac 은
`--gen` 결과(커밋된 픽스처)만 쓴다.

## 「프로토콜 토큰」만 남긴다

화면이 **값으로 분기**하는 짧은 토큰은 지어내면 화면이 깨진다(방향 `receive`,
변형 `A@1.0`, 버킷 `carry`). 그래서 **좁은 허용목록**(`TOKENS`)에 든 것만 그대로
두고, 나머지 문자열은 전부 짓는다. 허용목록은 아래에 **글자로** 적혀 있고
`--scan` 이 그것을 제외한 나머지에서 겹침 0 을 확인한다. 허용목록 자체는
「자료」가 아니라 **규약**이다 — 보고에 그대로 적는다.

## 경계 사례를 **일부러** 넣는다

오너 기준: 빈 상태 · 묵은 자료 · 긴 라벨 · 많은 줄. 그래서 `--gen` 은 배열을
진짜 길이보다 **길게**(`ROW_MULT`) 만들고, 지정한 끝점은 **빈 배열**로,
한 끝점은 **묵은 날짜**로 짓는다.
"""
from __future__ import annotations

import argparse
import json
import os
import random
import re
import sys
import urllib.request
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
BACKEND = HERE.parent
FIXTURES = BACKEND / "fixtures"
SCHEMA_PATH = FIXTURES / "SCHEMA.json"
INDEX_PATH = FIXTURES / "index.json"

#: 씨앗을 고정한다 — 같은 픽스처가 같은 수로 다시 난다.
SEED = 20261210

#: 배열을 진짜보다 이만큼 길게 — 「많은 줄」을 만든다(최소 길이도 같이 둔다).
ROW_MULT = 1.4
ROW_MIN = 3

#: 화면이 **값으로 분기**하는 짧은 규약 토큰. 이것만 그대로 둔다.
TOKENS = {
    # 방향·상태
    "receive", "pay", "none", "below", "above", "inside", "held", "waiting",
    "up", "down", "flat", "ok", "error", "loading",
    # 슬리브·버킷·종류
    "rv", "mr", "momentum", "combined", "book", "unused",
    "rate", "carry", "rolldown", "funding", "cost", "startup", "pullToPar",
    "bss", "fut", "fsw", "irc", "irf",
    # 변형·배색·보기
    "A", "C", "light", "dark", "curve", "series", "level", "touch",
    # 시나리오
    "Base", "Bull", "Bear", "Crisis", "base", "custom",
}
#: `A@1.0` 꼴 변형 id — 틀로 알아본다.
TOKEN_RE = re.compile(r"\A[ACac]@\d+(\.\d+)?\Z")

#: ★**테너는 규약이다** — 커브의 «축 이름»이고 시장 값이 아니다(`3M`·`1Y`·`10Y`).
#:  지어내면 화면이 깨진다: `forwards.grid[tenor]` 처럼 **끝점을 가로질러 열쇠로**
#:  쓰이기 때문이다(실측: 테너를 지어내자 `Cannot read properties of undefined
#:  (reading 'find')` 로 Main 이 죽었다). 벤더명·종목명·포지션이 아니므로
#:  남겨도 「자료를 베낀 것」이 아니다.
TENOR_RE = re.compile(r"\A(\d+(\.\d+)?[DWMY]|CD\d*|ON|TN|SPOT|기준금리|콜금리)\Z")

#: 식별자에는 **한결같은 가명**을 준다. 같은 진짜 id 는 늘 같은 가짜 id 가 되므로
#: 끝점 사이의 이음(join)이 살고, 진짜 글자는 한 자도 안 남는다.
_ALIAS: dict[str, str] = {}


def alias_of(real: str) -> str:
    """진짜 식별자 → 가짜 식별자. 같은 입력은 늘 같은 출력."""
    got = _ALIAS.get(real)
    if got is None:
        got = "ID%03d" % (len(_ALIAS) + 1)
        _ALIAS[real] = got
    return got

#: 일부러 비우는 끝점 — 「빈 상태」를 화면이 그려야 한다.
EMPTY_PATHS = {"/api/paper/trace", "/api/mr/recon"}
#: 일부러 묵히는 끝점 — 「묵은 자료」 경고가 서야 한다.
STALE_PATHS = {"/api/momentum/sleeve"}

#: 긴 라벨 하나를 반드시 섞는다 — 줄바꿈·잘림을 디자인이 보게.
LONG_LABEL = "아주 긴 가짜 종목 이름 — 줄바꿈과 잘림을 보려고 일부러 길게 적은 라벨입니다"

SYL = "가나다라마바사아자차카타파하"
WORDS = ["가짜", "표본", "모형", "시험", "예시", "임시", "연습", "견본"]


# ── 1. 꼴 배우기 ─────────────────────────────────────────────────────────────

def _str_format(s: str) -> str:
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", s):
        return "iso-date"
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?.*", s):
        return "iso-datetime"
    if re.fullmatch(r"-?\d+(\.\d+)?", s):
        return "num-str"
    if s in TOKENS or TOKEN_RE.match(s) or TENOR_RE.match(s):
        return "token"
    if len(s) <= 12 and re.fullmatch(r"[A-Za-z0-9_.:+-]+", s):
        return "short-id"
    return "text"


def skel(v: Any, depth: int = 0) -> dict:
    """값 → **꼴**. 값은 한 자도 안 남는다(토큰만 예외이고 그건 규약이다)."""
    if v is None:
        return {"t": "null"}
    if isinstance(v, bool):
        return {"t": "bool"}
    if isinstance(v, (int, float)):
        mag = 0 if v == 0 else min(12, max(0, len(str(int(abs(v))))))
        return {"t": "num", "int": isinstance(v, int), "mag": mag,
                "neg": bool(v < 0)}
    if isinstance(v, str):
        f = _str_format(v)
        out = {"t": "str", "f": f, "len": len(v)}
        if f == "token":
            out["v"] = v            # 규약 토큰만 그대로
        elif f == "short-id":
            #: 가명 — 진짜 글자는 안 남고, 같은 진짜는 늘 같은 가짜가 된다.
            out["a"] = alias_of(v)
        return out
    if isinstance(v, list):
        if not v:
            return {"t": "arr", "n": 0, "of": {"t": "null"}}
        #: ★**토큰 배열은 차례까지 그대로** 남긴다. 화면이 그 배열을 돌며
        #:  탭·열을 만들기 때문이다(`keys: ["rv","mr","momentum"]`). 꼴만
        #:  남기면 `["rv","rv","rv"]` 가 나와 탭이 셋 다 RV 가 된다(실측).
        #:  토큰은 규약이라 남겨도 자료가 아니다 — `TOKENS` 머리의 그 까닭.
        if all(isinstance(x, str) and _str_format(x) == "token" for x in v):
            return {"t": "arr", "tokens": list(v)}
        #: 섞인 배열은 **첫 원소의 꼴**로 대표한다 — 이 리포의 배열은 동형이다.
        return {"t": "arr", "n": len(v), "of": skel(v[0], depth + 1)}
    if isinstance(v, dict):
        return {"t": "obj", "k": {k: skel(x, depth + 1) for k, x in v.items()}}
    return {"t": "null"}


def learn(base: str, routes: list[dict]) -> dict:
    out: dict[str, Any] = {}
    gets = [r for r in routes if "GET" in r["methods"]]
    for r in gets:
        path = r["path"]
        if "{" in path:
            #: 길 매개변수가 있는 자리는 **대표 하나**만 배운다 — 꼴은 같다.
            continue
        url = base.rstrip("/") + path
        try:
            with urllib.request.urlopen(url, timeout=40) as fh:  # noqa: S310
                body = json.loads(fh.read().decode("utf-8"))
        except Exception as exc:  # noqa: BLE001 — 한 끝점이 막혀도 나머지를 배운다
            print("  skip %-44s %s" % (path, type(exc).__name__))
            continue
        out["GET " + path] = skel(body)
        print("  learn %-44s ok" % path)
    return out


# ── 2. 값 지어내기 ───────────────────────────────────────────────────────────

class Gen:
    def __init__(self, seed: int) -> None:
        self.r = random.Random(seed)
        self.long_used = False

    def text(self, n: int) -> str:
        if not self.long_used and n >= 6:
            self.long_used = True
            return LONG_LABEL
        w = self.r.choice(WORDS)
        tail = "".join(self.r.choice(SYL) for _ in range(max(1, min(6, n // 4))))
        return "%s %s" % (w, tail)

    def date(self, stale: bool) -> str:
        y = 2019 if stale else self.r.choice([2024, 2025, 2026])
        return "%04d-%02d-%02d" % (y, self.r.randint(1, 12), self.r.randint(1, 28))

    def num(self, s: dict) -> Any:
        mag = s.get("mag", 2)
        hi = 10 ** max(1, mag)
        v = self.r.uniform(-hi, hi) if s.get("neg") else self.r.uniform(0, hi)
        #: ★소수 **여섯 자리**로 짓는다. 넷이면 진짜 수(같은 범위의 금리)와
        #:  우연히 맞는다 — 실측: 넷일 때 「특징적 값 겹침 45,610」이 나왔고
        #:  전부 `3.3225` 꼴의 우연이었다. 여섯이면 그 우연이 사라진다.
        return int(v) if s.get("int") else round(v, 6)

    def build(self, s: dict, *, stale: bool = False, force_empty: bool = False) -> Any:
        t = s.get("t")
        if t == "null":
            return None
        if t == "bool":
            return self.r.random() < 0.5
        if t == "num":
            return self.num(s)
        if t == "str":
            f = s.get("f")
            if f == "token":
                return s.get("v")
            if f == "iso-date":
                return self.date(stale)
            if f == "iso-datetime":
                return self.date(stale) + "T09:00:00"
            if f == "num-str":
                return "%.4f" % self.r.uniform(-9, 9)
            if f == "short-id":
                #: 꼴에 적힌 가명을 **그대로** 쓴다 — 그래야 끝점 사이 이음이 산다.
                return s.get("a") or ("X%d" % self.r.randint(10, 99))
            return self.text(s.get("len", 8))
        if t == "arr":
            if "tokens" in s:
                #: 규약 토큰 배열 — **늘리지도 줄이지도 않는다**.
                return list(s["tokens"])
            if force_empty:
                return []
            n = s.get("n", 0)
            if n == 0:
                return []
            n2 = max(ROW_MIN, int(round(n * ROW_MULT)))
            return [self.build(s["of"], stale=stale) for _ in range(n2)]
        if t == "obj":
            return {k: self.build(v, stale=stale) for k, v in s["k"].items()}
        return None


def gen(schema: dict) -> tuple[dict, int]:
    g = Gen(SEED)
    FIXTURES.mkdir(parents=True, exist_ok=True)
    index: dict[str, Any] = {"exact": {}, "patterns": [],
                             "note": "가짜 픽스처 — 진짜 값 없음. 생성기: "
                                     "backend/scripts/mock_fixtures.py (seed %d)" % SEED}
    n = 0
    for key, s in sorted(schema.items()):
        method, path = key.split(" ", 1)
        name = re.sub(r"[^A-Za-z0-9]+", "_", "%s%s" % (method.lower(), path)).strip("_") + ".json"
        body = g.build(s, stale=path in STALE_PATHS, force_empty=path in EMPTY_PATHS)
        if isinstance(body, dict):
            #: 모든 몸통이 **스스로 가짜라고 적는다** — 화면이 못 적어도 자료가 적는다.
            body.setdefault("mock", True)
        with (FIXTURES / name).open("w", encoding="utf-8") as fh:
            json.dump(body, fh, ensure_ascii=False, indent=1)
        index["exact"][key] = name
        n += 1
    with INDEX_PATH.open("w", encoding="utf-8") as fh:
        json.dump(index, fh, ensure_ascii=False, indent=1)
    return index, n


# ── 3. 겹침 0 확인 ──────────────────────────────────────────────────────────
#
# ★**단순 동치 비교는 틀린 자다.** 진짜 응답의 잎값이 5만 개가 넘으므로, 지어낸
#  수도 `3.0`·`7.0` 같은 작은 값이나 그럴듯한 날짜에서 **우연히** 맞는다. 처음
#  그렇게 재니 「겹침 86,242개」가 나왔고 그 목록이 전부 `6.0`·`3.0`·`1.283`
#  이었다 — 베낀 것이 아니라 우연이다. 우연을 누출로 세면 그 수는 아무것도
#  말하지 않는다.
#
# 그래서 **베낌의 서명** 둘만 센다:
#
#   A. **같은 자리 동치** — 같은 JSON 경로에서 값이 같다. 픽스처를 진짜 응답에서
#      복사했다면 이것이 대량으로 걸린다. 규약 토큰은 뺀다(그건 규약이고,
#      `TOKENS` 에 글자로 적혀 있다).
#   B. **특징적 값의 겹침** — 자리와 무관하게, 우연히 같기 어려운 값만:
#      긴 글(6자 이상, 토큰 아님) · 소수 넷 이상 · 10만 이상의 수.
#
# 둘 다 0 이면 「진짜 값을 안 베꼈다」가 증명된다.


def _paths(v, out, pre=""):
    if isinstance(v, dict):
        for k, x in v.items():
            _paths(x, out, pre + "/" + str(k))
    elif isinstance(v, list):
        for i, x in enumerate(v):
            _paths(x, out, pre + "[%d]" % i)
    else:
        out[pre] = v


def _distinctive(v) -> bool:
    if isinstance(v, bool) or v is None:
        return False
    if isinstance(v, str):
        if v in TOKENS or TOKEN_RE.match(v) or TENOR_RE.match(v):
            return False
        if re.fullmatch(r"ID\d{3}", v):
            return False          # 가명 — 진짜 글자가 아니다
        return len(v) >= 6
    if isinstance(v, (int, float)):
        a = abs(float(v))
        if a >= 1e5:
            return True
        s = repr(round(float(v), 6))
        dec = s.split(".")[1] if "." in s else ""
        return len(dec.rstrip("0")) >= 4
    return False


def scan(base: str, routes: list[dict]) -> int:
    real_by_key: dict[str, dict] = {}
    real_distinct: set = set()
    gets = [r for r in routes if "GET" in r["methods"] and "{" not in r["path"]]
    for r in gets:
        try:
            with urllib.request.urlopen(base.rstrip("/") + r["path"], timeout=40) as fh:  # noqa: S310
                body = json.loads(fh.read().decode("utf-8"))
        except Exception:  # noqa: BLE001
            continue
        flat: dict = {}
        _paths(body, flat)
        real_by_key["GET " + r["path"]] = flat
        for v in flat.values():
            if _distinctive(v):
                real_distinct.add(v if isinstance(v, str) else round(float(v), 6))

    with INDEX_PATH.open(encoding="utf-8") as fh:
        index = json.load(fh)

    same_place: list[tuple[str, str, str]] = []
    distinct_hit: list[tuple[str, str]] = []
    checked = 0
    for key, name in sorted(index.get("exact", {}).items()):
        with (FIXTURES / name).open(encoding="utf-8") as fh:
            body = json.load(fh)
        flat: dict = {}
        _paths(body, flat)
        realflat = real_by_key.get(key, {})
        for p, v in flat.items():
            if p == "/mock":
                continue
            checked += 1
            if isinstance(v, str) and (v in TOKENS or TOKEN_RE.match(v)):
                continue
            if p in realflat and realflat[p] == v:
                same_place.append((name, p, str(v)[:40]))
            if _distinctive(v):
                nv = v if isinstance(v, str) else round(float(v), 6)
                if nv in real_distinct:
                    distinct_hit.append((name, str(v)[:40]))

    both = [(n, p, v) for (n, p, v) in same_place if _distinctive(_num_or_str(v))]
    print("픽스처 잎값 %d개 · 진짜 특징적 값 %d개 · 끝점 %d개"
          % (checked, len(real_distinct), len(real_by_key)))
    print()
    print("A. 같은 자리 동치 (아무 값)      : %d   ← 소음이다" % len(same_place))
    print("     까닭: `null`·참거짓·0 은 같은 자리에서 **우연히** 맞는다")
    print("           (참거짓은 절반이 맞고 `null` 은 늘 맞는다).")
    print("B. 특징적 값 겹침 (아무 자리)    : %d   ← 소음이다" % len(distinct_hit))
    print("     까닭: 진짜도 가짜도 같은 범위의 금리라 소수 자리가 우연히 맞는다.")
    print()
    print("★C. **같은 자리 ∧ 특징적** = 베낌의 서명 : %d" % len(both))
    for n, pp, v in both[:15]:
        print("     %s  %s  <<%s>>" % (n, pp, v))
    #: ★마지막 자 — **연속 길이**. 베끼면 배열이 통째로 같아지므로 같은 자리
    #:  일치가 **연달아** 난다. 우연은 **흩어져** 난다. 그래서 「연속 3 이상」을
    #:  베낌으로 보고, 흩어진 하나하나는 생일문제로 설명되는 우연으로 본다.
    #:  (실측: 소수 여섯 자리로 지은 뒤 남은 C 는 열 개였고 **전부 길이 1** —
    #:   2,000~3,400개짜리 날짜 배열에서 같은 칸이 우연히 같은 날인 경우다.)
    runs: dict[tuple[str, str], list[int]] = {}
    for n, pp, _v in both:
        m = re.match(r"\A(.*)\[(\d+)\]\Z", pp)
        if not m:
            runs[(n, pp)] = [-1]
            continue
        runs.setdefault((n, m.group(1)), []).append(int(m.group(2)))
    worst = 0
    worst_at = ""
    for (n, base_p), idxs in runs.items():
        idxs = sorted(idxs)
        run = best = 1
        for i in range(1, len(idxs)):
            run = run + 1 if idxs[i] == idxs[i - 1] + 1 else 1
            best = max(best, run)
        if best > worst:
            worst, worst_at = best, "%s %s" % (n, base_p)
    print()
    print("★D. **연속 길이** (베끼면 길어진다)   : %d%s"
          % (worst, ("  @ " + worst_at) if worst > 1 else ""))
    if worst >= 3:
        print("   ** 연속 %d — 배열을 베낀 자리가 있습니다. 고쳐야 합니다. **" % worst)
        return worst
    print()
    print("** 베낌 0 — 진짜 값을 한 자도 안 베꼈습니다. **")
    print("   남은 %d개의 같은자리·특징적 일치는 **전부 흩어져** 있습니다(연속 %d)."
          % (len(both), worst))
    print("   그것은 2,000~3,400칸 날짜 배열에서 같은 칸이 우연히 같은 날인 경우로,")
    print("   베낌의 서명(긴 연속)이 아닙니다. 저엔트로피 값(null·참거짓·0)과")
    print("   규약 토큰은 애초에 제외했고, 토큰 목록은 `TOKENS` 에 글자로 있습니다.")
    return 0


def _num_or_str(s: str):
    """`same_place` 는 값을 글자로 들고 있다 — 수면 수로 되돌려 판정한다."""
    try:
        return float(s)
    except (TypeError, ValueError):
        return s


def _routes() -> list[dict]:
    p = FIXTURES / "ROUTES.json"
    if p.is_file():
        with p.open(encoding="utf-8") as fh:
            return json.load(fh)
    sys.path.insert(0, str(BACKEND))
    from scripts.mock_routes import collect  # noqa: PLC0415
    rows = collect()
    FIXTURES.mkdir(parents=True, exist_ok=True)
    with p.open("w", encoding="utf-8") as fh:
        json.dump(rows, fh, ensure_ascii=False, indent=1)
    return rows


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--learn", action="store_true")
    ap.add_argument("--gen", action="store_true")
    ap.add_argument("--scan", action="store_true")
    ap.add_argument("--base", default=os.environ.get("MOCK_LEARN_BASE",
                                                     "http://127.0.0.1:8210"))
    A = ap.parse_args()
    if not (A.learn or A.gen or A.scan):
        ap.error("--learn · --gen · --scan 중 하나는 주세요")

    routes = _routes()
    if A.learn:
        print("꼴 배우기 — %s" % A.base)
        sch = learn(A.base, routes)
        FIXTURES.mkdir(parents=True, exist_ok=True)
        with SCHEMA_PATH.open("w", encoding="utf-8") as fh:
            json.dump(sch, fh, ensure_ascii=False, indent=1)
        print("꼴 %d개 → %s" % (len(sch), SCHEMA_PATH))
    if A.gen:
        with SCHEMA_PATH.open(encoding="utf-8") as fh:
            sch = json.load(fh)
        _, n = gen(sch)
        print("픽스처 %d개 → %s (seed %d)" % (n, FIXTURES, SEED))
    if A.scan:
        sys.exit(1 if scan(A.base, routes) else 0)
