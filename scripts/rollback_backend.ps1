# 백엔드 되돌리기 — :8200 을 **release-2026-12-03 코드**로 되돌린다 [2026-12-04].
#
#     .\scripts\rollback_backend.ps1
#
# ## 이 스크립트가 있는 까닭
#
# `switch_backend.ps1` 이 :8200 을 `revision-2026-12-04` 코드로 올린다. 그게
# 잘못되면 **되돌릴 길이 한 줄이어야** 한다 — 급할 때 git 을 손으로 만지면
# 작업 트리를 망친다.
#
# ## 어떻게 되돌리나 — **작업 트리를 안 건드린다**
#
# `git worktree` 로 release 커밋을 **딴 폴더**에 펴고 거기서 uvicorn 을 띄운다.
# 그래서:
#   - 지금 작업 트리(revision-2026-12-04)는 그대로다 — 커밋 안 된 수정도 안 잃는다
#   - 되돌린 뒤에도 개발을 계속할 수 있다
#   - `switch_backend.ps1` 을 다시 돌리면 앞판으로 돌아온다
#
# ⚠**환경 깃발을 여기서 직접 켠다.** `serve.ps1` 의 `SAURON_DEMO_2026_12_03` 줄은
#  오너의 **커밋 안 된 수정**이라 release 워크트리에는 없다. 그 줄에 기대면
#  되돌린 백엔드가 깃발 없이 떠서 화면이 조용히 달라진다.
param(
  [int]$Port = 8200,
  [string]$Ref = "release-2026-12-03"
)

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$work = Join-Path $env:TEMP "sauron-rollback-$Ref"

Write-Host "되돌리기 — :$Port 를 $Ref 코드로" -ForegroundColor Yellow

# ① release 코드를 펼 자리
if (-not (Test-Path (Join-Path $work "backend\app\main.py"))) {
  Write-Host "  워크트리를 만드는 중: $work"
  if (Test-Path $work) { Remove-Item $work -Recurse -Force }
  & git -C $repo worktree add -f $work $Ref | Out-Null
} else {
  Write-Host "  워크트리가 이미 있어요: $work"
}
$head = (& git -C $work rev-parse --short HEAD).Trim()
Write-Host "  $Ref = $head"

# ② 지금 떠 있는 것을 내린다
$owner = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
         Select-Object -First 1 -ExpandProperty OwningProcess
if ($owner) {
  Write-Host "  :$Port 를 내립니다 (pid $owner)"
  Stop-Process -Id $owner -Force
  Start-Sleep -Seconds 3
} else {
  Write-Host "  :$Port 에 떠 있는 것이 없어요"
}

# ③ release 코드로 띄운다. 깃발은 **여기서** 켠다(위 ⚠).
$log = Join-Path $work "backend\backend-rollback.log"
$py = "python"
$env:PYTHONUTF8 = "1"
$env:SAURON_DEMO_2026_12_03 = "1"
Remove-Item Env:\SAURON_DEV_LOCAL -ErrorAction SilentlyContinue
$backend = Join-Path $work "backend"
Start-Process -FilePath "cmd.exe" -WorkingDirectory $backend -WindowStyle Hidden `
  -ArgumentList "/s", "/c", """$py"" -m uvicorn app.main:app --port $Port >> ""$log"" 2>&1"

# ④ 살아났는지 **확인한다** — 띄웠다고 주장만 하지 않는다
$ok = $false
for ($i = 0; $i -lt 40; $i++) {
  Start-Sleep -Seconds 2
  try {
    $r = Invoke-WebRequest "http://127.0.0.1:$Port/api/health" -UseBasicParsing -TimeoutSec 5
    if ($r.StatusCode -eq 200) { $ok = $true; break }
  } catch { }
}
if ($ok) {
  Write-Host "  OK  :$Port 가 $Ref ($head) 로 떴습니다" -ForegroundColor Green
  Write-Host ""
  Write-Host "다음: 화면(rateslab.vercel.app)을 탭마다 눌러 보세요."
  Write-Host "Vercel 쪽도 되돌리려면 대시보드에서 Instant Rollback → ce4ce70."
  exit 0
} else {
  Write-Host "  FAIL :$Port 가 안 떴습니다 — 로그: $log" -ForegroundColor Red
  exit 1
}
