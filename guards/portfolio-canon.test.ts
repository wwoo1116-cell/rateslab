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

import { stripComments } from './_source';

const root = path.resolve(import.meta.dirname, '..');
const src = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

/* ⬜`page()` 가 **내려갔다** [OWNER 2026-12-09 D5]. `src/pm/PortfolioPage.tsx`
   (1,829줄)가 지워졌다 — 2026-12-07 에 UI 에서 내려간 뒤로 아무 라우트도 그 화면을
   그리지 않았고, 이 파일을 포함한 가드 다섯이 **소스 글자만** 읽고 있었다.
   그 단언 하나하나를 산 부품으로 옮기거나 까닭과 함께 내렸다(아래 각 블록).
   산 Portfolio 화면은 `pm/trading/PortfolioTrading.tsx`(=`pm/book/BookTabs`)다. */
const live = (rel: string) => stripComments(src(rel));
const combined = () => live('src/pm/book/CombinedView.tsx');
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
    /* ★2026-12-09 D5 — **산 화면으로 옮겼다.** 명제는 그대로다(「화면이 수를
       하드코딩하지 않고 서버가 준 것을 그린다」). 라이브에서 그 일을 하는 자리는
       `CombinedView` 의 북 요약 띠다: 비용 근거는 `data.costs.basis` 를 **그대로**
       세우고, 명목은 `rb.notional` 을 받아 적는다.
       ★주석을 **걷고** 본다 — `CombinedView` 는 주석에 `0.5bp` 를 적어 두었고
        (`:701`) 안 걷으면 「화면이 하드코딩했다」로 잘못 읽는다. 이 리포가
        `color-source` 에서 네 번 밟은 그 함정이다. */
    const c = combined();
    expect(c, '비용 근거는 적재물의 글자를 그대로 세운다').toMatch(/data\.costs/);
    expect(c, '명목도 적재물에서 받는다 — 화면이 셈하지 않는다').toMatch(/rb\.notional/);
    expect(c, '비용 숫자를 화면에 하드코딩하지 않는다').not.toMatch(/0\.5bp['"`]/);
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
    /* ★2026-12-09 D5 — 화면 쪽 절반을 **내렸다.** 같은 명제를
       `guards/screen-arithmetic.test.ts` 가 **더 세게** 진다: 그 자는 `src/**`
       전체를 훑어 «산술이 허락된 부품»의 목록을 얼려 둔다. 파일 하나에 정규식
       하나를 걸던 이 줄보다 넓으므로, 옮기는 것이 아니라 포섭된다. */
  });

  it('누적을 **서버가** 굴린다 (§16)', () => {
    expect(py()).toMatch(/def _roll/);
    /* 화면은 서버가 낸 손익을 **읽기만** 한다 — `reduce`·누적 루프가 없다.
       일별 누적 곡선(`d.cum`)은 규칙·수동 북과 같이 화면에서 빠졌고(위 주석),
       지금 이 명제가 서는 자리는 포지션 카드다: 다리 손익도 그 합계도 서버 값이다. */
    /* ★2026-12-09 D5 — 셋으로 갈렸다.
       ① `reduce`·누적 루프 금지 → `guards/screen-arithmetic.test.ts` 가 전수로 진다.
       ② **다리마다의 손익이 서버 값이다** → 산 화면에 집이 있다(아래).
       ③ 포지션 스트립(`position`·`scoredPnl`·`nearest`)은 **집이 없다** —
          라이브 적재물에 그 계약이 아예 없고, 결합 북 KPI 띠가 **다른 계약으로**
          그 자리를 대신한다. ⇒ 내린다. */
    const hold = live('src/pm/book/RvHoldings.tsx');
    expect(hold, '보유표의 손익은 서버 값을 그대로 읽는다').toMatch(/h\.pnl/);
    expect(hold, 'null 은 0 이 아니라 «—» 다').toMatch(/h\.pnl == null/);
  });

  it('위계는 **위에서 아래로** — 포트폴리오 → 트레이드 → 다리 [2026-09-28]', () => {
    /* [OWNER "묶음이랑 포트폴리오 전체랑 개별 포지션 간에 위계 고려해서 재디자인"]
       종전 표는 다리 뒤에 소계가 붙는 회계 장부 차례라 트레이드가 자기 다리 밑에
       묻혔다. 셋을 잰다: ①묶음 머리가 다리보다 **먼저** push 된다 ②전체 줄은 표에
       없다(스트립이 그 자리) ③다리 이름은 들여쓰고 활자가 한 급 작다. */
    /* ★2026-12-09 D5 — 위계 세 단언(묶음 머리→다리 차례 · 전체 줄 부재 ·
       들여쓴 이름)은 **집이 없다**: 라이브 북 표는 계열 한 줄이 한 행이라
       묶음→다리 위계가 아예 없다(실측 — `src/pm/{trading,book}/**` 에
       `colSpan` 0건 · `kind: 'sum'` 0건 · `sr-name-stack` 0건). ⇒ 내린다.

       **키보드 접기는 살아 있다** — 그 명제(CLAUDE.md 「키보드와 접근성」 1)의
       집이 `SimInputPanel` 의 접히는 카드 머리다. 이 탭에 남은 유일한 공개/접기
       위젯이고, `aria-expanded` 를 전수로 재는 자가 없으므로 여기서 잰다.
       ★정규식을 **느슨하게** 썼다 — 라이브 JSX 는 여러 줄이고 상태 이름이
        `open` 이라, 옛 한 줄 패턴과 `{!collapsed}` 를 그대로 옮기면 **멀쩡한
        코드에 빨강**이 난다(옮긴 단언이 멀쩡한 코드를 붉히면 그건 옮긴 쪽의
        잘못이다). */
    const panel = live('src/pm/trading/panel/SimInputPanel.tsx');
    expect(panel, '접기 머리가 CDS Pressable 의 button 이어야 한다')
      .toMatch(/<Pressable[\s\S]{0,240}?as="button"[\s\S]{0,240}?noScaleOnPress/);
    expect(panel, '접힘 상태는 aria-expanded 가 진다').toMatch(/aria-expanded=\{/);
  });

  it('내 다리 레벨의 자릿수는 서버와 **한 값**이다 [2026-09-28]', () => {
    /* 서버가 레벨을 4자리로 접고 **그 자리에서** 손익을 센다(`paper.track_leg` 의
       `pnl_at`). 화면이 다른 자릿수로 찍으면 적힌 레벨 × DV01 ≠ 적힌 돈 — 3자리로
       접었을 때 ±50만원이 어긋났다(리뷰 실측 2026-09-28). 두 벌을 둘 수밖에 없으면
       대사로 묶는다. */
    /* ★2026-12-09 D5 — 화면 쪽 절반을 **내렸다.** 라이브 북에는 「내 다리 레벨」
       칸이 없어 서버와 맞출 상대가 없다(`paper.track_leg` 와 짝이 되는 화면 상수가
       아예 없다). 파이썬 쪽 절반은 그대로 둔다 — 서버가 접는다는 사실은 여전히
       재야 한다.

       ⚠**같은 꼴의 약한 판이 라이브에 살아 있다**(보고에 올렸다 · 안 고쳤다):
        `MomHoldings.tsx` 와 `RvHoldings.tsx` 가 요율을 `plain(v, 3)` 으로 찍는데
        그 `3` 이 **세 자리에 손으로** 적혀 있고 `book/num.ts` 에 공용 상수가 없다.
        오늘은 그 요율로 아무것도 대사하지 않아 어긋날 돈이 없지만, 2026-09-28 에
        ±50만원을 틀린 그 모양이다. 부탁받지 않은 코드는 건드리지 않는다. */
    expect(py(), 'paper.py 가 내 다리 레벨을 접는 줄이 안 보인다')
      .toMatch(/r_ex, r_st = round\(r_ex, \d\), round\(r_st, \d\)/);
  });

  it('실가격과 근사를 **섞어 더하지 않는다**', () => {
    /* 못 잰 항은 `None` 이고 화면이 «—» 를 그린다. 0 으로 적으면 「0 원이었다」는
       딴 사실이 되고, 실가격 셋 + 근사 하나의 합이 실가격처럼 보인다. */
    const code = py();
    expect(code).toMatch(/def merge_split/);
    expect(code).toMatch(/if any\(v is None for v in vals\)/);
    /* ★2026-12-09 D5 — **산 화면으로 옮겼다.** 「못 잰 칸은 0 이 아니라 «—»」의
       집은 `book/num.ts::money` 다 — null 을 em dash 로 바꾸는 자리가 한 곳이다.
       (`guards/book-number-format.test.ts` 가 그 명제를 렌더로 잰다. 여기서는
        **그 한 곳이 계속 한 곳인지**만 본다.)
       ⚠글리프가 다르다: 죽은 화면은 `MINUS`(U+2212), 라이브는 `'—'`(U+2014).
        같은 명제·다른 캐논이라 라이브 쪽 글자로 잰다. */
    const num = live('src/pm/book/num.ts');
    expect(num, 'null 을 «—» 로 바꾸는 자리가 한 곳이어야 한다')
      .toMatch(/if \(v == null\) return '—'/);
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
    /* ★2026-12-09 D5 — 화면 쪽 절반을 **내렸다**, 그런데 이건 **빈자리로 내린다**.
       서버·타입 쪽 세 단언은 그대로 살아 있고(사유를 내는 계약은 멀쩡하다),
       그 사유를 **세우는 화면이 없다**:
         · `book/copy.ts::rvWaitingTag(why)` 가 바로 그 일을 하라고 지어졌는데
           **호출부가 0** 이다(실측 — `src/`·`guards/` 전체에 없다).
         · `RvHoldings.tsx:139-145` 는 `rv.waiting` 줄을 아예 안 보여 준다고
           주석으로 적어 뒀다.
       ⇒ 지금 라이브 화면은 수나 «—» 만 낼 수 있고 **「왜 비었나」를 못 말한다**.
         기제는 지어졌고 배선이 안 됐다. **보고에 올렸다 — 고치지 않았다**
         (화면에 문장을 더하는 일이고, D6 이 설명문을 패널에서 걷는 중이라
          어느 쪽인지는 오너가 가를 몫이다). */
  });
});

describe('부품은 캐논이다 — 새 탭이라고 새 문법을 쓰지 않는다', () => {
  it('공용 부품을 **임포트**한다', () => {
    /* ★2026-12-09 D5 — **산 화면으로 옮겼다.** 일곱 중 **넷**은 라이브에 집이
       있고, **셋은 없다**. 없는 셋은 가드를 지우는 게 아니라 **보고에 올렸다** —
       그것이 바로 이 가드가 막으려던 결함(「새 탭이라고 새 문법을 쓴다」)이
       실물로 일어난 자리다:

         · `@/ui/ThHelp`  — `book/Info.tsx` 가 **같은 일을 하는 둘째 부품**이고
                            그 파일 머리글(:8)이 「`ui/ThHelp` 가 이미 같은 결론을
                            내렸다」고 **스스로 적어** 두었다. 다른 열두 파일은
                            공용 쪽을 쓴다.
         · `@/ui/Cond`    — 조건 바 칸을 안 쓴다.
         · `@/lib/josa`   — 조사를 손으로 적는다(조사 규칙이 한 곳이 아니게 된다).

       셋을 여기서 단언으로 **세우지 않는 까닭**: 세우면 멀쩡히 돌아가는 산
       화면이 당장 빨개지고, 그 고침은 「부탁받지 않은 코드」다. 올리고 멈춘다. */
    const liveFiles = [
      'src/pm/trading/BacktestView.tsx',
      'src/pm/trading/panel/SimInputPanel.tsx',
      'src/pm/book/MomHoldings.tsx',
      'src/pm/book/RvHoldings.tsx',
      'src/pm/book/MrHoldings.tsx',
    ];
    const all = liveFiles.map((f) => live(f)).join('\n');
    for (const m of [
      '@/table/rowHeight',     // ROW_H — 표 행 높이는 앱에 한 수다
      '@/table/tint',          // 방향색은 캐논 한 곳이 정한다(0 에서 갈린다)
      '@/ui/ControlCard',      // Field·Segmented — 32px 등고
      '@/ui/controlHeight',    // 그 32 를 따로 안 적는다
    ]) {
      expect(all, `산 Portfolio 화면이 캐논 부품 ${m} 을 안 쓴다`).toContain(m);
    }
  });

  /* ★★★2026-12-09 D5 — **명구 의무 두 블록을 내렸고, 그것이 이 패스의 최상위
     보고 거리다.** 내린 것이 아니라 **빈자리로 남겼다**:

     죽은 화면은 「체결이 아니라 기록이에요 — 투자판단이 아니에요」와
     「고른 결과」·「표본밖」을 적고 있었다. **산 Portfolio 화면에는 그 셋이 전부
     없다** — 실측: `grep -rl 투자판단 src/pm/trading src/pm/book` → **0건**.
     그런데 이 앱의 다른 손익 화면 **여덟**(`mr/MrPage` · `mr/BookWindow` ·
     `mr/StrategyWindow` · `rv/RvPage` · `rv/RankingTable` · `rv/PickCompare` ·
     `rv/ScoreHeat` · `lab/creditdts`)은 전부 그 문장을 지고 있고 가드 셋이
     화면마다 그것을 못박는다(`mr-book` · `mr-canon` · `rv-analysis`).

     ⇒ 즉 **744영업일 백테스트 손익·낙폭·비용배수 스위치를 띄우면서 「이게
       백테스트다」를 안 말하는 화면이 하나 있고**, 그것을 재던 유일한 자가
       이 두 블록이었다.

     ★그리고 둘 중 하나는 **처음부터 반쯤 비어 있었다**: 「고른 결과」는
      `PortfolioPage.tsx:12` 의 **머리 주석**에만 있었고 렌더되는 JSX 에는 없었다.
      이 파일의 `src()` 가 주석을 **안 걷는** 유일한 소스 헬퍼라서 아무도 몰랐다
      (바로 아래 `portfolio-risk.test.ts:63`·`:94` 가 같은 함정에 두 번 데었다고
       적어 둔 그 함정이다). 그래서 이 파일은 이제 `live()` = `stripComments` 를 쓴다.

     **왜 산 화면에 문장을 더하지 않았나**: D6 이 「패널은 제목·라벨·수·단위만
     지고 설명문은 `설명` 탭으로」를 지시한다. 명구를 패널에 새로 심는 것은 그
     지시와 정면으로 부딪친다. 두 지시가 만나는 자리라 **오너가 가를 몫**이고,
     내 읽기는 「명구의 집은 이제 `설명` 탭이다」다 — 그래서 그 탭의 Portfolio
     절에 적었다. 패널에 세울지는 오너 결정으로 남긴다. */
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
    /* ★2026-12-09 D5 — 화면 쪽 단언 셋을 **내렸다.** 라이브 적재물은 하루에
       한 번 굽는 JSON 하나라 **장중/종가 시계가 없다** — 기준일 한 칸이 그
       자리이고 `guards/book-asof-shown.test.ts` 가 그것을 잰다. 서버·타입 쪽
       세 단언은 그대로 살아 있다(시계를 내는 계약은 멀쩡하다). */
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
    /* ★2026-12-09 D5 — 화면 쪽 두 단언을 **내렸다.** 라이브 화면에 「지금」
       낱말 칸이 없다. 서버·타입 쪽은 그대로 진다.
       ⚠`src/pm/words.ts::NOW_WORD` 는 이제 **소비자가 0** 이다(죽은 지도).
        지우지 않았다 — 허락된 삭제는 **하나**였고 이것은 그 하나가 아니다.
        고아가 된 다섯(`pm/api.ts`·`RiskHeatmap`·`TraceWindow`·`suggestLine`·
        `words.ts`)을 보고에 모았다. */
  });

  it('묶음 줄의 밴드·청산선도 **들고 있을 때만** 선다', () => {
    /* 다리 줄은 처음부터 `open={l.open}` 이었고(「닫힌 다리에는 아무것도 안
       적는다」) 묶음 줄만 `open` 을 켜 두어 지난 일을 오늘 일처럼 적었다. */
    /* ★2026-12-09 D5 — **내렸다.** 라이브 북에는 열림/닫힘 상태를 가진 묶음
       줄이 없다. 서버 쪽 짝(`"nowBasis": "exit"`·`closed_all`)은 바로 위
       블록이 그대로 진다. */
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
    /* ★★2026-12-09 D5 — 화면 쪽 단언을 **내렸다. 그런데 이것도 빈자리다** —
       보고에 올렸다.

       라이브 화면은 이 문장을 **TSX 가 아니라 적재물**에서 받는다
       (`CombinedView.tsx:646` 이 `data.costs.basis` 를 그대로 세운다). 그 구운
       글자는 `backend/output/pfbook.json :: combined.*.costs.basis` 이고 실측:

           「IRS·국고 **편도 0.50bp** · 크레딧 편도 1.40~2.34bp — 오너 2026-07
            KRW-LCS 실측 (잔존 ≤3Y · AA− 이상 · 23,135종목 중위)」

       즉 **「편도」만 적혀 있고 다리마다인지 거래마다인지가 없다** — 이 가드가
       금지하려던 정확히 그 문장이다. 그리고 그 혼동은 실제로 돈을 틀렸다:
       종전 `score_leg` 가 다리마다 매겨 커브 1bp·플라이 1.5bp 였고
       [트레이더 2026-10-15], `pf0/costs.yaml` 은 제 머리에 「왕복 bp」라 적고도
       같은 파일 주석이 2026-12-03 에 편도/왕복을 혼동한 **2배 오류**를 고쳤다고
       적어 두었다.

       ⇒ 고칠 자리가 **TSX 가 아니라 적재물/`costs.yaml`** 이라 이 패스의 범위
         (화면 디자인) 밖이고, 비용 숫자를 만지는 일이라 더더욱 내 몫이 아니다.
         화면 쪽 단언을 적재물에 옮기면 **지금 당장 빨개진다** — 그게 참이기
         때문이다. 세우지 않고 보고한다. 파이썬 쪽 산술 단언(위 블록)은 그대로. */
  });
});
