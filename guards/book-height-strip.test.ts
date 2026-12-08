import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { stripComments } from './_source';

/**
 * 북 격자는 **늦게 서는 바닥 띠**를 기다린다 [실측 2026-12-08].
 *
 * ── 왜 이 가드가 생겼나 ─────────────────────────────────────────────────────
 * `shell.tsx::useBookHeight` 는 2026-12-04 부터 「바닥 띠를 빼야 한다」는 주석을
 * 달고 있었고, 그 주석이 적은 결함(패널 바닥이 띠에 가려짐)은 **그대로 있었다.**
 * `BottomStrip` 이 기준점 행이 오기 전에는 `null` 을 돌려주기 때문이다
 * (`ui/BottomStrip.tsx` 의 `if (anchors.length === 0) return null`). 첫 측정에서
 * `.sr-strip` 이 아예 없으니 높이가 0 으로 빠지고, 없는 노드는 `ResizeObserver`
 * 가 못 본다 — 띠가 뒤늦게 선 뒤에도 **아무도 다시 안 쟀다.**
 *
 * 실측(1920×911, 네 탭 전부): 패널 카드 바닥 **893** · 띠 꼭대기 **877** —
 * 아래 행 패널의 마지막 16px 이 띠 **밑**이었고, Backtest 대사의 마지막 줄
 * (「결합 북 +7.43억」)과 RV 보유의 「합계」 행이 거기서 잘렸다.
 *
 * ── 왜 하네스가 아니라 소스를 읽나 ──────────────────────────────────────────
 * `measure/viewport911.mjs` 는 **넘침**(scrollWidth/scrollHeight)을 잰다. 이
 * 결함은 넘침이 아니라 **가림**이다 — 패널은 제 상자 안에 멀쩡히 들어 있고
 * 그 상자가 남의 상자 밑에 깔려 있을 뿐이라, 그 자는 초록을 적었다(적었다).
 * 그리고 jsdom 은 레이아웃을 안 해서 좌표로도 못 잡는다. 규칙이 사는 자리는
 * 「띠를 찾을 때까지 다시 잰다」는 그 코드이고, 그 존재는 소스가 말한다.
 */

const SHELL = path.resolve(import.meta.dirname, '../src/pm/book/shell.tsx');

describe('북 격자 높이 — 늦게 서는 바닥 띠', () => {
  const src = stripComments(fs.readFileSync(SHELL, 'utf8'));

  it('검사할 소스를 실제로 읽었다', () => {
    expect(src).toContain('useBookHeight');
  });

  it('띠 높이를 **빼고** 남은 높이를 준다', () => {
    expect(src).toMatch(/querySelector\('\.sr-strip'\)/);
    expect(src).toMatch(/innerHeight - top - stripH - BOTTOM_PAD/);
  });

  it('띠를 **못 찾으면 다시 잰다** — 첫 측정에 없는 노드를 기다린다', () => {
    // 재시도가 없으면 띠가 뒤늦게 서도 높이가 0 으로 굳는다(이 가드의 그 결함).
    expect(src).toMatch(/setInterval\(/);
    expect(src).toMatch(/clearInterval\(/);
  });

  it('띠를 찾으면 그때 `ResizeObserver` 에 붙인다 — 접힘(34↔12)도 다시 잰다', () => {
    expect(src).toMatch(/ro\.observe\(strip\)/);
  });

  it('기다리기는 **끝이 있다** — 띠 없는 화면에서 영원히 돌지 않는다', () => {
    expect(src).toMatch(/30_000|30000/);
  });
});
