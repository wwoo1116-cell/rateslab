"""롤다운 — **spec 이 규약을 강제한다. 기본값 없음.**

`CALC_MODULE_DESIGN.md` 5.3 / 3단계.

## 왜 spec 인가

롤다운은 **가까운 두 점의 차**라, 그 두 점을 어떻게 읽느냐가 통째로 신호에 실린다.
「작은 수의 30%」가 아니라 **그 수 자체**다. `app/carryroll.py` 머리가 실측을
싣고 있다 (asof 2026-10-15):

    IRC-2Y-10Y     제로커브 1.99bp  ↔  par 선형 2.65bp
    IRC-1Y-2Y            4.90bp  ↔        5.88bp
    IRF-2Y-5Y-10Y        0.59bp  ↔        1.23bp      2.08배

설계 §1.4 는 코퍼스 전체에 롤다운 구현이 **17벌**, 보간이 **6방식**이라고 센다.
그 17벌의 수치는 **각 모듈이 제 시점·제 커브에서 잰 것**이라 **비교가 안 된다** —
3단계의 일은 그것들을 **한 커브 위에 올리는 것**이고, 이 모듈이 그 자리다.

## 이 모듈이 하지 않는 것

**어느 spec 이 맞는지 고르지 않는다.** 그것은 기술 판정이 아니라 소비자마다
다른 규약이고(「조달을 빼나」가 이미 OWNER 결정으로 시장 관행과 다르게 가 있다),
이 모듈은 **나란히 놓고 차이를 보이는 것**까지만 한다.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Callable, Literal, Sequence

import numpy as np

from app.engine_port import bootstrap_zero_curve, df, df_linear_rate
from app.forwards import forward_par_rate

from .signal import combine_bp
from .units import check_par_curve_pct

Interp = Literal["zero_bootstrap", "zero_linrate", "zero_logdf", "par_linear"]


def _forward_par_pct(zc, t: float, df_fn) -> float:
    """`app/forwards.forward_par_rate` 와 **같은 식**, 할인함수만 바꾼 것.

    ★ 생산 코드를 고치지 않고 **규약을 비교하기 위한 거울**이다. 식이 갈리면
      비교가 무의미하므로 분기 연금 공식을 그대로 옮겨 적는다:

          R(T) = (DF(0) − DF(T)) / (0.25 · Σ_{i=1..4T} DF(0.25·i))
    """
    n = round(t * 4)
    annuity = 0.25 * sum(df_fn(0.25 * (i + 1), zc) for i in range(n))
    return (df_fn(0.0, zc) - df_fn(t, zc)) / annuity * 100.0


@dataclass(frozen=True)
class RollSpec:
    """롤다운의 규약. **기본값을 두지 않는다** — 안 보이는 선택이 신호를 바꾼다."""

    interp: Interp
    horizon_years: float
    divide_by_tenor_gap: bool = False

    def label(self) -> str:
        g = "/간격" if self.divide_by_tenor_gap else ""
        return f"{self.interp}(h={self.horizon_years:g}){g}"


def par_reader(
    nodes_pct: Sequence[tuple[float, float]], interp: Interp
) -> Callable[[float], float | None]:
    """[(연수, %)] → 임의 만기의 par 금리(%) 조회. **외삽은 안 한다.**

    두 길의 차이가 이 모듈의 주제다:

      `zero_bootstrap` — par → 부트스트랩 → `forward_par_rate`. `theta.py` ·
          `carryroll.py` 가 쓰는 길이고, 「계열의 값과 그 값의 롤이 같은 커브에서
          나와야 한다」는 규율이 여기 붙는다.
      `zero_linrate` — 같은 식을 `df_linear_rate`(제로금리 선형)로. **KRX
          청산제도 설명자료(2019) 의 규정**이고, 2026-10-27 부터 `zero_bootstrap`
          과 **같은 수**다(그날 `forwards.py` 가 이 보간으로 옮겼다).
      `zero_logdf` — 옛 생산 경로(log-linear-on-DF). **고침의 크기를 계속 재는
          눈금**으로만 남겨 둔다.
      `par_linear` — par 금리를 그냥 선형보간. 읽기 쉬우나 **롤에서는 다른 신호**다.

    ★ `zero_logdf` 와 나머지는 **노드에서 0.08bp 안으로 같다**. 갈리는 것은
      노드 «사이»이고 롤은 바로 그 사이를 읽는다 — 그래서 레벨은 같은데 롤이
      11~100% 달랐다. **레벨만 보는 점검으로는 절대 안 걸린다**(실측 2026-10-27).
    """
    #: 입력은 **퍼센트**다. 변환해서 소수 쪽만 검사하면 「소수를 퍼센트 자리에」
    #: 넣은 경우가 안 걸린다 — 그 경우가 설계 §2.3(a) 의 조용한 실패다.
    check_par_curve_pct(nodes_pct)
    ns = sorted(nodes_pct)
    lo, hi = ns[0][0], ns[-1][0]

    if interp == "zero_logdf":
        #: **옛 생산 경로**(log-linear-on-DF). 2026-10-27 에 `forwards.py` 가
        #: KRX 보간으로 옮겨 가면서 생산에서는 사라졌다. 여기 남겨 두는 까닭은
        #: 하나 — **그 고침이 얼마나 큰 변화였는지를 계속 재기 위해서**다.
        #: 수를 지우면 「원래 그랬던 것」이 되고, 그러면 되돌아가도 아무도 모른다.
        zc_ld = bootstrap_zero_curve([(t, v / 100.0) for t, v in ns])

        def read_ld(t: float) -> float | None:
            if t < lo - 1e-9 or t > hi + 1e-9:
                return None
            return _forward_par_pct(zc_ld, t, df)

        return read_ld

    if interp == "zero_linrate":
        #: KRX 청산제도 설명자료(2019) — 「일별 **무이표금리**는 3개월 노드 사이
        #: 단순 선형보간」. 엔진의 평가 경로(`compute_irs_npv`·`pvbp`·`krd_map`·
        #: `theta`)는 이미 이 보간(`df_linear_rate`)으로 **통일돼 있다**.
        #: 그런데 `app/forwards.forward_par_rate` 는 아직 `df()`(log-linear-DF)를
        #: 쓴다 — 롤·포워드 격자가 그 길을 지난다(실측 2026-10-27).
        zc_lr = bootstrap_zero_curve([(t, v / 100.0) for t, v in ns])

        def read_lr(t: float) -> float | None:
            if t < lo - 1e-9 or t > hi + 1e-9:
                return None
            return _forward_par_pct(zc_lr, t, df_linear_rate)

        return read_lr

    if interp == "par_linear":
        xs = np.array([t for t, _ in ns], dtype=float)
        ys = np.array([v for _, v in ns], dtype=float)

        def read_lin(t: float) -> float | None:
            if t < lo - 1e-9 or t > hi + 1e-9:
                return None
            return float(np.interp(t, xs, ys))

        return read_lin

    zc = bootstrap_zero_curve([(t, v / 100.0) for t, v in ns])

    def read_zc(t: float) -> float | None:
        if t < lo - 1e-9 or t > hi + 1e-9:
            return None
        return float(forward_par_rate(zc, t, None)) * 100.0

    return read_zc


def quote_bp(tenors: Sequence[float], read: Callable[[float], float | None]) -> float | None:
    """다리 만기(짧은 → 긴)에서 읽은 **호가 bp**.

    가중치는 `krwcalc.signal.LEG_WEIGHTS` 한 곳에서 온다 — `mrseries` 의 인라인
    산술과 같은 수인지는 등록부가 잰다.
    """
    vals = [read(t) for t in tenors]
    if any(v is None for v in vals):
        return None
    return combine_bp([float(v) for v in vals])  # type: ignore[arg-type]


def roll_bp(
    tenors: Sequence[float],
    nodes_pct: Sequence[tuple[float, float]],
    spec: RollSpec,
) -> float | None:
    """커브를 동결하고 `h` 만큼 나이 들었을 때 **호가가 가는 거리**(bp).

        롤 = 호가(T − h) − 호가(T)

    **부호를 외우지 않는다** — 우상향 커브에서도 계열마다 부호가 다르고, 그것은
    두 다리의 기울기 차가 정한다. 같은 식을 두 번 읽을 뿐이다.
    """
    read = par_reader(nodes_pct, spec.interp)
    now = quote_bp(tenors, read)
    aged = quote_bp([t - spec.horizon_years for t in tenors], read)
    if now is None or aged is None:
        return None
    out = aged - now
    if spec.divide_by_tenor_gap:
        gap = max(tenors) - min(tenors)
        if gap <= 0:
            return None
        out /= gap
    return out


def roll_spec_sensitivity(
    series: dict[str, Sequence[float]],
    nodes_pct: Sequence[tuple[float, float]],
    specs: Sequence[RollSpec],
) -> dict[str, dict[str, float | None]]:
    """같은 커브 위에서 여러 spec 으로 재서 **나란히** 돌려준다.

    설계 3단계가 요구하는 표가 이것이다. §2.7 의 인용 수치는 각 모듈이 제 시점에
    잰 것이라 비교가 안 된다 — **한 커브로 다시 재야** 비교가 된다.
    """
    return {
        name: {s.label(): roll_bp(tenors, nodes_pct, s) for s in specs}
        for name, tenors in series.items()
    }


def spread_of(table: dict[str, dict[str, float | None]]) -> dict[str, float | None]:
    """계열마다 **spec 사이 최대/최소 비**. 1 에서 멀수록 규약이 신호를 지배한다."""
    out: dict[str, float | None] = {}
    for name, row in table.items():
        vals = [v for v in row.values() if v is not None and v != 0]
        if len(vals) < 2:
            out[name] = None
            continue
        lo, hi = min(vals, key=abs), max(vals, key=abs)
        out[name] = hi / lo
    return out


# ── 캐리 ──────────────────────────────────────────────────────────────────

#: 분모 규약 — 설계 D7 이 「분모를 이름에 적는다」고 한 그 셋.
#:
#: `macrosynergy-kb` **한 패키지 안에서** `carry.py`(연율 pp)와
#: `returns.py`(/252)가 다른 척도를 쓰고 있었다. 이름에 안 적으면 두 수가
#: 같은 표에 나란히 서고, 그 표는 틀린다.
DayBasis = Literal["act365_cal", "bd252", "week52"]

#: 1년에 몇 「기간」인가. 분모의 정체는 이것뿐이다.
PERIODS_PER_YEAR: dict[DayBasis, float] = {
    "act365_cal": 365.0,   # 달력일
    "bd252": 252.0,        # 영업일
    "week52": 52.0,        # 주
}


@dataclass(frozen=True)
class CarrySpec:
    """캐리의 규약. **기본값 없음** — 분모도 조달도 보이게 적는다.

    ⚠ `funding` 축(`none`/`cd91`/`call_on`/`kofr`/`base_plus_10bp`)은 **이름만**
      들고 있고 여기서 값을 가져오지 않는다. 조달 금리는 DB 에서 오고
      (`app/funding.py`), 이 사본에서는 그 경로를 돌릴 수 없다. **못 재는 것을
      재는 척하지 않으려고** 분모 축만 계산한다 — 설계 §7 과 같은 규율.
    """

    funding: Literal["none", "cd91", "call_on", "kofr", "base_plus_10bp"]
    day_basis: DayBasis
    horizon_periods: float

    def label(self) -> str:
        return f"{self.day_basis}×{self.horizon_periods:g}기간"


def carry_from_annual_bp(annual_bp: float, spec: CarrySpec) -> float:
    """연 캐리(bp) → **호라이즌 캐리(bp)**. 분모가 전부다.

    같은 「한 기간」이라도 분모가 365 냐 252 냐 52 냐에 따라 **1.45배 · 7.0배**
    갈린다. 그 차이가 숫자에 이름이 없으면 보이지 않는다.
    """
    return annual_bp * spec.horizon_periods / PERIODS_PER_YEAR[spec.day_basis]


def carry_basis_sensitivity(annual_bp: float, horizon_periods: float = 1.0) -> dict[str, float]:
    """같은 연 캐리를 세 분모로 재서 나란히. **자료가 필요 없다** — 순수 규약이다."""
    return {
        b: carry_from_annual_bp(
            annual_bp, CarrySpec(funding="none", day_basis=b, horizon_periods=horizon_periods)
        )
        for b in PERIODS_PER_YEAR
    }
