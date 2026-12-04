# API.md — 결합 북 적재물 계약 (2026-12-04, **얼렸다**)

화면 다섯이 읽는 모양. **정본은 `src/pm/book/types.ts`** 이고 이 문서는 그 요약과
끝점·규약이다. 타입이 바뀌면 이 문서도 같이 바뀐다 — 둘이 갈리면 타입이 이긴다.

모형 자료: `src/pm/book/mock.ts` (`mockCombined` · `mockStrategy` · `mockSimulation`).
화면은 **모형으로 먼저 세우고** 엔진이 붙으면 컨테이너만 바꾼다.

## 끝점 셋

| 메서드 | 경로 | 적재물 |
|---|---|---|
| GET | `/api/pfbook/combined?cost=1.0` | `CombinedPayload` |
| GET | `/api/pfbook/strategy/{rv\|mr\|momentum}?cost=1.0` | `StrategyPayload` |
| GET | `/api/pfbook/simulation?cost=1.0` | `SimulationPayload` |

- `cost` 는 `0.5` · `1.0` · `2.0` 셋만 받는다. 다른 수는 **400** 이다.
- 끝점 주소는 **`src/lib/staticPaths.ts` 에만** 적는다. 화면이 `API_BASE` 를 이어
  붙이면 `guards/production-env.test.ts` 가 깨진다.
- 404 문구는 `lib/apiBase::ROUTE_MISSING_DETAIL` 을 쓴다. 화면이 더할 것은
  「이 화면은 `/api/pfbook` 을 읽어요」이고 **원인이 아니다**(CLAUDE.md 규칙).

## 단위 규약 — 어기면 수가 1억 배 틀린다

| 무엇 | 단위 |
|---|---|
| 돈 | **원(KRW)**. 「억」은 화면이 포맷할 때만 |
| DV01 | **원/bp**. 순 한도 `30_000_000` |
| 금리·변화·문턱 | **bp** (보유표의 `yieldPct`·`rate*` 만 **%**) |
| 비중·몫 | **0~1 분수**. 화면이 ×100 한다 |
| 분위 | **0~100** |
| 낙폭 | **음수** (`maxDrawdown: -1234`) |
| 부호 | **`+DV01` = 리시브** (금리 내리면 번다) |
| 회복 기간 | 영업일. **`null` = 「아직 회복 안 됨」**이고 0 이 아니다 |

## 화면별 적재물 (요약)

### 1. 결합 북 — `CombinedPayload`

```
kpi          { calmar, annualPnl, maxDrawdown, recoveryDays, costShare, riskMult }
allocation   { rows[{strategy, assigned, redistribution, final}], note }
pnl          { dates[], cum[], drawdown[] }
marketVol    { mult, regime, statePct,
               gauges[{tenor, pct, volBp, adverse}],
               history{dates[], pct3[], pct10[], state[]} }
limits       { rows[LimitRow], mrLegs[{tenor, dv01, limit}] }
monthly      { columns[배정,Jan..Dec,현재], rows{strategy: number[]}, markers[] }
performance  [{cost, annualPnl, maxDrawdown, recoveryDays, calmar}]   // 비용 셋
```

- `allocation.note` · `drawdown.rule` · `events[].text` 같은 **문장은 백엔드가 쓴다.**
  화면이 조립하지 않는다 — 그러면 같은 규칙이 두 곳에 적히고 한쪽만 낡는다.
- `monthly.rows` 는 **열마다 합이 1** 이다(100% 누적 기둥 하나).
- `marketVol.gauges[].adverse` 가 상태를 만든 계약이다(= 분위가 큰 쪽).

### 2. 전략 — `StrategyPayload`

```
header       { finalRisk, assigned, delta, calmar, annualPnl, maxDrawdown, recoveryDays }
pnl          { dates[], cum[] }
limits       LimitRow[]                 // 전략마다 다른 줄들
drawdown     { dates[], drawdown[], threshold, cut, rule }
trades       [{date, instrument, deltaDv01, cost, reason}]
rv?          { holdings[], waiting[], totals, calibrationNote }
mr?          { holdings[], zBars[25], entryZ, unchangedNote, blockMult }
momentum?    { holdings[], trend[], macro[], target[], room{receive,pay,othersNet} }
```

- `rv`·`mr`·`momentum` 중 **하나만** 채워진다(`strategy` 가 어느 것인지 말한다).
- `rv.calibrationNote` 는 **미보정 표기**다. 반드시 화면에 세운다 — 섹터×테너 칸마다
  거래가 30건에 못 미쳐(최대 26건) 보정된 기대 이동폭을 만들지 않았다.
- `mr.unchangedNote` 도 반드시 세운다 — MR 내부는 바뀌지 않았다.
- `momentum.room` 은 **비대칭**이다: `receive = 3,000만 − 나머지 순`,
  `pay = 3,000만 + 나머지 순`, 둘 다 **양수 크기**.

### 3. 시뮬레이션 — `SimulationPayload`

```
scenarios  [{key, label, pnl, maxDrawdown, blurb,
             path{dates[], rate3y[], rate10y[]},
             weeklyWeights{dates[], rows{strategy: number[]}},
             multPath[],                       // weeklyWeights.dates 와 같은 축
             byStrategy{rv,mr,momentum}, events[PathEvent]}]
basisNote
```

- `PathEvent.day` 는 **경과일 오프셋**이다(달력일이 아니라 경로 시작부터의 날수).
- `multPath` 는 `weeklyWeights.dates` 축을 **공유한다** — 길이가 같아야 한다.

## 얼린 뒤에 바꾸려면

이 계약은 화면 다섯이 동시에 붙들고 있다. 바꿔야 하면 **타입을 먼저 고치고**
`mock.ts` 를 맞추고 이 문서를 고친 뒤 화면을 고친다. 거꾸로 하면 `tsc` 가
다섯 곳에서 동시에 깨진다.
