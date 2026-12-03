# -*- coding: utf-8 -*-
"""Flow 개정판이 새로 내는 수 넷 — **독립 재계산과 맞댄다** [2026-12-03].

깃발 `SAURON_DEMO_2026_12_03` 의 Flow 면이 화면에 새로 세우는 수는 넷이다:

    ① 행렬 칸의 **백분위**        `cash_matrix().rows[].pct`
    ② 주체 줄의 **52주 범위**      `sub[].d20Range`
    ③ 그림의 **20일 누적**         `series.cum20`
    ④ 음영의 **극단 깃발**         `series.extreme`

## 왜 「독립 재계산」인가

`flow.py` 의 함수를 불러 그 함수의 결과와 맞대면 **같은 코드를 두 번 부른 것**
이고, 틀린 식이 있으면 둘이 같이 틀린다. 그래서 이 파일은 넷 다 **여기서 다시**
짠다 — 되도록 다른 모양으로(굴림 합을 `sum(slice)` 로, 백분위를 `sorted` 로).
수가 같으면 식이 맞은 것이고, 다르면 어느 쪽이 틀렸는지 두 식을 맞대 찾는다.

원천은 **의사난수**다: 지금 픽스처(`test_flow.py::_data`)는 봉마다 부호를
뒤집는 ±100,000 한 가지라 백분위가 두 값(0·100)으로만 떨어져서, 그 위에서는
「중간 순위」도 「창이 겹친다」도 드러나지 않는다.
"""

from __future__ import annotations

import random

import pytest

from app import flow


CUT = flow.CUM_WINDOW
#: 창이 차고(252) 거기에 1Y 구간(252)까지 얹히는 길이. `window_pct` 가 `MIN_OBS`
#: 를 요구하므로 짧으면 전부 `None` 이 되어 **아무것도 안 재고 초록**이 된다.
N = 700


def _series(seed: int) -> list[int]:
    """봉마다 다른 값 — 동점도 좀 섞는다(0 이 여러 번 나오게)."""
    rnd = random.Random(seed)
    return [rnd.choice([0, 0]) if i % 17 == 0 else rnd.randint(-900, 900)
            for i in range(N)]


def _dates() -> list[str]:
    """영업일 비슷한 오름차순 축. 날짜의 뜻은 이 파일에서 안 쓴다."""
    out: list[str] = []
    y, m, d = 2021, 1, 1
    for _ in range(N):
        out.append(f"{y:04d}-{m:02d}-{d:02d}")
        d += 1
        if d > 28:
            d, m = 1, m + 1
        if m > 12:
            m, y = 1, y + 1
    return out


# ── ③ 20일 누적 ─────────────────────────────────────────────────────────────

class Test20일누적:
    """`rolling_sum` — 창이 안 찬 앞머리는 `None`, 나머지는 **슬라이스 합**."""

    def test_슬라이스_합과_같다(self):
        vals = _series(1)
        got = flow.rolling_sum(vals, CUT)
        assert len(got) == N
        for i in range(N):
            want = None if i < CUT - 1 else sum(vals[i - CUT + 1:i + 1])
            assert got[i] == want, i

    def test_앞머리가_0_이_아니라_None_이다(self):
        """0 으로 채우면 선이 **지어낸 값**에서 시작한다(`moving_average` 와 같은 규율)."""
        got = flow.rolling_sum([5] * 30, CUT)
        assert got[:CUT - 1] == [None] * (CUT - 1)
        assert got[CUT - 1] == 5 * CUT

    def test_평균_곱_20_과_같다(self):
        """화면이 `ma20 × 20` 으로 곱해도 같은 수가 나오는지 — **그래서 서버가 낸다**.

        둘이 같다는 것이 「화면이 곱해도 된다」는 뜻은 아니다. 반올림이
        `moving_average` 에서 소수 한 자리로 깎이므로, 곱하면 조금씩 어긋난다 —
        그 어긋남의 크기를 여기 적어 둔다(창 × 0.05).
        """
        vals = _series(2)
        cum = flow.rolling_sum(vals, CUT)
        ma = flow.moving_average(vals, CUT)
        for c, a in zip(cum, ma):
            if c is None or a is None:
                assert c is None and a is None
                continue
            assert abs(c - a * CUT) <= CUT * 0.05


# ── ① 행렬 칸의 백분위 ──────────────────────────────────────────────────────

def _pct_independent(vals: list[int], span: int) -> float | None:
    """`window_pct` 를 **다른 모양으로** 다시 짠 것.

    굴림 합을 슬라이스로 세고, 백분위를 `sorted` 위의 중간 순위로 센다.
    """
    n = len(vals)
    if span <= 0 or span >= n:
        return None
    run = [sum(vals[i - span + 1:i + 1]) for i in range(span - 1, n)]
    today = run[-1]
    #: ★**전 구간**이다 — 직전 252개로 자르면 네 칸 중 하나가 천장·바닥에
    #: 붙는다(실측은 `flow.window_pct` 머리의 그 표).
    hist = run[:-1]
    if len(hist) < flow.MIN_OBS:
        return None
    srt = sorted(hist)
    below = sum(1 for v in srt if v < today)
    ties = sum(1 for v in srt if v == today)
    return round(100.0 * (below + 0.5 * ties) / len(srt), 1)


class Test칸의백분위:
    @pytest.mark.parametrize("seed", [11, 12, 13])
    @pytest.mark.parametrize("span", [63, 252])
    def test_독립_재계산과_같다(self, seed: int, span: int):
        vals = _series(seed)
        assert flow.window_pct(vals, span) == _pct_independent(vals, span)

    def test_전구간이면_None_이다(self):
        """비교할 창이 **하나뿐**이라 백분위라는 개념이 없다."""
        vals = _series(14)
        assert flow.window_pct(vals, None) is None
        assert flow.window_pct(vals, N) is None
        assert flow.window_pct(vals, N + 50) is None

    def test_표본이_모자라면_None_이다(self):
        assert flow.window_pct(_series(15)[:200], 252) is None
        #: 창은 서는데 비교할 창이 `MIN_OBS` 미만인 자리 — 자르는 쪽이 아니라
        #: 「못 잰다」로 떨어진다.
        assert flow.window_pct(_series(15)[:300], 252) is None

    def test_창을_직전_252개로_자르지_않는다(self):
        """★자르면 네 칸 중 하나가 천장·바닥에 붙는다(머리 §실측).

        여기서는 그 설계가 **되돌아오지 않았나**를 잰다: 전 구간 판과 252개 판이
        **다른 수**여야 한다(같으면 자르는 코드가 돌아온 것이거나 표본이 짧아
        이 시험이 아무것도 안 재는 것이다).
        """
        vals = _series(16)
        span = 252
        run = [sum(vals[i - span + 1:i + 1]) for i in range(span - 1, len(vals))]

        def mid_rank(hist, today):
            below = sum(1 for v in hist if v < today)
            ties = sum(1 for v in hist if v == today)
            return round(100.0 * (below + 0.5 * ties) / len(hist), 1)

        full = mid_rank(run[:-1], run[-1])
        cut = mid_rank(run[:-1][-flow.WINDOW:], run[-1])
        assert len(run[:-1]) > flow.WINDOW, '표본이 짧아 이 시험이 아무것도 안 재요'
        assert flow.window_pct(vals, span) == full
        assert full != cut

    def test_0_과_100_에_갇힌다(self):
        """늘 더 사는 계열이면 오늘이 꼭대기, 늘 줄면 바닥."""
        up = [i for i in range(N)]
        assert flow.window_pct(up, 63) == 100.0
        assert flow.window_pct([-i for i in range(N)], 63) == 0.0


class Test행렬칸_세개:
    """★**실제 보드의 칸 셋**을 독립 재계산과 맞댄다 — 요구의 그 검사.

    위 `Test칸의백분위` 는 함수를 잰다. 이쪽은 **보드가 그 함수를 제대로
    먹이는지**를 잰다 — 칸의 계열이 그 (만기물 × 주체)의 계열인지, PD·구간이
    섞이지 않는지. 둘이 다른 실패를 잡는다(함수가 맞아도 배선이 틀릴 수 있다).
    """

    @staticmethod
    def _data() -> flow.FlowData:
        dates = _dates()
        buckets: dict[str, tuple[list[str], dict[str, list[int]]]] = {}
        for ti, t in enumerate(flow.CASH_TENORS):
            if t in ("ALL", flow.LONG_FOLD_KEY):
                continue
            buckets[t] = (dates, {c: _series(100 + ti * 20 + ci)
                                  for ci, (c, _l) in enumerate(flow.CASH_COLS)})
        buckets[flow.CASH_OTHER] = (dates, {c: [0] * len(dates) for c, _ in flow.CASH_COLS})
        buckets["ALL"] = (dates, flow.sum_cash_buckets(buckets, dates))
        buckets[flow.LONG_FOLD_KEY] = (dates, flow.sum_cash_buckets(
            {k: buckets[k] for k in flow.LONG_FOLD_KEYS}, dates))
        return flow.FlowData(fut={}, cash=buckets, watermark=("demo", 1))

    #: 셋을 **일부러 다른 꼴로** 고른다 — 보통 줄 · 초장기(접히는 줄) · 물가.
    CELLS = [("3Y", "insurance"), ("30Y", "bank"), ("물가", "foreigner")]

    @pytest.mark.parametrize("tenor,col", CELLS)
    def test_칸_백분위가_그_칸의_계열에서_난다(self, tenor: str, col: str):
        d = self._data()
        flow.set_data(d)
        try:
            m = flow.cash_matrix(d, span=252)
        finally:
            flow.set_data(None)
        row = next(r for r in m["rows"] if r["key"] == tenor)
        want = _pct_independent(d.cash[tenor][1][col], 252)
        assert row["pct"][col] == want
        #: 칸의 **수**도 같은 계열의 그 구간 합이다 — 색과 수가 같은 데서 난다.
        assert row["cols"][col] == sum(d.cash[tenor][1][col][-252:])

    def test_합계_줄은_합한_계열에서_난다(self):
        d = self._data()
        flow.set_data(d)
        try:
            m = flow.cash_matrix(d, span=252)
        finally:
            flow.set_data(None)
        #: 합계 줄의 계열 = 만기물 바구니들의 합. `ALL` 은 `기타` 까지 들지만
        #: 여기 픽스처의 `기타` 는 0 이라 같은 수다.
        col = "insurance"
        want = _pct_independent(d.cash["ALL"][1][col], 252)
        assert m["total"]["pct"][col] == want

    def test_접은_줄은_세_줄의_합에서_난다(self):
        """★세 줄의 백분위를 **평균하지 않는다** — 그러면 어느 줄도 말하지 않은 수다."""
        d = self._data()
        flow.set_data(d)
        try:
            m = flow.cash_matrix(d, span=252)
        finally:
            flow.set_data(None)
        col = "insurance"
        want = _pct_independent(d.cash[flow.LONG_FOLD_KEY][1][col], 252)
        assert m["fold"]["pct"][col] == want
        three = [next(r for r in m["rows"] if r["key"] == k)["pct"][col]
                 for k in flow.LONG_FOLD_KEYS]
        assert m["fold"]["pct"][col] != pytest.approx(sum(three) / 3, abs=1e-9)


# ── ② 52주 범위 ─────────────────────────────────────────────────────────────

class Test52주범위:
    def test_독립_재계산과_같다(self):
        vals = _series(21)
        cum = flow.rolling_sum(vals, CUT)
        got = flow.range_of(cum)
        tail = [v for v in cum[-flow.WINDOW:] if v is not None]
        assert got == {"now": tail[-1], "lo": min(tail), "hi": max(tail)}

    def test_자리를_안_낸다(self):
        """★`pct` 를 서버가 내면 **정본이 둘**이 된다 — 화면이 `rangePosition` 으로 뽑는다."""
        got = flow.range_of(flow.rolling_sum(_series(22), CUT))
        assert got is not None
        assert set(got) == {"now", "lo", "hi"}

    def test_창이_안_차면_None_이다(self):
        assert flow.range_of(flow.rolling_sum(_series(23)[:100], CUT)) is None

    def test_보드의_줄이_그_줄의_계열에서_난다(self):
        d = Test행렬칸_세개._data()
        row = flow._series_row("insurance", "보험", "국고채 현물",
                               d.cash["3Y"][0], d.cash["3Y"][1]["insurance"])
        want = flow.range_of(flow.rolling_sum(d.cash["3Y"][1]["insurance"], CUT))
        assert row["d20Range"] == want
        #: 「지금」은 그 줄의 20일 합과 같은 수여야 한다 — 표와 띠가 갈리지 않는다.
        assert row["d20Range"]["now"] == row["d20"]


# ── ④ 극단 깃발 ─────────────────────────────────────────────────────────────

class Test극단깃발:
    def test_독립_재계산과_같다(self):
        cum = flow.rolling_sum(_series(31), CUT)
        got = flow.extreme_flags(cum)
        for i, v in enumerate(cum):
            if v is None:
                assert got[i] == 0
                continue
            hist = [x for x in cum[max(0, i - flow.WINDOW):i] if x is not None]
            if len(hist) < flow.MIN_OBS:
                assert got[i] == 0, i
                continue
            srt = sorted(hist)
            below = sum(1 for x in srt if x < v)
            ties = sum(1 for x in srt if x == v)
            p = round(100.0 * (below + 0.5 * ties) / len(srt), 1)
            want = 1 if p >= 90 else -1 if p <= 10 else 0
            assert got[i] == want, (i, p)

    def test_깃발은_셋_중_하나다(self):
        got = flow.extreme_flags(flow.rolling_sum(_series(32), CUT))
        assert set(got) <= {-1, 0, 1}

    def test_창이_안_차면_음영이_없다(self):
        """못 재는 자리에 음영을 깔 수 없다 — 「극단이 아니다」와 **다른 말**이지만
        둘 다 음영이 없는 것이 맞다."""
        got = flow.extreme_flags(flow.rolling_sum(_series(33), CUT))
        assert got[:flow.MIN_OBS] == [0] * flow.MIN_OBS

    def test_단조_계열은_꼭대기만_상위다(self):
        cum = flow.rolling_sum([i for i in range(N)], CUT)
        got = flow.extreme_flags(cum)
        #: 늘 오르는 계열이면 창이 찬 뒤로는 **전부** 상위 10% 다.
        assert all(v == 1 for v in got[flow.MIN_OBS + CUT:])
        assert -1 not in got


# ── LONG 바구니 ─────────────────────────────────────────────────────────────

class Test20년이상바구니:
    """`LONG` = 20·30·50년 합. **`ALL` 에 두 번 들어가면 안 된다.**"""

    def test_세_바구니의_합이다(self):
        d = Test행렬칸_세개._data()
        lng = d.cash[flow.LONG_FOLD_KEY][1]
        for c, _l in flow.CASH_COLS:
            want = [sum(d.cash[k][1][c][i] for k in flow.LONG_FOLD_KEYS)
                    for i in range(N)]
            assert lng[c] == want

    def test_ALL_에_두_번_안_들어간다(self):
        """★`assemble_cash` 가 `ALL` 을 만든 **뒤에** `LONG` 을 넣는 까닭."""
        dates = _dates()[:40]
        rows = [(d, t, [1] * len(flow.CASH_COLS))
                for d in dates for t in ("20Y", "30Y", "50Y", "3Y")]
        out = flow.assemble_cash(rows)
        col = flow.CASH_COLS[0][0]
        #: 하루에 네 바구니가 1 씩 → `ALL` 은 4, `LONG` 은 3.
        assert out["ALL"][1][col][0] == 4
        assert out[flow.LONG_FOLD_KEY][1][col][0] == 3

    def test_고를_수_있는_만기물이다(self):
        assert flow.LONG_FOLD_KEY in flow.CASH_TENORS
        assert flow.CASH_TENOR_LABEL[flow.LONG_FOLD_KEY] == "20년 이상"

    def test_잔고도_세_만기물의_합이다(self):
        h = {"cols": {"foreigner": {"20Y": 10.0, "30Y": 20.0, "50Y": 5.0, "3Y": 100.0}},
             "asof": {"foreigner": "2026-12-01"}}
        cols, _asof, _note = flow.holdings_for(h, flow.LONG_FOLD_KEY)
        assert cols["foreigner"]["face"] == 35
