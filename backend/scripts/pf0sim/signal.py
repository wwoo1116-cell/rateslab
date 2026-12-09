# -*- coding: utf-8 -*-
"""경로 위에서 **전략 규칙을 날마다 다시 돌린다** → 다리별 DV01 표.

세 슬리브가 각자 제 주기로 돈다 [OWNER 2026-12-03]:

    RV        **월초 첫 영업일** — 크레딧 싼 3칸 매수 vs 국고, IRS 테너 매칭 헤지
    MR        25계열이 **제 z 규칙**으로 (계열마다 lookback·문턱이 다르다)
    Momentum  등록 50/50(추세 0.5 + 네 테마 0.125) — **날마다**

돌려주는 모양은 이 리포에 이미 있는 PF0 계약이다: `{instrument_key: [날마다 DV01]}`.
그 DV01 에 `price.py` 의 단위 손익을 곱하면 슬리브 일별 손익이 선다.

## 세 군데 덫 — 다 밟아 봤다

1. `momentum_irs_legs._RUNS` 의 **열쇠에 series 가 없다**(`(signal, vol_window,
   external)` 뿐). 안 비우면 역사로 돈 북이 시뮬 호출에 그대로 돌아와 **경로가
   역사와 똑같아 보인다.** `_RUNS` 를 비우고, 받은 리스트는 깊은 사본을 쓴다
   (`_SERIES` 가 **같은 객체**를 내준다).
2. `adapter_rv.picks` 는 「그 달의 **마지막 행**」을 결정일로 본다 — 토요일 한 줄이
   끼면 그 토요일이 결정일이 된다. 그래서 `curves.sim_frames` 가 **영업일만** 붙인다.
3. MR 의 캐리는 자료 밖에서 `None → 0` 이 된다. 그래서 `carry=None` 으로 돌린다 —
   **캐리는 엔진이 다리에서 이미 센다.** 둘 다 세우면 두 번 먹는다.

## ⚠네 테마 부호는 지평 내내 **얼어 있다**

`momentum_irs_books.signals` 가 테마를 `ffill` 하므로 시뮬 날짜는 마지막 관측
부호를 그대로 받는다. 거시 사본(`macro_themes_daily.csv`)을 미래로 늘리지 않는
한 그렇다 — 늘리면 내가 거시를 예측한 것이 된다. ⇒ 모멘텀 등록 가중의 **절반**은
부호가 고정이고 변동성 타깃의 `scale` 만 움직인다. 화면이 이 사실을 가정으로 적는다.
"""
from __future__ import annotations



from functools import lru_cache

from . import curves

#: MR 계열 하나의 명목(원/bp of 그 계열 값) — `mrplan.NOTIONAL`.
MR_NOTIONAL = 1_000_000.0
FUT_TENOR = {"KTB3": "3Y", "KTB10": "10Y"}


# ── MR ─────────────────────────────────────────────────────────────────────

def mr_leg_dv01(sid: str, kind: str, hold: float) -> dict[str, float]:
    """계열의 보유 → **다리별 DV01**(원/bp). `main._attach_leg_recon` 의 그 산술.

        값 v = 다리0 − 다리1 (bp) · 손익 = hold x N x dv
        PF0 규약(손익 = -DV01 x dbp) 으로 옮기면 DV01(다리0) = -hold.N …

    플라이는 값이 `2x벨리 - 윙` 이라 벨리의 DV01 이 **두 배**다. 스프레드·플라이의
    DV01 합이 0 인 것이 DV01 중립을 눈으로 보이는 자리다.
    """
    n = MR_NOTIONAL * float(hold)
    ts = sid.split("-")[1:]
    if kind == "bss":
        t = ts[0]
        return {"IRS:" + t: -n, "KTB:" + t: n}
    if kind == "fsw":
        t = ts[0]
        return {"IRS:" + t: -n, "FUT:" + t: n}
    if kind == "fut":
        return {"FUT:" + FUT_TENOR[ts[0]]: -n}
    if kind == "irc":
        short, long = ts
        return {"IRS:" + long: -n, "IRS:" + short: n}
    if kind == "irf":
        sw, belly, lw = ts
        out = {"IRS:" + belly: -2.0 * n}
        for t in (sw, lw):
            out["IRS:" + t] = out.get("IRS:" + t, 0.0) + n
        return out
    raise KeyError("{}: 모르는 종류 {}".format(sid, kind))


def mr_value(sid: str, kind: str, path, i: int, mkt: dict) -> float:
    """시뮬 영업일 `i` 의 계열 값(bp) — `mrseries` 의 정의 그대로.

    25계열 전부 기준일에서 실제 값과 **한 자도 안 틀리게** 재현된다(시험이 잰다).
    """
    ts = sid.split("-")[1:]
    if kind == "bss":
        t = ts[0]
        return (curves.irs_pct(path, i, t, mkt)
                - curves.bond_pct(path, i, "KTB", t, mkt)) * 100.0
    if kind == "irc":
        short, long = ts
        return (curves.irs_pct(path, i, long, mkt)
                - curves.irs_pct(path, i, short, mkt)) * 100.0
    if kind == "irf":
        sw, belly, lw = ts
        return (2 * curves.irs_pct(path, i, belly, mkt)
                - curves.irs_pct(path, i, sw, mkt)
                - curves.irs_pct(path, i, lw, mkt)) * 100.0
    if kind == "fut":
        return curves.implied_pct(path, i, FUT_TENOR[ts[0]], mkt) * 100.0
    if kind == "fsw":
        t = ts[0]
        return (curves.irs_pct(path, i, t, mkt)
                - curves.implied_pct(path, i, t, mkt)) * 100.0
    raise KeyError(sid)


@lru_cache(maxsize=1)
def _mr_history_cached() -> tuple:
    """프로세스 메모 + **디스크 캐시** [W-P2 2026-12-03].

    ★실측으로 이게 주문형 런의 제일 큰 몫이었다: 식은 상태 **66초**, 더운 상태
     5.8초(25계열을 `_mr_plan_leg` 로 다시 값매긴다). 그런데 입력이 `.cache/
     mr-plan-1y-*.json` **내용뿐**이라 결정적이다 ⇒ 그 내용의 해시를 열쇠로
     디스크에 재운다. 계획면을 다시 구우면 해시가 갈려 자동으로 다시 센다.

    ⚠**실패는 안 적는다** — 터진 계산을 캐시에 넣으면 다음 굽기가 그 거짓을
     조용히 재사용한다(`price.cached_leg` 머리의 그 판례).
    """
    import hashlib
    import json
    from pathlib import Path

    cache = Path(__file__).resolve().parents[2] / ".cache"
    files = sorted(cache.glob("mr-plan-1y-*.json"))
    h = hashlib.sha256()
    for f in files:
        h.update(f.name.encode("utf-8"))
        h.update(f.read_bytes())
    out_dir = cache / "pf0sim-mrhist"
    hit = out_dir / (h.hexdigest()[:32] + ".json")
    if hit.is_file():
        rows = json.loads(hit.read_text(encoding="utf-8"))
        return tuple({**r, "dirs": tuple(r["dirs"])} for r in rows)
    rows = _mr_history_read()
    out_dir.mkdir(parents=True, exist_ok=True)
    tmp = hit.with_suffix(".tmp")
    tmp.write_text(json.dumps([{**r, "dirs": list(r["dirs"])} for r in rows]),
                   encoding="utf-8")
    tmp.replace(hit)
    return tuple(rows)


def mr_history() -> list[dict]:
    """25계열의 **역사**(날짜·값·종류·노브) — 경로마다 다시 안 읽는다.

    돌려주는 것은 **얕은 사본**이다: 호출부가 사전을 손대도 메모가 안 썩는다.
    """
    return [dict(r) for r in _mr_history_cached()]


def _mr_history_read() -> list[dict]:
    """실제로 읽는 쪽 — 위 메모가 감싼다."""
    import json
    from pathlib import Path

    from app import main as am
    from app import mr as mr_mod

    kinds = {s: kd for s, _lab, kd in mr_mod.SERIES}
    cache = Path(__file__).resolve().parents[2] / ".cache"
    out = []
    for f in sorted(cache.glob("mr-plan-1y-*.json")):
        row = json.loads(f.read_text(encoding="utf-8")).get("payload") or {}
        sid, cond = row.get("id"), row.get("cond")
        if not sid or not cond:
            continue
        #: ★시뮬은 **거래하는 아홉**만 돈다 [OWNER 2026-12-09] — 재기만 하는
        #:  열여섯을 시뮬이 돌리면 「거래 안 하는 것의 손익」이 경로에 들어온다.
        #:  근거는 `app/mr.py::TRADED_KINDS` 머리에.
        if not mr_mod.is_traded(kinds[sid]):
            continue
        leg = am._mr_plan_leg(sid, cond, accounting=False)
        out.append({"id": sid, "kind": kinds[sid], "cond": cond,
                    "dates": list(leg["dates"]), "vals": list(leg["vals"]),
                    "dirs": tuple(mr_mod.dirs_for(kinds[sid])["allowed"])})
    #: 캐시는 스물다섯을 굽고(화면이 전부 읽는다) 여기서 아홉으로 줄어든다.
    #: 그래서 세는 수는 **거래하는 계열 수**다 — 25 를 박아 두면 유니버스가
    #: 바뀌는 날 「캐시를 다시 구워라」라는 **엉뚱한 지시**가 나온다.
    if len(out) != len(mr_mod.TRADED_IDS):
        raise SystemExit("거래 MR 계열이 {}개예요 — {}개가 아니면 계획면 캐시를 "
                         "다시 구워 주세요(`/api/mr/plan`)."
                         .format(len(out), len(mr_mod.TRADED_IDS)))
    return out


def mr_dv01(hist: list[dict], path, mkt: dict) -> tuple[dict, dict]:
    """25계열을 경로 위에서 다시 돌린다 → (`{다리: [DV01]}`, 진단).

    규칙은 `app/mrbacktest.simulate` **그 함수**다 — z 규칙을 다시 적지 않는다.
    """
    from app import mrbacktest as mrbt

    n = len(path.steps)
    dv: dict[str, list[float]] = {}
    moved, traded = 0, 0
    for s in hist:
        sim_v = [mr_value(s["id"], s["kind"], path, i, mkt) for i in range(n)]
        if max(sim_v) - min(sim_v) > 1e-9:
            moved += 1
        dates = s["dates"] + [d.isoformat() for d, _c, _f in path.steps[1:]]
        vals = s["vals"] + sim_v[1:]
        c = s["cond"]
        r = mrbt.simulate(dates, vals, lookback=int(c["lookback"]),
                          entry_z=float(c["entryZ"]), exit_z=float(c["exitZ"]),
                          stop_z=float(c["stopZ"]), cost_bp=0.0,
                          notional=MR_NOTIONAL, allow_dirs=s["dirs"],
                          entry_mode=str(c["entryMode"]), carry=None)
        pts = r["points"]
        holds = [pts[len(s["dates"]) - 1 + i]["hold"] for i in range(n)]
        if len(set(holds)) > 1:
            traded += 1
        for i, h in enumerate(holds):
            for k, v in mr_leg_dv01(s["id"], s["kind"], h).items():
                dv.setdefault(k, [0.0] * n)[i] += v
    return dv, {"seriesMoved": moved, "seriesTraded": traded, "series": len(hist)}


# ── Momentum ───────────────────────────────────────────────────────────────

def mom_dv01(path, mkt: dict) -> tuple[dict, dict]:
    """등록 IRS 50/50 을 경로 위에서 다시 돌린다 → (`{IRS:3Y|10Y: [DV01]}`, 진단)."""
    from app import momentum as mo
    from scripts import momentum_irs_books as mib
    from scripts import momentum_irs_evaluate as mie
    from scripts import momentum_irs_legs as ml
    from scripts.pf0.adapter_momentum import BOOKS, BW

    real = mie.load_irs_series(end=None)
    hist_n = len(real["3Y"][0])
    # ★`load_irs_series` 는 **날짜 리스트 하나를 두 테너가 공유한다** — 깊은 사본도
    #  그 공유를 그대로 베낀다(memo). 거기에 테너마다 붙이면 날짜가 **두 번** 들어가
    #  날짜가 값보다 길어지고 `ctabacktest` 가 `vol[j]` 에서 터진다(실측 2026-12-03).
    #  ⇒ 사본을 안 쓰고 **새 리스트를 세운다.**
    add_dates = [d.isoformat() for d, _c, _f in path.steps[1:]]
    ser = {k: (list(real[k][0]) + add_dates,
               list(real[k][1]) + [-curves.irs_pct(path, i + 1, k, mkt) * 100.0
                                   for i in range(len(add_dates))])
           for k in ("3Y", "10Y")}
    ml._RUNS.clear()                           # ★열쇠에 series 가 없다
    sig = mib.registered_signals(ser)
    books = {"trend": ml._book(ser, signal=mo.SIGNAL, vol_window=mo.VOL_WINDOW),
             **mib.macro_books(ser, sig, mo.VOL_WINDOW)}
    ml._RUNS.clear()
    dates = [str(x)[:10] for x in books["trend"]["dates"]]
    at = {d: i for i, d in enumerate(dates)}
    n = len(path.steps)
    dv = {"IRS:3Y": [0.0] * n, "IRS:10Y": [0.0] * n}
    for i, (d, _c, _f) in enumerate(path.steps):
        j = at.get(d.isoformat())
        if j is None:
            raise RuntimeError("모멘텀 북에 {} 가 없어요".format(d))
        for k in ("3Y", "10Y"):
            dv["IRS:" + k][i] = sum(BW[b] * books[b]["pos"][k][j] / 100.0
                                    for b in BOOKS)

    # ★★위험 예산을 **기준일에 묶는다** — 경로가 결정적이라 실현변동성이 없다.
    #
    # 이 슬리브는 두 층이 **실현변동성으로 나눈다**(`ctabacktest.book_simulate`):
    # 계약마다 `신호/σ_계약`, 그 위에 `목표/σ_북`. 그런데 이 레인의 경로는 영업일
    # 직선 램프라 **날마다 같은 폭**이 움직인다 ⇒ 두 σ 가 함께 0 으로 가고 배율이
    # 터진다. 실측 2026-12-03: 지평 끝 DV01 이 1.1e19원/bp, 북 손익이 1.8e19원.
    # 「변동성이 낮으니 더 걸어라」가 **없는 변동성**에 걸린 것이다.
    #
    # 고치는 자리는 모형이 아니라 **크기**다: 총위험(|DV01| 합)을 마지막 실제
    # 자료일 값에 묶고, 테너 사이의 **배분과 부호는 날마다 다시 돌게** 둔다.
    # ⇒ 신호는 재실행되고 레버리지는 지어내지 않는다. 이 동결은 **가정이다**
    #  (화면이 그렇게 적는다). `allocate.weights` 가 C 의 배율에 3배 천장을
    #  두는 것과 같은 사상이다.
    g0 = sum(abs(dv[k][0]) for k in dv)
    lev = 1.0
    for i in range(n):
        g = sum(abs(dv[k][i]) for k in dv)
        f = (g0 / g) if g > 0 else 0.0
        lev = max(lev, 1.0 / f if f > 0 else 1.0)
        for k in dv:
            dv[k][i] *= f
    changed = sum(1 for i in range(1, n)
                  if any(abs(dv[k][i] - dv[k][i - 1]) > 1.0 for k in dv))
    return dv, {"histBars": hist_n, "daysWithChange": changed,
                "macroSignsFrozen": True, "grossFrozenAtBase": True,
                "rawLeverageAvoided": round(lev, 1)}


# ── RV ─────────────────────────────────────────────────────────────────────

def rv_dv01(path, mkt: dict) -> tuple[dict, dict]:
    """월초 규칙을 경로 위에서 다시 돌린다 → (`{다리: [DV01]}`, 진단).

    고르기는 `adapter_rv.picks` **그 함수**이고 헤지 쪼개기도 `hedge_split` 이다.
    """
    from app import creditmatrix as cm
    from scripts.pf0 import adapter_rv as arv

    cr, _ir = curves.sim_frames(path, mkt)
    # ★결정일이 **기준일 이전**인 고르기는 «역사 표»로 낸다.
    #
    #  까닭: `_spreads` 의 우주 필터가 `notna().sum() >= 253` 으로 **표 전체**를
    #  본다. 미래 행 121개를 붙이면 그 셈이 늘어 종전에 못 들던 (섹터,만기) 가
    #  들어오고, 그게 **2026-11-30 의 결정을 소급해 바꾼다**(실측: 출발 북이
    #  BD:1Y·CB1:5Y·CB1:10Y 에서 BD:9M·BD:2.5Y·CARD:5Y 로 갈렸다).
    #  출발은 「마지막 자료일의 실제 포지션」이어야 한다는 지시의 그 자리다.
    hist_cr = cr.loc[[d for d in cr.index if d <= mkt["asof"]]]
    chosen = dict(arv.picks(hist_cr))
    for d, v in arv.picks(cr).items():
        if d > mkt["asof"]:
            chosen[d] = v
    n = len(path.steps)
    dv: dict[str, list[float]] = {}
    held, rebals, decided = None, 0, 0
    sim_dates = {d.isoformat(): i for i, (d, _c, _f) in enumerate(path.steps)}
    for d in cr.index:
        if d in chosen:
            if d in sim_dates:
                decided += 1
                if held is not None and chosen[d] != held:
                    rebals += 1
            held = chosen[d]
        i = sim_dates.get(d)
        if i is None or held is None:
            continue
        for sector, tenor, _pct in held:
            years = cm.TENOR_YEARS[tenor]
            dv.setdefault("CREDIT:{}:{}".format(sector, tenor),
                          [0.0] * n)[i] += arv.UNIT_DV01
            for itn, w in arv.hedge_split(years):
                dv.setdefault("IRS:" + itn, [0.0] * n)[i] -= arv.UNIT_DV01 * w
    return dv, {"decisionDates": decided, "picksChanged": rebals,
                "lastPicks": ["{}:{}".format(s, t) for s, t, _p in (held or [])]}
