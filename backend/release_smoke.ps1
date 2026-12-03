# 생산 전환 **스모크** — 읽기 전용 [2026-12-03]
#
#   .\backend\release_smoke.ps1              # :8200 (생산)
#   .\backend\release_smoke.ps1 -Port 8250   # 개발 백엔드로 연습
#
# ★**쓰는 요청이 하나도 없다.** 전부 GET 이고, 백테스트도 `?positions=` 질의라
#  서버 상태를 안 바꾼다(`app/main.py::backtest` 의 그 설계 — 「a backtest is a
#  question, not a submission」). 그래서 "go" 전에 돌려도 안전하다.
#
# ⚠화면 쪽 점검은 이 스크립트가 못 한다 — 브라우저가 해야 한다. 끝에 사람이
#  눌러야 할 목록을 찍어 준다.
param(
  [int]$Port = 8200,
  # 깃발이 켜졌다고 **주장**만 하지 않는다 — 응답으로 확인한다.
  [switch]$ExpectFlagOn
)

$ErrorActionPreference = "Stop"
$base = "http://127.0.0.1:$Port"
$fail = 0
$t0 = Get-Date

function Say($ok, $what, $detail) {
  if ($ok) { Write-Host ("  OK   {0,-44} {1}" -f $what, $detail) }
  else     { Write-Host ("  FAIL {0,-44} {1}" -f $what, $detail) -ForegroundColor Red
             $script:fail++ }
}

Write-Host ""
Write-Host "== 스모크 : $base ==" -ForegroundColor Cyan

# ── 1. 헬스 ────────────────────────────────────────────────────────────────
try {
  $h = Invoke-RestMethod "$base/api/health" -TimeoutSec 20
  Say ($h.status -eq "ok") "헬스" "asof=$($h.asof) rows=$($h.rows) freshness=$($h.freshness.level)"
  Say ($h.freshness.level -eq "current") "자료 신선도" $h.freshness.level
} catch { Say $false "헬스" $_.Exception.Message }

# ── 2. 백테스트 세 북 — 프리웜 뒤 300ms 안쪽 ──────────────────────────────
# `prewarm.ps1` 의 $books 와 **같은 문자열**이다. 다르면 프리웜이 딴 북을 덥힌 것이다.
$books = @(
  @{ n = "3Y 단일";     s = "3Y,1,1e10,2024-12-02" },
  @{ n = "10Y 단일";    s = "10Y,-1,1e10,2024-12-02" },
  @{ n = "3s10s 두다리"; s = "3Y-10Y,1,1e10,2024-12-02" }
)
foreach ($b in $books) {
  try {
    $q = [uri]::EscapeDataString($b.s)
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $r = Invoke-RestMethod "$base/api/backtest?positions=$q" -TimeoutSec 60
    $sw.Stop()
    $ms = [int]$sw.ElapsedMilliseconds
    Say ($ms -lt 300) "백테스트 $($b.n)" "$ms ms"
    if ($ExpectFlagOn) {
      # 깃발 ON 의 **관측 가능한 사실**: 대사를 미뤘다고 응답이 말한다.
      Say ($r.PSObject.Properties.Name -contains "reconDeferred" -and $r.reconDeferred) `
          "  └ reconDeferred" "$($r.reconDeferred)"
    } else {
      Say (-not ($r.PSObject.Properties.Name -contains "reconDeferred")) `
          "  └ reconDeferred 없음(깃발 OFF)" "ok"
    }
  } catch { Say $false "백테스트 $($b.n)" $_.Exception.Message }
}

# ── 3. ★보간(df_linear_rate) 점수 자리 — 롤·포워드 ────────────────────────
# CLAUDE.md: 두 보간은 **노드에서 0.08bp 안**으로 같고 갈리는 것은 노드 «사이»다.
# 그래서 레벨이 아니라 **포워드**를 찍는다 — 그 사이를 읽는 수다.
# 3c2c0b8b 는 2026-10-28 부터 백엔드에 살아 있으므로 이 수는 **안 움직여야** 한다.
try {
  $f = Invoke-RestMethod "$base/api/forwards" -TimeoutSec 30
  $n = ($f | ConvertTo-Json -Depth 6).Length
  Say ($n -gt 100) "포워드 적재물" "$n 바이트 — 아래 수를 전환 전후로 견준다"
  Write-Host "       (전환 전후 같아야 하는 자리 — 손으로 적어 두세요)"
  $f | ConvertTo-Json -Depth 4 -Compress | Select-Object -First 1 |
    ForEach-Object { Write-Host ("       " + $_.Substring(0, [Math]::Min(220, $_.Length))) }
} catch { Say $false "포워드" $_.Exception.Message }

# ── 4. 탭 밖의 유일한 페이퍼 의존 ─────────────────────────────────────────
try {
  $null = Invoke-RestMethod "$base/api/paper/live" -TimeoutSec 60
  Say $true "Lab 실시간 IRS (/api/paper/live)" "응답함 (느려요 — 8초 안팎이 정상)"
} catch { Say $false "Lab 실시간 IRS" $_.Exception.Message }

# ── 끝 ────────────────────────────────────────────────────────────────────
$sec = [int]((Get-Date) - $t0).TotalSeconds
Write-Host ""
if ($fail -eq 0) { Write-Host "✓ 서버 쪽 스모크 통과 ($sec 초)" -ForegroundColor Green }
else             { Write-Host "✗ 서버 쪽 스모크 $fail 건 실패 ($sec 초)" -ForegroundColor Red }

Write-Host ""
Write-Host "── 사람이 브라우저로 볼 것 (이 스크립트가 못 한다) ──" -ForegroundColor Cyan
@(
  "Portfolio 탭이 **Portfolio Trading** 이다 (페이퍼 북 안 보임)",
  "  └ 백테스트: 비용 0.5x/1.0x/2.0x × A/C 에서 수가 바뀐다 · 폭포 막대 합 = 합계 · 낙폭 **음수**",
  "  └ 시뮬레이션: 「가장 깊은 낙폭」이 **가장 음수인** 케이스를 집는다 · 스톱 끔/켬이 수를 바꾼다",
  "Strategy → Momentum 새 판 — 재등록 **2026-11-30** 선 하나 · 2026-09-15 는 화면 어디에도 없다",
  "Strategy → Flow 새 판 — 칸 색이 백분위 · 칸을 누르면 아래 그림이 바뀐다",
  "Backtest → 일별 대사 서랍이 **찬다** (「굽고 있어요」 뒤)",
  "콘솔 에러 **0** · 1920x911 에서 창 스크롤 **없음**"
) | ForEach-Object { Write-Host "  [ ] $_" }
Write-Host ""
