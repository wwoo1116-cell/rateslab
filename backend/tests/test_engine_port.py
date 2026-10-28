"""포팅된 커브 엔진의 **정합성**과 동작 시험.

## 2026-10-27 — 죽어 있던 가드를 되살렸다

종전 판은 동결 원본의 **절대경로**를 보고 `skipif(not FROZEN.exists())` 로
건너뛰었다. 그 경로는 실물을 가리키지 않았고(실물은 `09_archive/_archive/...`),
**치환 전 경로도 그 자리가 아니었다** — 즉 포트 규율을 지키는 유일한 기계
장치가 「경로가 깨지면 통과한 것처럼 보이는」 모양으로 꺼져 있었다.
(`CALC_MODULE_DESIGN.md` 2.2 / 6-1단계)

이제 **정본 검사는 리포 안에 체크인한 고정 체크섬**과 대조한다 — 외부 리포가
있든 없든 돌고, 경로치환에 면역이다. 동결 원본과의 대조는 보조로 남기되
**못 찾으면 FAIL** 한다(`tests/_frozen.py` 참조).

갱신 절차: 포팅 함수를 «의도적으로» 바꿨다면 아래 상수를 새 값으로 바꾸고
**왜 바꿨는지를 커밋 메시지에 적는다**. 상수를 말없이 고치는 것은 가드를
끄는 것과 같다.
"""

import ast
import datetime as dt
from pathlib import Path

import numpy as np
import pytest

from app import engine_port
from tests._frozen import OPT_OUT, digest, find_frozen, func_sources, opted_out
from app.curves import build_basis_curves, par_rates_at
from app.dataset import load_dataset
from app.derive import basis_dates
from app.forwards import (
    FWD_TENORS,
    KEY_FORWARDS,
    START_POINTS,
    forward_par_rate,
    forwards_payload,
    is_live_point,
)

DATA = Path(__file__).resolve().parents[2] / "data" / "irsdata.xlsx"

#: 포팅 12함수 본문의 sha256 — **동결 원본과 바이트 동일함을 확인한 값**
#: (2026-10-27 실측: `app/engine_port.py` 와 보관고 원본이 12/12 동일).
PORTED_DIGEST = "a676cd03921ee1c25f7fcaec898d0cb7f7573f6792b5d2f4e489c11ed2dcd95d"

PORTED_FUNCS = [
    "_inject_short_anchors",
    "_is_kr_business_day",
    "_next_business_day",
    "_prev_business_day",
    "next_kr_business_day",
    "_modfol_bd",
    "_subtract_months",
    "bootstrap_zero_curve",
    "df",
    "df_linear_rate",
    "zero_rate",
    "forward_rate_simple",
]


def _ours() -> dict[str, str]:
    return func_sources(Path(__file__).resolve().parents[1] / "app" / "engine_port.py")


def test_ported_bodies_match_pinned_digest():
    """정본 검사 — **경로에 기대지 않는다.** 늘 돈다."""
    ours = _ours()
    missing = [n for n in PORTED_FUNCS if n not in ours]
    assert not missing, f"포팅 함수가 사라졌다: {missing}"
    assert digest(ours, PORTED_FUNCS) == PORTED_DIGEST, (
        "포팅된 12함수의 본문이 고정 체크섬과 다르다. 의도한 변경이면 "
        "PORTED_DIGEST 를 갱신하고 까닭을 커밋에 적을 것."
    )


def test_frozen_source_still_matches():
    """보조 검사 — 동결 원본이 **우리 몰래 바뀌지 않았는지**.

    못 찾으면 SKIP 이 아니라 FAIL 이다. 「없어서 통과」가 이 가드를 오래
    꺼 놓은 그 모양이기 때문이다.
    """
    if opted_out():
        pytest.skip(f"{OPT_OUT}=1 — 사람이 명시적으로 끈 대조")
    frozen = find_frozen()
    assert frozen is not None, (
        "동결 원본을 못 찾았다. 보관고가 옮겨졌거나 이 체크아웃에 없다. "
        "이 파일에서 위로 올라가며 "
        "'09_archive/_archive/2026/Rates Portfolio/.../quant_engine.py' 를 찾는다. "
        f"보관고가 없는 체크아웃이면 {OPT_OUT}=1 로 **명시적으로** 끌 것."
    )
    theirs = func_sources(frozen)
    for name in PORTED_FUNCS:
        assert name in theirs, f"동결 원본에 {name} 이 없다 — 원본이 바뀌었다"
    assert digest(theirs, PORTED_FUNCS) == PORTED_DIGEST, (
        f"동결 원본({frozen})이 고정 체크섬과 다르다 — 원본이 바뀌었다."
    )


@pytest.fixture(scope="module")
def ds():
    return load_dataset(DATA)


@pytest.fixture(scope="module")
def curves(ds):
    return build_basis_curves(ds)


def test_bootstrap_shape_and_df_identity(ds, curves):
    zc = curves["now"]
    assert zc.shape[1] == 2
    assert zc.shape[0] == len(par_rates_at(ds, ds.asof))
    assert engine_port.df(0.0, zc) == 1.0
    # DFs decrease with maturity on an upward-sloping positive curve
    dfs = [engine_port.df(t, zc) for t in (0.5, 1, 2, 5, 10)]
    assert all(a > b for a, b in zip(dfs, dfs[1:]))


def test_spot_par_reprices_input_quotes(ds, curves):
    """Forward-par with s=0 at node maturities must recover the input par
    quotes — the bootstrap identity round-trip (tolerance: interpolation
    method differences between bootstrap-internal and df(), sub-0.5bp)."""
    zc = curves["now"]
    for tenor, t in [("1Y", 1.0), ("2Y", 2.0), ("3Y", 3.0), ("5Y", 5.0), ("10Y", 10.0)]:
        quoted = ds.latest(tenor)
        recon = forward_par_rate(zc, t, None) * 100
        assert abs(recon - quoted) < 0.005, f"{tenor}: {recon} vs {quoted}"


def test_live_marker_rule_matches_spec_example():
    # §7: "for 1YF: ON, 6M, 1Y, 2Y starts" (4Y start is not a live node,
    # 3Y/5Y starts have non-live ends)
    live_starts = [
        label for label, t in START_POINTS if is_live_point(t, 1.0)
    ]
    assert live_starts == ["ON", "6M", "1Y", "2Y"]


def test_payload_shape(ds, curves):
    p = forwards_payload(ds, curves)
    assert len(p["startPoints"]) == 21
    assert p["tenors"] == [label for label, _ in FWD_TENORS]
    assert len(p["keyForwards"]) == len(KEY_FORWARDS)
    for tenor in p["tenors"]:
        col = p["grid"][tenor]
        assert len(col) == 21
        for row in col:
            assert set(row["values"]) == {"now", "d1", "mtd", "ytd"}
            assert row["values"]["now"] is not None
    # Every 주요 forward must be a cell the grid actually renders. The label
    # is assembled from a START_POINTS label and an FWD_TENORS label, so a
    # key forward the owner names in years the grid only quotes in quarters
    # (or vice versa) would flag NOTHING and the 주요 block would come back
    # empty with no error anywhere. Names, then flags.
    named = {
        cell.get("keyForward") for col in p["grid"].values() for cell in col
    }
    assert named == {True, False}, "the keyForward flag never fires"
    flagged = {
        f"{cell['start']}x{tenor.replace('F', '')}"
        for tenor, col in p["grid"].items()
        for cell in col
        if cell.get("keyForward")
    }
    assert flagged == {label for label, _s, _t in KEY_FORWARDS}

    # integer-year start rows carry Y labels (matrix separator rule §8)
    labels = [s["label"] for s in p["startPoints"]]
    for y in ("2Y", "3Y", "4Y", "5Y"):
        assert y in labels


def test_forward_ladder_consistency(curves):
    """1Yx1Y must sit between spot 1Y and spot 2Y implied levels in a way
    consistent with DF ratios: annuity-weighted recon of the 2Y swap."""
    zc = curves["now"]
    r_2y = forward_par_rate(zc, 2.0, None)
    r_1y = forward_par_rate(zc, 1.0, None)
    f_1y1y = forward_par_rate(zc, 1.0, 1.0)
    # upward-sloping curve => forward above both spot legs' average
    assert f_1y1y > r_1y
    assert min(r_1y, f_1y1y) < r_2y < max(r_1y, f_1y1y)


def test_modfol_start_dates(ds, curves):
    p = forwards_payload(ds, curves)
    for sp in p["startPoints"]:
        d = dt.date.fromisoformat(sp["date"])
        assert engine_port._is_kr_business_day(d), sp
