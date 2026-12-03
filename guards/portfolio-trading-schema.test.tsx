/* Portfolio Trading — **동결된 스키마 위에서** 두 면을 그려 읽는다
 * [지시 2026-12-03 개정 2판].
 *
 * ## 왜 별도 파일이고, 왜 적재물을 갈아 끼우나
 *
 * 개정판의 칸 넷(`Waterfall.bars` · `Variant.dv01`/`riskScale` ·
 * `SimScenario.dv01`/`riskScale`, 그리고 조합 `'A'`·`'C'`)은 **통합날 들어온다**.
 * `src/data` 에 지금 서 있는 JSON 은 옛 모양이다. 그 적재물로만 재면 이 가드는
 * 「칸이 없어서 한 줄의 말이 섰다」만 확인하고 **정작 재야 할 항등식을 못 잰다** —
 * 초록인 채로 통합날 깨지는 가드다.
 *
 * 그래서 이 파일은 `data.ts` 를 **갈아 끼우고**(`vi.mock`), 지금 구워져 있는
 * 진짜 JSON 을 **동결된 모양으로 옮겨** 넣는다. 수를 손으로 짓지 않는 까닭은
 * 레이아웃을 가짜 크기로 시험하지 않으려는 것이다 — 744영업일·26주가 그대로다.
 * 부호와 단위는 옆 파일(`portfolio-trading-signs`)이 **산 적재물로** 잰다.
 *
 * ## 이 파일이 지는 사실 다섯
 *
 * ① 폭포의 **합계 = 그린 막대들의 합**(지시 #4). 엔진이 「원 단위까지 같다」를
 *    약속하므로, 눈에 보이는 합계가 성분과 어긋나면 그건 화면의 결함이다.
 * ② 폭포에 **`creditSpread`·`basis` 칸 다루기가 없다** — RV 베이시스 발견은
 *    RV 줄 하나에만 산다(지시 #4).
 * ③ 배분 그림이 **DV01 겹친면**이고 축이 억원/bp 다(지시 #5).
 * ④ 축 밑 「1/3씩 동일」은 **백테스트에만** 선다 [코디네이터 재정정 2026-12-03].
 *    시뮬 쪽 문구는 상수(`AXIS_NOTE_SIM`)로 살아 있지만, 변동성을 얼리는
 *    배분기가 **다시 구워져 수가 확인되기 전까지는 화면에 안 올린다** —
 *    momentum 0.998 인 그림 옆의 「1/3씩 동일」은 거짓이다.
 * ⑤ 시뮬에 **Calmar 도 드로다운 스톱 손잡이도 없다**(지시 #1·#3).
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

/* 이 가드는 **적재물을 손으로 갈아 끼운다** — 칸 타입을 세우는 것이 목적이 아니다.
   타입은 `src/pm/trading/types.ts` 가 지고, 여기서 재는 것은 「스키마가 바뀌어도
   화면이 서는가」다. 다른 가드 넷(`model-anchor-targets`·`model-irf-reference`·
   `model-method-ledger`·`model-method-rendered`)이 같은 까닭으로 같은 줄을 둔다. */
/* eslint-disable @typescript-eslint/no-explicit-any */

/* ── 적재물 옮겨 담기 ──────────────────────────────────────────────────────
   `vi.mock` 은 호이스팅되므로 팩토리 안에서 원본을 읽는다(비동기 팩토리). */
vi.mock('../src/pm/trading/data', async () => {
  const btRaw = (await import('../src/data/portfolio-backtest.json')) as unknown as
    { default: Record<string, any> };
  const simRaw = (await import('../src/data/portfolio-sim.json')) as unknown as
    { default: Record<string, any> };
  const bt = structuredClone(btRaw.default);
  const sim = structuredClone(simRaw.default);

  /** 슬리브마다 **음수가 아닌** DV01 을 `n` 칸. 위험 몫에 크기를 입혀 만든다 —
   *  그래야 「몫은 납작한데 크기는 움직인다」는 이 그림의 사실이 재현된다. */
  const dv01Of = (keys: string[], weights: Record<string, number[]>, n: number) =>
    Object.fromEntries(keys.map((k) => [k, Array.from({ length: n }, (_, i) =>
      Math.abs(weights[k]?.[i] ?? 1 / keys.length) * (2e8 + i * 1e5))]));

  const n = bt.dates.length;
  for (const v of bt.variants) {
    const w = v.waterfall;
    /* 적재물이 **이미 개정 모양이면 그대로 쓴다** [2026-12-03 통합].
     *
     * 이 자리는 원래 「옛 다섯 칸 → 순서 있는 배열」 변환이었다. 그때는 JSON 이
     * 아직 옛 모양이라 가드가 미리 새 모양을 지어서 쟀다. 엔진 폭포가 구워져
     * 들어온 뒤로는 `w.rate` 같은 칸이 **없어서** 변환이 `NaN` 을 만들고,
     * 가드가 제품이 아니라 제 지어낸 자료를 보고 빨개졌다.
     *
     * 그래서 실물이 있으면 실물을 재고(막대 일곱 — 조달·풀투파가 더 있다),
     * 없을 때만 옛 칸에서 지어 올린다. */
    const bars = Array.isArray(w.bars) && w.bars.length
      ? w.bars
      : [
          { key: 'rate', label: '금리 변동', value: w.rate },
          { key: 'carryRoll', label: '캐리·롤', value: w.carryRoll },
          { key: 'cost', label: '거래비용', value: w.cost },
        ];
    /* 합을 `total` 로 둔다 — 「원 단위까지 같다」가 적재물의 약속이다. */
    v.waterfall = { bars, total: bars.reduce((a: number, b: any) => a + b.value, 0), note: w.note };
    v.dv01 = dv01Of(bt.keys, v.weights, n);
    v.riskScale = v.method === 'C'
      ? Array.from({ length: n }, (_, i) => 0.8 + 0.4 * Math.sin(i / 40)) : null;
  }

  /* 조합 넷 → 둘. `|stop` 차원이 없어졌다(16칸 중 0칸에서 걸렸다). */
  /* ★조합 **C 는 시나리오가 셋**이다(A 는 넷). 지어낸 비대칭이 아니라 가드의
     본체다 — Crisis 가 20:00 시한을 놓치면 적재물에서 빠진다(코디네이터
     2026-12-03). 개수를 코드가 안다면 C 로 바꾸는 순간 터진다. */
  sim.combos = Object.fromEntries((['A', 'C'] as const).map((m) => {
    /* 적재물이 이미 `'A'`·`'C'` 면 그대로, 아직 `'A|stop'` 꼴이면 그쪽에서
       집는다 [2026-12-03 통합] — 폭포 때와 같은 자리다. 가드가 **제 지어낸
       모양**을 고집하면 통합날 수집 단계에서 통째로 넘어진다. */
    const src = sim.combos[m] ?? sim.combos[`${m}|stop`];
    const scenarios = structuredClone(src.scenarios)
      .slice(0, m === 'C' ? 3 : 4)
      .map((sc: Record<string, any>) => {
        delete sc.calmar;
        const len = sc.path.length;
        sc.dv01 = dv01Of(sim.keys, sc.weights, len);
        sc.riskScale = m === 'C'
          ? Array.from({ length: len }, (_, i) => 1 - i / (len * 4)) : null;
        return sc;
      });
    return [m, { scenarios }];
  }));
  sim.defaultCombo = 'A';

  return { BT: bt, SIM: sim };
});

const { Providers } = await import('../src/app/providers');
const { BacktestView } = await import('../src/pm/trading/BacktestView');
const { SimulationView } = await import('../src/pm/trading/SimulationView');
const { BT, SIM } = await import('../src/pm/trading/data');
const { eok, niceTicks } = await import('../src/pm/trading/fmt');
const { AXIS_NOTE, AXIS_NOTE_SIM, SLEEVE_TOKEN } =
  await import('../src/pm/trading/Dv01Area');

function rtl(ui: React.ReactElement) {
  return render(<Providers>{ui}</Providers>);
}

/** 세그먼트 한 칸을 누른다 — CDS `SegmentedTabs` 는 탭 버튼으로 선다. */
function clickSeg(label: string) {
  const hit = [...document.querySelectorAll('[role="tab"], button')]
    .find((n) => (n.textContent ?? '').includes(label));
  if (!hit) throw new Error(`세그먼트 「${label}」 칸을 못 찾았어요`);
  fireEvent.click(hit);
}

/** 화면 글자 + 뜻풀이(`title`) — 둘 다 화면의 글자다. */
function seen() {
  const titles = [...document.querySelectorAll('[title]')]
    .map((n) => n.getAttribute('title') ?? '').join('\n');
  return `${document.body.textContent ?? ''}\n${titles}`;
}

/** 「+1.52억」을 수로 되돌린다 — 화면에 **보이는 해상도**로 합을 재려는 것이다. */
function parseEok(s: string): number {
  const m = /^([+−-]?)([\d.]+)억$/.exec(s.trim());
  if (!m) throw new Error(`억 꼴이 아니에요: ${s}`);
  return (m[1] === '−' || m[1] === '-' ? -1 : 1) * Number(m[2]);
}

describe('폭포 — 합계가 **그린 막대들의 합**이다 [지시 #4]', () => {
  it('막대 수·값·합계가 적재물의 `bars` 와 한 자도 안 틀린다', () => {
    const u = rtl(<BacktestView />);
    const wf = BT.variants.find((v) => v.id === 'A@1.0')!.waterfall;
    const cols = [...document.querySelectorAll('.sr-wf-col')];
    /* 성분 + 합계 한 칸. 이름을 코드가 모르므로 **개수가 적재물에서 온다**. */
    expect(cols.length).toBe(wf.bars.length + 1);

    const vals = [...document.querySelectorAll('.sr-wf-val')]
      .map((n) => n.textContent ?? '');
    expect(vals.length).toBe(wf.bars.length + 1);
    wf.bars.forEach((b, i) => {
      expect(vals[i]).toBe(eok(b.value));
      /* 이름표도 적재물의 것이다 — 화면이 제 낱말을 안 지어낸다. */
      expect(cols[i]!.textContent).toContain(b.label);
    });

    /* ① 적재물 수준의 항등식 — 합계 막대가 성분의 합을 적는다. */
    const sum = wf.bars.reduce((a, b) => a + b.value, 0);
    expect(vals[vals.length - 1]).toBe(eok(sum));
    expect(sum).toBeCloseTo(wf.total, 0);

    /* ② **보이는 해상도**에서도 맞아떨어진다 — 억 둘째 자리 반올림이 칸마다
       최대 0.005억 이므로 그 누적만큼만 허용한다. */
    const shown = vals.slice(0, -1).map(parseEok);
    const shownTotal = parseEok(vals[vals.length - 1]!);
    expect(Math.abs(shown.reduce((a, b) => a + b, 0) - shownTotal))
      .toBeLessThanOrEqual(0.005 * (wf.bars.length + 1));

    /* 합계 칸만 짙은 중립 — 부호색이면 성분과 같은 층으로 읽힌다. */
    expect(cols[cols.length - 1]!.textContent).toContain('합계');
    u.unmount();
  });

  it('폭포에도 각주에도 **크레딧 스프레드 칸이 없다** — 그 발견은 RV 줄의 몫이다', () => {
    const u = rtl(<BacktestView />);
    const wfText = [...document.querySelectorAll('.sr-waterfall [title]')]
      .map((n) => `${n.getAttribute('title')}\n${n.textContent}`).join('\n');
    expect(wfText).not.toMatch(/크레딧 스프레드/);
    expect(wfText).not.toMatch(/베이시스/);
    /* 대신 RV 줄에 **살아 있다** — 서브라인과 그 줄의 뜻풀이, 둘뿐이다. */
    expect(screen.getAllByText(/국고−IRS 베이시스/).length).toBeGreaterThan(0);
    u.unmount();
  });

  it('소스가 옛 폭포 칸을 **집지 않는다**', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const dir = path.join(import.meta.dirname, '..', 'src', 'pm', 'trading');
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.tsx'))) {
      /* ★**주석을 걷어 내고** 읽는다. 「`wf.total` 을 따로 안 집는다」라고 적은
         그 줄이 글자 가드에 걸리면, 다음 사람은 코드가 아니라 **설명을 지워서**
         초록을 얻는다(`memory/ban-list-read-as-code` 의 그 판례). 재는 것은
         글자가 아니라 **사용**이다. */
      const src = fs.readFileSync(path.join(dir, f), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      for (const bad of ['wf.creditSpread', 'wf.basis', 'wf.rate', 'wf.carryRoll',
        'wf.cost', 'wf.total']) {
        expect(src.includes(bad), `${f} 에 \`${bad}\` 가 남아 있어요`).toBe(false);
      }
    }
  });
});

describe('배분 그림 — **DV01 겹친면** [지시 #5]', () => {
  it('백테스트: 일별 칸 수가 날짜 수이고 세로축이 억원/bp 다', () => {
    const u = rtl(<BacktestView />);
    const cols = [...document.querySelectorAll('.sr-fb-area .sr-fb-col')];
    expect(cols.length).toBe(BT.dates.length);
    /* 칸마다 슬리브 띠 셋. 몫이 아니라 크기라 **높이가 날마다 다르다**. */
    const segs = [...cols[0]!.querySelectorAll('.sr-fb-seg')];
    expect(segs.length).toBe(BT.keys.length);
    expect(seen()).toMatch(/억원\/bp/);
    /* 툴팁에 **위험 몫도 같이** 선다 — `weights` 가 남은 이유. */
    expect(cols[0]!.getAttribute('title')).toMatch(/위험 몫 \d+\.\d%/);
    u.unmount();
  });

  it('백테스트: 축 밑에 「위험 비중은 매주 1/3씩 동일」이 선다', () => {
    const u = rtl(<BacktestView />);
    expect(screen.getAllByText(AXIS_NOTE).length).toBe(1);
    u.unmount();
  });

  it('시뮬: 주간 칸 수가 경로 길이이고, 축 밑에 **괄호 붙은** 문장이 선다', () => {
    const u = rtl(<SimulationView />);
    const sc = SIM.combos.A!.scenarios[0]!;
    const cols = [...document.querySelectorAll('.sr-fb-area .sr-fb-col')];
    expect(cols.length).toBe(sc.path.length);
    /* 이 줄은 **두 번 뒤집혔다**. 한때 뺐던 까닭은 거짓이었기 때문이다 —
       배분기가 시뮬 경로 자신의 손익에서 σ 를 재어 위험 몫이 momentum 0.998
       까지 쏠렸다. σ 를 「시작일 기준 과거 60영업일」로 얼린 뒤 다시 구운
       적재물에서는 624칸(조합 둘 × 시나리오 넷 × 26주 × 슬리브 셋)이 **전부**
       1/3 이고 최악 편차가 3.33e-07 이다(실측 2026-12-03 통합).

       그래서 지금 참이고, 참이므로 **있어야 한다**. 아래 둘째 줄이 중요하다:
       시뮬에 서는 것은 **괄호 붙은 판**이다. 민판(백테스트 것)이 여기 서면
       「변동성을 어디서 쟀나」가 빠진 채로 같은 주장을 하게 된다. */
    expect(screen.queryByText(AXIS_NOTE_SIM)).not.toBeNull();
    expect(screen.queryByText(AXIS_NOTE)).toBeNull();
    u.unmount();
  });

  it('시뮬의 **적재물 쪽** 위험 몫이 정말 1/3 이다 — 문장이 수를 앞서지 않게', () => {
    /* 위 테스트는 「문장이 섰나」를 재고, 이것은 「그 문장이 참인가」를 잰다.
       둘을 가르는 까닭: 앞판에서 화면은 멀쩡했고 **수가 틀렸다**. */
    for (const combo of Object.values(SIM.combos)) {
      for (const s of combo.scenarios) {
        for (let i = 0; i < s.path.length; i += 1) {
          for (const k of SIM.keys) {
            expect(Math.abs((s.weights[k]?.[i] ?? 0) - 1 / 3)).toBeLessThan(2e-6);
          }
        }
      }
    }
  });

  it('방식 C 에서만 총위험 배율 **선 하나**가 얹힌다', () => {
    const u = rtl(<BacktestView />);
    /* A 는 배율을 안 쓴다 — `riskScale` 이 `null` 이라 선이 없다. */
    expect(document.querySelectorAll('.sr-fb-area polyline').length).toBe(0);
    clickSeg('C 변동성 타이밍');
    expect(document.querySelectorAll('.sr-fb-area polyline').length).toBe(1);
    u.unmount();
  });
});

describe('시뮬 — 없어진 것 둘 [지시 #1·#3]', () => {
  it('Calmar 라는 낱말이 **글자에도 뜻풀이에도** 없다', () => {
    const u = rtl(<SimulationView />);
    const s = seen();
    for (const w of ['Calmar', 'calmar', 'CALMAR', '칼마']) {
      expect(s.includes(w), `시뮬에 「${w}」가 남아 있어요`).toBe(false);
    }
    u.unmount();
  });

  it('드로다운 스톱 손잡이가 없고, 조합은 둘뿐이다', () => {
    const u = rtl(<SimulationView />);
    const s = seen();
    expect(s).not.toMatch(/드로다운 스톱/);
    expect(s).not.toMatch(/스톱 발동/);
    expect(Object.keys(SIM.combos)).toEqual(['A', 'C']);
    u.unmount();
  });

  it('머리줄의 큰 글자가 **첫 시나리오의 손익**이다 — 최고·최저가 아니다', () => {
    const u = rtl(<SimulationView />);
    const lead = SIM.combos[SIM.defaultCombo]!.scenarios[0]!;
    const h = screen.getByText(`${lead.label} 손익 ${eok(lead.total)}`);
    expect(h).toBeTruthy();
    u.unmount();
  });

  it('램프 경고 한 줄이 **카드 위에 글자로** 선다(툴팁도 각주도 아니다)', () => {
    const u = rtl(<SimulationView />);
    expect(screen.getAllByText(
      '시나리오 경로는 매끄러운 램프예요 — 추세 추종에 유리하고 평균회귀에 불리해요.',
    ).length).toBe(1);
    u.unmount();
  });

  it('표의 열이 **시나리오·손익·최대낙폭·재배분 횟수 + 슬리브 셋**이다', () => {
    const u = rtl(<SimulationView />);
    const th = [...document.querySelectorAll('th')].map((n) => n.textContent ?? '');
    expect(th).toEqual(['시나리오', '손익', '최대낙폭', '재배분 횟수',
      ...SIM.keys.map((k) => ({ rv: 'RV', mr: 'MR', momentum: 'Momentum' }[k] ?? k))]);
    u.unmount();
  });

  it('시나리오 개수를 **코드가 모른다** — 넷에서 셋으로 줄여도 같은 화면이다', () => {
    /* Crisis 가 빠질 수 있다(코디네이터 2026-12-03). 그때 깨질 자리는 넷이다 —
       ① 머리줄 ② 표 ③ 배분 패널의 스위치 ④ 기본 시나리오. 적재물의 조합 C 가
       **셋**이므로 손잡이 하나로 그 넷을 전부 다시 그린다. */
    const u = rtl(<SimulationView />);
    const four = SIM.combos.A!.scenarios;
    const three = SIM.combos.C!.scenarios;
    expect(four.length).toBe(4);
    expect(three.length).toBe(3);
    expect([...document.querySelectorAll('tbody tr')].length).toBe(four.length);

    clickSeg('C 변동성 타이밍');
    expect([...document.querySelectorAll('tbody tr')].length).toBe(three.length);
    /* 머리줄도 **C 의 첫째**를 집는다 — 「base」를 코드가 알고 있으면 여기가 는다. */
    expect(screen.getByText(`${three[0]!.label} 손익 ${eok(three[0]!.total)}`))
      .toBeTruthy();
    /* 배분 패널의 기본 시나리오도 살아 있는 것 중 하나다 — 빠진 Crisis 를
       가리키고 있으면 그림이 빈다. */
    expect(document.querySelectorAll('.sr-fb-area .sr-fb-col').length)
      .toBe(three[0]!.path.length);
    u.unmount();
  });
});

describe('색 — 신원은 슬리브가, 부호는 막대가 [지시 #A1·#A2·#A3]', () => {
  it('슬리브 색이 **한 곳**에서 오고 빨강·파랑이 아니다', () => {
    /* 빨강·파랑은 부호의 색이다(데스크 규약). 슬리브가 그 둘을 쓰면 같은
       카드에서 「파랑 = 손실」과 「파랑 = RV」가 싸운다. */
    for (const k of BT.keys) {
      const t = SLEEVE_TOKEN[k];
      expect(t, `${k} 에 신원색이 없어요`).toBeTruthy();
      expect(t).not.toContain('--sr-up');
      expect(t).not.toContain('--sr-down');
      /* 토큰이어야 한다 — 이 리포의 hex 는 `direction.css` 에만 산다
         (CLAUDE.md 규칙 3 · `guards/color-source`). */
      expect(t).toMatch(/^var\(--sr-/);
    }
    /* 셋이 서로 다르다. */
    expect(new Set(BT.keys.map((k) => SLEEVE_TOKEN[k])).size).toBe(BT.keys.length);
  });

  it('폭포 막대가 **부호색**이고 회색이 하나도 없다', () => {
    const u = rtl(<BacktestView />);
    const wf = BT.variants.find((v) => v.id === 'A@1.0')!.waterfall;
    const fills = [...document.querySelectorAll('.sr-waterfall .sr-wf-bar')]
      .map((n) => (n as HTMLElement).style.background);
    expect(fills.length).toBe(wf.bars.length + 1);
    wf.bars.forEach((b, i) => {
      expect(fills[i]).toBe(b.value > 0 ? 'var(--sr-up)'
        : b.value < 0 ? 'var(--sr-down)' : 'var(--color-fgMuted)');
    });
    /* 합계만 짙은 잉크 — 성분과 같은 층으로 안 읽히게. */
    expect(fills[fills.length - 1]).toBe('var(--color-fg)');
    for (const f of fills) expect(f).not.toContain('fgMuted 30%');
    u.unmount();
  });

  it('시뮬 막대도 부호색이고, 슬리브 이름 옆에 **신원색 점**이 선다', () => {
    const u = rtl(<SimulationView />);
    const sc = SIM.combos[SIM.defaultCombo]!.scenarios[0]!;
    const rows = [...document.querySelectorAll('.sr-fb-track .sr-fb-box')]
      .map((n) => (n as HTMLElement).style.background);
    /* 시나리오마다 결합 북 1 + 슬리브 n. */
    const per = 1 + SIM.keys.length;
    expect(rows.length).toBe(SIM.combos[SIM.defaultCombo]!.scenarios.length * per);
    expect(rows[0]).toBe('var(--color-fg)');
    SIM.keys.forEach((k, i) => {
      const v = sc.bySleeve[k] ?? 0;
      expect(rows[1 + i]).toBe(v > 0 ? 'var(--sr-up)'
        : v < 0 ? 'var(--sr-down)' : 'var(--color-fgMuted)');
    });
    /* 점은 색이 유일한 단서가 되지 않게 **이름 옆에** 선다. */
    const dots = [...document.querySelectorAll<HTMLElement>('[style*="background"]')]
      .map((n) => n.style.background)
      .filter((b) => b.startsWith('var(--sr-'));
    for (const k of SIM.keys) {
      expect(dots.includes(SLEEVE_TOKEN[k]!), `${k} 점이 없어요`).toBe(true);
    }
    u.unmount();
  });
});

describe('눈금과 머리 [지시 #A5·#A7]', () => {
  it('둥근 눈금이 **0 을 반드시 담고** 단계가 1·2·2.5·5 의 배수다', () => {
    for (const [lo, hi] of [[-113e6, 510e6], [-1, 1], [0, 7.3e8], [-3e8, 0]]) {
      const t = niceTicks(lo!, hi!);
      expect(t).toContain(0);
      expect(t[0]).toBeLessThanOrEqual(lo!);
      expect(t[t.length - 1]!).toBeGreaterThanOrEqual(hi!);
      const step = t[1]! - t[0]!;
      const m = step / 10 ** Math.floor(Math.log10(step));
      expect([1, 2, 2.5, 5, 10]).toContain(Number(m.toFixed(6)));
      /* 칸 간격이 고르다 — 축이 거짓말을 안 한다. */
      for (let i = 1; i < t.length; i += 1) {
        expect(t[i]! - t[i - 1]!).toBeCloseTo(step, 6);
      }
    }
  });

  it('시뮬 가로축 글자에 **0.00억**이 있다 — 0 선의 이름표', () => {
    const u = rtl(<SimulationView />);
    expect(screen.getAllByText('0.00억').length).toBeGreaterThan(0);
    u.unmount();
  });

  it('카드 제목 밑의 **회색 줄이 없다** — 그 글은 제목의 뜻풀이로 갔다', () => {
    const u = rtl(<BacktestView />);
    const h3 = [...document.querySelectorAll('h3')];
    expect(h3.length).toBeGreaterThan(0);
    for (const n of h3) {
      /* 제목 뒤에 형제 글줄이 붙어 있으면 그것이 그 회색 줄이다. */
      expect(n.parentElement?.parentElement?.children.length).toBe(1);
      expect(n.getAttribute('title')).toBeTruthy();
    }
    u.unmount();
  });

  it('백테스트 각주가 **한 줄**이다 — 앞 절만 세우고 전문은 뜻풀이로', () => {
    const u = rtl(<BacktestView />);
    const head = BT.sameScale.split(' — ')[0]!;
    const foot = screen.getByText(head);
    /* 접힐 글자가 애초에 없다 — 전문(두 절)이 화면에 안 선다.
       (`noWrap` 자체는 CDS 클래스라 jsdom 에서 계산이 안 된다.) */
    expect(head.length).toBeLessThan(BT.sameScale.length);
    expect(document.body.textContent).not.toContain(BT.sameScale);
    expect(foot.getAttribute('title')).toBe(BT.sameScale);
    u.unmount();
  });
});
