/**
 * **화면이 부르는데 픽스처가 없는 끝점**을 뽑는다 — 가짜 모드를 메우는 목록.
 *
 *   SAURON_URL=http://localhost:3110 CDP_PORT=9234 node measure/probes/apifail.mjs '/?g=portfolio'
 *
 * 가짜 백엔드는 없는 열쇠에 **501** 을 준다(빈 200 이 아니다 — `app/mockapp.py`
 * 머리의 그 까닭). 그래서 이 자는 501·4xx·5xx 를 모아 **「다음에 만들 픽스처」**
 * 목록을 그대로 내놓는다. 질의문까지 적는다 — 그것이 열쇠의 일부인 자리가 있다.
 */
import { Session, newTab, sleep } from '../cdp.mjs';

const BASE = process.env.SAURON_URL || 'http://localhost:3110';
const urls = process.argv.slice(2);
if (!urls.length) urls.push('/?g=all');

for (const u of urls) {
  const tab = await newTab(`${BASE}${u}`);
  const s = await Session.open(tab.webSocketDebuggerUrl, tab.id);
  await s.send('Network.enable', {});
  await s.send('Emulation.setDeviceMetricsOverride',
    { width: 1920, height: 911, deviceScaleFactor: 1, mobile: false });
  await sleep(8000);

  const sent = new Map();
  for (const m of s.events) {
    if (m.method === 'Network.requestWillBeSent') {
      sent.set(m.params.requestId, m.params.request.url);
    }
  }
  const bad = [];
  for (const m of s.events) {
    if (m.method !== 'Network.responseReceived') continue;
    const st = m.params.response.status;
    const url = sent.get(m.params.requestId) || m.params.response.url;
    if (st >= 400 && /\/api\//.test(url)) {
      bad.push(`${st}  ${url.replace(/^https?:\/\/[^/]+/, '')}`);
    }
  }
  console.log(`== ${u}`);
  if (!bad.length) console.log('   실패한 /api/ 요청 없음');
  for (const b of [...new Set(bad)]) console.log('   ' + b);
  await s.close();
}
