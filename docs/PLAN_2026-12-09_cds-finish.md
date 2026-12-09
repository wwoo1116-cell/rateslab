# 계획 — CDS 디자인 패스 마무리 (D1~D10) · 2026-12-09

작업 자리: worktree `02_apps/sauron-v2-cds` · 브랜치 `cds-audit-2026-12-08`
기준선: 운영 `a46c5e6d` · 브랜치 머리 `647f7e61`

이 문서는 **짓기 전에** 쓴다. 아래 「전제」 절의 모든 줄은 새 맥락 리뷰어가
리포에 대고 확인한 뒤에야 짓는다 — 지난 패스에서 오너 전제 셋이 거짓이었다.

---

## 0. 환경 — 내가 무엇을 측정하고 있는지

| 것 | 값 | 어떻게 알았나 |
|---|---|---|
| 내 dev 서버 | `:3201` | `cors.py::DEV_ORIGINS` 가 **:3200·:3201 만** 허용한다. :3200 은 다른 세션이 커밋 `8b55f707` 로 물고 있다. :3217 로 띄웠더니 CORS 가 막혀 **자료 화면 전부가 실패 면**이었고 그 빨강은 코드의 빨강이 아니었다. |
| :3201 회수 | 했다 | 그 포트를 물던 PID 40044 는 `/?g=all` 에 **500** 을 돌려주고 있었다(죽은 서버). `cors.py` 주석이 :3201 을 「:3200 을 상시 프런트가 물고 있는 날」 쓰라고 적어 둔 그 자리다. ⚠보고에 남긴다. |
| 내 크롬 | `:9232` (`CDP_PORT`) | :9222 는 공용이라 다른 세션이 몰고 있을 수 있다. |
| 백엔드 | 공용 `:8200` (`/api/health` 200 · asof 2026-12-08) | **재기동하지 않는다** — 다른 세션이 같이 쓴다. |
| 설치 | `pnpm install` | 이 리포는 pnpm 이다(`.pnpm`·`.modules.yaml`). `npm install` 은 peer 충돌로 **죽으면서 exit 0** 을 돌려준다 — 속지 말 것. |

---

## 1. 전제 — 리뷰어가 확인할 것

### 확인됨 (내가 실측)

| # | 전제 | 증거 |
|---|---|---|
| P1 | `PortfolioPage.tsx` 를 **산 화면이 임포트하지 않는다** | `grep -rn PortfolioPage src/` → 임포트 0, 주석 넷뿐. `app/page.tsx` 는 `<PortfolioTrading/>` 만 그린다. |
| P2 | 가드 **다섯**이 그 파일의 소스를 읽는다 · 단언 합 **67** | control-fill 8 · paper-suggest 9 · portfolio-canon 29 · portfolio-risk 15 · portfolio-split-row 6 |
| P3 | `paperadd` 창 열쇠는 그 파일에만 있다 ⇒ 지우면 `screen-inventory` ①이 빨개진다 | `grep -rn 'windowKey=' src/` → `paperadd` 는 `PortfolioPage.tsx:1538` 유일. `papertrace` 는 `TraceWindow.tsx` 라 **남는다**. |
| P4 | 평균회귀·모멘텀·수급 셋만 높이 구속이 없다 | `useFillHeight`/`useBookHeight` 사용처 아홉에 `mr/`·`momentum/`·`flow/` 가 없다 |
| P5 | `mr-canon.test.ts:939-945` 가 **MrPage 의 설명 문장 넷을 「있어야 한다」로 잠근다** | 인용: `/트리거는 계열마다 격자가 고른 조건의 밴드 경계/` · `/표본내 과적합/` · `/명목은 안 말해요/` · `/투자판단이 아니에요/` |
| P6 | `momentum-canon.test.ts:85` 가 `단독 전략이 아니에요` 를 같은 방식으로 잠근다 | 같은 파일 |
| P7 | `spacing-scale.test.ts` 는 **인라인 `style={{}}` 을 전혀 안 본다** | `SPACING_DECL` 은 `cssFiles` 에만, `SPACING_PROP` 은 `prop={n}` 꼴만 |
| P8 | **터미널 코드에 손으로 적은 hex 가 없다** | `src/terminal/**` 과 `theme/terminal.css` 의 색 **139개 전부** `var(--sr-term-*)`/`var(--sr-obj-*)`. `terminal.css:290-291` 의 hex 둘은 **주석**(대비비 기록)이다. |
| P9 | `color-source.test.ts` 는 `direction.css` **하나만** 면제한다 | 그 파일의 `TOKEN_FILE` 분기 |

### 거짓 또는 범위가 다름 — 멈출 항목

| # | 오너 결정 | 왜 전제가 깨지나 |
|---|---|---|
| **F1** | **D10** 「터미널의 손으로 적은 hex 를 CDS 나 방향 토큰으로 옮긴다」 | P8 — 옮길 hex 가 **없다**. 남는 유일한 읽기는 「`direction.css` 안의 `--sr-term-*` 22개를 CDS 토큰으로」인데, 그 블록의 주석이 **라이트 쌍을 일부러 두지 않았다**고 적어 뒀다(「어두운 방에서 보는 화면이 곧 정체성」). CDS 시맨틱 토큰은 배색을 따라 뒤집히므로 옮기면 /terminal 에 **라이트 판이 생기고** 그 기록된 결정이 깨진다. ⇒ **D10 정지**, 보고로. |
| **F2** | **D6** 「설명 문장을 패널에서 걷는다」 — MR·모멘텀 부분 | P5·P6 — 그 문장들은 **가드가 「있어야 한다」로 잠근 것**이다. 걷으면 `mr-canon`·`momentum-canon` 이 빨개진다 ⇒ 하드라인(「어떤 가드도 약하게 만들지 않는다」) 위반이고, D1 이 MR 에 대해 **레이아웃만** 풀었으므로 MR 시험을 건드릴 수도 없다. ⇒ **그 문장 다섯은 화면에 남는다.** 나머지 설명문만 걷고, 남긴 것은 보고에 목록으로. |

### 리뷰어가 확인해야 하는, 내가 아직 못 정한 것

| # | 물음 | 왜 중요한가 |
|---|---|---|
| Q1 | **D2** 의 2.19·2.69 를 내는 요소가 **정확히 어느 것**인가 | 아직 못 짚었다. `ResultsWindow` 의 28% `color-mix` 워시(786·801)는 **막대**에 있고 그 위 숫자는 방향 클래스가 없다. 범인을 짚기 전에 색을 고치면 「안 걸린 자리를 고치고 초록을 못 받는다」(메모 `sauron-v2-design-guards-2026-10-28`). ⇒ **먼저 프로브로 `directionContrast` 를 덤프한다.** |
| Q2 | **D4** 의 「뷰 이동」에 **상단 내비(TopNav)** 가 드는가 | 든다고 읽으면 전 화면이 바뀌는 변경이고, 1920 픽셀 동일성(D3)·`active-control-grammar` 와 부딪친다. 내 읽기: **든다. 그러나 이 패스에서는 짓지 않는다** — 아래 §4 참조. |
| Q3 | **D4** 가 **MR 의 컨트롤**(KnobBar 비용 알약 · OptimizePane Segmented)에 미치나 | 내 읽기: **안 미친다.** D1 이 MR 에 대해 푼 것은 「페이지 레이아웃만」이고 컨트롤 모양은 레이아웃이 아니다. `shared-controls.test.ts` 가 그 둘의 수를 잠그고 있다. |
| Q4 | **D9** 의 「오늘 수의 래칫」을 **어느 꼴**로 | `radius-raw-px`(값 허용집합·줄어들기만) vs `typography-ratchet`(수 천장·줄어들기만). 내 선택: **천장 꼴** — D9 가 「today's count 의 래칫」이라 했으므로. |

---

## 2. 결정별 계획

### D1 — 평균회귀·모멘텀·수급에 높이 구속 (레이아웃만)
- 뿌리: 이 셋만 `useFillHeight`/`useBookHeight` 가 없다(P4).
- 하는 일: `app/page.tsx` 의 **Strategy 세입자 감싸개 한 자리**에 높이 구속을
  준다. 네 세입자가 한 분기 안에 있으므로 고칠 자리는 **하나**다.
- ⚠ RV(credit-rv)는 **지금 통과**한다. 구속을 공용 감싸개에 걸면 RV 도 받는다 ⇒
  RV 가 새로 빨개지면 그 구속은 세입자별로 내린다. **RV 먼저 재고** 짓는다.
- MR 금지선: 백엔드 산출물 바이트 동일 · `guards/mr-*.test.ts` 한 줄도 안 고침.
  검증: `git diff --stat backend/ guards/mr-*` 가 **비어 있어야** 한다.

### D2 — `창 · 시뮬 결과` 방향색 4.5:1
- **먼저 Q1 을 푼다**(프로브 덤프). 범인을 짚은 뒤에만 고친다.
- 고치는 방향: 색조는 안 건드린다. 캐논이 이미 적어 둔 답(「다른 면이거나 다른
  부품이지, 다른 빨강이 아니다」)을 따라 **바탕 쪽**을 고친다 — 손으로 적은
  28% 워시를 캐논의 `table/tint.ts::tintStyle` 램프(0.06~0.20, 이미 대비
  가드가 잠근 값) 안으로 들인다.
- `guards/contrast.test.ts` 는 **못 잡는다**(런타임 합성) ⇒ 고친 뒤 하네스로
  재서 증거를 남긴다.

### D3 — `Portfolio · 시뮬레이션` 좁은 폭 넘침 (컨테이너만)
- 넘치는 것: Base/Bull/Bear/Crisis 탭(1152·1280).
- D-11 「`SimulationView` 안쪽은 한 자도 안 고친다」를 지키려면 고칠 자리는
  **그 바깥 컨테이너**다. 1920 은 **픽셀 동일**이어야 하므로 좁은 폭에서만
  듣는 변화여야 한다(접힘 — 가리지 않는다, 결정 2 의 그 규칙).
- 검증: 1920 before/after 스크린샷 **바이트 비교**.

### D4 — 한 역할 한 해법
- 역할 둘: **뷰 이동 = 밑줄 탭** · **패널 안 선택 = `SEG_LIGHT`**.
- 짓는다(위험 낮음·시각만):
  1. 패널 안 `Segmented` 전부에 `SEG_LIGHT` — 「검은 알약 금지」를 앱 전체로.
  2. 날 `SegmentedTabs` 둘(`SettingView:160` · `CurvePreview:302`)을 집 부품
     `ui/ControlCard::Segmented` 뒤로.
  3. 손 알약 배타군을 `Segmented`+`SEG_LIGHT` 로: `RvPage` 셋 · `MomentumDemoPage` 둘 ·
     `CombinedView::RangePills`.
- **안 짓는다(까닭을 적는다)**:
  - TopNav(Q2) — 전 화면 변경이고 D3 의 1920 픽셀 동일성과 부딪친다. 이 패스의
    범위가 아니라고 읽는다. 오너 몫으로 올린다.
  - MR 의 컨트롤(Q3) · `CostPills`(pm/book — D9 가 이 패스에서 빼라고 한 자리) ·
    /terminal(하네스 라우트).
- 가드: `active-control-grammar` · `shared-controls` 를 **고치지 않고** 통과해야
  한다. 빨개지면 되돌리고 보고한다.

### D5 — 죽은 `PortfolioPage.tsx` 삭제
- 지운다: `src/pm/PortfolioPage.tsx` **하나만**(오너가 허가한 삭제 하나).
- 딸려 고쳐야 하는 것(지우면 가드가 빨개지므로 **필수**):
  - `ui/window/geometry.ts` 의 `"paperadd"` 한 줄 · `measure/surfaces.mjs::WINDOWS`
    의 `paperadd: null` 한 줄 (P3).
- 가드 67 단언: **하나씩** 「산 부품으로 옮긴다 / 한 줄 까닭과 함께 내린다」.
  옮길 산 집이 있는지는 `PortfolioTrading` 쪽을 실측해 정한다.
- **안 지운다**: `RiskHeatmap.tsx`·`TraceWindow.tsx`. 고아가 되지만 허가는
  삭제 **하나**였다 ⇒ 보고에 올린다.
- 증거: Portfolio Trading 다섯 탭 전부 after 스크린샷 + `grep` 으로 산 임포트 0.

### D6 — 패널에서 설명문 걷기 + `설명` 탭 하나
- 새 섹션 `help` 를 `ui/nav.ts::SECTIONS` 에 더한다 ⇒ `screen-inventory` 가
  **먼저 빨개지므로** `measure/surfaces.mjs::SURFACES` 에도 더한다(설계된 순서).
- 내용: Lab 아닌 화면 **전부**. 화면마다 ① 무엇 하는 곳 ② 패널마다 무엇을
  보여주나 ③ 수와 색을 어떻게 읽나 ④ 그걸로 무엇을 하나.
- **코드가 셈하고 띄우는 것만** 쓴다. 확인 못 한 것은 **표시**하고 보고에 모은다.
- 걷는 문장: F2 의 **다섯은 남긴다**(가드가 잠갔다). 나머지만 옮긴다.
- `CLAUDE.md` 의 「패널마다 「왜 이것인가」 한 줄이 선다」는 D6 과 **부딪친다** ⇒
  오너 지시가 더 새 것이므로 그 줄을 D6 에 맞게 고친다(그리고 D8 한 줄을 더한다).

### D7 — 줄바꿈은 최대한 보수적으로 · 자가 그것을 잰다
- 정의: 공백으로 갈린 **어절** 안에서는 절대 안 접힌다. 「나왔어요(2026-10-20).」
  는 **한 단위**다 ⇒ 괄호 앞 접힘은 **결함**이다(감사 문서가 「자의 정의 문제」로
  오너에게 돌린 그 2줄).
- 고치는 쪽은 **자가 아니라 화면**이다 — 자를 느슨하게 만들지 않는다. 그 칸에
  자리를 주거나 글자를 줄인다.
- 자: 어절 경계 판정을 **공백만**으로 좁힌다(괄호·마침표를 경계로 보지 않는다).
  이것은 **강화**다(빨강이 늘 수 있다).

### D8 — `CLAUDE.md` 한 줄
- 「1920×911 이 레이아웃의 품질을 판정하고, 하네스의 폭 셋은 「아무것도 사라지지
  않는다」를 판정한다.」 60줄 상한을 지킨다(지금 58줄) ⇒ 넘치면 캐논으로 옮긴다.

### D9 — 간격 가드를 숫자 인라인 스타일까지
- P7 — 지금 자는 인라인을 **안 본다**. `spacing-scale.test.ts` 에 스캔을 더하고
  **오늘 수의 천장**으로 잠근다(Q4). `src/pm/book` 은 이 패스에서 **안 고친다**
  ⇒ 그 수도 천장에 포함해 적고, 「여기부터 줄인다」를 주석으로.
- 수는 **내가 다시 센다** — 하위 에이전트의 171(=145+26)을 그대로 쓰지 않는다.

### D10 — **정지** (F1)

---

## 3. 증거 계획

| 무엇 | 어떻게 |
|---|---|
| before (a46c5e6d) | 내 worktree 에서 `a46c5e6d` 를 detach 체크아웃 → 같은 :3201·:9232 로 촬영·관문 |
| before (머리 647f7e61) | 지금 돌고 있다 |
| after | 같은 자·같은 포트 |
| 화면마다 라이트·다크 | `measure/shoot.mjs` |
| 관문 | `npm run gate` — **출구 코드로만** |
| 남은 빨강 | 전부 `docs/AUDIT_2026-12-08_decisions.md` 에 까닭·주인과 함께, `a46c5e6d` 대비 **새 빨강 0** |
| 리뷰어 | 새 맥락 · **그림만** 보고 「설명 없이 한눈에 읽히나」 |

## 4. 병렬화 판단

**거의 안 쪼갠다.** D1·D3·D4 가 **같은 화면의 같은 레이아웃**을 만지고
(Portfolio·Strategy), 셋이 한 하네스·한 포트·한 크롬을 공유한다. 작업트리를
더 열면 `pnpm install` 과 dev 서버·CORS 허용 포트(둘뿐!)가 바로 병목이 된다 —
CORS 가 허용하는 포트가 **:3200·:3201 둘뿐이고 하나는 남이 쓴다**.

쪼개는 것은 **글쓰기 하나**다: D6 의 `설명` 본문은 코드를 안 만지고 읽기만
하므로 별 맥락에서 병행할 수 있다.

---

# 개정 — 새 맥락 리뷰어가 전제를 깨뜨린 뒤 (2026-12-09, 짓기 전)

리뷰어가 13개 주장을 리포에 대고 검사했고 **여섯이 거짓**이었다. 내가 직접 다시
재서 확인한 것만 아래에 적는다(리뷰어 말을 그대로 받지 않았다 — 이 리포의
`claimed-bug-was-my-misread` 교훈).

## ★0. 깃발을 안 맞춰서 **딴 화면을 재고 있었다**

`.env.production` 이 `NEXT_PUBLIC_SAURON_DEMO_2026_12_03=1` 인데 **`next dev` 는
그 파일을 안 읽는다**. 그래서 내 첫 기준선은 깃발 **꺼짐**으로 돌았고,
`MomentumLegacyPage`·`FlowLegacyPage` 를 재면서 「모멘텀·수급」이라 적었다 —
운영이 띄우는 것은 `MomentumDemoPage`·`FlowDemoPage` 다.

실측으로 확인: 깃발 없이 `?s=momentum` 이 「단독 전략이 아니에요」(Legacy 의
문장)를 세웠다. `NEXT_PUBLIC_SAURON_DEMO_2026_12_03=1` 로 다시 띄운 뒤 브라우저
안에서 물으니 **모멘텀 → DEMO · 수급 → DEMO**.

⇒ 첫 기준선과 첫 그림을 **버렸다**. 이 패스의 모든 수는 **깃발 켜짐**(= 운영과
같은 상태)에서 잰 것이다. §0 표에 이 줄을 더한다:

| 깃발 | `NEXT_PUBLIC_SAURON_DEMO_2026_12_03=1` **export 해서** dev 를 띄운다 |
|---|---|

이것은 §0 의 CORS 와 **같은 종류의 잘못**이다 — 자가 멀쩡해도 **다른 것을**
재고 있으면 그 초록·빨강 전부가 무의미하다. 두 번 같은 자리를 밟았다.

## ★1. D1 의 뿌리 진단이 **틀렸다** — 「높이 구속이 없다」가 거짓

실측:
- 공용 감싸개가 **이미** 구속한다 — `src/app/page.tsx:494`
  `<VStack className="sr-page" height="100vh" overflow="hidden">` →
  `:544` `<VStack … flexGrow={1} minHeight={0}>` 이 섹션 분기 전체를 감싼다.
- 세입자 뿌리도 **이미** `flexGrow={1} minHeight={0}` 이다
  (`MomentumDemoPage:370` · `FlowDemoPage:441` · `MomentumLegacyPage:466` …).
- RV 가 통과하는 까닭은 높이 훅이 아니다 — `RvPage` 도 그 훅을 **안 쓴다**.
  갈리는 것은 **안쪽 스크롤러**다: `overflowY:'auto'` 가 있는 것이
  `MrPage` · `MomentumLegacyPage` · `FlowLegacyPage` **셋**이고, RV 에는 없다.

⇒ 감사 문서의 D-D(「셋의 뿌리는 하나, 높이 구속이 없다」)는 **두 겹으로 틀렸다**:
구속은 있고, 겹친 셋 중 **둘은 운영에 없는 Legacy 화면**이다.
⇒ **D1 의 「한 자리만 고치면 된다」는 없는 수리다.** 깃발 켜짐에서 다시 재서
   남는 것만 고친다. 고칠 자리는 `MrPage`(= MR, D1 이 레이아웃만 푼 그 화면)
   하나일 가능성이 높다 — 깃발 꺼짐 기준선에서도 **평균회귀 −257px 하나만**
   떨어졌고 모멘텀·수급은 통과였다.

## ★2. D6 의 `설명` 섹션은 **`setting` 앞에** 넣어야 한다

가드 **둘**이 순서를 잠근다(내 계획은 하나도 안 적었다):
- `guards/cashbond-rows.test.ts:83-85` — `ids.indexOf('setting') === ids.length-2`
  **그리고** `ids[ids.length-1] === 'lab'`
- `guards/portfolio-canon.test.ts:57-58` — `portfolio < setting` · `lab` 이 마지막

「`SECTIONS` 에 더한다」를 끝에 붙이는 것으로 읽으면 **단언 셋이 깨진다**.

## ★3. D6 의 활자 예산은 **둘**뿐이다

`guards/typography-ratchet.test.ts` 의 `CEILING = 228`, 내가 다시 센 실제 수
**226** ⇒ 여유 **2**. 새 `설명` 화면은 `TextLegal`·`TextLabel2` 같은 shorthand 를
**셋 이상 쓰는 순간 관문이 빨개진다**. ⇒ 새 코드는 `Text font="…"` **전용**.
(`PortfolioPage.tsx` 의 shorthand 기여는 **0** 이라 D5 삭제는 이 자를 안 건드린다.)

## ★4. D7 의 **자 쪽 절반은 이미 되어 있다**

`measure/viewport911.mjs:170` 이 이미 `raw.split(/(\s+)/)` — **공백만**으로
어절을 가른다. 괄호·마침표를 경계로 보지 않는다. 즉 「나왔어요(2026-10-20).」가
걸리는 것은 자가 느슨해서가 아니라 **브라우저가 `(` 앞에서 끊기 때문**이고
(UAX#14, `keep-all` 로도 허용된다), 자는 그것을 **정확히** 결함으로 적고 있다.

⇒ D7 의 「자가 바로 이것을 집행한다」는 **이미 참이다.** 남는 일은 **화면 쪽**이고,
자 쪽에 진짜 구멍은 둘이다 — `:173` 의 `word.length > 40` 면제와 `:185` 의
`slice(0, 20)` 상한(**찾은 것을 조용히 스물에서 자른다** — D7 의 「말줄임으로
내용을 감추지 않는다」를 자 자신이 어기고 있다). 상한을 걷는 것은 **강화**다.

## ★5. D5 의 일감은 단언 67 이 아니라 **it 45 · expect 약 155**

67 은 다섯 파일의 **전체** it 수이고, 그중 `PortfolioPage.tsx` 를 실제로 읽는
것은 **45** 다(`control-fill` 은 8 중 **1**, `portfolio-canon` 은 29 중 **14**).
나머지는 `type.css`·`api.ts`·`paper.py` 등 **딴 파일**을 읽으므로 그대로 산다.
⇒ 다시 집을 찾아 줄 대상이 줄었다. 그리고 지우면 빨개지는 자리는
`screen-inventory` 의 **`stale`** 단언이다(①이 아니다).

## ★6. D4 의 수가 틀렸고 「시각만」도 틀렸다

- `<Segmented` 호출처 **26**(내 계획은 ~20). 그중 하나는 **`PortfolioPage.tsx`**
  라 D5 가 지운다 ⇒ 25.
- `ControlCard` 밖의 날 `<SegmentedTabs` 는 **다섯**(둘이라 적었다) — 셋이
  `src/lab/model/**` 이라 **범위 밖**이다. 남는 것은 `SettingView:160` ·
  `CurvePreview:302` 둘.
- `SEG_LIGHT` 는 **prop 이 아니다** — `React.CSSProperties` 객체라 `style=` 로
  **감싸개 요소**에 얹는다. 즉 25곳에 `<Box>` 를 새로 끼우는 일이고 **DOM 이
  늘어난다**. 「시각만·위험 낮음」은 거짓이고 **D3 의 1920 픽셀 동일성과 직접
  부딪친다**.
- ⚠**어떤 가드도 이 회귀를 안 잡는다**: `active-control-grammar` 는
  `--color-fgPrimary`/`--color-bgPrimaryWash` 만 보고 `SEG_LIGHT` 는
  `--color-bgInverse`/`--color-fgInverse` 를 덮는다(**서로 다른 변수 집합**).
  `contrast.test.ts` 는 정적이라 알약을 합성하지 않는다. ⇒ 눈으로 봐야 한다.
- ⚠`SEG_LIGHT` 는 고른 알약을 `var(--sr-card)` 로 만든다 = **카드 바탕과 같은 색**.
  카드 위에 바로 선 `Segmented` 는 고른 칸이 **배경과 동색**이 된다. 얹기 전에
  `FlowLabWindow`·`BookWindow`·`BacktestWindow` 를 눈으로 본다.

## ★7. D10 의 **정지는 맞고 까닭이 틀렸다**

hex 는 **있다** — `direction.css:414-439` 의 `--sr-term-*` 15개와 `:462-471` 의
`--sr-obj-*` 7개, 합 **22**. 「없다」는 `src/terminal/**` 만 본 좁은 읽기였다.

막는 것은 「라이트 판이 생긴다」도 아니다(CDS 는 `defaultTheme.darkSpectrum` 처럼
**배색에 안 묶인 값**도 내주므로 그 길은 있다). 진짜 막는 것은 둘이다:
- 그 22개는 **[OWNER 2026-08-26] 이 고른 Blueprint 계열 값**이고 `:399-405` 에
  **실측 대비비 다섯**(15.7 / 7.6 / 5.8 / 5.1 / 8.1)이 적혀 있다. CDS 팔레트로
  갈면 22색이 다 바뀌고 그 다섯 기록이 **전부 무효**가 된다.
- `--sr-term-buy`/`--sr-term-sell` 은 `:429-432` 가 「**방향색이 아니다**」라고
  적어 둔 **일부러 셋째 축**이다. 방향 토큰으로 옮기면 그 기록된 결정이 깨진다.

⇒ **D10 정지.** 사용자 눈에 보이는 이득 0, 기록된 결정 둘 파손.

## ★8. D6/F2 — 모멘텀 문장은 **안 잠겨 있다**

`momentum-canon.test.ts:85` 는 `raw()`(주석 **안 걷음**)를 쓰고 대상이
`MomentumLegacyPage.tsx` 다. ⇒ 그 문장은 **주석으로도 통과**하고, 운영 화면
(`MomentumDemoPage`)은 애초에 그 자의 대상이 아니다.
⇒ 패널에 **남겨야 하는 것은 MR 의 넷뿐**이다(`mr-canon` 은 `src()` =
주석 걷음이라 진짜로 렌더돼야 한다).

## ★9. D9 — 다시 센 수는 **146**, 그 중 **126 이 `pm/book`**

⇒ 천장 146 은 **아무것도 안 잠근다**(86%가 이 패스에서 안 고치는 자리다). 게다가
`typography-ratchet` 의 천장 꼴은 **양쪽**이라(`CEILING - total < 20`) D1·D3·D4 가
인라인을 걷어내면 **그것 때문에 빨개진다**.
⇒ 꼴을 바꾼다: `guards/radius-raw-px.test.ts:60` 이 이미 쓰는 **값 허용집합**
(`borderRadius:\s*(\d+)` 꼴로 인라인 숫자를 스캔한다) 을 본뜬다.

## 그 밖에 리뷰어가 집은, 내가 안 적었던 것

- `guards/guard-hygiene.test.ts:88-110` — 새 가드는 `stripComments` 를 **정의하지
  말고** `./_source` 에서 임포트해야 한다. `spacing-scale` 은 그 사용자 목록에
  이름이 박혀 있다.
- `guards/flow-demo.test.tsx:79` · `guards/momentum-flag.test.tsx` — 「깃발 끄면
  오늘의 DOM」을 못박는다 ⇒ **D1 은 Legacy 두 파일 밖에 머문다.**
- `guards/owner-files-not-staged.test.ts:40-44` — `macro_themes_daily.csv` ·
  `sleeve_daily_ledger.json` · `sleeve_execution_daily.csv` 를 **절대 staged 로
  만들지 않는다**(`git add -A` 금지 — 본 체크아웃에 둘이 더티다).
- `guards/contrast.test.ts` — 칠하는 토큰 집합이 `--sr-card`·`--sr-control`·
  `--sr-page` **셋으로 박혀** 있다. 새 면 토큰을 만들면 빨개진다.
- **D3 와 D6 가 부딪친다** — `TopNav.tsx:168` 이 `SECTIONS.map` 이므로 여덟째
  섹션은 **모든 화면의 상단 띠**를 바꾼다 ⇒ D3 의 「1920 픽셀 동일」 증거는
  D6 이 들어온 뒤에는 영영 안 맞는다. **순서를 못박는다: D3 증거를 먼저 찍고
  닫은 뒤에 D6 을 넣는다.**

## 개정된 작업 순서 (이 순서가 증거의 순서다)

1. **기준선 다시** — 깃발 켜짐, `a46c5e6d` 와 머리 둘 다 (`viewport911`+그림)
2. **D8** CLAUDE.md 한 줄 (한 줄, 위험 0)
3. **D2** 활성 `Chip` — 진단 끝났다
4. **D3** 시뮬 컨테이너 + **1920 픽셀 동일 증거를 여기서 찍고 닫는다**
5. **D5** 죽은 파일 삭제 + it 45 재배치/내림
6. **D1** `MrPage` 다시 진단 → 고침
7. **D9** 가드(값 허용집합 꼴)
8. **D7** 화면 쪽 + 자의 20 상한 걷기
9. **D4** 25+2곳 — 눈 확인과 함께
10. **D6** `설명` 섹션(`setting` **앞**) + 본문 · `Text font=` 전용
11. **D10** 정지 — 보고만
