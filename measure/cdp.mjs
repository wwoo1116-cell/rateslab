/* 아주 작은 CDP 드라이버 — 크롬을 직접 몬다. Node 전역 WebSocket 만 쓴다(의존성 0).
 *
 * ★ 복사본이 **셋**이다 — `sauron-v3/docs/cdp.mjs`(원본) → `desk/measure/cdp.mjs`
 *   (2026-10-27) → 여기(2026-10-28). 세 리포가 공유할 패키지가 아직 없어서 복사다.
 *   고칠 일이 생기면 **셋을 같이** 고친다. 「같은 것은 한 번만 만든다」를 리포
 *   경계에서 못 지키는 자리이고, 숨기지 않으려고 여기 적는다.
 *
 * 쓰는 법: 크롬을 디버그 포트와 함께 띄운 뒤 `pnpm measure`.
 *   chrome --remote-debugging-port=9222 --user-data-dir=%TEMP%/sauron-cdp
 */
import { writeFileSync } from 'node:fs';

const PORT = process.env.CDP_PORT || 9222;

export async function newTab(url) {
  const r = await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(url)}`, {
    method: 'PUT',
  });
  return r.json();
}
export async function listTabs() {
  return (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
}
export async function closeTab(id) {
  await fetch(`http://127.0.0.1:${PORT}/json/close/${id}`);
}

export class Session {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.events = [];
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id != null && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id);
        this.pending.delete(m.id);
        m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
      } else if (m.method) {
        this.events.push(m);
      }
    };
  }
  /** `tabId` 를 주면 `close()` 가 탭까지 닫는다 — `newTab` 이 돌려준 `id`.
   *  `Session.open(tab.webSocketDebuggerUrl, tab.id)` 로 부르면 된다. */
  static async open(wsUrl, tabId) {
    const ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => {
      ws.onopen = res;
      ws.onerror = rej;
    });
    const s = new Session(ws);
    s.tabId = tabId ?? wsUrl.split('/').pop();
    return s;
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  async evaluate(expr) {
    const r = await this.send('Runtime.evaluate', {
      expression: `(()=>{${expr}})()`,
      returnByValue: true,
      awaitPromise: true,
    });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'eval failed');
    return r.result.value;
  }
  async shot(file) {
    const r = await this.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(file, Buffer.from(r.data, 'base64'));
    return file;
  }
  /* **탭까지 닫는다.**
   *
   * 처음에는 소켓만 닫았다(`ws.close()`). 그러면 탭은 그대로 남는다 — 화면
   * 열여덟을 도는 훑기를 열 번 돌린 뒤 크롬에 **탭 390 개**가 떠 있었고, 그
   * 다음에 돌린 `next build` 가 워커 스택 넘침(0xC0000409)으로 죽고 vitest 는
   * 환경 만들기에서 전부 터졌다. 「테스트가 깨졌다」로 보였지만 깨진 것은
   * 기계였다. [2026-08-27]
   *
   * 닫기는 실패해도 조용히 넘어간다 — 이미 닫힌 탭이면 그것으로 됐다. */
  close() {
    if (this.tabId) fetch(`http://127.0.0.1:${PORT}/json/close/${this.tabId}`).catch(() => {});
    this.ws.close();
  }
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 조건이 참이 될 때까지 기다린다. 고정 sleep 은 느린 날 거짓 실패를 만든다. */
export async function until(s, expr, { timeout = 30000, every = 250 } = {}) {
  const t0 = Date.now();
  for (;;) {
    if (await s.evaluate(`return !!(${expr})`)) return true;
    if (Date.now() - t0 > timeout) return false;
    await sleep(every);
  }
}
