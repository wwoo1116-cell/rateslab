/**
 * **카드 설명의 규율** [OWNER 2026-12-09].
 *
 * 지시의 셋째 기준: 「설명은 한 구조를 따른다 — 무엇을 보여주나 · 읽는 법(색과
 * 강조의 뜻을 빠짐없이) · 사용 방법(「~하려면 ~하세요」) · 참고. 어디서나 자연스러운
 * 한국어 합니다체, 쉬운 낱말, **실제 UI 와 맞는 동작 동사**. 개발자 내용은 안 된다 —
 * 등록부·가드·시험·안 고친 결함은 리뷰 문서로.」
 *
 * ## 왜 가드가 필요한가
 *
 * 이 리포에는 「규칙이 글로만 있으면 지켜지지 않는다」의 판례가 있다
 * (`guards/screen-wording.test.ts` 머리 — 금지어 규칙이 2026-09-21 부터 있었는데
 * 아홉 자리가 그 말을 계속 쓰고 있었고 **가드 138개 중 아무도 안 울렸다**).
 * 네 칸 구조와 말투도 같은 운명이 된다 — 다음 사람이 한 칸을 빼먹고, 빼먹은
 * 것이 보이지 않는다.
 *
 * ## 이 가드가 **안** 하는 것
 *
 * 「카드마다 단추가 있다」는 정적으로 못 센다(카드는 부품 아홉이 그리고, 어떤
 * 것은 `map` 안에서 선다). 대신 **래칫**을 둔다 — 붙은 수가 줄 수 없다. 「전부
 * 붙었다」는 브라우저 실측(`measure/`)과 리뷰어의 눈이 판정한다. 잡는 범위가
 * 전부가 아니라는 사실을 숨기지 않으려고 여기 적는다
 * (`guards/hit-target.test.ts` 가 같은 한계를 같은 방식으로 적어 뒀다).
 */

import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { CARD_HELP } from '../src/help/cards';
import { stripComments, walk } from './_source';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = path.join(ROOT, 'src');

const ids = Object.keys(CARD_HELP);

describe('네 칸은 **구조**다 — 비어 있을 수 없다', () => {
  it('설명이 하나 이상 있다 — 비면 아래가 공짜로 통과한다', () => {
    expect(ids.length).toBeGreaterThan(10);
  });

  /* ★`사용 방법` 만 **선택 칸**이다 [OWNER 2026-12-15].
   *
   * 까닭: 손잡이가 없는 카드에서는 그 칸에 적을 수 있는 것이 「카드에 적힌
   * 라벨을 보라」뿐이고, 그 줄은 읽는 사람에게 아무것도 안 주면서 칸만 채운다.
   * 빈 칸은 패널이 안 그린다(`ui/CardHelp.tsx`).
   *
   * ⚠푼 것은 **그 하나뿐**이다 — 나머지 셋은 여전히 비면 빨개지고, `사용
   * 방법` 도 **있으면** 아래 자가 여전히 동작 동사를 요구한다. 한 칸을 풀어
   * 준 것이 네 칸 구조 전체를 푼 것으로 읽히지 않도록 여기 적어 둔다. */
  it.each(ids)('「%s」 의 세 칸이 다 차 있다 — `사용 방법` 은 비워도 된다', (id) => {
    const h = CARD_HELP[id];
    for (const key of ['what', 'read', 'note'] as const) {
      expect(h[key], `${id} 의 \`${key}\` 가 비었어요`).toBeTruthy();
      expect((h[key] as string[]).length, `${id} 의 \`${key}\` 가 비었어요`).toBeGreaterThan(0);
    }
    for (const key of ['what', 'read', 'use', 'note'] as const) {
      for (const line of (h[key] as string[] | undefined) ?? []) {
        expect(line.trim().length, `${id}.${key} 에 빈 줄이 있어요`).toBeGreaterThan(0);
      }
    }
  });

  it.each(ids)('「%s」 의 `사용 방법` 이 **동작**을 적는다 — 적었다면', (id) => {
    /* 「~하려면 ~하세요」가 지시의 글자다. 적어도 한 줄은 **셋 가운데 하나**로
       끝나야 한다 — 그 셋이 이 화면에서 실제로 되는 동작 전부다.
       ★빈 칸은 건너뛴다(위 절의 그 까닭) — 다만 **적었으면** 여전히 동작이어야
        한다. 「적을 게 없으면 비워라」이지 「아무 말이나 적어도 된다」가 아니다. */
    const lines = CARD_HELP[id].use ?? [];
    if (lines.length === 0) { return; }
    const use = lines.join(' ');
    expect(use, `${id}.use 에 동작이 없어요 — 「마우스를 올리세요 / 누르세요 / 선택하세요」`)
      .toMatch(/올리세요|누르세요|선택하세요|적으세요|찾으세요|보세요|굴리세요/);
  });
});

describe('말투 — 합니다체 하나', () => {
  /** 서술형 해요체. **`-세요` 는 허용**이다 — 그것이 지시가 요구한 동작 동사의
   *  꼴이고(「~하세요」), 명령형이라 합니다체와 섞이지 않는다. */
  const HAEYO = /(?<!세)요[.?]/;

  it.each(ids)('「%s」 에 서술형 해요체가 없다', (id) => {
    const h = CARD_HELP[id];
    const all = [...h.what, ...h.read, ...(h.use ?? []), ...h.note, ...(h.unconfirmed ?? [])];
    const bad = all.filter((s) => HAEYO.test(s));
    expect(bad, `${id} 에 해요체가 섞였어요 — 합니다체로 적어 주세요`).toEqual([]);
  });

  it('동작 동사를 **셋 밖**의 말로 적지 않는다', () => {
    /* 「클릭」·「호버」는 라벨에 약어·외래어를 금지한 그 규칙(CLAUDE.md §화면
       규약)의 같은 결이다. 「탭」은 이 앱에서 **화면 이름**이라 동작으로 쓰면
       두 뜻이 부딪친다. */
    const src = fs.readFileSync(path.join(SRC, 'help/cards.ts'), 'utf8');
    const body = stripComments(src);
    for (const word of ['클릭', '호버', '마우스오버', '탭하']) {
      expect(body.includes(word), `설명에 「${word}」 를 쓰지 않습니다`).toBe(false);
    }
  });
});

describe('개발자 내용은 설명에 **안** 들어간다', () => {
  /** 트레이더의 글에 안 나와야 하는 말. 각각 **갈 곳이 있다** — 리뷰 문서다. */
  const DEV_WORDS = [
    '가드', '등록부', '커밋', '단언', '리포', '프롭', '적재물',
    'TODO', 'FIXME',
  ];
  /* ⬜「테스트」는 **금지어가 아니다** — 「백테스트」가 이 데스크의 제품 낱말이고
     (탭 이름이 그것이다) 그 글자를 금지하면 설명이 제품 이름을 못 쓴다.
     영문 `test`·`guard`·`commit` 도 **못 금지한다**: 「Backtest」가 탭 이름이라
     그 안에 `test` 가 들어 있다(실측으로 `book.pnl`·`book.limits` 가 그걸로
     빨개졌다). 글자 포함 검사로는 제품 낱말과 코드 낱말을 못 가르므로, 한국어
     목록만 남기고 영문은 `TODO`/`FIXME` 둘로 줄인다 — 범위를 좁힌 자리를
     코드에 남겨 둔다. */

  it.each(ids)('「%s」 에 개발자 낱말이 없다', (id) => {
    const h = CARD_HELP[id];
    const all = [...h.what, ...h.read, ...(h.use ?? []), ...h.note, ...(h.unconfirmed ?? [])].join(' ');
    const hit = DEV_WORDS.filter((w) => all.includes(w));
    expect(hit, `${id} 에 개발자 낱말이 들어갔어요 — 리뷰 문서로 보내 주세요`).toEqual([]);
  });

  it('「투자판단이 아니다」 고지는 설명에 **베껴 적지 않는다**', () => {
    /* 오너 지시: 그 문장은 **앱 크롬에 한 번** 선다. 카드 설명마다 적으면 예순
       번 서고, 그러면 한 번 서는 것보다 덜 읽힌다.
       ⚠단, 가드가 **화면에** 잠근 자리는 그대로 남는다(그건 패널의 글자이고
       이 파일의 글이 아니다). */
    for (const id of ids) {
      const h = CARD_HELP[id];
      const all = [...h.what, ...h.read, ...(h.use ?? []), ...h.note].join(' ');
      expect(all.includes('투자판단'), `${id} 에 고지를 베껴 적었어요`).toBe(false);
    }
  });
});

describe('화면이 부르는 열쇠가 **다 있다**', () => {
  /** 화면이 부르는 열쇠 전부. 꼴이 **둘**이다:
   *   `helpId="…"`            카드 부품(`Panel`·`Card`·`Collapsible`)에 넘길 때
   *   `<CardHelp id="…" …/>`  카드 머리를 손으로 적은 자리에서 직접 세울 때
   *  한 꼴만 세면 수가 거짓이 된다 — 실측으로 둘째 꼴이 네 자리(MR 셋·시뮬
   *  미리보기 하나)였고 첫 판은 그 넷을 못 봤다. */
  function usedIds(): { id: string; file: string }[] {
    const out: { id: string; file: string }[] = [];
    for (const f of walk(SRC, ['.ts', '.tsx'])) {
      const text = stripComments(fs.readFileSync(f, 'utf8'));
      for (const m of text.matchAll(/helpId=(?:"([^"]+)"|\{'([^']+)'\})/g)) {
        out.push({ id: m[1] ?? m[2], file: path.relative(ROOT, f) });
      }
      /* 여는 꼬리표 안에서만 찾는다 — `<CardHelp` 부터 `>` 까지. 프롭이 여러
         줄에 걸칠 수 있어 `[^>]` 로 묶는다(그 안에 `>` 가 없는 것이 참이다). */
      for (const m of text.matchAll(/<CardHelp[^>]*?\sid="([^"]+)"/g)) {
        out.push({ id: m[1], file: path.relative(ROOT, f) });
      }
    }
    return out;
  }

  it('없는 열쇠를 부르지 않는다', () => {
    const missing = usedIds()
      .filter((u) => !(u.id in CARD_HELP))
      .map((u) => `${u.file} → ${u.id}`);
    expect(missing, '`src/help/cards.ts` 에 없는 열쇠를 부르고 있어요').toEqual([]);
  });

  /** 2026-12-10 실측 **28**(종전 22). **줄 수 없다.** 늘었으면 올려 적어 주세요.
   *
   *  28 = Portfolio 열하나(결합 북 여섯 + 북 다섯) + 평균회귀 셋 + 시뮬 여덟
   *       + **Portfolio · 시뮬레이션 입력 여섯**.
   *
   *  ★그 여섯 가운데 **다섯은 새 글을 안 썼다** — `pm/trading/panel/SimInputPanel`
   *   이 `sim/SimulationPage` 의 복제라(그 파일 머리가 스스로 그렇게 적는다)
   *   제목이 같은 카드가 `sim.*` 설명을 **그대로 쓴다**. 같은 글을 두 벌 두면
   *   한쪽만 고쳐지는 날 두 화면이 다른 말을 한다. 새로 적은 것은
   *   `ptsim.via`(경유점) 하나다.
   *
   *  남은 비Lab 카드는 **마흔둘**이었다(화면 스물셋 + 떠 있는 창 열아홉) —
   *  그 목록은 `docs/INVENTORY_cards_2026-12-10.md` 에 있다.
   *
   *  ★**28 → 72** [OWNER 2026-12-15]. 그 마흔둘에 전부 달았다. 세는 자가
   *   72 인 것은 한 카드가 두 번 서는 자리가 있기 때문이다 — `term.dossier`
   *   는 「선택 없음」과 「고른 객체」 두 꼴로 각각 서고, `sim.*` 여섯은
   *   `SimulationPage` 와 `SimInputPanel` 두 화면이 같은 글을 쓴다.
   *
   *  ★세는 자가 **못 보는 셋**을 적어 둔다: Main 의 「주요 …」 세 열은 한
   *   부품이 그리고 열쇠를 `OverviewColumns.tsx::HELP_OF` 가 group 으로
   *   고르므로 `helpId="…"` 글자꼴이 아니다. 화면에는 달려 있고(실측),
   *   이 수에는 안 들어온다 — 그래서 바닥이 75 가 아니라 72 다. */
  const HELP_FLOOR = 72;

  it(`도움 단추가 달린 카드가 ${HELP_FLOOR} 장 아래로 줄지 않는다`, () => {
    /* 래칫의 **방향이 반대**다 — 다른 래칫들은 「늘 수 없다」인데 이것은 「줄 수
       없다」다. 까닭: 지시가 요구한 것이 「전부 달려 있다」이고, 한 번 달린 것이
       조용히 떨어지는 것이 이 자가 막으려는 회귀다. */
    const n = usedIds().length;
    expect(
      n,
      `도움 단추가 ${n} 장으로 줄었어요(바닥 ${HELP_FLOOR}). 지웠다면 왜인지 보고하고 이 수를 내려 적어 주세요.`,
    ).toBeGreaterThanOrEqual(HELP_FLOOR);
  });
});
