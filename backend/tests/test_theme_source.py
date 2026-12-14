# -*- coding: utf-8 -*-
"""INPUT-FIX 1b — 슬리브 테마 입력은 **레인의 `out/`** 를 읽는다 [OWNER 2026-12-02].

    python -m pytest tests/test_theme_source.py -q

★★★ **왜 생겼나.** 이름이 같은 파일이 둘이었고 서로를 못 봤다:
      등록 신호가 읽던 것   `backend/data/macro_themes_daily.csv`            **2026-09-07**
      매일 갱신되던 것      `03_data/krw-macro-vintage/out/…csv`              2026-12-01
  `dump_sleeve_inputs.py` 는 뒤쪽을 보고 `themesAsOf: 2026-12-01`, `check_freshness`
  도 뒤쪽을 보고 **current** 라 적었다. 그 사이 `signals()` 의 IRS 달력 전일 이월이
  **60봉(2026-09-08~12-01)** 을 덮어, 2026-11-30 에 열린 새 평가창의 두 봉이 전부
  **얼어붙은 09-07 부호** 위에 섰다.

이 파일이 못으로 박는 것 넷:
  ① 상수가 **레인 `out/`** 을 가리킨다 — 리포 안 사본이 아니다
  ② 그 원천의 내용 날짜가 **2026-09-07 을 넘는다**(이월이 아니라 실제 값)
  ③ ★**과거를 안 바꾼다** — 두 원천의 등록 신호가 겹치는 봉에서 **부호 0일** 갈린다
  ④ 09-08 등록 거울(`app/momentum.py`)은 **얼어 있는 사본을 계속 읽는다**

⚠ 자료 파일을 읽는다(DB·모델은 안 부른다). 파일이 없으면 건너뛴다.
"""
from __future__ import annotations

import datetime as dt
import pathlib
import sys

import pytest

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

from app import momentum as mo                                   # noqa: E402
from scripts import macro_paper_fix as mp                        # noqa: E402

FROZEN_LAST = "2026-09-07"          # 리포 안 사본의 마지막 행 — 실측 2026-12-02
CUT = FROZEN_LAST


def _last_date(path: pathlib.Path) -> str:
    import pandas as pd
    d = pd.read_csv(path, encoding="utf-8-sig", parse_dates=["date"])
    return d["date"].max().strftime("%Y-%m-%d")


have_files = pytest.mark.skipif(
    not (mp.THEMES_CSV.exists() and mp.THEMES_CSV_FROZEN.exists()),
    reason="테마 CSV 둘 다 있어야 대사가 된다")


# ══ ① 어느 파일을 가리키나 ═══════════════════════════════════════════════════

def test_the_constant_points_at_the_lane_out_copy():
    p = mp.THEMES_CSV.as_posix()
    assert "krw-macro-vintage/out/macro_themes_daily.csv" in p, p
    #   리포 안 사본은 **아니다** — 그 길이 이 결함의 원인이었다.
    assert "sauron-v2/backend/data" not in p, p


def test_the_frozen_mirror_still_points_inside_the_repo():
    """09-08 등록 거울은 동결 스냅샷을 읽는 쪽이 맞다 — 같이 옮기지 않았다."""
    #   워크트리마다 리포 폴더 이름이 다르므로(`sauron-v2`·`sauron-v2-inputfix`)
    #   **리포 안인가**를 `backend/` 기준으로 묻는다 — 폴더 이름으로 묻지 않는다.
    assert mp.THEMES_CSV_FROZEN.as_posix().endswith(
        "backend/data/macro_themes_daily.csv")
    assert mp.THEMES_CSV_FROZEN == (HERE.parent / "data" / "macro_themes_daily.csv")
    assert pathlib.Path(mo.THEMES_CSV).resolve() == mp.THEMES_CSV_FROZEN


def test_the_env_override_is_honoured(monkeypatch, tmp_path):
    """시험이 두 원천을 나란히 돌릴 손잡이 — `crs_evaluate.LANE` 과 같은 규율."""
    import importlib
    fake = tmp_path / "themes.csv"
    fake.write_text("date,neer\n2020-01-02,100\n", encoding="utf-8")
    monkeypatch.setenv("KRW_MACRO_THEMES_CSV", str(fake))
    reloaded = importlib.reload(mp)
    try:
        assert reloaded.THEMES_CSV == fake
    finally:
        monkeypatch.delenv("KRW_MACRO_THEMES_CSV", raising=False)
        importlib.reload(mp)


# ══ ② 신선한가 — «이월» 이 아니라 실제 값으로 ════════════════════════════════

@have_files
def test_the_source_actually_reaches_past_the_frozen_wall():
    assert _last_date(mp.THEMES_CSV_FROZEN) == FROZEN_LAST
    live = _last_date(mp.THEMES_CSV)
    assert live > FROZEN_LAST, f"레인 사본도 {live} 에서 멈췄다 — 수집기를 봐라"


@have_files
def test_load_builds_rows_past_the_frozen_wall():
    """`_load()` 는 테마 색인 위에 금리를 left-join 한다 ⇒ 테마가 신선해야 **policy
    테마의 상한도** 같이 풀린다(`ecos_daily_rates.csv` 가 09-07 로 잘리던 자리)."""
    d = mp._load()
    last = d.index.max().strftime("%Y-%m-%d")
    assert last > FROZEN_LAST, last
    beyond = d.loc[d.index > FROZEN_LAST]
    assert len(beyond) > 0
    #   policy 는 `msb_2y` 에서 나온다 — 조인 뒤에도 그 칸이 비어 있으면 안 된다.
    assert beyond["msb_2y"].notna().any(), "msb_2y 가 벽 뒤에서 전부 비었다"


# ══ ③ ★ 과거를 다시 쓰지 않는다 ══════════════════════════════════════════════

@have_files
def test_switching_the_source_changes_no_registered_sign():
    """겹치는 봉에서 네 테마의 **부호**가 한 날도 안 갈려야 한다.

    레벨·z 는 384칸 갈린다(최대 `ktb_10y` 1.8e-02, 2026-09-07 에 몰림). 그래도
    등록이 쓰는 것은 **부호**이고, 그것이 같으면 이 전환은 등록된 포지션을 한 칸도
    바꾸지 않는다. 이 시험이 그 주장을 든다.
    """
    import importlib

    from scripts import momentum_irs_books as mib
    from scripts import momentum_irs_evaluate as mie

    cal = sorted(set(mie.load_irs_series(end=None)["3Y"][0]))
    out = {}
    for name, path in (("fresh", mp.THEMES_CSV), ("frozen", mp.THEMES_CSV_FROZEN)):
        saved = mp.THEMES_CSV
        try:
            mp.THEMES_CSV = path
            importlib.reload  # noqa: B018 — 모듈 상수만 바꾼다, 재적재는 필요 없다
            out[name] = mib.signals(mp.themes(mp._load(), paper=True, cycle="oecd"),
                                    calendar=cal)
        finally:
            mp.THEMES_CSV = saved

    for theme in ("cycle", "policy", "trade", "risk"):
        a, b = out["frozen"][theme], out["fresh"][theme]
        ix = [d for d in sorted(set(a.index) & set(b.index))
              if d.strftime("%Y-%m-%d") <= CUT]
        assert len(ix) > 2000, (theme, len(ix))
        diff = (a.reindex(ix) != b.reindex(ix))
        bad = [d.strftime("%Y-%m-%d") for d in a.reindex(ix).index[diff]]
        assert not bad, f"{theme}: 부호가 갈린 날 {len(bad)} — 예 {bad[:5]}"


@have_files
def test_the_fresh_source_adds_bars_rather_than_editing_old_ones():
    from scripts import momentum_irs_books as mib
    from scripts import momentum_irs_evaluate as mie
    cal = sorted(set(mie.load_irs_series(end=None)["3Y"][0]))
    sig = mib.registered_signals({"3Y": (cal, [0.0] * len(cal)),
                                  "10Y": (cal, [0.0] * len(cal))})
    for theme, s in sig.items():
        real = s.loc[s.index > dt.datetime.fromisoformat(CUT)]
        assert len(real) > 0, f"{theme}: 벽 뒤에 봉이 없다"
