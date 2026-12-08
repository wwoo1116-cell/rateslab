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
  { id: 'release', what: '검사 버튼', cmd: 'npm', args: ['run', 'release:check'] },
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

const only = (process.argv.slice(2).join(',') || '')
  .split(',').map((s) => s.trim()).filter(Boolean);
const want = only.length ? GATES.filter((g) => only.some((o) => g.id.includes(o))) : GATES;

const pad = (s, n) => s + ' '.repeat(Math.max(0, n - [...s].length));
const rows = [];

for (const g of want) {
  const t0 = Date.now();
  process.stdout.write(`\n${'='.repeat(72)}\n== ${g.id} — ${g.what}\n${'='.repeat(72)}\n`);
  const r = spawnSync(g.cmd, g.args, { stdio: 'inherit', shell: process.platform === 'win32' });
  const secs = ((Date.now() - t0) / 1000).toFixed(0);
  const code = r.status ?? -1;
  const blocked = g.blockedCode != null && code === g.blockedCode;
  rows.push({ id: g.id, what: g.what, code, secs, blocked, needs: g.needs });
}

console.log(`\n${'='.repeat(72)}\n== 관문 요약 (출구 코드로만 판정)\n${'='.repeat(72)}`);
let bad = 0;
for (const r of rows) {
  const verdict = r.blocked ? 'BLOCKED' : r.code === 0 ? 'PASS' : 'FAIL';
  if (verdict !== 'PASS') bad += 1;
  console.log(
    `  ${pad(verdict, 8)} ${pad(r.id, 14)} ${pad(r.what, 18)} exit=${pad(String(r.code), 4)} ${r.secs}s`
    + (r.blocked ? `  — 못 돌았어요(${r.needs}). 돌지 않은 자는 증거가 아닙니다.` : ''),
  );
}
console.log(
  bad
    ? `\n관문 ${bad}/${rows.length} 가 빨강입니다 — 출하 금지.`
    : `\n관문 ${rows.length} 전부 초록입니다.`,
);
process.exit(bad ? 1 : 0);
