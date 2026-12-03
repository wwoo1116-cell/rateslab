# -*- coding: utf-8 -*-
"""Momentum 면의 **매매 이력** 오프라인 굽기 (2026-12-03).

    python backend/scripts/momentum_sleeve_history.py            # 굽고 쓴다
    python backend/scripts/momentum_sleeve_history.py --stdout   # 안 쓰고 내보낸다

→ `src/momentum/history.json`. 면은 **이 파일만 읽는다**(열 때 엔진도 MySQL도
안 부른다 — Portfolio Trading 의 `portfolio_backtest.py` 와 같은 자세다).

## 왜 구워야 했나

Momentum 면의 왼쪽 세 그림은 **날마다의 길**이 필요한데, 라이브 라우트
(`/api/momentum/sleeve`)는 **오늘 한 줄**만 낸다. 길이 사는 자리는 둘이다:

    `backend/output/sleeve_execution_daily.csv`   집행 레인이 쓴 그 길
        2017-01-06 ~ 2026-12-02 · pv01_{3Y,10Y} · dv01_{3Y,10Y}(부호 있음) · face_*
    `/api/series/{3Y,10Y}`                        IRS par 금리(%) — Main 보드의 그 계열

★CSV 는 리포에 들어 있고 금리는 라우트에서 받는다. 금리까지 여기서 굽는 이유는
 **축이 하나**여야 하기 때문이다 — 그림 셋이 같은 시간축을 쓰는데 원천이 둘이면
 ▲▼ 가 금리선 위에 안 앉는 날이 생긴다.

## 규칙은 **등록된 그 함수**가 진다 — 여기서 다시 만들지 않는다

보유 경로는 `app.sleeve` 의 함수를 **그대로 불러** 돌린다:

    `band_width` · `clip_to_band` · `MIN_TICKET` · `BAND_FRAC` · `BAND_FROM`

그 모듈 머리가 적어 둔 까닭이 이것이다 — 「같은 수를 두 곳이 유도하면 한쪽만
고치게 된다 — 그래서 **한 곳**이다」. 이 스크립트는 그 한 곳을 부르는 두 번째
호출부이고, 규칙은 한 글자도 안 옮겼다. 모멘텀 규칙은 **동결**이다(재적합 없음).

⚠**「거래」의 정의**는 등록 규칙의 `trade` 깃발이다 — `abs(order) >= MIN_TICKET`
 (1억). 그리고 **그 날에만 보유가 움직인다**: 최소 티켓 밑은 호가 단위를 못
 이기므로 친 적이 없고, 안 친 움직임을 경로에 쌓으면 「보유가 바뀐 날」과 「친
 날」이 갈려 이 면의 ▲▼·거래 기록·막대가 서로 다른 집합을 말한다.
 ★원장이 그 가드를 가지고 있다는 것이 실측이다(2026-12-02 대사):

     가드 켬   3Y −1.85억 · 10Y −5.74억     ← 원장 −1.91 · −5.30 에 가장 가깝다
     가드 끔   3Y −0.94억 · 10Y −5.10억

## 자기 점검

`band` 의 마지막 값이 라이브 payload 의 `standalone.legs[].band` 와 같아야 한다 —
실측 **734,011,567 ↔ 734,011,688원**(121원). 딱 안 맞는 까닭은 CSV 가 pv01 을
정수로 반올림해 적기 때문이고(28,268 ↔ 28,268.267), 상대오차 1.6e-7 이다. 그보다
크게 벌어지면 CSV 가 라이브 경로와 다른 날을 보고 있다는 뜻이다 —
`backend/tests/test_momentum_sleeve_history.py` 가 그 등식을 잰다.
"""
from __future__ import annotations

import csv
import datetime as dt
import json
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "backend"
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from app import sleeve as sl                                # noqa: E402

CSV_PATH = BACKEND / "output" / "sleeve_execution_daily.csv"
#: **실제로 친 것**의 기록 — 아침 주문표가 남긴다(`app/sleeve.py::LEDGER_PATH`).
#: 되돌려 세운 경로(위)와 **다른 것**이다: 이쪽은 사건이고 저쪽은 재현이다.
LEDGER_PATH = BACKEND / "output" / "sleeve_daily_ledger.json"
OUT_PATH = ROOT / "src" / "momentum" / "history.json"
SERIES_BASE = "http://localhost:8200"
TENORS = ("3Y", "10Y")


class _Frame:
    """`band_width` 가 쓰는 만큼의 프레임 — `.index` 와 `.at[d, k]` 뿐이다.

    pandas 를 안 들이는 이유: 이 스크립트가 읽는 것은 CSV 한 장이고, 그 두 쓰임을
    위해 프레임을 만들면 굽기가 집행 레인의 의존성을 통째로 끌고 온다.
    """

    def __init__(self, cols: dict[str, dict[str, float]], index: list[str]) -> None:
        self._c = cols
        self.index = index

    class _At:
        def __init__(self, c: dict[str, dict[str, float]]) -> None:
            self._c = c

        def __getitem__(self, key: tuple[str, str]) -> float:
            d, k = key
            return self._c[k][d]

    @property
    def at(self) -> "_Frame._At":
        return _Frame._At(self._c)


class _Lane:
    """`band_width`·`_face_ref` 가 레인 모듈에서 보는 것은 `LEG_T` 하나다."""

    LEG_T = TENORS


def read_path() -> tuple[list[str], dict[str, dict[str, float]], dict[str, dict[str, float]]]:
    """집행 레인의 CSV → 날짜축 · 순 DV01 · 실측 pv01."""
    dv: dict[str, dict[str, float]] = {k: {} for k in TENORS}
    pv: dict[str, dict[str, float]] = {k: {} for k in TENORS}
    dates: list[str] = []
    with CSV_PATH.open(encoding="utf-8-sig", newline="") as fh:
        for row in csv.DictReader(fh):
            d = (row.get("") or row.get("date") or "").strip()
            if not d:
                continue
            dates.append(d)
            for k in TENORS:
                dv[k][d] = float(row[f"dv01_{k}"])
                pv[k][d] = float(row[f"pv01_{k}"])
    return dates, dv, pv


def fetch_rates(dates: set[str]) -> dict[str, dict[str, float]]:
    """IRS par 금리(%) — Main 보드가 읽는 그 라우트. 축에 있는 날만 담는다."""
    out: dict[str, dict[str, float]] = {}
    for k in TENORS:
        url = f"{SERIES_BASE}/api/series/{k}?res=full"
        with urllib.request.urlopen(url, timeout=60) as r:   # noqa: S310
            blob = json.load(r)
        out[k] = {p["t"]: float(p["v"]) for p in blob["points"]
                  if p["t"] in dates and p.get("v") is not None}
    return out


def _rereg_start() -> str:
    """재등록이 시작하는 날 — **레인 모듈의 상수**다.

    임포트는 함수 안이다(`app/sleeve.py::_lane` 과 같은 사정 — 그 모듈이 뜰 때
    CSV·외부 폴더를 읽는다). 굽기는 오프라인이라 실패하면 시끄럽게 실패하는 쪽이
    맞다: 이 날짜를 못 가져오면 면의 「등록 후」가 통째로 틀린 창을 센다.
    """
    from scripts import sleeve_monitor as sm

    return sm.REREG_START


def read_ledger() -> list[dict]:
    """**실제로 친 것** — 원장을 면이 읽을 모양으로 옮긴다. 셈하지 않는다.

    `signed_face` 가 그날 끝난 **보유**이고(`sleeve_daily` 가 적는 것이 목표가
    아니라 보유다 — `app/sleeve.py::_legs` 의 `heldAfter` 주석), `order` 가 그날
    **친 크기**다. 둘 다 체결이지 주문 의향이 아니다.

    ⚠`registration` 이 줄마다 다르다 — `void-2026-09-15` 은 **무효가 된 등록**의
     이력이고 채점되지 않는다(`scripts/sleeve_monitor.py:60-73`). 살아 있는 등록은
     `scored: true` 가 붙은 줄들이다. 면이 「등록 후」를 가를 때 **그 깃발**을 보고,
     날짜를 이름표에서 뜯어내지 않는다.
    """
    if not LEDGER_PATH.exists():
        return []
    rows = json.loads(LEDGER_PATH.read_text(encoding="utf-8")).get("rows") or []
    out = []
    for r in rows:
        legs = r.get("legs") or {}
        out.append({
            "date": r["date"],
            "run": r.get("run"),
            "scored": bool(r.get("scored")),
            "registration": r.get("registration"),
            "legs": {k: {
                "dv01": v.get("dv01"),
                "pv01": v.get("pv01"),
                # 그날 끝난 보유(₩, 부호 있음) — 내일의 「어제」가 이 값이다.
                "heldFace": v.get("signed_face"),
                # 친 크기(₩, 부호 있음). 옛 줄은 밴드 전이라 `delta` 가 그 자리다.
                "order": v.get("order", v.get("delta")),
            } for k, v in legs.items()},
        })
    return out


def build() -> dict:
    dates, dv, pv = read_path()
    rates = fetch_rates(set(dates))

    # ★규칙은 **CSV 축 전부**에서 돈다 — 라이브 경로가 보는 축이 그것이다
    #  (`build_sheet` 의 `ix` 는 `net_dv`·`rp` 둘 다 이 CSV 라 전 행이 남는다).
    #  금리가 없는 날(휴일 유령 행 열두 개)을 여기서 빼면 밴드의 **누적 평균**이
    #  달라져 라이브 값과 어긋난다 — 실측으로 32만원 벌어졌다.
    net_dv = _Frame(dv, dates)
    rp = _Frame(pv, dates)
    lane = _Lane()

    held: dict[str, dict[str, float]] = {k: {} for k in TENORS}
    target: dict[str, dict[str, float]] = {k: {} for k in TENORS}
    bands: dict[str, float] = {}
    trades: list[dict] = []
    prev = {k: 0.0 for k in TENORS}
    for d in dates:
        # 폭은 하루에 하나다(테너를 안 가린다 — `_legs` 가 그렇게 부른다).
        band = sl.band_width(lane, net_dv, rp, d, 1.0)
        bands[d] = band
        for k in TENORS:
            dv01 = dv[k][d]
            pv01 = pv[k][d]
            side = 1 if dv01 > 0 else (-1 if dv01 < 0 else 0)
            face = (abs(dv01) / pv01 * 1e8) if pv01 else 0.0
            signed = face * side
            order = sl.clip_to_band(signed - prev[k], band)
            # ★**최소 티켓 밑은 못 친다** — 그래서 보유도 안 움직인다. `_legs` 는
            #  `heldAfter = prev + order` 를 적고 `trade` 를 따로 세는데, 그러면 한 번도
            #  치지 않은 티켓 미만의 움직임이 보유 경로에 쌓인다. 그 경로를 그리면
            #  「보유가 바뀐 날」과 「친 날」이 달라져 이 면의 ▲▼·거래 기록·막대가
            #  서로 다른 집합을 말한다. 여기서는 **친 날에만** 보유가 움직인다.
            #  ⇒ 실측 대사(2026-12-02): 이 경로의 보유가 원장의 `signed_face` 와
            #     3Y −1.85억 ↔ −1.91억 · 10Y −5.74억 ↔ −5.30억 로 맞는다. 티켓 가드를
            #     빼면 −0.94·−5.10 으로 더 벌어진다 — 원장 쪽이 이 가드를 가졌다는 뜻이다.
            hit = abs(order) >= sl.MIN_TICKET
            if not hit:
                order = 0.0
            after = prev[k] + order
            if hit:
                trades.append({
                    "date": d, "tenor": k,
                    "faceFrom": round(prev[k], 2), "faceTo": round(after, 2),
                    # 액면 → DV01 은 `_legs` 의 식을 되돌린 것이다(face = |dv01|/pv01·1e8).
                    "dv01From": round(prev[k] * pv01 / 1e8, 2),
                    "dv01To": round(after * pv01 / 1e8, 2),
                    "order": round(order, 2),
                    # 고시가 없는 날(휴일 유령 행 열두 개)은 **없는 것**이다 — 0 도 아니고
                    # 이웃 날의 값도 아니다. 화면이 «—» 로 적는다.
                    "rate": rates[k].get(d),
                    # 방향 전환이냐 크기 조정이냐 — 부호가 바뀌었으면 전환이다.
                    "flip": (prev[k] < 0 < after) or (after < 0 < prev[k]) or prev[k] == 0.0,
                })
            target[k][d] = round(signed, 2)
            held[k][d] = round(after, 2)
            prev[k] = after

    # ★축은 **CSV 전부**다 — 그림 셋과 ▲▼·거래 기록이 **같은 집합**을 말해야 한다.
    #  금리가 없는 열두 날을 축에서 빼면 그 날의 거래가 표에서만 사라져
    #  「보유가 바뀐 날 = 거래한 날」이 깨진다. 금리는 그 날만 `null` 이고
    #  (라이브러리의 빈칸) 표는 «—» 로 적는다.
    axis = list(dates)
    return {
        "generated": dt.date.today().isoformat(),
        "source": {
            "path": "backend/output/sleeve_execution_daily.csv",
            "fields": "dv01_{3Y,10Y} · pv01_{3Y,10Y}",
            "rates": "/api/series/{3Y,10Y}?res=full · points[].v (%)",
            "rule": "app/sleeve.py::band_width · clip_to_band · MIN_TICKET",
        },
        "tenors": list(TENORS),
        #: ★**살아 있는 등록이 시작하는 날** — 레인의 상수를 그대로 싣는다
        #:  (`scripts/sleeve_monitor.REREG_START`). 면이 「등록 후」를 가르는 선이
        #:  이것이고, 화면에도 시험에도 **날짜 글자를 적지 않기 위해** 여기 온다.
        #:  옛 동결일(2026-09-15)은 그날부터 **무효**라 성적의 경계가 아니다.
        "reregStart": _rereg_start(),
        "bandFrac": sl.BAND_FRAC,
        "bandFrom": sl.BAND_FROM,
        "minTicket": sl.MIN_TICKET,
        "dates": axis,
        "rate": {k: [rates[k].get(d) for d in axis] for k in TENORS},
        "dv01": {k: [dv[k][d] for d in axis] for k in TENORS},
        "pv01": {k: [pv[k][d] for d in axis] for k in TENORS},
        "targetFace": {k: [target[k][d] for d in axis] for k in TENORS},
        "heldFace": {k: [held[k][d] for d in axis] for k in TENORS},
        #: 보유 **순 DV01**(₩/bp, 부호 있음) — 그림 ⓑ 의 막대. 액면 ↔ DV01 은 `_legs` 의 식.
        "heldDv01": {k: [round(held[k][d] * pv[k][d] / 1e8, 2) for d in axis]
                     for k in TENORS},
        "band": [round(bands[d], 2) for d in axis],
        #: 라이브 payload 의 `standalone.legs[].band` 와 맞대는 자리(모듈 머리 §자기 점검).
        "bandLast": round(bands[dates[-1]], 2),
        "trades": trades,
        #: **실제로 친 것**(사건) — 위 `trades` 는 규칙을 되돌려 세운 재현이다.
        #: 둘은 섞지 않는다: 면이 구간마다 어느 쪽을 쓰는지 말할 수 있어야 한다.
        "ledger": read_ledger(),
    }


if __name__ == "__main__":
    blob = build()
    text = json.dumps(blob, ensure_ascii=False, separators=(",", ":"))
    if "--stdout" in sys.argv:
        sys.stdout.write(text)
    else:
        OUT_PATH.write_text(text + "\n", encoding="utf-8")
        print(f"{OUT_PATH}  {len(text):,} bytes  "
              f"{len(blob['dates'])} days  {len(blob['trades'])} trades  "
              f"band[-1]={blob['band'][-1]:,.0f}")
