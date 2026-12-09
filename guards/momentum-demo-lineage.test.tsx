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
const {
  HIST, MIN_LIVE_BARS, PNL, REREG_FROM, statsOf, cumPnlByDate, cumWord, holdBars, tradesOf,
} = await import('../src/momentum/demoData');
const bake = (await import('../src/data/portfolio-backtest.json')).default as unknown as {
  sleeves: { key: string; nativeMetrics: { annPnl: number; maxDrawdown: number; days: number } }[];
};

const root = path.resolve(import.meta.dirname, '..');
const src = (rel: string) => stripComments(fs.readFileSync(path.join(root, rel), 'utf8'));

describe('Momentum 개정면 — 수의 출처', () => {
  it('재등록 **전**의 거래는 — 재현 경로의 보유가 바뀜 날과 정확히 같다', () => {
    for (const k of HIST.tenors) {
      const held = HIST.heldFace[k] as number[];
      const changed = new Set(
        HIST.dates.filter((d, i) => i > 0 && d < REREG_FROM && held[i] !== held[i - 1]),
      );
      const traded = new Set(
        tradesOf(k).filter((t) => t.date < REREG_FROM).map((t) => t.date),
      );
      expect([...changed].filter((d) => !traded.has(d)), `${k}: 보유가 바뀜는데 거래가 아니다`)
        .toEqual([]);
      expect([...traded].filter((d) => !changed.has(d)), `${k}: 거래인데 보유가 안 바뀜었다`)
        .toEqual([]);
      expect(changed.size).toBeGreaterThan(0);
      /* 전구간은 전부 **재현**이라고 줄이 스스로 말해야 한다. */
      for (const t of tradesOf(k).filter((x) => x.date < REREG_FROM)) {
        expect(t.source).toBe('replay');
      }
    }
  });

  it('재등록 **뒤**의 거래는 — 원장의 체결과 정확히 같다', () => {
    /* 원장에서 바로 세운다 — 화면이 쓰는 선택기를 안 지나간다
       (같은 함수로 양쪽을 세면 동어반복이다). */
    for (const k of HIST.tenors) {
      const fills = HIST.ledger
        .filter((r) => r.scored && r.legs[k] && Math.abs(r.legs[k]!.order) >= HIST.minTicket)
        .map((r) => r.date);
      const shown = tradesOf(k).filter((t) => t.date >= REREG_FROM);
      expect(shown.map((t) => t.date).reverse()).toEqual(fills);
      for (const t of shown) {
        expect(t.source).toBe('ledger');
        /* 챜 크기도 원장의 그것이지 재현이 아니다. */
        const row = HIST.ledger.find((r) => r.date === t.date)!;
        expect(t.order).toBe(row.legs[k]!.order);
        expect(t.faceTo).toBe(row.legs[k]!.heldFace);
      }
    }
    /* 무효가 된 등록의 원장 줄은 **라이브 거래가 아니다**. */
    const voidDates = HIST.ledger.filter((r) => !r.scored).map((r) => r.date);
    expect(voidDates.length).toBeGreaterThan(0);
    const ledgerShown = HIST.tenors
      .flatMap((k) => tradesOf(k))
      .filter((t) => t.source === 'ledger')
      .map((t) => t.date);
    expect(ledgerShown.filter((d) => voidDates.includes(d))).toEqual([]);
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

  it('성적의 창은 **무효가 된 등록보다 앞에서 시작하지 않는다**', () => {
    /* ★재는 것은 수가 아니라 **어디서 오는가**다 [조정역 2026-12-03]:
       누군가 `freeze` 를 성적의 경계로 되돌리면 이 시험이 빨개져야 한다. */
    const page = src('src/momentum/MomentumDemoPage.tsx');
    const data = src('src/momentum/demoData.ts');
    /* 창의 시작은 **굽기가 실은 레인 상수**에서 온다. */
    expect(data).toContain('REREG_FROM = HIST.reregStart');
    expect(HIST.reregStart).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    /* 성적을 세는 자리가 `freeze` 를 안 본다 — `statsOf(` 의 첫 인자가
       전부 `REREG_FROM` 이거나 계열의 시작점이다. */
    for (const m of page.matchAll(/statsOf\(([^,]+),/g)) {
      expect(m[1]!.trim(), `statsOf 의 창 시작이 ${m[1]} 이다`)
        .toMatch(/REREG_FROM|PNL\.dates\[0\]/);
    }
    expect(page).not.toMatch(/statsOf\(\s*freeze/);
    /* 그리고 라이브 창은 정말로 재등록에서 시작한다. */
    const w = statsOf(REREG_FROM, PNL.dates[PNL.dates.length - 1] as string);
    expect(w?.start).toBe(REREG_FROM);
    /* 표본이 짧으면 칼마를 안 세운다 — 규칙이지 오늘의 예외가 아니다. */
    expect(data).toContain('MIN_LIVE_BARS');
    expect(page).toContain('r.s.days < MIN_LIVE_BARS');
    expect(MIN_LIVE_BARS).toBeGreaterThan(1);
  });

  it('낙폭은 **언제나 음수(또는 0)** 다 — 크기로 담지 않는다', () => {
    const freeze = REREG_FROM;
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

  it('낙폭과 손익이 **한 자산곡선**에서 난다 — 창의 어느 점보다 더 깊다', () => {
    /* ★왜 이 시험이 생겼나 [OWNER 2026-12-03]: 카드의 「재등록 후」 줄이
     *  연손익 −0.18억 옆에 낙폭 0.00억 을 세워 **불가능해 보였다**. 0 에서
     *  시작해 −0.18억 으로 끝난 창은 0.00 낙폭일 수 없기 때문이다.
     *
     *  실측해 보니 결함이 아니었다 — 두 칸이 **다른 자**였다:
     *    · 연손익은 **연환산**(평균 × 252)이라 3영업일 −210,059원이 −0.18억이 된다
     *    · 낙폭은 창의 실제 수 −210,059원이고, D2 규칙(|x| < 0.005억)이 「0.00억」으로 적는다
     *  셋째 날까지 내리 손실이라 고점이 0 에 머물러 **낙폭 = 누적**이기도 했다.
     *
     *  그래도 시험은 남긴다. 「둘이 같은 곡선에서 나는가」는 눈으로는 못 보고,
     *  둘을 다른 계열에서 셈하기 시작하면(비용을 한쪽에서만 빼는 식) 바로 이
     *  모양으로 나타난다. 자가 둘이면 둘 중 하나가 거짓말을 할 수 있다. */
    const windows: [string, string][] = [
      [PNL.dates[0] as string, PNL.dates[PNL.dates.length - 1] as string],
      [PNL.dates[0] as string, PNL.dates.filter((d) => d < REREG_FROM).pop() as string],
      [REREG_FROM, PNL.dates[PNL.dates.length - 1] as string],
    ];
    for (const [from, to] of windows) {
      const w = statsOf(from, to);
      expect(w, `${from}~${to}`).toBeTruthy();
      /* 그 창의 자산곡선을 **여기서 다시 세운다** — 화면이 쓰는 셈을 그대로
         부르면 동어반복이라 아무것도 안 잡는다. */
      let cum = 0;
      let worst = 0;
      for (let i = 0; i < PNL.dates.length; i += 1) {
        const d = PNL.dates[i] as string;
        if (d < from || d > to) continue;
        cum += PNL.daily[i] ?? 0;
        worst = Math.min(worst, cum);
      }
      /* 낙폭은 **창 안 어느 점보다도 깊거나 같다**(둘 다 0 에서 출발하므로). */
      expect(w?.maxDrawdown, `${from}~${to}: 낙폭이 최저점보다 얕아요`)
        .toBeLessThanOrEqual(Math.min(0, worst));
      /* 그리고 끝값이 화면이 적는 누적과 같다 — 같은 곡선이라는 증거. */
      expect(w?.total, `${from}~${to}: 누적이 다른 계열에서 났어요`).toBeCloseTo(cum, 6);
    }
  });

  /* ★**두 적재물이 덮는 날까지만 견준다** [OWNER 2026-12-10 재조준].
   *
   * 이 명제는 「선이 다른 계열을 그리지 않는다」다. 그런데 종전 식은
   * `HIST` 의 마지막 날 누적을 `PNL` **전체**의 합과 견줬고, 그래서 두
   * 적재물의 **지평이 하루라도 어긋나면** 명제와 무관하게 빨개졌다.
   *
   * 실제로 그렇게 됐다(2026-12-09): 다시 굽기가
   * `portfolio-backtest.json` 을 **12-08** 로 밀었는데
   * `src/momentum/history.json`(← `sleeve_execution_daily.csv`, 예약 작업이
   * 쓴다)은 **12-07** 에 머물렀다. 차는 정확히 그 하루
   * (**24,066.107135원**)였고 — 즉 곡선은 **같았다**.
   *
   * 그래서 겹치는 구간으로 자른다. 자른 뒤에는 **근사가 아니라 정확히**
   * 같아야 한다(종전은 `toBeCloseTo(.., 1)` 였다) — 같은 곡선이라면
   * 같은 수를 더한 것이므로 느슨할 까닭이 없다. **조이는 쪽이다.** */
  it('겹치는 날까지의 누적이 **일별의 합과 정확히** 같다 — 선이 다른 계열을 그리지 않는다', () => {
    const lastShared = HIST.dates[HIST.dates.length - 1] as string;
    const shared = PNL.dates.filter((d) => d <= lastShared);
    /* 겹치는 구간이 실제로 있어야 한다 — 비면 아래가 공짜로 통과한다. */
    expect(shared.length).toBeGreaterThan(100);
    const total = shared.reduce((a, _d, i) => a + (PNL.daily[i] ?? 0), 0);
    const cum = cumPnlByDate(HIST.dates);
    expect(cum[cum.length - 1] as number).toBe(total);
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
    /* 날짜를 손으로 적지 않는다 — 재등록일도 무효가 된 동결일도 전부 **서버가**
       낸다(글자 리터럴을 안 걷은 쪽에서 재다: 지어낸 날짜는 그 안에 생긴다). */
    expect(raw).not.toMatch(/20\d\d-\d\d-\d\d/);
    expect(raw).toMatch(/REREG_FROM/);
    expect(raw).toMatch(/sheet\.freeze/);
  });

  it('화면의 수가 **자료에서 바로 다시 나온다**', async () => {
    const u = render(<Providers><MomentumPage /></Providers>);
    await waitFor(() => expect(document.body.textContent).toContain('성과'));
    const seen = document.body.textContent ?? '';

    const freeze = REREG_FROM;
    /* ① 재등록 후 손익 — 그 날부터의 일별 합. */
    const after = PNL.dates
      .map((d, i) => (d >= freeze ? (PNL.daily[i] as number) : 0))
      .reduce((a, b) => a + b, 0);
    const { eok } = await import('../src/pm/trading/fmt');
    /* ★짧은 창에서는 **억이 아니라 누적**이 선다 [OWNER 2026-12-03]. `eok(after)`
       는 −21만원을 「0.00억」으로 적어 «손실이 없었다»로 읽히므로, 그 글자가
       화면에 **있으면 안 된다**. 서야 하는 것은 `cumWord` 의 만원 표기다. */
    const liveShort = (statsOf(freeze, PNL.dates[PNL.dates.length - 1] as string)
      ?.days as number) < MIN_LIVE_BARS;
    if (liveShort) {
      expect(seen, '짧은 창의 누적').toContain(cumWord(after));
    } else {
      expect(seen, '등록 후 손익').toContain(eok(after));
    }

    /* ② 방향이 며칠째인가 — 보유 DV01 의 부호가 이어진 봉 수. */
    const hold = holdBars('10Y');
    expect(seen, '진입 후 일수').toContain(`${hold.bars}일째`);

    /* ③ 성과 두 줄의 연손익 — 같은 계열을 동결일에서 가른 것. */
    const prevDay = PNL.dates.filter((d) => d < freeze).pop() as string;
    const inSample = statsOf(PNL.dates[0] as string, prevDay);
    const liveWin = statsOf(freeze, PNL.dates[PNL.dates.length - 1] as string);
    expect(seen, '표본내 연손익').toContain(eok(inSample?.annPnl as number));
    /* ★짧은 창은 **연환산을 안 세운다** [OWNER 2026-12-03]. 3영업일을 ×252 하면
       −21만원이 −0.18억으로 서서 「1,800만원 잃었다」로 읽히기 때문이다 — 칼마를
       안 세우는 그 이유가 연환산에도 걸린다. 화면에 서야 하는 것은 **누적**이고,
       억으로 적으면 D2 규칙이 0.00 으로 지우므로 `cumWord` 가 만원으로 적는다. */
    if ((liveWin?.days as number) < MIN_LIVE_BARS) {
      expect(seen, '짧은 창은 연환산을 안 세운다').not.toContain(eok(liveWin?.annPnl as number));
      expect(seen, '짧은 창의 누적이 화면에 선다').toContain(cumWord(liveWin?.total as number));
    } else {
      expect(seen, '재등록 후 연손익').toContain(eok(liveWin?.annPnl as number));
    }
    /* ⑥ 그림의 세로선 라벨 — 재등록과 「N일째」가 같은 수를 말한다. */
    expect(seen, '재등록 표시').toContain(REREG_FROM);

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
