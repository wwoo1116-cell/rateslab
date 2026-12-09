# 한눈에 읽히는 화면 — 계획 2026-12-09

기준 커밋 `efe97b81`(`cds-audit-2026-12-08`) · 작업 가지 `glance-2026-12-09`
작업트리 `…/fd366008-…/scratchpad/glance-wt`(내가 만든 것) ·
dev **:3100** · 백엔드 **:8200(남의 것 — 읽기만)** · 크롬 **:9234(내 것)**

★가지 첫 커밋은 **내 것이 아니다**: `32be9254`(검은 알약 둘 → `--color-fgMuted`)를
오너 지시로 **그대로 받았다**(`git merge --ff-only`). 다시 짓지 않고 **내 관문에서
다시 잰다**. `pills-neutral-2026-12-09` 가지는 **안 건드린다**.

이 문서는 **짓기 전에** 쓰고, 신선한 리뷰어가 리포에 대사한 뒤에 짓는다.

---

## §0 재는 환경 — 이 수를 믿으려면 먼저 이것부터

| 것 | 값 | 까닭 |
|---|---|---|
| dev 포트 | **:3100** | `cors.py::DEV_ORIGINS` 는 :3200·:3201·:3100 만 허용한다. 실측(2026-12-09 04:15) :3200=pid 37452 · :3201=pid 16136 **둘 다 남의 것**. :3100 은 비어 있다. 하드라인(「남이 띄운 것을 죽이지 않는다」)을 지키는 유일한 포트다 |
| 백엔드 | **:8200** (pid 40288 · 남의 것) | 읽기만 한다. 실측으로 `/api/pfbook/combined?cost=1` 200 · `/api/mr/board` 200 · `/api/instruments` 200 이고 `Origin: http://localhost:3100` 에 `access-control-allow-origin` 을 돌려준다. **재기동하지 않는다** |
| 깃발 | `NEXT_PUBLIC_SAURON_DEMO_2026_12_03=1` **export** | `next dev` 는 `.env.production` 을 안 읽는다. 안 켜면 `FlowLegacyPage`·`MomentumLegacyPage` 를 재면서 「수급·모멘텀」이라 적는다(R1 의 그 함정) |
| 크롬 | `--remote-debugging-port=9234` · 내 `--user-data-dir` | :9222·:9232·:9233 전부 떠 있다(남의 것) |
| 캐시 | 굽지 않는다 | 캐논 §이 PC 의 함정 — 작업트리에서 `bookpipe_build.py` 를 돌리면 수가 조용히 바뀐다. 이 패스는 **적재물을 안 만든다** |

## §1 범위 — 「Lab 아닌 화면」이 실제로 몇이고 카드가 어디서 오나

`measure/surfaces.mjs::SURFACES` 가 유일한 목록이다. Lab 여섯과 `설명` 여덟을
빼면 제품 표면이 남고, **카드는 여섯 부품에서 나온다**:

| 카드 부품 | 어느 화면 | 카드 수(비Lab) |
|---|---|---|
| `pm/book/shell.tsx::Panel` | Portfolio Trading 네 탭(Backtest·RV·MR·Momentum) | 6 + 4×4 |
| `pm/trading/fmt.tsx::CardHead` | Portfolio · 시뮬레이션 · `SimInputPanel` | 4 |
| `ui/ControlCard.tsx::ControlCard`/`ControlCollapsible` | Simulation 설정 열 | 5 |
| `ui/OverviewColumns.tsx` (`.sr-card`) | Main | map — 폭마다 셋 |
| 손으로 적은 `.sr-card` | `app/page.tsx`×2 · `mr/MrPage`×3 · `rv/RvPage`×2 · `rv/RankingTable` · `flow/FlowDemoPage`×3 · `flow/IssuanceFace`×2 · `momentum/MomentumDemoPage`×4 · `ui/SettingView`×2 · `ui/CurveBanner` · `ui/PreviewPane` · `pm/RiskHeatmap` · `sim/ResultsWindow`×2 | 24 |
| `/terminal` 의 `.sr-term-panel` | `/terminal` | 3 |

**카드 ≈ 60.** 부품이 여섯이라 **단추를 60번 붙이지 않는다** — 부품 여섯에
한 번씩 붙이고, 손으로 적은 24자리만 호출을 더한다.

### 범위에서 내가 가른 것 (까닭과 함께)

- **`BacktestView.tsx` 는 산 화면이 아니다.** `PortfolioTrading` → `BookTabs` 의
  `TABS` 에 백테스트 칸이 없다(그 파일 머리 주석이 적어 뒀다). 오너가 적은
  「Portfolio Trading · Backtest」의 실제 집은 **`pm/book/CombinedView.tsx`** 다 —
  성과·배분·결합 북·KPI 띠 둘·3M/1Y/전체 알약·1.0× 알약 **전부 거기** 있다.
  `BacktestView` 는 **안 건드린다**(안 보이는 화면을 고치는 것은 증거가 없다).
  ⚠`CardHead` 의 `detail`/`titleHelp` 는 **지금 글자로 안 선다**(native `title=`
  속성뿐) — 오너가 본 「제목 아래 긴 문장」의 실제 출처는 `Panel line=`/
  `DecisionLine`/`Headline detail` 이다. 오너가 보는 운영 판은 `a46c5e6d` 이고
  `efe97b81` 에서 이미 일부가 달라졌으므로, **지적 하나하나를
  `efe97b81` 에서 다시 확인**하고 「이미 고쳐져 있었다」를 따로 적는다.
- **`/chart`·`/scale` 은 벤치**다(`app/chart`·`app/scale` — 차트 성능·조밀도
  시험면). 카드도 제목도 없고 사람이 매일 여는 화면이 아니라 **도움 단추를
  안 붙인다**. `/terminal` 은 제품이라 **붙인다**.
- **Lab 여섯은 범위 밖**(하드라인).

## §2 기제 — 새로 짓는 것 셋, 그게 전부다

### 2-1 `src/help/cards.ts` — 카드 설명의 **유일한 자리**

    export type CardExplain = {
      what: string[];   // 이 카드가 보여주는 것
      read: string[];   // 읽는 법 — 색·강조·빈칸의 뜻을 빠짐없이
      use: string[];    // 사용 방법 — 「~하려면 ~하세요」
      note: string[];   // 참고 — 트레이더가 알아야 하는 한계
    };
    export const CARD_HELP: Record<string, CardExplain>;

네 칸은 **구조**다(글자가 아니다). `content.ts` 의 `unconfirmed` 가 구조였던
그 까닭과 같다 — 산문에 섞으면 다음 사람이 한 칸을 빼먹는다.

말투는 **합니다체** 하나다. 상호작용 동사는 실제 UI 와 맞춘 셋만 쓴다:
**마우스를 올리세요 · 누르세요 · 선택하세요**.

개발자 내용(등록부·가드·시험·안 고친 결함)은 **한 줄도 안 들어간다** — 그것은
`docs/REVIEW_2026-12-09_owner-items.md` 쪽이다.

### 2-2 `src/ui/CardHelp.tsx` — 카드 머리 오른끝의 단추 하나

- 단추: CDS `IconButton`(투명 · `accessibilityLabel` = 「<카드이름> 설명」).
  `ui/ThHelp`·`pm/book/Info` 가 이미 「뜻풀이는 CDS 오버레이로」라는 결론을
  내렸으므로 **문법을 새로 고르지 않는다** — 바뀌는 것은 오버레이 종류뿐이다.
- 면: CDS **`PopoverPanel`**(`@coinbase/cds-web/overlays`). `Tooltip` 이 아닌
  까닭은 오너 기준 넷이다 — ①두 번째 누름에 닫힘 ②Esc ③바깥 누름 ④카드 **옆**에
  선다. `Tooltip` 은 호버로 열리고 토글이 없다. `Popover` 는 d.ts 가
  `@internal` 이라 직접 쓰지 않는다.
- ⚠**검증이 필요한 한 가지**: `PopoverPanel` 이 **두 번째 누름에 닫히는가**.
  `onPressSubject` 가 토글인지 열기만인지 d.ts 가 말하지 않는다. 브라우저에서
  재고, 토글이 아니면 `ref.closePopover()` + 우리 `open` 상태로 토글을 짓는다
  (그래도 Esc·바깥 누름은 부품이 진다). **이 검증은 2-2 의 첫 작업이다.**
- 포털: 루트 `PortalProvider` 가 이미 섰다(CLAUDE.md 규칙 6) — 안 서면 조용히
  인라인으로 떨어지므로 **열린 면이 포털에 있는지** DOM 으로 확인한다.
- 라이트·다크 둘 다 찍는다. 활자는 `Text font="…"` 전용 —
  `guards/typography-ratchet.test.ts` 의 천장이 228 이고 지금이 226 이라
  **shorthand 를 셋 이상 쓰면 관문이 빨개진다**(설명 탭이 지운 뒤 여유가 얼마나
  되는지 D 단계에서 다시 센다).

### 2-3 카드 부품 여섯에 `help` 프롭 하나

`Panel`·`CardHead`·`ControlCard`·`ControlCollapsible`·`OverviewColumns` 카드
머리·`.sr-term-panel` 머리에 `help?: string`(= `CARD_HELP` 의 열쇠) 한 칸.
있으면 머리 오른끝에 `<CardHelp id={help} title={title} />`.

`Panel` 은 이미 `right` 슬롯이 있다 — 도움 단추는 `right` **다음**, 늘 오른끝.

## §3 자(尺)를 **강하게** 만든다 — 결함 셋을 새로 잡는다

오너가 결함으로 선언한 셋(1920×911):
1. 카드 **안**의 스크롤 통
2. **겹친** 스크롤바
3. 내용이 **창을 가로로** 넘어감

### 3-1 짓는 꼴 — 프로브를 **꺼낸다**

지금 프로브는 `viewport911.mjs` 안의 템플릿 문자열이라 **시험할 수 없다**.
새 셋은 `measure/probes/glance.mjs` 에 **함수로** 두고, `viewport911.mjs` 가
`fn.toString()` 으로 주입한다. 그러면 같은 코드가 jsdom 에서도 돈다.

| 잣대 | 빨강 조건 |
|---|---|
| `cardScroll` | `.sr-card`·`[data-sr-card]` **안**(자기 포함)의 요소가 `overflow-y∈{auto,scroll}` **이고** `scrollHeight − clientHeight > 1` |
| `nestedScroll` | 구를 수 있는 요소의 **조상**에 또 구를 수 있는 요소가 있다(둘 다 실제로 넘친다) |
| `viewportX` | 보이는 잎 글자의 **보이는 사각형**(§OCCLUSION 의 그 교집합)이 `right > innerWidth + 1` 또는 `left < −1` |

`viewportX` 가 기존 「창 가로 스크롤」과 다른 물음인 까닭: 바깥이
`overflow-x: hidden` 이면 문서는 안 커지고 **글자만 조용히 창 밖으로 나간다**
(오너 실측: 시뮬레이션 차트 카드의 4Y 뒤 테너). 지금 자는 그걸 못 본다.

면제는 둘만 두고 **까닭을 적는다**: `.sr-a11y-only`(일부러 1px) ·
`.tv-lightweight-charts`(남의 캔버스) — 기존 잣대와 같은 면제다. 새 면제는 안 만든다.

### 3-2 심은 증거 — **두 방향**

`guards/ruler-glance.test.ts`(jsdom):
- 심은 결함 → **잡힌다**: 카드 안 `overflow:auto` 통 하나 · 통 안의 통 ·
  `right = innerWidth + 40` 인 글자. 셋 각각 1건 이상.
- 깨끗한 꼴 → **안 잡힌다**: 카드 **밖** 스크롤 통(대사표 `sr-recon-scroll` 꼴) ·
  `overflow:auto` 지만 안 넘치는 통 · 창 안의 글자. 셋 다 0건.

**이 셋은 자를 강하게만 만든다.** 기존 잣대 다섯·문턱(`MIN_BOTTOM_MARGIN=8`)·
`process.exit(bad?1:0)` 를 한 글자도 안 고친다.

### 3-3 자가 못 재는 것을 재는 자 둘 (새 파일 · 관문에 안 넣는다)

- `measure/numbers.mjs` — 표면마다 **모든 수 토큰**을 뽑아 JSON 으로 적는다.
  **「수가 하나도 안 바뀌었다」의 증거**가 이것이다(before/after 바이트 비교).
  관문이 아니라 증거 수집기라 `gate.mjs` 에 안 넣는다.
  카드 단위로도 적는다(카드 DOM 조상별 묶음) — 오너가 요구한 「카드마다 적재물
  동일」이 이것이다.
- `measure/fill.mjs` — 카드마다 **채운 비율** = 내용 바운딩박스 면적 ÷ 카드
  안쪽 면적. 「큰 빈 자리 없음」의 before/after 수.

### 3-4 백엔드가 **바이트 동일**이라는 증거

`backend/` 를 한 글자도 안 건드린다 ⇒
`git diff --stat efe97b81..HEAD -- backend/` 가 **빈 출력**. 이것이 증거다
(돌려서 비교하는 것보다 강하다 — 돌리는 쪽은 캐시 함정이 있다).

## §4 짓는 순서 — 단계마다 증거가 닫힌다

### A. 기제 (§2·§3) — 화면은 한 글자도 안 바뀐다
증거: `guards/ruler-glance.test.ts` 초록 · `npm test` 초록 ·
`measure/numbers.mjs` **기준선** 저장 · `measure/fill.mjs` 기준선 저장 ·
1920 라이트/다크 before 스크린샷 전수 + 하네스 폭 셋(1600·1280·1152).

### B. 오너가 이름 댄 세 화면

**B0 — 먼저 묻는다: 어느 문장이 가드에 잠겨 있나.**
문장을 걷기 **전에** `guards/` 를 그 문장으로 grep 한다. 잠겨 있으면 **안 걷고
보고한다**(하드라인: 가드를 약하게 안 만든다). 실측으로 이미 넷을 안다 —
`mr-canon`(오너가 면제한 넷) · `mr-book` · `rv-analysis` · `portfolio-canon`.
⇒ **「고지 문구는 앱 크롬에 한 번」은 부분만 된다**: 크롬에 한 줄을 **더하고**,
가드가 화면에 못박은 자리는 **남긴다**. 그 목록을 보고에 올린다(오너 결정).

**B1 Portfolio Trading** (`?g=portfolio` · 탭 다섯)
- 띠 둘(`shell::KpiStrip` · `CombinedView::BookSummaryStrip`)의 **좌우 패딩을
  한 값**으로 맞추고 카드 격자와 **같은 좌우 끝**에 세운다. ⚠둘은 손으로 베낀
  두 구현이다(그 주석이 그렇게 적어 뒀다) — **두 곳을 같이 고친다**.
- `RangePills`(3M/1Y/전체)를 띠 **밖**으로: 탭 줄 오른쪽, `CostPills` 옆.
  「같은 역할의 컨트롤은 화면마다 한 자리」 — 범위와 비용은 둘 다 **화면 전체**
  손잡이다.
- **검은 알약**: `32be9254` 가 이미 했다(공용 `.sr-pillbtn[data-on='true']` 를
  `--color-fg` → `--color-fgMuted`, 접지 넷 최소 **5.44:1**). 내가 할 일은
  **다시 재는 것**뿐이다 — 라이트·다크에서 실제로 걸린 채움값과, 그 값 대
  `--sr-page`·`--sr-card` 비 넷. 그 가지는 **안 건드린다**.
- `성과` 패널: 잘림 0 · 결합 북 줄이 보인다. 각주는 도움으로.
- `배분` 패널: 채운 비율 before/after.
- 패널 몸통의 `DecisionLine` 넷(배분·손익·시장 변동성·한도) 과 `Panel line=`
  (StrategyView 넷) → **B0 를 통과한 것만** 도움으로 옮긴다.
- 같은 행 카드의 위·아래 끝 일치는 이미 `Panel` 이 `flexBasis:0` 로 진다 —
  **재서 확인**하고, 어긋나면 그 행만 고친다.

**B2 Simulation** (`?g=sim`)
- 설정 열의 카드 안 스크롤 0(§3 의 새 잣대가 잡는다).
- 차트 카드가 창을 안 넘는다 — 4Y 뒤 테너가 보인다.
- 차트에 **읽히는 값축**. `chart/useLwChart.ts::canonOptions` 가 y 를 오른쪽에
  두는 한 곳이다 — 축이 꺼져 있으면 **그 호출부**에서 켠다(공용 기본은 안 만진다).
- 해요체 → 합니다체. 남는 문장은 사실 라벨뿐이므로 대부분 **도움으로 이사**한다.

**B3 Mean Reversion** (`?g=strategy&s=mean-reversion`)
- 머리 긴 문장 둘 → 도움(B0 통과분만).
- `괴리도 순위` 표: 카드 안 스크롤 0 · 일곱째 줄 보인다.
- 오른쪽 카드: 겹친 스크롤바 0.
- `청산·손절` 이 접힘·펼침 **둘 다** 띠 위에 선다.
- `1D` 열의 파랑·분홍 칸의 뜻을 도움 `읽는 법` 에 적는다(틴트 = 방향색 ×
  세기 — `table/tint.ts` 에서 확인하고 파일 참조를 단다).
- **MR 의 규칙·셈·시험은 한 줄도 안 건드린다.** `mr-canon.test.ts` 는 고치지
  않고 통과해야 한다.

### C. 남은 비Lab 화면 — 카드마다 도움 단추 + 카드에서 문장 걷기
Main · Backtest 열(아웃라이트·스프레드·플라이·포워드·변동성·현금채권·ASW·
국채선물·퓨처스왑) · Strategy(credit-rv·momentum·flow) · Setting · /terminal.

### D. `설명` 탭을 **지운다**
`ui/nav.ts` 의 `help` 섹션 · `app/page.tsx` 분기 · `src/help/HelpPage.tsx` ·
`src/help/content.ts`(카드로 옮긴 뒤) · `surfaces.mjs` 의 `설명` 여덟 줄.
순서 가드(`setting` 끝에서 둘째 · `lab` 마지막)는 `help` 가 빠져도 참이다 —
**확인하고** 지운다.
증거: `docs/MAP_2026-12-09_help-text.md` — **옛 문장 하나하나**(설명 탭 + 카드)
→ 지금 사는 자리. 잃은 문장 0. 「확인 못 했다」 일곱은 표시를 유지하거나 코드로
확인해 **파일·줄 참조**를 단다.

### E. 관문 + 신선한 리뷰
- `npm run gate` — 출구 코드로만. `efe97b81` 대비 **새 빨강 0**.
  강해진 자가 새로 내는 빨강은 「찾아 고쳤다 / 찾았고 열려 있다」로 각각 까닭과
  함께 적는다(숨기지 않는다).
- 스크린샷만 보는 리뷰어가 화면마다 셋을 채점한다(오너 기준 5). 지적한 것을
  고치고 다시 찍는다. 서명 못 받으면 **무엇을 왜 못 받았는지** 적는다.
- 가지를 민다. 막히면 오너가 직접 칠 명령을 적는다. **승급하지 않는다.**

## §5 하드라인 체크리스트 (짓는 동안 매번 본다)

MR 규칙·시험 ✗ · 수 ✗ · 오너 자료파일 ✗ · `OVERLAY_DV01_LIMIT` ✗ ·
가드/문턱 약화 ✗ · 승급 ✗ · 상주 디자인 스킬 ✗ · CDS 승급 ✗ · Lab ✗ ·
남의 작업트리/가지/프로세스 ✗

## §6 아는 위험

1. **문장 이사가 가드와 부딪친다**(B0). 네 가드가 화면에 문장을 못박아 뒀다.
   오너는 `mr-canon` 넷만 면제했다 — 나머지 셋은 **충돌을 보고**하고 남긴다.
2. **관문 한 바퀴가 길다**(실측 기록: `viewport911` 1,432s · `measure` 4,725s
   ≈ 1.7시간). 단계마다 전수를 돌리지 않고, 단계 안에서는 `SAURON_ONLY` 로
   그 화면만, 전수는 **D 뒤에 한 번** 돈다.
3. **`PopoverPanel` 의 토글**(2-2 의 ⚠). 안 되면 우리가 토글을 짓는다.
4. **카드 ≈ 60 × 네 칸 = 글 240 토막.** 순서는 B(오너가 이름 댄 셋) → C 다.
   시간이 모자라면 **C 가 잘린다**, B 는 안 잘린다. 그러면 `설명` 탭(D)은
   **못 지운다**(문장이 갈 집이 없는 화면이 남으므로) — 그 사실을 보고한다.
5. **`typography-ratchet` 여유가 둘**이다. `CardHelp` 가 shorthand 를 쓰면
   바로 빨개진다 ⇒ `Text font="…"` 전용.
