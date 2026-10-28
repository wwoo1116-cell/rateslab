"""위험 — **두 철학을 둘 다 내보내고, 차이를 재게 한다.**

`CALC_MODULE_DESIGN.md` 5.3. 여기서 새로 계산하는 것은 **품질 지표 하나뿐**이고
나머지는 동결 엔진에 위임한다(결정① — 코드를 옮기지 않는다).

## 이 모듈이 존재하는 까닭

버킷 KRD 의 합과 평행 PVBP 는 **같은 양을 두 길로 잰 것**이다. 파티션이면 둘이
같고, 아니면 안 같다. 그 「안 같음」이 2026-08 에 생산에서 터졌다 — RP 판본이
6Y/8Y/9Y 노드가 없는 12노드 와이어 커브에서 이웃 노드를 복제해 같은 범프를 두
버킷에 합산했고, 일별 대사표가 **매일 유령 손익**을 실었다(대표 북 +1.88M/일,
미설명분 310%). 비율로는 **2.03배**.

그래서 규칙 하나를 둔다 — **`ratio` 를 안 보고 `Σ버킷` 을 쓰지 않는다.**
`krd_buckets_won` 은 품질과 **같이** 돌려주고, 품질만 따로 보고 싶으면
`krd_quality` 를 부른다.
"""

from __future__ import annotations

from dataclasses import dataclass

from irs_pricer.engine.quant_engine import (
    KRD_NAMES,
    KRD_TENORS,
    _inject_short_anchors,
    compute_irs_krd_map,
    compute_irs_pvbp,
)

from .units import check_par_curve, dec_to_pct

#: 파티션이면 비율이 1 이다. 실측 1.0005~1.0007(재부트스트랩 비선형성 몫).
#: 결함 판본은 1.2371~2.0287 이라 이 문턱은 둘을 또렷이 가른다.
RATIO_TOLERANCE = 0.005


@dataclass(frozen=True)
class KrdQuality:
    """「Σ버킷을 믿어도 되는가」에 대한 답.

    `ok` 가 False 면 **이 북의 총 DV01 보고를 쓰지 않는다.** 숫자가 그럴듯해
    보이는 것이 이 결함의 성질이다 — 2배는 「조금 틀림」이 아니라 「두 번 셈」이다.
    """

    sum_buckets: float
    parallel: float
    ratio: float
    ghost_buckets: tuple[str, ...]
    missing_labels: tuple[str, ...]

    @property
    def ok(self) -> bool:
        return abs(self.ratio - 1.0) < RATIO_TOLERANCE and not self.ghost_buckets

    def why(self) -> str:
        if self.ok:
            return "파티션 — Σ버킷 = 평행 PVBP"
        parts = [f"Σ버킷/평행 = {self.ratio:.4f}"]
        if self.ghost_buckets:
            parts.append(
                "커브에 없는 라벨에 값이 섰다: " + ", ".join(self.ghost_buckets)
            )
        if self.missing_labels:
            parts.append("커브가 안 덮는 라벨: " + ", ".join(self.missing_labels))
        return " · ".join(parts)


def krd_label_coverage(
    par_dec: list[tuple[float, float]], *, float_rate_dec: float
) -> tuple[str, ...]:
    """par 노드가 KRD 라벨 15개를 1:1 로 덮는지 — **안 덮는 라벨**을 돌려준다.

    덮지 않으면 유령 버킷 위험 구간이다. 설계 7장이 「이것이 2.1 결함의 생산
    노출을 결정하는 유일한 미지수」라고 적은 바로 그 질문이고, 그래서 값이
    아니라 **함수**로 둔다 — 날마다 물을 수 있게.

    ★ **앵커를 주입한 뒤**의 커브를 본다. 엔진이 `_inject_short_anchors` 로
      1D·3M 노드를 넣고 나서 부트스트랩하므로, 날 입력만 보면 1D 가 늘
      「안 덮음」으로 나온다 — 엔진이 쓰지도 않는 커브를 재는 셈이다
      (첫 판이 그랬다, 2026-10-27).
    """
    check_par_curve(par_dec)
    have = [t for t, _ in _inject_short_anchors(list(par_dec), float_rate_dec)]
    missing = [
        name
        for name, t_key in zip(KRD_NAMES, KRD_TENORS)
        if not any(abs(t - t_key) < 1e-9 for t in have)
    ]
    return tuple(missing)


def krd_quality(
    par_dec: list[tuple[float, float]],
    *,
    notional_won: float,
    fixed_rate_dec: float,
    direction: int,
    t_maturity: float,
    t_next_payment: float,
    float_rate_dec: float,
    sector: str = "IRS",
) -> KrdQuality:
    """Σ버킷과 평행 PVBP 를 **같이** 재고 비율을 돌려준다.

    인자 이름에 단위를 적는다(5.3 규칙). 퍼센트 경계는 엔진 쪽이고, 변환은
    `units` 를 거쳐 **이 자리에서만** 한다(D3).
    """
    check_par_curve(par_dec)
    kw = dict(
        par_rates=par_dec,
        notional=notional_won,
        fixed_rate_pct=dec_to_pct(fixed_rate_dec),
        direction=direction,
        t_maturity=t_maturity,
        t_next_payment=t_next_payment,
        current_float_rate_pct=dec_to_pct(float_rate_dec),
        sector=sector,
    )
    buckets = compute_irs_krd_map(**kw)
    parallel = compute_irs_pvbp(**kw)
    total = sum(buckets.values())

    missing = krd_label_coverage(par_dec, float_rate_dec=float_rate_dec)
    #: 커브가 안 덮는 라벨인데 값이 선 버킷 = 이웃 노드를 복제한 자리.
    ghosts = tuple(n for n in missing if abs(buckets.get(n, 0.0)) > 0.0)

    return KrdQuality(
        sum_buckets=total,
        parallel=parallel,
        ratio=total / parallel if parallel else float("nan"),
        ghost_buckets=ghosts,
        missing_labels=missing,
    )
