# -*- coding: utf-8 -*-
r"""아침에 이것 하나 — 오늘 세울 북과 **어제와의 차이(주문)** [OWNER 2026-09-15].

    python -m scripts.sleeve_daily              # 오늘 주문표
    python -m scripts.sleeve_daily --dry        # 기록 안 남김

동결 등록서 `docs/PREREG_sleeve_5050_2026-09-15.md`(동결·재동결 2026-09-15 · 채점 2026-09-16~).
**규칙을 만들지 않는다** — 흩어져 있던 셋을 한 줄로 잇는다.

    ① 신호      `momentum_irs_books.registered_signals`  (IRS 달력 전일 이월)
    ② 목표 액면  다섯 북 DV01 → 실측 커브 pv01 → 만기별 액면        (`sleeve_execution`)
    ③ W4 배율   여력 = 100억 − 평균회귀 증거금, 넘으면 비례 축소     (`sleeve_monitor`)
    ④ **주문**   오늘 목표 − 어제 실제 = 오늘 칠 것

★목표가 아니라 **차이**를 찍는 이유: 이 북은 매일 크기가 바뀌는 연속 북이라 「진입」이라는
 사건이 없다. 데스크가 실제로 치는 것은 어제와의 차이다.

★손익 귀속에는 **전일 배율**을 건다(W4). 오늘 세운 포지션이 내일 변화를 먹으므로.

⚠ 채점 창이 열리기 전(2026-09-16 이전)에는 「연습」으로 찍는다 — 기록은 남기되 채점엔 안 쓴다.
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import date
from pathlib import Path

import pandas as pd

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

from scripts import sleeve_execution as se                      # noqa: E402
from scripts import sleeve_monitor as sm                        # noqa: E402

#: ★밴드 산술은 **화면의 표와 같은 함수**를 쓴다 [2026-09-30]. 종전에 이 스크립트는
#:  밴드를 아예 몰랐고 `delta` 전액을 원장에 적었다 — 화면은 깎은 주문을 보여 주는데
#:  기록은 안 깎인 것을 적는 상태였다(같은 수를 두 곳이 유도한 그 병).
from app import sleeve as sleeve_mod                             # noqa: E402
from app.sleeve import BAND_FRAC, BAND_FROM, band_width, clip_to_band  # noqa: E402

LEDGER = BACKEND / "output" / "sleeve_daily_ledger.json"
RATE = sm.RATE
#: 1억 미만 주문은 안 친다 — 호가 단위와 수수료를 못 이긴다.
#: ★**여기서 다시 적지 않는다** [2026-09-30]. 같은 수를 두 곳이 들면 한쪽만 바뀐다
#: (밴드가 화면에만 들어가 있던 그 병과 같은 계급). 대조 시험이 `is` 로 잰다.
MIN_TICKET = sleeve_mod.MIN_TICKET


def _load() -> dict:
    if LEDGER.exists():
        return json.loads(LEDGER.read_text(encoding="utf-8"))
    return {"rows": []}


def _compute(net_dv, rp, d: str, scale: float, prev: dict | None):
    """그날의 **원장 줄과 액면 합** — `daily` 와 소급(`--backfill-from`)이 **이 함수 하나**를 쓴다.

    ★★★ 전에는 이 산술이 `main()` 의 출력 루프 안에 **박혀 있었다**. 소급을 붙이려면
      같은 식을 한 번 더 적어야 했고, 그러면 이 리포가 「같은 수를 두 자리에서 뜨면 한
      자리는 반드시 낡는다」로 부르는 그 자리가 **세 번째**로 생긴다(이미 둘이다 —
      `app.sleeve._legs` 가 같은 산술을 **camelCase 키**로 들고 있다. 그 둘을 합치는 일은
      API 모양을 건드려서 이 판의 몫이 아니다 ⇒ **늘리지만 않는다**).
    ⇒ 순서가 계약이다: **밴드 → 최소 티켓**. 화면의 표와 같아야 한다.
    """
    band = band_width(se, net_dv, rp, d, scale)
    rows: dict = {}
    face_total = 0.0
    for k in se.LEG_T:
        dv = float(net_dv.at[d, k])
        pv = float(rp.at[d, k])
        face = abs(dv) / pv * 1e8
        side = 1 if dv > 0 else (-1 if dv < 0 else 0)
        after = face * scale
        signed = after * side
        prev_signed = (float(prev["legs"][k]["signed_face"])
                       if prev and k in (prev.get("legs") or {}) else 0.0)
        delta = signed - prev_signed
        order = clip_to_band(delta, band)
        rows[k] = {"dv01": dv, "pv01": pv, "face": face, "face_after": after,
                   "side": side,
                   #: ★`signed_face` = **오늘 끝날 보유**. 내일의 「어제」가 이 값이다.
                   "signed_face": prev_signed + order, "target_signed": signed,
                   "delta": delta, "band": band, "order": order}
        face_total += face
    return rows, face_total, band


def backfill(frm: str, dry: bool) -> int:
    """소급 — `frm` 부터 **마지막 완료 세션**까지 원장을 하루씩 채운다 [개정 1 §1(4)].

    ★★★ **왜 필요한가.** 등록 둘이 서로를 막아 2026-09-08 이후 원장이 **한 줄**에
      머물렀다(`scored: false`). 개정 §1(1)이 「계기는 매일 돈다」로 그 매듭을 풀었고,
      이 자가 **그 사이 빠진 날**을 메운다.
    ⛔ **손익을 셈하지도 찍지도 않는다.** 원장 줄은 **포지션과 주문**이다(DV01·pv01·
      액면·방향·밴드·주문). 개정 §1(3)이 금지한 것은 **평가창의 채점된 손익**이고,
      이 자는 그것을 **만들지 않는다** — 그래서 금지를 지키면서 재료를 쌓을 수 있다.
    ★ **날짜를 고를 자리가 없다** — `frm` 하나뿐이고 끝은 자료가 정한다(마지막 겹치는 날).
    ★ **줄마다 출처를 적는다**(`provenance`) — 어느 개정으로, 어떤 입력 기준일로,
      무엇이 PIT 이고 무엇이 개정치인지. 그것을 안 적으면 다음 사람이 이 줄들을
      「그날 실제로 찍은 주문표」와 **구별할 수 없다.**
    """
    rp = se.real_pv01()
    per, net_dv, meta = se.sleeve_dv01_path()
    #: ★배율은 `sleeve_monitor.scale_path` 하나에서 온다 — `daily()` 가 읽는 그 경로다.
    path = sm.scale_path()
    days = [d for d in path.index if d in net_dv.index and d in rp.index and d >= frm]
    if not days:
        #   ★★★ **「아직」과 「고장」을 가른다.** 새 평가창의 첫날에는 채울 날이 **당연히**
        #     0 이다(그날 세션이 아직 안 끝났다) — 그걸 실패로 적으면 바퀴가 매일 빨갛고,
        #     빨간 바퀴는 **아무도 안 읽는다**. 창 시작이 자료의 끝보다 **뒤**면 「아직」이다.
        last = str(path.index[-1]) if len(path.index) else "(없음)"
        if last != "(없음)" and frm > last:
            print(f"  아직 — 창 시작 {frm} 이고 자료의 마지막 세션은 {last} 이다. "
                  f"그 세션이 끝나면 다음 바퀴가 첫 줄을 적는다.")
            return 0
        print(f"⛔ {frm} 부터 채울 날이 없는데 자료는 {last} 까지 있다 — 겹치는 날이 0 이다.")
        return 1

    led = _load()
    have = {r["date"] for r in led["rows"]}
    prev = led["rows"][-1] if led["rows"] else None
    #: 이미 있는 날은 **덮지 않는다** — 소급을 두 번 돌려도 같은 결과여야 한다.
    todo = [d for d in days if d not in have]
    run = date.today().isoformat()
    prov_base = {
        "by": "scripts/sleeve_daily.py --backfill-from",
        "amendment": "docs/AMEND_sleeve_5050_2026-11-30.md",
        "amendmentCommit": "104592294b17634a67e528aee27ab9c105a0b5b2",
        "backfilledOn": run,
        #: 개정 §1(4)의 그 표 — **이탈은 하나**다.
        "pit": {"cycle": "OECD EDITION 빈티지 (진짜 PIT)",
                "policy": "고시 금리 — 개정 안 됨 ⇒ 개정치 = PIT",
                "risk": "지수 종가·고시 금리 — 개정 안 됨 ⇒ 개정치 = PIT",
                "trade": "환율은 개정치 = PIT · ⛔ **월별 수출 가중치는 빈티지 0개** "
                         "(2026-09-08 사본 하나) — 개정이 안고 가는 유일한 이탈"},
    }

    print(f"── 소급 · {frm} ~ {days[-1]} ──")
    print(f"  겹치는 날 {len(days)} · 이미 있는 날 {len(days) - len(todo)} · **채울 날 {len(todo)}**")
    if not todo:
        print("  채울 것이 없어요 — 이미 다 있습니다.")
        return 0

    n_scored = 0
    for d in todo:
        scale = float(path.at[d, "scale"])
        rows, face_total, _band = _compute(net_dv, rp, d, scale, prev)
        #   ★★★ 채점은 **재등록 창**이 가른다 — 옛 동결일이 아니다.
        #     창 앞의 날은 **무효 등록의 이력**이고 영원히 채점 안 된다.
        scored = d >= sm.REREG_START
        reg = sm.REG_NEW if scored else sm.REG_VOID
        n_scored += int(scored)
        row = {"run": run, "date": d, "scale": scale, "mult": meta["mult"],
               "face_total": face_total, "face_after": face_total * scale,
               "margin": face_total * scale * RATE,
               #   W4 가 걷혀 「여력」이 없다 — 0 이 아니라 **없는 것**이다(재등록 2026-11-30).
               "scored": scored, "registration": reg, "legs": rows,
               "provenance": prov_base}
        led["rows"].append(row)
        prev = row

    #: ⛔ 값을 줄마다 찍지 않는다 — 셈 것은 **날 수**다(개정 §1(3)).
    print(f"  채웠다: {len(todo)}일 (채점 창 {n_scored}일 · 연습 {len(todo) - n_scored}일)")
    print(f"  원장 줄 {len(led['rows'])}개 · 마지막 {led['rows'][-1]['date']}")
    if dry:
        print("  (--dry — 안 썼다)")
        return 0
    LEDGER.parent.mkdir(parents=True, exist_ok=True)
    LEDGER.write_text(json.dumps(led, ensure_ascii=False, indent=1, default=float),
                      encoding="utf-8")
    print(f"  → {LEDGER}")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true", help="기록을 안 남긴다")
    ap.add_argument("--backfill-from", metavar="YYYY-MM-DD",
                    help="그날부터 마지막 겹치는 날까지 원장을 채운다 [개정 1 §1(4)]")
    a = ap.parse_args()
    if a.backfill_from:
        return backfill(a.backfill_from, a.dry)

    # ① ② — 목표 액면 (실측 pv01)
    rp = se.real_pv01()
    per, net_dv, meta = se.sleeve_dv01_path()
    ix = [d for d in net_dv.index if d in rp.index]
    #: ★집행표와 **같은 함수**로 기준일을 고른다 [§10-10] — 매크로 신호가 IRS 종가보다
    #:  하루 늦게 끝나는 날 거시 북 넷이 0 인 북을 오늘의 목표로 내놓지 않기 위해서다.
    d = se.asof_for(ix, meta)

    # ③ — W4 배율
    w4 = sm.daily(verbose=False)
    scale = w4["scale"]

    # ④ — 어제와의 차이
    led = _load()
    prev = led["rows"][-1] if led["rows"] else None
    scored = d >= sm.REREG_START           # 재등록 창 (옛 동결일이 아니다)

    print()
    print(f"── 슬리브 주문표 · 기준일 {d} "
          f"{'(채점 창 · 재등록 ' + sm.REREG_START + ')' if scored else '(무효 등록의 이력 — 채점 안 함)'} ──")
    print(f"  배수 {meta['mult']:.2f} · W4 배율 **{scale:.3f}**"
          + ("" if scale >= 0.999 else f"  ★평균회귀가 증거금을 많이 써서 오늘 액면을 줄인다"))
    if prev:
        print(f"  직전 기록 {prev['date']} (배율 {prev['scale']:.3f})")
    else:
        print("  직전 기록 없음 — 오늘이 첫 날이다. 목표 전체가 주문이 된다.")

    print()
    #: ★산술은 `_compute` 하나다 — 소급도 같은 함수를 쓴다(그 함수 머리 참조).
    rows, face_total, band = _compute(net_dv, rp, d, scale, prev)
    print(f"  {'만기':5s} {'순 DV01':>10s} {'목표 액면':>11s} {'축소 후':>11s} {'방향':>6s} {'어제 보유':>11s} {'차이':>11s} {'**주문**':>13s}")
    order_total = 0.0
    for k in se.LEG_T:
        r = rows[k]
        order_total += abs(r["order"])
        prev_signed = r["signed_face"] - r["order"]
        side = "리시브" if r["side"] > 0 else ("페이" if r["side"] < 0 else "없음")
        if abs(r["order"]) < MIN_TICKET:
            act = "—"
        else:
            act = (f"페이 {abs(r['order'])/1e8:,.1f}억" if r["order"] < 0
                   else f"리시브 {abs(r['order'])/1e8:,.1f}억")
        print(f"  {k:5s} {r['dv01']/1e4:9,.1f}만 {r['face']/1e8:10,.1f}억 {r['face_after']/1e8:10,.1f}억 {side:>6s} "
              f"{prev_signed/1e8:10,.1f}억 {r['delta']/1e8:10,.1f}억 {act:>13s}")
    print(f"  {'합':5s} {'':10s} {face_total/1e8:10,.1f}억 {face_total*scale/1e8:10,.1f}억 {'':6s} {'':11s} "
          f"{'':11s} {'회전 ' + format(order_total/1e8, ',.1f') + '억':>13s}")
    print()
    src = w4["margin_source"]
    print(f"  증거금 소요 {face_total*scale*RATE/1e8:.2f}억  "
          "— **한도와 견주지 않는다**(W4 없음 · 재등록 2026-11-30)")
    #: ⛔ **여력 줄 셋을 걷었다** (재등록 2026-11-30 · `docs/REREG_sleeve_2026-11-30.md`).
    #:   걷은 것: 「평균회귀 증거금 출처」 · 「여력은 하루 옛것이다」 경고 ·
    #:   「실제로 안 줄이면 못 선다」 줄. 셋 다 **W4 의 여력**을 설명하던 글이고,
    #:   규칙이 없으면 **없는 수를 설명**한다. 남겨 두면 다음 사람이 그 글을 믿는다.
    print(f"  ⚠ 부호: 계열이 −bp 라 DV01 이 양(+)이면 **리시브**다. 표의 「주문」은 어제와의 차이다.")
    print(f"  ⚠ {MIN_TICKET/1e8:.0f}억 미만 주문은 «—» 로 두고 안 친다.")
    if band > 0:
        print(f"  ★**무거래 밴드 {band/1e8:,.1f}억** (평균 목표 액면의 {BAND_FRAC:.2%} · {BAND_FROM} 부터) — "
              f"차이가 이 안이면 **안 치고**, 넘으면 **가장자리까지만** 간다.")
        print(f"     원장의 «어제» 는 목표가 아니라 **보유**다 — 안 친 만큼 목표에 못 미친 채로 적힌다.")
    else:
        print(f"  ⚠ 밴드는 {BAND_FROM} 자료일부터 선다 — 이 표(기준일 {d})는 아직 전액을 친다.")
    if not scored:
        print(f"  ⚠ 이 날은 **무효가 된 2026-09-15 등록의 이력**이다 — 채점 안 한다. "
              f"새 창은 {sm.REREG_START} 부터다 ({sm.REREG_DOC}).")

    if not a.dry:
        led["rows"].append({"run": date.today().isoformat(), "date": d, "scale": scale,
                            "registration": sm.REG_NEW if scored else sm.REG_VOID,
                            "mult": meta["mult"], "face_total": face_total,
                            "face_after": face_total * scale, "margin": face_total * scale * RATE,
                            "mr_margin": w4["mr_margin"], "headroom": w4["headroom"],
                            "margin_source": w4["margin_source"],
                            "scored": scored, "legs": rows})
        LEDGER.parent.mkdir(parents=True, exist_ok=True)
        LEDGER.write_text(json.dumps(led, ensure_ascii=False, indent=1, default=float), encoding="utf-8")
        print(f"\n  → {LEDGER}  ({len(led['rows'])}일치)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
