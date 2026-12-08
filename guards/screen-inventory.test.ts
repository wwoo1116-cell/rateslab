/* **자가 안 보는 화면은 없는 화면이다** — 화면 목록이 앱을 따라오는지 잰다.
 *
 * ── 왜 이 가드가 필요했나 (실측, 2026-12-08) ─────────────────────────────────
 *
 * 이 리포에는 화면 목록이 **둘** 있었고 둘 다 손으로 적은 것이었다:
 * `measure/measure.mjs`(35) 와 `measure/viewport911.mjs`(8). 어느 것도 앱의
 * 탐색(`ui/nav.ts`)과 대사되지 않아서, 구멍이 **반대 방향**으로 났다 —
 * 1920×911 자는 백테스트 아홉 종목군·Strategy 세입자 넷·Setting·라우트 셋·창
 * 여덟을 통째로 안 봤고, 폭 셋 자는 Portfolio 북 서브탭 넷을 안 봤다(주소에
 * 없는 탭이라 클릭이 필요한데 그 어휘가 없었다). 그리고 **둘 다 초록이었다.**
 *
 * 이 리포가 이미 네 번 적은 「없어서 통과」의 화면 판이다. 고치는 것보다
 * **다시 안 밟는 것**이 어려워서, 목록을 하나로 모으고 그 하나를 여기서 앱과
 * 대사한다. 세입자나 창을 더하면 **이 가드가 먼저 빨개진다**.
 *
 * ── 이 가드가 재지 **않는** 것 ───────────────────────────────────────────────
 * 조리법이 **정말 그 화면을 연다**는 것은 글자로 증명할 수 없다 — 브라우저가
 * 있어야 한다. 그 일은 하네스가 `missedClicks` 로 한다(`measure.mjs::judge`).
 * 여기서 재는 것은 「목록이 앱의 모든 자리를 **언급하고 있나**」 하나다.
 */
import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { SURFACES, WINDOWS } from '../measure/surfaces.mjs';
import { BACKTEST_CATEGORIES, LAB_ITEMS, SECTIONS, STRATEGY_ITEMS } from '@/ui/nav';

import { walk } from './_source';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = path.join(ROOT, 'src');

const urls = SURFACES.map((s) => s.url);
const names = new Set(SURFACES.map((s) => s.name));
const hasParam = (key: string, value: string) =>
  urls.some((u) => new RegExp(`[?&]${key}=${value}(?:&|$)`).test(u));

describe('화면 목록이 앱을 따라온다', () => {
  it('목록이 비어 있지 않다 — 스코프가 비면 아래 전부가 공짜로 통과한다', () => {
    expect(SURFACES.length).toBeGreaterThan(40);
    for (const s of SURFACES) {
      expect(s.name, `이름 없는 표면: ${s.url}`).toBeTruthy();
      expect(s.url.startsWith('/'), `주소가 / 로 시작하지 않아요: ${s.name}`).toBe(true);
    }
  });

  it('이름이 겹치지 않는다 — 겹치면 보고서에서 두 화면이 한 줄로 읽힌다', () => {
    const dup = [...names].filter((n) => SURFACES.filter((s) => s.name === n).length > 1);
    expect(dup).toEqual([]);
  });

  it('Backtest 의 **종목군 전부**가 목록에 있다', () => {
    const groups = BACKTEST_CATEGORIES.flatMap((c) => c.groups);
    const missing = groups.filter((g) => !hasParam('g', g));
    expect(missing, '이 종목군 탭을 아무 자도 안 봐요').toEqual([]);
  });

  it('Strategy 세입자 **전부**가 목록에 있다', () => {
    const missing = STRATEGY_ITEMS.map((i) => i.id).filter((id) => !hasParam('s', id));
    expect(missing, '이 전략 화면을 아무 자도 안 봐요').toEqual([]);
  });

  /* Lab 은 **고치지 않되 잰다** — 범위를 좁히는 것과 자를 좁히는 것은 다른 일이다. */
  it('Lab 세입자 **전부**가 목록에 있다', () => {
    const missing = LAB_ITEMS.map((i) => i.id).filter((id) => !hasParam('lab', id));
    expect(missing, '이 Lab 화면을 아무 자도 안 봐요').toEqual([]);
  });

  it('섹션의 기본 탭 전부가 목록에 있다', () => {
    const tabs = SECTIONS.flatMap((s) => (s.tab ? [String(s.tab)] : []));
    const missing = tabs.filter((t) => !hasParam('g', t));
    expect(missing, '이 섹션을 아무 자도 안 봐요').toEqual([]);
  });

  it('`src/app` 의 라우트 전부가 목록에 있다', () => {
    const routes = walk(path.join(SRC, 'app'), ['page.tsx'])
      .map((f) => path.relative(path.join(SRC, 'app'), f).replace(/\\/g, '/'))
      .map((r) => '/' + r.replace(/page\.tsx$/, '').replace(/\/$/, ''));
    const missing = routes.filter((r) => !urls.some((u) => u === r || u.startsWith(`${r}?`)));
    expect(missing, '이 라우트를 아무 자도 안 봐요').toEqual([]);
  });
});

describe('떠 있는 창 열넷이 **전부 계산에 들어간다**', () => {
  /** `src` 가 실제로 등록한 창 열쇠. 손으로 적은 목록을 쓰지 않는다 —
   *  열거를 빠뜨린 창이 정확히 다음 결함이 앉는 자리다. */
  const keysInSrc = new Set<string>();
  for (const f of walk(SRC, ['.tsx'])) {
    const text = fs.readFileSync(f, 'utf8');
    for (const m of text.matchAll(/windowKey=["']([a-z0-9-]+)["']/g)) keysInSrc.add(m[1]);
  }

  it('소스에서 창을 실제로 찾았다', () => {
    expect(keysInSrc.size).toBeGreaterThan(10);
  });

  it('지도의 열쇠 = 소스의 창 — 하나도 빠지거나 남지 않는다', () => {
    const mapped = new Set(Object.keys(WINDOWS));
    const unmapped = [...keysInSrc].filter((k) => !mapped.has(k)).sort();
    const stale = [...mapped].filter((k) => !keysInSrc.has(k)).sort();
    expect(unmapped, '새 창이에요 — `measure/surfaces.mjs::WINDOWS` 에 어느 표면에서 열리는지 적어 주세요(못 닿으면 null 과 까닭)').toEqual([]);
    expect(stale, '없어진 창이에요 — 지도에서 지워 주세요').toEqual([]);
  });

  it('`null` 이 아닌 창은 **정말 있는 표면 이름**을 가리킨다', () => {
    const bad = Object.entries(WINDOWS)
      .filter(([, v]) => v !== null)
      .filter(([, v]) => !names.has(v as string))
      .map(([k, v]) => `${k} → 「${v}」`);
    expect(bad, '지도가 없는 표면을 가리켜요 — 이름을 고치거나 표면을 더하세요').toEqual([]);
  });

  it('못 닿는 창에는 **까닭이 적혀 있다**', () => {
    const src = fs.readFileSync(path.join(ROOT, 'measure/surfaces.mjs'), 'utf8');
    const section = src.slice(src.indexOf('못 닿는 화면'));
    for (const [k, v] of Object.entries(WINDOWS)) {
      if (v !== null) continue;
      expect(section.includes(k), `${k} 는 null 인데 까닭이 안 적혀 있어요`).toBe(true);
    }
  });
});

/* ── 자기 검증 — 심은 위반을 잡는다 (파일은 안 건드린다) ────────────────────── */
describe('자기 검증 — 심은 위반을 잡는다', () => {
  const missingOf = (list: { url: string }[], key: string, values: string[]) =>
    values.filter((v) => !list.some((s) => new RegExp(`[?&]${key}=${v}(?:&|$)`).test(s.url)));

  it('세입자가 목록에서 빠지면 잡는다', () => {
    const short = SURFACES.filter((s) => !/[?&]s=momentum(?:&|$)/.test(s.url));
    expect(missingOf(short, 's', ['momentum'])).toEqual(['momentum']);
  });

  it('있는 세입자는 통과시킨다', () => {
    expect(missingOf(SURFACES, 's', STRATEGY_ITEMS.map((i) => i.id))).toEqual([]);
  });

  it('부분 일치로 속지 않는다 — `s=flow` 가 `s=flower` 를 덮지 않는다', () => {
    expect(missingOf([{ url: '/?g=strategy&s=flower' }], 's', ['flow'])).toEqual(['flow']);
  });

  it('창 지도에 없는 열쇠를 잡는다', () => {
    const mapped = new Set(Object.keys(WINDOWS));
    expect(['newwin'].filter((k) => !mapped.has(k))).toEqual(['newwin']);
  });

  it('없는 표면을 가리키는 지도를 잡는다', () => {
    const bad = Object.entries({ x: '창 · 없는 것' })
      .filter(([, v]) => v !== null && !names.has(v as string));
    expect(bad).toHaveLength(1);
  });
});
