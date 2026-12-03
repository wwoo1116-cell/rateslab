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
    """`cell_pct` 를 **다른 모양으로** 다시 짠 것.

    굴림 합을 슬라이스로 세고, 백분위를 `sorted` 위의 중간 순위로 센다.

    ★**첫 거래일부터** 센다 — 바구니는 공통 날짜축 위에서 그 전까지 0 으로
    메워져 있고, 0 을 역사로 세면 분포가 0 더미가 된다(`cell_pct` 머리).
    """
    first = next((i for i, v in enumerate(vals) if v), len(vals))
    own = vals[first:]
    if len(own) < flow.MIN_PCT_BARS:
        return None
    n = len(own)
    if span <= 0 or span >= n:
        return None
    run = [sum(own[i - span + 1:i + 1]) for i in range(span - 1, n)]
    today = run[-1]
    #: ★**전 구간**이다 — 직전 252개로 자르면 네 칸 중 하나가 천장·바닥에
    #: 붙는다(실측은 `flow.cell_pct` 머리의 그 표).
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
        #: `cell_pct` 와 같은 출발선 — 첫 거래일부터다(그 머리의 그 규율).
        own = vals[next(i for i, v in enumerate(vals) if v):]
        run = [sum(own[i - span + 1:i + 1]) for i in range(span - 1, len(own))]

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
        assert row["pct"][col]["v"] == want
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
        assert m["total"]["pct"][col]["v"] == want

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
        assert m["fold"]["pct"][col]["v"] == want
        three = [next(r for r in m["rows"] if r["key"] == k)["pct"][col]["v"]
                 for k in flow.LONG_FOLD_KEYS]
        assert m["fold"]["pct"][col]["v"] != pytest.approx(sum(three) / 3, abs=1e-9)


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


# ── 전구간 백분위에 붙은 **조건 셋** [OWNER 2026-12-03] ─────────────────────

class Test전구간백분위의조건:
    """「전체 기간 대비」를 허락받으며 붙은 조건 셋이 **수로** 서 있나.

    ⓐ 바탕(`from`·`bars`)을 같이 낸다 — 칸마다 역사 길이가 다르다.
    ⓑ 0·100 은 진짜 기록이므로 `rank` 를 따로 낸다 — 화면이 글리프를 세울 수
       있어야 색 단독 전달을 면한다(WCAG 2.2 §1.4.1).
    ⓒ 제 역사가 `MIN_PCT_BARS` 미만이면 수 대신 「표본 부족」.
    """

    @staticmethod
    def _dates_for(n: int) -> list[str]:
        return _dates()[:n]

    def test_a_바탕이_같이_온다(self):
        vals = _series(41)
        got = flow.cell_pct(vals, _dates(), 252)
        assert set(got) == {"v", "from", "bars", "rank", "why"}
        assert got["v"] is not None and got["why"] is None
        #: 첫 거래일이 0 번째가 아니다(픽스처가 17봉마다 0 을 넣는다).
        first = next(i for i, v in enumerate(vals) if v)
        assert got["from"] == _dates()[first]
        assert got["bars"] == N - first

    def test_a_바탕은_그_칸의_역사다(self):
        """0 으로 메워진 앞머리는 역사가 아니다 — 늦게 선 바구니의 그 자리."""
        late = [0] * 300 + _series(42)[:400]
        got = flow.cell_pct(late, _dates()[:700], 252)
        #: 픽스처가 17봉마다 0 을 넣으므로 「처음 선 날」이 300 번째라는 보장이
        #: 없다 — 그 날을 **여기서 다시 찾아** 맞댄다(수를 손으로 적으면 픽스처가
        #: 바뀌는 날 이 시험이 거짓이 된다).
        first = next(i for i, v in enumerate(late) if v)
        assert first >= 300
        assert got["from"] == _dates()[first]
        assert got["bars"] == 700 - first
        #: 400봉 가까이에 252 창이면 비교할 창이 140개 안팎 — `MIN_OBS`(120) 는 넘는다.
        assert got["v"] is not None

    def test_b_기록이면_rank_가_선다(self):
        up = list(range(1, N + 1))
        hi = flow.cell_pct(up, _dates(), 63)
        assert hi["v"] == 100.0 and hi["rank"] == "hi"
        lo = flow.cell_pct([-v for v in up], _dates(), 63)
        assert lo["v"] == 0.0 and lo["rank"] == "lo"

    def test_b_기록이_아니면_rank_가_없다(self):
        got = flow.cell_pct(_series(43), _dates(), 252)
        if got["v"] not in (0.0, 100.0):
            assert got["rank"] is None

    def test_b_rank_와_0_100_은_같은_사실이다(self):
        """글리프와 틴트가 갈리면 한 칸이 두 말을 한다 — 둘이 같은 조건이어야 한다."""
        for seed in range(50, 70):
            got = flow.cell_pct(_series(seed), _dates(), 63)
            if got["v"] is None:
                continue
            assert (got["rank"] == "hi") == (got["v"] == 100.0), seed
            assert (got["rank"] == "lo") == (got["v"] == 0.0), seed

    def test_c_짧은_칸은_표본_부족이다(self):
        short = _series(44)[:flow.MIN_PCT_BARS - 1]
        got = flow.cell_pct(short, _dates(), 63)
        assert got["v"] is None
        assert got["why"] == flow.PCT_SHORT
        #: 수는 못 내도 **바탕은 낸다** — 「얼마나 짧은가」가 그 칸의 사실이다.
        assert got["bars"] == flow.MIN_PCT_BARS - 1 - next(
            i for i, v in enumerate(short) if v)

    def test_c_문턱은_250영업일이다(self):
        """한 해다 — 「전체 기간 대비」라고 적어 놓고 그 기간이 반년이면 거짓이다."""
        assert flow.MIN_PCT_BARS == 250

    def test_c_한_번도_안_선_칸(self):
        got = flow.cell_pct([0] * N, _dates(), 63)
        assert got["v"] is None and got["bars"] == 0 and got["from"] is None
        assert got["why"] == flow.PCT_SHORT

    def test_구간_전체는_표본_부족과_다른_말이다(self):
        """둘 다 수가 없지만 까닭이 다르다 — 화면이 다른 말을 적어야 한다."""
        got = flow.cell_pct(_series(45), _dates(), None)
        assert got["v"] is None and got["why"] == flow.PCT_WHOLE
        assert flow.PCT_WHOLE != flow.PCT_SHORT

    def test_보드의_칸마다_한_장이_온다(self):
        d = Test행렬칸_세개._data()
        flow.set_data(d)
        try:
            m = flow.cash_matrix(d, span=252)
        finally:
            flow.set_data(None)
        rows = m["rows"] + ([m["fold"]] if m["fold"] else []) + [m["total"]]
        for r in rows:
            for c, _l in flow.CASH_COLS:
                p = r["pct"][c]
                assert set(p) == {"v", "from", "bars", "rank", "why"}, (r["label"], c)
                assert (p["v"] is None) == (p["why"] is not None)

    def test_얇은_짝과_같은_수다(self):
        """`window_pct` 는 `cell_pct` 의 수 하나짜리 짝 — 둘이 갈리면 안 된다."""
        for seed in (46, 47, 48):
            vals = _series(seed)
            for span in (63, 252):
                assert flow.window_pct(vals, span) == flow.cell_pct(vals, [], span)["v"]
