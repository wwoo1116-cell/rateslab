/* 포트폴리오 — 트레이드별 기여·분해의 구조 핀 [OWNER 2026-10-01].
 *
 * ★★★**이 파일은 2026-12-09(D5)에 거의 비었다 — 그 사실이 이 머리글의 내용이다.**
 *
 * 2026-10-01 에 지킨 것은 넷이었고 넷 다 `src/pm/PortfolioPage.tsx` 의 소스
 * 글자를 읽었다. 그 파일이 지워졌다(오너 허가 · D5). 그래서 단언마다 물었다 —
 * **산 화면(`pm/trading/PortfolioTrading` = `pm/book/BookTabs`)에 그 명제의
 * 집이 있나?**
 *
 *  ① 분해 칸이 **한 부품**이다(`SplitStats` 를 두 호출부가 공유) — **집 없음.**
 *    라이브의 분해는 「신호 셋 기여」로 모양이 바뀌었고, 「한 곳에서 짠다」는
 *    성질은 `book/copy.ts::bridgeAddends` 가 지고 `guards/book-bridge-adds-up`
 *    이 **글자 합이 실제로 맞는지**로 더 세게 잰다. ⇒ 내렸다(포섭).
 *  ② 가로지르는 줄의 `colSpan` = 표의 실제 열 수 — **집 없음.**
 *    실측: `src/pm/{trading,book}/**` 에 `colSpan` **0건**. 라이브 북 표는
 *    계열 한 줄이 한 행이라 가로지르는 줄이 아예 없다. 열 수·폭 계약은
 *    `guards/table-contract.test.ts` 가 `<col>` 쪽에서 따로 잰다. ⇒ 내렸다.
 *  ③ 개시와 체결 차이를 **다른 말로** 설명한다 — **집 없음.**
 *    그 두 칸이 라이브에 없다(`note=` prop 자체가 0건). ⇒ 내렸다.
 *  ④ 이름을 `Stat.label` 에 넣지 않는다(캡션 활자의 대문자 변환이 「2nd Trader」를
 *    「2ND TRADER」로 만든다 — 실측 2026-09-28) — **집이 있다.** 아래가 그것이다.
 *
 * 즉 남은 단언 하나는 **활자 하나짜리 명제**이고, 나머지 셋은 「라이브 화면이
 * 그런 모양이 아니다」라서 내려갔다. 내린 것을 숨기지 않으려고 여기 적는다 —
 * 다음 사람이 이 파일이 얇은 것을 보고 「원래 이랬나」로 읽지 않게.
 */
import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { stripComments } from './_source';

const ROOT = path.resolve(import.meta.dirname, '..');
const live = (rel: string) => stripComments(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

/** 이름을 지고 있는 산 화면의 칸들. 손으로 적은 목록이 아니라 **이름을 찍는
 *  파일 전부**다 — 빠뜨린 파일이 다음 결함이 앉는 자리다. */
const NAME_CELLS = [
  'src/pm/book/RvHoldings.tsx',   // h.name    — 종목 이름
  'src/pm/book/MrHoldings.tsx',   // h.series  — 계열 이름
  'src/pm/book/StrategyView.tsx', // t.instrument — 최근 거래의 종목
];

describe('이름은 캡션 활자를 지나지 않는다 [실측 2026-09-28]', () => {
  it('스코프가 비지 않았다 — 비면 아래가 공짜로 통과한다', () => {
    expect(NAME_CELLS.length).toBeGreaterThan(2);
    for (const f of NAME_CELLS) expect(live(f).length, f).toBeGreaterThan(200);
  });

  /* 까닭: `Stat`·`TextCaption` 계열 활자에 `text-transform` 이 걸려 있어
     「2nd Trader」가 「2ND TRADER」로 섰다. 이름은 **고유명사**라 변형되면
     안 되고, 그래서 이름 칸은 `label2` 를 쓴다. */
  it('이름 칸은 `font="label2"` 로 선다', () => {
    for (const f of NAME_CELLS) {
      expect(live(f), `${f} 의 이름 칸이 label2 를 안 쓴다`).toMatch(/font="label2"/);
    }
  });

  it('이름 칸이 `<Stat` 을 지나지 않는다 — 그 활자가 대문자로 바꾼다', () => {
    for (const f of NAME_CELLS) {
      expect(live(f), `${f} 가 이름을 Stat 에 넣는다`).not.toMatch(/<Stat\b/);
    }
  });

  /* ── 자기 검증 — 심은 위반을 잡는지 ──────────────────────────────────── */
  it('자기 검증 — label2 가 없으면 잡고, 있으면 통과시킨다', () => {
    const has = (s: string) => /font="label2"/.test(s);
    expect(has('<Text font="label2" as="span">{h.name}</Text>')).toBe(true);
    expect(has('<TextCaption as="span">{h.name}</TextCaption>')).toBe(false);
  });
});
