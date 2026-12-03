# 생산 전환 체크리스트 — Portfolio Trading + Momentum/Flow (2026-12-03)

**아직 실행하지 않았다.** 오너가 "go" 라고 하면 이 순서대로 누른다.
**한 번에 한 번만 낸다** — 중간 릴리스는 없다(2026-12-03 오너 결정). 전부 검증된
뒤에 `release-2026-12-03` 을 만들고, 그 가지에서만 배포한다.

기점 `cca9c823` · 작업 가지 `demo-speed-portfolio-2026-12-03`(**계속 움직인다**).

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

### 환경변수 — **Preview 와 Production 둘 다** 같은 값으로

| 변수 | 값 | Environment |
|---|---|---|
`NEXT_PUBLIC_SAURON_DEMO_2026_12_03` | `1` | **Preview + Production 둘 다** |
`NEXT_PUBLIC_API_BASE` | **지금 Production 값 그대로** | **Preview + Production 둘 다 같은 값** |

★`NEXT_PUBLIC_API_BASE` 가 Preview 에 없거나 다르면, 오너가 눌러 보는 Preview 는
 **다른 백엔드**를 재게 된다 — 그러면 그 스모크가 아무것도 증명하지 않는다.
★`NEXT_PUBLIC_SCALE_ROWS` 는 `/scale` 전용이라 이 릴리스와 무관하다. 안 건드린다.
(코드에서 읽는 `NEXT_PUBLIC_*` 는 이 셋이 전부다 — 전수 확인 2026-12-03.)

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

## 4. 스모크 — Preview 에서 한 번, 승격 뒤 생산에서 한 번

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

### ⚠ `41a8a01f` 폴백은 **Vercel 롤백이 아니다**

`41a8a01f`(발표 폴백)는 **어느 원격 가지에도 없다** — 로컬 데모 가지에만 있다
(확인 2026-12-03). Vercel Instant Rollback 은 **생산 트래픽을 받은 적이 있는
배포**로만 되돌아가므로 `41a8a01f` 로는 못 간다. 그 커밋으로 가려면 가지를
따로 푸시해 **새로 빌드**해야 하고, 그건 즉시가 아니다.

⇒ 사고 시 순서는 **① Vercel Instant Rollback(직전 생산 배포) + ② 백엔드 깃발
 끄기**. `41a8a01f` 는 그 뒤에 쓰는 **느린 폴백**이고, 발표를 로컬에서 돌릴 때의
 안전판이다. `41a8a01f` 는 절대 고치거나 다시 쓰지 않는다.

### ⚠ 확인이 필요한 불일치 — 생산이 정말 무엇을 돌고 있나

```
origin/main    ce4ce707  2026-10-22      ← Vercel Production Branch
local master   cca9c823  2026-12-02      ← 이 문서가 「배포 중인 master」라 부르던 것
origin/master  68253792  2026-08-25
```

`cca9c823` 는 **어느 원격에도 올라가 있지 않다.** Production Branch 가 `main`
이라면 지금 생산은 **10-22 의 `ce4ce707`** 을 돌고 있는 셈이고, 그러면 이 문서가
기점이라 적어 온 `cca9c823`(= 「배포 중인 master」)은 **틀린 말**이다.
오너가 대시보드의 **현재 Current 배포의 커밋 해시**를 한 번 확인해 주면 이
줄을 지울 수 있다. 전환 자체는 이 불일치와 무관하지만, **되돌릴 자리**가
어디인지가 여기에 걸린다.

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
2. **B 패널은 복사본이다.** `src/sim/SimulationPage.tsx` 의 패널 절 약 570줄을
   `src/pm/trading/panel/` 로 **복사**했다(추출이 아니다 — 그 파일의 `Card`·
   `Collapsible` 과 일곱 절 몸통이 전부 인라인이라 절 단위로 못 가져온다).
   가져다 쓴 것은 `CurvePreview`·`buildSimulateBody`·`scenario.ts` 뿐이다.
   발표 뒤에 하나로 합친다.
3. **낙폭 규약 통일의 잔재**: `pf0/allocate.py::apply_stop` 은 내부에서 낙폭을
   **양수 크기**로 계산한다(내보내는 칸이 아니다). 일부러 안 뒤집었다 —
   뒤집으면 스톱이 깨진다. 주석을 달아 뒀다.
