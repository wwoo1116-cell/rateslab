# -*- coding: utf-8 -*-
"""검산 — 적재물의 수를 **다시 계산해서** 맞는지 본다 (2026-12-04).

`release_check.ps1` 은 엔진이 적어 준 칸(`bridge.residual` 등)을 읽는다. 그건
「엔진이 제 숙제를 스스로 채점」하는 것이라, 엔진이 틀린 수를 적으면 같이 틀린다.
이 스크립트는 **계열에서 직접 다시 더해** 본다 — 독립 검산이다.

    python scripts/crosscheck.py

전부 맞으면 종료코드 0.
"""
from __future__ import annotations

import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BAKED = os.path.join(ROOT, "backend", "output", "pfbook.json")
KEYS = ("rv", "mr", "momentum")
EOK = 1e8
BARS = 252

fail = 0


def check(ok: bool, what: str, detail: str) -> None:
    global fail
    if not ok:
        fail += 1
    print(f"  {'PASS' if ok else 'FAIL'} {what:<40} {detail}")


def main() -> int:
    if not os.path.exists(BAKED):
        print(f"적재물이 없습니다: {BAKED}")
        return 1
    with open(BAKED, encoding="utf-8") as fh:
        d = json.load(fh)

    for cost in ("0.5", "1.0", "2.0"):
        c = d["combined"][cost]
        print(f"\n== 비용 {cost}x ==")

        # ① 전략 기여의 **계열 마지막 값**을 직접 더한다 (bridge 칸을 안 믿는다)
        tot = 0.0
        parts = []
        for k in KEYS:
            cum = d["strategy"][k][cost]["pnl"]["cum"]
            last = float(cum[-1]) if cum else 0.0
            parts.append(f"{k} {last / EOK:+.2f}")
            tot += last
        book_cum = c["pnl"]["cum"]
        combined_last = float(book_cum[-1]) if book_cum else 0.0
        gap = tot - combined_last
        # 북 층 비용이 그 차이를 설명해야 한다
        bcost = abs(float(c["costTotals"]["traded"])) if c.get("costTotals") else 0.0
        resid = gap - bcost
        check(
            abs(resid) < 0.02 * max(abs(combined_last), 1.0),
            "기여 합 − 북 비용 = 결합 (계열 직접)",
            f"{' + '.join(parts)} = {tot / EOK:+.2f} − {bcost / EOK:.2f} "
            f"= {(tot - bcost) / EOK:+.2f} vs {combined_last / EOK:+.2f}억 "
            f"(차 {resid / EOK:+.3f}억)",
        )

        # ② 북 DV01 = RV + 오버레이 (더해 본다)
        bd, rb, ov = c.get("bookDv01"), c.get("rvBook"), c.get("overlay")
        if bd and rb and ov:
            s = float(rb["dv01"]) + float(ov["net"])
            check(abs(s - float(bd["total"])) < 1.0, "북 DV01 = RV + 오버레이",
                  f"{rb['dv01']:,.0f} + {ov['net']:,.0f} = {s:,.0f} "
                  f"vs {bd['total']:,.0f}")
            check(abs(float(bd["total"])) <= float(bd["limit"]) + 1,
                  "북 DV01 ≤ 천장", f"{bd['total']:,.0f} / {bd['limit']:,.0f}")
            check(abs(float(ov["net"])) <= float(ov["limit"]) + 1,
                  "오버레이 순 ≤ ±한도", f"{ov['net']:,.0f} / {ov['limit']:,.0f}")

            # ③ RV: 장수 × 100억 = 명목 · DV01 ≈ 명목 × 듀레이션 × 1e-4
            lots, notional = int(rb["lots"]), float(rb["notional"])
            check(abs(lots * 1e10 - notional) < 1.0, "RV 장수 × 100억 = 명목",
                  f"{lots}장 × 100억 = {notional / EOK:,.0f}억")
            implied = notional * float(rb["durationY"]) * 1e-4
            rel = abs(implied - float(rb["dv01"])) / max(float(rb["dv01"]), 1.0)
            check(rel < 0.02, "RV DV01 = 명목 × 듀레이션 × 1e-4",
                  f"{implied:,.0f} vs {rb['dv01']:,.0f} (차 {rel:.2%})")

        # ④ 월별 비중은 열마다 합이 1
        m = c.get("monthly")
        if m:
            worst, worst_col = 0.0, ""
            for i, col in enumerate(m["columns"]):
                s = sum(float(m["rows"][k][i]) for k in m["rows"])
                if abs(s - 1.0) > worst:
                    worst, worst_col = abs(s - 1.0), col
            check(worst < 0.01, "월별 비중 열 합 = 100%",
                  f"최대 어긋남 {worst:.3%} ({worst_col})")

    print()
    print("검산 전부 통과." if fail == 0 else f"★검산 실패 {fail}건 — 수가 안 맞는다.")
    return 1 if fail else 0


if __name__ == "__main__":
    sys.exit(main())
