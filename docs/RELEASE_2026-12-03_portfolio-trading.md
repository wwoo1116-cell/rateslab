# 생산 전환 체크리스트 — Portfolio Trading + 백테스트 속도 (2026-12-03)

**실행하지 않았다.** 오너가 "go" 라고 하면 이 순서대로 누른다.
동결 뒤에 전환한다 — 전환은 기능이 아니라 배포다.

가지 `demo-speed-portfolio-2026-12-03` · 기점 `cca9c823`(= 배포 중인 master).

---

## 0. 깃발 하나가 셋을 켠다

**`SAURON_DEMO_2026_12_03`**

| | 깃발 ON | 깃발 OFF (= 오늘) |
|---|---|---|
백테스트 응답 | 대사를 미루고 **캐시** 사용 | 대사를 같이 실어 보냄 |
Portfolio 탭 | **Portfolio Trading** (백테스트 \| 시뮬레이션) | **페이퍼 북** |
`lines[].rate_parallel`·`rate_slope` | 첫 응답 `null`, 대사 응답이 채움 | 첫 응답에 실려 옴 |

⚠**프로세스가 둘이라 변수도 둘이다.** 백엔드는 이 PC, 프런트는 **Vercel** 이다.
⚠**개발 서버를 한 폴더에서 둘 띄우지 마라** — `.next` 를 공유해 깃발이 섞인다
 (2026-12-03 에 실제로 밟았다: 깃발 끈 :3251 이 깃발 켠 :3250 의 빌드를 덮었다).

---

## ① 백엔드 (:8200) — 다운타임 **약 15~20초**

```powershell
# 1. 지금 PID 확인
(Get-NetTCPConnection -LocalPort 8200 -State Listen).OwningProcess

# 2. 세운다 (serve.ps1 은 포트가 열려 있으면 "already serving" 하고 빠진다)
Stop-Process -Id <PID> -Force

# 3. 깃발을 켜고 다시 띄운다 (-Local 없이 = 공개 서비스용)
$env:SAURON_DEMO_2026_12_03 = "1"
cd C:\Users\infomax\Desktop\Assistant\Project\02_apps\sauron-v2
.\backend\serve.ps1
```

`serve.ps1` 은 **한 글자도 안 고쳤다** — 환경변수를 자식이 상속한다.
★`SauronV2Backend` 예약 작업은 **Disabled** 다 — :8200 은 손으로 떠 있고 재부팅하면
 안 뜬다. 이 전환이 그 사실을 바꾸지 않는다.

## ② 프런트 (Vercel) — **오너가 직접**

`NEXT_PUBLIC_*` 는 **빌드 시각에 글자로 박힌다.** 재배포 없이는 안 켜진다.

| 항목 | 값 |
|---|---|
프로젝트 | Vercel 의 **sauron-v2** (`vercel.json`: framework `nextjs` · region `icn1`) |
가지 | **`demo-speed-portfolio-2026-12-03`** (Production 으로 승격하거나 그 가지를 Production Branch 로) |
환경변수 | `NEXT_PUBLIC_SAURON_DEMO_2026_12_03` = `1` · Environment **Production** |
백엔드 주소 | `NEXT_PUBLIC_API_BASE` — 지금 값 그대로 둔다(안 건드림) |
그다음 | **Redeploy** (캐시 없이) |

## ③ 프리웜 — 발표에서 누를 북

```powershell
.\backend\prewarm.ps1            # :8200
```

이 세 북을 미리 돌려 캐시에 올린다(`prewarm.ps1` 의 `$books` 가 정본):

| 북 | 문자열 |
|---|---|
3Y 단일 | `3Y,1,1e10,2024-12-02` |
10Y 단일 | `10Y,-1,1e10,2024-12-02` |
3s10s 두 다리 | `3Y-10Y,1,1e10,2024-12-02` |

★**다른 북을 누를 거면 `$books` 에 먼저 넣고 다시 돌려라.** 안 넣은 북은
 처음 클릭에서 450~620ms 가 걸린다(프리웜한 북은 8ms).

## ④ 스모크 — 전환 직후

| # | 무엇 | 합격선 |
|---|---|---|
1 | `prewarm.ps1` 출력 | 세 북 전부 「다시」 **10ms 안쪽** · 끝줄 ✓ |
2 | 3Y 단일 백테스트 (화면) | **300ms 안쪽** (프리웜 후) |
3 | 10Y 단일 백테스트 | **300ms 안쪽** |
4 | 3s10s 두 다리 | **300ms 안쪽** |
5 | 응답에 `reconDeferred: true` | 있어야 함 |
6 | Backtest → **일별 대사** 서랍 | 표가 **찬다**(「굽고 있어요」 뒤) |
7 | Portfolio 탭 | **Portfolio Trading** 이 뜬다 (페이퍼 북 **안 보임**) |
8 | Portfolio Trading → 백테스트 | 실제 수 (Calmar 열이 참) |
9 | Portfolio Trading → 시뮬레이션 | 실제 수 (시나리오 표가 참) |
10 | 손잡이 전부 (방식·비용·기간·스톱) | 수가 바뀐다 |
11 | **Lab → 실시간 IRS** | 여전히 뜬다 (`/api/paper/live` 의존 — 안 건드림) |

⚠**2~4번은 프리웜 뒤의 수다.** 처음 보는 북은 450~620ms 이고, 평가 산술을
 못 건드리므로(지시) 그 수는 못 내린다.

## ⑤ 되돌리기 — 한 줄 + Vercel

```powershell
Remove-Item Env:\SAURON_DEMO_2026_12_03; Stop-Process -Id (Get-NetTCPConnection -LocalPort 8200 -State Listen).OwningProcess -Force; .\backend\serve.ps1
```

**Vercel 쪽도 같이**: `NEXT_PUBLIC_SAURON_DEMO_2026_12_03` 을 지우거나 `0` 으로
바꾸고 **Redeploy** ⇒ Portfolio 탭이 **페이퍼 북**으로 돌아온다.

되돌림은 **검증했다** — 깃발 끈 개발 서버에서 페이퍼 북이 라이브 자료로 완전히
렌더됐다(장부 개설 2026-09-22 · 5다리 · 청산 4).

---

## 페이퍼 북은 **안 지웠다**

| | 상태 |
|---|---|
`src/pm/PortfolioPage.tsx` (1,829줄) | 그대로 |
`src/pm/api.ts`·`TraceWindow`·`RiskHeatmap` | 그대로 |
`/api/paper/*` 백엔드 라우트 | 그대로 |
`backend/data/paper_book.json` (5다리) | 그대로 |
`lab/irs` → `/api/paper/live` | **그대로 돈다** — 탭 밖의 유일한 의존 |

바뀐 것은 `src/app/page.tsx` 의 **분기 한 줄**뿐이다.
