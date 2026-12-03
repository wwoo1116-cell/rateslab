#Requires -Version 5.1
<#
    데모 프리웜 — 발표에서 누를 북을 **미리 한 번 돌려** 캐시에 올린다 [2026-12-03].

    .\backend\prewarm.ps1                 # :8200 (생산)
    .\backend\prewarm.ps1 -Port 8250      # 개발 백엔드

    ## Portfolio Trading 은 **엔진을 안 부른다** — 그래서 적재물을 점검한다

    Portfolio 탭(백테스트 | 시뮬레이션)은 미리 구운 JSON 둘만 읽는다
    (`src/data/portfolio-backtest.json` · `portfolio-sim.json`). 거기엔 데울 캐시가
    없고, 대신 **낡은 적재물**이라는 실패가 있다 — 발표 자리에서 어제 수를 띄우는
    것은 느린 것보다 나쁘다. 그래서 이 스크립트가 끝에 그 둘의 `generated`·`hash`·
    조합 이름을 적는다(수는 안 바꾼다 · 못 읽으면 빨강 한 줄).

    다시 구우려면 (한 줄씩, 순서 무관):

        python backend\scripts\portfolio_backtest.py
        python backend\scripts\portfolio_sim.py

    ## 왜 필요한가 — 실측

    깃발을 켜도 **처음 보는 북**은 한 다리 약 450ms · 두 다리 약 620ms 다(본 패스
    자체가 ~615ms 이고, 평가 산술은 못 건드린다). 같은 북을 다시 누르면 **3ms** 다.
    발표에서 누를 북이 정해져 있으므로, 미리 한 번 눌러 두면 그 자리는 3ms 가 된다.

    ⚠이 스크립트는 **수를 안 바꾼다.** 캐시 열쇠가 (북 지문 · 조달 · 커브 asof ·
     자료판 · 대사 상수)라 같은 북이면 같은 답이고, 다른 날이면 열쇠가 갈려 다시 센다.

    ⚠깃발이 꺼진 백엔드에서는 캐시가 없다 — 그때는 이 스크립트가 **그냥 느리게**
     돈다(해가 없다). 끝에 그 사실을 적는다.
#>
param(
  [int]$Port = 8200,
  # 대사 서랍까지 미리 채운다. 발표에서 서랍을 열 거면 켜 둔다.
  [switch]$SkipRecon
)

$ErrorActionPreference = "Stop"
$base = "http://127.0.0.1:$Port"

# 발표에서 누를 북. **여기만 고치면 된다.**
#
# ★한 줄에 북 하나 — 줄을 더하는 것이 이 파일에 손대는 유일한 방법이다.
#  다른 레인이 제 프리셋을 보내면 여기 **끝에 줄로 붙인다**(쉼표를 잊지 말 것).
$books = @(
  @{ name = "3Y 단일";      spec = "3Y,1,1e10,2024-12-02" },
  @{ name = "10Y 단일";     spec = "10Y,-1,1e10,2024-12-02" },
  @{ name = "3s10s 두다리"; spec = "3Y-10Y,1,1e10,2024-12-02" }
)

# Portfolio Trading 이 읽는 적재물 — **캐시가 아니라 파일**이다(머리의 그 절).
$payloads = @(
  @{ name = "백테스트"; path = "src\data\portfolio-backtest.json" },
  @{ name = "시뮬";     path = "src\data\portfolio-sim.json" }
)

try {
  $health = Invoke-RestMethod -Uri "$base/api/health" -TimeoutSec 20
} catch {
  Write-Host "✗ :$Port 백엔드에 못 닿아요 — 떠 있나요?" -ForegroundColor Red
  exit 1
}
Write-Host "백엔드 :$Port · asof $($health.asof) · source $($health.source)"
Write-Host ""

$deferred = $false
foreach ($b in $books) {
  $q = [uri]::EscapeDataString($b.spec)

  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $r1 = Invoke-RestMethod -Uri "$base/api/backtest?positions=$q" -TimeoutSec 180
  $sw.Stop(); $cold = $sw.ElapsedMilliseconds

  if ($r1.PSObject.Properties.Name -contains "reconDeferred") { $deferred = $true }

  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $null = Invoke-RestMethod -Uri "$base/api/backtest?positions=$q" -TimeoutSec 180
  $sw.Stop(); $warm = $sw.ElapsedMilliseconds

  $reconMs = "-"
  if (-not $SkipRecon) {
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    $null = Invoke-RestMethod -Uri "$base/api/backtest/recon?positions=$q" -TimeoutSec 300
    $sw.Stop(); $reconMs = "$($sw.ElapsedMilliseconds)ms"
  }

  "{0,-14} 처음 {1,6}ms → 다시 {2,5}ms · 대사 {3}" -f $b.name, $cold, $warm, $reconMs |
    Write-Host
}

Write-Host ""
Write-Host "Portfolio Trading 적재물 (엔진이 아니라 파일이에요)"
$repo = Split-Path -Parent $PSScriptRoot
foreach ($pl in $payloads) {
  $full = Join-Path $repo $pl.path
  if (-not (Test-Path $full)) {
    Write-Host ("  x {0,-8} {1} 가 없어요 — 굽는 스크립트를 먼저 돌리세요." -f $pl.name, $pl.path) -ForegroundColor Red
    continue
  }
  try {
    $j = Get-Content $full -Raw -Encoding UTF8 | ConvertFrom-Json
  } catch {
    Write-Host ("  x {0,-8} JSON 을 못 읽어요 — {1}" -f $pl.name, $pl.path) -ForegroundColor Red
    continue
  }
  $combos = "-"
  if ($j.PSObject.Properties.Name -contains "combos") {
    $combos = ($j.combos.PSObject.Properties.Name | Sort-Object) -join "|"
  }
  $stale = ""
  if ($j.generated -ne (Get-Date -Format "yyyy-MM-dd")) { $stale = "  <- 오늘 구운 게 아니에요" }
  $color = "Gray"; if ($stale -ne "") { $color = "Yellow" }
  Write-Host ("  {0,-8} generated {1} - hash {2} - {3}{4}" -f `
    $pl.name, $j.generated, $j.hash.Substring(0, 12), $combos, $stale) -ForegroundColor $color
}

Write-Host ""
if ($deferred) {
  Write-Host "✓ 깃발이 켜져 있어요 (reconDeferred) — 데모 북은 이제 캐시에 있어요." -ForegroundColor Green
} else {
  Write-Host "⚠ 깃발이 꺼진 백엔드예요 — 대사가 본 응답에 같이 오고, 캐시가 없어요." -ForegroundColor Yellow
  Write-Host "  (해롭지는 않아요. 켜려면 SAURON_DEMO_2026_12_03=1 로 다시 띄우세요.)"
}

# ── Portfolio 시뮬 패널 — demo inputs [2026-12-03] ─────────────────────────
# 프리셋 넷은 JSON 에 구워져 있어 패널이 네트워크를 안 탄다. 더워져야 하는 것은
# **고친 입력**이 쓰는 두 디스크 캐시다(MR 25계열 역사 30~66초 · 워밍업 60영업일
# σ ~60초). 둘은 입력과 무관해 아무 런 하나가 채운다.
#
# 아래 셋은 발표에서 누를 **사람이 만든 입력**이지 프리셋이 아니다. 정본은
# `backend/scripts/pf0sim/ondemand.py::DEMO_INPUTS`.
#
# ★★★스톱이 **둘에서 걸린다**(실측 2026-12-03). 프리셋 16칸에서는 0칸이지만
#  규칙은 살아 있고, 사용자가 만든 경로는 문턱에 닿는다 — 그래서 손잡이만 걷고
#  규칙은 늘 켠 채로 뒀다. 발표에서 보여 줄 자리가 바로 이것이다:
#
#      반전     (+60@D60 → +20@D121)   안 걸림
#      반전 거울 (−60@D60 → −20@D121)   **2027-01-26 발동**
#      급반전   (+250@D60 → −50@D180)  **2027-05-03 발동**
#
#  내린 뒤 되오르는 쪽이 걸리는 까닭은 낙폭이 더 깊기 때문이다(−8.7백만 대
#  −3.0백만). 이 북은 금리가 내렸다 되오를 때 더 아프다.
$simRuns = @(
  @{ name = "프리셋 Base"; body = @{ case = "base";   shockBp =  30.0 } },
  @{ name = "반전";        body = @{ case = "custom"; shockBp =  20.0;
       waypoints = @(@{ day = 60; bp =  60.0 }, @{ day = 121; bp =  20.0 }) } },
  @{ name = "반전 거울";   body = @{ case = "custom"; shockBp = -20.0;
       waypoints = @(@{ day = 60; bp = -60.0 }, @{ day = 121; bp = -20.0 }) } },
  @{ name = "급반전";      body = @{ case = "custom"; shockBp = -50.0;
       waypoints = @(@{ day = 60; bp = 250.0 }) } }
)
Write-Host ""
Write-Host "-- Portfolio 시뮬 demo inputs --"
foreach ($s in $simRuns) {
  foreach ($m in @("A", "C")) {
    $payload = $s.body.Clone()
    $payload["days"] = 180; $payload["method"] = $m; $payload["stop"] = "stop"
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    try {
      $r = Invoke-RestMethod -Uri "$base/api/pf-sim/run" -Method Post `
        -ContentType "application/json" `
        -Body ($payload | ConvertTo-Json -Depth 5) -TimeoutSec 900
      $sw.Stop()
      $fired = "안 걸림"
      if ($r.scenario.stopDate) { $fired = "스톱 " + $r.scenario.stopDate }
      "  {0,-12} {1}  {2,7}ms  total {3,14:N0}  {4}" -f `
        $s.name, $m, $sw.ElapsedMilliseconds, $r.scenario.total, $fired | Write-Host
    } catch {
      Write-Host ("  {0,-12} {1}  FAILED: {2}" -f $s.name, $m, $_.Exception.Message) -ForegroundColor Yellow
    }
  }
}