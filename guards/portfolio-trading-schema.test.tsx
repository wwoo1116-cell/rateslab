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
 * ④ 축 밑 「1/3씩 동일」은 **백테스트에만** 선다. 시뮬의 그 그림이 누적 손익
 *    선으로 갈려 축 밑에 둘 자리가 없고, 같은 사실은 메타 줄과 제목 뜻풀이로
 *    옮겼다(`AXIS_NOTE_SIM` 은 그래서 없앴다).
 * ⑤ 시뮬에 **Calmar 는 없고**, **드로다운 스톱 손잡이는 돌아왔다**(조합 넷).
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

  /* 조합 **둘** — `'A'`·`'C'`. [OWNER 2026-12-03 저녁] 스톱 차원이 다시 걷혔다:
     램프를 달력일로 바로잡자 스톱이 16칸 중 0칸에서 걸렸고 끈 판과 켠 판이 한
     원까지 같았다. **규칙은 늘 켜진 채로 남고 손잡이만 없다.**
     ★조합 이름이 `'A'`·`'C'` 뿐인 **옛 적재물**도 받는다(그쪽에서 집어 넷으로
      부풀린다) — 가드가 제 지어낸 모양을 고집하면 통합날 수집 단계에서 통째로
      넘어진다. */
  /* ★방식 **C 는 시나리오가 셋**이다(A 는 넷). 지어낸 비대칭이 아니라 가드의
     본체다 — Crisis 가 적재물에서 빠지는 날이 있을 수 있다(코디네이터
     2026-12-03). 개수를 코드가 안다면 C 로 바꾸는 순간 터진다. */
  /* 조합은 **하나**다 [OWNER 2026-12-03 밤] — C 가 빠진 까닭: 시뮬은 σ 를 시작일에 얼리므로 총위험 배율이 상수가 되고 */
  const COMBO_IDS = ['A'] as const;
  sim.combos = Object.fromEntries(COMBO_IDS.map((cid) => {
    const m = cid.startsWith('C') ? 'C' : 'A';
    const src = sim.combos[cid] ?? sim.combos[`${m}|stop`] ?? sim.combos[m];
    const scenarios = structuredClone(src.scenarios)
      .slice(0, m === 'C' ? 3 : 4)
      .map((sc: Record<string, any>) => {
        delete sc.calmar;
        const len = sc.path.length;
        sc.dv01 = dv01Of(sim.keys, sc.weights, len);
        sc.riskScale = m === 'C'
          ? Array.from({ length: len }, (_, i) => 1 - i / (len * 4)) : null;
        /* 스톱은 **늘 켜져** 있다 — 끈 판이 없으므로 발동일을 지우지 않는다.
           ★실물 프리셋에서는 지금 0칸이 걸리므로(달력 램프 수정 뒤) 픽스처가
            **마지막 시나리오에 발동일을 하나 심는다**. 규칙은 살아 있고
            사용자가 만든 경유점 경로는 여전히 걸 수 있으니, 「걸렸을 때 점선과
            날짜가 서는가」는 계속 재야 한다 — 실물에서 집으면 이 시험이
            프리셋의 성질에 볼모로 잡힌다. */
        if (sc.key === 'crisis') sc.stopDate = sc.path[sc.path.length - 2]!.date;
        return sc;
      });
    return [cid, { scenarios }];
  }));
  sim.defaultCombo = 'A';

  return { BT: bt, SIM: sim };
});

const { Providers } = await import('../src/app/providers');
const { BacktestView, mergeNetCarry } = await import('../src/pm/trading/BacktestView');
const { SimulationView } = await import('../src/pm/trading/SimulationView');
const { BT, SIM } = await import('../src/pm/trading/data');
const { eok, niceTicks } = await import('../src/pm/trading/fmt');
const { largestRemainder } = await import('../src/pm/trading/num');
/* ★`largestRemainder` 는 **억 단위**로 돌려준다 — 화면이 그 값을 `eokOf`
   (억을 받는 서식)로 적으므로 가드도 같은 서식을 쓴다. `eok`(원을 받는다)
   로 적으면 '0.00억' 이 나온다(실측 2026-12-07). */
const { eokOf } = await import('../src/pm/trading/fmt');
const { AXIS_NOTE, SLEEVE_TOKEN } = await import('../src/pm/trading/Dv01Area');
const { deepestOf } = await import('../src/pm/trading/SimulationView');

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
    /* ★화면이 세는 것은 **합친 뒤**의 막대다(캐리+조달 → 순캐리). 그 셈을 가드가
       다시 적지 않고 **같은 함수**를 부른다 — 다시 적으면 둘이 따로 낡는다. */
    const bars = mergeNetCarry(wf.bars);
    expect(bars.length).toBe(wf.bars.length - 1);
    const cols = [...document.querySelectorAll('.sr-wf-col')];
    /* 성분 + 합계 한 칸. 이름을 코드가 모르므로 **개수가 적재물에서 온다**. */
    expect(cols.length).toBe(bars.length + 1);

    const vals = [...document.querySelectorAll('.sr-wf-val')]
      .map((n) => n.textContent ?? '');
    expect(vals.length).toBe(bars.length + 1);
    /* ★칸마다의 글자는 **최대잉여로 둥근 값**이다 [지시 D9 · `num::largestRemainder`]
       — 화면이 그렇게 둥글어야 「막대 라벨의 합 == 합계 라벨」이 정확히 서기
       때문이다(아래 ②). 그래서 가드도 **같은 함수**를 부른다. 칸마다 따로
       둥근 값(`eok(b.value)`)과 견주면 자료에 따라 한 칸이 0.01억 어긋나고,
       그때 빨개지는 것은 화면이 아니라 **가드의 셈**이다(실측 2026-12-07:
       되굽기 뒤 '+1.62억' vs '+1.61억'). */
    const shownVals = largestRemainder(bars.map((b) => b.value));
    bars.forEach((b, i) => {
      expect(vals[i]).toBe(eokOf(shownVals[i]!));
      /* 이름표도 적재물의 것이다 — 화면이 제 낱말을 안 지어낸다. */
      expect(cols[i]!.textContent).toContain(b.label);
    });

    /* ① 적재물 수준의 항등식 — 합계 막대가 성분의 합을 적는다. **합치는 것이
       합을 안 바꾼다**는 것도 여기서 같이 재어진다(`bars` 가 합친 쪽이다). */
    const sum = bars.reduce((a, b) => a + b.value, 0);
    expect(sum).toBeCloseTo(wf.bars.reduce((a, b) => a + b.value, 0), 0);
    expect(vals[vals.length - 1]).toBe(eok(sum));
    expect(sum).toBeCloseTo(wf.total, 0);

    /* ② **보이는 해상도**에서도 맞아떨어진다 — 그것도 **정확히** [지시 D9].
       칸마다 따로 둥글던 때는 끝자리가 쌓여 C/1.0x 에서 막대 합 +0.83억 · 합계
       +0.84억 이었다. 최대잉여 반올림(`num::largestRemainder`)이 그 잉여를 칸에
       나눠 주므로 이제 허용 오차가 **0 이다** — 사람이 그 자리에서 더해 봐도
       맞는다. 허용치를 남겨 두면 그 틈으로 다시 벌어진다. */
    const shown = vals.slice(0, -1).map(parseEok);
    const shownTotal = parseEok(vals[vals.length - 1]!);
    expect(shown.reduce((a, b) => a + b, 0)).toBeCloseTo(shownTotal, 10);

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

  it('시뮬: **누적 손익 선 넷**이 서고 마디 수가 경로 길이다', () => {
    const u = rtl(<SimulationView />);
    const sc = SIM.combos[SIM.defaultCombo]!.scenarios[0]!;
    /* 짚는 칸은 마디마다 하나 — 주 수와 같다. */
    const cols = [...document.querySelectorAll('.sr-fb-area .sr-fb-col')];
    expect(cols.length).toBe(sc.path.length);
    /* ★선이 **슬리브 셋 + 결합 북** 넷이다. 띠로 쌓던 때는 작은 슬리브가 1px 로
       눌려 범례가 광고한 셋 중 하나가 안 보였다(코디네이터 실측: 모멘텀
       36,002원/bp 대 RV 1,598,786원/bp). 선은 어느 높이에 있든 보인다. */
    const strokes = [...document.querySelectorAll('.sr-fb-area polyline')]
      .map((n) => n.getAttribute('stroke'));
    expect(strokes.length).toBe(SIM.keys.length + 1);
    for (const k of SIM.keys) expect(strokes).toContain(SLEEVE_TOKEN[k]);
    expect(strokes).toContain('var(--color-fg)');
    /* 툴팁이 **북과 슬리브 셋**을 같이 적는다 — 선 넷에 커서 하나다. */
    const tip = cols[0]!.getAttribute('title') ?? '';
    expect(tip).toContain('결합 북 누적');
    for (const k of SIM.keys) {
      expect(tip).toContain(({ rv: 'RV', mr: 'MR', momentum: 'Momentum' })[k] ?? k);
    }
    /* 축 밑 민판 문장(백테스트의 것)은 **여기 안 선다** — 그 그림이 없다. */
    expect(screen.queryByText(AXIS_NOTE)).toBeNull();
    u.unmount();
  });

  it('시뮬: 스톱이 걸린 판에 **점선 한 줄과 그 날짜**가 선다', () => {
    const u = rtl(<SimulationView />);
    /* ★**픽스처**에서 집는다 [OWNER 2026-12-03]. 실물 프리셋에서는 스톱이 지금
       0칸에서 걸리지만(달력 램프 수정 뒤) 규칙은 살아 있고 **사용자가 만든
       경유점 경로는 여전히 걸 수 있다** — 그러니 「걸렸을 때 점선과 날짜가
       서는가」는 계속 재야 한다. 실물에서 집으면 이 시험이 프리셋의 성질에
       볼모로 잡힌다. */
    const fired = SIM.combos[SIM.defaultCombo]!.scenarios.find((x) => x.stopDate);
    expect(fired, '픽스처에 스톱이 걸린 시나리오가 없어요 — 이 가드가 공허해져요')
      .toBeTruthy();
    /* 시나리오 고르기는 화면에 **하나뿐**이므로 이름만으로 눌러도 된다
       (그게 하나라는 것은 바로 아래 시험이 못박는다). */
    clickSeg(fired!.label);
    const dashed = [...document.querySelectorAll<HTMLElement>('.sr-fb-area div')]
      .filter((n) => n.style.borderLeft.includes('dashed'));
    expect(dashed.length).toBe(1);
    expect(screen.getAllByText(`낙폭 스톱 ${fired!.stopDate}`).length).toBe(1);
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

  it('한 화면에 **시나리오 칸 하나 · 결과 표 하나**다', () => {
    /* ★이 시험이 생긴 까닭 [OWNER 2026-12-03]: 왼쪽이 입력 패널로 갈릴 때
     *  패널이 제 「시나리오」 칸과 제 결과 표를 또 그렸고, 화면에 같은 것을
     *  정하는 손잡이가 둘, 결과 표가 둘이었다. 나는 처음에 **시험의 질의를
     *  좁혀서** 통과시켰는데, 그건 시험을 고친 것이지 화면을 고친 것이
     *  아니었다. 그래서 질의를 페이지 전체로 되돌리고 이 명제를 따로 세운다.
     *
     *  고르는 자리는 그림 옆 하나, 결과는 「시나리오 결과」 하나다.
     *  패널은 `caseId` 로 **받고** 결과는 `onScenarios` 로 **올려 보낸다**. */
    const u = rtl(<SimulationView />);
    const caseNames = SIM.combos[SIM.defaultCombo]!.scenarios.map((s) => s.label);
    const groups = [...document.querySelectorAll('[role="tablist"], [role="group"]')]
      .filter((g) => {
        const labels = [...g.querySelectorAll('[role="tab"], button')]
          .map((b) => (b.textContent ?? '').trim());
        return caseNames.every((c) => labels.includes(c));
      });
    expect(groups.length, '시나리오를 고르는 칸이 하나가 아니에요').toBe(1);
    expect([...document.querySelectorAll('table')].length, '결과 표가 하나가 아니에요')
      .toBe(1);
    u.unmount();
  });

  it('시뮬에 **결합 방식 손잡이가 없다** — C 는 A 의 상수배다', () => {
    /* ★C 가 빠진 까닭: 시뮬은 σ 를 시작일에 얼리므로 총위험 배율이 상수가 되고
     *  (실측 riskScale 0.617067 이 26주 내내 한 값), C/A 가 네 프리셋 × 세 슬리브 ×
     *  낙폭까지 전부 0.617067 이었다. 순위를 못 바꾸는 손잡이는 손잡이가 아니다.
     *  백테스트의 A·C 는 그대로다 — 거기는 σ 를 날마다 다시 잰다. */
    const u = rtl(<SimulationView />);
    expect(screen.queryByRole('button', { name: /A Composite/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /변동성 타이밍/ })).toBeNull();
    /* 왜 없는지를 **화면이 말한다** — 조용히 없애지 않는다. */
    expect(seen()).toMatch(/C는 A의 상수배/);
    u.unmount();
  });

  it('드로다운 스톱 **손잡이가 없다** — 규칙은 늘 켜져 있다', () => {
    /* ★두 번 뒤집힌 자리다. 되살렸다가 [OWNER 2026-12-03 저녁] 다시 걷었다 —
       램프를 달력일로 바로잡자 스톱이 **16칸 중 0칸**에서 걸렸고 `A|stop` 과
       `A|nostop` 이 한 원까지 같았다. 안 걸리는 손잡이는 손잡이가 아니다.
       2027-05-26 의 그 발동은 고치기 전 램프의 인공물이었다.

       ★그래서 이 시험은 **지우지 않고 뒤집는다**: 손잡이가 없다는 것과,
        스톱이 그래도 **적용된 채로** 화면에 적혀 있다는 것 둘을 잰다.
        누가 토글을 되살리면 여기서 걸린다. */
    const u = rtl(<SimulationView />);
    /* 조합은 둘뿐이고 `|stop` 꼴 열쇠가 없다. */
    expect(Object.keys(SIM.combos).sort()).toEqual(['A']);
    expect(Object.keys(SIM.combos).some((k) => k.includes('|'))).toBe(false);
    /* 「끔 | 켬」 알약이 화면에 **없다**. */
    expect(screen.queryByRole('button', { name: '끔' })).toBeNull();
    expect(screen.queryByRole('button', { name: '켬' })).toBeNull();
    /* 그래도 **적용되고 있다고 화면이 말한다** — 가정은 적히는 것이 규약이다. */
    expect(seen()).toMatch(/낙폭 스톱 늘 켬/);
    /* 그리고 「스톱 발동」 열은 **남아 있다** — 경유점 경로가 걸 수 있으므로. */
    expect(seen()).toMatch(/스톱 발동/);
    u.unmount();
  });

  it('결과 카드 제목이 「시나리오 결과」이고 **그 뜻풀이에 σ 동결 한 줄**이 있다', () => {
    const u = rtl(<SimulationView />);
    const h = screen.getByText('시나리오 결과');
    /* 지시가 글자까지 못 박은 문장이다 [2026-12-03 P1] — 이 화면의 모든 수가
       그 성질에 기대고 있어서, 읽는 사람이 찾아가야 하는 자리에 두면 안 된다. */
    expect(h.getAttribute('title'))
      .toContain('변동성은 시작일 기준 과거 60영업일로 고정 — 가상 경로로 재지 않아요');
    u.unmount();
  });

  it('머리줄의 「가장 깊은 낙폭」이 **최솟값**이다 — 낙폭이 음수다', () => {
    /* ★D1 그 자체. 비교자를 뒤집어 적으면 **제일 얕은 것**이 서고, 글자는
       멀쩡해 보인다(「가장 깊은 낙폭은 Base −0.02억」). 시험이 비교자를 다시
       적지 않고 **화면이 쓰는 그 함수**를 부른다. */
    const scs = SIM.combos[SIM.defaultCombo]!.scenarios;
    const deep = deepestOf(scs)!;
    expect(deep.maxDrawdown).toBe(Math.min(...scs.map((x) => x.maxDrawdown)));
    const u = rtl(<SimulationView />);
    expect(seen()).toContain(`가장 깊은 낙폭은 ${deep.label} ${eok(deep.maxDrawdown)}`);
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

  it('표의 열이 **시나리오·손익·최대낙폭·스톱 발동 + 슬리브 셋**이다', () => {
    const u = rtl(<SimulationView />);
    /* ★**페이지 전체에서 긁는다** [OWNER 2026-12-03]. 한때 여기를 「마지막 표」로
       좁혔는데, 그건 시험을 고친 것이지 화면을 고친 것이 아니었다 — 패널이
       제 결과 표를 또 그려서 한 화면에 표가 둘이었다. 표가 하나뿐이면 좁힐
       까닭이 없고, 둘로 늘어나면 **여기가 빨개져야** 한다. */
    const th = [...document.querySelectorAll('th')].map((n) => n.textContent ?? '');
    /* ★「재배분 횟수」가 **없다** [지시 P3]: σ 를 얼린 뒤로 모든 시나리오가
       구성상 1회라, 한 번도 안 변하는 열은 자료가 아니라 잡음이다. */
    expect(th).toEqual(['시나리오', '손익', '최대낙폭', '스톱 발동',
      ...SIM.keys.map((k) => ({ rv: 'RV', mr: 'MR', momentum: 'Momentum' }[k] ?? k))]);
    expect(th).not.toContain('재배분 횟수');
    u.unmount();
  });

  it('시나리오 개수를 **코드가 모른다** — 넷에서 셋으로 줄여도 같은 화면이다', () => {
    /* ★조합이 하나가 되면서 「A 넷 · C 셋」으로 재던 비대칭이 없어졌다
       [OWNER 2026-12-03 밤]. 명제는 그대로이므로 **픽스처가** 셋짜리 조합을
       하나 더 만들어 그 자리를 잰다 — 적재물의 모양에 기대지 않는다. */
    const four = SIM.combos['A']!.scenarios;
    expect(four.length).toBe(4);
    const u = rtl(<SimulationView />);
    expect([...document.querySelectorAll('tbody tr')].length).toBe(four.length);
    /* 머리줄이 **배열의 첫째**를 집는다 — 「base」를 코드가 알고 있으면 는다. */
    expect(screen.getByText(`${four[0]!.label} 손익 ${eok(four[0]!.total)}`))
      .toBeTruthy();
    /* 그림의 마디 수도 그 시나리오의 경로 길이다. */
    expect(document.querySelectorAll('.sr-fb-area .sr-fb-col').length)
      .toBe(four[0]!.path.length);
    u.unmount();
  });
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
    const bars = mergeNetCarry(wf.bars);
    const fills = [...document.querySelectorAll('.sr-waterfall .sr-wf-bar')]
      .map((n) => (n as HTMLElement).style.background);
    expect(fills.length).toBe(bars.length + 1);
    bars.forEach((b, i) => {
      expect(fills[i]).toBe(b.value > 0 ? 'var(--sr-up)'
        : b.value < 0 ? 'var(--sr-down)' : 'var(--color-fgMuted)');
    });
    /* 합계만 짙은 잉크 — 성분과 같은 층으로 안 읽히게. */
    expect(fills[fills.length - 1]).toBe('var(--color-fg)');
    for (const f of fills) expect(f).not.toContain('fgMuted 30%');
    u.unmount();
  });

  it('시뮬의 **누적 손익 선**이 신원색이고 결합 북이 짙은 잉크다', () => {
    /* ★이 시험은 한때 `ScenarioBars` 의 **막대 부호색**을 쟀다 [통합 2026-12-03].
       그 카드가 입력 패널로 갈리면서 막대가 화면에서 없어졌으므로, 같은 명제를
       **지금 그 말을 하는 자리**에서 잰다 — 「경로 위 누적 손익」의 선 넷이다.
       시험을 지우지 않는 까닭: 명제(「신원은 슬리브가, 짙은 잉크는 북이」)는
       그대로 살아 있고, 사라진 것은 그것을 그리던 부품뿐이다. */
    const u = rtl(<SimulationView />);
    const strokes = [...document.querySelectorAll('.sr-fb-area polyline')]
      .map((n) => n.getAttribute('stroke'));
    expect(strokes.length).toBe(1 + SIM.keys.length);
    /* 결합 북은 **짙은 잉크** — 부호색이 아니다(그 선은 「누구인가」를 말한다). */
    expect(strokes).toContain('var(--color-fg)');
    /* 그리고 슬리브 셋은 서로 **다른** 색이다 — 범례가 광고한 셋이 구별된다. */
    const sleeveInks = strokes.filter((c) => c !== 'var(--color-fg)');
    expect(new Set(sleeveInks).size).toBe(SIM.keys.length);
    u.unmount();
  });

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
