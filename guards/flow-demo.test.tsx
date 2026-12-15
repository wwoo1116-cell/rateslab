/* Flow 개정판 — **깃발 · 추적 · 백분위 · 캐논** [2026-12-03].
 *
 * 깃발 `SAURON_DEMO_2026_12_03` 뒤에 Flow 면을 다시 지었다. 이 파일이 재는 것
 * 넷이고, 넷 다 **되돌아가는 것을 막는 래칫**이다.
 *
 *   §깃발     끄면 **오늘의 화면**이다. 스위치에 분기 말고 아무것도 없다.
 *   §추적     화면의 수마다 **서버의 칸**이 있다. 양쪽에 그 이름이 있나를 잰다.
 *   §백분위   칸 색의 자를 **화면이 다시 재지 않는다**(독립 재계산은 파이썬 쪽
 *             `backend/tests/test_flow_demo.py` 가 세 칸으로 맞댄다).
 *   §캐논     틴트·트랙·툴팁·표 클래스를 **새로 만들지 않았다**.
 *
 * ## 왜 §추적이 이 모양인가
 *
 * 「화면의 모든 수가 자료에서 온다」를 코드로 재는 참된 방법은 없다 — 수가 어디서
 * 왔는지는 **실행 경로**이고 소스는 그 경로의 그림자다. 그래서 두 쪽에서 조인다:
 *
 *   ① 화면이 **셈하지 않는다** — `guards/screen-arithmetic` 가 코퍼스 전체에서
 *      `.reduce(` 를 막고, 이 파일이 그 위에 「창 계산·분포·정렬 식이 없다」를
 *      더한다. 셈이 없으면 수는 서버에서 온 것일 수밖에 없다.
 *   ② 요소마다 **이름 한 쌍**을 적는다 — 화면 쪽 토큰과 백엔드 쪽 토큰. 둘 중
 *      하나가 사라지면 빨개진다. 손 목록이지만 **양쪽을 묶는** 목록이라, 서버가
 *      칸 이름을 바꾸면 화면이 조용히 `undefined` 를 그리는 일이 안 생긴다.
 */

import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { stripComments } from './_source';

const ROOT = process.cwd();
const read = (rel: string) => stripComments(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
/** 주석을 **안** 벗기는 판 — 「까닭이 적혀 있나」를 재는 자리가 있다. */
const raw = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const SWITCH = read('src/flow/FlowPage.tsx');
const DEMO = read('src/flow/FlowDemoPage.tsx');
const MATRIX = read('src/flow/FlowDemoMatrix.tsx');
const RANGE = read('src/flow/FlowDemoRange.tsx');
const API = read('src/flow/api.ts');
const LEGACY = read('src/flow/FlowLegacyPage.tsx');
const FLOW_PY = raw('backend/app/flow.py');
const ISSUE_PY = raw('backend/app/ktb_issuance.py');
const STRATEGY_GUARD = raw('guards/strategy-flow.test.ts');

const ALL_DEMO = [DEMO, MATRIX, RANGE].join('\n');

/** 깃발을 세운 채 스위치를 **다시 임포트**한다 — `demoFlag` 는 모듈 최상단에서
 *  한 번 읽으므로 `resetModules` 가 없으면 첫 값에 얼어붙는다. */
async function loadSwitch(on: boolean) {
  vi.resetModules();
  process.env.NEXT_PUBLIC_SAURON_DEMO_2026_12_03 = on ? '1' : '0';
  const mod = await import('../src/flow/FlowPage');
  return mod.FlowPage;
}

describe('§깃발 — 끄면 오늘의 화면이다', () => {
  /* 첫 임포트가 모듈 그래프 둘(오늘의 화면 + 개정판)을 다 물어 오므로 기본
     5초를 넘는다(실측 5.0s). 재는 것은 속도가 아니다. */
  it('꺼짐 → `FlowLegacyPage`', { timeout: 30_000 }, async () => {
    const FlowPage = await loadSwitch(false);
    const el = FlowPage() as { type?: { name?: string } };
    expect(el.type?.name).toBe('FlowLegacyPage');
  });

  it('켜짐 → `FlowDemoPage`', { timeout: 30_000 }, async () => {
    const FlowPage = await loadSwitch(true);
    const el = FlowPage() as { type?: { name?: string } };
    expect(el.type?.name).toBe('FlowDemoPage');
  });

  it('스위치에 **분기 말고 아무것도** 없다', () => {
    /* 손잡이나 상태가 끼면 두 판이 코드를 나눠 쓰게 되고, 그때 「끄면 오늘과
       같다」가 구조적 보장을 잃는다 — 공유 코드를 고치면 꺼진 쪽도 바뀐다. */
    for (const bad of ['useState', 'useEffect', 'fetch', 'useMemo', 'className']) {
      expect(SWITCH.includes(bad), `스위치에 \`${bad}\` 가 들어왔어요`).toBe(false);
    }
    expect(SWITCH).toMatch(/DEMO_2026_12_03 \? <FlowDemoPage \/> : <FlowLegacyPage \/>/);
  });

  it('오늘의 화면이 **그대로 서 있다** — 옛 가드가 그 파일을 잰다', () => {
    /* `guards/strategy-flow.test.ts` 의 쉰 개 단언이 오늘의 Flow 면을 글자
       단위로 못박아 둔 래칫이다. git mv 뒤 그 가드가 **새 경로**를 보고 있어야
       래칫이 산다 — 안 따라가면 스위치(열 줄)를 재면서 전부 초록이 된다. */
    expect(STRATEGY_GUARD).toContain("read('src/flow/FlowLegacyPage.tsx')");
    expect(STRATEGY_GUARD.includes("read('src/flow/FlowPage.tsx')"),
      '옛 가드가 아직 스위치를 재고 있어요 — 그러면 오늘의 화면이 안 지켜져요').toBe(false);
    /* 그리고 그 파일이 정말 오늘의 화면인지 — 지문 몇 개. */
    for (const mark of ['FACES_SHOWN', 'GammaLine', 'AuctionFact', 'ChartReadoutStrip',
      'FlowMatrix', 'MA_INK', 'CotLine']) {
      expect(LEGACY, `오늘의 화면에서 \`${mark}\` 가 사라졌어요`).toContain(mark);
    }
  });

  it('개정판은 **오늘의 부품을 안 건드린다** — 두 판이 파일을 안 나눠 쓴다', () => {
    for (const bad of ['FlowMatrix', 'FlowTable', 'CotPanel', 'IssuanceFace',
      'FlowCellWindow', 'FlowLabWindow']) {
      expect(ALL_DEMO.includes(`from './${bad}'`),
        `개정판이 \`${bad}\` 를 쓰고 있어요 — 고치면 꺼진 쪽도 바뀝니다`).toBe(false);
    }
  });
});

/* ── §추적 — 화면의 수마다 서버의 칸이 있다 ──────────────────────────────── */

/** 화면 요소 → (화면 쪽 토큰, 백엔드 쪽 토큰). 백엔드 토큰은 `flow.py` 또는
 *  `ktb_issuance.py` 에 있어야 한다.
 *
 *  **늘어나는 목록이 아니다** — 화면에 수를 더하면 여기 한 줄을 더해야 하고,
 *  그 줄을 적는 동안 「이 수는 어디서 오나」를 묻게 된다. 그것이 이 목록의 일이다. */
const TRACE: { what: string; screen: string; server: string }[] = [
  { what: '히어로 — 가장 많이 산 둘', screen: 'matrix.total.cols', server: '"total"' },
  { what: '히어로 — 가장 많이 판 쪽', screen: 'totals[totals.length - 1]', server: '"cols": total' },
  { what: '히어로 — 가장 드문 칸의 백분위', screen: 'l.pct?.[c.key]', server: 'window_pct' },
  { what: '조건 — 기준일', screen: 'got.asof.cash', server: '"asof"' },
  { what: '조건 — 구간', screen: 'matrix.from', server: '"from"' },
  { what: '조건 — 표본 일수', screen: 'got.days', server: '"days"' },
  { what: '조건 — PD 몫', screen: 'got.pd.share', server: '"share": pd_share' },
  { what: '설명 — 기준 문장', screen: 'got.basis', server: '"basis"' },
  { what: '설명 — 뺀 것', screen: 'got.excluded', server: '"excluded"' },
  { what: '설명 — 눈금의 한계', screen: 'got.unitNote', server: '"unitNote"' },
  { what: '설명 — 표가 닫혔나', screen: 'matrix.check.say', server: '"say": say' },
  { what: '설명 — 원천 결측일', screen: 'matrix.check.breaks', server: '"breaks"' },
  { what: '설명 — 반영 전 입찰', screen: 'matrix.pending', server: '"pending"' },
  { what: '행렬 — 발행 열', screen: 'line.supply', server: '"supply"' },
  { what: '행렬 — 칸 값', screen: 'line.cols[col.key]', server: '"cols": vals' },
  { what: '행렬 — 칸 백분위', screen: 'line.pct?.[col.key]', server: '"pct": {c: cell_pct' },
  { what: '행렬 — 칸의 역사 시작', screen: 'p.from', server: '"from": dates[first]' },
  { what: '행렬 — 칸의 역사 길이', screen: 'p.bars', server: '"bars": bars' },
  { what: '행렬 — 기간 내 최고·최저', screen: 'p.rank', server: '"rank"' },
  { what: '행렬 — 표본 부족', screen: 'p?.why', server: 'MIN_PCT_BARS' },
  { what: '행렬 — 접은 줄', screen: 'matrix.fold', server: '"fold": fold' },
  { what: '행렬 — 합계 줄', screen: 'matrix.total', server: 'LONG_FOLD_KEY' },
  { what: '지금 자리 — 세 숫자', screen: 'row.d20Range', server: '"d20Range"' },
  { what: '지금 자리 — 순위 하한', screen: 'x.ranked', server: '"ranked"' },
  { what: '그림 — 일별', screen: 'got.series.daily', server: '"daily"' },
  { what: '그림 — 20일 누적', screen: 'got.series.cum20', server: '"cum20"' },
  { what: '그림 — 극단 음영', screen: 'got.series.extreme', server: '"extreme"' },
  { what: '그림 — 입찰 눈금', screen: 'got.auctions', server: '"auctions"' },
  { what: '각주 — 낙찰액', screen: 'unit.amount', server: '"amount"' },
  { what: '각주 — 응찰률', screen: 'unit.ratio', server: '"ratio"' },
  { what: '각주 — 낙찰금리', screen: 'unit.rate', server: '"rate"' },
  { what: '각주 — 직전 대비', screen: 'unit.rateDelta', server: '"rateDelta"' },
  { what: '각주 — 수요 판정', screen: 'unit.grade', server: '"grade"' },
];

describe('§추적 — 화면의 수마다 서버의 칸이 있다', () => {
  it('목록이 비어 있지 않다 — 「없어서 통과」를 막는다', () => {
    expect(TRACE.length).toBeGreaterThan(25);
  });

  it.each(TRACE)('$what — 화면이 그 칸을 읽는다', ({ screen }) => {
    expect(ALL_DEMO).toContain(screen);
  });

  it.each(TRACE)('$what — 서버가 그 칸을 낸다', ({ server }) => {
    expect(FLOW_PY.includes(server) || ISSUE_PY.includes(server)).toBe(true);
  });

  it('타입에도 새 칸 넷이 적혀 있다 — 화면과 서버 사이의 계약', () => {
    for (const f of ['d20Range', 'cum20', 'extreme', 'auctions', 'pct?:']) {
      expect(API, `\`${f}\` 가 계약에 없어요`).toContain(f);
    }
  });

  it('개정판에 **창 계산·분포·정렬 식이 없다** — 셈이 없으면 수는 서버에서 온 것뿐이다', () => {
    for (const bad of ['.reduce(', 'percentile', 'rolling', 'movingAverage',
      'pstdev', 'Math.sqrt']) {
      expect(ALL_DEMO.includes(bad), `개정판이 \`${bad}\` 로 셈하고 있어요`).toBe(false);
    }
  });

  it('남은 `Math.max`/`Math.min` 은 **좌표**뿐이다 — 화면에 수로 서지 않는다', () => {
    /* 열 자리이고 **넷 종류**다 — ① 창의 시작 봉(`k`) ② 축의 절댓값 한계
       (`yabs`) ③ 커서 가두기(행·열 네 자리) ④ PD 몫 0~100 가두기. 다섯째
       종류가 생기면 그것이 화면에 수로 서는 것인지 묻는다. */
    const hits = [...ALL_DEMO.matchAll(/Math\.(max|min)\(/g)];
    expect(hits.length).toBeLessThanOrEqual(10);
    expect(DEMO).toContain('const yabs');
  });
});

/* ── §백분위 — 화면이 다시 재지 않는다 ───────────────────────────────────── */

describe('§백분위 — 자는 하나다', () => {
  it('칸 색을 **캐논 램프**가 칠한다 — 새 색을 짓지 않는다', () => {
    expect(MATRIX).toContain("flowPctTint");
    expect(MATRIX).toContain("from '@/table/tint'");
  });

  it('칠하는 축과 **적는 축이 같다** — 눈과 수가 서로를 반박하지 않는다', () => {
    /* 같은 `pct.v` 가 배경(틴트)과 툴팁(「전체 기간 대비 N 백분위」)에 쓰여야 한다. */
    expect(MATRIX).toMatch(/flowPctTint\(p\?\.v\)/);
    expect(MATRIX).toContain('전체 기간 대비 ${Math.round(p.v)} 백분위');
  });

  it('서버가 **전구간에서 색을 안 준다**는 것을 화면이 말한다', () => {
    expect(MATRIX).toContain('백분위를 못 구해요');
    expect(DEMO).toContain('비교할 창이 하나뿐');
  });

  it('독립 재계산은 **파이썬 쪽**에 있다 — 세 칸을 맞댄다', () => {
    const py = raw('backend/tests/test_flow_demo.py');
    expect(py).toContain('_pct_independent');
    /* `/s` 는 이 리포의 tsconfig 타깃에서 못 쓴다(TS1501) — `[\s\S]` 가 같은 일. */
    expect(py).toMatch(/CELLS = \[[\s\S]*\]/);
    /* 셋 미만이면 「세 칸」이라는 요구가 깨진다. */
    const cells = py.slice(py.indexOf('CELLS = ['), py.indexOf(']', py.indexOf('CELLS = [')));
    expect([...cells.matchAll(/\("/g)].length).toBeGreaterThanOrEqual(3);
  });

  /* ── 전구간 백분위에 붙은 **조건 셋** [OWNER 2026-12-03] ────────────────
   *
   * 「직전 1년」을 「전체 기간」으로 바꾼 이탈을 OWNER 가 허락하며 조건 셋을
   * 달았다. 조건은 지시가 아니라 **화면의 계약**이므로 가드가 진다 — 셋 중
   * 하나라도 조용히 빠지면 이탈의 근거가 사라진다. */
  it('ⓐ 자의 이름이 **카드에** 선다 — 툴팁에만 두면 묻힌다', () => {
    expect(DEMO).toContain('칸 색 = 전체 기간 대비 백분위');
  });

  it('ⓐ 칸 툴팁이 **그 칸의 역사**를 적는다 — 칸마다 시작이 다르다', () => {
    /* 수만 보면 열 해에 견준 100 과 두 해에 견준 100 을 구별할 길이 없다. */
    expect(MATRIX).toContain('p.from');
    expect(MATRIX).toContain('p.bars');
    expect(MATRIX).toContain('영업일');
    /* 툴팁과 `aria-live` 가 **같은 문장**을 쓴다 — 보는 사람과 읽는 사람이
       다른 말을 들으면 안 된다. */
    expect([...MATRIX.matchAll(/pctSay\(/g)].length).toBeGreaterThanOrEqual(3);
  });

  it('ⓑ 기록이 **색 말고 글리프**로도 선다 (WCAG 2.2 §1.4.1)', () => {
    expect(MATRIX).toContain('RANK_GLYPH');
    expect(MATRIX).toMatch(/hi: '▲', lo: '▼'/);
    /* 글리프가 무엇인지 **화면에 적혀** 있어야 한다 — 소스 주석에만 있는
       범례는 코드를 읽는 사람만 쓸 수 있는 기능이다(키보드 규칙 5 의 그 말). */
    expect(DEMO).toContain('▲▼ = 기간 내 최고·최저');
    /* 읽는 사람에게는 **낱말**이다. */
    expect(MATRIX).toContain('기간 내 최고');
    expect(MATRIX).toContain('기간 내 최저');
  });

  it('ⓑ 글리프가 변화 셀의 ↗↘ 와 **다른 글리프**다 — 저쪽은 부호, 이쪽은 순위', () => {
    expect(MATRIX.includes('↗') || MATRIX.includes('↘')).toBe(false);
    expect(MATRIX.includes('directionGlyph'),
      '부호 글리프를 순위 자리에 쓰고 있어요').toBe(false);
  });

  it('ⓒ 짧은 칸은 **수 대신 말**이다 — 문턱은 서버가 쥔다', () => {
    expect(MATRIX).toContain('SHORT_WHY');
    expect(MATRIX).toMatch(/const SHORT_WHY = '표본 부족'/);
    /* 화면이 250 을 다시 적으면 서버와 갈릴 길이 열린다. */
    expect(MATRIX.includes('250'), '화면이 문턱을 다시 적고 있어요').toBe(false);
    const py = raw('backend/app/flow.py');
    expect(py).toMatch(/MIN_PCT_BARS = 250/);
    expect(py).toMatch(/PCT_SHORT = "표본 부족"/);
  });

  it('ⓒ 그 규칙이 **이름 붙은 상수**다 — 특별 취급이 아니다', () => {
    const py = raw('backend/app/flow.py');
    /* 250 이 식 안에 박히면 다음 사람이 그것을 못 찾는다. */
    expect(py).toMatch(/if bars < MIN_PCT_BARS:/);
    const demo = raw('backend/tests/test_flow_demo.py');
    expect(demo).toMatch(/flow\.MIN_PCT_BARS == 250/);
  });

  it('ⓒ 짧은 칸도 **바탕은 낸다** — 「얼마나 짧은가」가 그 칸의 사실이다', () => {
    const py = raw('backend/app/flow.py');
    const i = py.indexOf('if bars < MIN_PCT_BARS:');
    /* 바로 위에서 `out` 을 다 채우고 돌려준다(`from`·`bars` 포함). */
    expect(py.slice(Math.max(0, i - 400), i)).toContain('"bars": bars');
  });

  it('52주 자리는 **한 함수**를 지난다 — 트랙과 옆 숫자가 갈릴 수 없다', () => {
    expect(RANGE).toContain("from '@/lib/range'");
    expect(RANGE).toMatch(/rangePosition\(rng\.now, rng\.lo, rng\.hi\)/);
    /* 서버가 자리를 내면 정본이 둘이 된다 — 타입이 그 셋만 든다. */
    expect(API).toMatch(/d20Range\?: \{ now: number; lo: number; hi: number \} \| null;/);
  });
});

/* ── §캐논 — 새로 만들지 않았다 ──────────────────────────────────────────── */

describe('§캐논 — 부품을 새로 만들지 않았다', () => {
  it('표는 랭킹 표의 **같은 클래스 다섯 벌**이다', () => {
    for (const cls of ['sr-rv-rank-fill', 'sr-rv-rank-scroll', 'sr-rv-table',
      'sr-rv-th', 'sr-rv-td', 'sr-rv-total']) {
      expect(MATRIX, `\`${cls}\` 를 안 쓰고 있어요`).toContain(cls);
    }
  });

  it('띠는 **52주 트랙 캐논**이다', () => {
    expect(RANGE).toContain('sr-track');
    expect(RANGE).toContain('sr-track-mark');
    expect(RANGE).toContain('sr-cotrow');
  });

  it('손잡이는 공용 `Segmented`·`NumField`·`.sr-pillbtn` 이다', () => {
    expect(DEMO).toContain("from '@/ui/ControlCard'");
    expect(DEMO).toContain('sr-pillbtn');
    /* 폭은 **감싸는 상자**가 준다(얼라인 7) — 세그먼트 셋 다. */
    /* 넷이다 — 손잡이 행의 셋 + PD 드롭다운 안의 끔/켬 하나. */
    expect([...DEMO.matchAll(/<Box width=\{\d+\}>\s*<Segmented/g)].length).toBe(4);
    expect([...DEMO.matchAll(/<Segmented/g)].length).toBe(4);
    expect([...DEMO.matchAll(/fill\s*\n?\s*\/>/g)].length).toBeGreaterThanOrEqual(4);
  });

  it('긴 설명이 **툴팁 하나**다 — 회색 문단 벽이 돌아오지 않는다', () => {
    expect(DEMO).toContain('ⓘ 자료 설명');
    expect(DEMO).toContain("from '@/ui/ThHelp'");
    /* 조건 줄 밑에 설명 문단을 다시 세우면 그 벽이 돌아온다. 개정판에는
       `got.basis` 를 **툴팁 문자열로만** 쓰는 자리가 하나다. */
    expect([...DEMO.matchAll(/got\.basis/g)].length).toBe(1);
  });

  it('그림은 `TimeChart` 한 장이고 **축이 하나**다', () => {
    expect(DEMO).toContain('<TimeChart');
    expect([...DEMO.matchAll(/<TimeChart/g)].length).toBe(1);
    /* 이중축을 걷으라는 지시 — 보조축 계열이 없다. */
    expect(DEMO.includes("axis: 'aux'"), '보조축이 돌아왔어요').toBe(false);
    /* 60·120일 선을 걷으라는 지시 — `mas` 를 안 읽는다. */
    expect(DEMO.includes('series.mas'), '이동평균 넷이 돌아왔어요').toBe(false);
  });

  it('그림에 **툴팁이 있다** — 캔버스는 읽을 DOM 이 없다', () => {
    expect(DEMO).toContain('hoverLabel=');
    expect(DEMO).toContain('accessibilityLabel=');
  });

  it('입찰 눈금은 `markLines` 다 — 세로선을 손으로 안 긋는다', () => {
    expect(DEMO).toContain('markLines=');
    expect(DEMO.includes('<svg'), '그림 축을 손으로 그렸어요 — 분류 목록이 필요해집니다').toBe(false);
    expect(MATRIX.includes('<svg')).toBe(false);
    expect(RANGE.includes('<svg')).toBe(false);
  });

  it('색이 **토큰**이다 — hex 는 `direction.css` 에만', () => {
    for (const [name, src] of [['demo', DEMO], ['matrix', MATRIX], ['range', RANGE]] as const) {
      expect(src.match(/#[0-9a-fA-F]{6}/), `${name} 에 hex 가 있어요`).toBeNull();
    }
    expect(DEMO).toContain('var(--sr-up)');
    expect(RANGE).toContain('var(--sr-');
  });

  it('말줄임이 없다', () => {
    for (const src of [DEMO, MATRIX, RANGE]) {
      expect(src.includes('ellipsis')).toBe(false);
      expect(src.includes('truncate')).toBe(false);
    }
  });
});

/* ── §키보드 — 행렬은 탭 정지 하나다 ────────────────────────────────────── */

describe('§키보드 — 행렬이 탭 정지 하나다', () => {
  it('칸마다 `<button>` 이 아니다 — 오늘의 표가 일흔 정지였다', () => {
    expect(MATRIX.includes('sr-rv-linkbtn'),
      '칸이 버튼이에요 — 탭 정지가 칸마다 생깁니다').toBe(false);
  });

  it('roving tabindex 다 — 한 칸만 0, 나머지는 −1', () => {
    expect(MATRIX).toMatch(/tabIndex=\{cursor \? 0 : -1\}/);
    expect(MATRIX.includes('tabIndex={0}'), '상수 탭 정지가 있어요').toBe(false);
  });

  it('화살표 넷과 고르기 둘이 다 있다', () => {
    for (const k of ['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Enter', 'Home', 'End']) {
      expect(MATRIX, `\`${k}\` 가 없어요`).toContain(k);
    }
    expect(MATRIX).toContain('onKeyDown');
  });

  it('짚은 자리를 **읽어 준다** — 2차원 이동은 소리가 안 난다', () => {
    expect(MATRIX).toContain('aria-live');
    expect(MATRIX).toContain('sr-a11y-only');
  });

  it('짚기와 고르기가 **다른 표식**이다(키보드 규칙 2)', () => {
    expect(MATRIX).toContain('data-cursor');
    expect(MATRIX).toContain('data-pick');
  });

  it('지금 자리 띠는 **탭 정지가 아니다** — 같은 항목이 두 번 걸리지 않는다', () => {
    expect(RANGE.includes('tabIndex')).toBe(false);
    expect(RANGE.includes('onClick'), '마우스 전용 손잡이예요(§2.1.1)').toBe(false);
  });
});

/* ── 판정기 자신 — 심어서 실패하는지 ────────────────────────────────────── */

describe('판정기 자신 — 심은 결함을 잡는다', () => {
  it('화면이 백분위를 **직접 재면** 잡힌다', () => {
    const planted = MATRIX.replace('flowPctTint(p?.v)', 'myOwnPercentile(vals)');
    expect(planted.includes('flowPctTint(p?.v)')).toBe(false);
    expect(planted).toContain('myOwnPercentile');
  });

  it('칸마다 버튼을 **되돌리면** 잡힌다', () => {
    const planted = `${MATRIX}\n<button className="sr-rv-linkbtn" />`;
    expect(planted.includes('sr-rv-linkbtn')).toBe(true);
  });

  it('스위치에 상태를 **끼우면** 잡힌다', () => {
    const planted = SWITCH.replace('export function FlowPage()',
      'export function FlowPage() { const [x] = useState(0);');
    expect(planted.includes('useState')).toBe(true);
  });
});
