# 맥북 인계문 — 남은 Phase 3 디자인 일. 2026-12-10.

**이 파일만 읽고 일을 집을 수 있게** 적는다. 가지 `mock-mode-2026-12-10`.

## 0. 두 기계 규칙 (먼저)

- 맥북은 **가짜 자료만** 본다(`RATESLAB_MOCK=1`). **수를 절대 주장하지 않는다** —
  화면의 모든 수는 고정 씨앗으로 지어낸 값이다.
- 맥북에서 온 가지는 **데스크 PC 에서 진짜 자료 + 관문 다섯**을 지난 뒤에만
  프로모션한다.
- 화면 오른쪽 위에 **「가짜 자료」** 표식이 안 보이면 **일을 시작하지 마라** —
  백엔드가 가짜 모드가 아니라는 뜻이고, 그러면 그 화면은 빈 껍데기다.

## 1. 띄우는 법

설치는 `README.md` §맥북에서 — 가짜 자료로 디자인 일 하기. 요약하면 창 둘:

```sh
# 창 1 — 가짜 백엔드
RATESLAB_MOCK=1 .venv/bin/python -m uvicorn app.mockapp:app \
  --app-dir backend --host 127.0.0.1 --port 8210

# 창 2 — 프런트 (.env.development.local 을 먼저 만들어야 한다)
pnpm dev -- -p 3100
```

## 2. 관문 — 가짜 모드에서 돌리는 **정확한 명령**

```sh
# 크롬을 디버그 포트로 (따로 창)
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless=new --remote-debugging-port=9234 \
  --user-data-dir=/tmp/rateslab-cdp about:blank

export RATESLAB_MOCK=1
export SAURON_URL=http://localhost:3100
export CDP_PORT=9234

pnpm test                        # 단위·가드
pnpm e2e                         # playwright (SAURON_E2E_URL 도 :3100 로)
node measure/viewport911.mjs     # 1920×911 전수
node measure/measure.mjs         # 폭 셋 × 배색 둘
node measure/probes/helpcount.mjs '/?g=all'        # 카드별 도움 커버리지
node measure/probes/scrollers.mjs '/?g=sim'        # 「정말 넘치는」 스크롤러만
```

⛔`pnpm release:check` 와 `npm run gate` **전체**는 데스크 전용이다. 가짜 모드에서
관문을 돌리면 `release` 가 **`DESK-ONLY`** 로 적히고 **관문 전체가 실패**한다 —
안 돈 것을 초록으로 적으면 맥북에서 「다섯 초록」을 보고 출하하게 되므로 일부러
그렇게 뒀다.

## 3. 남은 일 — 우선순위대로

### ① 도움 단추 **42장** (제일 큰 덩이)

붙은 것 **28장**, 남은 것 **42장**(화면 23 + 떠 있는 창 19). 전수 목록과 카드마다
「무엇을 보여주나」는 `docs/INVENTORY_cards_2026-12-10.md` 에 있다.

붙이는 법은 **한 줄**이다 — 공유 카드머리 셋이 이미 `helpId` 를 받는다:

| 부품 | 자리 | 푸는 카드 |
|---|---|---|
| `src/pm/book/shell.tsx::Panel` | 이미 전부 꽂힘 | — |
| `src/sim/SimulationPage.tsx::Card`·`Collapsible` | 이미 전부 꽂힘 | — |
| `src/pm/trading/panel/SimInputPanel.tsx` | 이미 전부 꽂힘 | — |
| **`src/mr/parts.tsx::Panel`** | `helpId` 받음 | 전략 실험 4 · BSS 통합 장부 3 · 근사 최적화 1 |
| **`src/pm/trading/fmt.tsx::CardHead`** | `helpId` 받음 | 시뮬레이션 결과 2 (모멘텀 4 는 꽂았다) |

손으로 `<CardHelp>` 를 넣어야 하는 자리: `ui/OverviewColumns.tsx:91`(×3) ·
`app/page.tsx:803`·`:840` · `rv/RvPage.tsx:1096`·`:1125`·`:1161` ·
`flow/FlowDemoPage.tsx:493`·`:530`·`:561` · `ui/SettingView.tsx:148`·`:284` ·
`sim/ResultsWindow.tsx:469`·`:560`·`:630`·`:657` · `mr/BookWindow.tsx:750` ·
`terminal/PanelHead.tsx`(슬롯부터 만들어야 한다).

**함정 넷** — 전부 실측으로 밟았다:

1. `cardHelp()` 는 없는 열쇠에 **던진다**(`src/help/cards.ts:587`). 글을 먼저 적고
   `helpId` 를 꽂아라. 거꾸로 하면 카드가 렌더에서 죽는다.
2. 접히는 카드의 도움 단추는 `Pressable` **바깥**이다 — 안에 두면 button 안의
   button 이고 도움을 누를 때 카드가 접힌다.
3. `guards/card-help.test.ts` 가 **해요체·동작동사·개발자 낱말**을 잰다. 금지
   낱말을 **주석에 적어도** 걸린다(`stripComments` 뒤에 훑는다).
4. 붙일 때마다 **`HELP_FLOOR` 를 올려 적어라**(지금 28). 안 올리면 그 가드의 실패
   문구가 거짓이 된다.

다 붙인 **뒤에야** `설명` 탭을 지운다. 지우는 커밋에서 **같이** 해야 하는 것:
`src/ui/nav.ts:75` 와 `measure/surfaces.mjs:85-92`(여덟 줄)를 **함께** 지우고
(`screen-inventory` 가 그 짝을 잰다), `guards/typography-ratchet.test.ts` 의
`CEILING`(228)을 **내려 적는다**(그 검사는 두 쪽이라 `CEILING − total < 20` 이 깨진다).

### ② 배치 결함 다섯 (여섯 중 하나는 고쳤다)

`docs/REVIEW_2026-12-09_glance.md` §3 에 오너의 말 그대로 있다. 고친 것: 시뮬 입력
패널 내부 스크롤(실측 +250px → 0).

| 남은 것 | 진단 |
|---|---|
| 차트 카드가 창 오른쪽을 넘는다 | 미리보기에 `minWidth: 0` 이 없어 `HStack` 을 뚫는다 |
| 차트에 값축이 없다 | 그 차트는 `useLwChart` 를 안 지난다(`CurveChart`·`NumericChart`) — **「없다」가 아니라 「안 보인다」를 먼저 재라** |
| 평균회귀 겹친 스크롤바 | `mr/MrPage.tsx:841` 열이 `:890`·`:1186` 을 또 굴린다 |
| 청산·손절이 바닥 띠 밑으로 | 위와 같은 뿌리 |
| 괴리도 순위 일곱째 줄 잘림 | 25줄 × 60px = 1,500px 을 518px 카드에 — **오너 결정 대기** |

★**Portfolio 「성과」 표가 125px 상자에 159px**(+34px, 마지막 줄 잘림). 고치는
자리는 `src/pm/book/CombinedView.tsx` 의 `rows = [1, 1.14]` 이고, 비를 짐작하지
않도록 `measure/probes/rowfit.mjs` 가 **필요한 높이에서 비를 유도**한다.

⚠**양립 조건**: 검사 둘이 **카드 안 스크롤을 «요구»**한다
(`rv-analysis:374-376` · `mr-book:100`). 그래서 프로브는 「구를 수 있다」가 아니라
**「정말 넘친다」**만 센다. 그 규율을 깨면 두 검사와 오너 기준이 충돌한다.

⚠**잠긴 MR 문장**이 `guards/mr-canon.test.ts:882` 에 있다(`it` 은 875행, **문장의
뒷절**이 882행). 앞머리만 grep 하면 못 보고, 걷으면 빨개진다.

### ③ 한 시각 언어 + 교차 화면 표

`src/pm/book` 은 **계단 위로 올려 뒀다**(계단 밖 17 → 0, 래칫 54 → 52, 그 폴더의
**면제도 걷었다** — 이제 검사 문장이 「인라인 간격은 리포 전체가 계단 값」이다).

남은 것: 공유 요소마다 한 줄 · 비Lab 화면마다 한 열인 **표**를 만들고 칸마다
「이 화면이 쓰는 부품과 토큰」을 적는다. 어긋남 0 이거나, 어긋남마다 까닭을 적는다.
그리고 **TopNav 와 모든 뷰 전환을 밑줄 탭으로**, 패널 안 선택은 **SEG_LIGHT** 로
(오너 메모). 「여기가 어디」를 모둠 화면마다. Portfolio 백테스트 손익에 **기간 줄**.

### ④ 리뷰어 네 물음 — **합격선**

스크린샷만 보는 **새 세션**이 화면마다 판정한다: ①도움 닫고 한눈에 읽히나
②어지럽거나 어긋나거나 잘렸나 ③다른 탭과 한 제품처럼 보이나 ④도움 열고 번역투
없이 첫 사용자가 그것만으로 조작하나. 통과 못 하면 고치고 다시 찍는다.
**아직 한 번도 받은 적이 없다.**

## 4. 가짜 자료의 한계 — 디자인 판정에 영향 있는 것

- 수는 전부 **지어낸 값**이다. **부호·색·정렬**은 봐도 되지만 **어느 수가 맞나**는
  보지 마라.
- 날짜는 2024~2026 에서 무작위라 **차례가 뒤섞일 수 있다** — 시계열 차트의 모양은
  데스크 PC 에서 다시 봐야 한다.
- **긴 라벨 하나**를 일부러 섞었다(줄바꿈·잘림을 보려고). 빈 상태는
  `/api/paper/trace`·`/api/mr/recon`, 묵은 자료는 `/api/momentum/sleeve` 다.
- 픽스처가 없는 끝점은 **501** 이다 — 화면이 오류를 그리면 그건 결함이 아니라
  「픽스처를 더 만들라」는 뜻이고, 응답 몸통에 어느 열쇠가 없는지 적혀 있다.
  만드는 것은 **데스크 PC 에서만** 된다.
