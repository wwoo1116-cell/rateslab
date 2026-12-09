import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';
import { stripComments } from './_source';

/**
 * 간격은 **한 계단** 위에 선다.
 *
 * ── 왜 이 가드가 필요했나 (실측, 2026-08-19) ─────────────────────────────────
 * 이 앱의 간격 값은 네 갈래에서 나온다: CDS 스타일 prop(222) · `type.css` px
 * 리터럴(299) · 숫자 layout prop(96) · 인라인 style(68). 그리고 스페이싱·크기
 * **토큰은 0건**이었다. 같은 역할(행 컨트롤 높이 32)을 네 곳이 각각 리터럴로
 * 적고 있었고, 다섯 번째가 다른 값(38)을 갖게 됐을 때 아무것도 그것을 잡지
 * 못했다 — 그 결함이 `control-parity` 가 생긴 이유다.
 *
 * ── 계단이 CDS 것과 어긋나 있다는 사실부터 ──────────────────────────────────
 * `sauronTheme.ts:73` 이 `space['1']` 을 8 → **6** 으로 덮는다. `ROW_H = 60` 을
 * 정확히 맞추기 위한 것이고(셀 내부 패딩 6+6), 그래서 이 앱의 계단은
 *
 *     0.25→2   0.5→4   0.75→6   1→6(재정의)   1.5→12   2→16   3→24   4→32
 *
 * 이다. 두 가지가 따라온다: (a) `0.75` 와 `1` 이 **같은 6** 으로 떨어지고,
 * (b) **8 은 prop 으로 도달할 수 없다** — 그런데 `type.css` 는 8 을 20번 쓴다.
 * 즉 두 갈래가 구조적으로 어긋나 있다. `space['1']` 은 ROW_H 를 지탱하므로
 * 되돌릴 수 없다(하드스톱). 그래서 이 가드는 **8 을 계단에 포함**해서 현실을
 * 적고, 그 밖의 값만 사유를 요구한다.
 *
 * ── 주석·문자열 ────────────────────────────────────────────────────────────
 * 주석은 먼저 걷어낸다(이 리포의 가드는 산문에 네 번 속았다 — `color-source`).
 * 문자열 리터럴은 걷어내지 않는다: 간격은 JSX 속성값(`gap={2}`)이나 CSS 선언
 * (`padding: 8px`)이라 문자열 안에 살지 않고, 주석 속 예시는 주석 제거로 이미
 * 사라진다.
 *
 * ── 스코프 ─────────────────────────────────────────────────────────────────
 * `src/**` glob. 컴포넌트를 손으로 열거하지 않는다 — 열거를 빠뜨린 컴포넌트가
 * 정확히 다음 결함이 앉는 자리다.
 */

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = path.join(ROOT, 'src');

/** 이 앱의 간격 계단(px). 위 주석의 산술 그대로 + CSS 가 실제로 쓰는 8. */
const SCALE = new Set([0, 2, 4, 6, 8, 12, 16, 24, 32]);

/** CDS 스타일 prop 에 넣어도 되는 계단 값(전부 SCALE 로 떨어진다). */
const PROP_STEPS = new Set(['0', '0.25', '0.5', '0.75', '1', '1.5', '2', '3', '4']);

/**
 * 계단 밖인데 남겨 둔 값 — **사유가 없으면 남길 수 없다.**
 *
 * 규칙: 새 값을 여기 추가하려면 왜 계단 위로 못 올라가는지, 올리면 무엇이
 * 움직이는지를 적어야 한다. 그리고 아래 테스트가 **쓰이지 않는 예외를 잡는다**
 * — 자리를 뜬 예외가 남아 계단을 조용히 헐겁게 만드는 것을 막는다.
 */
const ALLOW: Record<number, string> = {
  10:
    '드 팩토 다섯째 계단. 일곱 선택자가 쓴다(.sr-megaitem/.sr-drawer-tab/' +
    '.sr-clog-trigger/.sr-clog-empty/.sr-clog-more/.sr-matrix-foot/.sr-rv-bar). ' +
    '8 이나 12 로 올리면 일곱 표면의 기하가 동시에 움직이므로 각각 재측정이 필요하다 ' +
    '— 이번 패스가 결함으로 측정한 목록에는 없어서 손대지 않았다.',
  7:
    '.sr-rv-divided tbody td — 1px border-top 과 합쳐 랭킹 표 행 높이를 만드는 값. ' +
    '8 로 올리면 행마다 2px, 67행이 움직인다(동시 레인이 방금 이 표를 맞췄다).',
  5: '.sr-clog-line — 변화기록 한 줄의 세로 인셋. 4 로 내리는 것이 옳아 보이나 팝오버 줄 간격 재측정이 필요해 이번 패스에서는 사유만 남긴다.',
  14: '.sr-simcard — 좌우 14/상하 12 의 비대칭 인셋. 12 로 맞추면 시뮬 여섯 카드의 폭 산술을 다시 재야 한다.',
  1:
    '.sr-a11y-only margin — 눈에 안 보이고 낭독기에만 읽히는 텍스트를 1px 로 ' +
    '오려 두는 표준 수법이다(2026-08-26 캔버스 차트 이관). 이 1px 은 «간격» 이 ' +
    '아니라 **오려낼 상자의 크기**라 계단과 같은 축의 값이 아니다. 8 로 올리면 ' +
    '그 상자가 화면에 보이기 시작한다.',
  20: '.sr-waterfall padding-top — 워터폴 막대 위 라벨이 앉는 자리. 16/24 중 어느 쪽도 라벨과 막대의 광학 간격을 그대로 두지 못한다.',
};


function walk(dir: string, exts: string[], out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, exts, out);
    else if (exts.some((x) => e.name.endsWith(x))) out.push(p);
  }
  return out;
}

const SPACING_PROP =
  /\b(padding|paddingX|paddingY|paddingTop|paddingBottom|paddingLeft|paddingRight|paddingStart|paddingEnd|margin|marginX|marginY|marginTop|marginBottom|marginLeft|marginRight|gap|rowGap|columnGap)=\{(-?[0-9.]+)\}/g;

const SPACING_DECL = /(?:^|[\s;{])(?:padding|margin|gap|row-gap|column-gap)(?:-[a-z]+)?:\s*([^;}]+)/g;

/** 간격 선언 한 줄에서 px 값들. `calc()`·`var()`·%·auto 는 계단의 일이 아니다. */
function pxValues(decl: string): number[] {
  if (/var\(|calc\(|%|auto/.test(decl)) return [];
  return [...decl.matchAll(/(-?\d+(?:\.\d+)?)px/g)].map((m) => Math.abs(Number(m[1])));
}

const tsxFiles = walk(SRC, ['.tsx']);
const cssFiles = walk(SRC, ['.css']);

/** 실제로 쓰이고 있는 계단 밖 값 → 어디서 */
function offScale(): Map<number, Set<string>> {
  const found = new Map<number, Set<string>>();
  for (const f of cssFiles) {
    const body = stripComments(fs.readFileSync(f, 'utf8'));
    for (const m of body.matchAll(SPACING_DECL)) {
      for (const v of pxValues(m[1])) {
        if (SCALE.has(v)) continue;
        if (!found.has(v)) found.set(v, new Set());
        found.get(v)!.add(path.relative(ROOT, f));
      }
    }
  }
  return found;
}

describe('간격은 한 계단 위에 선다', () => {
  it('검사할 소스를 실제로 찾았다', () => {
    // 스코프가 비면 아래 전부가 공짜로 통과한다.
    expect(tsxFiles.length).toBeGreaterThan(20);
    expect(cssFiles.length).toBeGreaterThanOrEqual(3);
  });

  it('CDS 스타일 prop 의 값은 전부 계단 값이다', () => {
    const bad: string[] = [];
    for (const f of tsxFiles) {
      const body = stripComments(fs.readFileSync(f, 'utf8'));
      for (const m of body.matchAll(SPACING_PROP)) {
        if (!PROP_STEPS.has(m[2])) bad.push(`${path.relative(ROOT, f)}: ${m[1]}={${m[2]}}`);
      }
    }
    expect(
      bad,
      `CDS 간격 prop 에 계단 밖 값이 들어갔어요. 쓸 수 있는 값: ${[...PROP_STEPS].join(', ')}\n` +
        `(이 앱은 space['1'] 이 6 이라 8px 은 prop 으로 못 만듭니다 — CSS 쪽에서 8px 을 쓰세요.)`,
    ).toEqual([]);
  });

  it('CSS 의 간격 px 는 계단 위이거나, 사유가 적힌 예외다', () => {
    const found = offScale();
    const unexplained = [...found.entries()]
      .filter(([v]) => !(v in ALLOW))
      .map(([v, where]) => `${v}px (${[...where].join(', ')})`);
    expect(
      unexplained,
      `계단(${[...SCALE].join('/')}) 밖 간격이 사유 없이 들어왔어요.\n` +
        `계단으로 올리거나, 못 올리는 이유와 올렸을 때 움직이는 것을 ALLOW 에 적어 주세요.`,
    ).toEqual([]);
  });

  it('쓰이지 않는 예외는 남겨 두지 않는다', () => {
    const found = offScale();
    const stale = Object.keys(ALLOW)
      .map(Number)
      .filter((v) => !found.has(v));
    expect(
      stale,
      `ALLOW 에 있는데 소스에서 사라진 값이에요 — 지워 주세요(예외가 남으면 계단이 헐거워집니다).`,
    ).toEqual([]);
  });

  it('모든 예외에 사유 문장이 있다', () => {
    for (const [v, reason] of Object.entries(ALLOW)) {
      expect(reason.length, `${v}px 의 사유가 너무 짧아요`).toBeGreaterThan(30);
    }
  });

  /* ── 심어서 실패하는지 증명 ──────────────────────────────────────────────── */
  describe('자기 검증 — 심은 위반을 잡는다', () => {
    const propBad = (src: string) =>
      [...stripComments(src).matchAll(SPACING_PROP)].filter((m) => !PROP_STEPS.has(m[2]));
    const cssBad = (src: string) => {
      const out: number[] = [];
      for (const m of stripComments(src).matchAll(SPACING_DECL))
        for (const v of pxValues(m[1])) if (!SCALE.has(v)) out.push(v);
      return out;
    };

    it('계단 밖 prop 값을 잡는다', () => {
      expect(propBad('<Box padding={2.5} />')).toHaveLength(1);
      expect(propBad('<Box gap={7} />')).toHaveLength(1);
    });

    it('계단 위 prop 값은 통과시킨다', () => {
      expect(propBad('<Box padding={2} gap={1.5} marginTop={0.25} />')).toHaveLength(0);
    });

    it('계단 밖 CSS px 를 잡는다', () => {
      expect(cssBad('.x { padding: 9px 3px; }')).toEqual([9, 3]);
      expect(cssBad('.x { gap: 13px; }')).toEqual([13]);
    });

    it('계단 위 CSS px 는 통과시킨다', () => {
      expect(cssBad('.x { padding: 8px 16px; margin: 0 24px; gap: 12px; }')).toEqual([]);
    });

    it('주석 속 예시는 세지 않는다', () => {
      expect(cssBad('/* padding: 13px 은 금지 */')).toEqual([]);
      expect(propBad('/* <Box gap={7} /> 처럼 쓰지 말 것 */')).toHaveLength(0);
    });

    it('토큰·calc·%·auto 는 계단의 일이 아니다', () => {
      expect(cssBad('.x { padding: var(--sr-pad); }')).toEqual([]);
      expect(cssBad('.x { margin: calc(100% - 13px); }')).toEqual([]);
      expect(cssBad('.x { padding: 0 auto; gap: 50%; }')).toEqual([]);
    });

    it('border/height 같은 다른 속성의 px 는 안 본다', () => {
      // 1px 헤어라인이나 32px 높이가 간격 계단에 끌려 들어오면 오탐이 된다.
      expect(cssBad('.x { border-top: 1px solid red; height: 33px; }')).toEqual([]);
    });
  });
});

/* ════════════════════════════════════════════════════════════════════════════
 * 넷째 갈래 — **인라인 `style={{}}`** [OWNER 2026-12-09 D9]
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 이 파일의 머리글이 2026-08-19 에 네 갈래를 세면서 「인라인 style(68)」을 적어
 * 두었는데, **그 갈래만 아무 자도 안 보고 있었다.** 실측으로 확인:
 *
 *   · `SPACING_PROP` 은 `prop={n}` 꼴만 문다 — `padding: 8` 은 `:` 라서 안 걸린다.
 *   · `SPACING_DECL` 은 `cssFiles` 에만 돈다(위 `offScale()`) — `.tsx` 는 안 지난다.
 *
 * 즉 `style={{ gap: 7 }}` 은 **어느 검사도 통과할 필요가 없었다.** 래칫을 여기
 * 둔다.
 *
 * ## 셈 — 2026-12-09 실측
 *
 *     `src/pm/book/**`   54
 *     그 밖              6     (`InstrumentTable` 2 · `TableApp` 2 ·
 *                               `BacktestView` 1 · `ForwardMatrix` 1)
 *     ───────────────────────
 *     합                 60
 *
 * 그 밖 여섯의 값은 `0`×5 와 `gap: 4` 하나로 **전부 이미 계단 위**다. 그래서
 * 아래 첫 검사는 오늘 그냥 통과하고, **새로 들어오는 계단 밖 값만** 잡는다.
 *
 * ## 왜 `src/pm/book` 은 값이 아니라 **수**로 묶나
 *
 * 오너 지시가 「이 패스에서 `src/pm/book` 은 고치지 않는다」다. 54개를 계단으로
 * 옮기는 것은 산 Portfolio 화면(`BookTabs`)의 치수를 전부 다시 만지는 일이라
 * 이 패스의 크기가 아니다. 그래서 그 자리는 **늘지 못하게만** 막는다.
 *
 * ★래칫을 **한쪽으로만** 만든 까닭: `typography-ratchet` 꼴(천장 + 「20 이상
 *  줄면 상수를 내려 적어라」)은 **양쪽**이라, 딴 레인이 인라인 스타일을 걷어내면
 *  그 청소 때문에 관문이 빨개진다. 줄이는 것을 벌하는 자는 줄이기를 막는다.
 *  그래서 천장만 둔다 — 줄었으면 이 숫자를 내려 적는 것은 **권장**이고 강제가
 *  아니다. (`radius-raw-px` 가 값 허용집합으로 같은 성질을 얻는 그 자리다.)
 */

/** `style={{ … }}` 블록을 **중괄호 균형**으로 떤다. 정규식 하나로는 못 한다 —
 *  안에 `{}` 가 또 들어오는 자리(삼항·객체 전개)가 흔하다. */
function styleBlocks(src: string): { text: string; at: number }[] {
  const out: { text: string; at: number }[] = [];
  let i = 0;
  while ((i = src.indexOf('style={{', i)) !== -1) {
    let depth = 0;
    let j = i + 7;
    for (; j < src.length; j++) {
      if (src[j] === '{') depth += 1;
      else if (src[j] === '}') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    out.push({ text: src.slice(i + 7, j + 1), at: i });
    i = j + 1;
  }
  return out;
}

/** 인라인 style 의 **간격** 속성에 박힌 날 숫자. 카멜케이스라 CSS 쪽 정규식과
 *  다른 목록이 필요하다(`marginInlineStart` 등은 CSS 에서 `margin-inline-start`). */
const SPACING_STYLE =
  /\b(padding|paddingTop|paddingBottom|paddingLeft|paddingRight|paddingInline|paddingBlock|paddingInlineStart|paddingInlineEnd|margin|marginTop|marginBottom|marginLeft|marginRight|marginInline|marginBlock|marginInlineStart|marginInlineEnd|gap|rowGap|columnGap)\s*:\s*(-?\d+(?:\.\d+)?)\s*(?=[,}])/g;

type InlineHit = { file: string; prop: string; value: number; book: boolean };

function inlineSpacing(files: string[] = tsxFiles): InlineHit[] {
  const hits: InlineHit[] = [];
  for (const f of files) {
    const body = stripComments(fs.readFileSync(f, 'utf8'));
    const rel = path.relative(ROOT, f).split(path.sep).join('/');
    for (const b of styleBlocks(body)) {
      for (const m of b.text.matchAll(SPACING_STYLE)) {
        hits.push({
          file: rel,
          prop: m[1],
          value: Number(m[2]),
          book: rel.includes('src/pm/book/'),
        });
      }
    }
  }
  return hits;
}

/** 2026-12-09 실측 **52**(종전 54). **늘 수 없다.** 줄었으면 내려 적어 주세요.
 *
 *  ★이 수는 「계단 밖 값이 몇 개냐」가 아니라 **「인라인 간격이 몇 군데냐」**다.
 *   2026-12-09 에 `src/pm/book` 의 계단 밖 열일곱(18·20·14·10·5·3)을 계단으로
 *   옮겼지만(→16·16·12·8·4·2) **수는 안 줄었다** — 옮긴 것이지 없앤 것이 아니다.
 *   줄어든 둘은 도움 단추가 기존 `gap` 안으로 들어가며 생긴 몫이다. */
const BOOK_INLINE_CEILING = 52;

describe('인라인 style 의 간격도 계단 위에 선다 — 래칫', () => {
  it('검사할 소스를 실제로 찾았다 — 스코프가 비면 아래가 공짜로 통과한다', () => {
    expect(inlineSpacing().length).toBeGreaterThan(20);
  });

  /* ★2026-12-09: `src/pm/book` 의 **면제를 걷었다**(조이는 쪽이라 하드라인에 안
     걸린다). 종전에는 그 폴더만 계단 밖 값을 허용했고, 그래서 Portfolio Trading 이
     옆 탭들과 **다른 간격 체계**로 서 있었다 — 오너가 「한 제품처럼 안 보인다」고
     짚은 자리가 거기다. 열일곱을 계단으로 옮겨서 이제 **리포 전체가 한 계단**이다. */
  it('인라인 간격은 **리포 전체가** 계단 값이다 (`src/pm/book` 포함)', () => {
    const bad = inlineSpacing()
      .filter((h) => !SCALE.has(Math.abs(h.value)))
      .map((h) => `${h.file}  ${h.prop}: ${h.value}`);
    expect(
      bad,
      '인라인 style 에 계단 밖 간격이 들어갔어요.\n'
        + `쓸 수 있는 px: ${[...SCALE].join(', ')}\n`
        + '되도록 인라인 대신 CDS 스타일 prop 을 쓰세요(캐논 §UI 규칙 4).',
    ).toEqual([]);
  });

  it(`\`src/pm/book\` 의 인라인 간격이 ${BOOK_INLINE_CEILING} 개를 넘지 않는다`, () => {
    const book = inlineSpacing().filter((h) => h.book);
    const byFile = new Map<string, number>();
    for (const h of book) byFile.set(h.file, (byFile.get(h.file) ?? 0) + 1);
    const worst = [...byFile.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    expect(
      book.length,
      `북 화면의 인라인 간격이 늘었어요(${book.length} > ${BOOK_INLINE_CEILING}).\n`
        + `새 코드는 CDS 스타일 prop 을 쓰세요. 가장 많은 파일: `
        + worst.map(([f, n]) => `${f}(${n})`).join(', '),
    ).toBeLessThanOrEqual(BOOK_INLINE_CEILING);
  });

  /* ── 자기 검증 — 심은 위반을 **정말** 잡는지 ──────────────────────────── */
  describe('자기 검증 — 심은 위반을 잡는다', () => {
    const scan = (src: string) => {
      const out: { prop: string; value: number }[] = [];
      for (const b of styleBlocks(stripComments(src)))
        for (const m of b.text.matchAll(SPACING_STYLE))
          out.push({ prop: m[1], value: Number(m[2]) });
      return out;
    };

    it('계단 밖 인라인 간격을 잡는다', () => {
      expect(scan('<div style={{ gap: 7 }} />')).toEqual([{ prop: 'gap', value: 7 }]);
      expect(scan('<div style={{ paddingLeft: 14 }} />')).toHaveLength(1);
    });

    it('계단 위 값은 통과시킨다', () => {
      const bad = scan('<div style={{ gap: 4, padding: 8, marginTop: 0 }} />')
        .filter((h) => !SCALE.has(Math.abs(h.value)));
      expect(bad).toEqual([]);
    });

    it('중첩 중괄호가 있어도 블록 끝을 바로 찾는다 — 그 뒤 속성도 센다', () => {
      expect(scan('<div style={{ top: f({ a: 1 }), gap: 7 }} />'))
        .toEqual([{ prop: 'gap', value: 7 }]);
    });

    /* shortcut: 값이 **식**이면(삼항·변수·함수) 안 센다. 콜론 바로 뒤의 날
     * 숫자만 문다. 즉 `style={{ gap: on ? 7 : 2 }}` 는 이 래칫을 **빠져나간다**.
     * 고칠 때는 TS AST 로 올라가야 하고(정규식으로는 못 한다), 그때 이 검사를
     * 「식이면 잡는다」로 뒤집는다. 지금 실측 60건 중 식인 것은 0 이라 오늘의
     * 수에는 영향이 없다 — 숨기지 않고 적어 둔다. */
    it('값이 식이면 안 센다 — 알려진 구멍이고 위 주석이 그 한계다', () => {
      expect(scan('<div style={{ gap: on ? 7 : 2 }} />')).toEqual([]);
      expect(scan('<div style={{ gap: PAD }} />')).toEqual([]);
    });

    it('주석 속 예시는 세지 않는다', () => {
      expect(scan('/* <div style={{ gap: 7 }} /> 처럼 쓰지 말 것 */')).toEqual([]);
    });

    it('간격이 아닌 속성의 숫자는 안 본다 — 높이·폭·반경은 딴 자의 일이다', () => {
      expect(scan('<div style={{ height: 33, width: 211, borderRadius: 999 }} />')).toEqual([]);
    });

    it('문자열 값·토큰은 계단의 일이 아니다', () => {
      expect(scan("<div style={{ padding: '0 8px', gap: 'var(--x)' }} />")).toEqual([]);
    });
  });
});
