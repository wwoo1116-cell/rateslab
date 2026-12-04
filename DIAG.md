# DIAG.md — 지금 코드가 실제로 하는 일 (2026-12-04 10:20)

읽기만 해서 잰 것. 모든 줄에 `파일:줄`. 추측한 곳은 그렇다고 적었다.

## 1. A/C 결합 경로 — ★A·C 는 슬리브가 아니라 **결합 방식 둘**이다

브리프가 「A/C split 을 지운다」고 한 그 A·C 는 포트폴리오도 슬리브도 아니고
**같은 세 슬리브(`rv`·`mr`·`momentum`, `portfolio_sim.py:86`)를 섞는 방법 두 가지**다.
차이는 불리언 `vol_timing` 하나뿐 — `allocate.py:112`·`146`, `portfolio_sim.py:301`.

| | 무엇 | 어디 |
|---|---|---|
| A | 슬리브를 **사전 변동성 동일**로 섞는다 | `allocate.py:18-24` |
| C | 거기에 **북 전체** 총위험을 목표 변동성에 맞춘다 | 같은 곳 |
| B | 오너 지시로 폐기 | `allocate.py:18` |

- 백테스트 레인은 둘 다 돌린다 — `portfolio_backtest.py:61-62` `METHODS`.
- 시뮬 레인은 **A 만** 낸다 — `portfolio_sim.py:113-116` `COMBOS`.
- 온디맨드는 둘 다 받는다 — `ondemand.py:379` `vt = inp["method"] == "C"`.

### 사전 σ 사이징 (ex-ante)

- 백테스트: 주 시작마다 σ 를 **다시 잰다**. `sd = pstdev(series[i-60:i])` —
  `allocate.py:89-92`(`_sigma_before`, **`i` 를 뺀다** = 미래 안 봄),
  `want[k] = TARGET_SIGMA / sd` `allocate.py:134`, `share = want/Σwant` `:136`.
- 시뮬/온디맨드: σ 를 **시작일에 얼린다**. `portfolio_sim.py:274`,
  `frozen_sigma` `ondemand.py:546`, 근거 주석 `portfolio_sim.py:225-228`.
- 상수: `VOL_LOOKBACK=60` `allocate.py:42` · `TARGET_SIGMA=1_000_000`원/일 `:45` ·
  `BUFFER_PP=0.025` `:49` · `BARS=252` `:38`.

### ★한도는 **아무 데서도 안 걸린다**

`DV01_LIMIT = 100_000_000.0` `allocate.py:67` — 리포 전체에서 이 이름이 쓰인 곳은
**그 정의 한 줄뿐**이다. 주석도 그렇게 적혀 있다(`:65-66` 「지금은 스톱에 안 쓴다」).
현금 한도도 없다. 실제로 걸리는 것은 **북 단위 낙폭 스톱** 하나다 —
`allocate.py:191-204`, 문턱 `(peak-run) >= 1.5 × pstdev(직전60) × √252`
(`STOP_VOL_MULT=1.5`·`STOP_SCALE=0.5` `:61-63`), 20봉 미달이면 안 본다 `:201`.
되돌리는 규칙은 **없다**(`:171`).

→ 브리프의 순 DV01 3,000만원/bp 는 **새 수**다(기존 죽은 상수는 1억). 새로 세우고
  실제로 걸어야 한다.

### 비용

`pf0/costs.yaml` — `round_trip_bp: {irs 1.0, ktb_cash 1.0, ktb_futures 1.0, credit 2.0}`,
`multipliers: [0.0, 0.5, 1.0, 2.0]`. 적용은 `|ΔDV01| × rt / 2`(편도) —
시뮬 `pf0sim/book.py:57`, 엔진 `pf0/engine.py:86-90`.
**브리프의 「거래 DV01 당 0.5bp · 크레딧 2bp」와 이미 맞는다**(왕복 1.0 의 절반 = 0.5).
실제로 비용이 붙는 것은 **RV 뿐** — MR·모멘텀은 제 엔진 비용을 뺀 순수치로 들어온다
(`costs.yaml` 머리, `portfolio_backtest.py:206`).
⚠ 0일차 비용이 엔진은 받고(`engine.py:88`) 시뮬은 안 받는다(`book.py:55-57`) — 기존 불일치.

## 2. `/api/pf-sim/*`

라우트는 **둘**이다 (`portfolio_sim_run.py:34`, 장착 `app/main.py:4615`):

| 메서드 | 경로 | 핸들러 |
|---|---|---|
| POST | `/api/pf-sim/run` | `portfolio_sim_run.py:89` (`StreamingResponse`, 20초 공백 하트비트 `:36`) |
| GET | `/api/pf-sim/progress` | `portfolio_sim_run.py:112` |

요청 `RunRequest` `:58-78`: `days`(1~730) · `case` · `anchorTenor` · `shockBp`(±1000) ·
`spread1yBp` · `spread10yBp` · `shape` · `waypoints`(≤8) · `events`(≤8) · `method` · `stop`.
응답 상단 키 `ondemand.py:551-555`: `scenario`·`hash`·`inputs`·`asof`·`isPreset`·`keys`·
`combo`·`horizon`·`cached`·`wallMs`. `scenario` `:420-436`: `weights`·`dv01`·`riskScale`·
`daily`(누적)·`maxDrawdown`(음수 규약)·`path[{week,date,irs10y,trigger}]` 등.

**주장 (a) 「비중이 시작일에 고정」 — 참 (시뮬/pf-sim 레인에서만).**
`want` 가 루프 **밖**에서 한 번 계산되고(`portfolio_sim.py:274`) `cur = dict(want)` 로만
대입된다(`:297`). 근거 주석 `:260-262` 「되맞춤은 첫 주 한 번이고 위험 몫은 내내 정확히 1/3」.
백테스트 레인은 **안 고정**이다(`allocate.py:133` 이 매주 다시 잰다).

**주장 (b) 「C = A × 상수」 — 시뮬 레인에서 참, 백테스트에서 거짓.**
증거: `portfolio_sim.py:303-304` 의 창이 `range(warm_n-60, warm_n)` 로
**주 색인 `i` 를 안 쓴다** ⇒ `cur_gross` 가 매주 같은 수. 실측 **0.617067** 26주 내내
(`portfolio_sim.py:89-97`). 백테스트는 창이 `range(i-60, i)` 라 진짜 다른 북(`allocate.py:148`).
※ 상수배는 **북 전체**에 걸리는 것이고 슬리브별 관계가 아니다(비중은 A·C 동일, `gross` 만 다름).

## 3. 전략별 포지션/DV01 과 부호 규약

**전역 규약: `+DV01` = 리시브 / 롱 듀레이션 (금리 내리면 번다).**
`pf0/engine.py:6-9` `pnl[t+1] = -DV01[t]*dy_bp + carry - cost`, 코드 `:78` `mtm = (-dv*dy)`.
재확인 `app/sleeve.py:467`. 엔진의 `direction` 칸만 **부호가 반대**이고 변환은 한 곳에서
한다 — `pf0/rateslab.py:230-244`.

| 전략 | 포지션 함수 | DV01 칸 | 부호 |
|---|---|---|---|
| RV | `adapter_rv.py:218 load()` / 시뮬 `pf0sim/signal.py:275 rv_dv01` | `dv01_krw_per_bp` | 크레딧 다리 **+**`UNIT_DV01`(`adapter_rv.py:185`), IRS 헤지 **−**(`:196`) = 크레딧 롱 + IRS 페이 헤지. `UNIT_DV01=1e6`, K=3 |
| MR | `portfolio_backtest.py:223 mr_sleeve()` / 시뮬 `signal.py:175 mr_dv01` | `dv01` (**절댓값** — 방향 없음) | 다리 부호 `signal.py:49-59`, 다리 합 = 0(중립) `:52-53`, `MR_NOTIONAL=1e6` |
| Momentum | `adapter_momentum.py:69 load()` / 시뮬 `signal.py:209 mom_dv01` | `dv01_krw_per_bp` = `Σ BW[b]·pos/100` | `adapter_momentum.py:9-11` 같은 항등식 |

⚠ 집계 단계에서 **부호가 일부러 버려진다** — `portfolio_sim.py:374-381` `weekly_dv01` 이
`배율 × Σ|DV01|` 를 낸다. 즉 지금 `/api/pf-sim` 응답만으로는 리시브/페이를 **복원할 수 없다**.

## 4. KTB 3Y/10Y 선물내재수익률 — 2017 이후 **있다. 단 CSV 가 아니라 MySQL 에만.**

| 테넌 | 테이블 | 칸 |
|---|---|---|
| 3Y | `infomax.daily_ktb_price` | `일자` · **`선물내재수익률`**(퍼센트) |
| 10Y | `infomax.daily_lktb_price` | 같음 |

선언 `app/futures.py:85`, 질의 `:171-174`. 실측(2026-12-04 조회):
2017-01-01 이후 **3Y 2,431행 · 10Y 2,432행**, 2017-01-02 → 2026-12-03, **결측 0**.
5일 넘는 공백 11개는 전부 한국 연휴. 양쪽에 다 없는 거래일은 **2019-02-15 하루**
(`futures.py:901-905` 에 이미 기록된 그 날).

★두 가지 못 어기는 규약 (`futures.py:96-125`):
1. `price_adj`(= `mkt_futures_investor_close.CLOSE`)는 **후방조정**이라 **차분에만** 쓴다.
   가격을 역산해 수익률을 만들면 중위 89.5bp(3Y)·28.5bp(10Y) 틀린다. 시험이 막는다
   (`test_futures.py::TestNoInversionOfAdjusted`).
2. **레벨·스프레드·분위는 벤더 `선물내재수익률` 만**이 정본이다.
3. 내재수익률 계열에는 **롤 불연속**이 있다(3Y 중위 5.70bp·최대 27.2bp,
   10Y 3.40/16.3bp — `futures.py:442-445`). **차분하려면 롤일을 가려야 한다**
   (`roll_days` `:456-497`; 안 가리면 109 FUT 거래 중 35개가 1bp 넘는 유령 Δ 였다).

폴백(브리프 §2): IRS 3Y/10Y 일별은 `sim_portfolio.mkt_irs_close`
(`mysqldb.py:84`, 칸 `irs_3y`·`irs_10y`, 2016-01-04 → 2026-12-03, 2,701행) — 역시 완전.

→ **선물 자료가 있으므로 폴백은 안 쓴다.** 다만 DB 에만 있어 재현이 안 되므로
  **오늘 CSV 스냅샷을 떠서** 그 위에서 계산한다(D-5).

## 5. RV 점수 버킷과 거래수 — ★**버킷이란 것이 없고, 있다고 봐도 전부 30거래 미달**

- 점수: `rv.py:1244-1246` `score = 0.5·spreadVolPct + 0.5·rank_pct(relRv)`,
  `relRv = 0.40 zAbs + 0.40 zSector + 0.20 zCurve` (`RV_WEIGHTS` `rv.py:1025`).
  `cheapBp = now - mean(창)` `:1176` — **σ 가 아니고 bp 편차**다.
- **점수 구간화(bucketing)는 리포에 없다.** `score`·`cheapBp`·`relRv` 는 연속 실수고
  쓰임은 순위뿐(`_rank_map` `rv.py:1251`). 점수 구간을 가진 것은 RV 가 아니라 MR 이다
  (`scripts/cta_as_warning.py:97`).
- 실제 매매 규칙은 화면이 아니라 어댑터가 준다 — `adapter_rv.py:135-157` `picks()`:
  월말 되맞춤, `rank_pct` 로 **가장 싼 섹터×테너 3칸**(K=3) 롱, 칸마다 `UNIT_DV01=1e6`,
  IRS 페이로 DV01 헤지. 여기서 「버킷」은 **섹터×테너 칸**을 뜻한다.
- 실측 거래수 (`backend/.cache/pf0_rv.parquet`, 8,116행, 2021-01-29 → 2026-12-02,
  72회 월말 되맞춤, 47칸, 칸-월 351개):
  **47칸 전부 30거래 미달.** 최대 `CARD:10Y` 26 · `BD:9M` 20 · `BD:1.5Y` 19 … 10칸은 ≤2.
  (2017 이 아니라 2021 부터인 것은 선물 자료가 아니라 **크레딧 매트릭스 적용 범위**가 묶는다.)
- **버킷별 「보정된 기대 이동폭」은 없다.** 원점수/분위뿐이다.

→ 브리프 §2 폴백 발동: **원점수 순위로 간다**(D-6).

## 6. Momentum 매크로 신호 넷의 실제 자료

소비: `app/momentum.py:85-90`(테마·한글 이름), 적재 `:124-138`, 다리 조립 `:255-276`.
CSV `backend/data/macro_themes_daily.csv` 는 **이 리포가 만들지 않는다** —
`…/Project/data/krw-macro-vintage/src/build_themes.py` 가 구워서 복사해 온 것(`momentum.py:92-95`).

| 신호 | 실제 바탕 계열 | 부호 |
|---|---|---|
| 경기순환 `cycle` | OECD 빈티지 월간 **수출(EX, 원화)** · **CPI(CP)** 의 성장률 1년 변화 평균 (`pull_oecd.py:18-19,55`), 또는 BoK 전망판 `cycle_bok_daily.csv` | `build_themes.py:137` 에서 **이미 한 번 뒤집혀 저장된다**, 그 뒤 `np.sign` (`macro_paper_fix.py:133`) |
| 통화정책 `policy` | 구운 판 **ECOS `ktb_1y`**(국고 1년, `817Y002`/`010190000`) · 등록판 **`msb_2y`**(통안 2년, `010400002`) | `-(ktb_1y - ktb_1y.shift(250))` `build_themes.py:129` / 등록판 `macro_paper_fix.py:121` |
| 국제교역 `trade` | **krw-neer 수출가중 NEER 바스켓** `krw_neer_daily.csv` 칸 `neer`(`n_ccy_used>=24` 걸러) | `log(neer).diff(250)` `build_themes.py:131` |
| 위험선호 `risk` | 구운 판 **KOSPI − 국고10년 근사 채권수익**(듀레이션 8.0) · 등록판 **KOSPI 초과수익 vs 콜금리**(`call_1d`, `010101000`) | `build_themes.py:133-134` / 등록판 `macro_paper_fix.py:123-124`, 슬리브판은 **확장평균 대비** `momentum_irs_books.py:67-72` |

`macro_sign` = 넷 부호의 평균, 하나라도 없으면 NaN (`macro_paper_fix.py:135-137`).
CSV: BOM(`utf-8-sig`), 20칸, **2015-01-02 → 2026-12-03, 2,937행**(마지막 행은 일부 빈칸).

★두 정의가 **진짜로 갈린다**: CSV 의 구운 `policy`·`risk` 칸은 `ktb_1y`·KOSPI−채권이고,
등록 IRS 슬리브는 `msb_2y`·KOSPI−콜 을 **다시 계산**한다. CSV 칸을 그대로 읽으면
슬리브가 아니라 **옛 09-08 선물 북**의 신호를 읽는 것이다 → 화면에 이름을 적을 때 주의.
그리고 `cycle_raw` 는 이미 뒤집혀 저장돼 있어 **또 뒤집으면 조용히 반대**가 된다.

추세 3Y/10Y: 방향 `ctabacktest.py:82-100`(`macross`), 크기 = t값/`TSTAT_CAP=4.0`
(`:267`·`:307`·`:310-327`), 합성 = 다섯 창 `(20,40,60,120,250)` 평균 `momentum.py:76`·`:141-151`.
목표 포지션은 둘이 따로 있다 — 선물 보드 명목 `ctabacktest.py:366-377`·`:444-449`,
**실제 주문표는 IRS 슬리브** `app/sleeve.py:464-502`(`_legs`: `face=|dv01|/pv01*1e8`,
무거래 밴드 `:435-462`, `order`·`heldAfter`).

## 7. 프런트 껍질

- **react-router 가 없다.** Next App Router + 라우트 파일 넷, 앱 전체가 URL 질의
  매개변수로 도는 한 장짜리 클라이언트 페이지. 포트폴리오 화면 = `?g=portfolio`.
  분기 `src/app/page.tsx:645-665` — 데모 플래그면 `<PortfolioTrading/>`(`:661`) 아니면
  `<PortfolioPage/>`(`:665`). 섹션 선언 `src/ui/nav.ts:56`.
- **서브탭 캐논은 `Segmented`** — `src/ui/ControlCard.tsx:177-218`(CDS `SegmentedTabs` 집 포장).
  이미 포트폴리오에 쓰이고 있다: `src/pm/trading/PortfolioTrading.tsx:70-78`
  (`Mode = 'backtest'|'sim'`, `<Box width={240} style={SEG_LIGHT}>`). **여기를 다섯 탭으로 넓힌다.**
- 차트: `TimeChart` 프롭 `src/chart/TimeChart.tsx:95-148`(`dates`·`lines`·`markers`·
  `priceLines`·`markLines`·`height`·`accessibilityLabel`**필수**·`hoverLabel`),
  `TimeLine` `:46-75`(`color: (p)=>string`·`area`·`dash`·`width`·`kind:'line'|'histogram'`),
  `useStackedScales` `:458`. 팔레트 `src/chart/palette.ts:42-82`(`up`·`down`·`line`·`fgMuted`·
  `resolve`·`dim`), `readPalette` `:213`·`useLwPalette` `:240`. 생김새는 `canonOptions` 한 곳.
- KPI: `StatColumn({title,children})` `src/ui/Stat.tsx:30`, `Stat({label,value,tone,note})` `:52`
  (`value` 는 **이미 포맷된 문자열**). 리드아웃 `ChartReadoutStrip` `:154-166`, `READOUT_STRIP_H=26`.
- ★**`InstrumentTable` 은 재사용 못 한다** — `src/table/rows.ts` 의 `Row` 에 못박혀 있다
  (`InstrumentTable.tsx:200-251`). 데스크 표는 CLAUDE.md 캐논대로 CDS `Table/TableRow/TableCell`
  + `ROW_H`(60)·`tint.ts`(`tintStyle`·`directionClass`·`directionGlyph`·`unsignedDelta`)로 직접 세운다.
- **새 끝점은 `src/lib/staticPaths.ts` 에 적는다** — `API_BASE` 를 화면이 이어 붙이면
  `guards/production-env.test.ts` 가 깨진다(`src/lib/apiBase.ts:110-112`).
  404 문구는 `ROUTE_MISSING_DETAIL` `apiBase.ts:165` 를 쓴다(CLAUDE.md 규칙).

---

## 이 진단이 계획을 바꾼 네 가지

1. **한도를 「고치는」 일이 아니라 「세우는」 일이다** — 순 DV01·현금 한도가 지금
   아무 데서도 안 걸린다(죽은 상수 1억 ≠ 브리프의 3,000만).
2. **선물 자료는 있다** → 폴백 불필요. 단 DB 전용이라 **CSV 스냅샷**을 뜬다.
3. **RV 보정은 포기한다** → 47칸 전부 30거래 미달이므로 원점수 순위 + 표기.
4. **표는 새로 세운다** — `InstrumentTable` 이 `Row` 에 묶여 있어 재사용이 불가능하다.
