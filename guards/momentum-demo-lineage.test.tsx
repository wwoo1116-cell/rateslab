/* 개정면의 **모든 수가 자료 칸에서 온다** [2026-12-03].
 *
 * ## 이 파일이 지는 명제 셋
 *
 * **거래 목록 = 보유 DV01 이 바뀐 날**. 그림의 동그라미도, 「거래 기록」의 줄도,
 * 「성과」의 거래 수도 같은 집합을 센다. 셋이 갈리면 화면이 자기 안에서 모순된다.
 *
 * **성과의 산술이 구운 쪽과 같다.** 창 전부를 넣으면 `portfolio-backtest.json` 의
 * `sleeves[momentum].nativeMetrics` 가 **그대로** 나와야 한다. 화면이 제 식으로
 * 다시 셈하면 같은 북의 성적이 두 자리에서 다르게 선다.
 *
 * **화면에 손으로 적은 수가 없다.** 소스에 자료로 읽힐 숫자 리터럴이 있으면
 * 그것은 자료가 아니라 **지어낸 것**이다. 목업의 수는 전부 가짜였고, 가짜를
 * 한 칸이라도 옮겨 적으면 이 면의 모든 수가 의심을 받는다.
 */

import fs from 'node:fs';
import path from 'node:path';

import { render, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import live from './momentum-sleeve.live.json';
import { stripComments } from './_source';

vi.mock('../src/momentum/api', async (orig) => ({
  ...(await orig<typeof import('../src/momentum/api')>()),
  fetchSleeve: () => Promise.resolve(live),
}));
vi.mock('../src/lib/demoFlag', () => ({ DEMO_2026_12_03: true }));

const { Providers } = await import('../src/app/providers');
const { MomentumPage } = await import('../src/momentum/MomentumPage');
const { HIST, PNL, statsOf, cumPnlByDate, holdBars } =
  await import('../src/momentum/demoData');
const bake = (await import('../src/data/portfolio-backtest.json')).default as unknown as {
  sleeves: { key: string; nativeMetrics: { annPnl: number; maxDrawdown: number; days: number } }[];
};

const root = path.resolve(import.meta.dirname, '..');
const src = (rel: string) => stripComments(fs.readFileSync(path.join(root, rel), 'utf8'));

describe('Momentum 개정면 — 수의 출처', () => {
  it('거래 목록이 **보유 DV01 이 바뀐 날**과 정확히 같다', () => {
    for (const k of HIST.tenors) {
      const held = HIST.heldFace[k] as number[];
      const changed = new Set(
        HIST.dates.filter((d, i) => i > 0 && held[i] !== held[i - 1]),
      );
      const traded = new Set(HIST.trades.filter((t) => t.tenor === k).map((t) => t.date));
      const onlyChanged = [...changed].filter((d) => !traded.has(d));
      const onlyTraded = [...traded].filter((d) => !changed.has(d));
      expect(onlyChanged, `${k}: 보유가 바뀐 날인데 거래가 아니다`).toEqual([]);
      expect(onlyTraded, `${k}: 거래인데 보유가 안 바뀌었다`).toEqual([]);
      expect(changed.size).toBeGreaterThan(0);
    }
  });

  it('거래마다 **보유가 그 거래만큼** 움직인다 — 액면과 주문이 닫힌다', () => {
    for (const t of HIST.trades) {
      expect(Math.abs(t.faceTo - t.faceFrom - t.order), t.date).toBeLessThan(1);
      /* 최소 티켓 밑은 못 친다 — 등록 규칙의 그 문턱이다. */
      expect(Math.abs(t.order), t.date).toBeGreaterThanOrEqual(HIST.minTicket);
    }
  });

  it('성과의 산술이 **구운 쪽과 같은 수**를 낸다', () => {
    const native = bake.sleeves.find((s) => s.key === 'momentum')?.nativeMetrics;
    expect(native).toBeTruthy();
    const all = statsOf(PNL.dates[0] as string, PNL.dates[PNL.dates.length - 1] as string);
    expect(all).toBeTruthy();
    expect(all?.days).toBe(native?.days);
    expect(all?.annPnl).toBeCloseTo(native?.annPnl as number, 1);
    /* ★**부호를 안 뒤집는다** [통합 2026-12-03]. 이 줄은 한때
       `-(native.maxDrawdown)` 이었다 — 그때는 구운 JSON 이 낙폭을 «크기»로 담고
       이 층만 음수로 담았기 때문이다. 오너의 규약 통일로 **굽는 쪽도 음수**가
       되었으므로(`portfolio_backtest.py` 의 `round(-mdd, 2)`) 뒤집으면 도리어
       어긋난다 — 실제로 이 줄이 병합 직후 빨개져서 그 사실을 잡았다.
       ⇒ 한 규약이면 비교도 그냥 같음이다. 부호 변환이 남아 있는 자리는
       규약이 아직 둘이라는 뜻이니 그때는 **자료를** 고칠 것. */
    expect(all?.maxDrawdown).toBeCloseTo(native?.maxDrawdown as number, 1);
  });

  it('낙폭은 **언제나 음수(또는 0)** 다 — 크기로 담지 않는다', () => {
    const freeze = live.freeze as string;
    const prevDay = PNL.dates.filter((d) => d < freeze).pop() as string;
    for (const w of [
      statsOf(PNL.dates[0] as string, PNL.dates[PNL.dates.length - 1] as string),
      statsOf(PNL.dates[0] as string, prevDay),
      statsOf(freeze, PNL.dates[PNL.dates.length - 1] as string),
    ]) {
      expect(w?.maxDrawdown).toBeLessThanOrEqual(0);
      /* 부호를 뒤집고도 칼마가 살아 있어야 한다 — `mdd > 0` 가드의 그 덫. */
      expect(w?.calmar).not.toBeNull();
      expect(w?.calmar).toBeCloseTo((w?.annPnl as number) / Math.abs(w?.maxDrawdown as number), 6);
    }
  });

  it('누적 손익의 끝이 **일별의 합**이다 — 선이 다른 계열을 그리지 않는다', () => {
    const cum = cumPnlByDate(HIST.dates);
    const total = PNL.daily.reduce((a, b) => a + b, 0);
    expect(cum[cum.length - 1] as number).toBeCloseTo(total, 1);
    /* 손익 계열이 시작하기 전은 **`null`** 이다 — 0 이 아니다(없는 것과 0 은 다르다). */
    expect(cum[0]).toBeNull();
  });

  it('소스에 **자료로 읽힐 숫자 리터럴**이 없다', () => {
    /* 글자 리터럴을 먼저 걷는다 — `width="100%"` 같은 **레이아웃 글자**는 수가
       아니다. 그 뒤에 남는 세 자리 이상 수만 의심한다(단위 변환 `1e4`·`1e8` 은
       글자가 섞여 애초에 안 걸린다). */
    const raw = src('src/momentum/MomentumDemoPage.tsx');
    const page = raw
      .replace(/"[^"\n]*"/g, '""')
      .replace(/'[^'\n]*'/g, "''");
    /** 산술 상수 둘 — 자료가 아니다. 폴링 간격(ms)은 옛 면에서 그대로 온 배관이고,
     *  100 은 분율을 퍼센트로 적는 그 100 이다. */
    const ARITHMETIC = new Set(['4000', '100']);
    const bad = [...page.matchAll(/(?<![\w.])\d{3,}(?![\w.])/g)]
      .map((m) => m[0])
      .filter((n) => !ARITHMETIC.has(n));
    expect(bad).toEqual([]);
    /* 날짜를 손으로 적지 않는다 — 동결일은 **서버가** 낸다(글자 리터럴을 안 걷은
       쪽에서 잰다: 지어낸 날짜는 바로 그 글자 리터럴 안에 생긴다). */
    expect(raw).not.toMatch(/20\d\d-\d\d-\d\d/);
    expect(raw).toMatch(/sheet\?\.freeze/);
  });

  it('화면의 수가 **자료에서 바로 다시 나온다**', async () => {
    const u = render(<Providers><MomentumPage /></Providers>);
    await waitFor(() => expect(document.body.textContent).toContain('성과'));
    const seen = document.body.textContent ?? '';

    const freeze = live.freeze as string;
    /* ① 등록 후 손익 — 동결일부터의 일별 합. */
    const after = PNL.dates
      .map((d, i) => (d >= freeze ? (PNL.daily[i] as number) : 0))
      .reduce((a, b) => a + b, 0);
    const eok = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v / 1e8).toFixed(2)}억`;
    expect(seen, '등록 후 손익').toContain(eok(after));

    /* ② 방향이 며칠째인가 — 보유 DV01 의 부호가 이어진 봉 수. */
    const hold = holdBars('10Y');
    expect(seen, '진입 후 일수').toContain(`${hold.bars}일째`);

    /* ③ 성과 두 줄의 연손익 — 같은 계열을 동결일에서 가른 것. */
    const prevDay = PNL.dates.filter((d) => d < freeze).pop() as string;
    const inSample = statsOf(PNL.dates[0] as string, prevDay);
    const liveWin = statsOf(freeze, PNL.dates[PNL.dates.length - 1] as string);
    expect(seen, '표본내 연손익').toContain(eok(inSample?.annPnl as number));
    expect(seen, '등록 후 연손익').toContain(eok(liveWin?.annPnl as number));

    /* ④ 추세 격자 — 서버가 낸 칸 그대로. */
    for (const r of live.signals.rows) {
      for (const c of r.cells) {
        expect(seen, `${r.tenor} ${c.lookback}일`).toContain(Math.abs(c.rate).toFixed(2));
      }
    }
    /* ⑤ 테마 넷의 유지 일수 — 서버가 낸 칸 그대로. */
    for (const t of live.signals.themes) {
      expect(seen, t.theme).toContain(`${t.holdDays}일째`);
    }
    u.unmount();
  });
});
