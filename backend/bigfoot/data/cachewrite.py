# -*- coding: utf-8 -*-
"""굽기가 **추적 파일을 안 흔들게** 쓰는 자리 [OWNER 2026-12-10].

## 무엇이 문제였나

`fetch_ecos`·`fetch_fred` 는 받아온 표에 `retrieved_at = 오늘` 을 **전 행에** 찍고
CSV 를 통째로 다시 썼다. 그래서 **값이 하나도 안 바뀐 날에도** 추적 파일이 전부
더러워졌다. 실측 2026-12-09: `bigfoot_ktb2y_d.csv` 가 1,414 → 1,416행인데 새 자료는
**두 줄**이고 나머지 1,414행은 도장 자국이었다. 그날 `irs-mysql` 커밋이 그런 파일
**열다섯**을 끌고 들어왔다.

굽기는 「desk 산출물을 낸다」는 제 일을 하고 있었을 뿐이다 — 고칠 것은 **언제
쓰느냐**다.

## 규칙 둘

1. **자료(값 열)가 같으면 파일을 안 건드린다.** 디스크에 있는 것을 그대로 돌려준다.
2. **바뀐 날에는 새 행에만 오늘을 찍고** 옛 행은 **제 수신일을 지킨다.** 감사
   기록으로서 그게 맞다 — 2017년 행이 「오늘 받았다」고 적혀 있을 이유가 없다.

⇒ 굽기는 여전히 매일 돌고 자료는 여전히 최신인데, **git 은 자료가 실제로 움직인
날에만** 움직인다.

`BIGFOOT_OFFLINE=1` 은 종전대로 **아예 안 쓴다**(부르는 쪽이 그 전에 돌아간다).
"""
from __future__ import annotations

import datetime as dt
from pathlib import Path

import pandas as pd

STAMP = "retrieved_at"


def write_if_changed(df: pd.DataFrame, cache: Path, key_cols: list[str],
                     *, encoding: str = "utf-8") -> pd.DataFrame:
    """`df` 를 `cache` 에 쓴다 — **값이 바뀐 경우에만**.

    `key_cols` 는 「자료」인 열들(날짜 + 값). `retrieved_at` 은 비교에서 빠진다 —
    그 열이 비교에 들어가면 매일 「바뀌었다」가 된다(바로 그 버그다).

    돌려주는 것은 **부르는 쪽이 읽어야 하는 표**다: 안 바뀌었으면 디스크의 것,
    바뀌었으면 방금 쓴 것.
    """
    today = dt.date.today().isoformat()
    fresh = df.copy()

    if cache.exists():
        try:
            old = pd.read_csv(cache, dtype=str)
        except (OSError, ValueError, pd.errors.ParserError):
            old = None
        if old is not None and all(c in old.columns for c in key_cols):
            same_shape = len(old) == len(fresh)
            if same_shape and _data_equal(old, fresh, key_cols):
                #: 한 자도 안 바뀌었다 — **파일을 안 건드린다.**
                return old
            #: 바뀌었다 — 옛 행은 제 수신일을 지키고 새 행만 오늘을 받는다.
            fresh[STAMP] = _carry_stamps(old, fresh, key_cols, today)
            fresh.to_csv(cache, index=False, encoding=encoding)
            return fresh

    #: 캐시가 없다 — 전부 오늘이다.
    fresh[STAMP] = today
    fresh.to_csv(cache, index=False, encoding=encoding)
    return fresh


def _data_equal(old: pd.DataFrame, fresh: pd.DataFrame, key_cols: list[str]) -> bool:
    """값 열만 글자로 비교한다. `dtype=str` 로 읽어서 1.0 ↔ 1 같은 꼴 차이를 안 만든다."""
    a = old[key_cols].astype(str).reset_index(drop=True)
    b = fresh[key_cols].astype(str).reset_index(drop=True)
    return a.equals(b)


def _carry_stamps(old: pd.DataFrame, fresh: pd.DataFrame, key_cols: list[str],
                  today: str) -> list[str]:
    """행마다 수신일 — 옛 표에 **같은 자료**로 있던 행은 그 날짜를 물려받는다."""
    if STAMP not in old.columns:
        return [today] * len(fresh)
    seen: dict[tuple, str] = {}
    for _, row in old.iterrows():
        seen.setdefault(tuple(str(row[c]) for c in key_cols), str(row[STAMP]))
    out = []
    for _, row in fresh.iterrows():
        out.append(seen.get(tuple(str(row[c]) for c in key_cols), today))
    return out


if __name__ == "__main__":
    # 자가 점검 — 세 경우를 실제로 밟는다.
    import tempfile

    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / "t.csv"
        base = pd.DataFrame({"TIME": ["20260101", "20260102"], "DATA_VALUE": ["1.0", "2.0"]})

        r1 = write_if_changed(base, p, ["TIME", "DATA_VALUE"])
        assert p.exists() and len(r1) == 2, "첫 쓰기 실패"
        first_mtime = p.stat().st_mtime_ns
        first_stamp = pd.read_csv(p, dtype=str)[STAMP].tolist()

        # ① 같은 자료 → 파일을 안 건드린다
        r2 = write_if_changed(base, p, ["TIME", "DATA_VALUE"])
        assert p.stat().st_mtime_ns == first_mtime, "안 바뀐 자료인데 파일을 다시 썼어요"
        assert len(r2) == 2

        # ② 한 줄 늘었다 → 옛 행 도장은 그대로, 새 행만 오늘
        grown = pd.DataFrame({"TIME": ["20260101", "20260102", "20260103"],
                              "DATA_VALUE": ["1.0", "2.0", "3.0"]})
        r3 = write_if_changed(grown, p, ["TIME", "DATA_VALUE"])
        got = pd.read_csv(p, dtype=str)
        assert len(got) == 3, "늘어난 행이 안 써졌어요"
        assert got[STAMP].tolist()[:2] == first_stamp, "옛 행의 수신일이 덮였어요"

        # ③ 값이 고쳐졌다 → 그 행은 오늘
        fixed = pd.DataFrame({"TIME": ["20260101", "20260102", "20260103"],
                              "DATA_VALUE": ["1.0", "9.9", "3.0"]})
        write_if_changed(fixed, p, ["TIME", "DATA_VALUE"])
        got = pd.read_csv(p, dtype=str)
        assert got.loc[1, "DATA_VALUE"] == "9.9"
        assert got.loc[0, STAMP] == first_stamp[0], "안 바뀐 행의 수신일이 덮였어요"

    print("자가점검 통과 — ①안 바뀌면 안 쓴다 ②새 행만 오늘 ③고쳐진 행만 오늘")
