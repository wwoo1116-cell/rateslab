# -*- coding: utf-8 -*-
"""Part A — 대사 패스를 미뤄도 **수가 한 원도 안 달라진다** (2026-12-03).

깃발 `SAURON_FAST_BACKTEST` 이 하는 일은 「대사를 언제 재는가」 하나다. 그래서 이
파일이 재는 것은 성능이 아니라 **동일성**이다:

    ①  깃발 켠 응답 == 깃발 끈 응답            (대사가 재는 칸을 뺀 전부 · ≤1e-9)
    ②  밀린 대사 == 종전 응답의 `recon`         (표 한 칸까지)
    ③  `rate_parallel`·`rate_slope` 는 밀린 응답이 **그대로** 낸다
    ④  깃발 끈 응답에는 `reconDeferred` 가 **없다**(되돌림이 참인가)
    ⑤  열쇠에 커브 asof 가 **있는가** — 심은 결함이 여기서 빨개진다

## ★왜 「대사가 재는 칸을 뺀 전부」인가

`lines[].rate_parallel`·`rate_slope` 는 **대사 패스가 재는 수**다(테너별 KRD 가
거기 있다 — `main._p1_attach_rate_split`). 대사를 미루면 그 둘은 그 순간 **아직 안
잰 수**이고, 이 리포의 공란 정책대로 **`null`** 이다 — 0 이 아니다. 그래서 둘은
「같아야 하는 칸」이 아니라 **「밀린 응답이 되돌려 주어야 하는 칸」**이고, ②③이
그것을 잰다.

## 왜 깃발을 환경변수로 켜고 끄나

`main.demo_on()` 가 매 요청마다 `os.environ` 을 읽으므로 앱을 다시 안 띄우고
한 프로세스에서 두 상태를 다 잴 수 있다. 앱을 두 번 띄우면 SQL 을 두 번 읽고,
그 사이에 종가가 들어오면 **두 상태가 다른 자료를 보게 된다** — 그러면 이 파일이
재는 「같은가」가 거짓말이 된다.
"""

from __future__ import annotations

import datetime as dt
import os

import pytest

TOL = 1e-9

#: (이름, 포지션 문자열의 머리 — 진입일은 창이 붙인다)
LEGS = [
    ("single-3Y", "3Y,1,1e10"),
    ("single-10Y", "10Y,-1,1e10"),
    ("single-6M", "6M,1,1e10"),
    ("single-9M", "9M,-1,1e10"),
    ("single-1.5Y", "1.5Y,1,1e10"),
    ("two-3s10s", "3Y-10Y,1,1e10"),
    ("two-1.5Y-3Y", "1.5Y-3Y,-1,1e10"),
]

#: 창 넷 — 영업일이 아니라 달력일로 뒤로 잡는다(엔진이 영업일로 붙인다).
WINDOWS = {"1M": 31, "6M": 183, "2Y": 730, "5Y": 1826}


def _sql_reachable() -> bool:
    try:
        from app import creditmatrix

        creditmatrix.load()
        return True
    except Exception:
        return False


pytestmark = pytest.mark.skipif(not _sql_reachable(), reason="SQL 에 닿지 않습니다")


@pytest.fixture(scope="module")
def main_mod():
    from app import main

    return main


@pytest.fixture(scope="module")
def client():
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as c:
        yield c


def _books(main_mod):
    """재는 북 전부 — 다리 일곱 × 창 넷."""
    asof = main_mod._dataset.asof
    for name, head in LEGS:
        for wname, days in WINDOWS.items():
            entry = asof - dt.timedelta(days=days)
            yield f"{name}@{wname}", f"{head},{entry.isoformat()}"


def _same(a, b, path=""):
    """깊은 비교 — 실수는 ≤1e-9, 나머지는 같아야 한다. 어긋난 자리를 **전부** 모은다."""
    out = []
    if isinstance(a, dict) and isinstance(b, dict):
        for k in sorted(set(a) | set(b)):
            if k not in a or k not in b:
                out.append("{}.{}: 한쪽에만 있다".format(path, k))
            else:
                out += _same(a[k], b[k], "{}.{}".format(path, k))
    elif isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            out.append("{}: 길이 {} != {}".format(path, len(a), len(b)))
        else:
            for i, (x, y) in enumerate(zip(a, b)):
                out += _same(x, y, "{}[{}]".format(path, i))
    elif isinstance(a, bool) or isinstance(b, bool):
        if a is not b:
            out.append("{}: {!r} != {!r}".format(path, a, b))
    elif isinstance(a, (int, float)) and isinstance(b, (int, float)):
        if abs(float(a) - float(b)) > TOL:
            out.append("{}: {!r} != {!r} (차 {:.3e})".format(
                path, a, b, abs(float(a) - float(b))))
    elif a != b:
        out.append("{}: {!r} != {!r}".format(path, a, b))
    return out


def _strip(body):
    """대사가 재는 칸을 걷어 낸 사본 — ① 이 비교하는 것."""
    out = {k: v for k, v in body.items() if k not in ("recon", "reconDeferred")}
    out["lines"] = [
        {k: v for k, v in ln.items() if k not in ("rate_parallel", "rate_slope")}
        for ln in (body.get("lines") or [])
    ]
    return out


def _split_of(body):
    return {ln.get("id"): (ln.get("rate_parallel"), ln.get("rate_slope"))
            for ln in (body.get("lines") or [])}


@pytest.fixture(scope="module")
def pairs(client, main_mod):
    """북마다 (깃발 끈 응답, 깃발 켠 응답, 밀린 대사). **한 번만** 잰다 — 북 28개에
    대사 패스가 두 번씩 도므로 재사용하지 않으면 시험이 몇 분을 먹는다."""
    got = {}
    for label, q in _books(main_mod):
        url = "/api/backtest?positions=" + q
        os.environ.pop(main_mod.DEMO_FLAG, None)
        slow = client.get(url)
        os.environ[main_mod.DEMO_FLAG] = "1"
        fast = client.get(url)
        rec = client.get("/api/backtest/recon?positions=" + q)
        os.environ.pop(main_mod.DEMO_FLAG, None)
        got[label] = (slow, fast, rec)
    return got


def test_every_book_answers_in_both_states(pairs):
    for label, (slow, fast, rec) in pairs.items():
        assert slow.status_code == 200, "{} 깃발 끔: {}".format(label, slow.text[:200])
        assert fast.status_code == 200, "{} 깃발 켬: {}".format(label, fast.text[:200])
        assert rec.status_code == 200, "{} 대사: {}".format(label, rec.text[:200])


def test_1_backtest_body_is_identical_apart_from_the_recon_fields(pairs):
    """①  깃발이 바꾼 것은 **언제 재는가** 하나다 — 수는 한 원도 안 달라진다."""
    bad = []
    for label, (slow, fast, _rec) in pairs.items():
        bad += [label + d for d in _same(_strip(slow.json()), _strip(fast.json()))]
    assert not bad, "깃발 켜고 끈 응답이 갈렸다:\n" + "\n".join(bad[:40])


def test_2_deferred_recon_equals_the_recon_that_used_to_ride_along(pairs):
    """②  밀린 대사 == 종전 응답의 `recon`. 표 한 칸까지."""
    bad = []
    for label, (slow, _fast, rec) in pairs.items():
        bad += [label + d for d in _same(slow.json().get("recon"),
                                         rec.json().get("recon"), ".recon")]
    assert not bad, "밀린 대사가 종전 대사와 갈렸다:\n" + "\n".join(bad[:40])


def test_3_the_split_comes_back_on_the_deferred_response(pairs):
    """③  `rate_parallel`·`rate_slope` 를 밀린 응답이 **그대로** 되돌려 준다.

    그리고 깃발 켠 첫 응답에서는 그 둘이 **`null`** 이다 — 0 이 아니다. 0 을 적으면
    받는 쪽이 「평행 성분이 0 이었다」로 읽고, 그것은 없는 주장이다.
    """
    bad = []
    for label, (slow, fast, rec) in pairs.items():
        bad += [label + d for d in _same(_split_of(slow.json()),
                                         _split_of(rec.json()), ".split")]
        for ln in fast.json().get("lines") or []:
            if ln.get("rate_parallel") is not None or ln.get("rate_slope") is not None:
                bad.append("{}.lines[{}]: 안 잰 칸에 수가 적혀 있다".format(
                    label, ln.get("id")))
    assert not bad, "분해가 밀린 응답에서 안 돌아왔다:\n" + "\n".join(bad[:40])


def test_4_flag_off_is_todays_behaviour(pairs):
    """④  되돌림이 참인가 — 깃발을 끄면 `recon` 이 타고 오고 `reconDeferred` 는 없다."""
    for label, (slow, fast, _rec) in pairs.items():
        s, f = slow.json(), fast.json()
        assert "recon" in s, "{}: 깃발 끈 응답에 대사가 없다".format(label)
        assert "reconDeferred" not in s, "{}: 끈 상태에 새 키가 샜다".format(label)
        assert f.get("reconDeferred") is True, "{}: 켠 상태가 사실을 안 적었다".format(label)
        assert "recon" not in f, "{}: 켠 상태가 빈 대사를 지어냈다".format(label)


# ── ⑤ 심은 결함 — 열쇠에 커브 asof ─────────────────────────────────────────
#
# 이 둘이 **심은 결함(열쇠에서 커브 asof 를 뺀 판)에서 빨개진다.** 캐시의 위험은
# 느린 것이 아니라 **틀린 것을 빠르게 내는 것**이고, 그중 이 리포가 실제로 밟은
# 모양이 「워터마크가 다리 하나만 안다」였다(`main._mr_cache_key` 의 그 문단).


class _Curve:
    """`_dataset` 대신 세우는 쪽지 — 열쇠가 읽는 두 칸만 있다.

    `Dataset.asof` 는 `dates[-1]` 을 내는 **읽기 전용 프로퍼티**라 그 자리에 어제를
    적을 수가 없다. 자료를 하루 깍아 다시 읽는 길도 있지만, 재는 것이 「열쇠가 커브를
    보는가」 하나이므로 열쇠가 실제로 읽는 칸만 세운다.
    """

    def __init__(self, asof, data_key):
        self.asof = asof
        self.data_key = data_key


def test_5a_cache_key_moves_with_the_curve_asof(main_mod):
    parsed = main_mod._parse_positions("3Y,1,1e10,2024-12-02")
    spec = main_mod._funding_spec("base", 10.0)
    real = main_mod._dataset
    try:
        main_mod._dataset = _Curve(real.asof, real.data_key)
        k1 = main_mod._recon_cache_key(parsed, spec)
        main_mod._dataset = _Curve(real.asof - dt.timedelta(days=1), real.data_key)
        k2 = main_mod._recon_cache_key(parsed, spec)
    finally:
        main_mod._dataset = real
    assert k1 != k2, "커브 asof 가 움직였는데 열쇠가 그대로다 — 어제 표가 오늘로 나온다"


def test_5b_route_re_measures_when_the_curve_moves(client, main_mod):
    """라우트까지 타서 잰다 — 열쇠만 맞고 배관이 틀린 경우를 걸러야 한다.

    엔진은 **가짜로 바꾼다**: 재는 것이 캐시의 분기이고, 커브를 뒤로 돌린 자료로
    진짜 엔진을 돌리면 이 시험이 자료 사정으로 빨개진다(재려던 것과 다른 이유).
    """
    seen = []

    def fake_book(parsed, spec, with_recon=True):
        seen.append(main_mod._dataset.asof.isoformat())
        return {
            "recon": {"swap": {"asof": main_mod._dataset.asof.isoformat()},
                      "bond": None, "futures": None},
            "lines": [{"id": "3Y", "rate_parallel": 1.0, "rate_slope": 2.0}],
        }

    real_book = main_mod._book_result
    real_ds = main_mod._dataset
    main_mod._book_result = fake_book
    main_mod._backtest_recon_cache.clear()
    os.environ[main_mod.DEMO_FLAG] = "1"
    try:
        q = "/api/backtest/recon?positions=3Y,1,1e10,2024-12-02"
        a = client.get(q).json()
        assert client.get(q).json() == a, "같은 북·같은 커브인데 두 번 쟀다(캐시가 안 듣는다)"
        assert len(seen) == 1
        main_mod._dataset = _Curve(real_ds.asof - dt.timedelta(days=1),
                                   real_ds.data_key)
        b = client.get(q).json()
    finally:
        main_mod._dataset = real_ds
        main_mod._book_result = real_book
        main_mod._backtest_recon_cache.clear()
        os.environ.pop(main_mod.DEMO_FLAG, None)
    assert len(seen) == 2, "커브가 움직였는데 캐시가 옛 표를 다시 냈다"
    assert a["recon"]["swap"]["asof"] != b["recon"]["swap"]["asof"]


def test_5c_the_result_cache_also_moves_with_the_curve(client, main_mod):
    """본 패스의 캐시도 **같은 열쇠**다 — 커브가 움직이면 다시 잰다.

    대사 캐시만 커브를 보고 본 패스 캐시가 안 보면, 어제 커브의 손익이 오늘 답으로
    나간다 — 대사를 고친 것이 무의미해지는 자리다. 열쇠 함수가 하나라서 구조적으로
    같지만, **그 사실을 잰다**(한쪽이 제 열쇠를 따로 만드는 날 여기가 빨개진다).
    """
    seen = []

    def fake_book(parsed, spec, with_recon=True):
        seen.append(main_mod._dataset.asof.isoformat())
        return {"lines": [], "pnl": 0.0, "stamp": main_mod._dataset.asof.isoformat()}

    real_book = main_mod._book_result
    real_ds = main_mod._dataset
    main_mod._book_result = fake_book
    main_mod._backtest_cache.clear()
    os.environ[main_mod.DEMO_FLAG] = "1"
    try:
        q = "/api/backtest?positions=3Y,1,1e10,2024-12-02"
        a = client.get(q).json()
        assert client.get(q).json() == a, "같은 북·같은 커브인데 두 번 쟀다"
        assert len(seen) == 1, "캐시가 안 듣는다"
        main_mod._dataset = _Curve(real_ds.asof - dt.timedelta(days=1),
                                   real_ds.data_key)
        b = client.get(q).json()
    finally:
        main_mod._dataset = real_ds
        main_mod._book_result = real_book
        main_mod._backtest_cache.clear()
        os.environ.pop(main_mod.DEMO_FLAG, None)
    assert len(seen) == 2, "커브가 움직였는데 캐시가 어제 손익을 다시 냈다"
    assert a["stamp"] != b["stamp"]
