/* Risk Management — 거래 간 상관 히트맵의 구조 핀 [OWNER 2026-10-02].
 *
 * > "거래별 Correlation 계산해주는거 가능?"
 * > "그냥 포트폴리오 탭에 Risk Management로 해서 Heatmap으로 구현 가능?"
 *
 * 지키는 것 여섯:
 *  ① **§16 — 화면은 상관을 안 센다.** 서버(`/api/paper/risk`)가 행렬도 n 도 창도
 *    낸다. 화면에 통계 산술(sqrt·reduce)이 들어오면 같은 북에 두 수가 선다.
 *  ② **색만으로 말하지 않는다.** 칸마다 수를 찍는다 — 틴트는 거드는 채널이지
 *    유일한 채널이 아니다(색각·인쇄·강제색).
 *  ③ **틴트 위 글자는 잉크다.** 같은 색조로 칠하면 글자가 배경에 먹힌다 —
 *    `theme/tint.ts` 가 실측으로 「어떤 농도에서도 4.5:1 을 못 넘는다」를 적어 뒀다.
 *  ④ **발산 스케일은 1 로 고정.** 표 안 최댓값으로 정규화하면 「+0.2 뿐인 북」이
 *    「+0.9 인 북」과 같은 진하기로 보여 두 북을 비교할 수 없다.
 *  ⑤ **대각선은 안 칠한다** — 자기 자신과의 상관 1 은 사실이 아니라 항등식이다.
 *  ⑥ **「무엇의 상관인가」는 서버 말을 옮긴다**(`basis`). 화면이 지어내면 서버가
 *    기준을 바꾼 날 화면만 옛말을 한다.
 */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const SRC = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'pm', 'RiskHeatmap.tsx'), 'utf8',
);
const API = fs.readFileSync(path.join(__dirname, '..', 'src', 'pm', 'api.ts'), 'utf8');
/* ⬜`PAGE`(= `src/pm/PortfolioPage.tsx`)가 **내려갔다** [OWNER 2026-12-09 D5].
   이 파일의 단언 **열다섯 중 열둘은 `SRC`(= `RiskHeatmap.tsx`)·`API` 를 읽으므로
   그대로 산다**. `PAGE` 를 읽던 셋만 아래에서 다뤘다.

   ⚠그런데 그 열둘은 이제 **고아 파일을 재고 있다**: `RiskHeatmap` 의 유일한
    호출부가 지워진 그 화면이었다. 단언이 거짓이 된 것은 아니지만(코드는 그대로
    멀쩡하다) **아무도 못 보는 화면의 성질**을 재는 자가 됐다. 지우지 않았다 —
    허락된 삭제는 하나였다. 보고에 올렸다. */

describe('§16 — 상관은 서버가 센다', () => {
  it('화면에 통계 산술이 없다', () => {
    expect(SRC, '화면이 상관을 다시 세면 같은 북에 두 수가 선다')
      .not.toMatch(/Math\.sqrt|\.reduce\(/);
  });

  it('행렬·n·창·사유를 전부 서버에서 받는다', () => {
    for (const k of ['matrix', 'n', 'minN', 'excluded', 'basis']) {
      expect(API, `응답에 ${k} 가 있어야 한다`).toMatch(new RegExp(`\\b${k}\\b`));
    }
    expect(SRC).toMatch(/got\?\.matrix/);
  });

  it('못 잰 칸은 `null` 이다 — 0 이 아니다', () => {
    // 타입이 `number | null` 이어야 「0 과 못 잼」이 섞이지 않는다.
    expect(API).toMatch(/matrix:\s*\(number \| null\)\[\]\[\]/);
    expect(SRC, '«—» 로 적는다').toMatch(/v == null \? '—'/);
  });
});

describe('히트맵의 색 규율', () => {
  it('색만으로 말하지 않는다 — 칸에 수를 찍는다', () => {
    expect(SRC).toMatch(/\{self \? '1\.00' : rho\(v\)\}/);
  });

  it('발산 틴트는 캐논 한 곳에서 오고 스케일은 1 로 고정이다', () => {
    expect(SRC).toMatch(/import \{ tintFor \} from '@\/theme\/tint'/);
    expect(SRC, '|ρ| ≤ 1 이 자연 상한이다 — 표마다 기준이 달라지면 안 된다')
      .toMatch(/tintFor\(v \?\? 0, 1\)/);
  });

  it('틴트 위 글자에 방향색을 쓰지 않는다', () => {
    /* ⚠주석이 아니라 **코드**만 본다 — 이 파일의 머리 주석이 색 규율을 설명하며
       토큰 이름을 적고 있어서, 소스 전체를 훑으면 그 설명이 걸린다(실측). */
    expect(SRC, '방향색 함수를 쓰면 글자가 배경에 먹힌다').not.toMatch(/directionVar/);
    expect(SRC, '방향색 클래스는 틴트가 없는 곳 전용이다')
      .not.toMatch(/className=["'`][^"'`]*sr-(up|down)/);
    expect(SRC, '칸 글자는 잉크다 — 색 prop 을 안 준다(대각선 뮤트만 예외)')
      .toMatch(/color=\{self \? 'fgMuted' : undefined\}/);
  });

  it('대각선은 안 칠한다', () => {
    expect(SRC).toMatch(/self \? undefined : \{ background: tintFor/);
  });

  it('칸마다 짚을 수 있는 설명이 붙는다', () => {
    expect(SRC).toMatch(/title=\{self/);
  });
});

describe('창과 자리', () => {
  it('창은 셋이고 1년을 넘지 않는다 — 그보다 길면 엔진 선이 다운샘플된다', () => {
    const ids = [...SRC.matchAll(/id: '(\w+)', label:/g)].map((m) => m[1]);
    expect(ids).toEqual(['3m', '6m', '1y']);
    expect(API).toMatch(/RiskWindow = '3m' \| '6m' \| '1y'/);
  });

  it('★★떠 있는 창이 아니다 — 거래내역을 덮으면 안 된다', () => {
    /* [OWNER 2026-10-02] 「다리추가 옆에 버튼으로 … **화면 거래내역 가리지 말라는
       얘기임**」. 처음엔 「버튼으로」만 읽고 FloatingWindow 로 만들었는데 그게
       정확히 틀린 답이었다 — 떠 있는 창은 열리는 순간 표 위를 **덮는다**(실측:
       기본 자리가 페이지 머리와 포지션 카드를 가렸다).
       기준은 「창이냐 카드냐」가 아니라 **「덮느냐 미느냐」**다. */
    /* ⚠주석이 아니라 **코드**만 본다 — 이 파일의 머리 주석이 「왜 창이 아닌가」를
       설명하며 그 이름을 적고 있어서, 소스를 통째로 훑으면 그 설명이 걸린다
       (오늘 색 가드에서 같은 실수를 한 번 했다). 임포트와 JSX 둘을 각각 잰다. */
    expect(SRC, '창 부품을 들여오면 안 된다').not.toMatch(/^import .*FloatingWindow/m);
    expect(SRC, '창으로 돌아가면 거래내역을 다시 덮는다').not.toMatch(/<FloatingWindow/);
    expect(SRC, '자리를 미는 카드다').toMatch(/className="sr-card"/);
  });

  /* ⬜**두 블록이 내려갔다** [OWNER 2026-12-09 D5] — 「안 켜면 DOM 에 없다」와
     「다리 추가 옆 버튼이 연다」. 둘 다 그 **손잡이가 있는 화면**을 재던 것이고
     라이브 북 화면에는 쓰기 손잡이가 **0개**다(`book/api.ts` 는 GET 셋뿐이라
     화면이 서버에 아무것도 못 보낸다). 즉 열고 닫을 패널도, 그 옆에 설 단추도
     없다 — 재는 대상이 사라졌지 규칙이 느슨해진 것이 아니다. */

  it('등록부가 거짓말을 하지 않는다 — 창이 아닌 패널에는 창 열쇠가 없다', () => {
    /* ★이 블록은 `PAGE` 를 읽던 셋 중 **살아남은 하나**다. 상태 두 개를 보던
       절반은 위 까닭으로 내려갔고, **`geometry.ts` 를 보는 절반은 그대로 둔다** —
       그쪽이 재는 것은 죽은 화면이 아니라 **창 등록부**이고, 등록부는 산 물건이다.
       「이 창이 있다」고 적힌 채로 그 창이 없으면 다음 사람이 자리 기억을 고치러
       가서 헛돈다.
       ★D5 가 그 실패를 **실물로** 하나 만들었다: `paperadd` 는 지워진 화면이
        등록하던 열쇠라, 그대로 두면 `screen-inventory` 의 `stale` 단언이
        빨개진다. 그래서 같은 패스에서 `geometry.ts` 와 `surfaces.mjs::WINDOWS`
        에서 걷었다. 이 단언이 지키려던 바로 그 성질이다. */
    const geom = fs.readFileSync(
      path.join(__dirname, '..', 'src', 'ui', 'window', 'geometry.ts'), 'utf8');
    expect(geom, '리스크 패널은 창이 아니므로 열쇠도 없어야 한다').not.toMatch(/paperrisk/);
    expect(geom, 'paperadd 는 등록하던 화면과 함께 내려갔다').not.toMatch(/"paperadd"/);
  });

  it('거래가 둘 미만이면 행렬 대신 사유가 선다', () => {
    expect(SRC).toMatch(/trades\.length < 2/);
    expect(SRC).toMatch(/거래가 둘 이상이어야/);
  });

  it('행렬에서 뺀 거래를 사유와 함께 적는다', () => {
    expect(SRC).toMatch(/excluded/);
    expect(SRC).toMatch(/\$\{e\.label\} — \$\{e\.why\}/);
  });
});
