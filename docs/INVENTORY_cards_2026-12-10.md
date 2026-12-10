# 비Lab 카드 전수 — 도움 단추가 어디에 있고 어디에 없나. 2026-12-10.

새 세션(읽기 전용)이 센 것을 그대로 옮긴다. `src/lab/**` 은 범위 밖이다.

## 수

| | 수 |
|---|---|
| 산 비Lab 화면의 카드 | **70** |
| 도움 단추 **있음** | **28** |
| 도움 단추 **없음** | **42** (화면 23 + 떠 있는 창 19) |
| 죽은 파일의 카드(세지 않음) | 12 |

`guards/card-help.test.ts::HELP_FLOOR = 28`. **붙일 때마다 올려 적어라.**

⚠±2 의 판단: `rv` 이력 창의 차트 소제목 둘(`RvPage.tsx:359`·`:365`)은 한 창
몸통 안의 절 제목이라 「카드」로 셀 수도 있다. `StatColumn` KPI 열은 **안 셌다** —
세면 수가 거의 두 배가 된다.

## 붙은 28장 (손댈 필요 없음)

| 화면 | 카드 | 열쇠 |
|---|---|---|
| Portfolio · Backtest | 배분 · 누적 손익 · 시장 변동성 · 한도 사용 · IRS 위험 비중·월별 · 성과 | `pf.*` 여섯 |
| Portfolio · RV/MR/Momentum | 손익 · 보유 · 최근 거래 · 한도 사용 · 낙폭 관리 | `book.*` 다섯 |
| Simulation | 기간 · 포지션 · 시나리오 · 목표 금리 · 경로 설계 · 커브 스프레드 · 기준금리 이벤트 · 미리보기 | `sim.*` 여덟 |
| 평균회귀 | 괴리도 순위 · (동적 상세) · 청산·손절 | `mr.*` 셋 |
| Portfolio · 시뮬레이션 입력 | 기간 · 목표 금리 · 경로 설계 · 경유점 · 커브 스프레드 · 기준금리 이벤트 | `sim.*` 다섯 재사용 + `ptsim.via` |
| 모멘텀 | 지금 포지션 · 오늘 판단 · 거래 기록 · 성과 | `mom.*` 넷 |

★모멘텀 넷은 **화면에서 눈으로 못 봤다** — 이 PC 의 백엔드가 모멘텀 등록 자료를
안 돌려줘서 카드가 마운트되지 않았다(깃발은 번들에 제대로 박혀 있다). 타입검사와
가드는 통과했고 같은 기전이 Portfolio 탭에서 실측으로 섰다.
**가짜 모드에서는 픽스처가 그 자료를 주므로 맥북에서 눈으로 확인할 수 있다.**

## 안 붙은 42장

### 화면 23

| 화면 | 카드 | 자리 | 비고 |
|---|---|---|---|
| Main `?g=all` | `주요 아웃라이트` · `주요 스프레드` · `주요 포워드` | `ui/OverviewColumns.tsx:91` (×3, `map` 안) | 머리가 `VStack` — 오른쪽 슬롯을 만들어야 한다. `TITLE_H = 36` 이라 24px 단추는 든다 |
| 모둠 탭 아홉 | 종목 표 (제목 줄 **없음**) | `app/page.tsx:803` | 머리 요소가 아예 없다 |
| 모둠 탭 아홉 | 미리보기 (제목 줄 **없음**) | `app/page.tsx:840` → `ui/PreviewPane.tsx:950` | 오른쪽 `HStack:973` 에 이미 컨트롤이 있다 — 그 줄에 붙인다 |
| Credit RV | `크레딧 RV — 랭킹` · `— 사분면` | `rv/RvPage.tsx:1096` · `:1125` | |
| 수급 | 히어로(제목 줄 없음) · `만기물 × 주체 순매수` · `주체별 지금 자리` · (같은 카드 안 두 번째 절) | `flow/FlowDemoPage.tsx:493`·`:530`·`:561`·`:578` | ★한 카드에 제목 줄이 둘인 자리가 있다 |
| Setting | `조달금리` · `차트에 겹쳐 그리기` | `ui/SettingView.tsx:148` · `:284` | ⚠제목이 `TextTitle3` 라 24px 단추와 **밑선이 안 맞는다** |
| /terminal | `Object Explorer` · 뷰포트 · `Dossier` · `Shortcuts` | `terminal/ObjectExplorer.tsx:95` 등 | `PanelHead.tsx:17` 에 슬롯이 없다. `ShortcutHelp.tsx:87` 은 네 번째 손복제라 먼저 합쳐라 |
| Portfolio · 시뮬레이션 | `시나리오 결과` · `경로 위 누적 손익` | `pm/trading/SimulationView.tsx:224` · `:279` | **한 `.sr-card` 에 제목 줄 둘** — 단추 둘이 한 상자에 선다 |

### 떠 있는 창 19

| 창 | 카드 | 자리 |
|---|---|---|
| `시뮬레이션 결과` | `케이스 비교` · `성분 누적 경로` · `Total Return` · `일별 대사` | `sim/ResultsWindow.tsx:469`·`:560`·`:630`·`:657` |
| `전략 실험` | `가격·SMA·밴드` · `z 오실레이터` · `누적 손익` · `거래` · `근사 최적화` | `mr/StrategyWindow.tsx:1805`·`:1831`·`:1863`·`:1902` · `mr/OptimizePane.tsx:194` |
| `BSS 통합 장부` | `묶어서 나아졌나` · `누적 손익` · `동시 보유 다리` · (동적) · `근사 최적화` | `mr/BookWindow.tsx:750`·`:880`·`:909`·`:936` |
| `상세 분석` | 레인 셋 | `rv/RvPage.tsx:1161`·`:1190`·`:1197` |
| `크레딧 이력` | 차트 소제목 둘 | `rv/RvPage.tsx:359`·`:365` |

`mr/parts.tsx::Panel` 과 `pm/trading/fmt.tsx::CardHead` 가 이제 `helpId` 를 받으므로
`전략 실험`·`BSS 통합 장부`·`시뮬레이션 결과` 쪽은 **한 줄씩**이다.
`FloatingWindow`(`ui/window/FloatingWindow.tsx:33`)는 `helpId` 를 안 받는다 —
창 자체에 도움을 달려면 거기에 프롭을 하나 내야 한다.

## 열 수 없는 창 셋 — **지우면 안 된다**

`창 · 수급 칸` · `수급 재보기` · `수급 순위`. 여는 단추가 `FlowLegacyPage` 에만
있고 운영은 `FlowDemoPage` 다(`AUDIT_2026-12-08_decisions.md` §F1).

⛔`measure/surfaces.mjs` 의 `WINDOWS` 에서 **그냥 지우면 빨개진다** —
`guards/screen-inventory.test.ts:84-103` 이 `src/**` 전체에서 `windowKey=` 를
긁으므로 Legacy 파일이 있는 동안 세 열쇠가 그 집합에 남는다. 올바른 수정은
`paperadd` 방식이다: 값을 **`null`** 로 두고 **「못 닿는 화면」 절에 세 이름을
글자로 적는다**(`screen-inventory.test.ts:114-120` 이 그 짝을 잰다).
`WindowKey` 공용체에는 쓰이지 않는 `cashbond` 도 있다 — 그 공용체는 창 목록이 아니다.

## `설명` 탭을 지울 때

- 정의 `src/ui/nav.ts:16`·`:19`·`:75`·`:196` · 렌더 `src/app/page.tsx:48`·`:175`·
  `:678`·`:684` · 본체 `src/help/HelpPage.tsx` + `src/help/content.ts`(700줄, 8장).
- `src/help/Rich.tsx` 는 **공유가 아니다** — `HelpPage` 는 자기 `Rich` 를 쓰고
  `Rich.tsx` 의 소비자는 `ui/CardHelp.tsx` 하나다. 그래서 탭을 지워도 도움 패널은
  안 다친다.
- **같은 커밋에서** `measure/surfaces.mjs:85-92` 여덟 줄과 `typography-ratchet` 의
  `CEILING` 을 함께 고쳐야 한다.
- 어떤 가드도 이 탭을 **이름으로** 잡지 않는다 — 막는 것은 위 짝 둘뿐이다.
