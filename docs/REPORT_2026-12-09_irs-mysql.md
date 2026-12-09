# 보고 — KRW IRS 원천을 손 내보내기(xlsx) → MySQL · 2026-12-09

브랜치 `irs-mysql-2026-12-09` (운영 `efe97b81` = `main` 에서 잘랐다) ·
worktree `02_apps/sauron-v2-irsdb`

**이 브랜치에 디자인 작업은 한 줄도 없다.** 디자인 패스는 별 브랜치·별 보고다.

---

## 0. 먼저 — 지시문의 전제 하나가 **틀렸고**, 그래서 범위가 줄었다

지시문: 「Rateslab 의 **모든** IRS 의존 숫자가, Portfolio Trading 포함해서, 넉 달
낡았다.」 실측하면 그렇지 않다.

    /api/health →  asof: 2026-12-08   source: "sql"   ageBusinessDays: 0   level: "current"

| 화면 | 기준일 | 원천 |
|---|---|---|
| Main · 백테스트 아홉 · Simulation · Setting | **2026-12-08** | `dataset.py` → `mkt_irs_close` |
| Strategy · Credit RV | **2026-12-08** | SQL + ECOS |
| Strategy · 평균회귀 | **2026-12-08** | `mr.py:333` → `mkt_irs_close` **직독** |
| Strategy · 모멘텀 | **2026-12-08** | `momentum_irs*.py` → `mkt_irs_close` |
| Strategy · 수급 | **2026-12-08** | `flow.py`(딴 피드) |
| **Portfolio Trading** 다섯 칸 | **2026-12-07** | `pfbook.json` — **xlsx 를 읽은 적이 없다** |

즉 **넉 달 낡은 화면은 하나도 없었다.** Portfolio Trading 은 **하루** 뒤였다.
까닭은 2026-08-07 에 `app/dataset.py` 가 이미 MySQL 로 옮겼기 때문이고, 그때
**안 옮겨진 것이 `bigfoot/irs_curve/data.py` 하나**였다.

### 정말로 낡아 있던 것 — 산출물 **둘**

| 산출물 | 낡은 필드 | 나이 | 화면에 뜨나 |
|---|---|---|---|
| `backend/output/irs_curve_forecast.json` | `quotes_as_of = 2026-08-05` | **4개월** | **아니다** |
| `backend/output/scenario_basis.json` | `as_of = 2026-08-24` | **3.5개월** | **뜬다** |

★`irs_curve_forecast.json` 은 날짜를 **둘** 들고 있었다 — `as_of 2026-12-07`
(최근) · `quotes_as_of 2026-08-05`(낡음). **넉 달 된 시세로 최근에 다시 구운**
것이다. 한 필드로는 신선하고 한 필드로는 썩었다.

★그리고 내가 중간에 「둘 다 화면에 안 뜬다」고 보고했다가 **고쳤다**:
 `scenario_basis.json` 은 바이트 동일 사본이 `src/lab/model/artifacts/` 와
 `src/lab/scenario/` 에 **커밋돼 있고**, `BasisIrf.tsx`·`strategy/path.ts`·
 `strategy/risk.ts`·`contracts.ts`·`combine.ts` 가 그것을 읽는다. 즉 **Lab · 모형
 화면이 2026-08-24 시세로 만든 수를 그리고 있었다.**

### 오너가 확인을 요구한 나머지 하나 — `irs_curve_forecast.json`

같은 엄밀도로 다시 셌다:

    쓰는 곳 : assembler.py:176 (그리고 .html 짝)
    읽는 곳 : tests/engine/test_irs_curve.py 세 자리 — **그게 전부**
    src/ 사본 : 없다 (scenario_basis 와 달리)
    API 라우트 : 없다 (main.py 에 언급 0)
    src/ 언급 : `method_surface.json` 의 **출처 문자열** 하나뿐

⇒ **확인함: 이 산출물은 어떤 화면에도 안 뜬다.**

---

## 1. 고친 것 — 자를 둘에서 하나로

`bigfoot/irs_curve/data.py::load_clean()` 이 이제 `app.mysqldb.irs_close_rows()`
를 지난다. **새 리더를 안 만들었다** — 그 집 layer 가 이미 있고
(`engine()` 풀 · `read_sql()` 의 쓰기 가드 · `watermark()` ·
`IRS_CLOSE_TABLE`) 아홉 모듈이 그 길을 쓴다. 두 번째 연결을 만들면 같은 표에
길이 둘이 되고 다음 사람이 정본을 모른다(`app/mr.py:343` 의 「한 출처」).

곁들여 한 것 셋:

1. **열 이름 둘만 옮긴다** — `call_rate→call` · `cd_rate→cd91`.
2. **xlsx 폴백을 안 만들었다.** 못 읽으면 **던진다.** 조용히 옛 자료로
   떨어지는 것이 이 수리가 없애려는 고장 그 자체다.
3. **`clean.parquet` 캐시를 없앴다.** 종전 조건이
   `CLEAN.exists() and (not RAW_XLSX.exists() or ...)` 였다 — **xlsx 가 없는
   기계에서는 낡은 parquet 이 영원히 「신선」**. CI·새 작업트리처럼 아무도 안
   보는 자리에서 옛 자료에 고정되는 모양이다.

### 계약은 한 글자도 안 바뀌었다 (실측)

    shape       (2704, 15)
    columns     IRS_COLS 와 정확히 일치
    index       datetime64[ns] · tz=None · 오름차순
    dtypes      float64 only
    span        2016-01-04 .. 2026-12-08

⚠**tz-naive 가 계약의 핵심**이다. `spreads()` 가 ECOS KTB(tz 없음)와
`join="inner"` 를 하는데 한쪽만 tz-aware 가 되면 **에러가 아니라 빈 프레임**이
나온다. 확인: `spreads()` → **(2691, 5)**, 2016-01-04 .. 2026-12-08. 안 비었다.

---

## 2. 대사 — 겹치는 날짜 **전부**, 허용오차 0

바꾼 **뒤에** 다시 돌린 수다.

    xlsx    2,616행   2016-01-04 .. 2026-08-05
    MySQL   2,704행   2016-01-04 .. 2026-12-08
    겹침     2,616     xlsx 에만 있는 날 **0**     MySQL 에만 있는 날 88

**2,615일 × 15열이 정확히 같다**(차이 < 1e-9, 허용오차 없음).
어긋나는 셀은 **13개**이고 전부 **하루** — `2026-08-05`, 즉 **xlsx 의 마지막 행**.

### 그 하루의 까닭을 **증명했다** (추측하지 않았다)

장중 틱 표 `infomax_API.irs_infomax` 로 그날을 보면 틱이 **480개**
(10:30:55 ~ 17:07:42)이고,

> **15:19:26 의 틱이 xlsx 행과 13개 테너 전부 0.00bp 로 일치한다.**

그리고 그날의 **마지막 틱이 `mkt_irs_close` 의 종가와 같다**.

⇒ xlsx 의 끝 행은 **종가가 아니라 15:19 의 장중 스냅샷**이다. 사람이 장중에
내보냈다. **MySQL 이 맞고 xlsx 가 틀린 쪽이다** — 바꾸는 것이 고치는 것이다.

### 시험으로 못박았다

`test_mysql_matches_the_hand_export_on_every_overlapping_date` — 겹치는 날짜
전부를 **허용오차 0** 으로 잰다. 면제는 **이름이 붙은 날짜 하나**
(`PARITY_INTRADAY_LAST_ROW = "2026-08-05"`)이지 허용오차가 아니다. 그리고
짝 시험 `test_the_exempted_day_is_exempt_for_the_measured_reason` 이
**면제의 모양**까지 잰다 — 그날이 xlsx 의 마지막 행인지, 차이가 10bp 안인지.
둘 중 하나라도 깨지면 면제의 전제가 바뀐 것이고 다시 조사해야 한다.

★xlsx 가 없으면 **건너뛰되 「안 돌았습니다」를 적는다** — 조용히 통과하면
 이 리포가 다섯 번 적은 「없어서 통과」가 여섯 번째가 된다.

### `needs_data` 를 고쳤다 — 안 고쳤으면 조용한 통과가 됐다

종전 건너뛰기 조건이 **xlsx 의 존재**였다. 원천을 MySQL 로 옮긴 뒤에도 그대로
두면 xlsx 없는 기계에서 OU 잠금과 신선도 시험이 **영원히 조용히 건너뛴다** —
자료는 멀쩡히 있는데. 조건을 **원천(MySQL 도달 가능)** 으로 옮겼다.
실측: 고치기 전 이 파일은 **2 skipped**, 고치고 고정물을 놓으니 **0 skipped**.

---

## 3. 빠진 것 — **없다**

    열    xlsx 15개 ↔ MySQL 15개, 1:1 (이름이 다른 둘은 위 §1)
    기간  MySQL 이 **상위집합** — xlsx 에만 있는 날짜 0
    행    MySQL 이 88 영업일 더 가짐 (2026-08-06 .. 2026-12-08)

테너도 필드도 날짜 구간도 **잃은 것이 없다.** 지시문의 「Gaps」 항목은
**없음**으로 닫힌다.

---

## 4. 새 수 — 움직인 것과 **안 움직인 것**

### 안 움직였다: 포트폴리오 북 (7.43억 · 0.623 · −11.93억)

**그 수는 이 변경이 건드릴 수 없다.** `bookpipe_build.py` 의 입력은
`src/data/portfolio-backtest.json` · 변동성 CSV · `.cache/pf0_rv.parquet` ·
`sleeve_daily_ledger.json` 이고 **`load_clean()` 이 없다**. 「연장된 이력으로
포트폴리오 백테스트를 다시 돌린다」는 이 변경에 대해 **공집합**이다.

★그래서 `.cache` 를 복사해 Calmar 머리줄을 맞춰 보는 절차도 **안 했다** —
 그 절차는 이 변경이 못 움직이는 수를 겨냥한 것이라, 초록이어도 아무것도
 증명하지 않고 빨강이어도 엉뚱한 데를 뒤지게 만든다.

### 움직였다: 산출물 둘

    irs_curve_forecast.json   quotes_as_of  2026-08-05 → **2026-12-08**
                              as_of         2026-12-07 → 2026-12-09
    scenario_basis.json       as_of         2026-08-24 → **2026-12-09**

OU 모수(스프레드 평균회귀) — 넉 달치 새 자료가 들어온 몫:

    테너 |   mu_bp 전 → 후   |   phi 전 → 후      | 반감기(영업일) 전 → 후
     1y  |  11.20 →  10.80  | 0.99070 → 0.99090 |  74.2 → 75.5
     2y  |   4.20 →   3.90  | 0.96430 → 0.96540 |  19.1 → 19.7
     3y  |  −2.00 →  −1.90  | 0.97360 → 0.97320 |  25.9 → 25.5
     5y  | −12.90 → −12.80  | 0.97590 → 0.97550 |  28.4 → 27.9
    10y  | −24.00 → −23.90  | 0.99040 → 0.99020 |  71.8 → 70.1

**무엇이 움직였나**: 표본에 88 영업일(2026-08-06~12-08)이 붙었다. 그 구간에
스프레드가 평균 쪽으로 조금 좁혀져서 `mu` 가 전 테너에서 **0.1~0.4bp 만큼
0 쪽으로** 왔고, 반감기는 단기(1y·2y)가 길어지고 중장기(3y·5y·10y)가 짧아졌다.
크기가 작은 것이 정상이다 — 2,616일에 88일을 더한 것이라 가중치가 3.3%다.

### 커밋된 Lab 사본도 새로 고쳤다

`scenario_basis.json` 은 `src/lab/` 에 **바이트 동일 사본 둘**이 커밋돼 있다.
안 고치면 **백엔드만 새 것이고 화면은 옛 것**이 된다 — 내가 고치고 있는 바로
그 병(원천 둘)이 다시 생긴다. 셋 다 `md5 27bf12d0…` 로 일치시켰다.
**Lab 코드는 한 줄도 안 건드렸다**(바뀐 것은 `.json` 둘뿐).

---

## 5. 신선도 — 이미 지어져 있었다

지시문의 「화면이 기준일을 보여주고, 낡거나 못 닿으면 그렇게 말한다」는
**이미 참이고 내가 더할 것이 없었다**:

    app/staleness.py:26    _BEHIND_AT = 1 · _STALE_AT = 2 (KR 영업일)
    app/main.py:425        /api/health → freshness
    src/lib/freshness.ts   thresholds 를 매니페스트에서 읽는다 · Asia/Seoul
    FreshnessChip          source 라벨까지 적는다(sql / sql+xlsx-1d / xlsx …)
    lib/apiBase.ts         unreachableDetail · ROUTE_MISSING_DETAIL

그리고 그 체계가 먹이는 `dataset.py` 는 **애초에 안 낡아 있었다**(asof 12-08).
낡았던 두 산출물은 그 체계를 **안 지난다**(하나는 화면이 없고, 하나는 Lab 의
정적 JSON 이다). ⇒ **이 패스에서 신선도 UI 는 안 건드렸다.**

⚠남는 사실 하나: `mkt_irs_close` 는 D일 종가를 **D+1 아침 ~09:4x** 에 받는다
(`backend/scripts/check_close.py:178` 의 실측 기록). 그래서 오전에는 화면이
전일을 「current」로 보이는 것이 **정상**이고, `_BEHIND_AT = 1` 이 그것을
이미 전제한다.

---

## 6. 안 한 것과 그 까닭

| 안 한 것 | 까닭 |
|---|---|
| RV·MR·Momentum·포트폴리오 북 **대사표** | 넷 다 xlsx 와 **원천을 공유하지 않는다**. 비교할 것이 없는 자리에 표를 만들면 연극이다. 진짜 대사는 커브 층이고 §2 가 그것이다 |
| 포트폴리오 백테스트 재실행 | 위 §4 — 이 변경이 못 움직인다 |
| 신선도 UI | 위 §5 — 이미 있고 이미 맞다 |
| `data/irsdata.xlsx` | **다른 파일**이다(앱 자체의 보충 원천 · `dataset.merge_expected_close`). 오너가 2026-08-11 에 요청한 폴백이라 안 건드렸다 |
| 유령 행(휴일 복사) 처리 | `dataset.py` 는 비영업일 컷이 있고 `bigfoot` 쪽은 없다. 새 88일 안에 그런 행이 넷 있다. **보고만 한다** — 부탁받지 않은 변경이고, 겹치는 구간은 xlsx 에도 같은 행이 있어 대사에 영향이 없다 |

---

## 7. 재베이크가 **가드 35개를 깨뜨렸고**, 그 고침이 문서에 적혀 있었다

`scenario_basis.json` 을 다시 굽고 `src/lab` 사본을 맞추자
`guards/model-strategy-basis.test.ts` 가 **35건 빨강**이 됐다.

놀랄 일이 아니라 **설계된 일**이다. 그 가드는 TS(`lab/model/strategy/path.ts`)
가 파이썬(`scenario_basis/replay_ref.py`)과 **같은 수를 내는지**를 재고, 기준은
`guards/scenario-parity.vectors.json` 이라는 **파이썬이 뱉은 고정물**이다.
기저를 다시 구우면 그 고정물도 같이 다시 뽑아야 한다.

그 가드의 머리글이 **고치는 법까지 적어 두었다**:

> 기준값은 파이썬이 직접 뱉은 `scenario-parity.vectors.json` 이다 —
> `python -m bigfoot.scenario_basis.parity_vectors <경로>` 로 다시 뽑는다.
> **손으로 고치지 않는다.**

그리고 그 생성기의 머리글이 **왜 생겼는지**까지 적어 두었다 — 2026-08-21 에
필립스 식을 고쳐 같은 파일을 다시 구웠을 때 **벡터 25건이 한꺼번에 빨강**이
됐는데 「다시 뽑는 스크립트가 없었다」. 「규칙만 있고 도구가 없으면 다음 사람은
손으로 고친다.」

⇒ 그 도구로 다시 뽑았다(`basis as_of 2026-12-09, 7 cases` · 1,462줄 교체).
`model-strategy-basis` · `scenario-parity` · `scenario-assemble` ·
`scenario-decompose` **네 파일 113 단언 전부 초록**.

★이것은 **가드를 약하게 만든 것이 아니다.** 가드가 재는 명제는 「TS == 파이썬」
 이고, 양쪽을 같은 새 기저로 맞춘 뒤에도 그 명제는 그대로 검사된다. 벡터를
 손으로 고쳤거나 허용오차를 넓혔다면 그건 약하게 만든 것이다 — 안 했다.

⬜**다음 사람에게**: `scenario_basis.json` 을 다시 구우면 **반드시** 세 자리를
 같이 움직인다 — `backend/output/` · `src/lab/model/artifacts/` ·
 `src/lab/scenario/`, 그리고 `guards/scenario-parity.vectors.json`. 넷 중 하나를
 빠뜨리면 조용히 갈린다. 이번에 내가 셋째·넷째를 빠뜨렸다가 가드에 걸렸다.
