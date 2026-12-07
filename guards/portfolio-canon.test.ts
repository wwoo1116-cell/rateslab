/* Portfolio — **기록을 쌓는 화면**의 불변식 [OWNER 2026-09-21].
 *
 * > "Strategy와 동일 위계로 존재하는 Portfolio Management tab을 만들어서 …
 * >  매일 PnL을 확인할 수 있게 환경을 하나 만들어다오."
 *
 * ## 왜 이 화면에 가드가 더 필요한가
 *
 * 이 앱의 다른 화면은 전부 **읽기**다. 틀리면 틀린 수가 보이고, 고치면 다음
 * 새로고침에 맞는 수가 선다. 이 화면만 **쓴다** — 틀린 규칙이 장부에 들어가면
 * 그 뒤의 기록이 전부 그 위에 쌓이고, 고쳐도 **되돌아오지 않는다**. 그래서
 * 여기서 재는 것은 생김새가 아니라 **장부가 거짓말을 못 하게 하는 규율**이다.
 *
 * ## 이 파일이 지는 명제 다섯
 *
 * **지우는 길이 없다.** 진 기록을 지우는 것이 생존 편향이 장부에 들어오는 가장
 * 흔한 길이다. 라우트에도 화면에도 «삭제»가 있으면 안 된다.
 *
 * **자를 두 벌 만들지 않는다.** 비용·Delta 가 계획면과 한 자라도 다르면 두
 * 화면이 같은 거래에 다른 돈을 매기고, 그 순간 이 장부는 대조가 아니라 세 번째
 * 의견이 된다.
 *
 * **숫자는 서버가 끝낸다**(§16). 누적도 차이도 서버가 낸 값이다 — 화면이 다시
 * 더하면 반올림이 갈리는 날 화면이 스스로를 반박한다.
 *
 * **「아직」과 「0」은 다른 말이다.** 등록일 뒤에 봉이 없는 다리는 안 번 것이
 * 아니라 아직 시작 안 한 것이다.
 *
 * **부품은 캐논이다.** 새 탭이라고 새 문법을 쓰면 「사이트 전체에 얼라인이
 * 없다」가 된다(오너가 세 번 한 그 지적).
 */

import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { PANELED, SECTIONS, sectionOf } from '../src/ui/nav';

const root = path.resolve(import.meta.dirname, '..');
const src = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

const page = () => src('src/pm/PortfolioPage.tsx');
const api = () => src('src/pm/api.ts');
const py = () => src('backend/app/paper.py');

describe('Portfolio — 섹션은 Strategy 와 같은 위계다', () => {
  it('최상위 섹션이고 Setting·Lab 앞이다', () => {
    /* [OWNER — "Strategy와 동일 위계로"]. 밑에 두면 「재는 화면의 하위」가 되는데
       이쪽은 재는 자리가 아니라 **지키는 자리**다.

       Setting·Lab 뒤에 둘 수도 없다: 섹션 순서는 확신의 순서이고 Lab 은 그
       가장자리라 반드시 마지막이어야 한다(`nav.ts` 의 그 근거). */
    const ids = SECTIONS.map((s) => s.id);
    expect(ids).toContain('portfolio');
    expect(ids.indexOf('portfolio')).toBeGreaterThan(ids.indexOf('strategy'));
    expect(ids.indexOf('portfolio')).toBeLessThan(ids.indexOf('setting'));
    expect(ids[ids.length - 1]).toBe('lab');
  });

  it('주소 하나가 섹션을 정한다', () => {
    expect(sectionOf('portfolio')).toBe('portfolio');
    expect(SECTIONS.find((s) => s.id === 'portfolio')?.tab).toBe('portfolio');
  });

  it('세입자가 하나뿐이라 메가 패널을 안 연다', () => {
    /* 패널은 **고를 것이 둘 이상일 때** 여는 물건이다(Strategy 가 둘째 세입자와
       함께 `PANELED` 에 들어간 그 규칙의 반대쪽). 하나짜리 패널은 누르면 한 칸만
       든 서랍이 열리는 것이라 한 번 더 누르게 만들 뿐이다. */
    expect(PANELED).not.toContain('portfolio');
  });

  it('페이지가 그 섹션에서 실제로 그려진다', () => {
    /* ★2026-12-07: 그 섹션의 주인이 **Portfolio Trading** 으로 바뀌었다
       [OWNER]. 명제는 그대로다 — 「portfolio 섹션이 실제로 화면을 그린다」.
       그리는 대상의 이름만 옮겨 적는다. 깃발 분기는 걷혔으므로 `DEMO_` 조건이
       이 섹션에 **다시 들어오면** 이 시험이 그것도 잡는다. */
    const app = src('src/app/page.tsx');
    expect(app).toMatch(/section === 'portfolio'/);
    expect(app).toContain('<PortfolioTrading />');
    expect(app).not.toContain('<PortfolioPage />');
    const branch = app.slice(app.indexOf("section === 'portfolio' && !isGroupTab ?"));
    expect(branch.slice(0, 1600)).not.toMatch(/DEMO_2026_12_03 \?/);
  });
});

describe('장부는 거짓말을 못 한다', () => {
  it('지우는 길이 **없다** — 라우트에도 화면에도', () => {
    /* 진 기록을 지우는 것이 생존 편향이 장부에 들어오는 가장 흔한 길이다.
       내리는 것(`retire`)은 **기록에 남고 날짜가 붙는** 다른 일이다. */
    const main = src('backend/app/main.py');
    expect(main).not.toMatch(/@router\.delete\("\/api\/paper/);
    expect(py()).not.toMatch(/def\s+(delete|remove|purge|clear)_/);
    /* 화면에도 없다 — 버튼이 있으면 라우트가 따라 생긴다. */
    expect(api()).not.toMatch(/method:\s*'DELETE'/);
  });

  it('내리면 **기록이 남고 날짜가 붙는다**', () => {
    const code = py();
    /* 함수 «안»만 본다 — 파일 전체에서 찾으면 다른 함수의 `!=` 에 걸려 헛돈다.
       ⚠ 첫 판은 `store["enrolled"] = [...]` 로 시작하는 한 줄 정규식이었는데,
       `[^\]]*` 가 `store["enrolled"]` 의 닫는 괄호에서 멈춰 **어떤 위반도 못
       잡았다**(2026-09-21, 위반을 합성해 확인). 초록인 가드가 헛도는 가드일 수
       있다는 그 자리다. */
    const body = code.slice(code.indexOf('def retire'), code.indexOf('def add_trade'));
    expect(body).toMatch(/"retired"/);
    /* 목록에서 빼는 구현이면 안 된다 — 남기는 구현이어야 한다. */
    expect(body).not.toMatch(/!=\s*sid/);
    expect(body).not.toMatch(/\.pop\(|del store/);
  });

  it('등록하면 조건이 얼고 **다시 등록해도 안 덮어쓴다**', () => {
    /* 덮어쓰면 그 전 손익은 다른 규칙의 것이 되고, 표본밖 기록이 조용히
       사라진다. 이 화면이 존재하는 이유가 그 기록이라 이게 제일 중요하다. */
    const code = py();
    expect(code).toMatch(/if any\(e\["id"\] == sid for e in store\["enrolled"\]\):\s*\n\s*return store/);
    expect(code).toMatch(/"knobs": dict\(knobs\)/);
  });

  it('조건은 **서버가** 집는다 — 요청이 실어 오지 않는다', () => {
    /* 요청이 노브를 실어 오면 화면이 보여 준 것과 다른 규칙이 등록될 수 있고,
       그 순간 이 장부는 「우리가 테스트했던 것」이 아니다. */
    const main = src('backend/app/main.py');
    const fn = main.slice(main.indexOf('def paper_enroll'),
                          main.indexOf('def paper_retire'));
    expect(fn).toMatch(/peek\(mrp\.cache_name\(sid\)/);
    expect(fn).not.toMatch(/body\.get\("knobs"\)/);
    /* 화면도 노브를 안 보낸다. */
    expect(api()).toMatch(/enrollSeries = \(id: string\) => post\(paperEnrollUrl\(\), \{ id \}\)/);
  });

  it('저장이 **원자적**이다 — 반쪽 JSON 이 기록을 지우지 않는다', () => {
    const code = py();
    expect(code).toMatch(/mkstemp/);
    expect(code).toMatch(/os\.replace/);
  });
});

describe('자를 두 벌 만들지 않는다', () => {
  it('비용·Delta 가 계획면과 **같은 수**다', () => {
    /* 다르면 두 화면이 같은 거래에 다른 돈을 매긴다 — 그러면 대조가 안 된다.
       `test_paper.py` 가 파이썬 쪽에서 같은 명제를 재고, 여기서는 그 상수가
       화면에 **하드코딩되지 않았는지**를 본다(서버가 준 것을 그린다).

       ★2026-09-22: 규칙 북·수동 북이 **화면에서** 빠졌다 [OWNER — "규칙북이랑
       수동북 없애고 이렇게 개별 포지션 쌓는 칸만 남기자 지금은 일단"]. 서버
       (`paper.py`)는 그대로라 아래 파이썬 쪽 명제는 한 줄도 안 줄었고, 화면 쪽
       기댓값만 **지금 서 있는 칸**으로 좁혔다: 북 전체 명목(`sheet.notional`)
       대신 다리마다의 명목(`l.notional`)이다. 「지금은 일단」이므로 북이 돌아오면
       그 줄도 같이 돌아온다. */
    const p = page();
    expect(p).toMatch(/sheet\.costBp/);
    expect(p).toMatch(/l\.notional/);
    expect(p).not.toMatch(/0\.5bp['"`]/);
  });

  it('비용의 자는 **한 곳에서 온다** — 주석이 아니라 import 가 지킨다', () => {
    /* ★전수조사 둘째 판 2026-10-15. `COST_BP = 0.5` 가 **세 곳**에 따로 선언돼
       있었다(`mrplan.py` · `paper.py` · `src/mr/api.ts`). `paper.py` 의 머리는
       「계획면과 같은 비용이다, 다르면 두 화면이 같은 거래에 다른 돈을 매긴다」고
       적고 있었지만 그것을 지키는 것은 **주석뿐**이었다 — 09-22 의 「캐시 열쇠를
       다섯 자리가 각자 만들고 있었다」와 같은 모양이다.

       계획면이 정본이다(격자가 안 흔드는 값이고 근거가 그쪽에 있다). 파이썬은
       import 로 묶었고, 프런트의 기본값은 **서버에 보내는 노브**라 지울 수 없으니
       (사용자가 바꾸는 칸이다) 여기서 **수를 대사**한다. */
    const plan = src('backend/app/mrplan.py');
    const pyPlan = /^COST_BP\s*=\s*([0-9.]+)/m.exec(plan);
    expect(pyPlan, 'mrplan 이 정본이다').not.toBeNull();

    /* 페이퍼 북은 **다시 적지 않는다** — 정본을 가리킨다. */
    expect(py()).toMatch(/^COST_BP\s*=\s*mrp\.COST_BP\s*$/m);
    expect(py()).not.toMatch(/^COST_BP\s*=\s*[0-9]/m);
    expect(py()).toMatch(/^NOTIONAL\s*=\s*mrp\.NOTIONAL\s*$/m);

    /* 프런트의 기본 노브가 정본과 **같은 수**다. */
    const mrApi = src('src/mr/api.ts');
    const ts = /costBp:\s*([0-9.]+)/.exec(mrApi);
    expect(ts, '전략 창의 기본 노브').not.toBeNull();
    expect(Number(ts![1])).toBe(Number(pyPlan![1]));
  });

  it('신선도의 자도 **한 곳에서** — 달력을 다시 구현하지 않는다', () => {
    /* ★같은 전수조사의 둘째 결함. `universe._age` 가 `staleness.py` 를 요일로
       다시 구현해서(휴일을 모르고 기준일이 하루 밀렸다) 설 연휴 뒤 첫 영업일에
       완전히 신선한 자료를 「stale」이라 적었다 — Main 의 칩이 그 복제본을 읽는다.
       `staleness.py` 머리가 이미 「엔진 것을 재사용하고 다시 구현하지 않는다」고
       적고 있었다. */
    const uni = src('backend/app/universe.py');
    expect(uni).toMatch(/staleness\.dataset_freshness\(/);
    expect(uni).not.toMatch(/cur\.weekday\(\)\s*<\s*5/);
    /* 라벨을 나이에서 **두 번째로** 유도하던 손잡이가 아예 없다 — 그 유도가
       문턱이 갈린 자리였다. 산문이 아니라 **선언**을 본다(설명은 남아 있어도
       된다). 출처 한 칸은 `_src` 가 한 번에 낸다. */
    expect(uni).not.toMatch(/def _age\(/);
    expect(uni).not.toMatch(/def _level\(/);
    expect(uni).toMatch(/def _src\(/);
    /* 그리고 프런트는 달력을 TS 로 다시 쓰지 않는다(매니페스트의 엔진 영업일). */
    const fr = src('src/lib/freshness.ts');
    expect(fr).toMatch(/businessDaysAfter/);
    expect(fr).toMatch(/freshnessThresholds/);
  });

  it('손익 공식이 화면에도 `paper.py` 에도 **없다**', () => {
    /* 규칙 북은 엔진의 봉을 자르고 수동 북은 대사 경로를 지난다(레인 §10-10).
       두 번째 정의를 만들면 페이퍼 북과 계획면이 다른 수를 말한다. */
    expect(py()).toMatch(/mrm\.score\(/);
    /* 화면에는 곱셈이 없다 — 있다면 서버가 안 끝낸 것이다. */
    expect(page()).not.toMatch(/notional\s*\*\s*\(/);
  });

  it('누적을 **서버가** 굴린다 (§16)', () => {
    expect(py()).toMatch(/def _roll/);
    /* 화면은 서버가 낸 손익을 **읽기만** 한다 — `reduce`·누적 루프가 없다.
       일별 누적 곡선(`d.cum`)은 규칙·수동 북과 같이 화면에서 빠졌고(위 주석),
       지금 이 명제가 서는 자리는 포지션 카드다: 다리 손익도 그 합계도 서버 값이다. */
    const p = page();
    expect(p).not.toMatch(/\.reduce\(/);
    expect(p).toMatch(/l\.pnl/);
    /* 포트폴리오 합계는 **서버가 낸 `position` 을 통째로** 스트립에 넘겨 읽는다
       [2026-09-28, 위계 재디자인] — 종전에는 카드 머리가 `sheet.position.pnl` 을
       직접 적었고, 그 수가 표 맨 아래 「전체」 줄과 두 벌이었다. 화면이 더하지
       않는다는 명제는 그대로다(`reduce` 금지 + 합계는 `p.pnl`·`p.scoredPnl`). */
    expect(p).toMatch(/<PortfolioStrip p=\{sheet\.position\} \/>/);
    expect(p).toMatch(/p\.pnl != null/);
    expect(p).toMatch(/p\.scoredPnl/);
    /* 묶음 소계와 「제일 가까운 문」도 서버 값이다 — 화면이 묶음을 훑어 고르지 않는다. */
    expect(p).toMatch(/const near = p\.nearest/);
  });

  it('위계는 **위에서 아래로** — 포트폴리오 → 트레이드 → 다리 [2026-09-28]', () => {
    /* [OWNER "묶음이랑 포트폴리오 전체랑 개별 포지션 간에 위계 고려해서 재디자인"]
       종전 표는 다리 뒤에 소계가 붙는 회계 장부 차례라 트레이드가 자기 다리 밑에
       묻혔다. 셋을 잰다: ①묶음 머리가 다리보다 **먼저** push 된다 ②전체 줄은 표에
       없다(스트립이 그 자리) ③다리 이름은 들여쓰고 활자가 한 급 작다. */
    const p = page();
    expect(p).toMatch(/out\.push\(\{ kind: 'sum', group: g \}\);\s*\n\s*for \(const n of g\.legs\)/);
    expect(p).not.toMatch(/label: '포트폴리오 전체'/);
    expect(p).toMatch(/<VStack as="span" className="sr-name-stack" paddingStart=\{2\}>/);
    /* 접기는 **키보드로도** 된다 — 그림 위 onClick 이 아니라 CDS Pressable 이고
       상태는 `aria-expanded` 가 진다(CLAUDE.md 「키보드와 접근성」 1). */
    expect(p).toMatch(/<Pressable as="button" noScaleOnPress/);
    expect(p).toMatch(/aria-expanded=\{!collapsed\}/);
  });

  it('내 다리 레벨의 자릿수는 서버와 **한 값**이다 [2026-09-28]', () => {
    /* 서버가 레벨을 4자리로 접고 **그 자리에서** 손익을 센다(`paper.track_leg` 의
       `pnl_at`). 화면이 다른 자릿수로 찍으면 적힌 레벨 × DV01 ≠ 적힌 돈 — 3자리로
       접었을 때 ±50만원이 어긋났다(리뷰 실측 2026-09-28). 두 벌을 둘 수밖에 없으면
       대사로 묶는다. */
    const m = py().match(/r_ex, r_st = round\(r_ex, (\d)\), round\(r_st, \d\)/);
    expect(m, 'paper.py 가 내 다리 레벨을 접는 줄이 안 보인다').not.toBeNull();
    const dp = page().match(/const LEVEL_DP = (\d);/);
    expect(dp, 'PortfolioPage 에 LEVEL_DP 가 없다').not.toBeNull();
    expect(dp![1]).toBe(m![1]);
    /* 찍는 자리는 전부 그 상수를 쓴다 — 손으로 적은 자릿수가 하나라도 있으면 다시 갈린다. */
    expect(page()).toMatch(/m\.exitLevel\.toFixed\(LEVEL_DP\)/);
    expect(page()).toMatch(/m\.stopLevel\.toFixed\(LEVEL_DP\)/);
    expect(page()).not.toMatch(/m\.(exit|stop)Level\.toFixed\(\d\)/);
  });

  it('실가격과 근사를 **섞어 더하지 않는다**', () => {
    /* 못 잰 항은 `None` 이고 화면이 «—» 를 그린다. 0 으로 적으면 「0 원이었다」는
       딴 사실이 되고, 실가격 셋 + 근사 하나의 합이 실가격처럼 보인다. */
    const code = py();
    expect(code).toMatch(/def merge_split/);
    expect(code).toMatch(/if any\(v is None for v in vals\)/);
    /* 화면은 `null` 을 **0 으로 안 채운다** — 못 잰 칸에는 «—» 가 선다.
       종전에는 분해 부품(`<SplitColumn split=`)이 그 일을 했고, 그 칸이 화면에서
       빠진 지금은 포지션 표의 마크·손익 칸이 같은 규율을 진다. */
    const p = page();
    expect(p).toMatch(/l\.mark == null \? MINUS/);
    expect(p).toMatch(/l\.pnl == null \? MINUS/);
  });
});

describe('「아직」과 「0」은 다른 말이다', () => {
  it('등록일 뒤에 봉이 없으면 사유가 선다 — 0 원이 아니다', () => {
    /* ★실측 2026-09-21: 09-21 등록인데 마지막 봉이 09-18 이었다.
       `mrmetrics.index_at` 은 빈 구간을 안 만들려고 마지막 봉을 남기는데, 페이퍼
       북에서는 그 봉이 **등록 전의 하루**다 — 그날 손익을 얹으면 장부가 있지도
       않았던 날의 돈을 갖는다. */
    expect(py()).toMatch(/if start_iso is not None and dates\[-1\] < start_iso/);
    expect(py()).toMatch(/"why": f"등록일/);
    expect(api()).toMatch(/why: string \| null/);
    expect(page()).toMatch(/l\.why \?/);
  });
});

describe('부품은 캐논이다 — 새 탭이라고 새 문법을 쓰지 않는다', () => {
  it('공용 부품을 **임포트**한다', () => {
    const p = page();
    for (const m of [
      '@/table/rowHeight',     // ROW_H — 표 행 높이는 앱에 한 수다
      '@/table/tint',          // 방향색은 캐논 한 곳이 정한다(0 에서 갈린다)
      '@/ui/Cond',             // 조건 바의 그 칸
      '@/ui/ThHelp',           // 표 머리의 뜻풀이
      '@/ui/ControlCard',      // Field·Segmented — 32px 등고
      '@/ui/controlHeight',    // 그 32 를 따로 안 적는다
      '@/lib/josa',            // 조사는 한 곳에서만 정한다
      /* `@/chart/TimeChart`(x = 날짜 차트)·`@/mr/parts`(분해)는 규칙·수동 북과
         같이 화면에서 빠졌다 [OWNER 2026-09-22 — "지금은 일단"]. 목록에 남겨
         두면 **안 쓰는 부품을 임포트하라**는 가드가 되므로 뺀다 — 북이 돌아오면
         둘도 같이 돌아온다. 그때 새로 만들지 말고 이 줄을 되살릴 것. */
    ]) {
      expect(p, m).toContain(m);
    }
  });

  it('명구 의무 — 이웃 화면과 같은 문법', () => {
    /* 집행면이 아니라 **기록면**이라 문장이 다르다: 권하는 것이 아니라 적는다. */
    expect(page()).toMatch(/체결이 아니라 기록이에요 — 투자판단이 아니에요/);
  });

  it('이 화면이 **왜 Strategy 와 다른지**를 화면이 말한다', () => {
    /* 안 적으면 「또 하나의 성과 화면」으로 읽힌다. 계획면의 1년 손익이 성과가
       아니라 고른 결과라는 것, 그래서 여기가 표본밖이라는 것이 이 탭의 전부다. */
    const p = page();
    expect(p).toMatch(/고른 결과/);
    expect(p).toMatch(/표본밖/);
  });
});

describe('한 줄은 한 시계만 말한다 [적대 검증 2026-09-28]', () => {
  it('돈 칸의 시계는 `clock` 이 정한다 — 계열 시선의 `live` 가 아니다', () => {
    /* 장중이 묶음의 다리를 **반만** 덮으면 돈은 두 시계를 섞은 수다. 종전에는 그걸
       계열 시선의 `live`(계열이 전부 덮였을 때만 참)로 읽어 **「종가」라고 적었다** —
       5Y 한 칸만 쳐도 2.4억이 움직이는 수를 종가라 부른 셈이다. 세는 것은 서버다
       (§16): `sum_legs` 가 `clock`·`staleLegs` 를 낸다. */
    expect(py()).toMatch(/"clock":/);
    expect(py()).toMatch(/"staleLegs":/);
    expect(api()).toMatch(/clock\?: 'close' \| 'live' \| 'mixed'/);
    const p = page();
    expect(p).toMatch(/g\.clock === 'mixed'/);
    expect(p).toMatch(/반쪽 장중/);
    /* 화면이 다리를 세지 않는다 — 셈은 서버 몫이다. */
    expect(p).not.toMatch(/legs\.filter\([^)]*live/);
  });

  it('추적 창이 표와 머리띠의 시계를 **둘 다** 말한다', () => {
    /* 대사 표는 늘 종가(엔진이 종가로 돈다)이고 머리띠는 장중일 수 있다. 아무 말도
       안 하면 같은 트레이드가 창 안에서 두 수로 적힌다. */
    const w = src('src/pm/TraceWindow.tsx');
    expect(w).toMatch(/data\.basis\?\.head === 'live'/);
    expect(w).toMatch(/basis\.paperLive/);
    expect(api()).toMatch(/table: 'close'/);
  });
});

describe('닫은 거래는 거기서 멈춘다 [트레이더 2026-10-15]', () => {
  /* > "1st랑 2nd는 이미 닫은 거래인데 왜 아직도 손익에 반영되어있어?"
   *
   * 실현 손익이 누적 합에 남는 것은 장부가 하는 일이라 맞다. 틀린 것은 그 수가
   * **아직도 움직인다**는 것이었다 — 서버는 닫힌 다리를 청산 레벨로 얼리는데
   * (`score_leg`) 마크를 장중으로 덮어서 `fold_accrual` 이 그 위에 오늘의 이동을
   * 얹고 있었고, 묶음 줄은 **오늘 밴드**로 「청산 9.18bp」라고 섰다. */

  it('닫힌 다리엔 오늘의 마크가 없다 — 서버에서 끊는다', () => {
    const b = py();
    expect(b).toMatch(/if lg\.get\("exit"\):\s*\n\s*live_lv = None/);
    /* 그리고 묶음의 「지금」은 내가 적은 청산 레벨이다 — 진입과 **같은 식**
       (`my_series_level`)을 청산 레벨에 쓴다(산술을 두 벌로 만들지 않는다). */
    expect(b).toMatch(/closed_all = bool\(rows\) and all\(l\.get\("exit"\) for l in rows\)/);
    expect(b).toMatch(/"nowBasis": "exit"/);
    expect(b).toMatch(/if out\["knobs"\] and not closed_all:/);
  });

  it('「지금」의 낱말은 **서버가 고른다** — 화면이 `live` 로 안 가른다', () => {
    /* `live ? 장중 : 종가` 는 셋째(청산)를 몰라서 닫힌 묶음을 「장중」이라 적었다. */
    expect(api()).toMatch(/nowBasis\?: 'live' \| 'close' \| 'exit' \| null/);
    expect(src('src/pm/words.ts')).toMatch(/export const NOW_WORD/);
    const p = page();
    expect(p).toMatch(/NOW_WORD\[g\.nowBasis\]/);
    expect(p).not.toMatch(/g\.live \? '장중' : '종가'/);
  });

  it('묶음 줄의 밴드·청산선도 **들고 있을 때만** 선다', () => {
    /* 다리 줄은 처음부터 `open={l.open}` 이었고(「닫힌 다리에는 아무것도 안
       적는다」) 묶음 줄만 `open` 을 켜 두어 지난 일을 오늘 일처럼 적었다. */
    const p = page();
    expect(p).toMatch(/<TrackCell track=\{g\.track \?\? null\} open=\{g\.open > 0\} \/>/);
    expect(p).toMatch(/<LevelCell track=\{g\.track \?\? null\} open=\{g\.open > 0\} \/>/);
  });
});

describe('비용은 거래 한 번에 매긴다 [트레이더 2026-10-15]', () => {
  /* > "아웃라이트던 커브던 플라이던 한 번 거래에서 비용은 0.5bp 그러니까,
   * >  왕복은 1bp"
   *
   * 종전 `score_leg` 는 다리마다 `COST_BP × dv01` 이라 커브가 1bp·플라이가
   * 1.5bp 였다. 그건 계획면(`mrmetrics.score` — 계열 한 번에 0.5bp)과 **같은
   * 거래에 다른 돈**이고, 이 파일의 「자를 두 벌 만들지 않는다」가 바로 그 명제다. */

  it('몫을 내는 자리가 **하나**다 (`cost_dv01_of`)', () => {
    const b = py();
    expect(b).toMatch(/def cost_dv01_of\(/);
    /* 묶음 열쇠는 화면과 같은 그 함수다 — 두 벌로 두면 비용의 「트레이드」와
       화면의 「트레이드」가 갈린다. */
    const body = b.slice(b.indexOf('def cost_dv01_of('), b.indexOf('def group_legs('));
    expect(body).toMatch(/group_key\(l\)/);
    expect(body).not.toMatch(/f"tag:\{/);
    /* 아래 둘은 **코드만** 잰다 — 머리글은 종전 산술을 설명하느라 `COST_BP` 를
       인용하고, 그것까지 재면 「설명했다」가 「썼다」로 읽힌다. 닫는 삼중따옴표
       뒤부터가 코드다. */
    const code = body.slice(body.indexOf('"""', body.indexOf('"""') + 3) + 3);
    /* 편도·왕복(1×·2×)은 다리마다 다를 수 있어 **여기서 안 센다** — `score_leg` 몫.
       ★종전에는 본문에 `2.0` 이라는 **글자**가 없는 것으로 쟀다. 2026-10-20 에
       한쪽 면을 가르는 되돌림(`tot / 2.0` — 부호 없는 옛 다리를 DV01 중립으로
       보는 가지)이 들어오면서 그 자가 **거짓 양성**을 냈다. 재야 하는 것은
       「숫자 2 가 없다」가 아니라 **「돈을 모른다」** 이다: 이 함수는 DV01 을
       돌려주지 비용을 매기지 않으므로 `cost_bp` 를 알 까닭이 없고, 왕복 배수는
       그 이름을 거치지 않고는 못 센다. */
    expect(code, '비용 bp 를 여기서 쓰고 있어요 — 배수는 score_leg 몫이에요')
      .not.toMatch(/cost_bp|COST_BP/);
    expect(code, '편도·왕복 가지가 여기 생겼어요').not.toMatch(/open|exit/);
  });

  it('카드와 문 앞이 **같은 몫**을 쓴다', () => {
    /* 두 자리가 다른 비용을 쓰면 카드의 손익과 「거기까지 가면 얼마」가 안 이어진다. */
    const b = py();
    expect(b).toMatch(/row = score_leg\(lg, mark, cost_bp=cost_bp, mark_t=mark_t,\s*\n\s*cost_dv01=cost_dv01\.get\(int\(lg\["n"\]\)\)\)/);
    expect(b).toMatch(/cost_base = dv01 if cost_dv01 is None else float\(cost_dv01\)/);
    expect(b).toMatch(/- 2\.0 \* cost_bp \* cost_base/);
  });

  it('머리의 비용 칸이 **거래 한 번**이라고 적는다', () => {
    /* 「편도 0.5bp」만 적으면 다리마다인지 거래마다인지가 안 적혀 있다. */
    const p = page();
    expect(p).toMatch(/거래 한 번 \$\{sheet\.costBp\}bp · 왕복/);
  });
});
