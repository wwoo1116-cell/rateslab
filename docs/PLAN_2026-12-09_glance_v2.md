# 계획 개정 v2 — 신선한 리뷰어가 리포에 대사한 결과 2026-12-09

v1 은 `docs/PLAN_2026-12-09_glance.md` 다. 그 문서는 **고치지 않는다** — 무엇을
잘못 알고 시작했는지가 증거다. 이 문서가 v1 을 덮는다.

리뷰어에게 준 일: 「짓지 말고 읽기만 해라. 계획이 리포에 대해 틀린 것, 이름 대지
않은 가드, 빠뜨린 범위를 짚어라.」 결과: **사실 오류 10 · 이름 안 댄 가드 12 ·
빠뜨린 범위 7 · 안 적은 위험 8.** 아래는 전부와 그에 대한 내 결정이다.

---

## §A 짓기 전에 바뀐 **설계 결정 넷**

### A1 — 새 부품을 만들지 않는다. `pm/book/Info.tsx` 를 **승격**한다

v1 은 `src/ui/CardHelp.tsx` 를 새로 만들려 했다. 리뷰어 1.5:
`portfolio-canon.test.ts:334` 가 이미 `book/Info.tsx` 를 「**같은 일을 하는 둘째
부품**」으로 적어 뒀고, `ThHelp` 가 첫째다. **셋째를 만드는 것은 그 결함을 한 번
더 짓는 일**이다. 캐논 규칙 1(「새로 만들기 전에 찾는다」)이 바로 이 자리다.

⇒ **`Info` 를 `src/ui/CardHelp.tsx` 로 옮기고 거기서 키운다.** 바뀌는 것 셋:
1. 오버레이가 `Tooltip` → **`PopoverPanel`**(토글·Esc·바깥 누름·카드 옆 — §B 참조).
2. 내용이 「평서문 둘」 → **네 칸 구조**(`CARD_HELP` 의 열쇠로 받는다).
3. 단추가 ⓘ 글리프 → **CDS `IconButton name="info"`**.
`Info` 의 세 호출부(`CombinedView:772` · `RvHoldings:237` · `StrategyView:276`)는
새 부품으로 옮기고, `Info.tsx` 는 **지운다**(두 벌을 남기면 그 결함이 그대로다).
`Info` 가 쓰던 인라인 간격 둘(`padding:0`·`margin:0`)이 `pm/book` 밖으로 나가므로
§A2 의 천장에 **여유 둘**이 생긴다 — 그게 이 선택의 두 번째 이득이다.

### A2 — `BOOK_INLINE_CEILING = 54` 가 **딱 54** 다. 새 인라인 간격 0

리뷰어 2.1(가장 위험한 발견): `guards/spacing-scale.test.ts:298` 의 천장이 54 고
실제가 **정확히 54** 다. `src/pm/book/` 아래에 인라인 `padding`/`margin`/`gap`
**하나만 더해도 즉시 빨강**이다. 그리고 `sauronTheme.space['1']=6` 이라 CDS prop
계단이 {0,1.5,3,4.5,6,9,12,18,24}px 뿐이어서 지금 쓰는 14/10/20/24 는 prop 으로
못 적는다 — 「prop 으로 옮겨 피한다」는 길이 없다.

⇒ 규칙 하나: **`src/pm/book/` 안에서 인라인 간격의 «개수»를 늘리지 않는다.**
값은 바꿔도 된다(개수가 그대로다). 도움 단추는 `Panel` 머리의 **이미 있는**
`Box`(`gap: 8`) 안에 들어가고 자기 간격을 안 적는다. `Info` 삭제로 둘이 빠지므로
순증은 **−2** 다.

### A3 — `IconButton` 은 `size="xs" iconSize="xs"` = **24px**, `HEAD_H` 22 → 24

리뷰어 2.7: `HEAD_H = 22`(`shell.tsx:44`)에 CDS `IconButton` 이 안 들어간다.
실측으로 수를 확정했다 — `defaultTheme.iconSize = {xs:12, s:16, m:24, l:32}` ·
`sauronTheme.space['1'] = 6` · `iconButtonSizes.xs = {padding:1, iconSize:'s'}`:

| 꼴 | 지름 | WCAG 2.5.8 (24px) | `HEAD_H` 22 |
|---|---|---|---|
| 기본(`compact`→`s`) | 16 + 2×12 = **40px** | 통과 | 18px 넘침 |
| `size="xs"` | 16 + 2×6 = **28px** | 통과 | 6px 넘침 |
| **`size="xs" iconSize="xs"`** | 12 + 2×6 = **24px** | **딱 통과** | 2px 넘침 |

⇒ `size="xs" iconSize="xs" transparent` 를 쓰고 **`HEAD_H` 를 24 로 올린다**.
24 는 간격 계단의 값이고, 값을 바꾸는 것이라 §A2 의 개수가 안 변한다.
패널 몸통이 카드마다 2px 줄므로 **「한도 사용」의 아홉째 줄**이 다시 잘릴 수
있다(그 주석이 11px 을 되돌린 이력을 적어 뒀다) — `measure/fill.mjs` 와
`viewport911` 로 **재서** 확인하고, 잘리면 `rows` 비율을 다시 잡는다.
`compact` 는 **쓰지 않는다**(deprecated — 캐논 규칙 5).

### A4 — 프롭 이름은 `help` 가 아니라 **`helpId`**

리뷰어 2.9: `SimInputPanel` 이 이미 `help: string`(필수)을 받아
`titleHelp` 로 넘기고 `guards/bpanel-panel.test.tsx:54` 가 그것을 쓴다. 이름이
부딪친다 ⇒ **`helpId`**.

---

## §B `PopoverPanel` — 리뷰어가 **브라우저 없이** 답을 끝냈다

v1 §2-2 는 「두 번째 누름에 닫히나」를 「검증이 필요한 한 가지」로 적고 폴백을
준비했다. 리뷰어 4a·4b 가 설치된 소스로 답했고, 나도 같은 두 줄을 읽어 확인했다:

- `PopoverPanel.js:160` — `onPressSubject: !visible ? onOpen : undefined`
  ⇒ 열린 동안 **주체에는 손잡이가 없다**.
- `Popover.js:151-160` — 열리면 `pin:"all" position:"fixed" role="dialog"
  aria-modal="true" onClick={handleClose}` 인 **창 전체 덮개**가 선다.
  두 번째 누름은 그 덮개에 닿아 `handleClose` 를 부른다 ⇒ **결과가 토글**이다.
- Esc: `FocusTrap onEscPress={handleClose}` (`Popover.js:140`).
- 바깥 누름: 같은 덮개. 패널 안 누름은 `stopPropagation`(`:123-130`)이 막는다.

⇒ **폴백은 죽은 코드다. 안 짓는다.** 오너 기준 넷이 추가 배선 0 으로 충족된다.

⚠**리뷰어가 짚은 부작용**(v1 에 없던 것): 열린 동안 **화면 나머지가 안 눌린다**
(`aria-modal`·초점 덫). 도움 패널에는 맞는 모양이지만 **하네스가 글자로 누르는
방식**(`surfaces.mjs::clickOne`)과 부딪친다 — 패널이 열린 채 남으면 다음 도달
단계가 실패한다. ⇒ 재는 절차에 **「도움 패널을 모두 닫는다」 한 줄**을 넣고,
열린 모습은 **따로** 찍는다(오너 기준 5 가 닫힘/열림을 따로 묻는다).

---

## §C 사실 오류 — v1 이 틀렸고 고친 것

| # | v1 이 적은 것 | 실제 | 내 조치 |
|---|---|---|---|
| 1.1 | `ControlCard`/`ControlCollapsible` 이 Simulation 설정 열(5장) | **Lab 전용**이다(`lab/IssuancePage` 3 · `lab/.../StrategySurface` 1). `?g=sim` 은 **자기 `Card`/`Collapsible`**(`SimulationPage.tsx:139,166`) 4장 | 범위에서 `ControlCard` 빼고 `SimulationPage` 의 자기 부품을 넣는다 |
| 1.2 | 카드 머리 부품 **여섯** | **아홉 이상**: `book/shell::Panel` · **`mr/parts::Panel`** · `trading/fmt::CardHead` · **`terminal/PanelHead`** · `momentum/MomentumLegacyPage::PanelCard` · `ui/ControlCard`×2 · `sim/SimulationPage`×2 · **`trading/panel/SimInputPanel`×2** · `ui/OverviewColumns::Column` | 아래 §E 의 새 목록으로 갈아끼운다 |
| 1.3 | `/terminal` 의 `.sr-term-panel` 3장 | 그건 **클래스가 아니라 색 변수**(`--sr-term-panel`). 머리는 `terminal/PanelHead` **4장** | 선택자에서 `.sr-term-panel` 빼고 `PanelHead` 를 넣는다. 자의 카드 선택자도 고친다 |
| 1.4 | `PopoverPanel.onPressSubject` 의 뜻을 모른다 | `PopoverPanel` 에는 그 프롭이 **없다**(`Pick` 에서 빠졌다) | §B |
| 1.6 | 시뮬 차트 축은 `useLwChart::canonOptions` 에서 켠다 | `?g=sim` 차트는 **`sim/CurvePreview`** → `CurveChart`·`NumericChart`. 게다가 `canonOptions` 의 `rightPriceScale.visible` 은 **이미 true** | 축이 «없다»가 아니라 **안 보인다**를 먼저 실측한다(§D2) |
| 1.7 | `BookTabs.TABS` 에 백테스트 칸이 없다 | `TABS[0]` 이 **`label: 'Backtest'`**(= `combined` = `CombinedView`) | 결론(「`BacktestView` 는 안 걸린다」)은 맞고 근거를 고쳤다 — §4e 가 추적을 끝냈다 |
| 1.8 | 같은 행 위·아래 끝은 `Panel` 의 `flexBasis:0` 이 진다 | `flexBasis:0` 은 **폭**이다. 등고는 **행 상자의 고정 높이 + CDS `Box` 기본 `align-items:stretch`** 가 진다 | 행 상자를 non-stretch 로 바꾸지 않는다 — 바꾸면 **조용히** 깨진다 |
| 1.9 | 손 `.sr-card` 목록 | `CurveBanner`·`PreviewPane`·`ResultsWindow` 는 **주석·색 변수뿐**(클래스 아님). 빠진 것: `trading/BacktestView`×2 · `trading/SimulationView`×1 · `trading/panel/SimInputPanel`×1 | §E |
| 1.10 | `StrategyView` 4패널 × 4탭 | **5패널 × 3탭**(rv·mr·momentum). 다섯째 탭은 `SimulationView` | §E |

---

## §D 오너의 결함 정의 ↔ 가드가 **반대로** 잠근 자리 — 가장 어려운 자리

### D1 ★ 두 가드가 **카드 안 스크롤을 «요구»한다** (리뷰어 2.2)

    rv-analysis.test.tsx:374-376   .sr-rv-rank-scroll { position: absolute; overflow: auto }
    mr-book.test.ts:100            .sr-rv-rank-scroll > div { overflow: visible }

그 통은 `.sr-card` **안**에 열 자리 있다(`mr/MrPage:890,1186` · `rv/RankingTable:124`
· `flow/FlowTable:83` · `flow/FlowMatrix:92` · `flow/FlowDemoMatrix:210` ·
`flow/IssuanceFace:245` · `momentum/MomentumLegacyPage:586`). 25계열·74줄이라
1920×911 에서 `scrollHeight > clientHeight` 는 **상수**다.

**내 결정** — 셋 가운데 고른다:
- ✗ 자를 느슨하게 만든다 → 하드라인 위반.
- ✗ 가드를 고친다 → 하드라인 위반.
- ✓ **자는 오너가 말한 대로 잡게 두고**, 고칠 수 있는 자리는 고치고, **구조적으로
  막힌 자리는 「찾았고 열려 있다」로 수와 함께 올린다.**

까닭: 내 프로브는 **「구를 수 있다」가 아니라 「정말 넘친다」**를 본다
(`guards/ruler-glance.test.ts` 의 「안 넘치는 `overflow:auto` 는 결함이 아니다」
항목이 그것을 못박는다). 그래서 **CSS 규칙은 그대로 두고 내용이 들어가게 만들면
가드와 자가 동시에 초록**이다 — 둘이 양립하는 길이 **있다**. 양립하지 않는 것은
「25줄을 911px 카드에 다 세운다」뿐이고, 그건 레이아웃이 아니라 **무엇을 보여줄지**의
문제라 내가 고를 자리가 아니다(MR 은 규칙 동결이고, 오너가 푼 것은 레이아웃이다).

⇒ MR `괴리도 순위`에 대해 내가 하는 것: **겹친 스크롤바를 없애고**(D2), 카드에
줄 수 있는 높이를 **다 준다**. 그 뒤에 남는 넘침은 **줄 수로 적어서 올린다**
(「n줄 가운데 m줄이 보인다 · 다 보이려면 h px 이 더 필요하다 · 그 높이는 1920×911
에 없다」). 오너가 가를 몫은 「목록을 줄이나 / 쪽을 나누나 / 구르게 두나」다.

### D2 ★ 겹친 스크롤바가 **일부러 겹쳐 있다** (리뷰어 2.3)

`mr/MrPage:835-841` 이 열 전체를 `overflowY:'auto'` 로 감싸고, 그 안에
`.sr-rv-rank-scroll` 이 또 구른다. `viewport911.mjs:252-254` 와
`CANON…:292-295` 가 그 겹침을 **알고** 있고, `OCCLUSION` 이 자르는 조상을 전부
합집합하는 까닭이 바로 그것이다.

⇒ 오너가 결함으로 선언했으므로 **고친다 — 겹침 쪽을 없앤다.** 바깥 열의 구름을
없애고(= 격자 높이로 나눠 담는다) 안쪽 하나만 남기는 방향이다. 안쪽 CSS 규칙은
가드가 잠갔으니 **건드리지 않는다**. 못 없애는 자리는 수와 함께 올린다.

### D3 ★ **화면에 잠긴 문장이 넷이 아니라 열넷 이상**이다 (리뷰어 2.5·2.6)

v1 B0 은 가드 넷만 짚었다. 실제로 화면 글자를 못박은 단언(내가 확인한 것):

| 가드:줄 | 잠긴 글자 | 어느 화면 |
|---|---|---|
| `mr-canon:938-946` | 「트리거는 계열마다…」·「표본내 과적합」·「명목은 안 말해요」·「투자판단이 아니에요」 | MR — **오너가 면제**(남긴다) |
| `sim-cashbond:56` | 「민평 수익률 — 표면금리와 할인율이 같아 진입가가 par 예요」 | Simulation |
| `sim-cashbond:60` | 「민평 수익률을 못 읽었어요」 | Simulation |
| `simulation:720` | 「진입 시점 평가손익이 0이 아니에요」 | Simulation |
| `funding-setting:58` | 「서버가 이렇게 말해요」 | Setting |
| `strategy-flow:268,482,568,625` | 「수요 판정」·「설명이지 예측이 아니에요」·「수준에 뜻이 없어요」·「꼬리의 크기는 이 수로 안 갈려요」 | Flow |
| `flow-demo:309` | 「ⓘ 자료 설명」 | Flow |
| `momentum-canon:85` | 「단독 전략이 아니에요」 | Momentum |
| `rv-analysis:508,524` | 「그만큼 싸게 사요」·「투자판단이 아니라 RV 랭킹이에요」 | Credit RV |

**내 결정**: 전부 **화면에 남긴다**. 하드라인이 「어떤 가드도 약하게 만들지
않는다」이고, 오너가 푼 면제는 `mr-canon` 넷뿐이다. 같은 내용을 **카드 도움에도
적는다**(한 사실이 두 곳에 있는 것은 잃는 것보다 낫다).

⇒ **오너 기준 2「카드 본문에 설명 문장이 없다」는 완전히 못 이룬다.** 위 표가
그 목록이고, 각 줄에 「오너가 그 단언을 거두면 걷을 수 있다」가 붙는다.
이것은 R5 가 MR 에 대해 내린 판단과 **같은 모양**이고, 범위만 넓다.

⚠ 그리고 그 문장들은 **해요체**다. 오너 지시(「합니다체」)는 **카드 도움**에
적용하고, 가드가 잠근 화면 문장은 그 말투로 **남는다** — 고치면 빨개진다.

### D4 — `typography-ratchet` 은 **두 쪽**이다 (리뷰어 2.4)

`:82-89` 의 둘째 단언은 `CEILING − total < 20`. 지금 total 226 / CEILING 228 ⇒
shorthand 가 **209 이하로 줄면 빨강**이다. 문장을 걷으면 그 선을 넘는다.

**내 결정**: 그 가드의 **실패 문구가 할 일을 적어 둔다** — 「이 파일의 CEILING 을
total 로 **내려 적어** 주세요」. 내려 적는 것은 래칫을 **조이는** 일이라
하드라인에 걸리지 않는다(약화는 올려 적는 것이다). 내릴 때 **왜 줄었는지**를
그 줄에 적는다.

---

## §E 범위 — 진짜 목록 (리뷰어 3)

`SURFACES` **66줄** · Lab 6 · `설명` 8 ⇒ **비Lab 제품 표면 52**. v1 §C 의 한 줄
목록(≈15)은 그 절반도 안 덮었다.

카드 머리 부품과 산 카드 수 (깃발 ON · Legacy 는 안 섬):

| 부품 | 카드 | 어느 표면 |
|---|---|---|
| `pm/book/shell::Panel` | **6** + **5×3** = 21 | Portfolio Backtest·RV·MR·Momentum |
| `pm/trading/fmt::CardHead` | **3** (SimulationView 2 · SimInputPanel 1) | Portfolio · 시뮬레이션 |
| `pm/trading/panel/SimInputPanel` 의 자기 `Card`/`Collapsible` | **6** | 〃 |
| `sim/SimulationPage` 의 자기 `Card`/`Collapsible` | **4** | Simulation |
| `mr/parts::Panel` | **8** (BookWindow 3 · StrategyWindow 4 · OptimizePane 1) | MR 의 떠 있는 창 둘 |
| `terminal/PanelHead` | **4** | /terminal 여섯 면 |
| `ui/OverviewColumns::Column` | map(3) | Main |
| 손 `.sr-card` | `app/page`×2 · `mr/MrPage`×3 · `rv/RvPage`×2 · `rv/RankingTable`×1 · `flow/FlowDemoPage`×3 · `flow/IssuanceFace`×2 · `momentum/MomentumDemoPage`×4 · `ui/SettingView`×2 · `pm/RiskHeatmap`×1 · `trading/SimulationView`×1 | 각 화면 |

**떠 있는 창 11개가 비Lab 표면**이고 v1 은 하나도 안 적었다. 그 가운데 MR 창
둘·RV 창 둘·시뮬 결과 창은 카드를 가진다.

⇒ 순서를 다시 정한다. **B(오너가 이름 댄 셋) → C1(떠 있는 창 포함 Strategy·
Portfolio 나머지) → C2(Main·Backtest 열·Setting·/terminal)**. 시간이 모자라면
C2 가 잘리고, 그러면 `설명` 탭(D)은 **못 지운다** — v1 §6.4 의 그 조건이 그대로다.

---

## §F 안 적었던 위험 — 조치 (리뷰어 5)

| # | 위험 | 조치 |
|---|---|---|
| 1 ★ | `gate.mjs` 가 `SAURON_URL`·`CDP_PORT` 를 **안 넘긴다**. 안 export 하면 관문이 **남의 :3200 을 남의 :9222 로** 재고 내 결과라 적는다 | 관문을 돌릴 때 **셸에서 export** 한다. 돌린 명령 전체를 보고에 그대로 적는다 |
| 2 ★ | 「`efe97b81` 대비 새 빨강 0」의 **기준선이 없다** — 그 커밋의 관문은 이미 2/5 빨강이고, 내가 표면 8을 지우고 잣대 3을 더하면 줄 수가 비교 불가다 | **같은 환경에서 `efe97b81` 기준선을 따로 돌린다**(`SAURON_ONLY` 로 범위를 맞춰). 비교는 줄 수가 아니라 **범주별 집합**으로 한다 |
| 3 | `RangePills` 를 띠 밖으로 옮기면 **1280 잘림이 탭 줄로 이사**한다(그 띠의 `flexWrap` 이 그 알약 때문에 생겼다) | 탭 줄에 `flexWrap` 을 같이 건다(`flexWrap` 은 간격이 아니라 §A2 와 무관). 1152·1280 에서 **재서** 확인 |
| 4 | 반쪽 이사는 도움 체계를 **넷**으로 만든다(`CardHelp`+`Info`+`ThHelp`+Flow 의 ⓘ) | `Info` 는 §A1 로 **없애고**, `ThHelp` 는 **열 머리 전용**으로 남긴다(다른 역할이다 — 그 파일 머리가 그렇게 적혀 있다). Flow 의 「ⓘ 자료 설명」은 **가드가 글자를 잠갔다**(D3) ⇒ 남긴다 |
| 5 | `fn.toString()` 이 `evaluate` 래퍼와 안 맞는다 | **이미 맞다** — `return (${fn.toString()})();` 로 넣었고 `guards/ruler-glance.test.ts` 11/11 이 함수를 직접 돌려 증명한다 |
| 6 ★ | `content.ts` 의 `unconfirmed`(오너가 볼 일곱)가 새 구조에 **갈 자리가 없다** | `CardExplain` 에 **`unconfirmed?: string[]`** 을 더한다. 화면이 그것을 **다른 활자로** 세운다(지금 `HelpPage` 가 하는 그 일) |
| 7 | 「수 바이트 동일」이 안정한 불변식이 아니다 — 백엔드는 남이 쓰는 :8200 이고 `pfbook.json` 은 날마다 굽는다 | 비교를 **카드별 집합**으로 하고, `기준일`·`asof` 가 움직이면 **동일하다고 적지 않고 움직였다고 적는다**. 같은 날 안에 before/after 를 둘 다 뜬다 |
| 8 | `Info` 를 남기면 §A2 천장이 더 나빠진다 | §A1 이 지운다 |

---

## §G 지우는 순서 — `설명` 탭 (리뷰어 4d)

가드가 금지하는 것은 **없다**(`SURFACES.length > 40` 만 보고 66→58 도 통과).
순서가 중요하다:

1. **먼저 `src/ui/nav.ts`** — `SECTIONS` 의 `help` · `TabId` 의 `'help'`(:16) ·
   `SectionId` 의 `'help'`(:19) · `sectionOf` 분기(:196).
2. `src/app/page.tsx` — 임포트(:48) · 분기 · **`NON_GROUP` 의 `'help'`(:175)**.
3. `src/help/HelpPage.tsx` · `src/help/content.ts`.
4. `src/theme/type.css:3976-4012` 의 `.sr-helpnav` 다섯 규칙(죽은 CSS).
5. **마지막에** `measure/surfaces.mjs:81-92`(설명 여덟 + 그 블록 주석).
   ⚠**`:164-189` 「못 닿는 화면」 블록은 건드리지 않는다** —
   `screen-inventory.test.ts:114-121` 이 그 산문을 읽는다.
6. `CANON-screen-and-rules.md:273` 의 「여덟 화면을 잰다」도 낡았다 — 같이 고친다.

반대 순서로 하면 `screen-inventory.test.ts:70-74` 가 빨개진다(`SECTIONS` 에
`help` 가 있는데 `surfaces` 에 `g=help` 가 없다).

## §H 그대로 가는 것

§0 의 환경(:3100 · :8200 읽기만 · :9234) · §3 의 잣대 셋과 심은 증거 ·
§3-3 의 수집기 둘 · §5 하드라인 체크리스트 · A단계는 **이미 끝났다**
(커밋 `93ca8f7e` · `npm test` 150파일 2,506 통과).
