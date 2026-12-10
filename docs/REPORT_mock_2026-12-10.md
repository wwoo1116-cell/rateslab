# 가짜 모드 보고 — 2026-12-10 밤

## 상태 한 줄

**밀었다** — `mock-mode-2026-12-10` 이 `origin` 에 있고 **가지 끝까지 밀려 있다**.
(한 문서가 제 커밋 해시를 제 안에 적을 수 없으므로 해시를 안 박는다 — 재등록
문서의 그 교훈이다. 확인은 `git log --oneline -1 origin/mock-mode-2026-12-10`.)

그 가지에서 `npm test` **151파일 2,624 통과 · 0 실패 · exit 0** · `tsc --noEmit` 통과.
맥북은 이 가지를 바로 받아 쓰면 된다.

## 맥북에서 처음 돌릴 명령 셋

```sh
git clone https://github.com/wwoo1116-cell/rateslab.git && cd rateslab && git checkout mock-mode-2026-12-10
brew install git node@22 pnpm uv && npm install -g @anthropic-ai/claude-code && pnpm install --frozen-lockfile
printf 'NEXT_PUBLIC_API_BASE=http://localhost:8210\nNEXT_PUBLIC_SAURON_DEMO_2026_12_03=1\n' > .env.development.local
```

그다음 창 둘(`README.md` §맥북에서 — 가짜 자료로 디자인 일 하기):

```sh
RATESLAB_MOCK=1 .venv/bin/python -m uvicorn app.mockapp:app --app-dir backend --host 127.0.0.1 --port 8210
pnpm dev -- -p 3100
```

열고 나서 **오른쪽 위에 「가짜 자료」가 보이는지** 먼저 확인한다. 안 보이면
백엔드가 가짜 모드가 아니고, 그 화면은 믿을 것이 없다.

---

## ★맨 앞 — 새 빨강 하나 (Phase 3 디자인 항목이 **아니다**)

`368b5919` 의 관문에서 **`test` 가 빨강**이다. 기준 `efe97b81` 은 `test` 초록이었고
어제 `b914c75a` 에서도 2,603 통과였다. **내 도움단추 배선이 낸 회귀다.**

깨진 것: `momentum-flag` 1 · `portfolio-trading-glyph` 1 · `bpanel-panel` 5 ·
`momentum-demo-lineage` 1 · `flow-demo` 2.

까닭은 **DOM 모양**이다 — 접히는 카드 머리를 `HStack` 으로 한 겹 감싸고 단추를
더했더니, 그 머리를 글자·구조로 찾던 검사들이 못 찾는다. 가드가 옳고 내 변경이
그 계약을 깼다. **가드를 고치지 않는다** — 배선을 가드가 보는 모양에 맞춘다.

가짜 가지에서 **그 위에 하나 더** 있었다: `apiBase.resolve()` 가 던지게 만들자
**시험 파일 22개가 적재 단계에서 죽었다**(`NEXT_PUBLIC_API_BASE` 를 vitest 가 안
준다). `NODE_ENV === "test"` 면 같은 출처(빈 문자열)로 떨어지게 고쳤다 — 시험을
깨뜨리는 가드는 가드가 아니다. 그리고 `guards/production-env` 가 **내 배지를
잡았다**(「`lib/` 밖에서 백엔드 URL 을 조립하지 말라」) — 부름을
`lib/apiBase.fetchIsMock()` 으로 옮겨 **규칙에 맞췄다**. 그 가드는 지금 18 통과.

## 관문 — `368b5919`, 내 서버·내 크롬·내 백엔드

머리가 찍은 것: 프런트 `http://localhost:3100` · 백엔드 `:8210`(asof 2026-12-09) ·
브라우저 `:9234` Chrome/158.0.8127.108.

| 관문 | 판정 | exit | 초 | 기준 `efe97b81` 대비 |
|---|---|---|---|---|
| `test` | **FAIL** | 1 | 40 | ★**새 빨강** — 내 회귀(위 §맨 앞) |
| `release` | **PASS** | 0 | 16 | ★**빨강에서 초록으로** — 오너 결정 6 |
| `viewport911` | FAIL | 1 | 1,326 | 기준에서도 빨강 — 새 빨강 아님 |
| `measure` | FAIL | 1 | 4,907 | 기준에서도 빨강 — 새 빨강 아님 |
| `e2e` | PASS | 0 | 24 | 초록 유지 |

**3/5 빨강 — 출하 금지.** 기준은 2/5 빨강이었다. 바뀐 것 둘: `release` 가 **초록이
되었고**, `test` 가 **새로 빨강**이다.

`viewport911`·`measure` 의 빨강은 **남은 배치 결함**이다(그 다섯은 맥북 일로
넘어갔다). 눈에 띄는 두 줄: `div.sr-recon-scroll +1166px` 가로 구름과 그 안의
겹친 스크롤바 — `창 · 시뮬 결과` 에서 난다.

### 내일 아침 프로모션 줄

★**회귀는 고쳤지만 그 고침이 «가짜 가지에»에 있다.** `honest-2026-12-09` 는
아직 `test` 빨강이다 — 오너가 허락한 push 대상이 가짜 가지 하나뿐이라 그쪽에
옮겨 담지 못했다. 고침은 커밋 `f51651aa` 안의 세 자리다:
`guards/setup.ts`(matchMedia) · `src/lib/apiBase.ts`(test 환경) ·
`src/ui/MockBadge.tsx`(URL 조립을 lib 으로).

그래서 **아침에 할 일의 순서**는 이것이다:

```sh
# 1. 가짜 가지의 고침을 honest 로 가져온다 (셋 다 디자인과 무관한 하네스 수정이다)
cd "C:/Users/infomax/Desktop/Assistant/Project/02_apps/_work/honest-wt"
git checkout honest-2026-12-09
git checkout mock-mode-2026-12-10 -- guards/setup.ts src/lib/apiBase.ts src/ui/MockBadge.tsx
npm test                       # 2,624 통과를 확인한다

# 2. 관문 다섯을 다시 돌려 test 가 초록이고 나머지가 기준과 같은지 본다
export SAURON_URL=http://localhost:3100 CDP_PORT=9234 SAURON_API_PORT=8210
npm run gate
```

⚠`src/ui/MockBadge.tsx` 는 `honest` 에 **없는 파일**이다 — 가져오면 거기도
배지가 생긴다. 진짜 자료에서는 백엔드가 `mock` 을 안 주므로 **배지는 안 선다**
(그 파일 머리의 「모르면 아무 말도 안 한다」 규율). 그래도 가져오고 싶지
않으면 `guards/setup.ts` 와 `src/lib/apiBase.ts` 둘만 가져오면 된다 —
`test` 빨강은 그 둘로 사라진다.

`test` 가 초록이고 `viewport911`·`measure` 가 기준과 **같은 빨강**이면:

```
! git -C "C:/Users/infomax/Desktop/Assistant/Project/02_apps/_work/honest-wt" push origin honest-2026-12-09
```

그다음 Vercel 에서 `honest-2026-12-09` 의 프리뷰를 **직접** 프로모션한다(나는 안
한다 — 하드라인). 프리뷰는
<https://rateslab-np4d1auh4-wwoo1116-6173s-projects.vercel.app> (커밋 `43b88c29`,
`target preview`). ⚠그 뒤 커밋(`78b95a21`·`368b5919`)은 **아직 안 밀렸다** —
`honest-2026-12-09` 는 밀어야 프리뷰가 그 커밋으로 올라간다.

---

## 가짜 모드 — 항목별 증거

### (a) 스위치 하나 · DB 도 사내 주소도 안 건드린다 — **됨**

`RATESLAB_MOCK=1` → `serve.ps1` 이 `app.mockapp:app` 을 띄운다. 그 앱은
`app.main`·`app.mysqldb`·`app.dataset`·`bigfoot` 을 **한 줄도 import 하지 않는다.**
`app/main.py` 는 **가져오는 순간** 모듈 수준에서 SQL 을 읽으므로 미들웨어로는 이미
늦다 — 그래서 **다른 앱**이고, 「연결을 안 연다」가 약속이 아니라 **구조**다.

```
$ RATESLAB_MOCK=1 python backend/scripts/mock_nonet.py --selftest
들어온 진짜 자료층 모듈: 없음 — 연결을 열 코드가 이 프로세스에 없습니다
픽스처 끝점 32개
자가점검 통과 — 바깥 연결이 막혔어요: 이름풀이도 막았어요: 'example.com'
exit 0
```

★**기계 방화벽을 안 썼다.** 이 PC 에 남의 세션 서버가 넷 돈다(:3380·:3900·:8200·
:8380) — 규칙을 넣으면 그들을 끊고, 그건 하드라인 위반이다. 프로세스 안에서
`connect`·`getaddrinfo` 를 감싸면 **이 프로세스만** 막히고 증거는 더 세다:
규칙이 아니라 **코드가** 거절하므로 우회할 길이 없다.

살려서: `/api/health`·`/api/pfbook/meta`·`/api/mr/plan` → 200 + `X-Rateslab-Mock: 1` ·
`/api/nope` → **501**(없는 열쇠 이름을 적는다) · `/version` → `{"mock": true}`.

### (b) 픽스처 — **베낌 0**, 다만 자를 세 번 고쳤다

두 걸음: `--learn` 이 **꼴만** 적고(값 없음), `--gen` 이 고정 씨앗(20261210)으로
값을 짓는다. 진짜 응답을 다시 읽지 않는다.

★**단순 동치 비교는 틀린 자였다** — 그 셈을 그대로 남긴다:

| 자 | 수 | 읽는 법 |
|---|---|---|
| 단순 동치 | 86,242 | **우연** — 전부 `6.0`·`3.0` 꼴 |
| 같은 자리 동치(아무 값) | 14,444 | **우연** — `null`·참거짓·0 이 같은 자리에서 맞는다 |
| 특징적 값 겹침(아무 자리) | 37,299 | **우연** — 같은 범위 금리라 소수가 맞는다 |
| 같은 자리 ∧ 특징적 | 10 | 2,000~3,400칸 날짜배열의 생일문제 |
| **연속 길이** | **1** | ★**판정: 베낌 0** |

소수를 넷 → **여섯** 자리로 올려 우연을 없앴고, 마지막 자는 **연속 길이**다 —
배열을 베끼면 같은자리 일치가 연달아 나고 우연은 흩어진다. `--scan` exit 0.

남긴 것은 **규약뿐**이고 목록이 글자로 있다(`TOKENS`): 방향(`receive`·`pay`) ·
슬리브(`rv`·`mr`·`momentum`) · 버킷(`carry`·`rolldown`) · 변형(`A@1.0`) ·
배색(`light`·`dark`) · **테너**(`3M`·`1Y`·`10Y`).

★**테너를 남긴 까닭**: 커브의 **축 이름**이고 `forwards.grid[tenor]` 처럼
**끝점을 가로질러 열쇠로** 쓰인다. 지어내자 Main 이 죽었다
(`Cannot read properties of undefined (reading 'find')` — `src/table/rows.ts:294`).
벤더명·종목명·포지션이 아니다.
그리고 식별자에는 **한결같은 가명**(`ID001`…)을 준다 — 같은 진짜는 늘 같은 가짜라
끝점 사이 이음이 살고 진짜 글자는 한 자도 안 남는다.

경계 사례: 빈 배열(`/api/paper/trace`·`/api/mr/recon`) · 묵은 날짜
(`/api/momentum/sleeve`) · 긴 라벨 하나 · 줄 수 1.4배.

### 화면이 스스로 가짜라고 적는다 — **됨**

`src/ui/MockBadge.tsx` 를 **크롬에 한 번** 달았다 → 모든 화면이 저절로 표식을 진다.
실측(1920×911, 가짜 백엔드 :8299):

| 화면 | 배지 | 카드 | 오류 |
|---|---|---|---|
| `/?g=all` | 1 | 3 | 없음 |
| `/?g=sim` | 1 | 8 | 없음 |
| `/?g=strategy&s=mean-reversion` | 1 | 3 | 없음 |
| `/?g=strategy&s=credit-rv` | 1 | 2 | 없음 |
| `/?g=setting` | 1 | 2 | 없음 |
| `/?g=portfolio` | 1 | **0** | 없음 — 빈 상태 |
| `/?g=strategy&s=momentum` | 1 | **0** | 없음 — 빈 상태 |
| `/?g=strategy&s=flow` | 1 | **0** | 없음 — 빈 상태 |

### (c) 가짜 모드 관문 — **부분**

`release` 는 가짜 모드에서 **`DESK-ONLY`** 로 적히고 **관문 전체를 실패시킨다**:

```
DESK-ONLY release  검사 버튼  exit=-2  0s  — 가짜 모드에서는 못 돕니다(진짜 수 대사)
관문 1/1 가 초록이 아닙니다 — 출하 금지. (가짜 모드예요 — 출하 판정은 데스크 PC 에서만)
```

★**조용히 통과시키지 않는다** — 안 돈 것을 초록으로 적으면 맥북에서 「다섯 초록」을
보고 출하한다.

### (d) Mac 설정 — **됨** · (e) 인계문 — **됨** · (f) 두 기계 규칙 — **됨**

`README.md` §맥북에서 / `docs/HANDOFF_mac_2026-12-10.md` +
`docs/INVENTORY_cards_2026-12-10.md` / `CLAUDE.md` 9번(60줄 유지).

### (g) dev 가 남의 백엔드를 읽지 못하게 — **됨**

`DEV_FALLBACK_API_BASE` 를 **없앴다**. `next dev` 는 주소가 없으면 멈추고,
vitest 는 같은 출처로 떨어진다(위 §맨 앞).

### (h) 비밀 위생 — **이력 재작성 필요 없음**

| 본 것 | 결과 |
|---|---|
| 추적 파일에 **값이 박힌 자격** | **0건** |
| 이력에 자격 값이 추가된 줄 | **0건** |
| `.pem`·`.key`·`id_rsa` 류 파일 | **0건** |
| `.gitignore` | `.env`·`.cache`·`krwswapdata`·`paper_book` 전부 막음 |

⇒ **이력을 다시 쓸 까닭이 없다.**

그런데 **내부 주소는 추적 파일에 있다**(비밀은 아니지만 사내 지형이다):

| 꼴 | 추적 파일 수 | 대표 자리 |
|---|---|---|
| `miraebond` · `kro.kr` · `:4004` | 5 · 4 · 4 | `backend/app/mysqldb.py` · `BACKEND.md` · `DATA.md` · `backend/refresh.ps1` |
| `.ts.net` · `tailc…` (Funnel) | 15 · 13 | `README.md` · `.env.production` · `src/lib/apiBase.ts` · `HANDOFF-*.md` · `docs/*` |
| `10.x.x.x` | 1 | `guards/production-env.test.ts` |

**오너 결정**: 이 리포가 공개로 갈 일이 있나. 공개할 거라면 그 주소들을 env 로
빼는 별도 작업이 필요하다(이력 재작성은 **아니고**, 지금 파일만 고치면 된다 —
값이 아니라 **주소**라 과거를 지울 가치가 낮다). 지금은 **아무것도 안 건드렸다.**

---

## ★★오너 결정이 필요한 것 — **진짜 자료가 이미 리포에 커밋돼 있다**

(h) 를 자격·주소만 보고 끝냈다가 늦게 깨달았다. **시장 자료 자체**가 추적되고
있고, 이미 GitHub 에 올라가 있다(내 작업 전부터):

| 파일 | 크기 | 무엇인가 |
|---|---|---|
| `src/data/portfolio-backtest.json` | 714 KB | **진짜 북 손익·낙폭·Calmar**, 창 2023-11-13~2026-12-08 |
| `src/momentum/history.json` | 730 KB | **등록 슬리브의 집행 원장**(날짜·테너·DV01·체결금리) |
| `backend/output/pfbook.json` | 745 KB | **진짜 결합 북** KPI 전부 |
| `src/data/portfolio-sim.json` | 50 KB | 시뮬 시나리오 |
| `src/lab/scenario/basis.json` | 77 KB | 시나리오 기저 |

이것이 **두 가지**를 뜻한다:

1. **이미 밖에 있다.** 공개 리포가 아니라면 피해는 없지만, 「자료는 이 기계를 안
   떠난다」는 오늘의 목표와는 이미 어긋나 있다. 내 push 들도 이 파일을 함께
   올렸다 — 새로 만든 것은 아니고 **있던 것을 그대로** 밀었다.
2. **맥북의 Portfolio·모멘텀은 가짜 모드에서도 진짜 수를 그린다.** 그 화면들은
   API 가 아니라 **빌드 시각에 박히는 이 JSON** 을 읽는다(`src/pm/trading/data.ts`
   · `src/momentum/demoData.ts` · `src/pm/trading/panel/api.ts` ·
   `SimInputPanel.tsx` — 넷뿐이다).

### 왜 오늘 밤에 안 고쳤나

고치는 길은 「가짜 쌍둥이 JSON 을 만들고 빌드 깃발로 고르기」인데, 그러면
**빌드 깃발과 백엔드 스위치가 서로 다를 수 있다.** 어긋나는 쪽이 하필
「백엔드는 가짜인데 빌드 자료는 진짜」면 화면이 **진짜 수를 가짜 표식과 함께**
그린다 — 이 세션에서 제일 비싸게 배운 꼴(남의 백엔드를 내 결과라 적는 것)의
재판이다. 반쯤 지은 자료 선택기는 **거짓말하는 화면**을 만들므로 손대지 않았다.

### 제안 (오너 결정)

- **지금 당장 맥북 일에는 지장이 없다**: Main·Simulation·평균회귀·Credit RV·
  Setting 다섯 화면이 가짜 자료로 뜨고, 그 다섯이 남은 도움단추 42장 가운데
  **아홉 장**을 들고 있다. 거기서 시작하면 된다.
- **Portfolio·모멘텀까지 가짜로** 하려면: ①같은 생성기로 그 다섯 JSON 의 가짜
  쌍둥이를 만들고 ②`NEXT_PUBLIC_RATESLAB_MOCK` 로 고르고 ③**배지가 둘의 불일치를
  말하게** 한다(「백엔드는 가짜, 빌드 자료는 진짜」를 글자로). ③ 없이 ①②만 하면
  안 된다.
- **리포에서 진짜 자료를 빼려면** 이력 재작성이 필요하다(자격과 달리 **값**이라
  과거에도 의미가 있다). 그건 오너 결정이고 나는 **아무것도 안 건드렸다.**

## 남은 것

1. ★**`test` 회귀 고치기** — 도움단추 배선이 깬 가드 열(위 §맨 앞). 가드가 옳다.
2. **픽스처 세 화면** — Portfolio · 모멘텀 · 수급이 **빈 상태**로 뜬다. 실패한
   `/api/` 요청은 **없다**(픽스처는 다 있다) — 지어낸 값이 그 화면들의 «내용 조건»을
   못 맞춘다(예: `trades.length === 0` 이면 패널을 아예 안 그린다). 조건을 찾아
   픽스처를 맞추는 일이 남았다. **오너 기준 (b) 의 「모든 카드」는 아직 아니다.**
3. 질의문·길매개변수 끝점(`/api/series/{id}` 등 12개)과 POST 13개는 아직 꼴을
   안 배웠다 — `--learn` 이 매개변수 있는 길을 건너뛴다.
4. Phase 3 디자인 일 전부 — `docs/HANDOFF_mac_2026-12-10.md`.
