# -*- coding: utf-8 -*-
"""`/api/pf-sim/run` 의 **입력 한도** [2026-12-03 보안 점검].

## 왜 이 시험이 있나

이 백엔드는 Tailscale Funnel 로 **공개**돼 있고 **인증이 없다**. CORS 는 브라우저만
막지 `curl` 은 못 막는다(`app/cors.py` 머리가 그 사실을 적어 둔다). 그런데 이 라우트는
한 번 부르는 데 **10~55초**의 엔진 일을 하고 디스크에 캐시를 쓴다.

⇒ 길이와 크기를 안 막으면 아무나 긴 경유점 목록을 보내 엔진을 묶어 둘 수 있다.
막는 자리는 **요청 모형 하나**이고, 평가 산술은 한 줄도 안 건드린다.

★한도를 **화면이 만들 수 있는 수보다 넉넉하게** 둔다 — 한도가 제품을 막으면
 다음 사람이 한도를 지운다. 경유점은 사람이 손으로 더하는 칸이라 여덟이면 충분하다.
"""
from __future__ import annotations

import pytest

pytest.importorskip("fastapi")

from irs_pricer.api.routers.portfolio_sim_run import RunRequest  # noqa: E402

try:
    from pydantic import ValidationError
except Exception:  # pragma: no cover
    pytest.skip("pydantic 없음", allow_module_level=True)


def _wp(n: int) -> list[dict]:
    return [{"day": 10 * (i + 1), "bp": 10.0} for i in range(n)]


class Test경유점_길이:
    def test_여덟_까지는_받는다(self):
        """한도가 **제품을 막으면** 안 된다 — 화면이 만들 수 있는 수는 통과한다."""
        r = RunRequest(waypoints=_wp(8))
        assert len(r.waypoints) == 8

    def test_아홉부터는_거절한다(self):
        with pytest.raises(ValidationError):
            RunRequest(waypoints=_wp(9))

    def test_이벤트도_같은_한도다(self):
        """한쪽만 막으면 다른 쪽으로 들어온다."""
        ok = [{"date": "2027-01-15", "shiftBp": 25.0} for _ in range(8)]
        assert len(RunRequest(events=ok).events) == 8
        with pytest.raises(ValidationError):
            RunRequest(events=ok + [{"date": "2027-02-15", "shiftBp": 25.0}])


class Test크기:
    @pytest.mark.parametrize("field", ["shockBp", "spread1yBp", "spread10yBp"])
    def test_bp_는_경유점과_같은_범위다(self, field):
        """`Waypoint.bp` 만 막고 이쪽을 열어 두면 같은 수가 다른 칸으로 들어온다."""
        assert RunRequest(**{field: 1000.0}) is not None
        with pytest.raises(ValidationError):
            RunRequest(**{field: 1000.1})
        with pytest.raises(ValidationError):
            RunRequest(**{field: -1000.1})

    def test_경유점_bp_도_막힌다(self):
        with pytest.raises(ValidationError):
            RunRequest(waypoints=[{"day": 60, "bp": 5000.0}])

    def test_날은_지평_밖으로_못_간다(self):
        with pytest.raises(ValidationError):
            RunRequest(waypoints=[{"day": 731, "bp": 10.0}])


def test_메모리_캐시가_무한히_자라지_않는다():
    """`_CELL` 이 **가장 오래된 것부터** 버린다 — 서로 다른 입력을 계속 보내도
    메모리가 한도 안에 머문다."""
    from scripts.pf0sim import ondemand

    before = dict(ondemand._CELL)
    try:
        ondemand._CELL.clear()
        for i in range(ondemand._CELL_MAX + 20):
            ondemand._cell_put("k{}".format(i), (None, None))
        assert len(ondemand._CELL) == ondemand._CELL_MAX
        # 가장 오래된 것이 먼저 나갔다.
        assert "k0" not in ondemand._CELL
        assert "k{}".format(ondemand._CELL_MAX + 19) in ondemand._CELL
    finally:
        ondemand._CELL.clear()
        ondemand._CELL.update(before)
