# 생산 전환 절차 — Portfolio Trading + 백테스트 속도 (2026-12-03)

**실행하지 않았다.** 오너가 "go" 라고 할 때 이 문서대로 누른다.
동결 뒤에 전환한다(23:00 이후 새 기능 없음 · 전환은 기능이 아니라 배포다).

가지 `demo-speed-portfolio-2026-12-03` · 기점 `cca9c823`(= 배포 중인 master).

---

## 0. 한 줄 요약

깃발 **`SAURON_DEMO_2026_12_03`** 하나가 셋을 켠다:

| | 깃발 ON | 깃발 OFF (= 오늘) |
|---|---|---|
백테스트 응답 | 대사를 미루고 **캐시** 사용 | 대사를 같이 실어 보냄 |
Portfolio 탭 | **Portfolio Trading** (백테스트 \| 시뮬레이션) | **페이퍼 북** |
`lines[].rate_parallel`·`rate_slope` | 첫 응답에 `null`, 대사 응답이 채움 | 첫 응답에 실려 옴 |

⚠**프로세스가 둘이라 변수도 둘이다.** 백엔드는 이 PC, 프런트는 **Vercel** 이다.

---

## 1. 백엔드 (:8200) — 다운타임 약 15~20초

```powershell
# ① 지금 PID (2026-12-03 11:00 기준 32476)
(Get-NetTCPConnection -LocalPort 8200 -State Listen).OwningProcess

# ② 세운다 — serve.ps1 은 포트가 열려 있으면 "already serving" 하고 빠진다
Stop-Process -Id <PID> -Force

# ③ 깃발을 켜고 다시 띄운다 (-Local 없이 = 공개 서비스용, 개발 쪽지를 안 남긴다)
$env:SAURON_DEMO_2026_12_03 = "1"
cd C:\Users\infomax\Desktop\Assistant\Project\02_apps\sauron-v2
.\backend\serve.ps1
```

`serve.ps1` 은 **한 글자도 안 고쳤다** — 환경변수를 자식 프로세스가 상속한다.

★`SauronV2Backend` 예약 작업은 **Disabled** 다(실측). 즉 :8200 은 지금 손으로
띄워져 있고, 재부팅하면 안 뜬다. 이 전환이 그 사실을 바꾸지 않는다.

## 2. 프런트 (Vercel) — **오너가 눌러야 한다**

`NEXT_PUBLIC_*` 는 **빌드 시각에 글자로 박힌다.** 재배포 없이는 안 켜진다.

1. Vercel 프로젝트 → Settings → Environment Variables
2. `NEXT_PUBLIC_SAURON_DEMO_2026_12_03` = `1` (Production)
3. Redeploy

## 3. 전환 직후 스모크 체크

| # | 무엇 | 합격선 |
|---|---|---|
1 | `.\backend\prewarm.ps1` | 세 북 전부 「다시」가 **10ms 안쪽** · 끝줄이 ✓ |
2 | `/api/backtest?positions=3Y,1,1e10,2024-12-02` | 200 · `reconDeferred: true` |
3 | 같은 것 두 번째 | **10ms 안쪽** |
4 | `/api/backtest?positions=3Y-10Y,1,1e10,2024-12-02` | 200 |
5 | `/api/backtest/recon?positions=…` | 200 · `recon.swap` 이 참 |
6 | 화면 Backtest → **일별 대사** 서랍 | 「굽고 있어요」 뒤 표가 참 |
7 | 화면 Portfolio | **Portfolio Trading** · 백테스트 수가 실제 값 |
8 | Portfolio → 시뮬레이션 토글 | 시나리오 표가 참 |
9 | 손잡이 전부 (방식·비용·기간·스톱) | 수가 바뀐다 |
10 | **Lab → 실시간 IRS** | 여전히 뜬다 (`/api/paper/live` 의존) |

⚠**p50 ≤ 300ms 관문은 「처음 보는 북」에서 못 지킨다** — 한 다리 약 450ms ·
두 다리 약 620ms 다. 본 패스 자체가 ~615ms 이고 평가 산술은 못 건드린다(지시).
프리웜한 북은 **8ms** 다. 2~5번은 프리웜 **뒤**에 재는 수다.

## 4. 되돌리기 — 한 줄

```powershell
Remove-Item Env:\SAURON_DEMO_2026_12_03
Stop-Process -Id (Get-NetTCPConnection -LocalPort 8200 -State Listen).OwningProcess -Force
.\backend\serve.ps1
```

프런트는 Vercel 에서 그 변수를 지우고 재배포 ⇒ Portfolio 탭이 **페이퍼 북**으로
돌아온다. 되돌림은 **검증했다**(깃발 끈 개발 서버 :3251 에서 페이퍼 북이 라이브
자료로 완전히 렌더 — 장부 개설 2026-09-22 · 5다리 · 청산 4).

## 5. 페이퍼 북은 **안 지웠다**

| | 상태 |
|---|---|
`src/pm/PortfolioPage.tsx` (1,829줄) | 그대로 |
`src/pm/api.ts`·`TraceWindow`·`RiskHeatmap` | 그대로 |
`/api/paper/*` 백엔드 라우트 | 그대로 |
`backend/data/paper_book.json` | 그대로 (5다리) |
`lab/irs` → `/api/paper/live` | **그대로 돈다** — 탭 밖의 유일한 의존 |

바뀐 것은 `src/app/page.tsx` 의 **분기 한 줄**뿐이다.
