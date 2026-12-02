# -*- coding: utf-8 -*-
"""모멘텀 **슬리브** 집행면 — 「오늘 칠 것」의 산술과 배관을 핀으로 박는다.

이 모듈은 규칙을 안 만든다. 규칙은 레인 스크립트(`scripts/sleeve_*`) 것이고 여기서는
그것을 불러 모으기만 한다 — 그래서 이 파일이 재는 것도 **모으기가 맞는가**다:

  · 주문은 목표가 아니라 **어제와의 차이**다(연속 북이라 진입 사건이 없다)
  · 부호 규약 — 계열이 −bp 라 DV01 이 양이면 **리시브**
  · 1억 미만은 안 친다
  · 못 세우면 **왜 못 세우는지**를 말한다(빈 표를 안 낸다) — `SystemExit` 까지
  · 원장이 비어 있는 것은 결함이 아니라 **결정 대기**다

레인을 주입해서 돌린다(`lane=`) — 실제 배관은 44초이고 리포 밖 배분기를 읽는다.
"""
import json
import sys

import pytest

from app import sleeve


def _sql() -> bool:
    """SQL 이 닿나 — 등록 수 재현은 실제 계열이 있어야 한다(합성으로는 못 잰다).

    닿지 않으면 그 시험만 건너뛴다. 산술 시험들은 주입으로 도므로 그대로 산다.
    """
    try:
        from app.mysqldb import engine
        from sqlalchemy import text

        with engine().connect() as c:
            c.execute(text("SELECT 1"))
        return True
    except Exception:                                        # noqa: BLE001
        return False


# ── 가짜 레인 — `scripts.sleeve_{execution,monitor}` 의 얼굴 ──────────────────
class _Frame:
    """`net_dv`/`rp` 자리 — `.index` 와 `.at[d, k]` 만 쓴다(pandas 를 안 세운다)."""

    def __init__(self, data: dict[str, dict[str, float]]):
        self._d = data
        self.index = list(data)

    @property
    def at(self):
        outer = self._d

        class _At:
            def __getitem__(self, key):
                d, k = key
                return outer[d][k]

        return _At()


class _Se:
    LEG_T = ("3Y", "10Y")

    def __init__(self, *, dv, pv, asof="2026-09-18"):
        self._dv, self._pv, self._asof = dv, pv, asof

    def real_pv01(self):
        return _Frame(self._pv)

    def sleeve_dv01_path(self):
        return None, _Frame(self._dv), {"mult": 11.89}

    def asof_for(self, ix, meta):
        # 실제 함수와 같은 계약 — 쓸 수 있는 날 중 기준일 하나.
        return self._asof


class _Sm:
    FREEZE_DATE = "2026-09-15"          # 옛 동결일 — 무효다
    #   ★ 재등록 2026-11-30 — 채점은 이 창이 가른다(옛 동결일이 아니다).
    REREG_START = "2026-11-30"
    REG_NEW = "rereg-2026-11-30"
    REG_VOID = "void-2026-09-15"
    REREG_DOC = "docs/REREG_sleeve_2026-11-30.md"
    RATE = 0.05

    def __init__(self, **over):
        self._d = {
            #   ★ **W4 가 걷힌 뒤의 계약** (재등록 2026-11-30). 증거금 자리는
            #     `None` 이고 **0 이 아니다** — 0 은 「여력 없음 = 못 선다」로 읽힌다.
            "scale": 1.0, "mr_margin": None, "headroom": None,
            "headroom_no_shrink": None, "scale_no_shrink": 1.0,
            "k_mr": 0.9538, "k_mr_live": 0.9538,
            #   ⚠ 이 칸은 **그대로 실어 보내는가**를 보는 픽스처다(W4 와 무관) —
            #     `test_증거금_출처를_그대로_싣는다` 가 글자 그대로 대사한다. 안 바꾼다.
            "margin_source": {"source": "allocator", "rule": "B 효율가중",
                              "asof": "2026-09-16", "stale": [], "stale_held": 0},
            "hist_days": 2318, "hist_hit_days": 0,
        }
        self._d.update(over)

    def daily(self, verbose=True, source="allocator"):
        return dict(self._d)


def _lane(*, dv=None, pv=None, asof="2026-09-18", **sm_over):
    dv = dv or {"2026-09-18": {"3Y": -1_422_000.0, "10Y": -1_300_000.0}}
    pv = pv or {"2026-09-18": {"3Y": 28_205.0, "10Y": 81_858.0}}
    return lambda: (_Se(dv=dv, pv=pv, asof=asof), _Sm(**sm_over))


#: 밴드가 서는 날 — `sleeve.BAND_FROM` 이후여야 한다(그 전 날짜는 밴드 0).
BAND_DAY = "2026-09-30"


def _lane_band(**over):
    """밴드가 서는 날짜의 레인 — 수는 기본 픽스처와 **같고** 날짜만 옮긴다."""
    return _lane(dv={BAND_DAY: {"3Y": -1_422_000.0, "10Y": -1_300_000.0}},
                 pv={BAND_DAY: {"3Y": 28_205.0, "10Y": 81_858.0}},
                 asof=BAND_DAY, **over)


def _ledger(tmp_path, rows):
    p = tmp_path / "ledger.json"
    p.write_text(json.dumps({"rows": rows}, ensure_ascii=False), encoding="utf-8")
    return p


class TestSheet:
    def test_주문은_목표가_아니라_어제와의_차이다(self, tmp_path):
        """★이 북은 매일 크기가 바뀌는 **연속 북**이라 「진입」이라는 사건이 없다 —
        데스크가 실제로 치는 것은 어제와의 차이다(`sleeve_daily` 머리)."""
        prev = {"date": "2026-09-08", "legs": {
            "3Y": {"signed_face": -2.75e9}, "10Y": {"signed_face": -1.09e9}}}
        out = sleeve.build_sheet(lane=_lane(), ledger_path=_ledger(tmp_path, [prev]))
        legs = {l["tenor"]: l for l in out["legs"]}
        # 목표는 |DV01| / pv01 × 1e8 이고, 주문은 «부호 붙인 목표 − 어제»다.
        want3 = 1_422_000.0 / 28_205.0 * 1e8
        assert legs["3Y"]["face"] == pytest.approx(want3, rel=1e-9)
        assert legs["3Y"]["signedFace"] == pytest.approx(-want3, rel=1e-9)
        assert legs["3Y"]["delta"] == pytest.approx(-want3 + 2.75e9, rel=1e-9)
        assert out["turnover"] == pytest.approx(
            sum(abs(l["delta"]) for l in out["legs"]), rel=1e-12)

    def test_첫날은_목표_전체가_주문이다(self, tmp_path):
        out = sleeve.build_sheet(lane=_lane(), ledger_path=_ledger(tmp_path, []))
        for l in out["legs"]:
            assert l["prevSigned"] == 0.0
            assert l["delta"] == pytest.approx(l["signedFace"], rel=1e-12)

    def test_부호는_DV01이_양이면_리시브다(self, tmp_path):
        """계열이 **−bp** 라서다 — 화면이 이 규약을 다시 만들지 않게 서버가 낸다."""
        out = sleeve.build_sheet(
            lane=_lane(dv={"2026-09-18": {"3Y": +1_000_000.0, "10Y": -1_000_000.0}}),
            ledger_path=_ledger(tmp_path, []))
        legs = {l["tenor"]: l for l in out["legs"]}
        assert legs["3Y"]["side"] == 1 and legs["10Y"]["side"] == -1
        assert legs["3Y"]["signedFace"] > 0 and legs["10Y"]["signedFace"] < 0

    # ── ★무거래 밴드 [OWNER 2026-09-29 — 「키고 D로 가자」] ───────────────────
    #
    # 사전등록 `research/momentum-refine-lit/PREREG_A_2026-09-29.md`. 이 북의 비용은
    # 방향 전환이 아니라 **매일의 재조정**에서 나온다(실측: 비용의 85.8%). 밴드는
    # 그 재조정을 절반으로 깎는다 — 폭은 샤프가 아니라 **회전**으로 정했다.
    #
    # ⚠아래 셋을 되돌리면(밴드를 빼면) 전부 빨개진다.

    def _band_of(self, out):
        """그날 밴드 폭 — 페이로드가 줄마다 싣는다."""
        return {l["tenor"]: l["band"] for l in out["legs"]}

    def test_밴드_안이면_안_친다(self, tmp_path):
        """목표와 어제의 차이가 밴드 안이면 **주문이 0**이다 — `delta` 는 0 이 아닌데도.

        종전에는 이 차이를 그대로 쳤고, 그 재조정이 비용의 85.8% 였다.
        """
        out0 = sleeve.build_sheet(lane=_lane_band(),
                                  ledger_path=_ledger(tmp_path, []))
        band = self._band_of(out0)["3Y"]
        assert band > 0, "켠 날인데 밴드가 0 이다"
        target = next(l for l in out0["legs"] if l["tenor"] == "3Y")["signedFace"]
        # 어제 포지션을 목표에서 밴드의 **절반**만큼 떨어뜨린다 → 안 친다
        prev = {"date": "x", "legs": {"3Y": {"signed_face": target + band * 0.5},
                                      "10Y": {"signed_face": 0.0}}}
        out = sleeve.build_sheet(lane=_lane_band(),
                                 ledger_path=_ledger(tmp_path, [prev]))
        leg = next(l for l in out["legs"] if l["tenor"] == "3Y")
        assert leg["delta"] != 0.0, "전제가 깨졌다 — 차이가 0 이면 잴 것이 없다"
        assert abs(leg["delta"]) <= leg["band"]
        assert leg["order"] == 0.0 and leg["trade"] is False

    def test_밴드_밖이면_가장자리까지만_간다(self, tmp_path):
        """넘으면 **목표까지 가지 않고** 밴드 경계로 간다(비례비용의 반사 정책)."""
        out0 = sleeve.build_sheet(lane=_lane_band(),
                                  ledger_path=_ledger(tmp_path, []))
        band = self._band_of(out0)["3Y"]
        target = next(l for l in out0["legs"] if l["tenor"] == "3Y")["signedFace"]
        prev = {"date": "x", "legs": {"3Y": {"signed_face": target + band * 3.0},
                                      "10Y": {"signed_face": 0.0}}}
        out = sleeve.build_sheet(lane=_lane_band(),
                                 ledger_path=_ledger(tmp_path, [prev]))
        leg = next(l for l in out["legs"] if l["tenor"] == "3Y")
        # 차이는 −3b, 주문은 −2b (가장자리까지) — 목표까지 가면 −3b 다.
        assert leg["delta"] == pytest.approx(-band * 3.0, rel=1e-9)
        assert leg["order"] == pytest.approx(-band * 2.0, rel=1e-9)
        assert abs(leg["order"]) < abs(leg["delta"]), "가장자리가 아니라 목표까지 갔다"

    def test_자료일이_켠_날이면_밴드가_이미_선다(self, tmp_path):
        """`asof == BAND_FROM` 인 표는 **켠 날 다음 영업일에 치는 주문**이므로
        밴드가 이미 서 있어야 한다.

        ★이 칸이 시험에 없어서 2026-09-30 에 부등호를 `>` 로 바꿨다가 되돌렸다.
        사전등록·주석·인계문이 「이 날 **다음** 주문부터」라고 말하는데 코드는
        `d >= BAND_FROM` 이라, 문서 셋만 읽고 **코드가 틀렸다고 판단했다**. 틀린
        것은 내 읽기였다 — `d` 는 거래일이 아니라 **자료일**(`asof_for()` 의 마지막
        자료 날짜 = 전영업일)이고, 그래서 `d == BAND_FROM` 인 표가 곧 「다음 주문」이다.

        ★교훈: **경계를 찍을 때 그 축이 무슨 날인지 먼저 재야 한다.** 부등호만 보고
        고치면 하루가 밀리고, 그 하루는 산 표에서 「깎이지 않은 재조정 전액」으로
        나타난다(실측 2026-09-30: 3Y `band=0 · order=−18.8억`).
        """
        lane = _lane(dv={sleeve.BAND_FROM: {"3Y": -1_422_000.0, "10Y": -1_300_000.0}},
                     pv={sleeve.BAND_FROM: {"3Y": 28_205.0, "10Y": 81_858.0}},
                     asof=sleeve.BAND_FROM)
        out = sleeve.build_sheet(lane=lane, ledger_path=_ledger(tmp_path, []))
        assert out["asof"] == sleeve.BAND_FROM, "전제가 깨졌다 — 표의 자료일이 켠 날이 아니다"
        for l in out["legs"]:
            assert l["band"] > 0, (
                "자료일이 켠 날인 표는 다음 영업일에 치는 주문이다 — 밴드가 서야 한다"
            )

    def test_켠_날_전에는_밴드가_0이다(self, tmp_path):
        """과거 주문표는 **안 바뀐다** — 원장이 밴드 없는 규칙으로 남아 있다."""
        out = sleeve.build_sheet(lane=_lane(asof="2026-09-18"),
                                 ledger_path=_ledger(tmp_path, []))
        for l in out["legs"]:
            assert l["band"] == 0.0
            assert l["order"] == pytest.approx(l["delta"], rel=1e-12)

    def test_1억_미만은_안_친다(self, tmp_path):
        """호가 단위와 수수료를 못 이긴다(`sleeve_daily.MIN_TICKET`)."""
        want3 = 1_422_000.0 / 28_205.0 * 1e8
        prev = {"date": "x", "legs": {
            "3Y": {"signed_face": -(want3 - 5e7)},        # 5천만 차이 → 안 친다
            "10Y": {"signed_face": 0.0}}}                 # 전액 → 친다
        out = sleeve.build_sheet(lane=_lane(), ledger_path=_ledger(tmp_path, [prev]))
        legs = {l["tenor"]: l for l in out["legs"]}
        assert legs["3Y"]["trade"] is False
        assert legs["10Y"]["trade"] is True
        assert out["minTicket"] == sleeve.MIN_TICKET

    def test_W4_배율이_액면을_줄인다(self, tmp_path):
        out = sleeve.build_sheet(lane=_lane(scale=0.5), ledger_path=_ledger(tmp_path, []))
        for l in out["legs"]:
            assert l["faceAfter"] == pytest.approx(l["face"] * 0.5, rel=1e-12)
        assert out["faceAfter"] == pytest.approx(out["faceTotal"] * 0.5, rel=1e-12)
        assert out["marginNeed"] == pytest.approx(out["faceAfter"] * 0.05, rel=1e-12)

    def test_W4_는_걷혔고_여력은_0_이_아니라_없는_수다(self, tmp_path):
        """★★★ **W4 부재를 지키는 시험** [재등록 2026-11-30 · `docs/REREG_sleeve_2026-11-30.md`].

        앞 판의 이 시험은 반대를 주장했다 — 「여력 > 0 이고 축소를 안 하면 0 이다」.
        그 규칙(W4)은 **걷혔다**: 등록된 입력(평균회귀 북의 그날 증거금)이 CRS 범위 밖
        결정 뒤 살아 있는 원천이 없고 MySQL 대체도 없다.

        ⇒ 지키는 것이 뒤집혔다. **여력·평균회귀 증거금은 `None`** 이어야 한다 —
          **0 이면 안 된다.** 0 은 화면에서 「여력이 없다 = 오늘 못 선다」로 읽히고
          그것은 정반대의 거짓이다. 배율은 늘 **1.0** 이다.
        """
        out = sleeve.build_sheet(lane=_lane(), ledger_path=_ledger(tmp_path, []))
        assert out["headroom"] is None, "여력을 0 으로 적으면 「못 선다」로 읽힌다"
        assert out["mrMargin"] is None
        assert out["headroomNoShrink"] is None
        assert out["scale"] == 1.0
        assert out["scaleNoShrink"] == 1.0

    def test_채점_창은_재등록부터고_그_앞은_무효_이력이다(self, tmp_path):
        """★★★ **채점 창이 옮겨졌다** [재등록 2026-11-30].

        앞 판은 「동결일(2026-09-15) 다음부터 채점」이었다. W4 가 걷히며 그 등록이
        **무효**가 됐으므로 09-18 은 더 이상 채점 창이 **아니다** — 무효가 된 등록의
        **이력**이다. 새 창은 `REREG_START` 부터다.
        ⇒ 이 시험이 뒤집히지 않았다면 「무효 선언」이 글자로만 있고 코드엔 없다는 뜻이다.
        """
        old = sleeve.build_sheet(lane=_lane(asof="2026-09-18"),
                                 ledger_path=_ledger(tmp_path, []))
        new = sleeve.build_sheet(
            lane=_lane(dv={"2026-12-01": {"3Y": -1e6, "10Y": -1e6}},
                       pv={"2026-12-01": {"3Y": 28_205.0, "10Y": 81_858.0}},
                       asof="2026-12-01"),
            ledger_path=_ledger(tmp_path, []))
        assert old["scored"] is False, "무효 등록의 날을 채점하면 안 된다"
        assert old["registration"] == "void-2026-09-15"
        assert new["scored"] is True
        assert new["registration"] == "rereg-2026-11-30"

    def test_증거금_출처를_그대로_싣는다(self, tmp_path):
        """어느 규칙·어느 기준일의 여력인지 — 화면이 「여력이 하루 옛것」을 말해야 한다."""
        out = sleeve.build_sheet(lane=_lane(), ledger_path=_ledger(tmp_path, []))
        assert out["marginSource"]["rule"] == "B 효율가중"
        assert out["marginSource"]["asof"] == "2026-09-16"
        assert out["asof"] == "2026-09-18"        # 표는 09-18, 여력은 09-16


class TestUnavailable:
    """못 세우면 **왜 못 세우는지**를 말한다 — 빈 표를 안 낸다."""

    def test_레인을_못_불러오면_사유를_낸다(self):
        def boom():
            raise ImportError("scripts 가 없어요")

        out = sleeve.build_sheet(lane=boom)
        assert out["available"] is False and "불러오지 못했어요" in out["why"]

    def test_SystemExit_도_잡는다(self):
        """★레인 스크립트는 자료가 없으면 `SystemExit` 으로 멈춘다 — 웹 프로세스에서
        그것을 안 잡으면 요청이 통째로 죽는다(`Exception` 으로는 안 잡힌다)."""
        class _Bad(_Se):
            def real_pv01(self):
                raise SystemExit("집행표를 먼저 돌리세요")

        out = sleeve.build_sheet(
            lane=lambda: (_Bad(dv={}, pv={}), _Sm()))
        assert out["available"] is False
        assert "집행표를 먼저" in out["why"]

    def test_겹치는_날이_없으면_사유를_낸다(self):
        out = sleeve.build_sheet(lane=_lane(
            dv={"2026-09-18": {"3Y": 1.0, "10Y": 1.0}},
            pv={"2026-09-17": {"3Y": 1.0, "10Y": 1.0}}))
        assert out["available"] is False and "겹치는 날이 없어요" in out["why"]


class TestLedger:
    """원장이 비어 있는 것은 **결함이 아니라 결정 대기**다 — 채우지 않는다."""

    def test_빈_원장도_사실로_낸다(self, tmp_path):
        assert sleeve.read_ledger(tmp_path / "없는파일.json") == {
            "rows": 0, "last": None, "lastRun": None, "scoredRows": 0}

    def test_마지막_행과_채점_행수를_센다(self, tmp_path):
        p = _ledger(tmp_path, [
            {"date": "2026-09-08", "run": "2026-09-15", "scored": False, "legs": {}},
            {"date": "2026-09-16", "run": "2026-09-16", "scored": True, "legs": {}}])
        got = sleeve.read_ledger(p)
        assert got == {"rows": 2, "last": "2026-09-16",
                       "lastRun": "2026-09-16", "scoredRows": 1}

    def test_망가진_원장은_조용히_안_넘어간다(self, tmp_path):
        p = tmp_path / "ledger.json"
        p.write_text("{", encoding="utf-8")
        got = sleeve.read_ledger(p)
        assert got["rows"] == 0 and "why" in got


# ── 배관 — 캐시 이름과 «조용한 실패» [실측 2026-09-21] ───────────────────────
class TestPlumbing:
    """라우트가 실제로 밟은 결함 둘을 박는다.

    둘 다 시험이 없어서 **브라우저에서** 드러났다: 캐시 이름에 키를 넣어 윈도에서
    못 쓰는 파일명이 됐고(`:`·`|`), 그 실패가 화면에 안 드러나 열 번을 불러도
    「굽는 중」만 섰다.
    """

    def test_캐시_이름은_파일로_쓸_수_있어야_한다(self):
        """★`cached(name, hash, …)` 의 **첫 인자가 그대로 파일명**이다. 키를 이름에
        넣으면 `sql:…|…` 이 되어 윈도에서 `[Errno 22]` 로 죽는다 — 그런데 라우트는
        200 을 돌려주므로 화면은 영원히 「굽는 중」이다."""
        from app import main as m

        bad = set(r':|<>"?*\/')
        assert not (set(m.SLEEVE_CACHE) & bad), m.SLEEVE_CACHE
        # 키는 이름이 아니라 **해시**로 간다 — 그쪽은 파일명이 안 된다.
        assert ":" in m._sleeve_key()

    def test_키가_읽는_파일을_따라간다(self, monkeypatch, tmp_path):
        """스크립트를 다시 돌리면 화면도 따라와야 한다 — 자료 키만 보면 옛 표가
        계속 나간다(이 리포의 「조용한 스테일」)."""
        from app import main as m

        p = tmp_path / "sleeve_daily_ledger.json"
        p.write_text('{"rows": []}', encoding="utf-8")
        monkeypatch.setattr(m.sleeve, "LEDGER_PATH", p)
        first = m._sleeve_key()
        p.write_text('{"rows": [{"date": "2026-09-18"}]}', encoding="utf-8")
        assert m._sleeve_key() != first

    def test_굽다_죽으면_사유를_낸다(self, monkeypatch):
        """★「굽는 중」만 되풀이하면 아무도 이유를 모른다."""
        from app import main as m

        monkeypatch.setattr(m, "_sleeve_error", "[Errno 22] Invalid argument", raising=False)
        monkeypatch.setattr(m, "_sleeve_start", lambda key: True)
        monkeypatch.setattr(m, "peek", lambda *a, **k: None)
        out = m.momentum_sleeve()
        assert out["available"] is False
        assert "굽다가 멈췄어요" in out["why"] and "Errno 22" in out["why"]

    def test_구워져_있으면_그대로_낸다(self, monkeypatch):
        from app import main as m

        monkeypatch.setattr(m, "peek", lambda *a, **k: {"available": True, "asof": "2026-09-18"})
        out = m.momentum_sleeve()
        assert out == {"building": False, "available": True, "asof": "2026-09-18"}


class TestStandalone:
    """[OWNER 2026-09-21 — "이거 MR이랑은 여기서는 별개도 돌아가게 해주고"]

    배율(W4)은 평균회귀가 증거금을 얼마나 쓰는지에 달렸고 그 경로는 **리포 밖
    배분기**를 읽는다. 종전에는 그것이 주문표와 한 `try` 안에 있어서 배분기가 없는
    날 **이 북 자신의 수까지 통째로 안 섰다**. 갈래를 냈다.
    """

    def test_배율을_못_세워도_주문표는_선다(self, tmp_path):
        class _Dead(_Sm):
            def daily(self, verbose=True, source="allocator"):
                raise SystemExit("배분기 폴더가 없어요")

        out = sleeve.build_sheet(
            lane=lambda: (_Se(dv={"2026-09-18": {"3Y": -1_422_000.0, "10Y": -1_300_000.0}},
                              pv={"2026-09-18": {"3Y": 28_205.0, "10Y": 81_858.0}}), _Dead()),
            ledger_path=_ledger(tmp_path, []))
        assert out["available"] is True            # ← 종전에는 False 였다
        assert out["linked"] is False
        assert "배분기 폴더가 없어요" in out["linkedWhy"]
        # 배율을 모르면 **안 줄인다** — 모르는 것을 0 으로 치지 않는다.
        assert out["scale"] == 1.0
        assert out["mrMargin"] is None and out["headroom"] is None
        assert out["standalone"]["faceTotal"] == pytest.approx(out["faceTotal"], rel=1e-12)

    def test_독립_판은_배율을_안_먹는다(self, tmp_path):
        out = sleeve.build_sheet(lane=_lane(scale=0.4), ledger_path=_ledger(tmp_path, []))
        assert out["linked"] is True and out["scale"] == 0.4
        # 연동 판은 줄었고 독립 판은 안 줄었다 — 두 수가 나란히 서야 «배율이 무엇을
        # 깎았나»가 읽힌다.
        assert out["faceAfter"] == pytest.approx(out["faceTotal"] * 0.4, rel=1e-12)
        assert out["standalone"]["faceTotal"] == pytest.approx(out["faceTotal"], rel=1e-12)
        for a, b in zip(out["legs"], out["standalone"]["legs"]):
            assert b["faceAfter"] == pytest.approx(b["face"], rel=1e-12)
            assert a["faceAfter"] == pytest.approx(a["face"] * 0.4, rel=1e-12)


class TestSignalsShape:
    """KTB 면이 주던 두 표를 이 면이 진다 — 못 세우면 **칸을 접는다**."""

    def test_못_세우면_사유를_내고_주문표는_산다(self, tmp_path, monkeypatch):
        def boom():
            raise ImportError("엔진이 없어요")

        monkeypatch.setattr(sleeve, "_signal_lane", boom)
        out = sleeve.build_sheet(lane=_lane(), ledger_path=_ledger(tmp_path, []))
        assert out["available"] is True
        assert out["signals"]["available"] is False
        assert "엔진이 없어요" in out["signals"]["why"]

    def test_유지_일수는_부호가_안_바뀐_날_수다(self):
        assert sleeve._hold_days([1, 1, -1, -1, -1]) == 3
        assert sleeve._hold_days([-1, 1]) == 1
        assert sleeve._hold_days([]) == 0
        # 0 은 **자기 부호**다 — 「방향이 없다」가 이어진 날도 세어야 한다.
        assert sleeve._hold_days([1, 0, 0]) == 2

    def test_창이_덜_찬_칸은_0_이_아니라_None_이다(self):
        """★ `_mean_finite` — `nan` 을 0 으로 세면 「신호 없음」이 「중립」이 된다.

        혼합이 그 수를 둘로 나눠 희석하므로 틀린 값이 **작아 보여서** 더 안 보인다.
        """
        assert sleeve._mean_finite([1.0, 2.0, 3.0]) == 2.0
        assert sleeve._mean_finite([1.0, float("nan")]) is None
        assert sleeve._mean_finite([]) is None


@pytest.mark.skipif(not _sql(), reason="SQL 이 없으면 계열을 못 읽는다")
class TestBlendIsEngineSide:
    """★★★ **50/50 혼합은 엔진이 낸다** [OWNER 2026-12-02 1.2].

    Argus 화면이 `0.5·compositeRate + 0.5·macroRate` 를 제 손으로 셈하고 있었다
    (`_blend.ts::blend5050`). 같은 수가 두 자리에 있으면 **한 자리는 반드시 낡는다** —
    그래서 규칙이 사는 자리(여기)가 낸다. 이 시험이 그 계약을 못 박는다.
    """

    def test_혼합은_두_다리의_등가중이고_이력의_끝이_오늘이다(self):
        d = sleeve.build_signals()
        assert d["available"] is True
        assert d["historyDays"] == sleeve.HISTORY_DAYS
        assert len(d["history"]) <= sleeve.HISTORY_DAYS
        last = d["history"][-1]
        for r in d["rows"]:
            #   ① 식 — 등록된 비중 0.5/0.5 (`PREREG` W4).
            #   ⚠ 여유가 `2e-4` 인 까닭: 실린 두 수가 **각자 네 자리로 접힌** 뒤라 둘을
            #     다시 섞으면 접힘이 겹친다(실측 10Y 에서 정확히 `5e-05` 가 나와 `5e-5`
            #     문턱에 걸렸다). 0 으로 못 박으면 **반올림을 결함으로 센다.**
            want = 0.5 * r["composite"] + 0.5 * d["macroSign"]
            assert abs(r["blend"] - want) < 2e-4, r["tenor"]
            #   ② 공간 — `blendRate` 는 `blend` 의 부호를 뒤집은 것이다(모듈 머리 §−bp).
            assert abs(r["blendRate"] + r["blend"]) < 5e-5, r["tenor"]
            #   ③ **이력의 마지막 칸이 오늘 칸과 같은 수다.** 둘이 갈리면 화면의
            #      「어제 대비 변화」가 거짓이 된다(5.3 이 그 수를 쓴다).
            assert abs(last["blendRate"][r["tenor"]] - r["blendRate"]) < 5e-5, r["tenor"]
        assert last["date"] == str(d["rows"][0]["asof"])[:10]


@pytest.mark.skipif(not _sql(), reason="SQL 이 없으면 등록 수를 못 재현한다")
class TestPerfReproduces:
    """★**표본내 성적은 등록서의 수와 한 자도 안 달라야 한다.**

    실측 2026-09-21: 창을 동결일(09-15)까지 늘리면 50/50 SR 이 1.000 → **1.168** 로
    간다(한 주를 더 넣었을 뿐인데 17%). 슬리브는 09-15 에 동결됐지만 그 판정문이
    선 창은 **09-08** 까지다 — 평가 경로는 `load_irs_series` 의 기본 `end` 를 쓰고
    집행 경로만 `end=None` 이기 때문이다(2026-09-17 갈래).

    그 한 줄을 잘못 잡으면 **화면이 등록서와 다른 말을 한다.** 여기서 못 박는다.
    """

    def test_등록_판정문의_SR_셋을_재현한다(self):
        got = sleeve.build_perf()
        assert got["available"] is True
        assert got["window"] == {"start": "2017-01-09", "end": "2026-09-08"}
        sr = {r["leg"]: r["sharpe"] for r in got["rows"]}
        # `docs/PREREG_sleeve_5050_2026-09-15.md` 재동결판의 그 수.
        assert sr["trend"] == pytest.approx(0.847, abs=5e-4)
        assert sr["macro"] == pytest.approx(0.925, abs=5e-4)
        assert sr["blend"] == pytest.approx(1.000, abs=5e-4)

    def test_위험_맞춤_낙폭이_기준_다리에_맞춰진다(self):
        """다리마다 건 위험이 달라 원화 낙폭을 그냥 못 비교한다 — 추세 다리의
        변동성에 맞춘 뒤의 낙폭이 짝으로 선다(2026-09-09 재점검의 그 열)."""
        got = sleeve.build_perf()
        rows = {r["leg"]: r for r in got["rows"]}
        # 기준 다리는 자기 자신이라 맞춤 전후가 같다.
        assert rows["trend"]["maxDrawdownVolMatched"] == pytest.approx(
            rows["trend"]["maxDrawdown"], rel=1e-9)
        # 거시는 덜 걸었으므로 맞추면 낙폭이 **커진다** — 그게 이 열의 요점이다.
        assert rows["macro"]["annVol"] < rows["trend"]["annVol"]
        assert rows["macro"]["maxDrawdownVolMatched"] > rows["macro"]["maxDrawdown"]

    def test_세_다리를_다_자른다(self):
        """추세만 남기면 50/50 과의 차로 거시를 역산할 수 있다(채점 잠금의 그 이유)."""
        got = sleeve.build_perf()
        ends = {r["days"] for r in got["rows"]}
        assert len(ends) == 1, "다리마다 창이 다르면 역산할 수 있다"


# ── ★밴드를 한 곳에서만 만든다 [2026-09-30] ──────────────────────────────────
# 화면의 표(`app/sleeve.py::_legs`)에는 밴드가 들어갔는데 **원장을 쓰는
# `scripts/sleeve_daily.py` 에는 없었다** — 그대로 원장을 켜면 기록이 화면과 다른
# 말을 한다(`delta` 전액을 적는다). 09-29 오후의 그 교훈이 또 섰다: **같은 수를 두
# 곳이 유도하면 한쪽만 고치게 된다.**
class TestBandIsOneFunction:
    def test_밴드_안이면_0_가장자리면_가장자리까지(self):
        """`clip_to_band` 하나가 그 규칙 전부다."""
        assert sleeve.clip_to_band(50.0, 100.0) == 0.0          # 안
        assert sleeve.clip_to_band(-50.0, 100.0) == 0.0         # 안(반대 부호)
        assert sleeve.clip_to_band(100.0, 100.0) == 0.0         # 경계 자체는 안 친다
        assert sleeve.clip_to_band(300.0, 100.0) == 200.0       # 가장자리까지
        assert sleeve.clip_to_band(-300.0, 100.0) == -200.0
        assert sleeve.clip_to_band(300.0, 0.0) == 300.0         # 밴드 없으면 그대로

    def test_폭은_켠_날부터만_선다(self):
        """`band_width` 가 `BAND_FROM` 을 본다 — 그 판단도 한 곳이다."""
        se, _ = _lane_band()()
        rp = se.real_pv01()
        _p, net_dv, _m = se.sleeve_dv01_path()
        assert sleeve.band_width(se, net_dv, rp, BAND_DAY, 1.0) > 0
        se2, _ = _lane()()
        rp2 = se2.real_pv01()
        _p2, net_dv2, _m2 = se2.sleeve_dv01_path()
        assert sleeve.band_width(se2, net_dv2, rp2, "2026-09-18", 1.0) == 0.0

    def test_화면의_표가_그_두_함수를_쓴다(self, tmp_path):
        """`_legs` 가 제 산술을 따로 들고 있으면 또 갈린다 — 페이로드의 밴드가
        `band_width` 와 **한 원까지** 같아야 한다."""
        se, _ = _lane_band()()
        rp = se.real_pv01()
        _p, net_dv, _m = se.sleeve_dv01_path()
        want = sleeve.band_width(se, net_dv, rp, BAND_DAY, 1.0)
        out = sleeve.build_sheet(lane=_lane_band(), ledger_path=_ledger(tmp_path, []))
        for l in out["legs"]:
            assert l["band"] == pytest.approx(want, rel=1e-12)
            assert l["order"] == pytest.approx(
                sleeve.clip_to_band(l["delta"], l["band"]), rel=1e-12)


class TestHeldNotTarget:
    """★원장이 적어야 하는 것은 **목표가 아니라 보유**다.

    `_legs` 는 어제 값을 `prev["legs"][k]["signed_face"]` 로 읽어 **차이**를 낸다.
    밴드가 없던 동안은 목표 = 보유였으니 목표를 적어도 맞았다. 밴드가 서면 그날
    **안 친 만큼** 보유가 목표에 못 미치므로, 목표를 적으면 다음 날의 「어제」가
    실제로 들고 있는 것과 달라진다 — 그 오차가 매일 누적된다.
    """

    def test_어제_값은_보유고_오늘_끝_보유를_말해_준다(self, tmp_path):
        out0 = sleeve.build_sheet(lane=_lane_band(),
                                  ledger_path=_ledger(tmp_path, []))
        band = {l["tenor"]: l["band"] for l in out0["legs"]}["3Y"]
        target = next(l for l in out0["legs"] if l["tenor"] == "3Y")["signedFace"]
        held = target + band * 0.5                      # 어제 «보유»
        prev = {"date": "x", "legs": {"3Y": {"signed_face": held},
                                      "10Y": {"signed_face": 0.0}}}
        out = sleeve.build_sheet(lane=_lane_band(),
                                 ledger_path=_ledger(tmp_path, [prev]))
        leg = next(l for l in out["legs"] if l["tenor"] == "3Y")
        assert leg["prevSigned"] == pytest.approx(held, rel=1e-12)
        assert leg["order"] == 0.0
        # 페이로드가 **오늘 끝날 보유**를 말해 준다 — 원장이 그것을 적는다.
        assert leg["heldAfter"] == pytest.approx(held + leg["order"], rel=1e-12)


# ── ★화면 ↔ 원장 대조 [2026-09-30] ──────────────────────────────────────────
# 이 리포엔 이미 같은 발상의 이름이 있다 — `test_static_agreement.py`(정적 ↔ 라이브).
# 이것은 그 둘째 쌍이다: **화면이 보여 주는 주문과 원장이 적는 주문**.
#
# 왜 필요한가: 밴드를 `7188e117` 로 켰을 때 **화면의 표에만** 들어갔고 원장을 쓰는
# `scripts/sleeve_daily.py` 는 몰랐다(`delta` 전액을 적었다). 그 상태로 원장을 켰으면
# 기록과 화면이 다른 말을 했다. 같은 병이 이 리포에 최소 셋이다 — `_mr_cache_key` 가
# 다섯 곳에 흩어진 것, 09-29 의 「합계 줄만 옛 자를 쓰던 것」, 그리고 이것.
#
# ★**둘을 각자의 입구로 돌린다.** 오늘은 같은 함수를 쓰지만, 누가 한쪽에서 산술을
# 다시 유도하면(그게 세 번 다 일어난 일이다) 이 시험이 그 순간 빨개진다.
class TestScreenLedgerAgreement:
    """같은 자료일에 두 표면이 **한 원까지** 같은 말을 하는가."""

    #: 원장 행의 이름 ↔ 페이로드의 이름. 이 짝이 곧 **계약**이다 — 어느 쪽이 키를
    #: 바꾸면 여기서 드러난다(조용히 `None` 을 비교하지 않게 존재도 같이 잰다).
    PAIRS = (
        ("dv01", "dv01"), ("pv01", "pv01"), ("face", "face"),
        ("face_after", "faceAfter"), ("side", "side"),
        ("target_signed", "signedFace"),
        ("delta", "delta"), ("band", "band"), ("order", "order"),
        ("signed_face", "heldAfter"),
    )

    def _daily_row(self, monkeypatch, lane, ledger_path):
        """`sleeve_daily` 를 주입 레인으로 돌려 **원장에 적힌 행**을 돌려준다."""
        from scripts import sleeve_daily as sd

        se, sm = lane()
        monkeypatch.setattr(sd, "se", se)
        monkeypatch.setattr(sd, "sm", sm)
        monkeypatch.setattr(sd, "LEDGER", ledger_path)
        monkeypatch.setattr(sys, "argv", ["sleeve_daily"])
        assert sd.main() == 0
        return json.loads(ledger_path.read_text(encoding="utf-8"))["rows"][-1]

    def _both(self, monkeypatch, tmp_path, lane, prev_rows):
        """같은 «어제» 를 보게 세운 뒤 둘을 돌린다.

        순서가 중요하다 — `sleeve_daily` 는 행을 **덧붙이므로**, 화면 쪽을 먼저 읽어야
        둘이 같은 `prev` 를 본다.
        """
        led = _ledger(tmp_path, list(prev_rows))
        sheet = sleeve.build_sheet(lane=lane, ledger_path=led)
        assert sheet.get("available") is True, sheet.get("why")
        row = self._daily_row(monkeypatch, lane, led)
        return sheet, row

    @staticmethod
    def _prev(**held):
        """실제 원장 행의 꼴 — `date`·`scale` 까지 있다.

        ⚠**같은 파일을 읽는 두 쪽이 요구하는 칸이 다르다**: 화면(`_legs`)은
        `legs[k].signed_face` 하나로 족한데 `sleeve_daily` 는 `date`·`scale` 도
        찍는다. 얇은 픽스처로 이 시험을 세우다 `KeyError: 'scale'` 로 밟았다 —
        제품 결함은 아니지만, 원장 행의 꼴을 **여기서 한 번** 정해 두고 쓴다.
        """
        return {"date": "2026-09-26", "scale": 1.0, "scored": True,
                "legs": {k: {"signed_face": v} for k, v in held.items()}}

    @pytest.mark.parametrize("why, prev_rows", [
        ("어제가 없다 — 목표 전체가 주문이 된다", []),
        ("어제 보유가 밴드 밖에 있다 — 가장자리까지만 간다",
         "밖"),
        ("어제 보유가 밴드 안에 있다 — 한 다리는 안 친다",
         "안"),
    ])
    def test_두_표면이_같은_주문을_말한다(self, monkeypatch, tmp_path, why, prev_rows):
        if prev_rows == "밖":
            prev_rows = [self._prev(**{"3Y": -9.0e9, "10Y": 0.0})]
        elif prev_rows == "안":
            prev_rows = [self._prev(**{"3Y": -4.7e9, "10Y": -1.05e9})]
        sheet, row = self._both(monkeypatch, tmp_path, _lane_band(), prev_rows)
        assert row["date"] == sheet["asof"], why
        assert row["scale"] == pytest.approx(sheet["scale"], rel=1e-12), why
        legs = {l["tenor"]: l for l in sheet["legs"]}
        assert set(row["legs"]) == set(legs), f"{why} — 다리 목록이 다르다"
        for k, lrow in row["legs"].items():
            for ledger_key, payload_key in self.PAIRS:
                assert ledger_key in lrow, f"{why} — 원장에 {ledger_key} 가 없다"
                assert payload_key in legs[k], f"{why} — 페이로드에 {payload_key} 가 없다"
                assert lrow[ledger_key] == pytest.approx(legs[k][payload_key], rel=1e-12), (
                    f"{why} — {k} 의 {ledger_key} ≠ {payload_key}: "
                    f"{lrow[ledger_key]:,.0f} 대 {legs[k][payload_key]:,.0f}")

    def test_밴드_켜기_전_날에도_같다(self, monkeypatch, tmp_path):
        """밴드가 0 인 날에도 대조가 서야 한다 — 그 구간이 대부분의 과거다."""
        sheet, row = self._both(monkeypatch, tmp_path, _lane(), [])
        legs = {l["tenor"]: l for l in sheet["legs"]}
        for k, lrow in row["legs"].items():
            assert lrow["band"] == 0.0 and legs[k]["band"] == 0.0
            assert lrow["order"] == pytest.approx(legs[k]["delta"], rel=1e-12)
            assert lrow["order"] == pytest.approx(legs[k]["order"], rel=1e-12)

    def test_최소_티켓도_한_곳에서_온다(self):
        """`MIN_TICKET` 이 두 곳에 박혀 있으면 한쪽만 바뀐다 — 같은 객체여야 한다."""
        from scripts import sleeve_daily as sd

        assert sd.MIN_TICKET is sleeve.MIN_TICKET

