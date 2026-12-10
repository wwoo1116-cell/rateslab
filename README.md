# rateslab (sauron-v2)

원화 금리 데스크 화면. Next.js 프런트 + FastAPI 백엔드가 한 리포에 있다.
계산은 전부 백엔드가 한다. 백엔드 없이 프런트만 띄우면 화면이 비어 있다.

- 프런트: Vercel → https://rateslab.vercel.app
- 백엔드: 이 PC 의 :8200, Tailscale Funnel 로 공개
  → https://e110430.tailc7b701.ts.net/v2  (예비: `…ts.net:8443`)

## 실행

```sh
pnpm install
pnpm dev            # :3200
```

```powershell
powershell -ExecutionPolicy Bypass -File backend\serve.ps1 -Local   # :8200
```

프런트는 `NEXT_PUBLIC_API_BASE` 가 없으면 개발에서 `http://localhost:8200` 을 쓴다.

## 환경변수

이름만 `.env.example` 에 있다. 값은 없다.

| 이름 | 어디에 | 없으면 |
|---|---|---|
| `NEXT_PUBLIC_API_BASE` | Vercel 대시보드 | **프로덕션 빌드가 실패한다.** 백엔드 주소, 끝에 `/` 없이 |
| `BW_MYSQL_HOST/PORT/USER/PASSWORD/DB` | 백엔드 셸 (사용자 환경변수로 설정됨) | SQL 을 읽는 순간 죽는다 |
| `ECOS_API_KEY` | 백엔드 셸 (사용자 환경변수로 설정됨) | 조달 기준의 기준금리를 못 가져온다. 기본은 **기준금리 +10bp** 다 |
| `SAURON_ALLOWED_ORIGINS` | 백엔드 셸 | 로컬 개발 오리진만 허용. `rateslab*.vercel.app` 은 기본 정규식이 이미 허용 |
| `SAURON_TEST_BASE` | 백엔드 테스트 | `http://127.0.0.1:8200` |

## 게이트

```sh
pnpm build       # NEXT_PUBLIC_API_BASE 필요
pnpm vitest run
pnpm lint
```

각각 따로 돌린다(파이프로 이으면 종료코드가 가려진다). **build 를 먼저** —
`guards/production-env.test.ts` 가 빌드 산출 청크를 읽는다.

백엔드는 따로: `cd backend && python -m pytest -q`

## 맥북에서 — 가짜 자료로 디자인 일 하기

사내망에 못 닿는 맥북에서 **디자인·배치 일만** 한다. 진짜 수는 데스크 PC 에서만
난다. 코드는 GitHub 로 오가고 **자료는 데스크 PC 를 안 떠난다**.
규칙 두 줄은 `CLAUDE.md` §두 기계 규칙에 있다.

### 새 맥북 처음 한 번

```sh
# 1. Homebrew — 애플 실리콘은 /opt/homebrew 에 깔린다
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
echo 'eval "$(/opt/homebrew/bin/brew shellenv)"' >> ~/.zprofile
eval "$(/opt/homebrew/bin/brew shellenv)"

# 2. 도구 — git · Node 22 · pnpm · uv(파이썬)
brew install git node@22 pnpm uv
echo 'export PATH="/opt/homebrew/opt/node@22/bin:$PATH"' >> ~/.zprofile
eval "$(/opt/homebrew/bin/brew shellenv)"

# 3. Claude Code
npm install -g @anthropic-ai/claude-code

# 4. 확인 — 여기서 버전이 안 나오면 아래 단계가 조용히 틀린다
git --version && node -v && pnpm -v && uv --version
```

### 리포 받아서 돌리기

```sh
git clone https://github.com/wwoo1116-cell/rateslab.git
cd rateslab
git checkout mock-mode-2026-12-10

pnpm install --frozen-lockfile          # 프런트
uv venv && uv pip install -r backend/requirements.txt   # 백엔드(가짜 모드엔 적게 필요하다)
```

### 돌리기 — 창 둘

```sh
# 창 1 — 가짜 백엔드. 스위치가 없으면 503 으로 거절한다(가짜를 진짜라 내놓지 않으려고)
RATESLAB_MOCK=1 .venv/bin/python -m uvicorn app.mockapp:app \
  --app-dir backend --host 127.0.0.1 --port 8210

# 창 2 — 프런트. 주소를 **반드시** 적는다(기본값이 없다 — 아래 §왜 기본값이 없나)
echo 'NEXT_PUBLIC_API_BASE=http://localhost:8210' > .env.development.local
echo 'NEXT_PUBLIC_SAURON_DEMO_2026_12_03=1'      >> .env.development.local
pnpm dev -- -p 3100
```

열기: <http://localhost:3100/?g=all> — 화면 오른쪽 위에 **「가짜 자료」** 표식이
서야 한다. 안 서면 백엔드가 가짜 모드가 아니다(그 표식은 **백엔드에게 물어서**
적는다 — `src/ui/MockBadge.tsx` 머리).

### 관문 — 맥북에서 돌 것과 안 돌 것

```sh
pnpm test                                  # 단위·가드 — 돈다
RATESLAB_MOCK=1 pnpm e2e                   # playwright — 돈다
# 크롬을 디버그 포트로 띄우고(아래), 그 다음
RATESLAB_MOCK=1 SAURON_URL=http://localhost:3100 CDP_PORT=9234 \
  node measure/viewport911.mjs
RATESLAB_MOCK=1 SAURON_URL=http://localhost:3100 CDP_PORT=9234 \
  node measure/measure.mjs
```

크롬을 디버그 포트로(맥):

```sh
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless=new --remote-debugging-port=9234 \
  --user-data-dir=/tmp/rateslab-cdp about:blank
```

⛔**맥북에서 안 도는 것**: `pnpm release:check` 는 PowerShell 스크립트이고 **진짜
수**를 대사한다. 가짜 모드에서는 **건너뛰되 조용히 통과하지 않는다** — 데스크
전용이라고 적고 멈춘다. `npm run gate` 전체도 그 줄 때문에 데스크 전용이다.

### 왜 기본값이 없나 (`NEXT_PUBLIC_API_BASE`)

전에는 개발에서 `http://localhost:8200` 으로 **조용히** 떨어졌다. 그 포트에 다른
세션의 백엔드가 떠 있으면 **화면이 남의 수를 그린다** — 실제로 겪었다(Portfolio
「성과」가 남의 옛 북 `+7.43억 / −11.93억 / 0.62` 를 그리고 있었다). 그래서 지금은
주소를 말하지 않으면 **큰 소리로 멈춘다**. 백엔드 없이 껍데기만 보려면 빈 값을
**명시**한다(`NEXT_PUBLIC_API_BASE=`).

### 픽스처를 다시 만들려면 — **데스크 PC 에서만**

```sh
python backend/scripts/mock_fixtures.py --learn --base http://127.0.0.1:8210
python backend/scripts/mock_fixtures.py --gen
python backend/scripts/mock_fixtures.py --scan     # 진짜 값을 베꼈나 — 0 이어야 한다
```

`--learn` 은 **꼴만** 적고(값 없음), `--gen` 이 고정 씨앗으로 값을 짓는다.
`--scan` 은 「같은 자리 ∧ 특징적 ∧ **연속**」으로 베낌을 가린다 — 단순 동치는
우연이 8만 건 나오므로 자가 아니다(그 셈은 그 스크립트 머리에 적혀 있다).

## 알아 둘 것

- `.env.local` 에 값을 적지 말 것. `next build` 도 그 파일을 읽는다. 개발 전용
  값은 `.env.development.local` 에.
- `vercel link` 가 `.env.local` 을 만든다(OIDC 토큰). 지우면 된다. 안 지우면
  가드가 실패한다.
- `serve.ps1 -Local` 로 띄운 백엔드만 PID 쪽지를 남기고, 백엔드 테스트는 그
  쪽지가 있는 포트만 건드린다. 공개 서비스에 테스트가 도는 것을 막는다.
- Funnel 의 :443 루트(`/`)는 v1(swap-monitor→:8100)이 쓴다. v2 는 같은 443 의
  **`/v2` 경로**에 얹혀 있고, Tailscale 이 접두사를 벗겨서 넘긴다. 443 이라
  포트를 막는 망에서도 열린다. `:8443` 도 같은 백엔드를 물고 있는 예비 주소다.
- 백엔드는 `SauronV2Backend` 예약 태스크가 로그인 때 띄운다. `BW_MYSQL_*` 는
  사용자 환경변수라 태스크가 물려받는다.

## 파일

| | |
|---|---|
| `src/lib/apiBase.ts` | 백엔드 주소가 정해지는 곳 |
| `src/lib/staticPaths.ts` | 모든 API URL |
| `backend/app/cors.py` | 허용 오리진 |
| `backend/app/main.py` | 라우트 |
| `guards/` | 소스·산출물 검사 |
| `BACKEND.md` | 백엔드는 braveworld 복사본이다. 차이 목록 |
| `HANDOFF-*.md` | 레인별 인계 |
