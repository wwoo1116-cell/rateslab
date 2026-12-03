# 생산 전환 체크리스트 — Portfolio Trading + Momentum/Flow (2026-12-03)

**아직 실행하지 않았다.** 오너가 "go" 라고 하면 이 순서대로 누른다.
**한 번에 한 번만 낸다** — 중간 릴리스는 없다(2026-12-03 오너 결정). 전부 검증된
뒤에 `release-2026-12-03` 을 만들고, 그 가지에서만 배포한다.

작업 가지 `demo-speed-portfolio-2026-12-03`(**계속 움직인다**) · 배포 가지는
`release-2026-12-03`(아래 ①-a 에서 만든다).

★**지금 생산은 `ce4ce70`(main, 2026-10-22)** 이다 [오너가 대시보드에서 확인,
 2026-12-03]. 이 문서가 예전에 「기점 = 배포 중인 master `cca9c823`」이라
 적었던 것은 **틀렸다** — `cca9c823` 는 어느 원격에도 올라간 적이 없다.
 ⇒ 이번 릴리스는 **6주치(`ce4ce70..release`, 커밋 42개)를 한 번에** 내보낸다.
 무엇이 바뀌는지는 §3.5.

---

## 0. 깃발 하나가 전부를 켠다

**`SAURON_DEMO_2026_12_03`** (백엔드) / **`NEXT_PUBLIC_SAURON_DEMO_2026_12_03`**
(프런트, **빌드 시각에 글자로 박힌다**).

| | 깃발 ON | 깃발 OFF (= 오늘의 생산) |
|---|---|---|
백테스트 응답 | 대사를 미루고 **캐시** 사용 | 대사를 같이 실어 보냄 |
Portfolio 탭 | **Portfolio Trading** (백테스트 \| 시뮬레이션) | **페이퍼 북** |
Strategy → Momentum | **새 판** | 오늘 그대로 |
Strategy → Flow | **새 판** | 오늘 그대로 |
`lines[].rate_parallel`·`rate_slope` | 첫 응답 `null`, 대사 응답이 채움 | 첫 응답에 실려 옴 |

⚠**프로세스가 둘이라 변수도 둘이다.** 백엔드는 이 PC(:8200), 프런트는 **Vercel**.
⚠**개발 서버를 한 폴더에서 둘 띄우지 마라** — `.next` 를 공유해 깃발이 섞인다
 (2026-12-03 실측: 깃발 끈 :3251 이 깃발 켠 :3250 의 빌드를 덮었다).

---

## 1. Vercel — 확인된 사실과 절차

프로젝트 **rateslab** (`prj_QP3t3p8hkUKuRVKGMQEM0Rfg9lI8` ·
`vercel.json`: framework `nextjs` · region `icn1`). 원격은 `origin` =
`github.com/wwoo1116-cell/rateslab`. GitHub Actions 는 **없다**.

| 항목 | 값 (오너가 대시보드에서 확인, 2026-12-03) |
|---|---|
Production Branch | **`main`** (rateslab.vercel.app + 도메인 2개) |
Preview | **그 밖의 모든 git 가지**, 푸시하면 자동 배포 |
Deploy hook | **없음** |

### 절대 하지 않는 것

1. **`main` 에 푸시하지 않는다.**
2. **`demo-speed-portfolio-2026-12-03` 를 푸시하지 않는다** — 계속 움직이는
   가지라서, 푸시하는 순간 **검증 안 된 Preview** 가 하나 생긴다.

### 「Promote to Production」 의 실제 동작 — ★다시 빌드한다

Vercel 문서(`/docs/deployments/promoting-a-deployment`, 2026-06-26)가 못박는다:

> **Promote preview to production**: … promote a preview deployment to
> production **through a complete rebuild**
>
> 「If you have different Environment Variables set for preview and production
> deployments then the variables used will change from preview to those you
> have linked to the production environment. You **cannot use your preview
> environment variables in a production deployment**」

⇒ **오너가 눌러 본 Preview 그 빌드가 그대로 생산에 가는 것이 아니다.** 승격은
**새 빌드**이고 그 빌드는 **Production 환경변수**로 다시 구워진다.
`NEXT_PUBLIC_*` 은 빌드 시각에 박히므로, **Preview 와 Production 양쪽에 같은
값이 들어 있지 않으면 승격한 화면이 Preview 와 달라진다.**

그래서 ②의 환경변수 표를 **b 단계 전에** 양쪽 다 채운다. 승격 뒤 스모크를
다시 도는 것(단계 c)도 이 때문이다 — 다른 빌드라서 Preview 의 초록이 생산의
초록을 보증하지 않는다.

### 환경변수 — **리포가 들고 간다** [OWNER 2026-12-03]

대시보드에 변수를 만들지 않는다. 값 둘이 **`.env.production` 에 커밋돼 있다**:

| 변수 | 값 | 어디서 왔나 |
|---|---|---|
`NEXT_PUBLIC_SAURON_DEMO_2026_12_03` | `1` | 오너 결정 |
`NEXT_PUBLIC_API_BASE` | `https://e110430.tailc7b701.ts.net/v2` | **지금 생산 번들에서 읽어 왔다**(아래) |

**주소의 출처** — 지어낸 값이 아니다. 리포에 값이 없고(`.env.example` 은 키만
담는다) `vercel env ls` 는 CLI 토큰이 없어 못 읽었으므로,
`https://rateslab.vercel.app` 의 `_next/static/chunks/*.js` 에 **인라인된 문자열**을
집었다. `NEXT_PUBLIC_` 이라 빌드 시각에 번들로 구워지므로 이미 공개된 값이다.

**왜 Preview 에도 적는가**: 대시보드 변수가 **Production 스코프 전용**이면
Preview 빌드에는 값이 없고, `src/lib/apiBase.ts` 가 프로덕션 빌드에서 **일부러
던진다**(「조용한 잘못보다 시끄러운 실패가 낫다」) ⇒ Preview 빌드가 통째로 죽는다.

★**깃발을 끄는 길이 바뀌었다.** 대시보드 토글이 아니라 둘 중 하나다:
 ① `ce4ce70` 생산 배포로 **Instant Rollback**(그 커밋에는 이 파일이 없다) ·
 ② 이 파일을 되돌리는 **커밋**. 둘 다 git 에 남는다 — 그것이 이 선택의 요점이다.

⚠**대시보드에 같은 이름의 변수가 있으면 그쪽이 이긴다**(플랫폼이 넣는
 `process.env` 가 `.env.production` 보다 우선). 그래서 깃발이 켜졌는지는 믿지 말고
 Preview 에서 **눈으로** 본다 — Portfolio 탭이 「Portfolio Trading」이면 켜진 것.

⚠**운영 의존 하나**: 이 주소는 **Tailscale Funnel** 이다. Funnel 주소가 바뀌면
 프런트가 백엔드를 못 찾고, 고치는 길이 **커밋**이 된다(대시보드 수정이 아니라).
 Funnel 을 다시 세울 일이 있으면 이 파일을 같이 고쳐야 한다.

★`NEXT_PUBLIC_SCALE_ROWS` 는 `/scale` 전용이라 이 릴리스와 무관하다. 안 건드린다.
(코드에서 읽는 `NEXT_PUBLIC_*` 는 이 셋이 전부다 — 전수 확인 2026-12-03.)
내용은 `guards/production-env.test.ts` 가 잰다(키 둘 필수 · 개발 출처 금지).

### 절차

**a.** 전부 검증된 뒤, 검증한 커밋에서 가지를 만든다.

```powershell
git branch release-2026-12-03 <검증한 커밋>
git push origin release-2026-12-03      # ← 이 가지 하나만 푸시한다
```

**b.** Vercel 이 **Preview** 를 하나 굽는다. 오너가 그 Preview URL 을 열고
   아래 ④ 스모크 목록을 눌러 본다. (그 전에 위 환경변수 표가 **양쪽 다** 채워져
   있어야 한다.)

**c.** 오너의 "go" 에:
   1. **먼저 백엔드**(아래 ②) — :8200 을 깃발 켜서 다시 띄우고 프리웜.
   2. 그 다음 오너가 그 Preview 배포에서 **Promote to Production** 을 누른다
      (= 새 빌드 · Production 환경변수).
   3. 세션이 **생산 주소로** 스모크를 다시 돌고 보고한다.

★순서가 이것인 까닭: 프런트가 먼저 켜지면 깃발 켠 화면이 깃발 안 켠 백엔드에
 대고 둘째 요청을 보내 **서랍이 빈 채로** 선다(`src/lib/demoFlag.ts` 머리의 그 표).

---

## 2. 백엔드 (:8200) — 다운타임 **약 15~20초**

```powershell
# 1. 지금 PID 확인 (2026-12-03 16:38 기준 32476)
(Get-NetTCPConnection -LocalPort 8200 -State Listen).OwningProcess

# 2. 세운다 (serve.ps1 은 포트가 열려 있으면 "already serving" 하고 빠진다)
Stop-Process -Id <PID> -Force

# 3. 깃발을 켜고 다시 띄운다 (-Local 없이 = 공개 서비스용)
$env:SAURON_DEMO_2026_12_03 = "1"
cd C:\Users\infomax\Desktop\Assistant\Project\02_apps\sauron-v2
.\backend\serve.ps1
```

`serve.ps1` 은 **한 글자도 안 고쳤다** — 환경변수를 자식이 상속한다.
★`SauronV2Backend` 예약 작업은 **Disabled** 다 — :8200 은 손으로 떠 있고
 재부팅하면 안 뜬다. 이 전환이 그 사실을 바꾸지 않는다.

## 3. 프리웜 — 발표에서 누를 북

```powershell
.\backend\prewarm.ps1            # :8200
```

`prewarm.ps1` 의 `$books` 가 정본이다(3Y 단일 · 10Y 단일 · 3s10s 두 다리).
★**다른 북을 누를 거면 `$books` 에 먼저 넣고 다시 돌려라.** 안 넣은 북은 첫
 클릭에서 450~620ms 가 걸린다(프리웜한 북은 8ms).

## 3.5 이번 릴리스가 **실제로 바꾸는 것** — `ce4ce70..release`

★**생산은 `ce4ce70`(2026-10-22) 이다.** 그러니 이 릴리스는 「오늘 밤에 한 일」이
아니라 **6주치 전부**를 한 번에 내보낸다. 커밋 **42개** · 파일 **142개**
(프런트 소스는 **29개** — 나머지는 자료 JSON 과 문서).

`package.json` 은 `measure` 스크립트 한 줄만 늘었다 — **의존성 변경 0**.
라우트는 `src/app/page.tsx` 하나만 바뀌었다(탭 추가·삭제 없음).

| 탭 | 바뀐 파일 | 사람 눈에 보이는 변화 |
|---|---|---|
**Main** | (공용만) `table/tint.ts` · `table/rowHeight.ts` · `theme/type.css` | 방향색이 **정본 하나**로 통일되며 **픽셀이 바뀐다**(`425ae2b6`) · 눌리는 과녁 24px (WCAG 2.2 §2.5.8, `eb60d723`) |
**Backtest** | `backtest/BacktestWindow.tsx` · `LinkedCharts.tsx` · **새** `legRows.ts` · `lib/api.ts` · **새** `lib/reconTotals.ts` · `ui/window/ReconStack.tsx` | 줄별·다리별 분해 + 낙폭 (`2ff692bd`) · expand 가 다리 DV01 을 싣는다 (`e18a0617`) · **Part A**: 대사를 미루고 캐시 (`0c5c59f0`) — 깃발 ON 에서만 |
**Simulation** | **프런트 변경 없음** | 화면은 그대로. **다만 수가 움직일 수 있다** — 아래 ⚠ |
**Strategy** | `mr/BookWindow.tsx` · `mr/OptimizePane.tsx` · `mr/StrategyWindow.tsx` · **새** `mr/reconBlocks.ts` · `flow/FlowPage.tsx` | MR 창들의 대사 블록 · 커브·플라이 열둘을 **엔진 실가격**으로 (`884e12b8`) · (+깃발 ON 이면 **Flow 새 판**) |
**Portfolio** | `app/page.tsx` · `pm/TraceWindow.tsx` · **새** `pm/trading/*` 7파일 + 자료 JSON 둘 | 깃발 ON = **Portfolio Trading**, OFF = 페이퍼 북 그대로 |
**Setting** | 변경 없음 | — |
**Lab** | `lab/IssuancePage.tsx` · **새** `lab/issuance/totals.ts` | 발행 합계 산술이 화면 밖으로 |

### `3c2c0b8b`(보간 통일)은 **이미 백엔드에 살아 있다** — 확인했다

`3c2c0b8b` 가 계산 모듈의 보간을 **KRX 청산 기준**(`df_linear_rate`)으로
통일했고, `app/forwards.py`·`app/dv01.py`·`app/instruments.py` 셋이 그때
옮겨졌다. CLAUDE.md 가 못박듯 **레벨은 0.08bp 안으로 같아 가격 점검을
통과하지만 노드 «사이»가 갈린다** — 롤·세타·포워드가 그 사이를 읽는다
(실측 최대 2배).

**이번 릴리스가 그것을 가져오는 것이 아니다.** 실측(2026-12-03):

| 잰 것 | 값 |
|---|---|
`3c2c0b8b` 커밋 시각 | 2026-10-28 13:44 |
세 파일의 디스크 mtime | `forwards.py`·`dv01.py` 2026-10-28 13:42 · `instruments.py` 2026-11-24 |
세 파일의 `df_linear_rate` 호출 | 7 · 5 · 5 건 (옛 `df(` 는 `forwards.py` 의 4건뿐) |
:8200 프로세스(PID 32476) 기동 | **2026-12-03 08:30:26** |

⇒ 백엔드는 **2026-10-28 이래** 이 보간으로 돌고 있고, 지금 떠 있는 프로세스도
 오늘 아침 그 코드를 읽어 떴다. 생산 프런트(`ce4ce70`)는 그보다 **앞선** 커밋이지만
 수를 내는 것은 백엔드이므로, 트레이더들이 보는 롤·포워드는 **이미 5주째**
 KRX 기준이다. ⇒ 전후 비교표는 **필요 없다**. 다만 스모크 4-A 의
 Simulation·Lab 롤/포워드 눈검사는 **그대로 둔다** — 백엔드를 재기동하는
 단계(②)가 있으므로 「그 재기동이 무엇을 바꾸지 않았는지」를 보는 자리다.

## 4. 스모크 — Preview 에서 한 번, 승격 뒤 생산에서 한 번

★**앱 전체를 돈다.** 이번 릴리스가 6주치라 Portfolio 만 보는 것으로는 부족하다.

### 4-A. 전 탭 통과 (먼저)

| # | 무엇 | 합격선 |
|---|---|---|
0a | **환경변수 확인** — 페이지에서 직접 | 콘솔에 `process.env.NEXT_PUBLIC_SAURON_DEMO_2026_12_03` 대신, 화면이 **Portfolio Trading** 을 세우면 깃발 ON 이 참이다. API 주소는 개발자도구 Network 에서 요청 호스트가 **생산 백엔드**인지 본다. Preview 와 생산 **양쪽에서** 같은 답이어야 한다 |
0b | 모든 nav 탭 7개 (Main·Backtest·Simulation·Strategy·Portfolio·Setting·Lab) | 전부 뜬다 · **콘솔 에러 0** · 「불러오지 못했어요」·`NaN`·`undefined` 없음 |
0c | 각 탭의 하위 탭·구간 손잡이 | 눌리고 수가 바뀐다 |
0d | Main 표 | 실제 수 (0/빈칸 아님) · 방향색 |
0e | Simulation 탭 (프런트 무변) | 케이스 넷이 돌고 **롤·포워드 수가 말이 된다**(보간 통일의 영향 구간) |
0f | Lab → 발행 · 실시간 IRS | 합계가 서고, `/api/paper/live` 의존 화면이 뜬다 |

### 4-B. 이번 릴리스의 새것

| # | 무엇 | 합격선 |
|---|---|---|
1 | `prewarm.ps1` 출력 | 세 북 전부 「다시」 **10ms 안쪽** · 끝줄 ✓ |
2 | 3Y 단일 백테스트 | **300ms 안쪽** (프리웜 후) |
3 | 10Y 단일 백테스트 | **300ms 안쪽** |
4 | 3s10s 두 다리 | **300ms 안쪽** |
5 | 응답에 `reconDeferred: true` | 있어야 함 |
6 | Backtest → **일별 대사** 서랍 | 표가 **찬다**(「굽고 있어요」 뒤) |
7 | Portfolio 탭 | **Portfolio Trading** (페이퍼 북 **안 보임**) |
8 | Portfolio → 백테스트, 비용 0.5x/1.0x/2.0x × A/C | 수가 바뀐다 · 폭포 막대 합 = 합계 · 낙폭 **음수** |
9 | Portfolio → 시뮬레이션, 케이스 전부 | 실제 수 · 「가장 깊은 낙폭」이 **가장 음수인** 케이스 |
10 | 시뮬 손잡이 전부 (결합 방식 · 드로다운 스톱 끔/켬 · 시나리오) | 수가 바뀐다 · 스톱 발동일이 뜬다 |
11 | 시뮬 **B 패널** → 「시뮬레이션 실행」 | 진행 표시 뒤 결과 · 프리셋은 즉시 |
12 | Strategy → **Momentum** 새 판 | 한 화면 · 차트 셋 · 툴팁 |
13 | Strategy → **Flow** 새 판 | 한 화면 · 행렬 백분위 색 · 칸 클릭이 아래 그림을 바꾼다 |
14 | **Lab → 실시간 IRS** | 여전히 뜬다 (`/api/paper/live` 의존 — 안 건드림) |
15 | 창 스크롤 | 1920×911 에서 **없음** (13개 화면 전부) |

⚠**2~4번은 프리웜 뒤의 수다.** 처음 보는 북은 450~620ms 이고, 평가 산술을
 못 건드리므로(지시) 그 수는 못 내린다.

## 5. 되돌리기

### 프런트 (Vercel) — Instant Rollback, 빌드 없음

대시보드 → Deployments → **직전 생산 배포** → **Instant Rollback**.
문서가 못박는 성질 둘:
- 「assigning your domains to an existing deployment, rather than doing a
  complete rebuild」 ⇒ **즉시**다.
- 「because it does not do a complete rebuild, items such as **environment
  variables will not be rebuilt**」 ⇒ 그 배포가 구워질 때의 변수 그대로 돌아온다.
  깃발을 지울 필요가 없다(지워도 그 배포에는 영향이 없다).

★**승격한 배포는 다시 승격 못 한다** — 「If a deployment has already been
 promoted in the past, you can't promote it again」. 다시 올리려면 rollback 을 쓴다.
★승격·롤백은 **프로젝트당 한 번에 하나**만 돈다(3분 넘으면 stale 처리).

### 백엔드 (:8200) — 한 줄

```powershell
Remove-Item Env:\SAURON_DEMO_2026_12_03; Stop-Process -Id (Get-NetTCPConnection -LocalPort 8200 -State Listen).OwningProcess -Force; .\backend\serve.ps1
```

### ★되돌릴 자리 = `ce4ce70` 배포 — **리허설로 확인했다**

생산은 `ce4ce70`(main, 2026-10-22, rateslab.vercel.app)이다. 그 배포는 이미
생산 트래픽을 받았으므로 **Instant Rollback 대상이 맞다** — 즉시 돌아간다.

되돌리기가 **정말 되는지**를 2026-12-03 에 리허설로 재 봤다. `ce4ce70` 을
워크트리로 꺼내 :3252 에 띄우고, **오늘의 백엔드를 깃발 끈 채** :8250 에
띄워 맞댔다(= 롤백 직후의 상태 그대로). 결과:

| 잰 것 | 결과 |
|---|---|
nav 탭 7개 전부 | **뜬다** · 콘솔 에러 **0** · 「불러오지 못했어요」/`NaN` **없음** |
Main·Backtest·Strategy | 실제 수가 찬다(247·193·407개 수치) |
Portfolio (= 페이퍼 북) | **완전히 찬다** — 장부 개설 2026-09-22 · 5다리·청산 4 · 손익 −1억 1,240만원 |
응답 모양 (깃발 OFF) | `recon` **있음** · `reconDeferred` **없음** = 옛 모양 그대로 |
`ce4ce70` 의 의존 | `rate_parallel`·`rate_slope`·`reconDeferred` 를 **한 군데도 안 읽는다**(전수 grep) |

⇒ **Part A 가 옮긴 칸들은 `ce4ce70` 과 무관하다.** 그 커밋보다 나중에 생긴
 칸이라 옛 프런트가 집지 않고, 깃발을 끄면 서버도 옛 모양으로 돌려준다.
 되돌리기에 걸리는 것이 **없다**.

⚠한 가지 기록: Portfolio(페이퍼 북)가 다 차는 데 **약 13초** 걸린다 —
 `/api/paper/live` 하나가 8.6초다. 이것은 **지금 생산의 행동 그대로**이고
 이번 릴리스가 만든 것이 아니다.

### `41a8a01f` 는 **로컬 안전판**일 뿐이다

`41a8a01f` 는 어느 원격에도 없다(확인 2026-12-03). Vercel 롤백 경로가 아니고,
원격 폴백으로 쓸 계획도 **접었다** [오너 2026-12-03]. 발표를 이 PC 에서
로컬로 돌려야 할 때의 안전판으로만 남긴다 — 절대 고치거나 다시 쓰지 않는다.

### CORS — 프리뷰 주소는 **이미 통과한다**

프리뷰는 커밋마다 주소가 바뀌는데 `backend/app/cors.py` 가 그걸 정규식으로
받는다: `\Ahttps://rateslab(-[a-z0-9-]+)?\.vercel\.app\Z`. 실제로 재 봤다 —

```
ALLOW  https://rateslab.vercel.app
ALLOW  https://rateslab-git-release-2026-12-03-wwoo1116.vercel.app
ALLOW  https://rateslab-abc123xyz-wwoo1116s-projects.vercel.app
DENY   http://rateslab.vercel.app            (평문)
DENY   https://rateslab.vercel.app.evil.com  (뒤에 붙인 도메인)
DENY   https://evil-rateslab.vercel.app      (앞에 붙인 라벨)
```

⇒ 프리뷰 스모크를 위해 백엔드를 건드릴 일이 **없다**. (`SAURON_ALLOWED_ORIGINS`
 는 더하는 변수이지 대체하는 변수가 아니다 — 건드리지 않는다.)

---

## 7. **"go" 가 떨어지면 누를 것** — 미리 적어 둔 블록 셋

★**(a) 는 오너가 "go" 라고 하기 전에 돌리지 않는다.** (b) 의 스크립트는
 **읽기 전용**이라(전부 GET · 백테스트도 질의) 언제 돌려도 안전하다.

### (a) 백엔드 전환 — :8200 · 다운타임 약 15~20초

```powershell
cd C:\Users\infomax\Desktop\Assistant\Project\02_apps\sauron-v2

# 1) 지금 PID 를 적어 둔다 (되돌릴 때 쓴다)
$old = (Get-NetTCPConnection -LocalPort 8200 -State Listen).OwningProcess
"현재 :8200 PID = $old"

# 2) 세우고, 깃발을 켜고, 다시 띄운다
Stop-Process -Id $old -Force
$env:SAURON_DEMO_2026_12_03 = "1"
.\backend\serve.ps1                      # -Local 없이 = 공개 서비스용

# 3) 떴는지 + 깃발이 **관측되는지**
.\backend\release_smoke.ps1 -ExpectFlagOn

# 4) 발표에서 누를 북을 덥힌다
.\backend\prewarm.ps1
```

⚠`serve.ps1` 은 포트가 열려 있으면 「already serving」 하고 **빠진다** — 2)의
 `Stop-Process` 가 먼저 끝나야 한다. 바로 안 뜨면 몇 초 기다렸다 다시 부른다.

### (b) 스모크 — Preview 에서 한 번, 승격 뒤 생산에서 한 번

```powershell
.\backend\release_smoke.ps1 -ExpectFlagOn
```

이 스크립트가 **서버 쪽**을 다 본다: 헬스·자료 신선도 · 북 셋이 300ms 안쪽 ·
`reconDeferred` 가 깃발과 맞는지 · **포워드**(= `df_linear_rate` 가 바꾼 「노드
사이」를 읽는 수 — 레벨은 0.08bp 안으로 같아 안 드러난다) · `/api/paper/live`.
끝에 **사람이 브라우저로 볼 목록**을 찍어 준다(화면은 스크립트가 못 본다).

★포워드 수는 **전환 전후가 같아야 한다** — `3c2c0b8b` 는 이미 살아 있다(§3.5).
 달라지면 재기동이 무언가를 바꾼 것이므로 멈추고 본다.

### (c) 되돌리기 — 두 줄

```powershell
# 프런트: Vercel 대시보드 → Deployments → **ce4ce70 의 생산 배포** → Instant Rollback
#   (빌드 없음 · 즉시 · 그 배포의 환경변수 그대로 — §5 의 그 성질)

# 백엔드: 깃발을 지우고 다시 띄운다
Remove-Item Env:\SAURON_DEMO_2026_12_03 -ErrorAction SilentlyContinue
Stop-Process -Id (Get-NetTCPConnection -LocalPort 8200 -State Listen).OwningProcess -Force
.\backend\serve.ps1
.\backend\release_smoke.ps1              # -ExpectFlagOn **없이** — 깃발이 꺼진 걸 확인
```

순서는 **프런트 먼저**다. 백엔드만 먼저 끄면 깃발 켠 화면이 깃발 끈 서버에
둘째 요청을 보내 서랍이 빈 채로 선다(`src/lib/demoFlag.ts` 머리의 그 표).

---

## 5.5 발표 전에 **알고 있어야 하는 수 둘**

### 2027-05-26 의 스톱 발동은 **인공물이었다**

한때 시뮬의 Crisis 가 `2027-05-26` 에 낙폭 스톱을 걸었고, 그래서 「끔 | 켬」
손잡이를 되살렸다. **그 발동은 고치기 전 램프의 산물이다.**

엔진에 램프 정의가 둘이고(§6-1) `customPath` 가 «자명»하면 엔진이 그것을 버려
IRS 다리만 **영업일** 램프에 서 있었다. W-P2 가 정규화 수를 실어 경로를 늘
**달력일**로 세우자 Crisis 의 낙폭이 −16,333,922 → **−14,958,003** 으로 얕아져
문턱(직전 60영업일 연환산 변동성 × 1.5)에 **안 닿는다**.

⇒ 프리셋 **16칸 중 0칸**. `A|stop` 과 `A|nostop` 이 한 원까지 같았다. 손잡이를
 걷었다. **규칙은 늘 켜진 채로 남는다** — 화면에 적힌 가정이고, 사용자가 만든
 경유점 경로는 여전히 걸 수 있다. 문턱은 **안 건드렸다**.
 「스톱 발동」 열과 점선 표시는 그대로다: 지금 비어 있을 뿐 죽은 칸이 아니다.

### 모멘텀 「재등록 후」 −0.04억 ↔ −21만원 — 같은 계열, 다른 창

| 창 | 봉 | 누적 | 하루 평균 | 연환산 |
|---|---|---|---|---|
2026-09-15 ~ 12-02 (**무효** 등록) | 53 | −0.0372억 | −70,132원 | −0.177억 |
2026-11-30 ~ 12-02 (**재등록**) | 3 | **−0.0021억**(−21만원) | −70,020원 | −0.176억 |

예전에 적힌 −0.04억 은 **무효가 된 창의 누적**이고, 지금 화면의 −21만원 은
**살아 있는 창의 누적**이다. 체결도 마크도 안 바뀌었다 — 하루 손실률이 거의
같아서(−70,132 vs −70,020원/일) 두 창이 **연환산하면 똑같이 −0.18억**이 된다.
그 연환산 수는 3봉짜리라 뜻이 없어 화면에서 「표본 부족」으로 걷었다.

---

## 5.6 발표에서 **반전 경로를 직접 넣는 순서** (1920×911)

프리셋 넷은 구워져 있어 즉시 뜬다. 아래는 **사람이 만든 경로**를 그 자리에서
넣어 보이는 순서다 — 「램프가 추세에 유리하다」를 눈으로 깨는 자리.

1. **Portfolio** 탭 → **시뮬레이션**
2. 왼쪽 「시뮬레이션 입력」 카드 **안쪽을 스크롤**한다(약 300px). 카드 높이는
   600px 이고 내용이 636px 이라 아래 세 절(경로 설계 · 경유점 · 기준금리 이벤트)이
   접혀 있다 — **창이 구르는 것이 아니라 카드 안쪽이 구른다.**
3. 「목표 금리」의 **국고 3Y 목표 변동** 칸을 세 번 눌러 고르고 **20** 을 친다.
   밑줄이 「3Y 환산 20.00bp 로 나가요」로 바뀌는 것을 확인한다(안 바뀌면 안 먹었다).
4. 「**경유점 (구간별 램프)**」 줄을 눌러 편다 → 「경유점 추가」 →
   **D+ 60** · **국고 3Y 변동 60**.
   (두 점을 쓰려면 한 번 더 추가해 **D+ 121 · 20**. 같은 날을 두 번 쓰면
    「경유점의 날이 겹쳐요」로 **실행을 거절한다** — 설계대로다.)
5. 「**시뮬레이션 실행**」

**실측(2026-12-03, :8250 · 프리웜 뒤)**: 상태줄이 **「돌렸어요 · 0.0초 · 열쇠
2464fb7b」** 로 떴다 — **캐시 적중**이다. 결과는 「시나리오 결과」 표에
**「사용자」 한 줄**로 붙었다(+0.10억 · 낙폭 −0.03억 · 스톱 없음).

⚠**처음 보는 경로는 10~55초**다. 발표에서 넣을 경로는 `prewarm.ps1` 의
 `$simRuns` 에 **미리 넣어 돌려 두어야** 이 0.0초가 나온다. 거기 없는 모양을
 즉석에서 만들면 무대에서 기다리게 된다.

⚠**합성 이벤트로는 입력이 안 들어간다**(자동화 메모). CDS 입력은 네이티브
 `input` 이벤트만으로 React 상태가 안 바뀐다 — 실제 타이핑이어야 한다. 화면에
 값이 보이는데 「3Y 환산」 줄이 안 따라오면 **상태가 아직 옛 값**이라는 뜻이다.

---
## 6. 발표 뒤에 갚을 빚 (이번 릴리스에서 일부러 안 고친 것)

1. ★**엔진에 램프 정의가 둘이고 서로 다르다 — Rateslab 자체의 결함이다.**
   채권·선물 MtM 과 대사 둘과 `rate_path` 는 **달력** 인자
   `chart.py::_factor(t) = t/simDays` 를 쓰고, IRS 전체재평가 다리는
   `quant_engine._ramp_factor`(**영업일** 정규화, `biz_day_ranks`)를 쓴다.
   `customPath` 가 비어 있지 않을 때만 둘이 일치한다(그때 `chart.py` 가 자기
   달력 `_path_factor` 를 FM 엔진에 넣는다, `chart.py:400-406`).
   ⇒ **민짜 램프에서는 스왑 다리와 채권 다리가 서로 다른 커브 위에 선다.**
   실측: 180일 중 7일째 — 달력 0.0389 vs 영업일 0.0417.
   **이것은 시뮬레이션 탭에도 해당한다.** 오늘 밤에는 엔진을 안 고쳤다(고치면
   시뮬레이션 탭의 수가 움직인다). 대신 Portfolio 시뮬이 **모든 실행에서
   — 프리셋 포함 — 명시적 일별 `customPath` 를 보낸다**. 그 경로는 시뮬레이션
   탭이 커브 그림에 **그려 보여 주는 그 정의**, 곧 **달력 선형**으로 짓는다
   (`src/sim/scenario.ts:303-305 lerpDefaultBp` → `:660-669 buildWaypoints`
   → `CurvePreview`). 발표 뒤에 엔진 쪽을 하나로 모은다.

   ### 1-A. ★**명시 경로만으로는 안 됐다** — 정규화 수 R 이 같이 필요하다 [W-P2]

   위 문단의 「명시적 `customPath` 를 보낸다」는 **그대로는 듣지 않는다.** 엔진은
   받은 경로가 **자명하면** 버린다:

   ```python
   chart.py:406  if _sorted_cp and base_shock_bp != 0 and any(
                     abs(p["bp"] - base_shock_bp * p["day"]/sim_days) > 1e-9 …)
   ```

   「모든 점이 `baseShockBp × day/simDays` 위에 있으면 그냥 램프로 본다」 —
   달력 램프는 **정의상** 그 직선이다. 실측 gap(bondFactor, swapFactor), 180일:

   | 보낸 것 | gap |
   |---|---|
   | 민짜 `shockType:'ramp'` | 0.0152 |
   | 명시 2점 달력 램프 | 0.0152 |
   | 명시 30일 격자 달력 램프 | 0.0152 |
   | **명시 램프 + 정규화 수 R** | **0.000000e+00** |

   고친 모양(`backend/scripts/pf0sim/shock.py::normaliser`·`build_path`):

   ```
   R = 2|P| + 50                     (P = 경로의 끝값 bp)   ⇒ R ≠ P 이고 R ≥ 50
   제출 노드 = 끝값 노드 × (R / P)    (`shock_nodes` 가 선형 동차라 **정확**하다)
   제출 경로 = 앵커 기둥의 bp 경로 (끝값 P)
   ⇒ `_factor(t) = path(t)/R`, 커브(t) = 끝값노드 × path(t)/P   ← 종전과 같은 뜻
   ```

   끝값 점이 `|P − R| > 1e-9` 라 자명성 판정이 **늘** 깨지고 `_path_factor` 가
   늘 실린다 ⇒ 모든 다리가 달력 램프 하나에. 채권·선물 커브는 **2.8e-14 bp**
   안에서 그대로이고(부동소수 잡음), 움직이는 것은 IRS 커브다
   (최악 +0.46 / 0.76 / 1.52 / 3.80bp — base/bull/bear/crisis).

   ★**전제 셋이 하드 실패다**(`shock.assert_rescaled_payload`, 두 호출 지점에서):
   `shockMode == "matrix"` · `shockCurves` 의 `swapCurve`·`bondCurves["국채"]`
   존재 · `includeDistribution` 꺼짐. 하나라도 깨지면 R 이 **충격 자신**이 되거나
   덧셈 이동(`distribution.py:115`)과 안 맞아 **조용히** 2~3배로 틀린다.

   ★부수 효과 하나가 시뮬 탭보다 **낫다**: R ≥ 50 이라 `base_shock_bp != 0` 이
   영영 안 깨진다 ⇒ **목표 0bp 로 돌아오는 경로**가 된다(시뮬 탭에서는 그 입력이
   경유지를 조용히 전부 버린다). 실측 3Y bp: 0 → 58 → 44 → 0.

   독립 검증(다리끼리 맞는 것과 **다른 종류의 증거**):
   `tests/test_bpanel_curves.py::test_normalised_run_matches_a_plain_single_date_revaluation`
   — 정규화 런의 그날 `bondMtm`·`futMtm` 이, 그날 커브를 **평범하게**(정규화 없이,
   `step`, 끝값 = 그날 값) 넣어 돌린 전면 재평가와 상대 **0.0** 로 같다. 커브를
   한 칸 옆으로 밀면 1.09e-2 로 빨개진다(민감도 확인).

   ### 1-B. 프리셋 수가 **움직였다** — 재구움 전/후

   BEFORE = `437d7e30` 시점의 `src/data/portfolio-sim.json` · AFTER = 이 고침으로
   재구운 같은 파일(해시 `7c3086328f2ac8d8`). 두 쪽 다 `A|stop`·`C|stop`.

   | | total | rv | mr | momentum | maxDrawdown |
   |---|---|---|---|---|---|
   | A/base BEFORE | 5,119,867 | — | — | — | −2,345,629 |
   | A/base AFTER | **−616,015** | 8,587,636 | −9,814,981 | 611,330 | −5,709,802 |
   | A/bull BEFORE | −5,882,583 | — | — | — | −7,615,746 |
   | A/bull AFTER | **2,813,135** | 10,501,151 | −9,202,602 | 1,514,585 | −2,391,222 |
   | A/bear BEFORE | 176,362 | — | — | — | −4,605,125 |
   | A/bear AFTER | **987,518** | 11,576,192 | −13,310,223 | 2,721,549 | −4,596,865 |
   | A/crisis BEFORE | −8,529,521 | — | — | — | −14,814,115 |
   | A/crisis AFTER | **−8,990,872** | 5,121,633 | −21,132,771 | 7,020,265 | −14,958,003 |
   | C/base AFTER | −380,123 | 5,299,149 | −6,056,503 | 377,232 | −3,523,331 |
   | C/bull AFTER | 1,735,894 | 6,479,917 | −5,678,624 | 934,601 | −1,475,545 |
   | C/bear AFTER | 609,365 | 7,143,289 | −8,213,303 | 1,679,379 | −2,836,575 |
   | C/crisis AFTER | −5,547,973 | 3,160,392 | −13,040,341 | 4,331,976 | −9,230,094 |

   `total` 이 base·bull 에서 **부호가 뒤집힌다.** 뿌리는 하나다: RV·MR 이 들고 있는
   IRS 다리가 이제 달력 램프 위에서 값매김된다(모멘텀은 IRS 전용 슬리브라 이미
   스왑 커브에 서 있었고 그래서 +1만~+12만밖에 안 움직인다).

   ### 1-C. ⚠낙폭 스톱이 **한 번도 안 걸리게 됐다** — 손잡이가 죽었다

   재구움 뒤 16칸(조합 넷 × 시나리오 넷) 중 **0칸**에서 걸린다 ⇒ `A|stop` 과
   `A|nostop` 의 수가 **한 자도 같다**(`C` 도 같다). 앞판에서 걸린 자리는
   `A|stop`·`C|stop` 의 Crisis **하나**였고 발동일이 `2027-05-26`(지평 끝 나흘
   전)이었다 — 올바른 달력 램프에서 낙폭이 −16,333,922 → −14,958,003 으로 얕아져
   문턱(연환산 변동성 1.5배)에 못 닿는다. 굽는 쪽이 그 사실을 가정문에 스스로
   적는다(「8칸 어디서도 한 번도 안 걸려요 … 두 판의 수가 한 자도 같아요」).

   ⇒ **열린 결정**(코디네이터·오너): 스톱 차원을 다시 걷을 것인가. 지금 상태로는
   `SimulationView` 의 「드로다운 스톱 끔|켬」이 **죽은 손잡이**이고(알약만 움직이고
   화면은 같은 판을 세운다) 가드 둘이 그 사실을 빨갛게 말한다 —
   `guards/portfolio-trading-schema.test.tsx` 의 「스톱이 걸린 판에 점선 한 줄과 그
   날짜가 선다」와 「드로다운 스톱 손잡이가 돌아왔다」. **플레이크가 아니다.**
2. **B 패널은 복사본이다.** `src/sim/SimulationPage.tsx` 의 패널 절 약 570줄을
   `src/pm/trading/panel/` 로 **복사**했다(추출이 아니다 — 그 파일의 `Card`·
   `Collapsible` 과 일곱 절 몸통이 전부 인라인이라 절 단위로 못 가져온다).
   가져다 쓴 것은 `CurvePreview`·`buildSimulateBody`·`scenario.ts` 뿐이다.
   발표 뒤에 하나로 합친다.
3. **낙폭 규약 통일의 잔재**: `pf0/allocate.py::apply_stop` 은 내부에서 낙폭을
   **양수 크기**로 계산한다(내보내는 칸이 아니다). 일부러 안 뒤집었다 —
   뒤집으면 스톱이 깨진다. 주석을 달아 뒀다.
4. ★**채점 창을 두 파일이 다르게 적고 있다.**

   ```
   backend/app/sleeve.py:597          scored = d >= REREG_START   (2026-11-30)  ← 맞다
   backend/scripts/sleeve_monitor.py:284  scored = d >  FREEZE_DATE (2026-09-15)  ← 낡았다
   ```

   2026-11-30 재등록이 2026-09-15 등록을 **무효**로 만들었는데
   (`sleeve_monitor.py:60-73` — 「그 앞의 원장 줄은 … **절대 채점되지 않는다**」),
   정작 같은 파일의 `quarterly()` 가 아직 옛 날짜로 채점 창을 센다.

   **오늘 밤 안 고친다** [OWNER 2026-12-03]. 내일 나가는 화면 중 이 수를 읽는
   것이 **하나도 없다는 것을 확인했기 때문**이다:

   | 잰 것 | 결과 |
   |---|---|
   `:284` 의 `scored` 가 사는 함수 | `quarterly()` (`:254`) |
   `quarterly()` 를 부르는 자리 | `sleeve_monitor.py:328` — **제 CLI 하나뿐** |
   `scored_bars` 가 쓰이는 자리 | 리포 전체에 **없다**(`.py`·`.ts`·`.tsx` 전수) |
   `app/sleeve.py` 가 부르는 것 | `sm.daily()` — `quarterly()` 가 아니다 |
   API 가 내보내는 `scored` | `:597` 의 **맞는** 쪽이다 |

   ⇒ 화면은 안전하다. 다만 **다음에 그 파일을 여는 사람은 낡은 쪽을 먼저 본다** —
   그래서 여기 적어 둔다. 고칠 때 `sleeve_monitor` 의 출력문
   (「채점 창(동결 … 이후)」)도 같이 고친다.

6. **「시나리오별 손익」 막대 카드(`ScenarioBars`)가 없어졌다** — 걷은 것은
   **패널 장착**이지 스톱 손잡이 collapse 가 아니다. 왼쪽 992px 카드가
   `SimulationView.tsx:183` 한 줄로 입력 패널에 자리를 내줬고(W-P1 이 넘긴
   그 교체 지점), 그 카드가 막대 전부를 지고 있었다.

   **되살리지 않기로 했다** [OWNER 2026-12-03]. 근거 셋:
   · 그 막대가 말하던 것(케이스별 손익·슬리브 분해)은 「시나리오 결과」 표가
     **더 많이** 말한다 — 거기에는 「스톱 발동」 열이 더 있다.
   · 시각적 비교는 「경로 위 누적 손익」이 **경로별로** 진다.
   · 세로 자리가 없다: 막대 카드는 약 430px 이 필요한데 중복 제거로 벌어진
     자리가 약 150px 이고 패널은 이미 안쪽이 구른다.

   참고 그림을 남겨 뒀다 — `BEFORE_sim_scenariobars.jpg`(세션 스크래치패드).
   다시 세우고 싶으면 그 자리를 **무엇에서 뺄지**부터 정해야 한다.
5. **Momentum 면이 읽던 등록일**: 화면이 `sleeve.py` 가 내보내는 `freeze`
   (= 옛 2026-09-15)를 등록일로 세우고 있었고, 그래서 「등록 후」 성과가
   **무효가 된 등록 창**을 채점하고 있었다(53영업일 · Calmar −3.56).
   2026-12-03 밤에 재등록(2026-11-30) 기준으로 갈랐다 — 그 뒤로 「등록 후」는
   3영업일이고 Calmar 는 **「표본 부족」**(20영업일 미만 규칙)이다.
   `freeze` 칸 자체는 API 에 남아 있다(이력이라 지우지 않는다).
