/* 이 패스의 실측 — 다섯 자리의 계산된 반경을 읽고 1920×911 로 찍는다.
 * ModelSpace 는 하위 탭 셋(전략·모형·방법)이고 와이어/프리파라미터는
 * 「모형」·「방법」 안에 있어서 글자로 눌러서 들어간다. */
import { newTab, Session } from '../../measure/cdp.mjs';

const OUT = import.meta.dirname;
const SELECTORS = ['.sr-wire-scroll', '.sr-wire-detail', '.sr-freeparams', '.sr-strip-collapse', '.sr-cal-cell'];
const PAGES = [
  ['model-모형', 'http://127.0.0.1:3205/?g=lab&lab=model', '모형'],
  ['model-방법', 'http://127.0.0.1:3205/?g=lab&lab=model', '방법'],
  ['issuance', 'http://127.0.0.1:3205/?g=lab&lab=issuance', null],
];

for (const [name, url, tabText] of PAGES) {
  const tab = await newTab(url);
  const s = await Session.open(tab.webSocketDebuggerUrl, tab.id);
  await s.send('Page.enable');
  await s.send('Emulation.setDeviceMetricsOverride', {
    width: 1920,
    height: 911,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await new Promise((r) => setTimeout(r, 12000));
  if (tabText) {
    const hit = await s.evaluate(
      `const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===${JSON.stringify(tabText)});if(!b)return 'no-button';b.click();return 'clicked';`,
    );
    console.log(name, 'tab:', hit);
    await new Promise((r) => setTimeout(r, 4000));
  }
  const radii = await s.evaluate(
    `const out={};for(const sel of ${JSON.stringify(SELECTORS)}){const e=document.querySelector(sel);out[sel]=e?getComputedStyle(e).borderRadius:'(absent)';}return out;`,
  );
  console.log(name, JSON.stringify(radii));
  await s.shot(`${OUT}/${name}.png`);
  await s.close();
}
