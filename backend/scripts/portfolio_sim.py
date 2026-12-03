# -*- coding: utf-8 -*-
"""Portfolio Trading / **시뮬레이션** 모드의 오프라인 굽기 (2026-12-03).

    python backend/scripts/portfolio_sim.py            # 굽고 쓴다
    python backend/scripts/portfolio_sim.py --paths 2000

→ `src/data/portfolio-sim.json`.

## 어느 방법으로 돌았는지 **화면이 말한다**

지시가 방법 둘을 줬다:

    방법 1  Baldoni 식 인자 모형 — 커브를 PCA(레벨·기울기·곡률) + 크레딧 인자로
            돌리고, 경로마다 **세 전략의 규칙을 날마다 다시 돌린다**
    방법 2  세 슬리브 **일별 손익을 날짜 통째로** 정상 블록 부트스트랩 하고,
            경로마다 **배분 층만** 다시 돌린다 (교차 상관이 보존된다)

**이 파일은 방법 2다.** 까닭을 숨기지 않고 적는다 — `method` 칸이 그대로 화면에 선다.

### 방법 1 을 오늘 안 쓴 까닭 (실측으로 판단)

MR 25계열의 구성을 세어 봤다: BSS 9 · IRC 8 · IRF 4 는 IRS·국고 커브에서 다시
세울 수 있지만, **FUT 2 · FSW 2 는 국채선물 내재금리**가 있어야 한다 — 그것은
커브 인자가 아니고 `engine.yields()` 에도 없다. 즉 방법 1 은 네 계열에 대해
**선물 모형을 하나 더 지어야** 성립하고, 그 모형은 등록된 적이 없다.
⇒ 오늘 세울 수 있는 정직한 판이 방법 2 다.

## 무엇이 **동적**인가 — 「오늘 포지션을 들고 간다」가 아니다

경로마다 **배분 층을 다시 돌린다**: 주간 사전 변동성 동일 · 무거래 버퍼 ·
낙폭 스톱이 경로의 그 자료 위에서 새로 걸린다. 슬리브 **안**의 전략 규칙은
다시 안 돈다(그게 방법 2 와 1 의 차이이고, 화면이 그 사실을 적는다).

## 시나리오를 **지어내지 않는다**

방법 2 에서 Bull/Bear 는 **안 만든다.** 그 둘을 만들려면 「좋은 해」·「나쁜 해」를
내가 골라야 하고, 그것은 과거를 보고 라벨을 붙이는 것이다. 대신 역사에 실제로
있던 창으로만 조건을 건다:

    Base    공통 창 전체에서 날짜를 뽑는다
    Crisis  **2022년** 금리 급등 구간에서만 뽑는다 (실재한 창이다)

지시가 「방법 2 에서는 Base 만, 역사 창으로 정직하게 조건 걸 수 있으면 그것만」
이라 한 그대로다.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "backend"
OUT_PATH = ROOT / "src" / "data" / "portfolio-sim.json"

BARS = 252
#: 블록 평균 길이 — 지시의 수.
MEAN_BLOCK = 20
HORIZONS = (("3m", "3개월", 63), ("6m", "6개월", 126), ("1y", "1년", 252))

#: 위기 창 — 실재한 구간이다(원화 금리 급등). 라벨을 내가 붙인 것이 아니다.
CRISIS_FROM, CRISIS_TO = "2022-01-01", "2022-12-31"


def _plain(obj):
    """`**강조**` → `강조`. 화면은 마크다운을 안 그린다.

    오늘 세 번째다 — 주석 문법으로 글을 쓰다 보니 문자열에도 들어간다.
    내보내기 직전 한 자리에서 걷고, 시험이 별표를 금지한다.
    """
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


def pools():
    """세 슬리브의 일별 손익을 **긴 공통 창**에서 — 뽑을 자료가 많아야 한다.

    백테스트 창(2023-11-13~)보다 **앞을 쓴다**: 2022 위기 창이 거기 들어 있어야
    Crisis 를 지어내지 않고 조건 걸 수 있다. 그 사실을 화면이 적는다.
    """
    sys.path.insert(0, str(BACKEND))
    from scripts.portfolio_backtest import momentum_sleeve, mr_sleeve, rv_sleeve_factory

    mom, mr = momentum_sleeve(), mr_sleeve()
    rv_p, _b = rv_sleeve_factory()(1.0)
    rv_dates = [str(x) for x in rv_p.index]
    rv_vals = [float(x) for x in rv_p.to_numpy()]

    common = sorted(set(mom["dates"]) & set(mr["dates"]) & set(rv_dates))
    m_mom = dict(zip(mom["dates"], mom["net"]))
    m_mr = dict(zip(mr["dates"], mr["net"]))
    m_rv = dict(zip(rv_dates, rv_vals))
    return common, {
        "rv": [m_rv[d] for d in common],
        "mr": [m_mr[d] for d in common],
        "momentum": [m_mom[d] for d in common],
    }


def stationary_blocks(n_src: int, n_out: int, mean_block: int, rng) -> list[int]:
    """Politis-Romano 색인 경로 — 기하 블록, 평균 `mean_block`, 둘러 감기."""
    p = 1.0 / mean_block
    out = [0] * n_out
    i = int(rng.integers(0, n_src))
    for k in range(n_out):
        out[k] = i
        i = int(rng.integers(0, n_src)) if rng.random() < p else (i + 1) % n_src
    return out


def run_path(keys, dates, daily, *, warm, al, vol_timing=False, stop=True):
    """한 경로에 **배분 층을 다시 돌린다** — 주간 비중 · 버퍼 · 스톱.

    `warm` 은 창 앞에 붙이는 **실제 과거**다. 이것이 없으면 첫 몇 주의 σ 를 못 재
    비중이 0 이고, 경로가 「처음 한 달은 아무것도 안 들고 있었다」로 시작한다 —
    출발이 「마지막 자료일의 실제 포지션」이라는 지시와 어긋난다.
    """
    pad = len(warm[keys[0]])
    padded_dates = [f"w{i}" for i in range(pad)] + dates
    padded = {k: list(warm[k]) + list(daily[k]) for k in keys}
    # 주 경계는 **진짜 날짜**에서만 센다 — 워밍업 칸은 가짜 이름이라 한 주로 본다.
    w = al.weights(keys, _fake_calendar(pad, dates), padded,
                   buffer_pp=al.BUFFER_PP, vol_timing=vol_timing)
    st = al.apply_stop(keys, padded_dates, padded, w["w"], w["gross"],
                       enabled=stop)
    return {
        "daily": st["daily"][pad:],
        "weights": {k: w["w"][k][pad:] for k in keys},
        "resets": [i - pad for i in w["resets"] if i >= pad],
        "skipped": [i - pad for i in w["skipped"] if i >= pad],
        "stopped": st["stopAt"] is not None and st["stopAt"] >= pad,
    }


def _fake_calendar(pad: int, dates: list[str]) -> list[str]:
    """워밍업 + 경로를 잇는 **연속 영업일 달력**.

    경로의 날짜는 부트스트랩이라 뒤죽박죽이다. 주 경계를 그 날짜로 세면 한 주가
    며칠이 될지 모른다 ⇒ **앞으로 흐르는 가짜 달력**을 깔고 그 위에서 주를 센다.
    ★이것이 「주마다」의 뜻이다 — 뽑힌 날짜의 요일이 아니라 **경과한 주**다.
    """
    out, d = [], dt.date(2000, 1, 3)       # 월요일
    while len(out) < pad + len(dates):
        if d.weekday() < 5:
            out.append(d.isoformat())
        d += dt.timedelta(days=1)
    return out


def weekly_shares(keys, weights) -> list[dict]:
    """일별 비중 → **주마다의 몫**(합 1). 화면은 이것을 그대로 그린다.

    ★몫으로 내보내는 까닭: 비중의 **절대 크기**는 σ 가 정해 주마다 다르고, 겹친
     면이 보여 주는 것은 「무엇이 몇 할인가」다. 화면에서 나누면 같은 산술이 두
     곳에 산다 — `guards/screen-arithmetic` 이 그걸 금지하고, 실제로 잡았다.

    ⚠합이 0 인 주(σ 를 아직 못 잰 구간)는 몫이 **`None`** 이다. 0 을 적으면
     「그 주에 아무것도 안 들었다」가 되는데 그건 다른 말이다.
    """
    n = len(weights[keys[0]])
    out = []
    for i in range(0, n, 5):
        tot = sum(weights[k][i] for k in keys)
        if tot <= 0:
            out.append({"week": i // 5 + 1, "share": None, "bands": None})
            continue
        share, bands, acc = {}, [], 0.0
        for k in keys:
            v = weights[k][i] / tot
            share[k] = round(v, 6)
            # ★띠의 아래/위까지 여기서 낸다. 화면에서 누적을 접으면 같은 산술이
            #  두 곳에 산다(`guards/screen-arithmetic`).
            bands.append({"key": k, "from": round(acc, 6), "to": round(acc + v, 6)})
            acc += v
        out.append({"week": i // 5 + 1, "share": share, "bands": bands})
    return out


def pct(xs: list[float], q: float) -> float:
    s = sorted(xs)
    if not s:
        return float("nan")
    i = min(len(s) - 1, max(0, int(math.ceil(q / 100 * len(s))) - 1))
    return s[i]


def mdd_of(daily: list[float]) -> float:
    run = peak = out = 0.0
    for x in daily:
        run += x
        peak = max(peak, run)
        out = max(out, peak - run)
    return out


def main(argv) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--paths", type=int, default=10000)
    ap.add_argument("--stress-paths", type=int, default=2000)
    ap.add_argument("--stdout", action="store_true")
    args = ap.parse_args(argv)

    sys.path.insert(0, str(BACKEND))
    import numpy as np

    from scripts.pf0 import allocate as al

    common, pool = pools()
    keys = ["rv", "mr", "momentum"]
    start = common[-1]

    crisis_idx = [i for i, d in enumerate(common) if CRISIS_FROM <= d <= CRISIS_TO]
    if len(crisis_idx) < 60:
        raise SystemExit(
            "위기 창에 쓸 날이 {}일뿐입니다 — 조건을 걸 수 없어요.".format(len(crisis_idx)))

    warm = {k: pool[k][-al.VOL_LOOKBACK:] for k in keys}

    scenarios = [
        {"key": "base", "label": "Base", "idx": list(range(len(common))),
         "note": "공통 창 전체({}~{})에서 날짜를 통째로 뽑아요.".format(common[0], common[-1])},
        {"key": "crisis", "label": "Crisis", "idx": crisis_idx,
         "note": "2022년 금리 급등 구간({}일)에서만 뽑아요 — 실재한 창이에요."
                 .format(len(crisis_idx))},
    ]

    # ★네 조합을 **같은 난수 씨앗**으로 돈다 — 그래야 「스톱을 켜면 무엇이
    #  달라지나」가 경로 차이가 아니라 **규칙 차이**다.
    combos = [("A", False, True), ("A", False, False),
              ("C", True, True), ("C", True, False)]
    out_combo = {}
    for mid, vt, stop_on in combos:
      rng = np.random.default_rng(20261203)
      out_scen = []
      for sc in scenarios:
          n_paths = args.paths if sc["key"] == "base" else args.stress_paths
          src = sc["idx"]
          per_h = {}
          for hkey, hlabel, hdays in HORIZONS:
              tot, mdds, sleeve_tot = [], [], {k: [] for k in keys}
              resets, skips, stops = [], [], 0
              wpaths = []
              for _ in range(n_paths):
                  pick = stationary_blocks(len(src), hdays, MEAN_BLOCK, rng)
                  sel = [src[i] for i in pick]
                  daily = {k: [pool[k][i] for i in sel] for k in keys}
                  r = run_path(keys, [common[i] for i in sel], daily, warm=warm, al=al,
                               vol_timing=vt, stop=stop_on)
                  tot.append(sum(r["daily"]))
                  mdds.append(mdd_of(r["daily"]))
                  for k in keys:
                      sleeve_tot[k].append(sum(r["weights"][k][i] * daily[k][i]
                                               for i in range(hdays)))
                  resets.append(len(r["resets"]))
                  skips.append(len(r["skipped"]))
                  stops += 1 if r["stopped"] else 0
                  if len(wpaths) < 1:
                      wpaths.append(r["weights"])
              med_pnl, med_mdd = pct(tot, 50), pct(mdds, 50)
              per_h[hkey] = {
                  "label": hlabel, "days": hdays, "paths": n_paths,
                  # 키를 문자열로 적는다. 정수 키로 두면 JSON 이 문자열로 바꿔서,
                  # 메모리의 몸통과 읽어 들인 몸통의 해시가 갈린다(재현성 시험이
                  # 잡은 자리 · 2026-12-03).
                  "pnl": {str(q): round(pct(tot, q), 2) for q in (5, 25, 50, 75, 95)},
                  "mdd": {str(q): round(pct(mdds, q), 2) for q in (5, 50, 95)},
                  "lossProb": round(sum(1 for x in tot if x < 0) / len(tot), 4),
                  # Calmar = 중앙 손익 ÷ |중앙 최대낙폭| — 머리 툴팁이 이렇게 적는다.
                  "calmar": (round(med_pnl / med_mdd, 3) if med_mdd > 0 else None),
                  "sleeves": {k: {str(q): round(pct(sleeve_tot[k], q), 2)
                                  for q in (5, 25, 50, 75, 95)} for k in keys},
                  "rebalance": {
                      "median": int(pct([float(x) for x in resets], 50)),
                      "weeks": round(hdays / 5),
                      "skippedMedian": int(pct([float(x) for x in skips], 50)),
                  },
                  "stopProb": round(stops / n_paths, 4),
                  # ★화면이 접지 않게 **주간 몫**을 자료층이 낸다
                  #  (`guards/screen-arithmetic` 의 그 규칙).
                  "weightWeeks": (weekly_shares(keys, wpaths[0]) if wpaths else None),
              }
          out_scen.append({k: sc[k] for k in ("key", "label", "note")} | {"horizons": per_h})
      out_combo["{}|{}".format(mid, "stop" if stop_on else "nostop")] = out_scen

    body = {
        "ready": True,
        "generated": dt.date.today().isoformat(),
        "mode": "sim",
        "method": 2,
        "methodNote": (
            "방법 2 — 세 슬리브의 일별 손익을 날짜 통째로 정상 블록 부트스트랩(평균 "
            "{}영업일) 하고, 경로마다 배분 층(주간 사전 변동성 동일 · 버퍼 · 스톱)만 "
            "다시 돌렸어요. 날짜를 통째로 뽑아서 슬리브 사이 상관이 그대로 남아요. "
            "슬리브 안의 전략 규칙은 다시 안 돌아요 — 그게 방법 1 과의 차이예요."
        ).format(MEAN_BLOCK),
        "whyNotMethod1": (
            "방법 1(인자 모형)은 MR 25계열 중 FUT 2 · FSW 2 가 국채선물 내재금리를 "
            "요구하는데 그건 커브 인자가 아니에요 — 선물 모형을 하나 더 지어야 하고 "
            "그 모형은 등록된 적이 없어요. 오늘 세울 수 있는 정직한 판이 방법 2 예요."
        ),
        "start": start,
        "ruleMode": "배분만 재실행",
        "pool": {"from": common[0], "to": common[-1], "days": len(common)},
        "keys": keys,
        "combos": out_combo,
        "defaultCombo": "A|stop",
        "scenarios": out_combo["A|stop"],
        "assumptions": al.ASSUMPTIONS + [
            "Bull/Bear 는 **안 만들었어요** — 방법 2 에서 그 둘을 만들려면 「좋은 해」를 "
            "제가 골라야 하고, 그건 과거를 보고 라벨을 붙이는 거예요.",
            "뽑는 자료는 2023-11-13 보다 **앞**까지 써요(2021-01-29~). 2022 위기 창이 "
            "거기 있어야 Crisis 를 지어내지 않고 조건 걸 수 있어요.",
        ],
    }
    body = _plain(body)
    body["hash"] = digest(body)

    text = json.dumps(body, ensure_ascii=False, sort_keys=True, indent=1) + "\n"
    if args.stdout:
        sys.stdout.write(text)
        return 0
    OUT_PATH.write_text(text, encoding="utf-8", newline="\n")
    print("wrote {} ({:,} bytes)".format(OUT_PATH, len(text.encode("utf-8"))))
    for sc in body["scenarios"]:
        h = sc["horizons"]["1y"]
        print("  {:<8} paths {:>6} · 중앙손익 {:>14,.0f} · 중앙MDD {:>14,.0f}"
              " · 손실확률 {:>6.1%} · Calmar {}".format(
                  sc["label"], h["paths"], h["pnl"]["50"], h["mdd"]["50"],
                  h["lossProb"], h["calmar"]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
