# -*- coding: utf-8 -*-
"""투자자별 수급 — **Strategy 네 번째 세입자**.

[OWNER 2026-10-16] 「선물+현물 둘 다 · 새 세입자」. 계획 정본은
`docs/PLAN_flow_tenant_2026-10-16.md`.

## 이 면이 **순위면이 아니라 대조면**인 까닭

투자자별 순매수는 **영합**이다 — 한쪽의 순매수가 다른 쪽의 순매도와 같다. 그래서
대분류(외국인·기관계·개인·기타)에 순위를 매기면 **매일 같은 두 줄**이 나온다.
실측(2026): 외국인과 기관계의 상관이 **3년 −0.9996 · 10년 −0.9992**이고, 둘의 합
(= 개인 + 기타)은 중위 176 / 114 계약이다. 그래서 대분류는 **대조**로 세우고,
순위는 기관계를 세분한 하위 분류가 진다 — 거기에만 진짜 경쟁이 있다.

## 순위 키 — **백분위**, 그리고 하한 [OWNER 2026-10-19 · 백분위 2026-10-21]

규모로 세우면 외국인·증권이 매일 1·2위라 화면이 날마다 같은 말을 한다. 자기
직전 252봉 **분포 안의 자리**로 세운다 — 인접 세입자 Mean Reversion 이 밴드
대비 위치를 재는 것과 같은 결이다.

★**자는 σ 가 아니라 백분위다** [OWNER 2026-10-21 — 외부 관례]. CFTC COT 를 읽는
관례가 이것이고(「COT index」), σ 를 안 쓰는 까닭 셋이 다 우리에게 해당한다:
① 흐름은 **꼬리가 두껍고 비대칭**인데 σ 는 분포를 가정한다 · ② 백분위는
**0~100 에 갇혀** 주체끼리·면끼리 **같은 자**가 된다(계약과 백만원이 한 눈금에
선다 — σ 로는 안 됐다) · ③ 「상위 몇 %」가 「2.3σ」보다 바로 읽힌다.
정렬은 **`|백분위 − 50|`** 이다 — 큰 매수와 큰 매도가 **둘 다** 극단이다
(종전 `|σ|` 와 같은 뜻).

⚠⚠**백분위로 바꿔도 하한은 못 없앤다** [실측 2026-10-21 — 내가 틀렸다].
바꾸기 전에 「백분위는 안 터지니 하한을 없앨 수 있다」로 적었는데, **전수로 재니
아니었다.** 하한 아래 주체가 1위를 가져가는 비중:

    선물 3Y   백분위 **37.9%**(908/2,393)  ↔  σ 36.6%
    선물 10Y  백분위 **60.8%**(1,454/2,393) ↔  σ 57.4%
    현물 ALL  백분위 **29.1%**(449/1,543)   ↔  σ 27.7%

★**백분위가 오히려 살짝 더 샌다.** 까닭은 분명하다 — 종금이 **10계약** 거래한 날
(2017-01-13, 일평균 |순| 2계약) 백분위가 97.6 이다. 그 수는 **옳다**. 자기
이력으로는 극단이 맞다. 다만 **뜻이 없다.** 하한이 막고 있던 것은 σ 의 폭발이
아니라 **그 뜻 없음**이었고, 그래서 백분위에도 그대로 필요하다.

실측 일평균 |순매수|(직전 252봉):

    3Y  외국인 8,399 · 기관계 8,324 · 증권 6,961 · 은행 3,805 · 투신 1,338 ·
        연기금 702 · 보험 570 │ 개인 225 · 기타 64 · 종금 27
    10Y 외국인 4,129 · 기관계 4,085 · 증권 3,461 · 은행 1,140 · 투신 589 ·
        보험 557 │ 연기금 314 · 개인 142 · 기타 40 · 종금 1

500 이 그 틈을 가른다. 면마다 순위 대상이 달라지는데 **자료가 정하는 것**이라
그대로 두고, 빠진 주체는 지우지 않고 `ranked: False` 로 같이 내보낸다.

## 함정 다섯 (계획 §1 — 전수로 다시 쟀다)

① **`INST`(기관계)는 동료가 아니라 상위 집합이다.**
   `INST = SECU + TRUST + BANK + INSUR + MERCH + PENS` 가 **5,288행 전부에서
   오차 0**. 두 층을 같이 더하면 기관을 두 번 센다.
② **`ETCQUANTITY` 칼럼이 없다.** `ETCPRICE / CLOSE` 로 역산하면 안 된다 —
   `CLOSE` 는 후방 조정된 연속 계열이라 수준이 없다(`futures.py` 머리, 3Y 중위
   89.5bp 틀림). **영합 폐쇄**로 구한다: `ETC = −(INST + FRGN + INDI + GOVT)`.
③ **`GOVT`(정부)는 죽은 칼럼이다** — 전 구간 0. `excluded` 에 적고 뺀다.
④ **현물에 중복 22,775조합**(`date,isin,market,buysell` 기준). `deal_time`
   최대값 행 한 장만 쓴다.
⑤ **현물이 `bis_otc_investor_daily` 와 안 맞는 것은 결함이 아니다**
   [대사 완료 2026-10-19]. 첫 판은 「은행만 어긋나고 외국인· 보험은 맞는다」로
   적혀 있었는데 그것이 **하루치 우연**이었다 — 10-16 로 다시 재니 외국인
   −40,001 · 보험 −340,000 · 개인 −37,551 · 기금공제 −39,300 으로 **열 주체 전부**
   어긋났다(장외· 순매수· `kind='국채'`· 백만원).

   두 표는 **설계가 다른 측정**이라 서로를 판정할 수 없다. 가른 자는 영합이다:

   - `ktb_investor` 는 **주체 합이 0** 이다 — 30영업일(09-01~10-16) 전부, 잔차
     −1~−3백만원(반올림). 양쪽 다리를 다 적는 **완결 회계**라는 뜻이고, 그래서
     딜러(`financial_investment`)가 한 주체로 선다(10-16 순매수 −333,904).
     `매수 − 매도 = 순매수` 도 50칸 전부 일치.
   - bis 는 **한쪽 면만** 적는다 — 매수 `전체` 2,580,670 = 부분들의 합이고
     `증권사간` 은 0 이다. 딜러가 아예 빠져 있으니 합이 0 이 될 수 없다.

   즉 bis 의 투자자 행은 「최종 투자자 한 다리」이고 ktb 는 「두 다리 전부」다.
   채권 모집단(`kind='국채'` 대 국고 종목별)까지 다르다 — 어긋남이 400억· 3,600억
   처럼 **둥근 수**인 것이 종목 몇 개가 한쪽에만 있다는 신호다.

   화면이 쓰는 수는 `ktb_investor` 한 원천이고 그것은 제 안에서 닫힌다. 대사는
   **끝났다** — bis 를 섞으면 안 되고, 그것이 이 모듈이 한 원천만 읽는 이유다.

## 두 원천의 `asof` 가 **다른 것이 정상**이다 [OWNER 2026-10-19]

현물이 선물보다 늦게 들어온다. 실측(2026-10-19 10:11): 선물은 금요일(10-16)치를
08시대에 받았고 현물은 아직 10-15 였다. **결측이 아니라 안 온 것**이다. 그래서
`watermark()` 가 두 표를 잇는 **복합**이어야 한다 — 한쪽만 세면 다른 쪽이 들어와도
캐시 열쇠가 안 바뀐다.

## 종가 기준이다 — 일중 틱 없음

`infomax_API.investor_intra` 는 오늘치까지 있지만 `underlying` 이 **빈 문자열**이라
계약코드를 못 푼다. 일중은 별도 레인이다.

## ★가격 × 미결제약정 2×2 [OWNER 2026-10-21 — 「해외에선 어떻게 해?」]

선물 데스크의 **1차 판독**이고, 같은 순매수를 네 가지로 가른다:

|  | 미결제 ↑ | 미결제 ↓ |
|---|---|---|
| 가격 ↑ | 신규 매수 | 숏 커버 |
| 가격 ↓ | 신규 매도 | 롱 청산 |

같은 「+5,000계약」이 **새로 산 것**인지 **숏을 되돌린 것**인지를 순매수 혼자서는
말하지 못한다. 미결제가 늘면 포지션이 **생긴 것**이고 줄면 **풀린 것**이다.
이 데스크의 선례도 같은 쪽을 가리킨다 — KTBF 외인수급 레인에서 살아남은 둘 중
하나가 OI 분해였다.

배관은 **0** 이다. `INTEREST`·`VOLUME`·`CLOSE` 가 이 모듈이 이미 읽는 표에 있고
(실측: 2,646봉 · NULL 0), 종전 쿼리가 수량 칼럼만 골라 왔을 뿐이다.

⚠**셋을 조심한다.**

1. **`CLOSE` 는 후방 조정된 연속 계열이라 수준이 없다**(`futures.py` 머리 · 함정 ②).
   2×2 는 **차분의 부호**만 쓰므로 유효하지만, 화면이 그 선에서 **값을 읽으면 안 된다**.
   그래서 `priceNote` 가 그 사실을 싣는다.
2. **미결제는 시장 전체 한 수**다 — 주체별 미결제가 아니다. 그래서 2×2 는 **시장의
   말**이고, 「누가」는 옆의 순매수 표가 진다. 둘을 한 주체의 포지션으로 읽으면 안 된다.
3. **가격이지 금리가 아니다.** 선물 가격 ↑ = 금리 ↓. 라벨을 금리로 바꾸지 않았다 —
   2×2 의 네 이름은 **가격 기준**으로 정의된 외부 관례이고, 여기서 뒤집으면 그
   관례를 읽어 온 사람이 거꾸로 읽는다. `basis` 가 부호 규약을 적는다.

## ★보유잔량 — 누적 순매수는 **포지션이 아니다** [OWNER 2026-10-21]

누적 순매수는 **시작일이 임의**다. 창을 바꾸면 수가 바뀌므로 「지금 얼마나 들고
있나」를 답하지 못한다. 외부 관례는 흐름 옆에 **보유잔량/보유비중**을 같이 둔다.

원천은 `Mirae_DB_통합.종목별 <주체> 보유잔고` **아홉 표**다 — `일자`·`종목코드`·
`<주체>_잔고수량`, **2005-09-20~2026-10-20(21년)**. 흐름보다 훨씬 길고 흐름의
2016~2019 공백을 덮는다.

### ★단위와 짝을 **전수 대사로** 확정했다

규약은 `flow.py` 가 검증한 것 그대로(`market='전체'`·`buysell='순매수'`·
`deal_time` 최대값 한 장). 2024-01-01 이후 (종목 × 날짜) 칸에서 `Δ잔고 / 순매수`:

    단위  **Δ잔고수량 = 100 × 순매수(백만원)**  → `잔고수량` 한 단위 = **액면 1만원**.
          비율 중위가 여덟 짝 전부 **정확히 100.000** 이고, 총합도 맞는다
          (외국인 전 종목 33,238,707,524 × 1만원 = **332조원**).

    짝    보험기금 ↔ insurance + fund_or_mutual_aid   66.8% → **99.7%**
          투신 + 사모펀드 ↔ asset_management          93.1% → **99.7%**
          정부 ↔ government_or_municipal                      **99.5%**
          종금 ↔ other_financial                              94.0%
          외국인 ↔ foreigner                                  93.6%
          개인 ↔ individual                                   79.5%
          기타법인 ↔ other_corporate                          78.4%
          은행 ↔ bank                                       ⚠**45.1%**

⚠**은행이 약하다.** 중위는 정확히 100.000 인데 칸의 절반만 맞는다 — 수준이
틀린 게 아니라 **어긋나는 날이 많다**는 뜻이다. `financial_investment` 를 더해
보면 **더 나빠진다**(중위 −6.156 · 4.6%) → 딜러가 은행에 숨은 것이 아니다.
까닭을 모르므로 **적어만 두고 수를 고치지 않는다.**

⚠⚠**딜러(`financial_investment`)는 보유잔고에 아예 없다.** 흐름의 1위 주체인데
(일평균 7,947억) 짝이 없다. 그래서 그 줄의 보유 칸은 **`None`** 이고, 화면이
「없다」를 적는다 — 0 으로 두면 「안 들고 있다」로 읽힌다.

★**함정 ⑤(ktb 대 bis)의 새 판이다.** 두 측정은 설계가 다르다 — 흐름은 거래,
잔량은 보유다. 섞어서 서로를 판정하지 않는다. 짝은 위 표가 **자료로** 정한
것뿐이고, 짝이 없는 주체는 비워 둔다.

## ★DV01 환산 — 「누가 듀레이션을 가져갔나」 [OWNER 2026-10-21]

금리 데스크는 흐름을 **계약수로 적지 않는다.** 3년 1만 계약과 10년 1만 계약은
다른 물건이라, 환산 없이는 만기물을 **더하거나 비교할 수 없다.** 그래서 눈금을
하나 더 둔다 — `unit='dv01'` 이면 모든 주체 계열이 **원/bp** 로 선다.

실측(2026-10-20 벤더 내재금리 3.909%·4.189%): 3년 한 계약 **28,562원/bp** ·
10년 한 계약 **84,134원/bp** — **2.95배**다. 계약수를 그냥 더하면 10년 한 계약을
3년 한 계약과 같게 센다. 현물도 같다(백만원 액면당): 2Y 191 · 3Y 281 · 5Y 449 ·
10Y 811 · 20Y 1,345 · 30Y 1,683 · 50Y 2,060원/bp — **끝과 끝이 10.8배**다.

⚠**원단위를 지우지 않는다.** `unit='native'`(기본)이 계약·백만원이고 그것이
원천의 수다. DV01 은 **덧눈금**이다 — 환산이 섞이면 원천과 대조할 수 없다.

### 금리는 **어디서** 오나 — 둘이 다르다

- **선물**: 벤더 내재금리(`futures.load().series[t].implied`). 축이 이 모듈의
  선물 축과 **같다**(둘 다 2,646봉 · 2016-01-04~2026-10-20). ⚠**조정가에서
  역산하지 않는다** — 그렇게 재던 값이 최대 182bp 틀린 기록이 있다
  (`futures.dv01_of` 머리).
- **현물**: `creditmatrix` 의 **국고채 커브**(`curve_points`+`interp`).
  ⚠**단위가 소수다**(0.03835 = 3.835%) — `%` 를 받는 PVBP 에 넣기 전에 ×100 한다.
  이 리포가 단위로 세 번 틀린 자리라 시험이 그 환산을 직접 잰다.

### PVBP 가 **둘**인 까닭 — 선물과 현물은 다른 물건이다

선물은 KRX **5% 합성채** 이론가가 규약이라 `futures.dv01_of`(=`synth_pvbp`)를
그대로 쓴다. 현물에 같은 것을 쓰면 **안 된다** — 현물은 실제 쿠폰·실제 가격이다.
그래서 현물은 **par 채권 PVBP**(`par_pvbp`)를 쓴다: 쿠폰 = 시장금리, 반년 지급,
가격 100. 유통 중 채권을 par 로 근사하는 것은 흐름을 듀레이션으로 옮기는
표준 관례이고, 한 바구니가 품은 종목들의 쿠폰이 흩어져 있어 그 이상 정밀하게
갈 근거가 없다.

⚠**근사인 것 셋을 적는다.**

1. **바구니 이름을 만기로 쓴다.** 「10년물」 바구니에는 온더런 10년과 잔존 8년대
   종목이 같이 있다 — 라벨 연수로 재면 그만큼 어긋난다.
2. **`50Y` 는 커브 밖이다.** 국고 커브가 30Y 에서 끝나 `interp` 가 평평하게
   늘린다. 금리는 그렇게 큰 영향이 아니지만(PVBP 는 만기가 주로 정한다)
   **적어 둔다**.
3. **`물가`(물가채)는 명목 커브로 잰다.** 실질금리가 아니라서 수준이 다르지만
   듀레이션 눈금으로는 가깝다. 바구니를 지우는 것보다 적어 두는 것이 낫다.

## 현물 만기물 분리 · PD 인수 · 이동평균 [OWNER 2026-10-19 추가]

① **현물은 만기물로 갈린다.** `ktb_investor` 는 종목(isin)별이고 종목의 만기물은
   `infomax.국채_발행정보` 의 발행일·만기일로 풀린다(`ktb_issuance.tenor_bucket` —
   `bond_issues.tenor_class` 와 89/89 일치, 현물 164종목 전부 덮음). SQL 이 `CASE isin`
   으로 (날짜 × 만기물) 집계를 내고, `ALL` 은 그 합이다 — 그래서 `ALL` 은 10-19 이전
   화면과 **같은 수**다.
② **PD 인수는 자료에 없다 → 노브.** 입찰 당일 그 종목의 열 주체 합이 0 이라(실측
   10-12 3년 2.4조) 발행시장 인수분이 빠져 있다. `pd_share`(금융투자 몫, 은행은
   나머지)를 주면 `ktb_issuance.supply_table` 의 공급(경쟁+비경쟁−매입, 백만원)을 그
   비율로 금융투자·은행 일별 순매수에 **더한다**. 받은 쪽이 보이면 금융투자의 순매도가
   「받은 것을 푸는 것」으로 읽힌다.
   ★**가정인 것과 아닌 것을 가른다** [OWNER 2026-10-20 — 「금융투자가 60%면 남는
   40%는 은행이 하는 거 알고있지?」]. 두 주체가 **나눠 받는다**(합이 100)는 것은
   제도이고 `apply_pd` 가 그렇게만 더한다 — 몫 하나를 받아 나머지를 은행에 준다.
   가정인 것은 **60 이라는 수**다. 공표되지 않는 것은 *어느 PD 가 얼마를 받았나*이지
   두 주체가 나눈다는 사실이 아니다. `basis` 가 그 둘을 갈라 말한다.
③ **이동평균은 서버가 낸다**(§16). 일별 그림의 주체(`daily`)와 창(`ma` ∈ 5·20·60)을
   받아 `series.ma` 로 싣는다. 창 길이 미만 자리는 `None` 이다 — 0 으로 채우면 선이
   지어낸 값으로 시작한다.

## 산술은 DB 를 모른다

영합 폐쇄·누적·편차·순위는 전부 `_fetch` **밖**의 순수 함수다. SQL 없이 잴 수 있어야
시험이 자료에 안 붙는다(`paperlive.py` 의 그 규율).
"""
from __future__ import annotations

import datetime as dt
import re
import statistics as st
from dataclasses import dataclass, field
from typing import Any

from . import ktb_issuance, mysqldb

#: 선물 투자자별. 같은 표의 `CLOSE`·`INTEREST`·`VOLUME` 은 §미결제 분해가 읽는다.
FUT_TABLE = "sim_portfolio.mkt_futures_investor_close"
#: 현물 투자자별 — 데스크의 인포맥스 창고. 대소문자가 섞여 백틱으로 묶는다.
CASH_TABLE = "`infomax_API`.`ktb_investor`"

#: 선물 **대분류** — 서로 더하면 0. `ETC` 는 칼럼이 없어 영합으로 닫는다(함정 ②).
FUT_TOP: list[tuple[str, str]] = [
    ("FRGN", "외국인"), ("INST", "기관계"), ("INDI", "개인"),
]
#: 선물 **기관계 세분** — 이 여섯의 합이 `INST` 다(함정 ①).
FUT_SUB: list[tuple[str, str]] = [
    ("SECU", "증권"), ("TRUST", "투신"), ("BANK", "은행"),
    ("INSUR", "보험"), ("MERCH", "종금"), ("PENS", "연기금"),
]
#: 전 구간 0 인 죽은 칼럼(함정 ③). 영합 폐쇄에는 넣고 화면에선 뺀다.
FUT_DEAD = "GOVT"

FUT_TENORS = ("3Y", "10Y")

#: ★선물 **시장 칼럼 셋** [2026-10-21]. 같은 표에 있는데 이 모듈이 안 읽고 있었다.
#: 실측 2026-10-21: 만기마다 2,646봉 · 2016-01-04~2026-10-20 · NULL 0 · 0 없음.
FUT_MKT_COLS: list[tuple[str, str]] = [
    ("CLOSE", "close"), ("INTEREST", "oi"), ("VOLUME", "volume"),
]

#: 현물 주체 열 — 계층이 없다(선물과 달리 상위 집합이 없다).
CASH_COLS: list[tuple[str, str]] = [
    ("financial_investment", "금융투자"), ("foreigner", "외국인"),
    ("insurance", "보험"), ("asset_management", "자산운용"),
    ("bank", "은행"), ("individual", "개인"),
    ("fund_or_mutual_aid", "기금공제"), ("government_or_municipal", "국가지자체"),
    ("other_corporate", "기타법인"), ("other_financial", "기타금융"),
]

#: 편차를 재는 창(영업일). 계열 자기이력이라 `creditdts.WINDOW` 와 같은 눈금이다.
WINDOW = 252
#: 편차를 내려면 창 안에 이만큼은 있어야 한다.
MIN_OBS = 120
#: ★순위 하한(계약/일). 위 §순위 키의 실측이 근거다 — 이 아래는 분모가 거의 0이라
#: σ 가 폭발한다. **고정하고 화면에 적는다**(`creditdts.FLOOR_BP` 와 같은 자세).
RANK_FLOOR = 500.0
#: 현물 하한(백만원/일). 단위가 다르니 수도 다르다.
#:
#: ⚠**선물처럼 깨끗한 틈이 없다.** 직전 252봉 일평균 |순매수|(백만원) 실측:
#:
#:     개인 24,162 · 기타금융 34,924 · 국가지자체 49,450 │ 기타법인 65,841 ·
#:     보험 132,113 · 자산운용 173,878 · 기금공제 211,689 · 은행 417,606 ·
#:     외국인 498,461 · 금융투자 794,719
#:
#: 선물 쪽은 570 과 225 사이가 2.5배라 500 이 안전했는데, 여기서 가장 넓은 틈은
#: 34,924→49,450 의 **1.42배**뿐이다. 50,000 으로 두면 국가지자체(49,450)가
#: 하한에서 1% 아래라 **날마다 뒤집힌다** — 그래서 그 틈의 가운데로 내린다
#: (기하평균 41,560). 지금 여유는 아래쪽 15% · 위쪽 24%.
CASH_RANK_FLOOR = 40_000.0

#: 장기 합산이 접는 만기물과 그 줄의 열쇠 [트레이더 2026-10-21].
LONG_FOLD_KEYS = ("20Y", "30Y", "50Y")
LONG_FOLD_KEY = "LONG"

#: 현물 면의 만기물 — `ALL` 이 기본이고 10-19 이전 화면과 같은 수다(§현물 만기물 ①).
#:
#: ★`LONG` 이 **고를 수 있는 만기물이 됐다** [2026-12-03 · 깃발 `SAURON_DEMO_2026_12_03`
#: 의 Flow 개정]. 10-21 의 주석은 「세 줄의 합에 해당하는 단일 바구니가 원천에
#: 없으므로 없는 것을 만들어 내지 않는다」였고, 그때는 합이 **표의 한 줄**로만
#: 쓰여서 그 말이 맞았다. 개정판은 만기물 손잡이가 `전체·2년·3년·5년·10년·
#: 20년+·물가` 일곱 칸이고 **20년+ 가 오른쪽 그림을 몰아야** 한다 — 고를 수
#: 없으면 그 칸이 죽는다.
#:
#: 지어내는 것이 아니다: `assemble_cash` 가 **세 바구니를 더해** 만들고, 그것은
#: `cash_matrix` 의 `fold` 줄이 이미 내던 바로 그 합이다(둘이 같다는 것을
#: `test_flow` 가 맞댄다). ⚠`ALL` 과 **겹치므로** 바구니 전부를 도는 자리
#: (`sum_cash_buckets`·`_cash_dv01_scales`)가 이 열쇠를 세지 않아야 한다 —
#: 전자는 `ALL` 을 만든 **뒤에** 더하고, 후자는 `CASH_TENOR_YEARS` 에 없어서
#: 저절로 빠진다.
CASH_TENORS = ("ALL",) + ktb_issuance.TENORS + (LONG_FOLD_KEY,)
CASH_TENOR_LABEL = {"ALL": "전체", **ktb_issuance.LABEL,
                    LONG_FOLD_KEY: "20년 이상"}
#: 만기물을 못 푼 종목이 모이는 바구니. 합계엔 들고 만기물 표에선 빠진다.
CASH_OTHER = "기타"
#: 이동평균 창(영업일). 0 은 끔.
#: ★**120 이 있어야 느린 주체를 본다** [OWNER 2026-10-20]. 보험은 30년물 한 자리에
#: 전 표본 순매수의 88%(134.4조 중 118.0조)를 담는데 그 움직임이 분기 눈금이라,
#: 60일까지로는 가속·감속이 잡음에 묻힌다(아래 §감마의 실측).
MA_WINDOWS = (0, 5, 20, 60, 120)
#: ★보유잔고 — 흐름 열 → 그 열에 짝이 되는 **잔고표들**(§보유잔량 의 그 대사).
#: 짝이 **없는** 열은 여기 없다 — `financial_investment`(딜러)가 그렇다.
HOLD_MAP: dict[str, tuple[str, ...]] = {
    "foreigner": ("외국인",),
    "bank": ("은행",),                      # ⚠일치 45.1% — 적어만 둔다
    "asset_management": ("투신", "사모펀드"),   # 99.7%
    "insurance": ("보험기금",),              # ⚠보험 + 기금공제 가 한 표다
    "individual": ("개인",),
    "other_corporate": ("기타법인",),
    "other_financial": ("종금",),
    "government_or_municipal": ("정부",),
}
#: ★`보험기금` 한 표가 흐름 **두 열**을 덮는다. 그래서 `insurance` 에 붙이고
#: `fund_or_mutual_aid` 는 **비워 둔다** — 같은 수를 두 줄에 적으면 합이 두 배가
#: 된다. 화면이 그 사실을 적는다.
HOLD_MERGED = {"insurance": ("보험", "기금공제")}
#: 잔고수량 한 단위의 액면(원). **전수 대사로 확정**(§보유잔량).
HOLD_FACE_UNIT = 10_000.0
#: 잔고를 **백만원**으로 — 흐름과 같은 자로 적는다.
HOLD_TO_MILLION = HOLD_FACE_UNIT / 1_000_000.0

#: ★국채선물 한 계약의 액면(원). KRX 3년·10년 **둘 다 1억**이다.
FUT_CONTRACT_FACE = 100_000_000.0
#: 현물 순매수 한 단위의 액면(원) — 원천이 백만원이다.
CASH_FACE_UNIT = 1_000_000.0
#: 바구니 이름 → 연수. `물가` 는 10년으로 둔다(발행이 10년·20년이고 10년이 다수).
#: ⚠근사다(§DV01 ⚠1·3). 바꿀 때는 그 절도 같이 고칠 것.
CASH_TENOR_YEARS: dict[str, float] = {
    "2Y": 2.0, "3Y": 3.0, "5Y": 5.0, "10Y": 10.0,
    "20Y": 20.0, "30Y": 30.0, "50Y": 50.0, "물가": 10.0,
}
#: 눈금 둘. `native` 가 원천(계약·백만원)이고 `dv01` 이 덧눈금(원/bp).
UNITS = ("native", "dv01")

#: PD 인수를 받는 두 주체(§현물 만기물 ②).
PD_COLS = ("financial_investment", "bank")

_ISIN = re.compile(r"^[A-Z0-9]{12}$")


class FlowError(RuntimeError):
    """이 화면을 그릴 수 없다."""


@dataclass(frozen=True)
class FlowData:
    """두 원천의 **일별 순매수**. 산술 전의 날것이다."""
    #: 만기 → (날짜, 주체키 → 값). 주체키는 `FUT_TOP`+`FUT_SUB`+`GOVT`+`ETC`.
    fut: dict[str, tuple[list[str], dict[str, list[int]]]]
    #: 만기물(`CASH_TENORS`) → (날짜, 주체키 → 값). 단위 **백만원**. 날짜축은 공통이다.
    cash: dict[str, tuple[list[str], dict[str, list[int]]]]
    watermark: tuple[str, int]
    #: ★만기 → `close`·`oi`·`volume`. 축은 `fut` 와 **같은 날짜**다(§미결제 2×2).
    #: ⚠**기본값이 빈 사전**이다 — 시험 픽스처가 이 필드 없이 `FlowData` 를 짓고,
    #: 없으면 2×2 를 **안 싣는다**(지어내지 않는다).
    mkt: dict[str, dict[str, list[float]]] = field(default_factory=dict)
    #: ★DV01 배수 — 만기 → 봉마다 **한 계약당 원/bp**. 축은 `fut` 와 같다.
    futDv01: dict[str, list[float]] = field(default_factory=dict)
    #: ★보유잔고 — `{"cols": {흐름열: {바구니: 백만원}}, "asof": {표: 날짜}}`.
    #: 없을 수 있다(원천을 못 읽음) — 그러면 화면이 보유 칸을 **안 세운다**.
    holdings: dict[str, Any] | None = None
    #: ★DV01 배수 — 바구니 → 봉마다 **백만원당 원/bp**. 축은 `cash` 와 같다.
    #: ⚠`ALL` 은 **없다** — 바구니마다 환산한 뒤 더해야 하기 때문이다
    #: (`cash_dv01_sum`). 여기에 `ALL` 을 두면 틀린 길이 생긴다.
    cashDv01: dict[str, list[float]] = field(default_factory=dict)


# ── 순수 산술 (DB 를 모른다) ────────────────────────────────────────────────

def close_zero_sum(top: dict[str, int]) -> int:
    """`ETC` — 영합 폐쇄로 구한다(함정 ②). 가격이 아예 필요 없다."""
    return -(top.get("INST", 0) + top.get("FRGN", 0)
             + top.get("INDI", 0) + top.get(FUT_DEAD, 0))


def inst_identity_error(row: dict[str, int]) -> int:
    """`INST − (여섯의 합)`. **0 이어야 한다**(함정 ①, 5,288행 실측)."""
    return row.get("INST", 0) - sum(row.get(k, 0) for k, _ in FUT_SUB)


def cumulative(vals: list[int]) -> list[int]:
    """누적 순매수. 길이는 그대로."""
    out: list[int] = []
    run = 0
    for v in vals:
        run += v
        out.append(run)
    return out


#: 2×2 의 네 이름 — **가격 기준**이다(§미결제 ⚠3). 서버가 말을 쥔다(§16).
OI_NEW_LONG = "신규 매수"
OI_SHORT_COVER = "숏 커버"
OI_NEW_SHORT = "신규 매도"
OI_LONG_LIQ = "롱 청산"


def oi_regime(d_close: float, d_oi: float) -> str | None:
    """가격 Δ × 미결제 Δ → 네 이름 중 하나. 어느 쪽이든 0 이면 `None`.

    0 을 한쪽에 붙이지 않는다 — 「안 움직였다」는 네 칸 어디도 아니고, 가격이
    제자리인 날을 「신규 매수」로 적으면 그 날 수가 거짓이 된다. 실측으로 가격 Δ=0
    인 날이 있다(연속 계열이라 조정일에 생긴다).
    """
    if d_close == 0 or d_oi == 0:
        return None
    if d_close > 0:
        return OI_NEW_LONG if d_oi > 0 else OI_SHORT_COVER
    return OI_NEW_SHORT if d_oi > 0 else OI_LONG_LIQ


def oi_tally(close: list[float], oi: list[float], span: int | None = None,
             ) -> tuple[list[str | None], dict[str, int]]:
    """봉마다의 이름과 **고른 구간의 집계**.

    첫 봉은 차분이 없어 `None` 이다 — 0 으로 채우면 없는 날을 세게 된다.
    집계는 마지막 `span` 봉만 센다(화면이 그림을 자르는 그 수).
    """
    names: list[str | None] = [None]
    for i in range(1, min(len(close), len(oi))):
        names.append(oi_regime(close[i] - close[i - 1], oi[i] - oi[i - 1]))
    cut = names[-span:] if span else names
    tally = {n: 0 for n in (OI_NEW_LONG, OI_SHORT_COVER, OI_NEW_SHORT, OI_LONG_LIQ)}
    for n in cut:
        if n is not None:
            tally[n] += 1
    return names, tally


def align_forward(dates: list[str], src: list[tuple[str, float]]) -> list[float]:
    """원천 (날짜, 값) 을 **이 축의 날짜마다** 앞으로 채워 맞춘다.

    두 원천의 영업일 달력이 완전히 같지 않아서 필요하다(현물이 하루 늦게 들어오는
    그 성질과 같은 계열). 규약 둘:

    - 그 날 값이 없으면 **직전 값**을 쓴다(앞 채움). 금리는 계단이 아니지만
      하루 이월의 오차는 DV01 눈금에서 무시할 수준이다.
    - 축의 **첫 봉보다 원천이 늦게 시작하면** 그 앞 구간은 `0.0` 이다 — 지어내지
      않는다. 0 이면 그 봉이 DV01 합에 안 들어간다.

    ⚠⚠**그 구간은 현물에 있다** [실측 2026-10-21 — 내가 「없다」고 적었고 틀렸다].
    현물 축은 **2015-01-02** 부터인데 국고 커브는 **2020-01-02** 부터다 →
    **128봉(7.1%) · 2015-01-02~2015-07-10** 이 배수 0 이다. 선물은 **0봉**이다
    (벤더 내재금리가 축과 같은 날 시작한다). 기본 구간이 250봉이라 눈에 거의 안
    닿지만, 「전체」로 열면 그 앞머리가 DV01 에서 비어 보인다 — 페이로드의
    `unitNote` 가 그 사실을 적는다.
    """
    out: list[float] = []
    j, cur = 0, 0.0
    for d in dates:
        while j < len(src) and src[j][0] <= d:
            cur = src[j][1]
            j += 1
        out.append(cur)
    return out


def scale_series(cols: dict[str, list[int]], scale: list[float],
                 ) -> dict[str, list[float]]:
    """주체 계열 전부를 **봉마다 다른 배수**로 민다. 길이는 짧은 쪽에 맞춘다."""
    n = min(len(scale), *(len(v) for v in cols.values())) if cols else 0
    return {k: [v[i] * scale[i] for i in range(n)] for k, v in cols.items()}


def cash_dv01_sum(buckets: dict[str, dict[str, list[int]]],
                  yields: dict[str, list[float]]) -> dict[str, list[float]]:
    """현물 **전체** 의 DV01 — ★바구니마다 환산한 **뒤에** 더한다.

    ⚠액면 합(`ALL`)에 배수 하나를 곱하면 **틀린다.** 2년물 1조와 30년물 1조는
    액면이 같고 DV01 이 8.8배 다르다(실측: 백만원당 191 대 1,683원/bp). 그래서
    바구니별 환산이 먼저다.

    `기타`(만기물을 못 푼 종목)는 연수가 없어 배수가 0 이고, 그래서 **DV01 합에
    안 들어간다** — 지어내지 않는다. 화면이 그 사실을 `excluded` 로 적는다.
    """
    out: dict[str, list[float]] = {}
    for b, cols in buckets.items():
        sc = yields.get(b)
        if not sc:
            continue
        part = scale_series(cols, sc)
        for k, v in part.items():
            cur = out.setdefault(k, [0.0] * len(v))
            for i in range(min(len(cur), len(v))):
                cur[i] += v[i]
    return out


def par_pvbp(y_pct: float, years: float, freq: int = 2) -> float:
    """**par 채권**의 PVBP — 액면 100 기준, 양수(1bp 오르면 이만큼 싸진다).

    쿠폰 = 시장금리, 가격 = 100, 반년 지급(국고채 규약). 닫힌형이다:

        PVBP = (1 − (1+y/f)^(−n)) / y  ×  100 / 10,000

    `(1 − (1+y/f)^-n)/y` 가 par 채권의 **수정듀레이션 × 가격/100** 이다
    (par 이므로 가격이 100 이고 Macaulay 와 수정의 차이가 할인 한 번뿐이다).

    ⚠**선물에 쓰지 말 것.** 선물은 KRX 5% 합성채가 규약이고 그쪽은
    `futures.dv01_of` 가 진다(§DV01 §PVBP 가 둘인 까닭).

    `y_pct` 는 **퍼센트**다(3.835, 0.03835 가 아니다) — `creditmatrix` 는 소수를
    주므로 호출부가 ×100 해서 넣는다. 금리가 0 이면 듀레이션이 만기와 같아진다.
    """
    if years <= 0:
        return 0.0
    y = y_pct / 100.0
    n = years * freq
    if abs(y) < 1e-12:
        dur = years                      # 극한: 할인이 없으면 듀레이션 = 만기
    else:
        dur = (1.0 - (1.0 + y / freq) ** (-n)) / y
    return dur * 100.0 / 10_000.0


def fut_dv01_per_contract(y_pct: float, tenor: str) -> float:
    """국채선물 **한 계약**의 DV01(원/bp). 금리는 **벤더 내재금리**다.

    실측 2026-10-20: 3Y **28,562** · 10Y **84,134** — **2.95배**다. 계약수를 그냥
    더하면 10년 한 계약을 3년 한 계약과 같게 센다.
    """
    from . import futures                      # 순환을 피해 함수 안에서 든다
    return futures.dv01_of(FUT_CONTRACT_FACE, y_pct, tenor)


def cash_dv01_per_unit(y_pct: float, bucket: str) -> float:
    """현물 순매수 **한 단위(백만원 액면)**의 DV01(원/bp).

    바구니 이름을 만기로 쓴다(§DV01 ⚠1). 모르는 바구니는 0 이다 — 지어내지 않고,
    0 이면 그 바구니가 DV01 합에 **안 들어간다**(`기타` 가 그렇다).
    """
    years = CASH_TENOR_YEARS.get(bucket, 0.0)
    if years <= 0:
        return 0.0
    return CASH_FACE_UNIT / 100.0 * par_pvbp(y_pct, years)


#: ★COT index 의 창 — **156주 = 3년**. CFTC 관례 그대로이고, 우리는 일별이라
#: 영업일로 환산해 쓴다(주 5일 × 156 = 780봉).
COT_WEEKS = 156
COT_WINDOW = COT_WEEKS * 5


def _running(vals: list[int]) -> list[int]:
    """누적 합. `cot_index` 가 쓰는 순포지션 대용이고, 까닭은 그 함수 머리에 있다."""
    out: list[int] = []
    acc = 0
    for v in vals:
        acc += v
        out.append(acc)
    return out


#: 누적이 **되돌아온 정도**의 문턱. 이 아래면 단조 축적이라 수준 지표가 천장에 붙는다.
#: 0.25 는 실측에서 두 무리가 갈리는 자리다(아래 `_cot_usable` 머리의 표).
COT_RETRACE_MIN = 0.25


def _cot_usable(run: list[int]) -> tuple[bool, float | None]:
    """수준 지표(COT index)가 **이 주체에서 뜻이 있나**.

    ## 왜 이 검사가 필요한가 [실측 2026-10-22]

    COT index 는 순포지션이 **평균회귀한다는 전제** 위에 있다 — 선물 투기자는
    롱↔숏을 뒤집으니까. 그런데 현물 보유는 **단조로 쌓인다.** 관례대로 구현해
    전 주체에 걸었더니 지난 1년 동안:

        외국인·보험·개인·국가지자체·기타법인   ≥90 에 **100%** (중앙 100.0)
        금융투자                            ≤10 에 **100%** (중앙  0.0)
        움직인 것은 은행(0~26)과 기금공제(60~100) 둘뿐

    8/10 이 천장·바닥에 붙어 **변별을 못 한다.**

    ## 「파느냐」가 아니라 「되돌아오느냐」다

    보험은 **38% 의 날에 순매도**한다 — 매도 전제가 없는 게 아니다. 다만 누적
    되돌림이 **6.8%** 뿐이라 사실상 단조 상승이다. 되돌림으로 줄을 세우면:

        금융투자 100.0% · 은행 100.0% | 기타금융 21.8% · 기금공제 12.0% ·
        자산운용 7.0% · 보험 6.8% · 기타법인 5.1% · 외국인 1.1% ·
        개인 0.8% · 국가지자체 0.7%

    **되돌림 100% 는 금융투자와 은행 둘뿐**이고, 그 둘이 양방향(딜러·흡수자)이다.
    ★이것은 결함이 아니라 **시장의 성질**이다 [OWNER 2026-10-22 — 「보험은 만기
    매칭해야 하니까 정상 아닌가」]. 맞는 말이고, 그래서 지우는 게 아니라
    **단방향 주체는 수준 대신 변화량으로 읽는다.**
    """
    if len(run) < COT_WINDOW:
        return False, None
    win = run[-COT_WINDOW:]
    span = max(win) - min(win)
    if span <= 0:
        return False, 0.0
    peak = win[0]
    dd = 0
    for x in win:
        peak = max(peak, x)
        dd = max(dd, peak - x)
    r = round(dd / span, 3)
    return r >= COT_RETRACE_MIN, r


def cot_index(net: list[int]) -> float | None:
    """★**COT index 를 관례 그대로** — [OWNER 2026-10-22 — 「COT index 관례를
    따라가 달라」].

    정의는 Larry Williams 의 그것이고 지금도 그대로 쓰인다:

        (현재 순포지션 − 창 안 최저) ÷ (창 안 최고 − 창 안 최저) × 100

    범위가 0 이면 **50** 을 돌려준다(관례의 안전값).

    ## 우리 `percentile_of` 와 **세 가지가 다르다**

    둘 다 0~100 이라 같아 보이지만 같은 수가 아니다. 섞어 쓰면 안 된다.

    ① **대상이 다르다.** COT index 는 **순포지션(스톡)** 위에서 센다.
       `percentile_of` 는 **순매수(플로우)** 위에서 센다. 「지금 얼마나 들고
       있나」와 「오늘 얼마나 샀나」는 다른 질문이다.
    ② **창이 다르다.** COT 는 156주(3년), 우리 백분위는 252봉(1년).
    ③ **셈법이 다르다.** COT 는 **min-max 정규화**(최고·최저 두 점만 쓴다),
       백분위는 **순위**(분포 전체를 쓴다). 그래서 COT index 는 바깥값 하나에
       휘둘리고, 백분위는 안 휘둘린다. 둘 다 맞는 자이고 뜻이 다르다.

    ## 왜 **누적 순매수**로 재도 되는가 — 이게 열쇠다

    진짜 순포지션은 보유잔고인데 서버는 그것을 **마지막 날 한 장**만 읽는다
    (`_holdings`). 그런데 **min-max 는 평행이동에 불변**이다 —
    누적 순매수는 「참 보유 − 창 시작 시점의 미지 보유」이고, 그 미지의 상수가
    분자·분모에서 **약분된다.** 그래서 창 안에서는 **같은 수가 나온다.**

    덤이 둘이다:
      · 「누적의 시작일이 임의라 뜻이 없다」는 이 모듈의 경고(§보유잔량)가
        **이 지표에는 해당하지 않는다** — 약분되기 때문이다.
      · 보유잔고표에 **짝이 없는 주체**(딜러 `financial_investment`·기금공제)도
        잴 수 있다. 흐름은 모든 주체에 있다.

    ⚠ 단, **창이 자료 공백을 건너면 안 된다.** 현물 흐름에 2016~2019 공백이
    있으므로(모듈 머리), 창이 그 구간에 걸치면 「3년」이 달력 3년이 아니다.
    그래서 창이 안 차면 `None` 이고, 화면은 그때 이 수를 안 세운다.
    """
    if len(net) < COT_WINDOW:
        return None
    win = net[-COT_WINDOW:]
    lo, hi = min(win), max(win)
    if hi == lo:
        return 50.0
    return round((win[-1] - lo) / (hi - lo) * 100, 1)


def percentile_of(hist: list[int], today: int) -> float | None:
    """오늘이 **자기 직전 `WINDOW` 봉 분포의 몇 번째 백분위**인가 (0~100).

    ## 왜 σ 가 아니라 백분위인가 [OWNER 2026-10-21 — 외부 관례]

    CFTC COT 를 읽는 관례가 이것이다(흔히 「COT index」) — σ 를 안 쓰는 이유가
    우리가 겪은 것과 같다: **흐름은 꼬리가 두껍고 비대칭**이라 σ 는 분포를
    가정하고, 분모가 작은 주체에서 **터진다**(모듈 머리 §순위 키의 그 실측 —
    하한 없이 σ 로 세우면 3년 1위가 개인 −598계약이 된다).

    백분위는 **분포를 가정하지 않고 0~100 에 갇힌다.** 그래서
    ① 터지지 않고 ② 주체끼리·면끼리 **같은 자**로 비교되고(계약과 백만원이
    같은 눈금이 된다) ③ 「평소보다 센가」가 「상위 몇 %」로 읽힌다.

    ## 동점 처리 — **중간 순위**다

    `종금` 처럼 0 이 많은 주체는 동점이 수십 개다. 「미만의 수」로만 세면 0 인 날이
    전부 같은 백분위에 몰리면서 **0 이 분포의 바닥**으로 읽히는데, 0 은 중앙에
    가깝다. 그래서 동점을 절반씩 나눠 갖는 중간 순위를 쓴다 —
    `(미만 + 동점/2) / n`. 통계의 표준 규약이고, 0 이 많아도 0 의 백분위가
    제자리에 선다.

    창은 **오늘을 뺀** 직전 `WINDOW` 봉이다(`sigma_of` 와 같은 까닭).
    """
    w = hist[-WINDOW:]
    if len(w) < MIN_OBS:
        return None
    below = sum(1 for v in w if v < today)
    ties = sum(1 for v in w if v == today)
    return round(100.0 * (below + 0.5 * ties) / len(w), 1)


#: 「지금 자리」를 재는 누적 창(영업일) — 20일. `MA_WINDOWS` 의 그 수다.
CUM_WINDOW = 20
#: 극단으로 보는 꼬리 몫(%). 상위 10% · 하위 10%.
EXTREME_TAIL = 10


def rolling_sum(vals: list[int], n: int) -> list[int | None]:
    """`n` 봉 누적 — **창이 안 찬 앞머리는 `None`**.

    `moving_average` 와 같은 규율이다(0 으로 채우면 선이 지어낸 값에서 시작한다).
    20일 누적은 평균 × 20 이지만 **화면이 곱하면 안 된다**(§16) — 그림에 서는
    수는 여기서 낸다.
    """
    out: list[int | None] = []
    run = 0
    for i, v in enumerate(vals):
        run += v
        if i >= n:
            run -= vals[i - n]
        out.append(run if i >= n - 1 else None)
    return out


def range_of(vals: list[int | None], look: int = WINDOW) -> dict[str, int] | None:
    """직전 `look` 개 안의 **최저·최고와 지금** — 「52주 어디쯤인가」의 세 숫자.

    ★**자리(%)는 안 낸다.** 그 수는 화면이 `lib/range.ts::rangePosition` 으로
    뽑는다 — 트랙 위의 **그리는 좌표**라 옆에 인쇄되는 세 숫자와 산술로 묶여
    있어야 하고, 그 묶음을 지키는 것이 그 파일의 존재 이유다(두 트랙이 갈려
    순위 백분위가 선형 자리 자리에 섰던 2026-08-20 의 그 결함).

    창이 `MIN_OBS` 미만이면 `None` — 「없다」를 0 으로 그리지 않는다.
    """
    w = [v for v in vals[-look:] if v is not None]
    if len(w) < MIN_OBS:
        return None
    return {"now": w[-1], "lo": min(w), "hi": max(w)}


#: 칸의 백분위를 내려면 그 칸에 **제 역사**가 이만큼은 있어야 한다(영업일)
#: [OWNER 2026-12-03, 전구간 백분위를 허락하며 붙인 조건 셋째].
#:
#: 250 은 한 해다. 「전체 기간 대비」라고 적어 놓고 그 기간이 반년이면 그 말이
#: 거짓이 된다 — 짧은 칸은 수를 내지 않고 **「표본 부족」**이라고 말한다
#: (`issuance_strength` 가 응찰률 등급에 대해 하는 그 말과 같은 낱말이다).
#:
#: ⚠**칸마다 시작이 다르다.** 30년물은 2012년, 50년물은 2016년에 처음 섰고,
#: 바구니는 공통 날짜축 위에서 **그 전까지 0 으로 메워져** 있다. 0 을 역사로
#: 세면 분포가 0 더미가 되어 백분위가 거짓말을 한다 — 그래서 아래 `cell_pct`
#: 는 **첫 거래일부터** 센다.
MIN_PCT_BARS = 250

#: 백분위를 못 낸 까닭 — 화면이 그대로 적는다(§16: 말은 서버가 쥔다).
PCT_SHORT = "표본 부족"
PCT_WHOLE = "구간 전체"


def cell_pct(vals: list[int], dates: list[str], span: int | None) -> dict[str, Any]:
    """한 칸의 백분위 **한 장** — 수 하나와 그 수가 선 바탕.

    돌려주는 것 다섯:

        v     0~100 백분위. 못 재면 `None`.
        from  그 칸의 **첫 거래일**. 칸마다 다르다(§`MIN_PCT_BARS` 의 그 경고).
        bars  그날부터 오늘까지의 영업일 수 — 「무엇에 견준 수인가」의 분모다.
        rank  `hi`=기간 내 최고 · `lo`=기간 내 최저 · 아니면 `None`.
        why   `v` 가 `None` 인 까닭(`표본 부족`·`구간 전체`). 아니면 `None`.

    ★`from`·`bars` 를 **같이 내는** 까닭 [OWNER 2026-12-03, 조건 첫째]: 전구간
    백분위는 칸마다 **다른 길이의 역사**에 견준 수다. 열 해에 견준 100 과 두 해에
    견준 100 은 같은 말이 아닌데, 수만 보면 구별할 길이 없다.

    ★`rank` 를 내는 까닭 [조건 둘째]: 전구간에서의 0·100 은 **진짜 기록**이다.
    화면이 그것을 색(진한 틴트)으로만 말하면 색 단독 전달이 되어 WCAG 2.2
    §1.4.1 에 걸린다 — 글리프가 설 수 있게 사실을 따로 내보낸다.
    """
    first = next((i for i, v in enumerate(vals) if v), len(vals))
    bars = len(vals) - first
    out: dict[str, Any] = {
        "v": None,
        "from": dates[first] if first < len(dates) else None,
        "bars": bars,
        "rank": None,
        "why": PCT_SHORT,
    }
    if bars < MIN_PCT_BARS:
        return out
    if not span or span <= 0 or span >= bars:
        out["why"] = PCT_WHOLE
        return out
    #: ★**첫 거래일부터** 센다 — 앞의 0 더미는 이 칸의 역사가 아니다.
    run = [v for v in rolling_sum(vals[first:], span) if v is not None]
    hist = run[:-1]
    if len(hist) < MIN_OBS:
        return out
    today = run[-1]
    below = sum(1 for v in hist if v < today)
    ties = sum(1 for v in hist if v == today)
    out["v"] = round(100.0 * (below + 0.5 * ties) / len(hist), 1)
    #: 동점은 기록이 아니다 — **엄격히** 크거나 작아야 한다.
    out["rank"] = "hi" if below == len(hist) else "lo" if below + ties == 0 else None
    out["why"] = None
    return out


def window_pct(vals: list[int], span: int | None) -> float | None:
    """**구간 합**이 같은 길이 창의 **전 구간** 분포에서 몇 번째 백분위인가.

    ⚠**화면이 읽는 것은 `cell_pct` 다.** 이 함수는 그 수 하나만 돌려주는 얇은
    짝이고(시험과 옛 호출부가 쓴다), 바탕 넷(`from`·`bars`·`rank`·`why`)을 안
    싣는다. 둘이 **같은 수**라는 것은 `test_flow_demo` 가 맞댄다.

    행렬의 칸은 「고른 구간의 합」이라, 그 칸이 평소보다 센지 묻는 비교 대상도
    **같은 길이의 창**이어야 한다. 일별 분포와 견주면 길이가 다른 둘을 맞대는
    것이고, 그때 나오는 수는 늘 가운데에 붙는다.

    ## ★창을 **직전 1년으로 자르지 않는다** — 실측이 그 설계를 막았다

    첫 판은 다른 수들과 맞추려고 `hist[-WINDOW:]`(252개)로 잘랐다. **안 된다.**
    길이 252짜리 창 252개는 하루씩 밀린 것들이라 251일을 공유하고, 그러면 오늘의
    창이 그 묶음의 최소나 최대가 되기 쉽다 — 실측(2026-12-03, 실자료 2,066봉 ·
    8만기물 × 10주체 = 80칸):

        1Y 구간   252개로 자름   **22/80 칸이 0 또는 100**  · 가운데(30~70) 18
                  전 구간        7/80                       · 가운데       26
        3M 구간   252개로 자름   12/80                      · 가운데       22
                  전 구간        5/80                       · 가운데       25

    즉 자르면 표의 네 칸 중 하나가 **천장·바닥에 붙어** 색이 정보를 잃는다.
    겹침 자체는 전 구간에서도 있지만, 창의 수가 1,800개면 분포가 여러 해를
    덮어서 오늘이 그 안의 한 자리가 된다.

    그래서 이 수의 이름은 「1년 중」이 **아니다** — 「제 역사의 같은 길이 창 중」
    이고, 화면도 그렇게 적는다(같은 뜻의 다른 말을 쓰면 다음 사람이 창 길이를
    252로 되돌린다).

    구간이 전구간이면 `None` — 비교할 창이 하나뿐이라 백분위라는 개념이 없다.
    """
    #: 셈은 **한 곳**이다 — 두 벌로 두면 한쪽만 고쳐져서 표와 시험이 갈린다.
    return cell_pct(vals, [], span)["v"]


def extreme_flags(vals: list[int | None], look: int = WINDOW,
                  tail: int = EXTREME_TAIL) -> list[int]:
    """날마다 **제 직전 1년 분포의 상·하위 `tail`%** 에 들었나 — `+1`·`-1`·`0`.

    그림의 음영이 읽는 배열이다. 음영을 「값이 크다」로 깔면 자가 없는 색칠이
    되고(수준이 해마다 커진다), **자기 1년 분포**로 깔면 「요즘 기준으로도
    드문 자리」가 된다 — 행렬의 칸 색과 같은 자다.

    창은 **오늘을 뺀다**(`percentile_of` 와 같은 까닭). 창이 안 차면 `0` 이고,
    그것은 「극단이 아니다」가 아니라 「못 잰다」인데 둘 다 음영이 없는 것이
    맞다 — 못 재는 자리에 음영을 깔 수는 없다.
    """
    out = [0] * len(vals)
    for i, v in enumerate(vals):
        if v is None:
            continue
        w = [x for x in vals[max(0, i - look):i] if x is not None]
        p = percentile_of(w, v) if len(w) >= MIN_OBS else None
        if p is None:
            continue
        if p >= 100 - tail:
            out[i] = 1
        elif p <= tail:
            out[i] = -1
    return out


def sigma_of(hist: list[int], today: int) -> tuple[float | None, float]:
    """(편차, 일평균 |순매수|) — 창은 **오늘을 뺀** 직전 `WINDOW` 봉.

    오늘을 넣으면 그날이 제 분모를 키워 편차가 줄어든다. 「평소 대비 오늘」이라는
    질문에 오늘이 들어가면 안 된다.
    """
    w = hist[-WINDOW:]
    if len(w) < MIN_OBS:
        return None, 0.0
    avg = st.mean(abs(v) for v in w)
    sd = st.pstdev(w)
    if sd <= 0:
        return None, avg
    return round(today / sd, 2), avg


def rank_rows(rows: list[dict[str, Any]], floor: float) -> list[dict[str, Any]]:
    """**분포 안의 자리가 극단인 순.** 하한 아래는 순위 밖이고 지우지 않는다.

    키는 **`|백분위 − 50|`** 이다(위 §순위 키) — 큰 매수와 큰 매도가 둘 다
    극단이고, 50 이 평소다. 종전 `|σ|` 와 같은 뜻이면서 0~50 에 갇힌다.

    순위를 못 받은 줄은 뒤에 서고 `rank` 가 `None` 이다 — 「없다」와 「0등」은
    다른 말이다.
    """
    for r in rows:
        r["ranked"] = bool(r["avgAbs"] >= floor and r.get("pct") is not None)
    rows.sort(key=lambda r: (not r["ranked"],
                             -abs((r.get("pct") if r.get("pct") is not None else 50.0) - 50.0),
                             r["key"]))
    n = 0
    for r in rows:
        if r["ranked"]:
            n += 1
            r["rank"] = n
        else:
            r["rank"] = None
    return rows


def moving_average(vals: list[int] | list[float], n: int) -> list[float | None]:
    """단순 이동평균. **창 길이 미만 자리는 `None`** — 0 으로 채우면 선이 지어낸
    값으로 시작한다(§현물 만기물 ③)."""
    out: list[float | None] = []
    run = 0.0
    for i, v in enumerate(vals):
        run += v
        if i >= n:
            run -= vals[i - n]
        out.append(round(run / n, 1) if i >= n - 1 else None)
    return out


def apply_pd(cols: dict[str, list[int]], supply: list[float], share: float) -> dict[str, list[int]]:
    """발행시장 인수분을 금융투자·은행에 **더한다**(§현물 만기물 ②). 다른 주체는 그대로.

    `supply` 는 `ktb_issuance.align_supply` 가 현물 날짜축에 얹어 준 공급(백만원).
    매입(바이백)은 거기서 이미 음수라, 되산 날엔 두 주체의 순매수가 줄어든다.
    """
    out = {k: list(v) for k, v in cols.items()}
    fi, bk = PD_COLS
    for i, a in enumerate(supply):
        if not a:
            continue
        out[fi][i] += round(a * share)
        out[bk][i] += round(a * (1.0 - share))
    return out


def gamma(vals: list[int], n: int) -> list[float | None]:
    """감마 — **속도의 변화**. `MA_n(t) − MA_n(t−n)` 이다 [OWNER 2026-10-20].

    ## 왜 감마냐 — 부호가 거기서만 산다

    순매수의 **부호에는 정보가 거의 없다**. 국채 잔액이 늘고 이 회계는 영합이라
    (`ktb_investor` 는 열 주체 합이 0), 금융투자(PD)가 내놓는 것을 나머지가 **늘**
    받는다. 실측(60일 MA 의 양수 비중): 보험·30년물 **100%** · 국가지자체·전체
    100% · 외국인·30년물 100%. 「사나 파나」는 물어볼 필요가 없는 질문이다.

    감마는 다르다 — 양수 비중 **44~57%** 에 부호 구간이 24~160개다. 「빨라지나
    느려지나」는 진짜 질문이고, 그래서 이 면이 재는 축은 속도가 아니라 이쪽이다.

    ## 창이 짧으면 잡음이다 — 화면이 그 사실을 적는다

    감마 부호가 이어지는 길이(중위, 영업일) 실측:

        Γ5·Γ20   5~7일   (부호 구간 116~160개)  → **잡음**
        Γ60      9~24일  (43~87개)              → 쓸 만
        Γ120     8~46일  (24~45개)              → 제일 쓸 만

    Γ20 이 10년에 150번 뒤집히면 그건 신호가 아니다. `WINDOW_TRUST` 가 이 판정을
    들고 `verdict()` 가 화면에 그대로 적는다 — 수만 주고 「믿어도 되나」를 안
    적으면 화면이 잡음을 신호처럼 보여 주게 된다.

    ## 왜 `MA_n(t) − MA_n(t−n)` 인가

    **창 하나만큼 떨어진 두 평균의 차**라 「지난 n일이 그 앞 n일보다」가 한 문장으로
    읽히고, 단위가 안 바뀐다(둘 다 백만원/일). 짧은 창에서 긴 창을 빼는 꼴
    (`MA5 − MA20`)도 생각했는데 그건 **창 둘을 섞어** 어느 쪽의 변화인지 안 갈린다.

    창이 안 찬 자리와 `t−n` 이 축 밖인 자리는 `None` 이다 — 0 으로 채우면 「안
    변했다」가 되는데 그건 「모른다」와 다른 말이다(`moving_average` 와 같은 규율).
    """
    m = moving_average(vals, n)
    out: list[float | None] = [None] * len(m)
    for i in range(len(m)):
        if i - n < 0:
            continue
        a, b = m[i], m[i - n]
        if a is None or b is None:
            continue
        out[i] = a - b
    return out


#: 창마다 「그 감마를 믿어도 되나」 — 위 §창이 짧으면 잡음이다의 실측이 근거다.
#: 화면이 수와 **함께** 적는다.
WINDOW_TRUST: dict[int, str] = {
    5: "잡음", 20: "잡음", 60: "보통", 120: "믿을 만",
}


def verdict(cols: dict[str, list[int]], key: str) -> dict[str, Any]:
    """고른 주체 한 칸의 **판별** — 네 창의 속도와 감마, 그리고 한 문장 [OWNER 2026-10-20].

    판정은 **믿을 만한 창**(`WINDOW_TRUST` 가 「잡음」이 아닌 60·120)만 본다. 둘이
    같은 부호면 그쪽으로 말하고, 갈리면 **갈린다고 말한다** — 한쪽을 골라 적으면
    화면이 없는 확신을 지어낸다.

    속도는 거의 늘 양수라(위 §왜 감마냐) 판정문에 안 쓴다. 다만 수는 같이 싣는다 —
    「얼마나 사면서 빨라지나」를 읽으려면 둘 다 필요하다.
    """
    vals = cols[key]
    wins = [w for w in MA_WINDOWS if w]
    rows = []
    for w in wins:
        sp = moving_average(vals, w)[-1] if vals else None
        gm = gamma(vals, w)[-1] if vals else None
        rows.append({"window": w, "speed": sp, "gamma": gm,
                     "trust": WINDOW_TRUST.get(w, "보통")})
    trusted = [r for r in rows if r["trust"] != "잡음" and r["gamma"] is not None]
    if not trusted:
        say = "믿을 만한 창(60·120일)에서 감마를 낼 만큼 이력이 길지 않아요."
        tone = None
    else:
        signs = {1 if r["gamma"] > 0 else -1 if r["gamma"] < 0 else 0 for r in trusted}
        names = "·".join(f"{r['window']}일" for r in trusted)
        if signs == {1}:
            say, tone = f"{names} 모두에서 사는 속도가 빨라지고 있어요.", "up"
        elif signs == {-1}:
            say, tone = f"{names} 모두에서 사는 속도가 느려지고 있어요.", "down"
        else:
            say, tone = (f"{names}이 서로 다른 방향이에요 — 한쪽으로 말할 수 없어요.",
                         None)
    return {
        "key": key, "rows": rows, "say": say, "tone": tone,
        #: 왜 짧은 창을 판정에서 뺐는지, 그리고 **이것이 예측이 아니라는 것**을
        #: 화면이 적을 수 있게. 뒤 문장의 근거는 아래 §판정 2026-10-20.
        "note": ("판정은 60·120일만 봐요 — 5·20일 감마는 부호가 중위 5~7일마다 "
                 "뒤집혀서 신호가 아니에요. 그리고 이 줄은 설명이지 예측이 아니에요 — "
                 "수급으로 금리 방향을 맞추는 것은 재서 안 되는 것으로 "
                 "나왔어요(2026-10-20)."),
    }


# ── ★판정 [2026-10-20] — 이 면은 **설명이지 예측이 아니다** ────────────────
#
# 오너의 「재봅시다」로 수급이 금리 방향을 맞추는지 전수로 쟀다. **안 된다.**
# 네 번 쟀고 네 번 다 같은 답이다 — 자세한 것은 `docs/VERDICT_flow_direction_
# 2026-10-20.md`, 요지만:
#
#   ① 보험 감마 → 30년 금리   사전등록 네 관문 **전부 실패**(G1 부호·G2 |t|≥2·
#      G3 연도집중·G4 가속우위). Γ120 의 연도별 기여가 +119%/+144%/−95% 로
#      해마다 뒤집힌다.
#   ② 외국인 MA 교차 단일 120개   1등 Calmar 0.87 대 **우연 1등 95%p 0.93**
#   ③ AND/OR 조합 1,560개         1등 0.92 대 **우연 1.02**
#   ④ 보유기간까지 840개          1등 0.97 대 **우연 1.36**(가짜가 37% 이김)
#
# ★**손잡이를 더하면 진짜도 오르는데 우연이 더 빨리 오른다.** ④에서 보유기간을
# 넣자 1등이 0.87 → 0.97 로 올랐지만 우연 천장은 0.93 → 1.36 으로 뛰었다. 표본이
# **6.6년 · 금리 사이클 하나**(2020-01 ~ 2026-10, 수급 ∩ 금리 1,662봉)라 자유도를
# 늘릴수록 우연이 그 사이클을 타는 조합을 반드시 찾아낸다.
#
# 가짜 자료는 **원형 이동**이다 — 신호와 수익의 자기상관은 그대로 두고 맞물림만
# 깬다. 같은 크기의 탐색을 거기 돌려 **1등끼리** 맞댔다. 한 칸만 무작위와 견주면
# 「고르는 행위」의 우연이 안 지워진다(그 검정으로 한 번 틀린 판정을 냈다).
#
# 문헌도 같은 쪽이다 — Czech·Huang·Lou·Wang(2021 JFE, 길트 전수 체결자료)에서
# **보험·연기금(ICPF)은 일별·월별 어느 빈도에서도 예측력이 없고**, 까닭으로
# **부채 매칭**을 든다. 우리가 본 「보험 = 30년물 한 자리에 118조」가 그 행동이다.
#
# 되살릴 조건 하나: **2016~2019 수급 자료가 메워져 사이클이 둘 이상이 되면**
# 표본밖으로 다시 잰다. 그 전에는 열지 않는다.
#
# 남는 값어치는 **설명**이다(그래서 이 모듈을 안 지운다): 보험 30년물 쏠림,
# 20년물 2022년부터 매도, 공급 감속 × 수요 가속, 그리고 「순매수 부호에는 정보가
# 없다」(60일 MA 양수 비중 88~100%) 자체.


def span_slice(n: int, span: int | None) -> slice:
    """구간이 보는 **마지막 `span` 봉**. `None`·0·음수는 전구간.

    ★**봉 수로 받는다 — 날짜가 아니다.** 구간을 자르는 자리는 원래 화면이고
    (`src/flow/span.ts` 머리), 그 규약은 **누적** 때문이다: 서버가 자르면 선이
    0 에서 다시 오르지 않는다. 행렬은 누적이 아니라 **합**이라 그 사정이 없지만,
    대신 「표의 수와 그림의 수가 같아야 한다」는 더 센 요구가 있다. 화면이 쓰는
    봉 수(`SPAN_BARS`)를 그대로 받아 같은 창을 잘라서 **구조적으로** 맞춘다 —
    날짜로 받으면 휴일 하나에 둘이 갈린다.
    """
    if not span or span <= 0 or span >= n:
        return slice(0, n)
    return slice(n - span, n)


def cash_matrix(d: FlowData, span: int | None = None,
                pd_share: float | None = None) -> dict[str, Any]:
    """테너 × (발행 + 주체) 한 표 [OWNER 2026-10-20].

    행이 만기물이고 열이 `발행` + `CASH_COLS` 열이다. 칸은 **구간 합**이고,
    맨 아랫줄 `합계` 는 열마다의 합이다 — `ALL` 바구니와 같은 수여야 한다
    (만기물을 못 푼 종목이 없으면. 있으면 `CASH_OTHER` 가 차이를 든다).

    ★왜 한 표인가 [OWNER 2026-10-20 — 「테너별 발행량이랑 각 투자주체들이 어떻게
    이를 담아가는지」]: 공급과 수요가 **같은 행**에 서야 「30년물 40.6조를 찍었는데
    보험이 11.3조를 담았다」가 한 줄로 읽힌다. 종전에는 발행이 다른 면에 있어서
    둘을 눈으로 이어야 했다.

    `pd_share` 가 있으면 주체 칸은 PD 인수를 **반영한 뒤**의 수다(발행 열은 그대로다 —
    그 열이 바로 더해지는 원천이라 두 번 세면 안 된다).
    """
    dates, _ = d.cash["ALL"]
    cut = span_slice(len(dates), span)
    supply_all = ktb_issuance.supply_table(ktb_issuance.load().rows)

    rows: list[dict[str, Any]] = []
    total = {c: 0 for c, _ in CASH_COLS}
    total_supply = 0.0
    pending_total = 0
    #: ★칸 색을 재는 **봉마다의 계열** [2026-12-03]. 칸은 구간 합이고, 그 합이
    #: 평소보다 센지는 같은 길이 창의 전구간 분포가 말한다(`cell_pct`). 합만
    #: 들고는 못 재므로 계열을 같이 모은다 — 합계 줄과 장기 합산 줄도 그래서
    #: 봉마다 더해 둔다(두 줄의 색이 **그 줄의 수**에서 나와야 한다).
    tot_series = {c: [0] * len(dates) for c, _ in CASH_COLS}
    long_series = {c: [0] * len(dates) for c, _ in CASH_COLS}
    #: 봉마다의 **잔차** — 표가 닫혔나를 날 단위로 재려고 모은다(`_matrix_check`).
    #: 합만 재면 반올림이 쌓여 「깨진 하루」가 그 속에 숨는다.
    resid = [0] * len(dates)
    for key in ktb_issuance.TENORS:
        got = d.cash.get(key)
        if got is None:
            continue
        _dts, cols = got
        sup, pending = ktb_issuance.align_supply(dates, supply_all[key])
        pending_total += pending
        if pd_share is not None:
            cols = apply_pd(cols, sup, pd_share)
        s = sum(sup[cut])
        total_supply += s
        #: 이 만기물이 봉마다 보태는 잔차. PD 가 켜졌으면 `cols` 에 공급이 이미
        #: 들어 있으므로 그만큼 빼야 기대(0)로 돌아온다.
        for i in range(len(dates)):
            resid[i] += sum(cols[c][i] for c, _ in CASH_COLS)
            if pd_share is not None:
                resid[i] -= round(sup[i])
        vals = {c: sum(cols[c][cut]) for c, _ in CASH_COLS}
        for c, v in vals.items():
            total[c] += v
        for c, _ in CASH_COLS:
            src = cols[c]
            tgt = tot_series[c]
            lng = long_series[c] if key in LONG_FOLD_KEYS else None
            for i in range(len(dates)):
                tgt[i] += src[i]
                if lng is not None:
                    lng[i] += src[i]
        rows.append({
            "key": key, "label": ktb_issuance.LABEL[key],
            "supply": round(s), "cols": vals,
            #: ★칸 색의 자 — 「이 칸의 구간 합이 1년 안에서 몇 번째인가」.
            #: 50 이 평소, 100 이 가장 큰 순매수, 0 이 가장 큰 순매도다.
            #: 전구간을 고르면 `None`(비교할 창이 하나뿐이다).
            "pct": {c: cell_pct(cols[c], dates, span) for c, _ in CASH_COLS},
        })

    #: ★장기 합산 줄 — **서버가 더한다** [트레이더 2026-10-21 — 「보험에서
    #: 20·30·50 현물 매수를 한번에 합산해서 볼 수 있으면」].
    #:
    #: 초장기는 같이 움직이는 한 바구니로 읽히는 자리가 있다(보험·기금의 듀레이션
    #: 매칭). 세 줄로 흩어 두면 눈으로 더해야 하고, 눈으로 더하는 것은 틀린다.
    #:
    #: **화면이 더하면 안 된다**(§16). 첫 판에서 프런트의 `reduce` 로 접었다가
    #: `guards/strategy-flow` 가 잡았고, 그 가드가 맞다 — 화면이 합을 다시 세면
    #: 서버의 수와 갈릴 길이 열린다. 그래서 여기서 낸다. 화면은 **고르기만** 한다.
    #:
    #: 줄을 바꾸는 게 아니라 **더해서 보낸다** — 펼친 세 줄도 그대로 간다. 둘 중
    #: 무엇을 세울지는 보는 사람이 정하는 것이고, 자료를 지우는 결정이 아니다.
    long_keys = [k for k in LONG_FOLD_KEYS if k in {r["key"] for r in rows}]
    fold = None
    if len(long_keys) >= 2:
        src = [r for r in rows if r["key"] in long_keys]
        fold = {
            "key": LONG_FOLD_KEY,
            "label": " · ".join(ktb_issuance.LABEL[k] for k in long_keys),
            "supply": sum(r["supply"] for r in src),
            "cols": {c: sum(r["cols"][c] for r in src) for c, _ in CASH_COLS},
            #: 접은 줄의 색도 **그 줄의 수**에서 난다 — 세 줄의 백분위를 평균하면
            #: 어느 줄도 말하지 않은 수가 된다.
            "pct": {c: cell_pct(long_series[c], dates, span) for c, _ in CASH_COLS},
            #: 어느 줄을 접은 것인지 — 화면이 그 줄들을 숨길 때 쓴다.
            "of": long_keys,
        }
    return {
        "span": span or len(dates),
        "from": dates[cut][0] if dates[cut] else None,
        "to": dates[-1] if dates else None,
        #: ★`pd` = **가정이 섞인 열** [OWNER 2026-10-20]. 노브가 켜지면 금융투자·
        #: 은행 칸은 「실제로 산 수」가 아니라 공급을 비율로 더한 수다(실측: 은행
        #: 3년물 +12.9 → +27.8조, 공급 37.3 × 0.4 = 14.9 를 얹은 것). 종전에는
        #: 조건 스트립의 회색 문장만 그 사실을 말해서, **표만 보면 못 가렸다**.
        #: 가정이 섞인 칸은 표 안에서 구별돼야 한다.
        "cols": [{"key": c, "label": lab,
                  "pd": bool(pd_share is not None and c in PD_COLS)}
                 for c, lab in CASH_COLS],
        "rows": rows,
        #: 장기 합산 줄(위 블록). 없으면 `None` — 화면은 그때 토글을 안 그린다.
        "fold": fold,
        "total": {"label": "합계", "supply": round(total_supply), "cols": total,
                  "pct": {c: cell_pct(tot_series[c], dates, span) for c, _ in CASH_COLS}},
        "pending": pending_total,
        #: ★**표가 닫혔나** — 화면이 눈으로 더하지 않아도 되게 서버가 센다.
        #:
        #: `ktb_investor` 는 열 주체 합이 **0** 인 완결 회계다(머리 §현물 ②의 증거).
        #: PD 노브가 켜지면 공급을 두 주체에 더하므로 그 합이 **공급과 같아진다**
        #: (실측 2026-10-20, 1Y: −6.1+85.4+…+0.5 = 198.9조 = 발행 열). 즉 이 한
        #: 줄이 「만기물 분해가 샜나 · PD 가 두 번 더해졌나」를 동시에 잡는다.
        "check": _matrix_check(resid, dates, cut, pd_share is not None),
    }


#: 봉 하나가 반올림으로 벌어질 수 있는 폭(백만원).
#:
#: ★**원천이 영합을 반올림까지만 지킨다** [실측 2026-10-20]. 1,795봉 중 **911봉**
#: 에서 열 주체 합이 0 이 아니고, 거의 전부 ±1~5백만원이다 — 벤더가 주체마다
#: 백만원으로 끊어 적어서 합이 정확히 0 으로 안 닫힌다. 인계문의 「주체 합이 0
#: 이다(30영업일 전부)」는 그 30일 표본에서 참이었고 **전 구간에서는 근사**다.
CHECK_TOL_PER_BAR = 10

#: 반올림으로는 설명이 안 되는 봉 — 이 위면 **자료가 깨진 날**이다.
#: 실측 넷: 2026-04-13 **35,000**(350억) · 2023-01-18 6,999 · 2026-04-17 5,999 ·
#: 2023-04-11 1,998. 나머지 봉은 전부 5 이하다.
CHECK_BREAK = 1_000


def _matrix_check(resid: list[int], dates: list[str], cut: slice,
                  pd_on: bool) -> dict[str, Any]:
    """주체 합이 기대와 맞나 — 기대는 PD 가 꺼졌으면 0, 켜졌으면 공급이다.

    ★**합만 보면 안 된다.** 반올림 잔차가 봉마다 깔려 있어 창이 길면 저절로
    쌓이고, 그 속에 **진짜 깨진 하루**가 숨는다(2026-04-13 의 350억이 1년 창의
    잔차 289.7억의 거의 전부다). 그래서 봉 단위로 재서 **깨진 날을 지목한다** —
    「어긋난다」만 적으면 화면이 쓸 수 없는 경고가 된다.
    """
    win = resid[cut]
    days = dates[cut]
    got = sum(win)
    breaks = sorted(
        ((abs(v), d, v) for v, d in zip(win, days) if abs(v) > CHECK_BREAK),
        reverse=True)
    ok = not breaks and abs(got) <= CHECK_TOL_PER_BAR * max(len(win), 1)
    if ok:
        say = ("주체 합이 발행과 같아요 — PD 인수를 더했으니 그래야 해요."
               if pd_on else "주체 합이 0 이에요 — 유통시장 회계라 그래야 해요.")
    elif breaks:
        _a, d0, v0 = breaks[0]
        more = f" 그런 날이 {len(breaks)}일이에요." if len(breaks) > 1 else ""
        say = (f"이 구간에 원천이 안 닫히는 날이 있어요 — {d0} 하루가 "
               f"{v0 / 100:,.0f}억이에요.{more}")
    else:
        say = "주체 합이 반올림보다 많이 벌어졌어요 — 만기물 분해를 다시 봐야 해요."
    return {
        "sum": got, "ok": ok, "pd": pd_on,
        "breaks": [{"date": d, "amount": v} for _a, d, v in breaks[:5]],
        "say": say,
    }


def sum_cash_buckets(buckets: dict[str, tuple[list[str], dict[str, list[int]]]],
                     dates: list[str]) -> dict[str, list[int]]:
    """만기물 바구니들의 합 = `ALL`. 10-19 이전 화면의 그 수다(§현물 만기물 ①)."""
    cols: dict[str, list[int]] = {c: [0] * len(dates) for c, _ in CASH_COLS}
    for _k, (_d, bc) in buckets.items():
        for c, vals in bc.items():
            tgt = cols[c]
            for i, v in enumerate(vals):
                tgt[i] += v
    return cols


# ── 적재 (futures.py 와 같은 규율: 워터마크 키 캐시 + 주입 시임) ─────────────

_cached: FlowData | None = None
_injected: FlowData | None = None


def set_data(data: FlowData | None) -> None:
    """테스트 주입 시임 — `futures.set_data` 와 같은 규율. None 이면 해제."""
    global _injected
    _injected = data


def watermark() -> tuple[str, int]:
    """★**복합**이다 — 두 표의 `(MAX, COUNT)` 를 잇는다.

    `futures.watermark()` 를 재사용하면 안 된다: 그것은 `WHERE CLOSE IS NOT NULL`
    로 걸러 **투자자 행의 모집단이 아니다**. 그리고 한쪽만 세면 다른 쪽이
    들어와도 캐시 열쇠가 안 바뀐다 — 두 원천이 **다른 시각에 도착**하므로
    (§두 원천의 asof) 그 실수가 조용히 하루를 숨긴다.
    """
    with mysqldb.engine().connect() as conn:
        f = conn.execute(mysqldb.text(
            f"SELECT MAX(deal_date), COUNT(*) FROM {FUT_TABLE}")).one()
        c = conn.execute(mysqldb.text(
            f"SELECT MAX(deal_date), COUNT(*) FROM {CASH_TABLE}")).one()
    return (f"{f[0]}|{c[0]}", int(f[1]) + int(c[1]))


def _bucket_case(tenor_of: dict[str, str]) -> str:
    """`CASE t.isin WHEN … END` — 종목을 만기물로 접는 SQL 조각(§현물 만기물 ①).

    값을 글자로 박는다 — 바인드 변수 340개보다 읽기 쉽고, isin 은 `^[A-Z0-9]{12}$` 로
    걸러서 넣는다(DB 가 준 값이지만 그래도 거른다). 만기물은 고정 집합이다.
    """
    whens = " ".join(
        f"WHEN '{isin}' THEN '{b}'"
        for isin, b in sorted(tenor_of.items())
        if _ISIN.match(isin) and b in ktb_issuance.TENORS
    )
    return f"CASE t.isin {whens} ELSE '{CASH_OTHER}' END"


def _fetch() -> FlowData:
    """세 표를 **한 연결**에서 읽는다 — `read_sql()` 은 호출마다 연결을 새로 연다."""
    qty = ", ".join(f"{k}QUANTITY" for k, _ in FUT_TOP + FUT_SUB) + f", {FUT_DEAD}QUANTITY"
    #: ★시장 칼럼 셋을 **같은 쿼리에** 붙인다(§미결제 2×2) — 연결을 더 열지 않는다.
    mkt = ", ".join(c for c, _ in FUT_MKT_COLS)
    cash_cols = ", ".join(f"SUM(t.{c}) AS {c}" for c, _ in CASH_COLS)
    with mysqldb.engine().connect() as conn:
        frows = conn.execute(mysqldb.text(
            f"SELECT deal_date, ktb_type, {qty}, {mkt} FROM {FUT_TABLE} "
            f"ORDER BY deal_date ASC"
        )).fetchall()
        tenor_of = ktb_issuance.fetch_tenor_map(conn)
        #: ★보유잔량 — **같은 연결**에서 읽는다(`read_sql` 은 호출마다 연결을 연다).
        #: 실패해도 면은 선다 — 잔량은 덧칸이고 흐름이 본체다.
        try:
            holdings = _fetch_holdings(conn, tenor_of)
        except Exception:                                   # noqa: BLE001
            holdings = None
        crows = conn.execute(mysqldb.text(f"""
            SELECT t.deal_date, {_bucket_case(tenor_of)} AS bucket, {cash_cols}
            FROM {CASH_TABLE} t
            JOIN (SELECT deal_date, isin, market, buysell, MAX(deal_time) mt
                  FROM {CASH_TABLE}
                  WHERE market = '전체' AND buysell = '순매수'
                  GROUP BY deal_date, isin, market, buysell) k
              ON t.deal_date = k.deal_date AND t.isin = k.isin
             AND t.market = k.market AND t.buysell = k.buysell
             AND t.deal_time = k.mt
            WHERE t.market = '전체' AND t.buysell = '순매수'
              AND t.isin_nm NOT LIKE '국고이자%' AND t.isin_nm NOT LIKE '국고원금%'
            GROUP BY t.deal_date, bucket ORDER BY t.deal_date ASC
        """)).fetchall()
    if not frows:
        raise FlowError(f"{FUT_TABLE} 에서 행을 읽지 못했어요.")

    keys = [k for k, _ in FUT_TOP + FUT_SUB] + [FUT_DEAD]
    #: 시장 칼럼은 수량 뒤에 붙어 있다 — 자리를 수로 적지 않고 길이로 센다.
    mkt_at = 2 + len(keys)
    fut: dict[str, tuple[list[str], dict[str, list[int]]]] = {}
    mkts: dict[str, dict[str, list[float]]] = {}
    for tenor in FUT_TENORS:
        dates: list[str] = []
        cols: dict[str, list[int]] = {k: [] for k in keys + ["ETC"]}
        mk: dict[str, list[float]] = {name: [] for _c, name in FUT_MKT_COLS}
        for r in frows:
            if str(r[1]) != tenor:
                continue
            dates.append(_iso(r[0]))
            row = {k: int(r[2 + i] or 0) for i, k in enumerate(keys)}
            for k in keys:
                cols[k].append(row[k])
            cols["ETC"].append(close_zero_sum(row))
            for j, (_c, name) in enumerate(FUT_MKT_COLS):
                mk[name].append(float(r[mkt_at + j] or 0.0))
        fut[tenor] = (dates, cols)
        mkts[tenor] = mk

    cash = assemble_cash(
        [(_iso(r[0]), str(r[1]), [int(r[2 + i] or 0) for i in range(len(CASH_COLS))])
         for r in crows])
    return FlowData(mkt=mkts, fut=fut, cash=cash, watermark=watermark(),
                    futDv01=_fut_dv01_scales(fut),
                    cashDv01=_cash_dv01_scales(cash),
                    holdings=holdings)


def _fetch_holdings(conn, tenor_of: dict[str, str]) -> dict[str, Any] | None:
    """**마지막 날**의 보유잔고 — 만기물 바구니 × 흐름 열.

    ★「지금 얼마나 들고 있나」 한 장면이면 충분하다. 이력을 다 읽으면 아홉 표 ×
    21년이고, 이 면이 묻는 것은 흐름 옆의 **수준** 하나다.

    ⚠표마다 `asof` 가 다를 수 있어 **표마다 제 마지막 날**을 쓴다. 한 날로
    맞추면 늦게 들어온 표가 0 이 되어 「안 들고 있다」로 읽힌다 — `asof` 를
    표마다 싣고 화면이 그 둘을 적는다.
    """
    tables = sorted({t for ts in HOLD_MAP.values() for t in ts})
    per: dict[str, dict[str, float]] = {}
    asof: dict[str, str] = {}
    for t in tables:
        rows = conn.execute(mysqldb.text(f"""
            SELECT 종목코드 isin, `{t}_잔고수량` q, DATE(일자) d
            FROM `Mirae_DB_통합`.`종목별 {t} 보유잔고`
            WHERE 일자 = (SELECT MAX(일자) FROM `Mirae_DB_통합`.`종목별 {t} 보유잔고`)
        """)).fetchall()
        if not rows:
            continue
        asof[t] = _iso(rows[0][2])
        acc: dict[str, float] = {}
        for isin, q, _d in rows:
            bucket = tenor_of.get(str(isin))
            if bucket is None or bucket not in ktb_issuance.TENORS:
                bucket = CASH_OTHER
            acc[bucket] = acc.get(bucket, 0.0) + float(q or 0) * HOLD_TO_MILLION
        per[t] = acc
    if not per:
        return None
    #: 흐름 열로 접는다 — 짝이 여럿인 열은 더한다(투신 + 사모펀드).
    cols: dict[str, dict[str, float]] = {}
    for col, ts in HOLD_MAP.items():
        got: dict[str, float] = {}
        for t in ts:
            for b, v in per.get(t, {}).items():
                got[b] = got.get(b, 0.0) + v
        if got:
            cols[col] = got
    return {"cols": cols, "asof": asof}


def _fut_dv01_scales(fut: dict[str, tuple[list[str], dict[str, list[int]]]],
                     ) -> dict[str, list[float]]:
    """만기마다 **한 계약당 원/bp** 를 봉마다. 금리는 **벤더 내재금리**다.

    ⚠실패하면 **빈 사전**이다 — DV01 눈금이 안 서고 원단위는 그대로 선다.
    환산을 못 하는 날에 추측으로 수를 내보내는 것보다 눈금 하나를 접는 쪽이 낫다.
    """
    from . import futures
    try:
        fd = futures.load()
    except Exception:                                   # noqa: BLE001
        return {}
    out: dict[str, list[float]] = {}
    for tenor, (dates, _cols) in fut.items():
        fs = fd.series.get(tenor)
        if fs is None:
            continue
        src = [(d.isoformat(), fut_dv01_per_contract(y, tenor))
               for d, y in zip(fs.dates, fs.implied) if y is not None]
        if src:
            out[tenor] = align_forward(dates, src)
    return out


def _cash_dv01_scales(cash: dict[str, tuple[list[str], dict[str, list[int]]]],
                      ) -> dict[str, list[float]]:
    """바구니마다 **백만원당 원/bp** 를 봉마다. 커브는 `creditmatrix` 국고채다.

    ⚠`creditmatrix` 는 **소수**를 준다(0.03835) — `par_pvbp` 는 `%` 를 받으므로
    ×100 한다. 이 리포가 단위로 세 번 틀린 자리라 시험이 이 환산을 직접 잰다.
    ⚠`ALL` 과 `기타` 는 **안 넣는다** — 전자는 바구니 합이 져야 하고(§환산)
    후자는 연수가 없다.
    """
    from . import creditmatrix as cmx
    try:
        m = cmx.load()
    except Exception:                                   # noqa: BLE001
        return {}
    curves = [(d.isoformat(), cmx.curve_points(m, "KTB", i))
              for i, d in enumerate(m.dates)]
    out: dict[str, list[float]] = {}
    for bucket, (dates, _cols) in cash.items():
        years = CASH_TENOR_YEARS.get(bucket, 0.0)
        if years <= 0:
            continue
        #: ×100 — 소수를 퍼센트로. 이 한 줄이 §DV01 의 그 단위 함정이다.
        src = [(d, cash_dv01_per_unit(cmx.interp(pts, years) * 100.0, bucket))
               for d, pts in curves if pts]
        if src:
            out[bucket] = align_forward(dates, src)
    return out


def assemble_cash(rows: list[tuple[str, str, list[int]]],
                  ) -> dict[str, tuple[list[str], dict[str, list[int]]]]:
    """(날짜, 바구니, 값들) → 만기물마다 **공통 날짜축** 위의 계열 + `ALL`.

    어느 날 거래가 없던 만기물은 그 날 0 이다 — 축을 공유해야 그림 둘이 한 커서를
    나눌 수 있다. `ALL` 은 바구니 전부(`기타` 포함)의 합이라 분리 전 화면과 같은 수다.
    """
    dates = sorted({d for d, _b, _v in rows})
    idx = {d: i for i, d in enumerate(dates)}
    buckets: dict[str, dict[str, list[int]]] = {}
    for d, b, vals in rows:
        bc = buckets.setdefault(b, {c: [0] * len(dates) for c, _ in CASH_COLS})
        i = idx[d]
        for (c, _lab), v in zip(CASH_COLS, vals):
            bc[c][i] += v
    out: dict[str, tuple[list[str], dict[str, list[int]]]] = {
        k: (dates, buckets.get(k, {c: [0] * len(dates) for c, _ in CASH_COLS}))
        for k in ktb_issuance.TENORS
    }
    out[CASH_OTHER] = (dates, buckets.get(CASH_OTHER, {c: [0] * len(dates) for c, _ in CASH_COLS}))
    out["ALL"] = (dates, sum_cash_buckets({k: (dates, bc) for k, bc in buckets.items()}, dates))
    #: ★`LONG` = 20·30·50년 세 바구니의 합 [2026-12-03] — `CASH_TENORS` 머리의 그
    #: 까닭. **`ALL` 을 만든 뒤에** 넣는다: `sum_cash_buckets` 가 바구니 전부를
    #: 돌므로 먼저 넣으면 초장기가 `ALL` 에 두 번 들어간다.
    out[LONG_FOLD_KEY] = (dates, sum_cash_buckets(
        {k: out[k] for k in LONG_FOLD_KEYS if k in out}, dates))
    return out


def _iso(d: Any) -> str:
    return (d.date() if isinstance(d, dt.datetime) else d).isoformat()


def load() -> FlowData:
    """주입본이 있으면 그것, 없으면 SQL(워터마크 키 캐시).

    **디스크 캐시를 안 쓴다** — 두 원천 합 2.6초라(실측 2026-10-19: 선물 0.28s ·
    현물 2.30s) 모듈의 워터마크 캐시로 충분하다. 라이브 전용 선례는
    `/api/lab/creditdts`·`/api/rv/analysis`.
    """
    if _injected is not None:
        return _injected
    global _cached
    wm = watermark()
    if _cached is None or _cached.watermark != wm:
        _cached = _fetch()
    return _cached


def reset_cache() -> None:
    global _cached
    _cached = None


# ── 화면이 읽는 한 장 ───────────────────────────────────────────────────────

def board(side: str = "fut", tenor: str = "3Y", pd_share: float | None = None,
          ma: int = 0, daily: str | None = None,
          span: int | None = None, unit: str = "native") -> dict[str, Any]:
    """한 면 — 대분류 대조 + 세분 순위 + 누적·일별 계열(+이동평균).

    산술은 **여기 하나**다(§16) — 화면은 읽고 칠하기만 한다.

    `tenor` 는 선물이면 `3Y`·`10Y`, 현물이면 `ALL` 또는 만기물(`CASH_TENORS`).
    `pd_share` 는 현물에서만 뜻이 있다(금융투자 몫 0~1). `ma` 는 `MA_WINDOWS` 중 하나,
    `daily` 는 일별 그림에 세울 주체 열쇠다(없으면 그림 첫 계열). `span` 은 테너 × 주체
    행렬이 합할 **마지막 봉 수**다(없으면 전구간) — 그림을 자르는 화면과 같은 수를 받는다.
    """
    if side not in ("fut", "cash"):
        raise FlowError(f"모르는 면이에요: {side}")
    if side == "fut" and tenor not in FUT_TENORS:
        raise FlowError(f"모르는 만기예요: {tenor}")
    if side == "cash" and tenor not in CASH_TENORS:
        raise FlowError(f"모르는 만기물이에요: {tenor}")
    if ma not in MA_WINDOWS:
        raise FlowError(f"이동평균 창은 {'·'.join(str(w) for w in MA_WINDOWS[1:])}일 중 하나예요: {ma}")
    if pd_share is not None and not (0.0 <= pd_share <= 1.0):
        raise FlowError(f"PD 배분은 0~1 사이예요: {pd_share}")
    if unit not in UNITS:
        raise FlowError(f"모르는 눈금이에요: {unit} (native·dv01)")
    d = load()
    if side == "fut":
        return _fut_board(d, tenor, ma=ma, daily=daily, span=span, unit=unit)
    return _cash_board(d, tenor, pd_share=pd_share, ma=ma, daily=daily,
                       span=span, unit=unit)


def _series_row(key: str, label: str, group: str, dates: list[str],
                vals: list[int], native: list[int] | None = None,
                level: list[int] | None = None) -> dict[str, Any]:
    """한 주체의 오늘·구간·편차. **창은 오늘을 뺀** 직전 `WINDOW` 봉이다.

    ★`native` 는 **하한을 재는 계열**이다 [2026-10-21]. 화면 눈금이 DV01 이면
    `vals` 는 원/bp 인데 `RANK_FLOOR` 는 계약·백만원이라, 같은 계열로 재면 하한이
    **조용히 무력해진다**(개인의 일평균 24,154백만원이 ×300원/bp 하면 7백만원/bp
    이고 그건 40,000 을 한참 넘는다).

    「순위에 들 만큼 큰 주체인가」는 **표시 눈금과 무관한 성질**이므로 언제나
    날것으로 잰다. 안 주면 `vals` 가 날것이라는 뜻이다.
    """
    today = vals[-1] if vals else 0
    base = native if native is not None else vals
    sigma, _ = sigma_of(vals[:-1], today)
    _s, avg = sigma_of(base[:-1], base[-1] if base else 0)
    #: ★순위 키. σ 는 **남긴다** — 읽는 사람이 이미 보는 수를 지우지 않는다.
    pct = percentile_of(vals[:-1], today)
    #: ★COT index — **순포지션 위, 3년, min-max**(`cot_index` 머리). 위 `pct` 와
    #: 는 **다른 수**다: 저쪽은 「오늘 얼마나 샀나」의 1년 순위, 이쪽은 「지금
    #: 얼마나 들고 있나」의 3년 자리. 둘을 한 칸에 섞어 적으면 안 된다.
    #:
    #: ⚠**PD 이전 계열로 잰다**(`level`). PD 인수분은 「시장에서 산 것」이 아니라
    #: 배정받은 것이고 발행은 늘 양수라, 더하면 단조 성분이 주입된다 —
    #: 실측 2026-10-22: 은행이 PD 끔 10.6 → PD 켬 **98.7** 로 천장에 붙고
    #: 되돌림이 100% → 3.9% 로 죽었다. 포지셔닝은 PD 끔에서 잰다.
    lv = level if level is not None else base
    run = _running(lv)
    cot = cot_index(run)
    usable, retrace = _cot_usable(run)
    year = dates[-1][:4] if dates else ""
    return {
        "key": key, "label": label, "group": group,
        "d1": today,
        "d5": sum(vals[-5:]),
        "d20": sum(vals[-20:]),
        "ytd": sum(v for dte, v in zip(dates, vals) if dte[:4] == year),
        "sigma": sigma,
        #: 0~100. 50 이 평소다. 못 재면 `None`(창이 안 찼다).
        "pct": pct,
        #: ★0~100. CFTC 관례 그대로(156주 · min-max · 순포지션). 창이 안 차면 `None`.
        "cot": cot,
        #: ★이 주체에서 그 수가 **뜻이 있나**(`_cot_usable` 머리). 거짓이면 화면은
        #: 수준 대신 **변화량**(`pct`)을 세운다.
        "cotUsable": usable,
        #: 누적이 되돌아온 정도(0~1). 「왜 못 쓰나」를 화면이 말할 때 쓴다.
        "retrace": retrace,
        "avgAbs": round(avg),
        #: ★**20일 누적의 52주 범위** [2026-12-03] — 「지금 자리」 띠가 읽는 세
        #: 숫자다(`range_of`). 위 `cot` 와 **다른 수**다: 저쪽은 순포지션 수준의
        #: 3년 min-max 이고 이쪽은 **최근 20일 사는 속도**의 1년 min-max 다.
        #: 창이 안 차면 `None` — 화면이 그 줄의 띠를 안 그린다.
        "d20Range": range_of(rolling_sum(vals, CUM_WINDOW)),
    }


def _fut_board(d: FlowData, tenor: str, ma: int = 0,
               daily: str | None = None, span: int | None = None,
               unit: str = "native") -> dict[str, Any]:
    dates, raw = d.fut[tenor]
    if not dates:
        raise FlowError(f"선물 {tenor} 자료가 없어요.")
    #: ★DV01 눈금 — 배수가 없으면 **원단위로 떨어진다**(지어내지 않는다).
    scale = d.futDv01.get(tenor) if unit == "dv01" else None
    cols: dict[str, Any] = scale_series(raw, scale) if scale else raw
    unit_word, unit_note = _unit_words(unit, bool(scale), "계약", dates, scale)
    last = {k: v[-1] for k, v in cols.items()}

    #: 함정 ① — 항등식이 깨지면 **세지 않고 말한다**. 조용히 더하면 이중계상이다.
    #: ⚠**날것으로 잰다.** 이건 원천 무결성 검사이고 화면 눈금과 무관하다 —
    #: 환산값으로 재면 오차가 원/bp 로 적히고 부동소수 잡음까지 섞인다.
    err = inst_identity_error({k: v[-1] for k, v in raw.items()})
    excluded: list[dict[str, str]] = [{
        "id": FUT_DEAD, "label": "정부",
        "why": "전 구간 0 이라 뺐어요 — 죽은 칼럼이에요.",
    }]
    if err:
        excluded.append({
            "id": "INST", "label": "기관계",
            "why": f"기관계와 세분 여섯의 합이 {err}계약 어긋나요 — 세분을 믿지 마세요.",
        })

    top = [{"key": k, "label": lab, "value": last[k]} for k, lab in FUT_TOP]
    top.append({"key": "ETC", "label": "기타", "value": last["ETC"]})
    sub = rank_rows(
        [_series_row(k, lab, "기관계 세분", dates, cols[k], raw[k])
         for k, lab in FUT_SUB],
        RANK_FLOOR,
    )
    #: 그림에 올릴 계열 — 외국인 + 세분 상위 셋. **최대 넷**이다(화면 제약).
    picked = ["FRGN"] + [r["key"] for r in sub if r["ranked"]][:3]
    cash_dates = d.cash["ALL"][0] if "ALL" in d.cash else []
    return {
        "side": "fut", "tenor": tenor,
        "asof": {"fut": dates[-1], "cash": cash_dates[-1] if cash_dates else None},
        "unit": unit_word,
        "unitKey": unit if scale else "native",
        "unitNote": unit_note,
        "days": len(dates),
        "top": top,
        "sub": sub,
        "rankFloor": RANK_FLOOR,
        "series": _chart(dates, cols, picked, FUT_TOP + FUT_SUB, daily=daily, ma=ma,
                         mkt=d.mkt.get(tenor)),
        #: ★가격 × 미결제 2×2 — **시장의 말**이다(§미결제 ⚠2). 자료가 없으면 `None`.
        "oi": _oi_block(d.mkt.get(tenor), dates, span),
        "pd": None,
        "tenors": None,
        "excluded": excluded,
        #: ★선물엔 보유잔고 원천이 없다 — 열쇠는 두고 값은 `None`.
        "hold": None,
        #: 화면이 「무엇을 보고 있나」를 지어내지 않게 서버가 말을 쥔다.
        #: ★하한의 **수**는 안 적는다 — 화면이 제 자(계약·억)로 조건 스트립에
        #: 이미 적는다. 서버가 원단위로 또 적으면 한 화면에 두 수가 선다.
        "basis": "투자자별 순매수예요 — 집계이고 새 판단이 아니에요. "
                 "대분류는 영합이라 순위가 아니라 대조로 세우고, "
                 "순위는 기관계 세분이 져요.",
    }


def _cash_board(d: FlowData, tenor: str = "ALL", pd_share: float | None = None,
                ma: int = 0, daily: str | None = None,
                span: int | None = None, unit: str = "native") -> dict[str, Any]:
    dates, cols = d.cash[tenor]
    if not dates:
        raise FlowError("현물 자료가 없어요.")

    #: ★**PD 더하기 이전**을 붙잡아 둔다 — 포지셔닝(`cot`)은 이 위에서 잰다.
    #: 까닭은 `_cot_usable`/`cot_index` 머리에 있다(PD 는 늘 양수라 단조 성분을
    #: 주입하고, 실측에서 은행 COT 가 10.6 → 98.7 로 천장에 붙었다).
    #: `apply_pd` 는 새 dict 를 돌려주므로 이 참조는 PD 로 안 바뀐다.
    pre_pd = cols

    #: 발행시장 인수 — 노브가 켜졌을 때만 공급을 두 주체에 더한다(§현물 만기물 ②).
    pd: dict[str, Any] | None = None
    if pd_share is not None:
        iss = ktb_issuance.load()
        supply, pending = ktb_issuance.align_supply(
            dates, _supply_of(ktb_issuance.supply_table(iss.rows), tenor))
        cols = apply_pd(cols, supply, pd_share)
        year = dates[-1][:4]
        pd = {
            "share": pd_share,
            "supplyYtd": round(sum(v for dte, v in zip(dates, supply) if dte[:4] == year)),
            "pending": pending,
            "asof": iss.rows[-1]["date"] if iss.rows else None,
            #: ★**구조와 선택을 가른다** [OWNER 2026-10-20 — 「금융투자가 60%면
            #: 남는 40%는 은행이 하는 거 알고있지?」]. 둘이 나눠 받는다는 것(합이
            #: 100)은 제도이고 `apply_pd` 가 그렇게만 더한다. 가정인 것은 **60 이라는
            #: 수**다. 종전 문장은 「자료에 없는 배분이라 가정이에요」였는데 그게
            #: 합까지 의심하는 말로 읽혔다 — 공표되지 않는 것은 *어느 PD 가 얼마를
            #: 받았나*이지 두 주체가 나눈다는 사실이 아니다(머리 §현물 ②의 그 증거).
            "note": (f"발행시장 인수분을 금융투자 {round(pd_share * 100)}%·은행 "
                     f"{round((1 - pd_share) * 100)}% 로 더했어요 — 둘이 나눠 받는 것은 "
                     f"제도이고, {round(pd_share * 100)} 대 {round((1 - pd_share) * 100)} "
                     "이라는 몫이 가정이에요."
                     + (f" 입찰 {pending}건은 현물 자료가 그 날에 아직 안 닿아 반영 전이에요."
                        if pending else "")),
        }

    #: ★DV01 눈금 — **PD 인수를 더한 뒤에** 환산한다. PD 는 액면 공급이라
    #: 액면 위에서 더해야 하고, 환산을 먼저 하면 액면에 원/bp 를 더하게 된다.
    #:
    #: `ALL` 은 ★**바구니마다 환산한 뒤 더한다**(`cash_dv01_sum`) — 액면 합에 배수
    #: 하나를 곱하면 틀린다(2년물 1조와 30년물 1조는 DV01 이 8.8배 다르다).
    #: ⚠그래서 `ALL` 에서는 **PD 인수가 반영되지 않는다** — PD 는 고른 만기물의
    #: `cols` 에 더해지고, DV01 합은 `d.cash` 의 날것 바구니에서 다시 쌓는다.
    #: 둘을 같이 쓰려면 바구니마다 PD 를 나눠야 하는데 그 배분이 자료에 없다.
    #: 하한을 잴 **날것** — 환산 전에 붙잡는다(PD 인수까지는 반영된 액면이다).
    native = cols
    dv_scale: list[float] | None = None
    if unit == "dv01":
        if tenor in ("ALL", LONG_FOLD_KEY):
            #: ★`LONG` 도 **바구니마다 환산한 뒤 더한다** — 합 바구니에 배수
            #: 하나를 곱하면 20년과 50년의 DV01 차(2.3배)가 뭉개진다. `ALL` 이
            #: 이미 그 규율이고(`cash_dv01_sum`), 다른 것은 **어느 바구니를
            #: 더하나**뿐이다.
            want = (CASH_TENOR_YEARS.keys() if tenor == "ALL" else LONG_FOLD_KEYS)
            buckets = {b: c for b, (dts, c) in d.cash.items()
                       if b in want and b in CASH_TENOR_YEARS and dts == dates}
            got = cash_dv01_sum(buckets, d.cashDv01)
            if got:
                cols = got
                #: 「비어 있는 앞머리」를 말할 배수 — 아무 바구니나 같은 구간이다.
                dv_scale = next(iter(d.cashDv01.values()), None)
        else:
            dv_scale = d.cashDv01.get(tenor)
            if dv_scale:
                cols = scale_series(cols, dv_scale)
    unit_word, unit_note = _unit_words(
        unit, dv_scale is not None, "백만원", dates, dv_scale)
    if unit_note and dv_scale is not None:
        #: 행렬은 **금액** 질문이라 안 바꾼다 — 그 경계를 말로 못 박는다.
        unit_note += " 왼쪽의 테너 × 주체 표는 금액(조·억) 그대로예요."

    #: ★보유잔량 — 흐름 옆의 **수준**. 누적 순매수는 시작일이 임의라 포지션이
    #: 아니다(§보유잔량). 고른 만기물로 갈린다.
    hold, hold_asof, hold_note = holdings_for(d.holdings, tenor)
    rows = rank_rows(
        [{**_series_row(c, lab, "국고채 현물", dates, cols[c], native[c],
                        level=pre_pd[c]),
          "hold": hold.get(c)}
         for c, lab in CASH_COLS],
        CASH_RANK_FLOOR,
    )
    picked = [r["key"] for r in rows if r["ranked"]][:4]
    other = d.cash.get(CASH_OTHER)
    excluded = [{
        "id": "strip", "label": "원금·이자 분리채",
        "why": "국고 명목만 봐요 — 분리채는 뺐어요.",
    }]
    if tenor != "ALL" and other and any(any(v) for v in other[1].values()):
        excluded.append({
            "id": "unmapped", "label": "만기물 미상 종목",
            "why": "종목을 만기물로 못 풀어서 전체에만 들어 있어요.",
        })
    basis = ("국고채 현물 투자자별 순매수예요 — 장외와 장내를 합친 수이고, "
             "집계이지 새 판단이 아니에요. 평소에도 거의 안 움직이는 주체는 "
             "순위에서 빼요.")
    if tenor != "ALL":
        basis = f"{CASH_TENOR_LABEL[tenor]}만 봐요. " + basis
    if pd:
        basis += " " + pd["note"]
    return {
        "side": "cash", "tenor": tenor,
        "asof": {"fut": None, "cash": dates[-1]},
        "unit": unit_word,
        "unitKey": unit if dv_scale else "native",
        "unitNote": unit_note,
        "days": len(dates),
        #: 현물엔 상위 집합이 없다 — 대분류 대조 칸이 **없는 것이 맞다**.
        "top": [],
        "sub": rows,
        "rankFloor": CASH_RANK_FLOOR,
        "series": _chart(dates, cols, picked, CASH_COLS, daily=daily, ma=ma),
        #: ★현물엔 미결제약정이 없다 — 열쇠는 **두고** 값을 `None` 으로 둔다.
        #: 열쇠가 면마다 없으면 화면이 「안 왔다」와 「없다」를 구별 못 해 추측한다.
        "oi": None,
        #: ★보유잔량 — 원천을 못 읽으면 `None` 이고 화면이 칸을 **안 세운다**.
        "hold": ({"asof": hold_asof, "note": hold_note} if hold else None),
        #: ★고른 칸의 **감마 한 줄** [OWNER 2026-10-20 — 「그림아래 감마 한줄로」].
        #: 그림이 세운 그 주체와 **같은 열쇠**를 쓴다(`_chart` 의 그 규칙) — 둘이
        #: 갈리면 그림과 그 아래 줄이 다른 계열을 말한다.
        "gamma": (verdict(cols, daily or picked[0])
                  if (daily or picked) else None),
        #: 테너 × (발행 + 주체) — 화면 왼쪽의 그 표 [OWNER 2026-10-20].
        "matrix": cash_matrix(d, span=span, pd_share=pd_share),
        #: ★고른 만기물의 **입찰일** [2026-12-03] — 그림 위 눈금이 읽는다.
        "auctions": auction_days(dates, tenor),
        "pd": pd,
        "tenors": [{"key": k, "label": CASH_TENOR_LABEL[k]} for k in CASH_TENORS],
        "excluded": excluded,
        "basis": basis,
    }


def _supply_of(table: dict[str, dict[str, float]], tenor: str) -> dict[str, float]:
    """공급표에서 고른 만기물 한 장 — `LONG` 은 **세 만기물을 더한다**.

    `ktb_issuance.supply_table` 은 `ALL` + 여덟 만기물만 든다(그 모듈은 합
    바구니를 모른다). 더하는 자리는 여기다 — 발행 모듈에 `LONG` 을 들이면
    입찰 전수 표에도 없는 만기물이 생긴다.
    """
    if tenor != LONG_FOLD_KEY:
        return table[tenor]
    out: dict[str, float] = {}
    for k in LONG_FOLD_KEYS:
        for day, v in table.get(k, {}).items():
            out[day] = out.get(day, 0.0) + v
    return out


def auction_days(dates: list[str], tenor: str) -> list[str]:
    """고른 만기물의 **입찰일** — 현물 날짜축에 얹은 것.

    그림 위의 눈금이 읽는다. 날짜축에 **얹어서** 내는 까닭은 그림의 x 가 봉
    색인이라, 날것 입찰일을 넘기면 휴일 하나에 눈금이 한 칸 비낀다
    (`span_slice` 머리의 그 규율과 같은 말).

    ⚠**매입(바이백)은 입찰이 아니다** — 공급에서 음수라 `> 0` 으로 가른다.
    원천을 못 읽으면 **빈 목록**이고 화면은 눈금을 안 그린다(지어내지 않는다).
    """
    try:
        table = ktb_issuance.supply_table(ktb_issuance.load().rows)
    except Exception:                                   # noqa: BLE001
        return []
    aligned, _pending = ktb_issuance.align_supply(dates, _supply_of(table, tenor))
    return [d for d, v in zip(dates, aligned) if v > 0]


def holdings_for(h: dict[str, Any] | None, tenor: str,
                 ) -> tuple[dict[str, dict[str, Any] | None], str | None, str | None]:
    """고른 만기물의 **보유잔고** — 흐름 열마다 `{face, share, merged}`.

    - `face` 는 **백만원**이다(흐름과 같은 자).
    - `share` 는 그 만기물 **보유 합 대비 몫**이다 — 분모를 같이 못 실으면
      「332조」가 큰 수인지 작은 수인지 읽을 수 없다.
    - 짝이 **없는 열은 `None`** 이다(딜러·기금공제) — 0 으로 두면 「안 들고
      있다」로 읽힌다. 그 둘이 다른 말이라는 것이 이 모듈의 규율이다.

    `tenor='ALL'` 이면 바구니 전부(`기타` 포함)의 합이다 — 흐름의 `ALL` 과 같은 뜻.
    """
    if not h or not h.get("cols"):
        return {}, None, None
    cols: dict[str, dict[str, Any] | None] = {}
    total = 0.0
    raw: dict[str, float] = {}
    for col, by in h["cols"].items():
        if tenor == "ALL":
            face = sum(by.values())
        elif tenor == LONG_FOLD_KEY:
            #: 합 바구니라 잔고도 합이다 — `by.get("LONG")` 은 없어서 0 이 되고,
            #: 그 0 은 「안 들고 있다」로 읽힌다(이 모듈이 지키는 그 구별).
            face = sum(by.get(k, 0.0) for k in LONG_FOLD_KEYS)
        else:
            face = by.get(tenor, 0.0)
        raw[col] = face
        total += face
    for col, _ in CASH_COLS:
        if col not in raw:
            cols[col] = None            # 짝이 없다 — 「없다」와 「0」은 다른 말
            continue
        face = raw[col]
        cols[col] = {
            "face": round(face),
            "share": round(face / total, 4) if total > 0 else None,
            #: 한 표가 흐름 두 열을 덮으면 그 사실을 적는다(보험기금).
            "merged": list(HOLD_MERGED[col]) if col in HOLD_MERGED else None,
        }
    days = sorted(set(h.get("asof", {}).values()))
    #: ⚠평문이다 — 화면은 마크다운을 안 그린다(이 리포가 세 번 밟은 자리).
    note = ("보유 칸은 거래가 아니라 지금 들고 있는 양이에요 — 누적 순매수와 "
            "설계가 다른 측정이라 서로를 판정하지 않아요. 딜러(금융투자)와 "
            "기금공제는 잔고표에 짝이 없어서 비어 있어요.")
    return cols, (days[-1] if days else None), note


def _unit_words(unit: str, ok: bool, native: str, dates: list[str],
                scale: list[float] | None) -> tuple[str, str | None]:
    """화면이 쓸 **단위 낱말**과 그 눈금에 붙는 경고 한 줄.

    ★`unit='dv01'` 인데 배수가 없으면 **원단위로 떨어지고 그 사실을 말한다** —
    조용히 떨어지면 읽는 사람이 원/bp 라고 믿고 계약수를 읽는다.
    """
    if unit != "dv01":
        return native, None
    if not ok:
        return native, ("DV01 눈금을 세울 금리를 못 읽어서 "
                        f"{native} 단위로 보여 드려요.")
    #: 배수가 0 인 앞머리 — 커브가 없는 구간이다. **봉 수와 날짜를 적는다.**
    blank = [d for d, v in zip(dates, scale or []) if v == 0.0]
    note = ("원/bp 눈금이에요 — 만기물마다 DV01 로 환산해서 더했어요. "
            "선물은 벤더 내재금리, 현물은 국고채 커브로 재요.")
    if blank:
        note += (f" ⚠{blank[0]}~{blank[-1]} 의 {len(blank):,}봉은 국고 커브가 "
                 "없어서 0 이에요 — 그 구간은 이 눈금에서 비어 있어요.")
    return "원/bp", note


def _oi_block(mk: dict[str, list[float]] | None, dates: list[str],
              span: int | None) -> dict[str, Any] | None:
    """2×2 의 페이로드 — 오늘의 이름 + 고른 구간의 집계.

    `mk` 가 없으면(시험 픽스처) **안 싣는다** — 지어내지 않는다.

    ★`close` 의 **수준은 뜻이 없다**(후방 조정 연속 계열). 그래서 Δ 만 내보내고
    오늘의 수준은 아예 안 적는다 — 적으면 누군가 그 수를 호가로 읽는다.
    """
    if not mk or not mk.get("close") or not mk.get("oi"):
        return None
    close, oi = mk["close"], mk["oi"]
    names, tally = oi_tally(close, oi, span)
    n = min(len(close), len(oi))
    if n < 2:
        return None
    d_close = close[n - 1] - close[n - 2]
    d_oi = oi[n - 1] - oi[n - 2]
    counted = sum(tally.values())
    return {
        "asof": dates[-1] if dates else None,
        #: 오늘 — Δ 와 이름. `regime` 이 `None` 이면 한쪽이 안 움직인 날이다.
        "dClose": round(d_close, 3),
        "dOi": int(d_oi),
        "oi": int(oi[n - 1]),
        "volume": int(mk["volume"][n - 1]) if mk.get("volume") else None,
        "regime": oi_regime(d_close, d_oi),
        #: 구간 집계 — 「요즘 무슨 장이었나」. 분모를 같이 싣는다(이름 없는 날 제외).
        "span": span,
        "counted": counted,
        "tally": tally,
        #: ⚠평문이다 — 화면은 마크다운을 안 그린다(이 리포가 두 번 밟은 자리).
        "priceNote": "가격 선은 후방 조정된 연속 계열이라 수준에 뜻이 없어요 — "
                     "모양과 방향만 읽어요. 가격이 오르면 금리는 내려요.",
    }


def _chart(dates: list[str], cols: dict[str, list[int]], picked: list[str],
           names: list[tuple[str, str]], daily: str | None = None,
           ma: int = 0, mkt: dict[str, list[float]] | None = None) -> dict[str, Any]:
    """그림이 받는 것 — 누적 ≤4계열 + 일별 1계열(+이동평균).

    ★**최대 4계열**이다. 이 리포에는 N계열 범주형 팔레트가 없어서(이름 있는 색은
    방향 2 + 참조 4뿐) 열한 주체를 한 그림에 칠할 수 없다. 전수는 표가 진다.

    일별 그림의 주체는 `daily` 가 고르고(없으면 첫 계열), 그 위에 이동평균이 선다 —
    「각 주체마다 이동평균」[OWNER 2026-10-19].

    ## ★평균은 **네 창을 다 보낸다** [OWNER 2026-10-20 — 「동시에 여러 MA도 보고
    싶고 그런거야」]

    종전에는 `ma` 가 고른 **한 창**만 실었다. 그런데 이 면이 재는 것은 가속이고
    (§감마), 가속은 **창마다 다른 말을 한다** — 실측(보험·30년물): Γ5 −948 ·
    Γ20 −314 인데 Γ60 +220 · Γ120 +321 이다. 짧은 쪽은 식고 긴 쪽은 빨라진다는
    그 사실이 네 선을 **같이 봐야** 보인다. 하나씩 갈아 끼우면 둘을 기억으로
    맞대야 하고, 그건 화면이 할 일이다.

    `ma` 인자는 **남긴다** — 옛 호출부와 시험이 쓰고, 「조건 스트립에 적을 창」을
    고르는 데 아직 뜻이 있다. 다만 그림은 `mas` 를 쓴다.
    """
    lab = dict(names)
    key = daily or (picked[0] if picked else None)
    if key is not None and key not in cols:
        raise FlowError(f"모르는 주체예요: {key}")
    wins = [w for w in MA_WINDOWS if w]
    #: ★20일 누적과 그 **극단 음영** [2026-12-03]. 개정판 그림은 축이 하나이고
    #: (막대 = 일별 · 선 = 20일 누적) 음영은 그 선이 제 1년 분포의 상·하위 10%
    #: 에 있는 날만 깔린다 — 셋 다 여기서 낸다(§16: 화면은 곱하지도 세지도 않는다).
    cum20 = rolling_sum(cols[key], CUM_WINDOW) if key is not None else None
    return {
        "dates": dates,
        "cum": [{"key": k, "label": lab.get(k, k), "values": cumulative(cols[k])}
                for k in picked if k in cols],
        "daily": {"key": key, "label": lab.get(key, key), "values": cols[key]}
        if key is not None else None,
        "ma": {"key": key, "label": f"{lab.get(key, key)} {ma}일 이동평균", "window": ma,
               "values": moving_average(cols[key], ma)}
        if key is not None and ma else None,
        #: ★20일 누적 — 평균 × 20 이지만 **화면이 곱하지 않는다**(§16).
        "cum20": {"key": f"{key}-cum{CUM_WINDOW}", "window": CUM_WINDOW,
                  "label": f"{CUM_WINDOW}일 누적", "values": cum20}
        if cum20 is not None else None,
        #: ★음영이 읽는 배열 — `+1` 상위 10% · `-1` 하위 10% · `0` 아니면.
        "extreme": extreme_flags(cum20) if cum20 is not None else None,
        #: 창 넷 전부 — 차례가 곧 색 배정이다(화면의 `INK`).
        "mas": [{"key": f"{key}-ma{w}", "window": w, "label": f"{w}일",
                 "values": moving_average(cols[key], w)}
                for w in wins] if key is not None else [],
        #: ★가격 — 흐름 혼자서는 안 읽힌다(§미결제). 선물 면에서만 선다.
        #: ⚠**수준에 뜻이 없다**(후방 조정 연속 계열) — 모양만 읽는 선이다.
        "price": {"key": "close", "label": "선물 가격", "values": mkt["close"]}
        if mkt and mkt.get("close") else None,
        #: ★미결제약정 — **시장 전체**다(주체별이 아니다).
        "oi": {"key": "oi", "label": "미결제약정", "values": mkt["oi"]}
        if mkt and mkt.get("oi") else None,
    }


def history(key: str, side: str = "fut", tenor: str = "3Y") -> dict[str, Any]:
    """한 주체 한 계열의 전구간 — 미리보기용."""
    d = load()
    if side == "cash":
        if tenor not in CASH_TENORS:
            tenor = "ALL"
        dates, cols = d.cash[tenor]
        names = dict(CASH_COLS)
    else:
        if tenor not in FUT_TENORS:
            raise FlowError(f"모르는 만기예요: {tenor}")
        dates, cols = d.fut[tenor]
        names = dict(FUT_TOP + FUT_SUB)
        names["ETC"] = "기타"
    if key not in cols:
        raise KeyError(key)
    return {
        "key": key, "label": names.get(key, key), "side": side,
        "tenor": None if side == "cash" else tenor,
        "dates": dates, "daily": cols[key], "cum": cumulative(cols[key]),
    }
