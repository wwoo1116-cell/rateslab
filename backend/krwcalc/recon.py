"""대조 등록부 — **「같은 양을 두 곳에서 계산한다」는 사실을 기계가 알게 한다.**

`CALC_MODULE_DESIGN.md` 5.1 결정③ · 5.3 · T8.

## 왜

설계가 이 과제의 주제로 꼽은 문장이 있다 —

    «Two modules in one package disagreed on the sign of the same quantity
      and nothing ever compared them.»

`macrosynergy-kb` 에서 `returns.py` 의 롤다운이 **부호가 반대**였고
(동결 우상향 커브에서 −0.9575% ↔ 참값 +1.9151%), 같은 패키지의 `carry.py` 는
내내 맞았다. 둘을 **아무도 비교하지 않았다**.

중복 자체는 죄가 아니다. 죄는 **중복이 있다는 사실이 어디에도 안 적혀 있는 것**이다.
그래서 등록부는 「코드를 합쳐라」가 아니라 **「둘이 있다는 것을 적고, 대조를 붙여라」**다.

## 두 칸을 가른다 — 재는 것과 «아직 못 재는 것»

| | 무엇 | 규율 |
|---|---|---|
| `SAME_QUANTITY` | 지금 이 리포에서 **돌릴 수 있는** 대조 | 대조가 안 붙은 항목이 하나라도 있으면 **FAIL**(T8) |
| `KNOWN_ELSEWHERE` | 다른 레포·보관고에 있다고 **조사로 확인한** 구현 수 | 세어만 둔다. 수가 줄면 FAIL — 목록이 조용히 쪼그라들지 않게 |

둘을 섞지 않는 까닭은 하나다 — **못 재는 것을 등록하면 등록부가 거짓이 된다.**
「알고 있다」와 「재고 있다」는 다른 상태이고, 이 코퍼스는 그 둘을 섞어서
여러 번 틀렸다.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable


@dataclass(frozen=True)
class Comparison:
    """같은 양을 재는 두 구현과, **둘을 실제로 맞춰 보는 함수**."""

    quantity: str
    impl_a: str
    impl_b: str
    rel_tol: float
    #: 두 구현을 돌려 `(a, b)` 를 돌려준다. `None` 이면 **T8 이 FAIL** 한다.
    compare: Callable[[], tuple[float, float]] | None = None
    why_tol: str = ""


#: `mrseries` 가 **싣는** 자릿수. 대조는 「발표되는 수」끼리 해야 한다.
#:
#: ★ 첫 실행이 24.5 ↔ 24.5 를 «갈렸다»고 보고했다 — 가중 합(`-1·a + 1·b`)과
#:   뺄셈(`b - a`)이 부동소수 결합 순서가 달라 1e-14 쯤 어긋난다. 그 차이는
#:   화면에 서지 않는다(`mrseries` 가 4자리로 반올림해 싣는다). **소비자가 보는
#:   수로 비교하지 않으면 등록부가 거짓 경보를 쌓고, 쌓이면 아무도 안 본다.**
MRSERIES_DP = 4


def _leg_weights_vs_mrseries_spread() -> tuple[float, float]:
    """스프레드 bp — `krwcalc.signal` ↔ `mrseries.py:409` 의 인라인 산술."""
    from .signal import combine_bp

    a, bb = 3.1420, 3.3870  # 짧은, 긴 (%)
    return round(combine_bp([a, bb]), MRSERIES_DP), round((bb - a) * 100.0, MRSERIES_DP)


def _leg_weights_vs_mrseries_fly() -> tuple[float, float]:
    """플라이 bp — `krwcalc.signal` ↔ `mrseries.py:412`."""
    from .signal import combine_bp

    a, mid, c = 3.1420, 3.2680, 3.3870  # 짧은 윙, 벨리, 긴 윙 (%)
    return (
        round(combine_bp([a, mid, c]), MRSERIES_DP),
        round((2 * mid - a - c) * 100.0, MRSERIES_DP),
    )


def _krd_sum_vs_parallel() -> tuple[float, float]:
    """총 DV01 — 버킷 합 ↔ 평행 PVBP. 설계 2.1 이 **2.03배**로 갈렸던 그 쌍."""
    from .risk import krd_quality

    par = [(t, 0.0330) for t in (0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 3.0, 4.0, 5.0, 7.0, 10.0, 15.0)]
    q = krd_quality(
        par,
        notional_won=100_000_000_000,
        fixed_rate_dec=0.0330,
        direction=1,
        t_maturity=9.5,
        t_next_payment=0.25,
        float_rate_dec=0.0330,
    )
    return q.sum_buckets, q.parallel


#: 지금 **돌릴 수 있는** 대조. 늘리는 것이 이 레인의 일이다.
SAME_QUANTITY: list[Comparison] = [
    Comparison(
        quantity="스프레드 bp",
        impl_a="krwcalc/signal.py::combine_bp",
        impl_b="app/mrseries.py:409 (인라인)",
        rel_tol=0.0,
        compare=_leg_weights_vs_mrseries_spread,
        why_tol=(
            "같은 식이라 **발표 자릿수에서 정확히** 같아야 한다. 허용오차를 두면 "
            "식이 갈려도 통과한다 — 대신 비교를 `mrseries` 가 싣는 4자리에서 한다."
        ),
    ),
    Comparison(
        quantity="플라이 bp",
        impl_a="krwcalc/signal.py::combine_bp",
        impl_b="app/mrseries.py:412 (인라인)",
        rel_tol=0.0,
        compare=_leg_weights_vs_mrseries_fly,
        why_tol="위와 같다.",
    ),
    Comparison(
        quantity="총 DV01",
        impl_a="compute_irs_krd_map 버킷 합",
        impl_b="compute_irs_pvbp 평행",
        rel_tol=0.005,
        compare=_krd_sum_vs_parallel,
        why_tol=(
            "재부트스트랩 비선형성 몫 0.5%. 실측 1.0005~1.0007 이고 결함 판본은 "
            "2.03 이라 이 문턱이 둘을 또렷이 가른다."
        ),
    ),
]

#: 다른 레포·보관고에 있다고 **조사로 확인한** 구현 수(설계 1.4).
#: 여기 수가 줄면 FAIL — 「중복이 있다」는 사실이 조용히 사라지지 않게 한다.
KNOWN_ELSEWHERE: dict[str, int] = {
    "캐리": 21,
    "롤다운": 17,
    "DV01": 15,
    "영업일·결제일 달력": 13,
}


@dataclass
class ReconReport:
    passed: list[str] = field(default_factory=list)
    failed: list[str] = field(default_factory=list)
    unchecked: list[str] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return not self.failed and not self.unchecked


def run_all() -> ReconReport:
    """등록된 대조를 전부 돌린다. **대조가 안 붙은 항목은 `unchecked`** 로 센다."""
    rep = ReconReport()
    for c in SAME_QUANTITY:
        if c.compare is None:
            rep.unchecked.append(f"{c.quantity}: {c.impl_a} ↔ {c.impl_b}")
            continue
        a, b = c.compare()
        scale = max(abs(a), abs(b), 1e-12)
        if abs(a - b) / scale <= c.rel_tol:
            rep.passed.append(f"{c.quantity} ({a:.6g} ↔ {b:.6g})")
        else:
            rep.failed.append(
                f"{c.quantity}: {c.impl_a}={a:.6g} ↔ {c.impl_b}={b:.6g} "
                f"(상대차 {abs(a - b) / scale:.3%} > 허용 {c.rel_tol:.3%}). {c.why_tol}"
            )
    return rep
