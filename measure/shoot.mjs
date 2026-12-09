/**
 * **화면 목록 전부를 1920×911 에서 찍는다** — `node measure/shoot.mjs <나갈 폴더>`.
 *
 * 자가 내는 것은 수(PASS/FAIL)이고, 사람이 보는 것은 그림이다. 캐논 §얼라인 6 이
 * 「눈이 마지막 가드다」라 적어 둔 그 일을 하려면 **전수 그림**이 있어야 하고,
 * 그림이 목록과 어긋나면 안 본 화면이 생긴다 — 그래서 목록은 `surfaces.mjs`
 * 하나를 쓴다(손으로 적은 넷째 목록을 만들지 않는다).
 *
 * `docs/screens-2026-12-08/shoot.mjs` 는 다섯 북 탭의 before/after 증거를 찍던
 * **그날의 도구**이고 그 폴더의 PNG 와 한 벌이라 그대로 둔다. 이 파일은 전수용이다.
 *
 * 쓰는 법 (하네스와 같은 전제):
 *   1) pnpm dev                                  (포트 3200)
 *   2) chrome --headless=new --remote-debugging-port=9222 --user-data-dir=%TEMP%\sauron-cdp
 *   3) node measure/shoot.mjs C:\어디\shots
 *
 *   SAURON_ONLY="Portfolio,Main"   이름 조각으로 추려서
 *   SAURON_MODE=light              배색 하나만 (기본 light,dark)
 *
 * 띠는 **펼침으로 맞춰** 찍는다 — 접힘/펼침이 섞이면 두 그림을 나란히 못 본다.
 */
import fs from 'node:fs';
import path from 'node:path';

import { Session, newTab, sleep, until } from './cdp.mjs';
import { CLOSE_HELP, HIDE_DEV_BADGE, SURFACES, reach } from './surfaces.mjs';

const BASE = process.env.SAURON_URL || 'http://localhost:3200';
const OUT = process.argv[2] || path.resolve(import.meta.dirname, '..', 'shots-full');
const W = Number(process.env.SAURON_W || 1920);
const H = Number(process.env.SAURON_H || 911);
const MODES = (process.env.SAURON_MODE || 'light,dark')
  .split(',').map((x) => x.trim()).filter((x) => x === 'light' || x === 'dark');
const only = (process.env.SAURON_ONLY || '').split(',').map((s) => s.trim()).filter(Boolean);
const want = only.length ? SURFACES.filter((s) => only.some((o) => s.name.includes(o))) : SURFACES;

/** 띠를 펼침으로 — 사람이 누르는 그 단추로(`localStorage` 를 비틀지 않는다). */
const STRIP_OPEN = `
const strip = document.querySelector('.sr-strip');
if (!strip) return 'NO_STRIP';
if (Math.round(strip.getBoundingClientRect().height) > 20) return 'ALREADY';
const b = strip.querySelector('.sr-strip-handle');
if (b) { b.click(); return 'CLICKED'; }
return 'NO_CONTROL';
`;

/** 파일 이름에 못 쓰는 글자만 바꾼다 — 한글은 그대로 둔다(이름이 곧 화면이다). */
const safe = (s) => s.replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim();

fs.mkdirSync(OUT, { recursive: true });
const index = [];
let shot = 0;
let failed = 0;

console.log(`== ${W}×${H} 그림 : ${BASE} → ${OUT} ==`);
for (const sc of want) {
  for (const MODE of MODES) {
    const tab = await newTab(`${BASE}${sc.url}`);
    const s = await Session.open(tab.webSocketDebuggerUrl, tab.id);
    try {
      await s.send('Runtime.enable');
      await s.send('Page.enable');
      await s.send('Emulation.setDeviceMetricsOverride',
        { width: W, height: H, deviceScaleFactor: 1, mobile: false });
      await until(s, 'document.readyState === "complete"', { timeout: 90000 });
      /* 배색은 심고 **되돌아가야** 걸린다(`viewport911.mjs::applyMode` 의 까닭). */
      /* ★★★ **빈 문서에 심으면 아무 데도 안 심긴다** [2026-12-08 실측].
       *
       * `newTab(url)` 은 대상을 만들자마자 돌아오고, 그 순간의 문서는 아직
       * `about:blank` 일 수 있다. 그런데 `document.readyState` 는 그 빈 문서에서도
       * 곧바로 `complete` 라서, 첫 기다림이 **항해 전에** 풀린다. 그 자리에서
       * `localStorage` 에 배색을 적으면 **다른 출처의 저장소**에 적는 것이고,
       * 이어지는 새로고침은 그 값을 못 본다.
       *
       * 그래서 Next 가 라우트를 **처음 컴파일하는 느린 화면에서만** 터졌다 —
       * 실측으로 `/chart`·`/scale`·`/terminal`·`아웃라이트 · 행 고름`·`Setting` 이
       * 「배색을 light 로 못 맞췄어요(지금 dark)」로 떨어졌고, 같은 코드를 손으로
       * 한 단계씩 돌리면 500ms 만에 멀쩡히 걸렸다. 「가끔 실패하는 자」의 정체다.
       *
       * ⇒ 심기 전에 **진짜 그 문서에 와 있는지**를 묻는다(출처가 맞고 본문이 있다).
       */
      await until(
        s,
        `location.origin === ${JSON.stringify(new URL(BASE).origin)}`
          + ` && document.readyState === 'complete' && !!document.body`
          + ` && document.body.children.length > 0`,
        { timeout: 120000 },
      );
      await s.evaluate(
        'return (() => { try { localStorage.setItem("sr-scheme", '
        + JSON.stringify(MODE) + '); return true; } catch { return false; } })()');
      await s.send('Page.reload', { ignoreCache: false });
      await until(s, 'document.readyState === "complete"', { timeout: 90000 });
      const ok = await until(
        s,
        `(() => { const e = document.querySelector('[data-sr-scheme]');`
          + ` return !!e && e.getAttribute('data-sr-scheme') === ${JSON.stringify(MODE)}; })()`,
        { timeout: 30000 });
      await sleep(4000);

      const got = await reach(s, sc.clicks, sleep, { expectWindow: sc.expectWindow, expectPanel: sc.expectPanel });
      await s.evaluate(HIDE_DEV_BADGE);
      /* 열린 도움 패널은 **자가 만든 상태**다 — 재기 전에 닫는다(그 상수의 머리 주석). */
      await s.evaluate(CLOSE_HELP);
      await s.evaluate(STRIP_OPEN);
      await sleep(700);

      const file = path.join(OUT, `${safe(sc.name)}-${MODE}.png`);
      const r = await s.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
      shot += 1;
      /* 못 도달했거나 배색이 안 걸렸으면 **그림은 찍되 그렇게 적는다** — 조용히
         통과시키면 엉뚱한 화면을 리뷰에 넘긴다. */
      const note = [ok ? null : `배색 ${MODE} 안 걸림`, got.ok ? null : `도달 실패: ${got.missed.join(' · ')}`]
        .filter(Boolean).join(' · ');
      if (note) failed += 1;
      index.push({ name: sc.name, mode: MODE, url: sc.url, file: path.basename(file), note: note || '' });
      console.log(`  ${note ? 'WARN' : ' ok '} ${path.basename(file)}${note ? '  — ' + note : ''}`);
    } catch (e) {
      failed += 1;
      index.push({ name: sc.name, mode: MODE, url: sc.url, file: '', note: `터짐: ${e.message}` });
      console.log(`  FAIL ${sc.name}·${MODE} — ${e.message}`);
    } finally {
      s.close();
    }
  }
}

fs.writeFileSync(path.join(OUT, 'INDEX.json'), JSON.stringify(index, null, 2));
console.log(`\n그림 ${shot}장 · 흠 있는 것 ${failed}건 · 목록 ${path.join(OUT, 'INDEX.json')}`);
process.exit(0);
