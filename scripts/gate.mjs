/**
 * **출하 관문 — 다섯을 출구 코드로만 읽는다** [OWNER 2026-12-08].
 *
 *   npm run gate            다섯 전부
 *   npm run gate -- test,measure   이름 조각으로 추려서
 *
 * ## 왜 이 파일이 생겼나
 *
 * 관문이 다섯 개로 흩어져 있었고, 그중 둘이 출하 커밋에서 **빨강인 채로 아무도
 * 안 보고 있었다**(`npm run measure` 실패 24건 · `playwright` 4 실패). 그리고
 * 그 사실을 내가 **글리프를 grep 해서** 세다가 틀렸다 — `✖` 를 셌는데 자는
 * `✘` 를 찍고 있어서 「전부 초록」이라고 보고했다. 수를 글자에서 읽으면 글자가
 * 바뀌는 날 조용히 거짓이 된다.
 *
 * ⇒ 이 파일은 **출구 코드만** 읽는다. 출력은 사람이 보라고 흘려보낼 뿐,
 *   판정에 쓰지 않는다.
 *
 * ## 「못 돌았다」와 「화면이 깨졌다」는 다른 실패다
 *
 * `measure.mjs` 는 크롬에 못 붙으면 **2** 로 죽는다. 그걸 화면 결함과 같이
 * 세면, 크롬을 안 띄운 사람이 「화면 24개가 깨졌다」를 받는다. 그래서 2 는
 * `BLOCKED` 로 따로 적고, 그 자체로 관문은 실패시킨다(돌지 않은 자는 증거가
 * 아니다 — 초록으로 넘기지 않는다).
 */
import { spawnSync } from 'node:child_process';

const GATES = [
  { id: 'test', what: '단위·가드', cmd: 'npm', args: ['test'] },
  {
    id: 'release',
    what: '검사 버튼',
    /* ★`release:check` 는 **백엔드를 잰다** — 기본 포트가 `:8200` 이고, 그 포트에
       남의 백엔드가 떠 있으면 「라이브 API 대 내가 구운 파일」을 비교해 **거짓
       FAIL** 을 낸다. 실측 2026-12-09: `rv 271,957,491 vs 276,446,776 ·
       mr 446,717,188 vs 519,340,012 · momentum 70,182,910 vs 171,712,437` — 왼쪽은
       남의 :8200(메인 작업트리의 옛 pfbook), 오른쪽은 내가 구운 파일이었다.
       `-Port` 를 내 백엔드로 돌리자 그 FAIL 이 사라졌다.
       그래서 포트를 **env 로 받는다**. 안 주면 종전 그대로 :8200 이라 판정이
       안 바뀐다(이 블록은 기본 동작을 한 자도 안 건드린다). */
    cmd: 'powershell',
    args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/release_check.ps1',
      '-Port', String(process.env.SAURON_API_PORT || 8200)],
    needs: `백엔드 :${process.env.SAURON_API_PORT || 8200}`,
    /* ★이 줄은 **진짜 수를 대사한다** — 가짜 모드에서는 돌 수가 없다.
       그런데 **조용히 통과시키지 않는다**: 안 돈 것을 초록으로 적으면 맥북에서
       「관문 다섯 초록」을 보고 출하할 수 있게 된다. `DESK-ONLY` 로 따로 적고
       관문 전체를 **실패**시킨다 — 돌지 않은 자는 증거가 아니다. */
    deskOnly: true,
  },
  {
    id: 'viewport911',
    what: '1920×911 전수',
    cmd: 'node',
    args: ['measure/viewport911.mjs'],
    needs: 'dev 서버 + 크롬 :9222',
  },
  {
    id: 'measure',
    what: '폭 셋 × 배색 둘',
    cmd: 'node',
    args: ['measure/measure.mjs'],
    needs: 'dev 서버 + 크롬 :9222',
    blockedCode: 2,
  },
  { id: 'e2e', what: 'playwright', cmd: 'npx', args: ['playwright', 'test'], needs: 'dev 서버' },
];

/**
 * ## 무엇을 쟀는지 머리에 적는다 [OWNER 2026-12-09]
 *
 * 전에는 `spawnSync` 가 env 를 **물려받기만** 했다. 셸에서 `SAURON_URL`·`CDP_PORT`
 * 를 export 하지 않으면 자들이 기본값(`localhost:3200` · `9222`)으로 조용히
 * 떨어지고, 관문은 **남의 서버를 남의 크롬으로 재서 내 결과라고 적는다**.
 * 가장 비싼 거짓말의 꼴이라 — 한 번 고르고, 머리에 적고, env 로 **명시해서**
 * 넘긴다. 판정은 그대로 출구 코드다(이 블록은 아무 판정도 안 바꾼다).
 */
const SAURON_URL = process.env.SAURON_URL || 'http://localhost:3200';
const CDP_PORT = String(process.env.CDP_PORT || 9222);
const API_PORT = String(process.env.SAURON_API_PORT || 8200);
const GATE_ENV = { ...process.env, SAURON_URL, CDP_PORT, SAURON_API_PORT: API_PORT };

async function browserBuild() {
  try {
    const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return `HTTP ${r.status}`;
    const j = await r.json();
    return `${j.Browser} (${j['WebKit-Version'] ? 'webkit ' + j['WebKit-Version'] : 'protocol ' + j['Protocol-Version']})`;
  } catch (e) {
    return `못 붙었어요 — ${e.name}`;
  }
}

async function serverCommit() {
  try {
    const r = await fetch(`http://127.0.0.1:${API_PORT}/api/health`, { signal: AbortSignal.timeout(6000) });
    if (!r.ok) return `HTTP ${r.status}`;
    const j = await r.json();
    return j.commit || j.sha || j.asof || 'health 에 커밋/asof 가 없어요';
  } catch (e) {
    return `못 붙었어요 — ${e.name}`;
  }
}

const only = (process.argv.slice(2).join(',') || '')
  .split(',').map((s) => s.trim()).filter(Boolean);
const want = only.length ? GATES.filter((g) => only.some((o) => g.id.includes(o))) : GATES;

const pad = (s, n) => s + ' '.repeat(Math.max(0, n - [...s].length));
const rows = [];

console.log(`${'='.repeat(72)}\n== 무엇을 재나\n${'='.repeat(72)}`);
console.log(`  프런트   ${SAURON_URL}`);
console.log(`  백엔드   :${API_PORT}  ${await serverCommit()}`);
console.log(`  브라우저 :${CDP_PORT}  ${await browserBuild()}`);
console.log(`  관문     ${want.map((g) => g.id).join(', ')}`);

/** 가짜 모드 — 진짜 수를 대사하는 줄은 돌 수 없다. `backend/app/mock.py` 머리. */
const MOCK = process.env.RATESLAB_MOCK === '1';

for (const g of want) {
  const t0 = Date.now();
  process.stdout.write(`\n${'='.repeat(72)}\n== ${g.id} — ${g.what}\n${'='.repeat(72)}\n`);
  if (MOCK && g.deskOnly) {
    console.log(`  건너뜁니다 — 이 줄은 **진짜 수를 대사**합니다(데스크 전용).`);
    console.log(`  가짜 모드에서는 돌 수 없고, 초록으로도 적지 않습니다.`);
    console.log(`  데스크 PC 에서 RATESLAB_MOCK 을 끄고 돌리세요.`);
    rows.push({ id: g.id, what: g.what, code: -2, secs: '0', desk: true, needs: g.needs });
    continue;
  }
  const r = spawnSync(g.cmd, g.args, {
    stdio: 'inherit', shell: process.platform === 'win32', env: GATE_ENV,
  });
  const secs = ((Date.now() - t0) / 1000).toFixed(0);
  const code = r.status ?? -1;
  const blocked = g.blockedCode != null && code === g.blockedCode;
  rows.push({ id: g.id, what: g.what, code, secs, blocked, needs: g.needs });
}

console.log(`\n${'='.repeat(72)}\n== 관문 요약 (출구 코드로만 판정)\n${'='.repeat(72)}`);
let bad = 0;
for (const r of rows) {
  const verdict = r.desk ? 'DESK-ONLY' : r.blocked ? 'BLOCKED' : r.code === 0 ? 'PASS' : 'FAIL';
  if (verdict !== 'PASS') bad += 1;
  console.log(
    `  ${pad(verdict, 8)} ${pad(r.id, 14)} ${pad(r.what, 18)} exit=${pad(String(r.code), 4)} ${r.secs}s`
    + (r.blocked ? `  — 못 돌았어요(${r.needs}). 돌지 않은 자는 증거가 아닙니다.` : '')
    + (r.desk ? `  — 가짜 모드에서는 못 돕니다(진짜 수 대사). 데스크 PC 에서 돌리세요.` : ''),
  );
}
console.log(
  bad
    ? `\n관문 ${bad}/${rows.length} 가 초록이 아닙니다 — 출하 금지.${MOCK ? ' (가짜 모드예요 — 출하 판정은 데스크 PC 에서만 납니다.)' : ''}`
    : `\n관문 ${rows.length} 전부 초록입니다.`,
);
process.exit(bad ? 1 : 0);
