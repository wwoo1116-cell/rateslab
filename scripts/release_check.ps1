# 출시 점검 — **검사 버튼** [2026-12-04].

#

#     .\scripts\release_check.ps1

#     npm run release:check

#     .\scripts\release_check.ps1 -PreviewUrl https://rateslab-xxxx.vercel.app

#

# 줄마다 PASS/FAIL 을 찍고, **전부 PASS 일 때만 종료코드 0** 이다.

# 읽기 전용이다 — GET 만 던진다. 운영 중에 눌러도 안전하다.

#

# ## 왜 「주장」이 아니라 「응답」을 보나

#

# 이 리포가 이미 그 규율을 쓴다(`release_smoke.ps1` 의 `-ExpectFlagOn`:

# 「깃발이 켜졌다고 주장만 하지 않는다 — 응답으로 확인한다」). 여기도 같다:

# 적재물이 있다고 믿지 않고 **수를 꺼내 산수로 검사한다**

# (비중 합 100 · 순 DV01 이 ±3,000만 안 · MR 다리 존재 · 비용 분해 존재).

param(

  [int]$Port = 8200,

  [string]$FunnelUrl = "https://e110430.tailc7b701.ts.net/v2",

  [string]$PreviewUrl = ""

)



$ErrorActionPreference = "Continue"

$base = "http://127.0.0.1:$Port"

$fail = 0

$n = 0



function Say($ok, $what, $detail) {

  $script:n++

  if ($ok) { Write-Host ("  PASS {0,-42} {1}" -f $what, $detail) -ForegroundColor Green }

  else { $script:fail++; Write-Host ("  FAIL {0,-42} {1}" -f $what, $detail) -ForegroundColor Red }

}



function GetJson($url, $sec = 60) {

  try {

    $r = Invoke-WebRequest $url -UseBasicParsing -TimeoutSec $sec

    return @{ ok = ($r.StatusCode -eq 200); status = $r.StatusCode

              body = ($r.Content | ConvertFrom-Json) }

  } catch {

    return @{ ok = $false; status = -1; err = $_.Exception.Message }

  }

}



Write-Host ""

Write-Host "== 출시 점검 : $base ==" -ForegroundColor Cyan

$t0 = Get-Date



# ── 1. 백엔드가 살아 있나 · 무슨 코드인가 ──────────────────────────────────

$h = GetJson "$base/api/health"

Say $h.ok "헬스" $(if ($h.ok) { "asof=$($h.body.asof) rows=$($h.body.rows) freshness=$($h.body.freshness.level)" } else { $h.err })



$repo = Split-Path -Parent $PSScriptRoot

$headSha = (& git -C $repo rev-parse --short HEAD).Trim()

$branch = (& git -C $repo rev-parse --abbrev-ref HEAD).Trim()

# ★작업 트리의 커밋이지 **떠 있는 프로세스의 커밋이 아니다.** 백엔드는 제 커밋을

#  안 알려 준다 — 대신 새 라우트의 존재로 「새 코드인가」를 가른다(아래).

Say $true "작업 트리" "$branch ($headSha)"



# ── 2. 새 끝점 — 있고, 수가 말이 되나 ─────────────────────────────────────

$c = GetJson "$base/api/pfbook/combined?cost=1.0"

Say $c.ok "/api/pfbook/combined 200" $(if ($c.ok) { "asof=$($c.body.asof)" } else { "$($c.status) $($c.err)" })



if ($c.ok) {

  $rows = $c.body.allocation.rows

  $sum = 0.0; foreach ($r in $rows) { $sum += [double]$r.final }

  # 천장에 걸려 아무도 못 받은 몫이 남을 수 있다 — 합이 1 **이하**이고 0 보다 커야 한다

  Say (($sum -gt 0.5) -and ($sum -le 1.0001)) "배분 합이 100% 이하 · 0 초과" ("{0:P1}" -f $sum)



  $m = $c.body.monthly

  $colOk = $true; $worst = ""

  for ($i = 0; $i -lt $m.columns.Count; $i++) {

    $s = [double]$m.rows.rv[$i] + [double]$m.rows.mr[$i] + [double]$m.rows.momentum[$i]

    if ([math]::Abs($s - 1.0) -gt 0.01) { $colOk = $false; $worst = "$($m.columns[$i])=$('{0:P1}' -f $s)" }

  }

  Say $colOk "월별 비중이 열마다 합 100%" $(if ($colOk) { "$($m.columns.Count) 열" } else { $worst })





  # v2: net 줄은 없어졌다 — 북 전체 DV01 = RV + 오버레이, 천장 6,000만.

  #     오버레이 단독 한도는 아래 2c 가 따로 잰다.

  $bd = $c.body.bookDv01

  $bdOk = $bd -and ([math]::Abs([double]$bd.total) -le [double]$bd.limit)

  Say $bdOk "북 전체 DV01 이 6,000만/bp 안" $(if ($bd) { "RV {0:N0} + 오버레이 {1:N0} = {2:N0} / {3:N0}" -f [double]$bd.rv, [double]$bd.overlay, [double]$bd.total, [double]$bd.limit } else { "bookDv01 칸이 없어요" })

  $legs = $c.body.limits.mrLegs

  # ★이 줄을 **BSS 에서 걸리게** 재조준했다 [OWNER 2026-12-10].
  #
  #  종전에는 「다리가 한 개 이상 있다」만 봤고, `mr_tenor_legs` 가 테너
  #  바구니를 **서명합**으로 모았다. BSS 한 건은 같은 테너의 반대 방향 둘이라
  #  그 합이 **정확히 0** 이 되어 다리가 하나도 안 실렸다 — 그래서 MR 을 BSS 로
  #  좁힌 날 이 줄이 「없음」으로 빨개졌고, 더 나쁜 것은 **테너 다리 한도가
  #  한 번도 안 걸리고 있었다**는 사실이다(실측: 세 비용 배수 전부 legs=0,
  #  MR 비중이 0.625 로 무검열).
  #
  #  이제 바구니는 총량(Σ|다리|)이고, 그래서 이 줄은 셋을 본다:
  #    ① 다리가 실린다  ② 전부 **양수**(상쇄가 없었다는 증거)
  #    ③ 전부 **한도 안**  — 한도 값은 한 자도 안 바꿨다.
  #  실측 2026-12-10: `2Y 30,000,000 / 30,000,000 = 100.0%` 로 **딱 걸려서**
  #  MR 비중이 0.625 → 0.4185 로 깎였다(위험 예산 20.65%p 가 unused 로 남았다).
  $legOk = $legs -and $legs.Count -ge 1
  $legGross = $legOk -and -not ($legs | Where-Object { [double]$_.dv01 -le 0 })
  $legOver = @($legs | Where-Object { [math]::Abs([double]$_.dv01) -gt [double]$_.limit })
  $legWorst = if ($legOk) { ($legs | ForEach-Object { [math]::Abs([double]$_.dv01) / [double]$_.limit } | Measure-Object -Maximum).Maximum } else { 0 }
  Say ($legOk -and $legGross -and $legOver.Count -eq 0) "MR 테너 다리가 한도 안에 실린다" $(if ($legOk) { "{0} 다리 · 최대 {1:P1} of 한도 · 전부 총량>0 {2}" -f $legs.Count, $legWorst, $(if ($legGross) { "예" } else { "**아니오 — 상쇄가 남았어요**" }) } else { "없음 — 바구니가 상쇄됐어요(서명합 버그)" })



  $legOk = $true

  foreach ($l in $legs) { if ([math]::Abs([double]$l.dv01) -gt [double]$l.limit) { $legOk = $false } }

  Say $legOk "MR 다리가 전부 한도 안" $(if ($legOk) { "OK" } else { "한도 초과 다리가 있어요" })

}



$meta = GetJson "$base/api/pfbook/meta"

$hasCost = $false

if ($meta.ok) {

  $full = GetJson "$base/api/pfbook/combined?cost=2.0"

  Say $full.ok "비용 2.0x 도 200" $(if ($full.ok) { "Calmar=$($full.body.kpi.calmar)" } else { $full.err })

}

# 비용 분해는 구운 파일에 있다 — 끝점이 아니라 파일로 확인한다

$baked = Join-Path $repo "backend\output\pfbook.json"

if (Test-Path $baked) {

  $pb = Get-Content $baked -Raw -Encoding UTF8 | ConvertFrom-Json

  $hasCost = $null -ne $pb.costs -and $null -ne $pb.costs."1.0".book

  Say $hasCost "비용 분해가 적재물에 있다" $(if ($hasCost) { "rv/mr/momentum 총·순·회전" } else { "costs 칸이 없어요" })

  Say ($null -ne $pb.scale) "척도 상수가 적혀 있다" $(if ($pb.scale) { "BOOK_SCALE $($pb.scale.bookScale)x · 시장 σ $($pb.scale.marketSigmaBp)bp" } else { "없음" })

} else {

  Say $false "적재물 파일" "$baked 가 없어요"

}



foreach ($k in @("rv", "mr", "momentum")) {

  $s = GetJson "$base/api/pfbook/strategy/$k`?cost=1.0"

  Say $s.ok "/api/pfbook/strategy/$k 200" $(if ($s.ok) { "최종위험 {0:P1}" -f [double]$s.body.header.finalRisk } else { "$($s.status)" })

}



# ── 2b. 2026-12-04 디자인/숫자 패스가 건 네 가지 ──────────────────────────

#

# 오너가 이름을 지정한 줄들이다. 「고쳤다」는 주장 대신 **적재물의 수**로 잰다.

if (Test-Path $baked) {

  $pb2 = Get-Content $baked -Raw -Encoding UTF8 | ConvertFrom-Json

  $rv = $pb2.strategy.rv."1.0".rv



  # (1) RV 에 IRS 레그가 없다 — 무헤지 현금 크레딧 북

  $irs = @($rv.holdings | Where-Object { $_.key -like "IRS:*" -or $_.kind -like "*IRS*" })

  # P1: 크레딧 잔존만기는 3년을 넘지 않는다(5Y/10Y 금지).
  $rvH = $pb2.strategy.rv."1.0".rv.holdings
  # ★단위를 읽는다 [고침 2026-12-08]. `9M` 은 **9개월(0.75년)**이고 9년이 아니다 —
  #  수만 뽑아 쓰던 옛 줄은 짧은 칸을 쥔 북을 전부 「3년 초과」로 읽었다.
  #  문턱은 그대로 3년이다.
  $longOnes = @($rvH | Where-Object {
      $m = [regex]::Match([string]$_.tenor, '([0-9.]+)\s*([MY])')
      $yrs = if ($m.Success) { if ($m.Groups[2].Value -eq 'M') { [double]$m.Groups[1].Value / 12.0 } else { [double]$m.Groups[1].Value } } else { 0.0 }
      $yrs -gt 3.0001 })
  Say ($longOnes.Count -eq 0) "RV 만기 ≤ 3Y" $(if ($longOnes.Count) { ($longOnes | ForEach-Object { $_.tenor }) -join ' ' } else { "{0}종목 전부 3년 이하" -f $rvH.Count })

  # P1: 평균 듀레이션 0.8~1.2년 (DV01 ≈ 1,000만/bp 가 그 결과다).
  $dur = [double]$pb2.combined."1.0".rvBook.durationY
  $durOk = ($dur -ge 0.8) -and ($dur -le 1.2)
  Say $durOk "RV 평균 듀레이션 0.8~1.2Y" $("{0:N2}년 · DV01 {1:N0}원/bp" -f $dur, [double]$pb2.combined."1.0".rvBook.dv01)

  Say ($irs.Count -eq 0) "RV 에 IRS 레그 없음" $(if ($irs.Count) { "$($irs.Count) 개 남아 있어요" } else { "보유 $($rv.holdings.Count) 줄 전부 현금 채권" })



  # (2) 크레딧은 100억 단위 — 장수가 정수고 명목이 100억의 배수

  $bad = @($rv.holdings | Where-Object { [math]::Abs([double]$_.amount % 1e10) -gt 1 })

  Say ($bad.Count -eq 0) "크레딧 100억 단위" $(if ($bad.Count) { "$($bad.Count) 줄이 100억 배수가 아니에요" } else { "전부 100억의 배수" })



  # (3) 전략 기여 합 = 결합 손익 (대사)

  $br = $pb2.combined."1.0".bridge

  $resOk = $br -and ([math]::Abs([double]$br.residual) -lt 1e7)   # 0.1억 안

  Say $resOk "전략 기여 합 = 결합 손익" $(if ($br) { "잔차 {0:N0} 원" -f [double]$br.residual } else { "bridge 칸이 없어요" })

  # (3b) ★신호 탭의 「연손익」이 **대사의 그 칸과 같은 수**인가 [OWNER 2026-12-07].
  #
  # 화면이 대사를 글자로 세우게 됐으므로(Backtest 「성과」 패널), 그 항이
  # 신호 탭의 머리 수와 어긋나면 **한 제품이 자기를 반박한다**. 둘은 서로
  # 다른 끝점에서 오므로(대사는 /combined, 머리는 /strategy/{k}) 여기서 맞춘다.
  $tabGap = @()
  foreach ($k in @("rv", "mr", "momentum")) {
    $sp = GetJson "$base/api/pfbook/strategy/$k"
    $head = if ($sp.ok) { [double]$sp.body.header.annualPnl } else { [double]::NaN }
    $brg  = [double]$br.contributions.$k
    if ([math]::Abs($head - $brg) -gt 1) { $tabGap += ("{0} {1:N0} vs {2:N0}" -f $k, $head, $brg) }
  }
  Say ($tabGap.Count -eq 0) "신호 탭 연손익 = 대사의 그 칸" $(if ($tabGap.Count) { $tabGap -join " · " } else { "셋 다 원 단위로 일치" })

  # (3c) 대사가 **수로** 더해진다 — 신호 합 − 비용 = 결합.
  $addOk = $br -and ([math]::Abs(([double]$br.sumContrib - [double]$br.bookCost) - [double]$br.combined) -lt 1)
  Say $addOk "대사가 더해진다 (합 − 비용 = 결합)" $(if ($br) { "{0:N0} - {1:N0} = {2:N0}" -f [double]$br.sumContrib, [double]$br.bookCost, [double]$br.combined } else { "-" })



  # (4) 비용 비중이 알약 결과와 맞는가 — 0.5x~2.0x 가 함의하는 비용과 견준다

  $cb = $pb2.combined."1.0".costBreakdown

  $p05 = [double]$pb2.combined."0.5".kpi.annualPnl

  $p20 = [double]$pb2.combined."2.0".kpi.annualPnl

  # 비용이 선형이면 (0.5x - 2.0x) 손익차 = 1.5 x 연비용

  $impliedCost = ($p05 - $p20) / 1.5

  $shown = if ($cb) { [double]$cb.ownCost + [double]$cb.bookCost } else { 0 }

  $costOk = $cb -and $impliedCost -gt 0 -and ([math]::Abs($shown - $impliedCost) / $impliedCost -lt 0.25)

  Say $costOk "비용 비중 = 알약 결과와 일치" ("표시 {0:N2}억 vs 알약이 함의 {1:N2}억" -f ($shown/1e8), ($impliedCost/1e8))

}



# ── 2c. v2 전제 [OWNER D-16] ──────────────────────

#

# RV 는 **상시 캐리 북**이고 오버레이(MR+Momentum)만 배분기가 건드린다.

# 주장이 아니라 **적재물의 수**로 잴다.

if (Test-Path $baked) {

  $pb3 = Get-Content $baked -Raw -Encoding UTF8 | ConvertFrom-Json

  $c3 = $pb3.combined."1.0"



  # (1) RV 10장 상시 보유

  $rb = $c3.rvBook

  $lotsOk = $rb -and [int]$rb.lots -eq 10

  Say $lotsOk "RV 10장 상시 보유" $(if ($rb) { "{0}장 · {1:N0}억 · DV01 {2:N0}원/bp" -f [int]$rb.lots, ([double]$rb.notional/1e8), [double]$rb.dv01 } else { "rvBook 칸이 없어요" })



  # (2) RV DV01 은 **천장**과 **설계 목표** 둘을 받는다.
  #
  # 3,000만은 천장이지 목표가 아니다 — 목표는 1,000억 × 듀레이션 1년 ≈ **1,000만/bp**
  # 이다(오너의 RV 전제: 상시 캐리 · 만기 ≤3Y · 평균 듀레이션 1년). 옛 「3,000만
  # ±15%」 한 줄은 그 전제와 산술적으로 양립하지 않아 늘 FAIL 이었다. 3080ff36 이
  # 천장으로 바꾸려다 **이 파일을 통째로 그 한 줄로 덮었다**(155바이트) — 그 잃은
  # 수정이 아래 첫 줄이고, 목표 줄을 **더해** 느슨해지지 않게 했다.

  $dvCeil = $rb -and ([math]::Abs([double]$rb.dv01) -le 30000000)
  $dvTgt  = $rb -and ([math]::Abs([double]$rb.dv01 - 10000000) / 10000000 -lt 0.15)

  Say $dvCeil "RV DV01 이 천장 3,000만 안" $(if ($rb) { "{0:N0}원/bp" -f [double]$rb.dv01 } else { "-" })
  Say $dvTgt "RV DV01 ≈ 설계목표 1,000만 (±15%)" $(if ($rb) { "{0:N0}원/bp · 듀레이션 {1:N2}년" -f [double]$rb.dv01, [double]$rb.durationY } else { "-" })

  # (2c) ★쥔 북이 **언제 정해졌나** + 한 종목 절반 천장 [OWNER 2026-12-08].
  #
  # 보유는 「마지막으로 끝난 월 결정」의 것이다. 그 날짜가 없으면 화면이
  # 「이 수가 언제 것인가」를 말할 수 없고, 되돌려 출하한 날 12-04 처럼
  # 오늘 것으로 읽힌다.
  $asofOk = $rb -and $rb.asof
  $shareOk = $rb -and ($rb.maxShare -eq $null -or [double]$rb.maxShare -le 0.5000001)
  Say ($asofOk -and $shareOk) "RV 보유: 결정일 있고 한 종목 절반 이하" $(if ($rb) { "결정일 {0} · 최대비중 {1}" -f $rb.asof, $rb.maxShare } else { "-" })

  # (2d) 잠정 북 **계약** — 문턱이 아니라 「제대로 서 있나」를 본다(머리 주석).
  $pv = $rb.provisional
  if ($pv) {
    $pvOk = $pv.asof -and $pv.note -and ($pv.lotsTotal -ne $null) -and ($pv.avgDuration -ne $null)
    Say $pvOk "잠정 북이 기준일·확정시점과 함께 선다" $("{0} · {1} · {2}장 · 평균 {3:N2}년{4}" -f $pv.asof, $pv.note, [int]$pv.lotsTotal, [double]$pv.avgDuration, $(if ($pv.shortfall) { " · 모자람: " + $pv.shortfall } else { "" }))
  } else {
    Say $true "잠정 북 없음 (달이 끝났어요)" "현재 보유가 그 달의 확정 북이에요"
  }



  # (3) 오버레이 순 한도 ±3,000만

  $ov = $c3.overlay

  $ovOk = $ov -and ([math]::Abs([double]$ov.net) -le [double]$ov.limit)

  Say $ovOk "오버레이 순 한도 ±3,000만" $(if ($ov) { "순 {0:N0} / 한도 {1:N0} 원/bp" -f [double]$ov.net, [double]$ov.limit } else { "overlay 칸이 없어요" })



  # (4) 전략 손익 합 = 결합 손익 — **세 알약 모두**

  $allOk = $true; $worstTxt = ""

  foreach ($ck in @("0.5","1.0","2.0")) {

    $br = $pb3.combined.$ck.bridge

    if (-not $br) { $allOk = $false; $worstTxt = "bridge 없음"; continue }

    if ([math]::Abs([double]$br.residual) -gt 1e7) {

      $allOk = $false

      $worstTxt = "{0}x 잔차 {1:N0}원" -f $ck, [double]$br.residual

    }

  }

  Say $allOk "전략 손익 합 = 결합 손익 (세 알약)" $(if ($allOk) { "잔차 0" } else { $worstTxt })



  # (5) 탭 KPI 가 **같은 기여 계열**을 읽는다

  $sumTab = 0.0; $haveTabs = $true

  foreach ($k in @("rv","mr","momentum")) {

    $h = $pb3.strategy.$k."1.0".header

    if (-not $h) { $haveTabs = $false; break }

    $sumTab += [double]$h.contribution

  }

  $tabOk = $haveTabs -and $c3.bridge -and ([math]::Abs($sumTab - [double]$c3.bridge.sumContrib) -lt 1e7)

  Say $tabOk "탭 KPI = 같은 기여 계열" $(if ($haveTabs) { "탭 합 {0:N2}억 vs 대사 {1:N2}억" -f ($sumTab/1e8), ([double]$c3.bridge.sumContrib/1e8) } else { "contribution 칸이 없어요" })

}



# ── 3. 옛 끝점 — 그대로 산다 ──────────────────────────────────────────────

$old = @("/api/instruments", "/api/forwards", "/api/volatility", "/api/universe",

         "/api/wall/summary", "/api/cashbond/instruments", "/api/paper",

         "/api/rv/analysis", "/api/mr/board", "/api/momentum/board",

         "/api/flow/board", "/api/scenario/anchors")

$oldBad = @()

foreach ($p in $old) {

  $r = GetJson "$base$p" 120

  if (-not $r.ok) { $oldBad += "$p($($r.status))" }

}

Say ($oldBad.Count -eq 0) "옛 끝점 $($old.Count) 개가 전부 200" $(if ($oldBad.Count) { ($oldBad -join " ") } else { "회귀 없음" })



# ── 4. 프리웜이 먹었나 — **두 번째가 빨라야** 데운 것이다 ──────────────────

$p1 = Measure-Command { GetJson "$base/api/momentum/board" 120 | Out-Null }

Say ($p1.TotalMilliseconds -lt 3000) "프리웜 (momentum/board 재호출)" ("{0:N0} ms" -f $p1.TotalMilliseconds)



# ── 5. Funnel 로 밖에서 닿나 ──────────────────────────────────────────────

$f = GetJson "$FunnelUrl/api/health" 60

Say $f.ok "Funnel 닿음" $(if ($f.ok) { "$FunnelUrl" } else { "$($f.err)" })

$fp = GetJson "$FunnelUrl/api/pfbook/meta" 60

Say $fp.ok "Funnel 로 새 끝점도 닿음" $(if ($fp.ok) { "generated=$($fp.body.generated)" } else { "$($fp.err)" })



# ── 6. 프리뷰 화면 ────────────────────────────────────────────────────────

if ($PreviewUrl) {

  $pv = GetJson $PreviewUrl 60

  Say $pv.ok "프리뷰 화면이 뜬다" $PreviewUrl

} else {

  Write-Host ("  SKIP {0,-42} {1}" -f "프리뷰", "-PreviewUrl 을 안 줬어요 (대시보드에서 주소를 받아 다시 도세요)") -ForegroundColor Yellow

}



# ── 끝 ────────────────────────────────────────────────────────────────────

$sec = [int]((Get-Date) - $t0).TotalSeconds

Write-Host ""

if ($fail -eq 0) {

  Write-Host "전부 PASS ($n 줄 · $sec 초) — 누를 준비가 됐어요." -ForegroundColor Green

  exit 0

} else {

  Write-Host "FAIL $fail / $n 줄 ($sec 초) — 누르지 마세요." -ForegroundColor Red

  exit 1

}

