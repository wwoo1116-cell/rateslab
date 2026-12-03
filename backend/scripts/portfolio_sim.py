# -*- coding: utf-8 -*-
"""Portfolio Trading / **시뮬레이션** 모드의 오프라인 굽기 (2026-12-03).

    python backend/scripts/portfolio_sim.py            # 굽고 쓴다
    python backend/scripts/portfolio_sim.py --stdout   # 안 쓰고 내보낸다

→ `src/data/portfolio-sim.json`.

## 난수는 **없다.** 시나리오 넷이 각자 한 경로다

앞판은 정상 블록 부트스트랩(「방법 2」)이었고 [OWNER 2026-12-03] 가 그것을
물렸다. 경로 수·분위수·손실확률 같은 말은 이 파일에 한 자도 없다. 대신
Rateslab **시뮬레이션 엔진의 시나리오 넷**을 그대로 쓴다
(`src/sim/scenario.ts:281-287`·`:338-351`):

    base  +30bp · bull −50bp · bear +100bp · crisis +250bp
    넷이 공유: 앵커 3Y · 180 달력일 · ramp · 스프레드 0 · 금통위 이벤트 없음

⚠같은 이름이 `src/lab/scenario/presets.ts`(정책금리 수준, crisis = −50bp)와
 **옛 이 파일**(2022 역사 창)에도 있다. 그 둘은 이 레인의 케이스가 아니다.

## 값은 **엔진이** 낸다 — `/api/simulate`

`irs_pricer` 의 시뮬 엔진(`POST /api/simulate` 의 몸통인 `run_simulation`)으로
다리마다 **단위 포지션 하나**를 180일 경로에 재워 일별 손익을 받는다. 백테스트
엔진(`app/backtest.py`)과 **다른 가격기이고 그게 설계다** — 저쪽은 경로 시뮬을
일부러 뺀 포트다(`engine_port`·`valuation_port`). 둘을 합치지 않는다.

다리마다 따로 돌리는 까닭: 실측 2026-12-03 — 스왑+채권+선물을 한 요청으로 돈
끝값과 하나씩 돈 끝값의 합이 **0.0000원** 차이다(NPV 가 명목에 선형). 그래서
다리마다 한 번 돌려 두면 **16조합 × 25주를 엔진 재실행 없이** 세운다.

★**국채선물·퓨처스왑이 엔진에서 값이 난다.** 옛 `whyNotMethod1` 은 「FUT 2 ·
 FSW 2 가 국채선물 내재금리를 요구하는데 그건 커브 인자가 아니다」라고 적고
 거기서 멈췄다. 엔진에는 선물 쪽이 있다 — `bondType: "futures"` 가
 `tenor`·`mtmYield`(벤더 내재금리)·명목·방향만 받아 **KRX 표준물을 폐형으로
 다시 값매김한다**(`simulation/futures_pricing.py`, 컨벡시티 포함·SQL 0회).
 필요한 것은 모형이 아니라 **기준일 내재금리 한 수**였고 그건 자료다
 (`app/futures.py`). ⇒ 25계열 전부 엔진이 값을 낸다. `engineNote` 는 전부 비었다.

## 무엇이 **동적**인가 — 슬리브 안까지 다시 돈다

    슬리브 안   RV 월초 · MR 25계열 제 z 규칙 · 모멘텀 날마다 (`pf0sim/signal.py`)
    슬리브 사이  **주마다** 사전 변동성 동일 · 무거래 버퍼 2.5%p · 낙폭 스톱

주 경계는 `pf0/allocate.week_starts` 가 **실제 영업일 달력**의 ISO 주로 가른다 —
`i // 5` 로 세면 한국 휴일이 든 주가 어긋난다(실측: 역사 창에서 744영업일에
ISO 주 첫 영업일이 160개다 — 5일로 나눈 148.8 이 아니다).

## 판정 자는 **칼마**다 — 샤프는 이 면에 없다 [지시]

    Calmar = 연손익 ÷ |최대낙폭|   (둘 다 원)
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "backend"
OUT_PATH = ROOT / "src" / "data" / "portfolio-sim.json"

BARS = 252
KEYS = ["rv", "mr", "momentum"]
#: 조합 넷 — (방법, 변동성 타이밍, 스톱).
COMBOS = (("A", False, True), ("A", False, False),
          ("C", True, True), ("C", True, False))
DEFAULT_COMBO = "A|stop"


def _plain(obj):
    """`**강조**` → `강조`. 화면은 마크다운을 안 그린다."""
    if isinstance(obj, str):
        return re.sub(r"\*\*(.+?)\*\*", r"\1", obj)
    if isinstance(obj, list):
        return [_plain(x) for x in obj]
    if isinstance(obj, dict):
        return {k: _plain(v) for k, v in obj.items()}
    return obj


def canonical(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def digest(body: dict) -> str:
    return hashlib.sha256(
        canonical({k: v for k, v in body.items() if k != "hash"}).encode("utf-8")
    ).hexdigest()


def mdd_of(daily: list[float]) -> float:
    """최대낙폭 — **양수**로 돌려준다. 내보낼 때 부호를 뒤집는다(손실이므로)."""
    run = peak = out = 0.0
    for x in daily:
        run += x
        peak = max(peak, run)
        out = max(out, peak - run)
    return out


# ── 경로 하나 × 슬리브 셋 ──────────────────────────────────────────────────

def sleeve_paths(mkt, paths, hist) -> dict:
    """시나리오마다 세 슬리브의 **일별 손익 + 주간 DV01 진단**.

    엔진 호출은 (다리 × 시나리오)마다 한 번이고 디스크에 캐시된다.
    """
    from scripts.pf0sim import book, price, signal
    from scripts.pf0.adapter_rv import IRS_COL, IRS_YEARS

    base = dt.date.fromisoformat(mkt["asof"])
    irs_curves = [{"t": IRS_YEARS[k], "rate": mkt["irs"][k] / 100.0} for k in IRS_COL]
    out = {}
    calls = 0
    for p in paths:
        n = len(p.steps)
        dv = {}
        diag = {}
        dv["rv"], diag["rv"] = signal.rv_dv01(p, mkt)
        dv["mr"], diag["mr"] = signal.mr_dv01(hist, p, mkt)
        dv["momentum"], diag["momentum"] = signal.mom_dv01(p, mkt)
        keys_needed = sorted({k for s in KEYS for k, v in dv[s].items() if any(v)})
        unit = {}
        for key in keys_needed:
            unit[key] = price.cached_leg(book.leg_of(key, mkt, base), p, irs_curves)
            calls += 1
        daily, costs = {}, {}
        for s in KEYS:
            thin = {k: v for k, v in dv[s].items() if any(v)}
            daily[s], costs[s] = book.sleeve_daily(thin, unit, n)
        out[p.key] = {"path": p, "daily": daily, "dv01": dv, "diag": diag,
                      "cost": costs, "legs": keys_needed}
    out["_calls"] = calls
    return out


# ── 배분 층 ────────────────────────────────────────────────────────────────

def warmup(al) -> tuple[list[str], dict]:
    """창 앞에 붙이는 **실제 과거** 60영업일 — 첫 주의 σ 를 재기 위해서다.

    없으면 비중이 0 이고 경로가 「처음 한 달은 아무것도 안 들고 있었다」로
    시작한다 — 출발이 「마지막 자료일의 실제 포지션」이라는 지시와 어긋난다.
    """
    from scripts.portfolio_backtest import momentum_sleeve, mr_sleeve, rv_sleeve_factory

    mom, mr = momentum_sleeve(), mr_sleeve()
    rv_p, _b = rv_sleeve_factory()(1.0)
    rv_dates = [str(x) for x in rv_p.index]
    series = {"momentum": dict(zip(mom["dates"], mom["net"])),
              "mr": dict(zip(mr["dates"], mr["net"])),
              "rv": dict(zip(rv_dates, [float(x) for x in rv_p.to_numpy()]))}
    common = sorted(set(series["momentum"]) & set(series["mr"]) & set(series["rv"]))
    tail = common[-al.VOL_LOOKBACK:]
    return tail, {k: [series[k][d] for d in tail] for k in KEYS}


def run_combo(al, dates, daily, *, vol_timing, stop, since: int = 0) -> dict:
    """`since` = **워밍업 뒤 첫 칸**(= 지평의 첫날).

    비중은 **전 구간**에서 잰다(워밍업이 첫 주의 σ 를 주는 자리다). 그런데 손익과
    스톱은 **지평 안에서만** 센다 — 까닭 둘:

    1. 워밍업은 실제 과거이고 시나리오의 일부가 아니다. 거기서 스톱이 걸리면
       발동일이 `start` 보다 앞서고, 화면은 그걸 적을 자리가 없다.
    2. 슬리브 몫을 워밍업부터 세면 지평 밖 60봉이 끼어 `Σ bySleeve != total` 이
       된다(실측 2026-12-03: 1.84억 차이).

    ★그리고 배율은 `apply_stop` 과 **한 칸까지** 같아야 한다: 그 함수는 `hit` 을
     루프 안에서 세우므로 **발동일 그 자신은 안 줄인다**(`i > hit`). `i >= hit` 로
     적었더니 심은 결함이 스톱을 발동시킨 판에서 0.64% 가 갈렸다 — 그 결함이
     잡아 준 자리다.
    """
    w = al.weights(KEYS, dates, daily, buffer_pp=al.BUFFER_PP, vol_timing=vol_timing)
    pdates = dates[since:]
    pdaily = {k: daily[k][since:] for k in KEYS}
    pw = {k: w["w"][k][since:] for k in KEYS}
    pg = w["gross"][since:]
    st = al.apply_stop(KEYS, pdates, pdaily, pw, pg, enabled=stop)
    hit = st["stopAt"]
    by = {k: 0.0 for k in KEYS}
    for i in range(len(pdates)):
        mult = pg[i] * (al.STOP_SCALE if (hit is not None and i > hit) else 1.0)
        for k in KEYS:
            by[k] += pw[k][i] * pdaily[k][i] * mult
    return {"daily": st["daily"], "stopAt": hit, "stopDate": st["stopDate"],
            "w": w["w"], "resets": w["resets"], "skipped": w["skipped"],
            "bySleeve": by}


def weekly_shares(al, dates, w) -> tuple[list[dict], list[int]]:
    """주마다의 **위험 몫**(합 1) + 그 주의 첫 영업일 색인.

    ★몫으로 내보내는 까닭: 비중의 절대 크기는 σ 가 정해 주마다 다르고, 보는
     사람이 묻는 것은 「무엇이 몇 할인가」다. 화면에서 나누면 같은 산술이 두 곳에
     산다(`guards/screen-arithmetic`).
    """
    starts = al.week_starts(dates)
    rows = []
    for i in starts:
        tot = sum(w[k][i] for k in KEYS)
        rows.append({k: (w[k][i] / tot if tot > 0 else 1.0 / len(KEYS)) for k in KEYS})
    return rows, starts


# ── 굽기 ───────────────────────────────────────────────────────────────────

def build(verbose: bool = True) -> dict:
    from scripts.pf0 import allocate as al
    from scripts.pf0sim import price, shock, signal
    from scripts.pf0sim.curves import base_market, irs_pct

    t0 = time.time()
    mkt = base_market()
    asof = mkt["asof"]
    base = dt.date.fromisoformat(asof)
    paths = shock.all_paths(base)
    hist = signal.mr_history()
    t_sig = time.time()
    per = sleeve_paths(mkt, paths, hist)
    calls = per.pop("_calls")
    t_price = time.time()

    wdates, warm = warmup(al)
    pad = len(wdates)

    combos: dict[str, dict] = {}
    rows_log = []
    for mid, vt, stop_on in COMBOS:
        scen = []
        for p in paths:
            cell = per[p.key]
            dates = wdates + [d.isoformat() for d, _c, _f in p.steps]
            series = {k: warm[k] + cell["daily"][k] for k in KEYS}
            r = run_combo(al, dates, series, vol_timing=vt, stop=stop_on, since=pad)
            d_path = r["daily"]        # 이미 지평만이다
            shares, starts = weekly_shares(al, dates, r["w"])
            keep = [j for j, i in enumerate(starts) if i >= pad]
            weights = {k: [round(shares[j][k], 6) for j in keep] for k in KEYS}
            skipped = [i for i in r["skipped"] if i >= pad]
            resets = [i for i in r["resets"] if i >= pad]
            total = sum(d_path)
            mdd = mdd_of(d_path)
            ann = total * BARS / max(len(d_path), 1)
            stop_i = r["stopAt"]       # 경로 기준 색인이다(워밍업을 안 센다)
            cum, acc = [], 0.0
            for x in d_path:
                acc += x
                cum.append(round(acc, 2))
            # ★주마다의 **사연** — 화면에 그 주의 일을 적을 자리가 여기 하나다.
            #  재배분 꼬리표의 개수가 `reallocations` 와 **같아야** 한다(계약).
            reset_at, skip_at = set(resets), set(skipped)
            stop_week = None
            if stop_i is not None:
                for j in keep:
                    if starts[j] - pad <= stop_i:
                        stop_week = starts[j]
            rows = []
            for wn, j in enumerate(keep):
                i = starts[j]
                t = ("재배분" if i in reset_at
                     else "버퍼로 건너뜀" if i in skip_at else None)
                if stop_week == i:
                    t = "{} · 낙폭 스톱".format(t) if t else "낙폭 스톱"
                rows.append({"week": wn, "date": dates[i],
                             "irs10y": round(irs_pct(p, i - pad, "10Y", mkt), 4),
                             "trigger": t})
            assert sum(1 for r in rows if (r["trigger"] or "").startswith("재배분")) \
                == len(resets), "재배분 꼬리표 수가 reallocations 와 안 맞아요"
            assert all(len(weights[k]) == len(rows) for k in KEYS), \
                "주간 비중과 path 의 길이가 안 맞아요 — 화면이 조용히 잘린 그림을 그린다"
            scen.append({
                "key": p.key, "label": p.label,
                "shock": shock.shock_copy(p.key, p.label, p.shock_bp),
                "total": round(total, 2),
                "bySleeve": {k: round(r["bySleeve"][k], 2) for k in KEYS},
                "maxDrawdown": round(-mdd, 2),
                "calmar": (round(ann / mdd, 3) if mdd > 0 else None),
                "weights": weights,
                "daily": cum,
                "reallocations": len(resets),
                "bufferSkipped": len(skipped),
                "stopDate": r["stopDate"],
                "terminalOnly": False,
                "engineNote": None,
            })
            rows_log.append(("{}|{}".format(mid, "stop" if stop_on else "nostop"),
                             p.label, total, -mdd, scen[-1]["calmar"],
                             len(resets), len(skipped), scen[-1]["stopDate"]))
            scen[-1]["path"] = rows
        combos["{}|{}".format(mid, "stop" if stop_on else "nostop")] = {
            "scenarios": scen}

    d0 = per[paths[0].key]["diag"]
    # ★스톱이 **한 번도 안 걸리면 그 사실을 적는다.** 조용히 비워 두면 보는 사람이
    #  「스톱이 지켜 줬다」로 읽는데, 실제로는 문턱이 북의 척도보다 멀어서 걸릴 수가
    #  없는 것이고 그 둘은 다른 말이다(옛 시험 `test_6b` 가 세운 규율).
    inert = all(sc["stopDate"] is None
                for c in combos.values() for sc in c["scenarios"])
    stop_note = ([
        "낙폭 스톱은 **네 시나리오 어디서도 한 번도 안 걸렸어요** — 지켜 준 게 아니라 "
        "문턱이 멀어서 못 걸린 거예요. 경로가 직선이라 낙폭이 작고(최대 0.5억), "
        "문턱은 북의 연환산 변동성 1.5배(약 0.7억)예요. 그래서 `A|stop` 과 "
        "`A|nostop` 의 손익이 한 자도 같아요."
    ] if inert else [])
    body = {
        "generated": dt.date.today().isoformat(),
        "mode": "sim",
        "engine": "rateslab",
        "start": asof,
        "horizon": {"end": paths[0].steps[-1][0].isoformat(),
                    "days": len(paths[0].steps) - 1},
        "keys": KEYS,
        "combos": combos,
        "defaultCombo": DEFAULT_COMBO,
        "assumptions": al.ASSUMPTIONS + stop_note + [
            "값은 Rateslab **시뮬레이션 엔진**(`POST /api/simulate`)이 내요 — 백테스트와 "
            "**다른 가격기**이고 그게 설계예요(백테스트 포트는 경로 시뮬을 일부러 빼요). "
            "다리마다 단위 포지션 하나를 180일 경로에 재워 받은 일별 손익에, 그날의 "
            "DV01 몫을 곱해 더했어요. 세 다리를 한 요청으로 돈 값과 하나씩 돈 값의 "
            "합이 0.0000원 차이라 이 합성이 구성상 정확해요.",
            "시나리오 넷은 시뮬 화면의 씨앗 그대로예요(지평 끝 +30 · −50 · +100 · "
            "+250bp · 앵커 3Y · 180일 · ramp). 제가 고른 수가 아니에요.",
            "커브는 **평행이동이 아니에요**: 금통위 이벤트가 없으니 1D·3M 마디는 "
            "0bp 이고 6M 은 목표의 1/3, 1Y 이상이 목표예요. 「기준금리는 그대로인데 "
            "3Y 가 오른다」는 시나리오예요.",
            "램프는 **영업일로** 정규화돼요 — 주말·휴일에는 커브가 안 움직여요.",
            "스프레드 성분이 0 인 금리 시나리오라 25계열 중 값이 움직이는 건 "
            "**{}개**뿐이에요(선물 아웃라이트 둘). 스프레드가 안 움직이면 z 가 사그라들어 "
            "나머지는 지평 안에서 포지션을 접어요 — 지어낸 게 아니라 규칙이 그렇게 돌아요."
            .format(d0["mr"]["seriesMoved"]),
            "모멘텀 네 테마의 **부호는 지평 내내 고정**이에요 — 거시 사본을 미래로 "
            "늘리지 않았어요(늘리면 제가 거시를 예측한 거예요). 등록 가중의 절반이 "
            "그래서 변동성 타깃만으로 움직여요.",
            "다리는 기준일에 세워 180일을 그대로 들고 가요 — 엔진이 잔존을 깎으니 "
            "3Y 는 지평 끝에 DV01 이 약 16% 줄어 있어요. 슬리브 규약은 상시만기라 "
            "그만큼 뒷날 민감도를 덜 잡아요.",
            "거래비용은 `pf0/costs.yaml` 의 왕복 bp 를 |ΔDV01| 에 반쪽 물려요 — "
            "엔진은 거래비용을 안 세고 캐리·롤다운·조달만 세요(두 번 안 먹어요).",
            "★**낙폭과 Calmar 를 백테스트와 나란히 읽지 마세요.** 경로가 결정적인 "
            "영업일 직선이라 **구성상 낙폭이 거의 없어요** — 그래서 Calmar 가 크게 "
            "나와요. 이 칸이 말하는 건 「이 시나리오가 그대로 오면 어떤 모양이냐」이고 "
            "「성적이 이만큼이냐」가 아니에요.",
            "★모멘텀의 **총위험은 기준일에 묶었어요**(가정). 이 슬리브는 실현변동성으로 "
            "두 번 나눠 크기를 정하는데, 결정적 직선 경로에는 그 변동성이 없어서 배율이 "
            "터져요(실측: 안 묶으면 지평 끝 DV01 이 1e19원/bp). 테너 배분과 부호는 "
            "날마다 그대로 다시 돌아요.",
            "슬리브 사이 비중이 **모멘텀으로 쏠려요**(사전 변동성 동일의 결과예요 — "
            "모멘텀이 세 슬리브 중 가장 잔잔해요). 백테스트도 같은 쏠림이에요"
            "(A@1.0 의 마지막 주 위험 몫 rv 0.134 · mr 0.076 · momentum 0.791). "
            "경로가 매끈해서 시뮬에서는 그 쏠림이 더 세요.",
        ],
        "diagnostics": {
            "engineCalls": calls,
            "calendarDays": shock.SIM_DAYS,
            "legs": sorted({k for p in paths for k in per[p.key]["legs"]}),
            "mrSeries": d0["mr"],
            "momentum": d0["momentum"],
            "rv": {p.key: per[p.key]["diag"]["rv"] for p in paths},
            # ★굽는 데 걸린 시간은 **몸통에 안 적는다** — 해시에 들어가면 같은
            #  자료로 두 번 구운 결과가 다른 해시가 된다(재현성 시험의 그 자리).
            #  시간은 stdout 으로만 말한다.
        },
    }
    body = _plain(body)
    body["hash"] = digest(body)
    if verbose:
        print("\n  {:<12}{:<8}{:>16}{:>16}{:>8}{:>7}{:>7}  {}".format(
            "조합", "케이스", "손익", "최대낙폭", "Calmar", "재배분", "버퍼", "스톱"))
        for cid, lab, tot, mdd, cal, res, skp, sd in rows_log:
            print("  {:<12}{:<8}{:>16,.0f}{:>16,.0f}{:>8}{:>7}{:>7}  {}".format(
                cid, lab, tot, mdd, cal, res, skp, sd or "-"))
        print("\n  엔진 호출 {}회 · 신호 {:.1f}s · 가격 {:.1f}s · 전체 {:.1f}s".format(
            calls, t_sig - t0, t_price - t_sig, time.time() - t0))
    return body


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--stdout", action="store_true")
    args = ap.parse_args(argv)
    sys.path.insert(0, str(BACKEND))
    body = build(verbose=not args.stdout)
    text = json.dumps(body, ensure_ascii=False, sort_keys=True, indent=1) + "\n"
    if args.stdout:
        sys.stdout.write(text)
        return 0
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(text, encoding="utf-8", newline="\n")
    print("\nwrote {} ({:,} bytes) · hash {}".format(
        OUT_PATH, len(text.encode("utf-8")), body["hash"][:16]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
