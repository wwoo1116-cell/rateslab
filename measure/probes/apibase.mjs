/**
 * **화면이 어느 백엔드를 읽나** — 수를 믿기 전에 출처를 본다.
 *
 *   SAURON_URL=http://localhost:3100 CDP_PORT=9234 node measure/probes/apibase.mjs '/?g=portfolio'
 *
 * 까닭: `src/lib/apiBase.ts::DEV_FALLBACK_API_BASE` 가 `http://localhost:8200` 이라,
 * 그 포트에 남의 백엔드가 떠 있으면 **화면이 남의 수를 그린다**. 관문에서 겪은
 * 그 거짓말과 같은 꼴이고, 여기서는 더 나쁘다 — 사람이 그 수를 보고 판단한다.
 */
import { Session, newTab, sleep } from '../cdp.mjs';

const BASE = process.env.SAURON_URL || 'http://localhost:3200';
const url = process.argv[2] || '/?g=portfolio';

const tab = await newTab(`${BASE}${url}`);
const s = await Session.open(tab.webSocketDebuggerUrl, tab.id);
await s.send('Network.enable', {});
await s.send('Emulation.setDeviceMetricsOverride',
  { width: 1920, height: 911, deviceScaleFactor: 1, mobile: false });
await sleep(6000);
/* `Session` 이 이벤트를 `s.events` 에 모아 둔다 — 따로 리스너를 달 필요가 없다. */
const seen = new Map();
for (const m of s.events) {
  if (m.method !== 'Network.requestWillBeSent') continue;
  const u = m.params?.request?.url || '';
  if (!/\/api\//.test(u)) continue;
  try {
    const o = new URL(u).origin;
    seen.set(o, (seen.get(o) || 0) + 1);
  } catch { /* 주소를 못 읽는 프레임 하나가 측정을 멈추지 않는다 */ }
}
console.log(`== ${BASE}${url}`);
if (!seen.size) console.log('   /api/ 요청 없음 — 이 화면은 빌드된 자료만 읽습니다');
for (const [o, n] of [...seen.entries()].sort((a, b) => b[1] - a[1])) {
  console.log(`   ${o}   요청 ${n}건`);
}
await s.close();
