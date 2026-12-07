/* RV 북은 **한 곳에서** 짜인다 — 화면과 백테스트가 같은 포트폴리오를 본다.
 *
 * ## 무엇이 있었나
 *
 * 2026-12-07 까지 RV 는 **두 포트폴리오**였다. 백테스트는 싼 3칸에 단위 DV01
 * 100만원/bp 씩 얹고 IRS 테너매칭 헤지를 붙인 **추상**을 채점했고, 화면은 100억
 * 10장의 **현물 북**을 보여 줬다. 둘 사이에 계약이 없어서, 12-04 에 화면의 평균
 * 듀레이션이 2.37년이 되었을 때 백테스트는 그 사실을 모른 채 1년짜리 헤지 북을
 * 계속 채점했다 — 한 이름으로 두 가지를 말하고 있었다.
 *
 * [OWNER 2026-12-08] 「트레이더가 보는 북과 백테스트가 채점하는 북은 같은
 * 것이어야 한다.」 그래서 장수 배분은 `scripts/pf0/rvbook.py` **하나**가 지고,
 * 보유표(`.cache/pf0_rv.parquet`)에 실제 장수·명목·DV01 이 실린다. 백테스트는
 * 그 표를 값매기고 화면은 그 표의 마지막 날을 세운다.
 *
 * ## 이 가드가 재는 것
 *
 * 글자로 잴 수 있는 것만 잰다(캐시는 git 에 없다 — `.gitignore`):
 *   ① 장수를 짜는 함수가 **하나**다 — 옛 `_rv_lot_plan` 이 `bookpipe_build` 에서
 *      사라졌고, 화면 쪽은 보유표의 `lots` 를 **그대로 읽는다**(다시 안 짠다).
 *   ② 백테스트 쪽(`adapter_rv._build`)이 `rvbook` 을 부르고, **단위 DV01 상수와
 *      IRS 헤지 다리를 더는 안 만든다**.
 *   ③ 제약이 `rvbook` 에 **글자로** 박혀 있다 — 한 종목 천장을 올리는 길이 없다.
 *   ④ 적재물 계약(`types.ts`)이 쥔 북과 **잠정** 선택을 가른다.
 *
 * ★수의 일치(화면 == 백테스트)는 굽는 쪽이 보유표 하나만 읽으므로 **구조적**이고,
 *  릴리스 점검이 그 수를 매번 잰다(「RV 평균 듀레이션」·「RV DV01」 줄).
 */

import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const RVBOOK = 'backend/scripts/pf0/rvbook.py';
const ADAPTER = 'backend/scripts/pf0/adapter_rv.py';
const BUILD = 'backend/scripts/pf0/bookpipe_build.py';

describe('장수를 짜는 자리는 하나다', () => {
  it(`${RVBOOK} 가 있고 장수 배분을 진다`, () => {
    const src = read(RVBOOK);
    expect(src).toMatch(/def plan_lots\(/);
    expect(src).toMatch(/def book_at\(/);
    expect(src).toMatch(/def monthly_books\(/);
  });

  it('굽는 쪽이 장수를 **다시 짜지 않는다** — 옛 `_rv_lot_plan` 이 없다', () => {
    const build = read(BUILD);
    expect(build).not.toMatch(/def _rv_lot_plan\(/);
    expect(build).not.toMatch(/_rv_lot_plan\(/);
    /* 화면 쪽은 보유표의 `lots` 를 그대로 읽는다. */
    expect(build).toMatch(/int\(r\["lots"\]\)/);
  });

  it('백테스트 쪽이 `rvbook` 을 부르고 추상을 안 만든다', () => {
    const src = read(ADAPTER);
    expect(src).toMatch(/from scripts\.pf0 import rvbook/);
    expect(src).toMatch(/rvbook\.monthly_books\(/);
    /* 단위 DV01 상수로 명목을 만들던 줄과 IRS 헤지 다리가 사라졌다. */
    expect(src).not.toMatch(/face = UNIT_DV01 \/ \(dur \* 1e-4\)/);
    expect(src).not.toMatch(/"instrument_key": f"IRS:\{itn\}"/);
    /* 보유표에 **장수**가 실린다 — 화면이 그것을 읽는다. */
    expect(src).toMatch(/"lots": int\(lots\)/);
  });
});

describe('제약이 글자로 박혀 있다', () => {
  const src = read(RVBOOK);

  it('한 종목 천장이 절반이고, 올리는 길이 없다', () => {
    expect(src).toMatch(/MAX_LOTS_PER_NAME = bp\.RV_LOTS \/\/ 2/);
    /* 옛 코드의 「후보가 적으면 천장을 올린다」가 없어야 한다. */
    expect(src).not.toMatch(/-\(-bp\.RV_LOTS \/\/ n\)/);
    expect(src).not.toMatch(/max\(bp\.RV_LOTS \/\/ 2/);
  });

  it('밴드·만기·등급·티켓이 전부 적혀 있다', () => {
    expect(src).toMatch(/DUR_BAND = bp\.RV_DUR_BAND/);
    expect(src).toMatch(/bp\.RV_MAX_TENOR_Y/);
    expect(src).toMatch(/bp\.RV_MIN_GRADES/);
    expect(src).toMatch(/LOT_KRW = 10_000_000_000\.0/);
  });

  it('성립하지 않으면 **적는다** — 조용히 채우지 않는다', () => {
    expect(src).toMatch(/shortfall/);
    expect(src).toMatch(/def _partial\(/);
  });

  it('미완성 달은 백테스트에 안 들어간다', () => {
    expect(src).toMatch(/def decision_dates\(/);
    expect(src).toMatch(/include_provisional: bool = False/);
    expect(src).toMatch(/def provisional_book\(/);
  });
});

describe('계약이 쥔 북과 잠정을 가른다', () => {
  const types = read('src/pm/book/types.ts');

  it('`RvBook` 에 `asof`·`maxShare`·`shortfall`·`provisional` 이 있다', () => {
    const block = types.slice(types.indexOf('export type RvBook = {'),
      types.indexOf('export type Overlay'));
    for (const k of ['asof', 'maxShare', 'shortfall', 'provisional']) {
      expect(block, `RvBook 에 ${k} 가 없어요`).toContain(`${k}`);
    }
  });

  it('화면이 잠정을 **다른 줄**에 세우고 「월말에 확정」을 적는다', () => {
    const scr = read('src/pm/book/RvHoldings.tsx');
    expect(scr).toMatch(/rv\.provisional/);
    expect(scr).toMatch(/잠정 다음 선택/);
    /* 날짜는 적재물에서 온다 — 손으로 적은 글자가 아니다. */
    expect(scr).toMatch(/\$\{prov\.asof\}/);
    expect(scr).toMatch(/prov\.note/);
  });
});
