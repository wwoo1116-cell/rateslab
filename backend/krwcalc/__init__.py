"""krwcalc — 동결 엔진 위의 **계약 층**.

`CALC_MODULE_DESIGN.md` 5장. 여기서 새로 쓰는 것은 **경계와 품질 지표뿐**이고,
계산은 `irs_pricer.engine.quant_engine` 에 위임한다 — 코드를 옮기지 않는다
(결정① : 동결 제약이 세 군데에 박혀 있고, 옮겨서 얻는 것보다 깨뜨릴 것이 많다).

통합의 형태는 「코드를 하나로」가 아니라
**「이름과 단위를 하나로, 차이를 측정으로」**다.

지금 선 것 (2026-10-27, 2단계):
  · `units`   — 소수↔퍼센트 경계와 **거부**. 조용한 실패를 막는다.
  · `risk`    — `krd_quality` : Σ버킷 ↔ 평행 PVBP 를 같이 재고 비율을 준다.
  · `signal`  — 다리 가중치의 **유일한 자리** · `ddof` 를 숨기지 않는 z.
  · `recon`   — 대조 등록부. **대조 없는 등록은 FAIL**(T8).

아직 안 선 것: `curve` · `calendar` · `theta`. 설계 5.3 에 공개 API 가 적혀 있다.
다음 걸음은 **3단계 측정**(캐리 21·롤다운 17벌을 같은 커브 위에).
"""

from .units import (  # noqa: F401
    Annuity,
    Bp,
    Rate,
    UnitError,
    Won,
    bp_to_dec,
    check_par_curve,
    check_par_curve_pct,
    dec_to_bp,
    dec_to_pct,
    money_dv01_won,
    pct_to_dec,
)

__all__ = [
    "Annuity", "Bp", "Rate", "UnitError", "Won",
    "bp_to_dec", "check_par_curve", "check_par_curve_pct", "dec_to_bp", "dec_to_pct",
    "money_dv01_won", "pct_to_dec",
]

from .recon import SAME_QUANTITY, run_all  # noqa: E402,F401
from .signal import LEG_WEIGHTS, combine_bp, zscore  # noqa: E402,F401

__all__ += ["LEG_WEIGHTS", "SAME_QUANTITY", "combine_bp", "run_all", "zscore"]
