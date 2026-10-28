"""엔진 계약 — **동결 편차 대장(T2)** 과 **KRD 파티션(T3)**.

`CALC_MODULE_DESIGN.md` 6장 1단계. 코드는 한 줄도 안 바꾸고 «대장과 성질»만
기계가 지키게 한다.

## 왜 대장인가

`irs_pricer/engine/quant_engine.py` 는 보관고의 동결 원본과 **일부러 다르다**.
그런데 리포 안의 문구는 「byte-identical to rates-simulator-main」이라고 적혀
있었다 — 문서가 코드보다 낡으면 **다음 사람이 문서를 믿고 되돌린다**. 그리고
되돌리는 순간 §2.1 의 KRD 이중계상이 돌아온다(대표 북 +1.88M/일 유령 손익).

그래서 「같아야 한다」가 아니라 **「이만큼만 달라야 한다」**를 가드로 둔다.
새 편차가 생기면 FAIL 하고, 사람이 **대장에 적으면서** 통과시킨다.

## T3 이 재는 성질

파티션이면 **Σ버킷 = 평행 PVBP** 다 — 각 par 노드가 정확히 한 번만 범프되므로.
RP 판본(버킷마다 「가장 가까운 노드」를 고름)은 6Y/8Y/9Y 노드가 없는 12노드
와이어 커브에서 같은 범프를 두 버킷에 합산해 **Σ/PVBP 가 2.03** 이 된다.

★ 비율로 잰다. 절대값은 커브에 따라 달라지지만 **비율은 성질**이라 커브와
무관하다 — 「같은 수를 다시 적는 시험」이 아니라 「성질을 묻는 시험」이 되라고.
"""

from __future__ import annotations

import pytest

import numpy as np

from irs_pricer.engine.quant_engine import (
    KRD_TENORS,
    bootstrap_zero_curve,
    build_bumped_curves,
    compute_irs_krd_map,
    compute_irs_pvbp,
)
from tests._frozen import OPT_OUT, digest, find_frozen, func_sources, opted_out

ENGINE_REL = "irs_pricer/engine/quant_engine.py"

#: ── T2 동결 편차 대장 ──────────────────────────────────────────────────────
#: 동결 원본에 **없는** 함수(추가) + 동결 원본과 **내용이 다른** 함수(갈림).
#: 2026-10-27 실측 — 함수 **37(우리) ↔ 36(동결)**, 중첩·메서드까지 전수.
#: 설계 6장 T2 는 갈림에 `simulate_irs_path_fm` 을 넣어 「3 갈림」이라 적었는데
#: **지금은 안 갈려 있다**(바이트 동일). 같은 문서 1.1 의 「갈리는 함수 2개」와
#: 내 실측이 일치하므로 대장은 2 로 둔다 — 문서가 아니라 **잰 것**을 적는다.
ADDED = ["_krd_bucket_nodes"]
DRIFTED = ["build_bumped_curves", "compute_irs_krd_map"]

#: 왜 달라도 되는가 — 대장은 목록이 아니라 **근거**다.
WHY = (
    "KRD 버킷 파티션 수리 [OWNER 2026-08-11]. 동결 원본은 버킷마다 "
    "'가장 가까운 노드'를 골라 범프해, 6Y/8Y/9Y 노드가 없는 12노드 와이어 "
    "커브에서 같은 범프 커브가 두 버킷으로 합산됐다(이중 계상). 파티션이면 "
    "Σ버킷 = 평행 PVBP 가 성립한다."
)

#: 편차 세 함수 본문의 sha256. **대장에 적힌 것조차 말없이 바뀌지 않게** 한다.
DEVIATION_DIGEST = "766c933b7bb70b58a6f64b38fa881445b0b610c4eaffff1159831b0f0f3064b9"


def _engine_sources():
    from pathlib import Path

    return func_sources(Path(__file__).resolve().parents[1] / ENGINE_REL)


# ── T2 ────────────────────────────────────────────────────────────────────


def test_deviation_ledger_digest():
    """대장에 적힌 세 함수가 **그 내용 그대로**인지. 경로에 안 기댄다."""
    src = _engine_sources()
    names = ADDED + DRIFTED
    missing = [n for n in names if n not in src]
    assert not missing, f"대장의 함수가 사라졌다: {missing}"
    assert digest(src, names) == DEVIATION_DIGEST, (
        "동결 편차 세 함수의 본문이 대장과 다르다. 의도한 변경이면 "
        "DEVIATION_DIGEST 를 갱신하고 WHY 를 고칠 것. "
        f"대장의 근거: {WHY}"
    )


#: 전수 범위를 **세어서** 못 박는다. 처음엔 top-level 25함수만 보고 있었고,
#: 설계가 적은 37 과 안 맞는 것을 보고 중첩·메서드가 가드 밖인 것을 알았다.
FUNC_COUNT_OURS = 37
FUNC_COUNT_FROZEN = 36


def test_ledger_scope_covers_every_function():
    """가드가 **몇 개를 보고 있는지** 세어 둔다.

    범위가 조용히 좁아지면(top-level 만 본다거나) 이 수가 떨어지고, 그때
    대장은 「편차 없음」을 계속 초록으로 보고한다 — 가드가 꺼지는 가장 흔한 모양이다.
    """
    assert len(_engine_sources()) == FUNC_COUNT_OURS
    assert any("." in n for n in _engine_sources()), "중첩·메서드를 못 보고 있다"


def test_deviation_from_frozen_is_exactly_the_ledger():
    """동결 원본과의 차이가 **대장과 정확히 같은지**.

    새 편차가 생기면 여기서 FAIL 한다 — 「조용히 벌어지는 포크」를 막는 자리다.
    """
    if opted_out():
        pytest.skip(f"{OPT_OUT}=1 — 사람이 명시적으로 끈 대조")
    frozen = find_frozen()
    assert frozen is not None, (
        f"동결 원본을 못 찾았다. 보관고가 없는 체크아웃이면 {OPT_OUT}=1 로 "
        "**명시적으로** 끌 것 — 없어서 통과하는 것을 금지한다."
    )
    ours, theirs = _engine_sources(), func_sources(frozen)
    assert (len(ours), len(theirs)) == (FUNC_COUNT_OURS, FUNC_COUNT_FROZEN), (
        f"함수 수가 달라졌다: 우리 {len(ours)} / 동결 {len(theirs)}"
    )

    added = sorted(set(ours) - set(theirs))
    removed = sorted(set(theirs) - set(ours))
    drifted = sorted(n for n in set(ours) & set(theirs) if ours[n] != theirs[n])

    assert added == sorted(ADDED), f"추가된 함수가 대장과 다르다: {added}"
    assert removed == [], f"동결 원본에만 있는 함수가 생겼다(삭제): {removed}"
    assert drifted == sorted(DRIFTED), f"내용이 갈린 함수가 대장과 다르다: {drifted}"


# ── T3 ────────────────────────────────────────────────────────────────────

#: 표준 12노드 와이어 커브 — **6Y/8Y/9Y 가 없다.** 결함이 드러나는 바로 그 모양.
WIRE_12 = [0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 3.0, 4.0, 5.0, 7.0, 10.0, 15.0]


def _krd_and_pvbp(t_maturity: float, flat_rate: float = 0.0330):
    par = [(t, flat_rate) for t in WIRE_12]
    kw = dict(
        par_rates=par,
        notional=100_000_000_000,
        fixed_rate_pct=flat_rate * 100,
        direction=1,
        t_maturity=t_maturity,
        t_next_payment=0.25,
        current_float_rate_pct=flat_rate * 100,
        sector="IRS",
    )
    return compute_irs_krd_map(**kw), compute_irs_pvbp(**kw)


@pytest.mark.parametrize("t_maturity", [6.5, 7.5, 8.5, 9.5])
def test_bucket_sum_equals_parallel_pvbp(t_maturity):
    """Σ버킷 = 평행 PVBP — 파티션의 **정의**다.

    허용오차 0.5% 는 재부트스트랩 비선형성 몫이다. 실측(2026-10-27)은
    1.0005~1.0007 이고, 결함 판본은 **2.03** 이라 이 문턱은 둘을 또렷이 가른다.
    «자릿수만 보고 부호를 안 보는 시험»이 되지 않도록 비율로 잰다.
    """
    krd, pvbp = _krd_and_pvbp(t_maturity)
    total = sum(krd.values())
    ratio = total / pvbp
    assert abs(ratio - 1.0) < 0.005, (
        f"만기 {t_maturity}Y: Σ버킷/PVBP = {ratio:.4f} (Σ={total:,.2f}, PVBP={pvbp:,.2f}). "
        "1 에서 멀어졌다면 KRD 버킷이 파티션이 아니다 — 같은 노드가 두 버킷에 "
        "합산되고 있고, 총 DV01 보고가 부풀려진다."
    )


def test_ghost_buckets_are_exactly_zero():
    """커브에 **없는** 노드의 버킷은 0 이어야 한다.

    6Y/8Y/9Y 는 12노드 와이어 커브에 없다. 결함 판본은 각각 5Y/7Y/10Y 노드를
    복제해 **북에 없는 6Y 리스크**를 일별 KRD 표에 세웠다.
    """
    krd, _ = _krd_and_pvbp(9.5)
    for name in ("6Y", "8Y", "9Y"):
        assert krd[name] == 0.0, (
            f"{name} 버킷이 {krd[name]:,.2f} 다 — 커브에 그 노드가 없는데 "
            "값이 섰다면 이웃 노드를 복제한 것이다(이중 계상)."
        )


def test_bumped_curves_bump_each_node_exactly_once():
    """**둘째 KRD 경로** — `build_bumped_curves` → `portfolio_krd_day`.

    ★ 이 시험은 **가드의 범위가 좁아서** 생겼다. 처음엔 `compute_irs_krd_map`
      하나만 쟀는데, 결함 판본(`build_bumped_curves`)을 심어 보니 **초록이었다**
      — 두 경로가 `_krd_bucket_nodes` 를 각자 부르고 있었고 한쪽만 보고 있었다.
      「범위가 좁은 가드는 고친 자리만 지킨다」가 이 코퍼스에서 네 번째다.

    재는 성질 둘:
      ① **소유 노드가 없는 버킷은 base 커브 그대로** — 그래야 차분이 정확히 0.
      ② **범프된 커브끼리 중복이 없다** — 두 버킷이 같은 노드를 범프하면
         같은 커브가 둘 나오고, 그것이 곧 이중 계상이다(설계 2.1 의 「중복쌍 4개」).
    """
    par = [(t, 0.0330) for t in WIRE_12]
    base = bootstrap_zero_curve(par)
    curves = build_bumped_curves(par)
    assert len(curves) == len(KRD_TENORS)

    same_as_base = [i for i, c in enumerate(curves) if np.array_equal(c, base)]
    bumped = [i for i in range(len(curves)) if i not in same_as_base]

    #  ① 커브에 없는 라벨(6Y=index 10, 8Y=12, 9Y=13)은 base 여야 한다
    labels = [f"{t:g}" for t in KRD_TENORS]
    for idx in (KRD_TENORS.index(6.0), KRD_TENORS.index(8.0), KRD_TENORS.index(9.0)):
        assert idx in same_as_base, (
            f"버킷 {labels[idx]}Y 가 범프된 커브를 받았다 — 커브에 그 노드가 "
            "없으므로 이웃 노드를 복제한 것이다(이중 계상)."
        )

    #  ② 범프된 커브끼리 같은 것이 있으면 두 버킷이 같은 노드를 밀었다는 뜻
    dupes = []
    for a in range(len(bumped)):
        for b in range(a + 1, len(bumped)):
            if np.array_equal(curves[bumped[a]], curves[bumped[b]]):
                dupes.append((labels[bumped[a]], labels[bumped[b]]))
    assert not dupes, (
        f"같은 범프 커브를 받은 버킷 쌍: {dupes}. 한 노드가 두 버킷에 "
        "합산되고 있다 — 총 DV01 이 부풀려진다."
    )


def test_krd_labels_and_tenors_line_up():
    """라벨과 테너가 1:1 인지 — 대장·파티션이 서는 바닥."""
    from irs_pricer.engine.quant_engine import KRD_NAMES

    assert len(KRD_NAMES) == len(KRD_TENORS)
    krd, _ = _krd_and_pvbp(9.5)
    assert sorted(krd) == sorted(KRD_NAMES)
