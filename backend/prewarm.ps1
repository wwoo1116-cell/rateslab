#Requires -Version 5.1
<#
    데모 프리웜 — 발표에서 누를 북을 **미리 한 번 돌려** 캐시에 올린다 [2026-12-03].

    .\backend\prewarm.ps1                 # :8200 (생산)
    .\backend\prewarm.ps1 -Port 8250      # 개발 백엔드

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
$books = @(
  @{ name = "3Y 단일";    spec = "3Y,1,1e10,2024-12-02" },
  @{ name = "10Y 단일";   spec = "10Y,-1,1e10,2024-12-02" },
  @{ name = "3s10s 두다리"; spec = "3Y-10Y,1,1e10,2024-12-02" }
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
if ($deferred) {
  Write-Host "✓ 깃발이 켜져 있어요 (reconDeferred) — 데모 북은 이제 캐시에 있어요." -ForegroundColor Green
} else {
  Write-Host "⚠ 깃발이 꺼진 백엔드예요 — 대사가 본 응답에 같이 오고, 캐시가 없어요." -ForegroundColor Yellow
  Write-Host "  (해롭지는 않아요. 켜려면 SAURON_DEMO_2026_12_03=1 로 다시 띄우세요.)"
}
