# 백엔드 전환 — :8200 을 **지금 작업 트리 코드**로 올린다 [2026-12-04].
#
#     .\scripts\switch_backend.ps1
#     .\scripts\switch_backend.ps1 -SkipSmoke      # 스모크 없이 (권하지 않음)
#
# ## 되돌리는 법이 먼저다
#
#     .\scripts\rollback_backend.ps1
#
# 그 스크립트가 release-2026-12-03 을 딴 폴더에 펴서 :8200 을 거기로 되돌린다.
# **작업 트리를 안 건드리므로** 되돌린 뒤에도 개발을 이어갈 수 있다.
#
# ## 이 스크립트가 하는 일
#
#   ① 지금 :8200 이 어느 코드인지 적어 둔다(되돌릴 때 견줄 자리)
#   ② 적재물이 구워져 있는지 본다 — 없으면 **전환하지 않는다**
#      (새 라우트가 404 를 돌려주는 백엔드로 바꾸는 것은 전환이 아니라 고장이다)
#   ③ :8200 을 내리고 작업 트리에서 다시 띄운다
#   ④ 헬스 · 프리웜 · 릴리스 스모크
#   ⑤ 하나라도 실패하면 **스스로 되돌린다**
#
# ⚠**환경 깃발을 여기서 직접 켠다.** `serve.ps1` 의 `SAURON_DEMO_2026_12_03` 줄은
#  오너의 커밋 안 된 수정이라, 그 줄에 기대면 어느 날 조용히 꺼진다.
param(
  [int]$Port = 8200,
  [switch]$SkipSmoke
)

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$backend = Join-Path $repo "backend"
$head = (& git -C $repo rev-parse --short HEAD).Trim()
$branch = (& git -C $repo rev-parse --abbrev-ref HEAD).Trim()

Write-Host "전환 — :$Port 를 $branch ($head) 코드로" -ForegroundColor Cyan

# ② 적재물이 있어야 전환이다
$baked = Join-Path $backend "output\pfbook.json"
if (-not (Test-Path $baked)) {
  Write-Host "  FAIL 적재물이 없습니다: $baked" -ForegroundColor Red
  Write-Host "       python backend\scripts\pf0\bookpipe_build.py 로 먼저 구우세요."
  exit 1
}
Write-Host ("  적재물 OK ({0:N0} KB)" -f ((Get-Item $baked).Length / 1KB))

# ① 지금 뭐가 떠 있나
$owner = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
         Select-Object -First 1 -ExpandProperty OwningProcess
if ($owner) {
  Write-Host "  :$Port 를 내립니다 (pid $owner)"
  Stop-Process -Id $owner -Force
  Start-Sleep -Seconds 3
}

# ③ 작업 트리에서 띄운다
$log = Join-Path $backend "backend.log"
$env:PYTHONUTF8 = "1"
$env:SAURON_DEMO_2026_12_03 = "1"
Remove-Item Env:\SAURON_DEV_LOCAL -ErrorAction SilentlyContinue
Start-Process -FilePath "cmd.exe" -WorkingDirectory $backend -WindowStyle Hidden `
  -ArgumentList "/s", "/c", """python"" -m uvicorn app.main:app --port $Port >> ""$log"" 2>&1"

$ok = $false
for ($i = 0; $i -lt 40; $i++) {
  Start-Sleep -Seconds 2
  try {
    $r = Invoke-WebRequest "http://127.0.0.1:$Port/api/health" -UseBasicParsing -TimeoutSec 5
    if ($r.StatusCode -eq 200) { $ok = $true; break }
  } catch { }
}
if (-not $ok) {
  Write-Host "  FAIL 안 떴습니다 — 되돌립니다. 로그: $log" -ForegroundColor Red
  & (Join-Path $PSScriptRoot "rollback_backend.ps1") -Port $Port
  exit 1
}
Write-Host "  OK  :$Port 가 $head 로 떴습니다" -ForegroundColor Green

# ④ 새 라우트가 **실제로** 사는지 — 전환의 뜻이 그것이다
try {
  $m = Invoke-WebRequest "http://127.0.0.1:$Port/api/pfbook/combined?cost=1.0" `
        -UseBasicParsing -TimeoutSec 20
  if ($m.StatusCode -ne 200) { throw "status $($m.StatusCode)" }
  Write-Host "  OK  /api/pfbook/combined 200"
} catch {
  Write-Host "  FAIL /api/pfbook 이 안 삽니다 ($_) — 되돌립니다" -ForegroundColor Red
  & (Join-Path $PSScriptRoot "rollback_backend.ps1") -Port $Port
  exit 1
}

Write-Host "  프리웜 …"
& (Join-Path $backend "prewarm.ps1") -Port $Port
if ($LASTEXITCODE -ne 0) { Write-Host "  (프리웜이 0 이 아닙니다 — 계속합니다)" -ForegroundColor Yellow }

if (-not $SkipSmoke) {
  Write-Host "  릴리스 스모크 …"
  & (Join-Path $backend "release_smoke.ps1") -Port $Port -ExpectFlagOn
  if ($LASTEXITCODE -ne 0) {
    Write-Host "  FAIL 스모크가 실패했습니다 — 되돌립니다" -ForegroundColor Red
    & (Join-Path $PSScriptRoot "rollback_backend.ps1") -Port $Port
    exit 1
  }
}

Write-Host ""
Write-Host "전환 끝 — :$Port = $branch ($head)" -ForegroundColor Green
Write-Host "되돌리려면:  .\scripts\rollback_backend.ps1"
exit 0
