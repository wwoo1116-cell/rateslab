'use client';

/* Portfolio Trading / **시뮬레이션** 모드 [2026-12-03 — 개정 2판].
 *
 * ## 무엇이 바뀌었나
 *
 * 종전 판은 슬리브 손익을 블록 부트스트랩으로 수천 경로 뽑아 **백분위**
 * (5/25/50/75/95)를 풋볼 차트로 그렸다. 그 말이 **전부 없어졌다** [지시]:
 * Rateslab 이 시나리오마다 **경로 하나**를 돌리고, 면은 그 한 경로의 수를 그대로
 * 적는다. 그래서 이 파일에는 몬테카를로·부트스트랩·백분위라는 낱말이 없고,
 * 「경로 수」·「손실 확률」·「하위 5%」 같은 칸도 없다.
 *
 * ★**시나리오 수는 변수다**(3~8). `key` 를 코드에 박지 않는다 — 이름·충격·개수가
 *  전부 배열에서 온다. 머리줄이 집는 것도 「`base`」가 아니라 **배열의 첫째**다.
 *
 * ## 없어진 것 **하나**, 돌아온 것 **하나** [2026-12-03]
 *
 * ① 없어진 것 — **Calmar**. 경로가 매끄러운 램프라 낙폭이 얕고, 그러면
 *    Calmar(=손익÷|낙폭|)는 분모가 인공물이어서 **아무 뜻이 없는 큰 수**가 된다
 *    (Bear 가 127 로 섰다). 백테스트에는 그대로 남는다 — 거기는 실제 경로라
 *    낙폭이 분모 구실을 한다.
 *    ★`SIM.assumptions` 중 **Calmar 를 말하는 줄도 걸러 낸다**: 그 줄은 「이 칸을
 *     백테스트와 나란히 읽지 마라」는 주의였고, 칸이 없어진 지금 화면에 남으면
 *     없는 칸을 가리키는 말이 된다.
 * ② 돌아온 것 — **드로다운 스톱 손잡이**. 걷었던 까닭은 「16칸 중 0칸에서 걸려
 *    죽은 축이다」였는데, σ 를 시작일에 얼린 뒤로 크기가 달라져 **Crisis 에서
 *    실제로 걸린다**(켠 판 8칸 중 2칸). 그래서 조합이 **넷**이고
 *    (`A|stop`·`A|nostop`·`C|stop`·`C|nostop`) 손잡이 줄에 끔·켬이 선다.
 *    발동일은 표의 「스톱 발동」 칸과 누적 손익 그림의 점선이 적는다.
 *
 * ## 경로가 없는 시나리오
 *
 * `terminalOnly` 가 서면 끝값만 있고 주간 경로가 없다. 그때 DV01 띠는 **깨진
 * 그림이 아니라 한 줄의 말**로 선다 — 없는 수를 그린 그림이 제일 나쁜 실패다.
 */

import { useMemo, useState } from 'react';

import { Box, HStack, VStack } from '@coinbase/cds-web/layout';
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@coinbase/cds-web/tables';
import { Text } from '@coinbase/cds-web/typography';

import { DENSE_ROW_H } from '@/table/rowHeight';
import { Segmented } from '@/ui/ControlCard';

import { AsOfTag } from '@/pm/book/shell';

import { AreaNote, CumPnlArea, KEY_LABEL } from './Dv01Area';
import { SIM } from './data';
import { SimInputPanel } from './panel/SimInputPanel';
import {
  CardHead, Headline, Meta, Num, SEG_LIGHT, Th, eok,
} from './fmt';
import type { SimScenario } from './types';

const ROW = { height: DENSE_ROW_H } as const;

/** 경로가 **매끄러운 램프**라는 사실 — 카드의 회색 한 줄 [지시 2026-12-03 #6,
 *  글자까지 못 박았다]. 각주도 툴팁도 아니다: 이 화면의 모든 수가 이 성질에
 *  기대고 있어서, 읽는 사람이 찾아가야 하는 자리에 두면 안 된다. */
/** C 가 없는 까닭 — 화면에 서는 한 줄 [OWNER 2026-12-03 밤]. */
const COMBO_NOTE = '시뮬레이션은 시작일 변동성을 고정하므로 C는 A의 상수배 — A·C 비교는 백테스트에서 보세요.';

const RAMP_NOTE = '시나리오 경로는 매끄러운 램프예요 — 추세 추종에 유리하고 평균회귀에 불리해요.';

/** 결과 카드 제목의 **뜻풀이 첫 줄** — 지시가 글자까지 못 박았다 [2026-12-03].
 *
 *  이 화면의 모든 수가 이 한 가지 성질에 기대고 있다: σ 를 시작일에 얼렸다는 것.
 *  「가상 경로로 재지 않아요」가 빠지면 「백테스트와 같은 방법으로 쟀다」로 읽히고
 *  그건 다른 말이다(결정적 램프에는 실현변동성이 없어서 안 얼리면 배율이 터진다). */
const VOL_FROZEN_NOTE = '변동성은 시작일 기준 과거 60영업일로 고정 — 가상 경로로 재지 않아요';

/** **가장 깊은 낙폭**의 시나리오 — 낙폭이 음수이므로 깊은 것은 **최솟값**이다.
 *
 *  ★비교자를 뒤집어 적는 것(`sort((a,b) => b.mdd - a.mdd)[0]`)과 한 글자 차이로
 *   정반대가 되고, 실제로 그렇게 **제일 얕은 것**을 집어 머리줄이 「가장 깊은
 *   낙폭은 Base −0.02억」이라 적고 있었다(진짜는 Crisis −0.15억). `reduce` 는
 *   그 뜻을 문장으로 적는다. 가드도 **이 함수를 부른다** — 시험이 비교자를 다시
 *   적으면 둘이 따로 낡는다. */
export function deepestOf(xs: readonly SimScenario[]): SimScenario | undefined {
  return xs.reduce<SimScenario | undefined>(
    (m, s) => (m === undefined || s.maxDrawdown < m.maxDrawdown ? s : m), undefined);
}


/** 화면이 세우는 가정문 — **Calmar 를 말하는 줄은 뺀다**(위 머리의 그 근거).
 *  ★한글 「칼마」도 같이 거른다 — 라틴 철자만 걸렀더니 적재물이 한글로 적은
 *   줄 하나가 그대로 화면에 섰다(가드가 잡았다, 2026-12-03). */
const ASSUME = SIM.assumptions.filter((a) => !/calmar|칼마/i.test(a));
const ASSUME_HELP = ASSUME.join('\n');

export function SimulationView() {
  /* ★조합이 **하나**다 [OWNER 2026-12-03 밤]. 이 면에서 C 는 A 의 상수배다 —
     σ 를 시작일에 얼리면 총위험 배율이 상수가 되기 때문이고(실측 0.617067이
     26주 내내, 네 프리셋 × 세 슬리브 × 낙폭 전부), 순위를 못 바꾸는 손잡이는
     손잡이가 아니다. **백테스트의 A·C 는 그대로다**(거기는 σ 를 날마다 다시
     재서 C 가 진짜 다른 북이다). */
  /* ★스톱 손잡이가 **다시 걷혔다** [OWNER 2026-12-03 저녁 · 두 번째].
   *
   * 한때 되살렸던 근거는 「σ 를 얼린 뒤로 Crisis 에서 실제로 걸린다」였다.
   * 그런데 W-P2 가 램프를 **달력일**로 바로잡자(엔진이 자명한 경로를 버려
   * IRS 다리만 영업일 램프에 서 있었다) Crisis 의 낙폭이 얕아져
   * −16,333,922 → −14,958,003 이 되었고, 문턱에 **안 닿는다**.
   * ⇒ 16칸 중 0칸. `A|stop` 과 `A|nostop` 이 한 원까지 같았다.
   * 안 걸리는 손잡이는 손잡이가 아니다 — 2027-05-26 의 그 발동은
   * **고치기 전 램프의 인공물**이었다.
   *
   * ★그래도 스톱 자체는 **늘 켜진 채로 배분기에 남는다** [OWNER]: 화면에
   *  적힌 가정이고(고점 대비 낙폭 ≥ 직전 60영업일 연환산 변동성 1.5배면
   *  총위험 절반), **사용자가 만든 경유점 경로는 여전히 걸 수 있다**.
   *  그래서 「스톱 발동」 열과 점선 표시는 **그대로 둔다** — 지금 프리셋에서
   *  비어 있을 뿐이지 죽은 칸이 아니다. 문턱은 안 건드렸다. */
  const comboKey = SIM.defaultCombo;
  /* `?? []` 가 렌더마다 **새 배열**이라 아래 `useMemo` 들이 매번 다시 돌았다
     (eslint `react-hooks/exhaustive-deps` 가 잡았다). 고르기 하나에 여섯
     시나리오의 축을 다시 접는 것은 공짜가 아니다. */
  const scenarios = useMemo(() => SIM.combos[comboKey]?.scenarios ?? [], [comboKey]);
  const [wKey, setWKey] = useState<string | null>(null);
  /** 패널이 돌린 **사용자 경로** — 「시나리오 결과」가 한 줄 더 받는다.
   *  표를 둘로 늘리지 않는 것이 요점이다 [OWNER 2026-12-03]. */
  const [userRun, setUserRun] = useState<SimScenario | null>(null);

  /** DV01 패널이 보는 시나리오 — **배열의 첫째가 기본**이다(이름을 안 박는다). */
  const wSc = scenarios.find((s) => s.key === wKey) ?? scenarios[0];

  /** 머리줄이 집는 것 — **배열의 첫째**(엔진이 Base 를 앞에 놓는다)와 나머지.
   *  가장 깊은 낙폭도 같이 — 그건 「어느 시나리오를 견뎌야 하나」의 답이다. */
  const lead = scenarios[0];
  const rest = scenarios.slice(1);
  const deepest = useMemo(() => deepestOf(scenarios), [scenarios]);

  if (scenarios.length === 0 || !lead || !deepest || !wSc) {
    return (
      <VStack gap={1} width="100%" minWidth={0} paddingY={3}>
        <Text font="title3" as="p">이 조합은 아직 안 구워졌어요.</Text>
        <Text font="legal" as="p" color="fgMuted">
          빈 카드를 띄우는 대신 이 문장을 세워요 — 없는 수를 그린 그림이 제일 나쁜 실패예요.
        </Text>
      </VStack>
    );
  }

  return (
    <VStack gap={1} width="100%" minWidth={0} minHeight={0} flexGrow={1}>
      {/* ── 메타 한 줄 + 오른쪽 손잡이 ──────────────────────────────────── */}
      <HStack gap={2} width="100%" minWidth={0} alignItems="center">
        <Meta label="출발" value={`${SIM.start} 포지션`} />
        <Meta label="기간" value={`${SIM.start} ~ ${SIM.horizon.end} · ${SIM.horizon.days}영업일`} />
        <Meta label="시나리오" value={`${scenarios.length}개 · 경로 하나씩`} />
        {/* ★「주간」이라 적으면 **슬리브 사이를 주마다 다시 나눈다**로 읽힌다.
            실측은 반대다: σ 가 얼려 있어 목표가 안 움직이고 버퍼가 25주를
            건너뛰므로 **비중은 시작일 1/3 그대로**다. 움직이는 것은 슬리브
            «안»의 매매이고, 스톱이 걸리면 비중이 아니라 총위험이 반이 된다. */}
        <Meta label="신호 간 비중"
          value="시작일 기준 고정 · 낙폭 스톱 시 절반" />
        <Box flexGrow={1} />
        {/* ★손잡이가 **없다**. 결합 방식도 걷었다 — 위 주석의 그 까닭이다.
            왜 없는지는 아래 회색 한 줄이 화면에서 말한다. */}
        {/* ★기준일 꼬리표 [OWNER 2026-12-08] — 다른 네 화면은 KPI 띠 오른끝에
            이것을 세우는데 이 화면만 없어서 「언제 구운 수인가」를 물을 데가
            없었다. 날짜는 **적재물의 `generated`** 다(손으로 안 적는다). */}
        <AsOfTag date={SIM.generated} />
      </HStack>

      {/* ── 머리 한 줄 — **첫 시나리오의 손익**이 큰 글자다 [지시 #2].
           종전 판은 최고·최저를 큰 글자로 세웠는데, 그러면 화면이 「얼마나 벌 수
           있나/잃을 수 있나」로 읽힌다. 기준 경로가 먼저다. */}
      <Headline
        label="시나리오마다 경로 하나를 돌리면"
        statement={`${lead.label} 손익 ${eok(lead.total)}`}
        detail={
          rest.map((s) => `${s.label} ${eok(s.total)}`).join(' · ')
          + `${rest.length > 0 ? ' · ' : ''}가장 깊은 낙폭은 ${deepest.label}`
          + ` ${eok(deepest.maxDrawdown)}`
          + ' · 낙폭 스톱 늘 켬'
        } />
      <Text font="legal" as="p" color="fgMuted">{RAMP_NOTE}</Text>
      {/* ★C 가 왜 없는지를 **화면이 말한다** — 손잡이를 조용히 없애면
          다음 사람이 「빠졌다」고 읽는다. */}
      <Text font="legal" as="p" color="fgMuted">{COMBO_NOTE}</Text>

      {/* ★**좁아지면 접힌다, 사라지지 않는다** [OWNER 2026-12-09 D3 · 결정 2 의 그 규칙].
       *
       * 실측 2026-12-09 (`measure.mjs`, `Portfolio · 시뮬레이션`):
       *
       *     폭 1600   ✔ 통과
       *     폭 1280   ✘ 화면 밖으로 샌 것 4곳  — `#crisis` right=1289
       *     폭 1152   ✘ 화면 밖으로 샌 것 10곳 — `#bull` 1159 · `#bear` 1220 · `#crisis` 1289
       *
       * 뿌리는 **이 줄**이다. 두 칸이 `nowrap` 으로 서는데 둘 다 `minWidth:0` 이라,
       * 좁아지면 왼쪽 입력 패널이 **91px 까지 눌리고**(실측) 그 안의 케이스 탭
       * 넷은 더 줄지 못해 **상자를 뚫는다**(캐논 §얼라인 7 의 「상자를 뚫는다」).
       * 그리고 뚫린 몫이 `BookTabs` 의 `overflowX:'hidden'` 에 **잘려 안 보인다** —
       * 즉 좁은 폭에서 Bull·Bear·Crisis 가 **사라진다.** 결정 2 가 금지한 그것이고,
       * 1920 에서만 재던 자가 못 보던 자리이기도 하다.
       *
       * 고르는 길은 셋이고 둘이 막혀 있다 — ②칸을 줄이면 라벨이 말줄임으로 가고
       * (캐논 §말줄임 금지), ③가로로 구르면 「패널 안 가로 스크롤 0」(CLAUDE.md 4)
       * 위반이다. 그래서 **접는다** — `KpiStrip`·`BookSummaryStrip` 이 1280 에서
       * 같은 병을 같은 약으로 고친 그 선례(커밋 `83d2c5d2`)를 그대로 따른다.
       *
       * ★**1920·1600 에서는 두 칸이 한 줄에 들어가므로 아무것도 안 바뀐다** —
       *  D3 의 조건이 「1920 픽셀 동일」이고, 그것을 `wrap` 의 이 성질이 진다.
       *
       * ⚠D-11 은 「`SimulationView` 를 한 자도 안 고친다」인데, D3 이 그것을
       *  **「컨테이너 레이아웃만」 풀었다**. 이 줄은 이 화면의 **가장 바깥 배치
       *  줄**이고 두 칸의 «안»은 한 자도 안 건드렸다 — 그 선으로 읽었다.
       *  (판단한 자리라 보고에 올린다.) */}
      <HStack gap={1} width="100%" minWidth={0} minHeight={0} flexGrow={1}
        alignItems="stretch" flexWrap="wrap">
        {/* ── 왼쪽 — **입력 패널** [W-P2, 2026-12-03] ──────────────────
            예고대로 `ScenarioBars` 가 여기서 패널로 갈렸다. 부모가 지는 것은
            이 한 줄뿐이고 축·격자·실행은 전부 그 부품 안에 있다.
            `combo` 를 넘기지 않으면 패널이 제 조합을 들고 돈다 — 넘겨서
            **한 화면에 조합이 둘**이 되지 않게 한다. */}
        <SimInputPanel help={ASSUME_HELP} combo={comboKey}
          /* 고르기는 **페이지 것**이다 — 그림 옆 스위치 하나가 패널의 케이스도 정한다. */
          caseId={wSc.key}
          onScenarios={(got) => setUserRun(got?.[0] ?? null)} />

        {/* ── 오른쪽 — 표 + DV01 경로 ────────────────────────────────────── */}
        <VStack className="sr-card" flexGrow={1} minWidth={0} minHeight={0}>
          <CardHead
            title="시나리오 결과"
            detail="손익과 최대낙폭은 그 경로의 값이에요 — 낙폭은 손실이라 늘 음수예요."
            /* ★`titleHelp` 를 **안 걷는다**. `fmt.tsx::CardHead` 의 규칙은
               「도움 단추가 오면 titleHelp 는 걷는다」지만, 이 카드 둘은
               `guards/portfolio-trading-schema.test.tsx:401` 이 **제목의
               title 속성에** σ 동결 한 줄이 있을 것을 요구한다(그 자가
               그린 DOM 을 읽는다). 하드라인이 가드를 못 약하게 하므로 둘 다
               남긴다 — 같은 사실이 풍선과 도움 패널 양쪽에 선다. */
            helpId="ptsim.result"
            titleHelp={`${VOL_FROZEN_NOTE}
${ASSUME_HELP}`} />
          <Box overflow="auto" minHeight={0}>
            <Table>
              <TableHeader>
                <TableRow>
                  <Th>시나리오</Th>
                  <Th num>손익</Th>
                  <Th num>최대낙폭</Th>
                  {/* ★「재배분 횟수」가 **빠진 자리**다 [지시 2026-12-03 P3].
                      σ 를 얼린 뒤로 목표가 안 움직여 모든 시나리오가 **구성상
                      1회**(지평 첫 주에 북을 세우는 그 한 번)다 — 한 번도 안
                      변하는 열은 자료가 아니라 잡음이고, 가로폭만 먹는다.
                      그 수는 그림 밑의 꼬리말이 아직 적는다. */}
                  <Th num title="낙폭 스톱이 걸린 날. 안 걸렸으면 「없음」이에요">스톱 발동</Th>
                  {/* 슬리브 손익 — 어느 다리에서 난 손익인지를 표에서도 읽는다. */}
                  {SIM.keys.map((k) => (
                    <Th key={k} num>{KEY_LABEL[k] ?? k}</Th>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...scenarios, ...(userRun ? [userRun] : [])].map((sc) => (
                  <TableRow key={sc.key} style={ROW}
                    title={sc.engineNote ? `${sc.shock}\n${sc.engineNote}` : sc.shock}>
                    <TableCell>
                      {/* 사용자가 돌린 줄은 **이름이 달라야** 한다 — 프리셋과
                          나란히 서므로 어느 쪽이 구운 것인지 눈으로 갈린다.
                          ★꼬리표를 **덧붙이지 않는다**: 적재물이 이미 그 줄을
                           「사용자」라 부르면 이어 붙여 「사용자 (사용자)」가
                           된다(실측 2026-12-03). 이름은 한 곳이 정한다. */}
                      <Text font="label2" as="span" noWrap>
                        {sc !== userRun || /사용자/.test(sc.label)
                          ? sc.label : `${sc.label} (사용자)`}
                      </Text>
                    </TableCell>
                    <Num tone={sc.total}>{eok(sc.total)}</Num>
                    {/* `tone` 은 **그 값**이다 — `-1` 로 박으면 낙폭 0 인 칸도
                        손실색을 입는다(0 은 손실이 아니다). */}
                    <Num tone={sc.maxDrawdown}>{eok(sc.maxDrawdown)}</Num>
                    {/* 날짜 칸이라 **방향색이 없다** — 스톱은 좋거나 나쁜 수가
                        아니고 「그날 절반으로 줄였다」는 사실이다. */}
                    <Num>{sc.stopDate ?? '없음'}</Num>
                    {SIM.keys.map((k) => (
                      <Num key={k} tone={sc.bySleeve[k] ?? 0}>{eok(sc.bySleeve[k] ?? 0)}</Num>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>

          <CardHead
            title="경로 위 누적 손익"
            detail="주 끝까지의 누적이에요 — 짙은 선이 결합 북이고, 신호 색은 범례의 그 색이에요."
            /* ★`titleHelp` 를 **안 걷는다**. `fmt.tsx::CardHead` 의 규칙은
               「도움 단추가 오면 titleHelp 는 걷는다」지만, 이 카드 둘은
               `guards/portfolio-trading-schema.test.tsx:401` 이 **제목의
               title 속성에** σ 동결 한 줄이 있을 것을 요구한다(그 자가
               그린 DOM 을 읽는다). 하드라인이 가드를 못 약하게 하므로 둘 다
               남긴다 — 같은 사실이 풍선과 도움 패널 양쪽에 선다. */
            helpId="ptsim.path"
            titleHelp={`${VOL_FROZEN_NOTE}
${ASSUME_HELP}`} />
          {/* ★시나리오 스위치는 **제 줄**이다. 카드 머리 오른쪽에 붙였더니 여섯
              칸이 92px 씩으로 눌려 「크레딧 와이드닝」이 두 줄로 접혔고, 그만큼
              머리가 높아져 그림이 눌렸다(실측 2026-12-03). 개수가 변수(3~8)라
              **줄 전체를 주는 쪽**이 늘어나도 덜 깨진다. */}
          <Box paddingX={2} paddingBottom={0.5} width="100%" style={SEG_LIGHT}>
            <Segmented label="배분 시나리오" value={wSc.key} fill
              onChange={setWKey}
              options={scenarios.map((s) => ({ value: s.key, label: s.label }))} />
          </Box>
          <SimCum sc={wSc} />
        </VStack>
      </HStack>
    </VStack>
  );
}

/** 주마다의 **누적 손익** — `cumBySleeve[key][i]` 가 `path[i]` 주의 **끝**이다.
 *
 *  종전 이 자리는 DV01 겹친면이었다. 바꾼 까닭은 `Dv01Area::CumPnlArea` 머리에
 *  있다(쌓은 띠가 1px 로 눌려 범례가 광고한 셋 중 하나가 안 보였다).
 */
function SimCum({ sc }: { sc: SimScenario }) {
  if (sc.terminalOnly) {
    return (
      <AreaNote
        /* 「<이름> 는」으로 쓰면 받침에 따라 은/는 이 갈린다 — 이름이 자료에서
           오므로 조사를 **고정 낱말 뒤로** 옮긴다(「시나리오」는 받침이 없다). */
        title={`${sc.label} 시나리오는 끝값만 있어요.`}
        detail="주간 경로가 없어서 누적 손익 선을 그릴 자리가 없어요 — 그릴 수 없는 것을 0 으로 깔면 「그 주에 아무 일도 없었다」가 되는데 그건 다른 말이에요." />
    );
  }
  /* 스톱이 걸린 마디 — **경로의 꼬리표에서 읽는다.** 굽는 쪽이 그 주의
     `trigger` 에 「낙폭 스톱」을 적고, 그 개수가 `stopDate` 와 한 몸이다
     (`portfolio_sim.build` 의 그 `assert`). 날짜 문자열을 다시 맞춰 보는 길도
     있지만, 그러면 같은 사실을 두 군데서 셈하게 된다. */
  /** 점선을 세울 마디 — **`stopDate` 에서 센다** [통합 2026-12-03].
   *
   *  종전에는 `trigger` 글자에 「낙폭 스톱」이 들었는지로 찾았다. 그리는 자리를
   *  **산문**에서 유도하면, 굽는 쪽이 그 문구를 한 글자 바꾸는 날 선이 조용히
   *  사라지고 표에는 발동일이 그대로 남는다 — 화면이 자기를 반박하는데 아무도
   *  안 빨개진다. 날짜는 계약이고 문구는 아니다.
   *
   *  주 마디라 발동일과 정확히 같은 날이 없을 수 있으므로 **그 날 이후 첫 마디**를
   *  집는다. 글자 쪽은 못 찾았을 때의 뒷받침으로만 남긴다. */
  const stopAt = (() => {
    if (!sc.stopDate) return -1;
    const byDate = sc.path.findIndex((p) => p.date >= sc.stopDate!);
    if (byDate >= 0) return byDate;
    return sc.path.findIndex((p) => (p.trigger ?? '').includes('낙폭 스톱'));
  })();
  return (
    <CumPnlArea
      keys={SIM.keys}
      cum={sc.cumBySleeve ?? {}}
      stopAt={stopAt < 0 ? null : stopAt}
      stopDate={sc.stopDate}
      labelAt={(i) => {
        const p = sc.path[i];
        return p
          ? `${p.week}주 끝 · ${p.date} 주 · IRS 10Y ${p.irs10y.toFixed(2)}%`
            + ` · ${p.trigger ?? '재배분·방아쇠 없음'}`
          : `${i + 1}번째 주`;
      }}
      axisLeft={`오늘 ${SIM.start}`}
      axisRight={SIM.horizon.end}
      trailing={
        <Text font="legal" as="span" color="fgMuted" noWrap>
          {`재배분 ${sc.reallocations}회 · 버퍼로 건너뛴 주 ${sc.bufferSkipped}`}
        </Text>
      } />
  );
}

/* ★`ScenarioBars` 는 **지웠다** [통합 2026-12-03]. 왼쪽 카드가 입력 패널
   (`panel/SimInputPanel`)로 갈리면서 아무도 안 부르는 부품이 되었고, 린터가
   그것을 「쓰지 않는 값」으로 잡았다. 안 그리는 부품을 남겨 두면 다음 사람이
   둘 중 어느 것이 화면인지 물어야 한다 — 그 명제(막대는 부호색, 점은 신원색)는
   `guards/portfolio-trading-schema` 에서 **누적 손익 선**을 재는 쪽으로 옮겼다. */
