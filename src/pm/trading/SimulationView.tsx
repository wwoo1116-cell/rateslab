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

import { AreaNote, CumPnlArea, KEY_LABEL, SleeveDot } from './Dv01Area';
import { SIM } from './data';
import {
  BOOK_INK, CardHead, Headline, METHOD_LABEL, Meta, Num, SEG_LIGHT, Th,
  eok, eokTick, niceTicks, signInk,
} from './fmt';
import type { SimScenario } from './types';

const ROW = { height: DENSE_ROW_H } as const;

/** 경로가 **매끄러운 램프**라는 사실 — 카드의 회색 한 줄 [지시 2026-12-03 #6,
 *  글자까지 못 박았다]. 각주도 툴팁도 아니다: 이 화면의 모든 수가 이 성질에
 *  기대고 있어서, 읽는 사람이 찾아가야 하는 자리에 두면 안 된다. */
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

/** 이름 열·값 열의 폭. 최장 글자(「Momentum」·「−1.65억」)를 담는 실측값이다. */
const NAME_W = 92;
const VAL_W = 80;

/** 화면이 세우는 가정문 — **Calmar 를 말하는 줄은 뺀다**(위 머리의 그 근거).
 *  ★한글 「칼마」도 같이 거른다 — 라틴 철자만 걸렀더니 적재물이 한글로 적은
 *   줄 하나가 그대로 화면에 섰다(가드가 잡았다, 2026-12-03). */
const ASSUME = SIM.assumptions.filter((a) => !/calmar|칼마/i.test(a));
const ASSUME_HELP = ASSUME.join('\n');

export function SimulationView() {
  /* 조합 열쇠는 **두 손잡이의 곱**이다 — `방식|스톱`. 적재물의 열쇠를 화면이
     조립하므로, 조합이 하나 늘면 손잡이 칸만 늘고 이 줄은 안 바뀐다. */
  const [method, setMethod] = useState<'A' | 'C'>(
    SIM.defaultCombo.startsWith('C') ? 'C' : 'A');
  const [stop, setStop] = useState<'stop' | 'nostop'>(
    SIM.defaultCombo.endsWith('nostop') ? 'nostop' : 'stop');
  const comboKey = `${method}|${stop}`;
  /* `?? []` 가 렌더마다 **새 배열**이라 아래 `useMemo` 들이 매번 다시 돌았다
     (eslint `react-hooks/exhaustive-deps` 가 잡았다). 고르기 하나에 여섯
     시나리오의 축을 다시 접는 것은 공짜가 아니다. */
  const scenarios = useMemo(() => SIM.combos[comboKey]?.scenarios ?? [], [comboKey]);
  const [wKey, setWKey] = useState<string | null>(null);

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
        <Meta label="배분" value="주간 · 위험 몫 1/3씩 · 버퍼 적용" />
        <Box flexGrow={1} />
        {/* 손잡이 **둘** — 결합 방식과 낙폭 스톱. 스톱 칸이 돌아온 근거는 위 머리 ②. */}
        <HStack gap={1} alignItems="center" style={SEG_LIGHT}>
          <Box width={300}>
            <Segmented label="결합 방식" value={method} fill
              onChange={setMethod}
              options={[
                { value: 'A', label: METHOD_LABEL.A, title: '슬리브를 주간 사전 변동성 동일로' },
                { value: 'C', label: METHOD_LABEL.C, title: '거기에 북 전체 총위험을 목표에 맞춤' },
              ]} />
          </Box>
          {/* ★라벨이 **글자로** 선다. `Segmented` 의 `label` 은 `accessibilityLabel`
              로만 가므로(`ui/ControlCard:207`) 화면에는 아무 말도 안 적힌다 —
              「A Composite | C 변동성 타이밍」은 제 이름이 뜻을 말하지만
              「끔 | 켬」은 **무엇을 끄는지** 혼자서는 못 말한다. 메타 줄의 문법
              (회색 라벨 + 값)을 그대로 쓴다. */}
          <Text font="legal" as="span" color="fgMuted" noWrap>드로다운 스톱</Text>
          {/* 88px — 「끔」·「켬」 두 칸이 서는 실측 최소폭(한 글자 + 알약 여백). */}
          <Box width={88}>
            <Segmented label="드로다운 스톱" value={stop} fill
              onChange={setStop}
              options={[
                { value: 'nostop', label: '끔', title: '같은 경로를 안 줄인 채로 끝까지' },
                { value: 'stop', label: '켬',
                  title: '고점 대비 낙폭이 연환산 변동성 1.5배를 넘으면 그 종가부터 총위험 절반' },
              ]} />
          </Box>
        </HStack>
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
          + ` ${eok(deepest.maxDrawdown)} · ${METHOD_LABEL[method]}`
          + ` · 스톱 ${stop === 'stop' ? '켬' : '끔'}`
        } />
      <Text font="legal" as="p" color="fgMuted">{RAMP_NOTE}</Text>

      <HStack gap={1} width="100%" minWidth={0} minHeight={0} flexGrow={1}
        alignItems="stretch">
        {/* ── 왼쪽 — 시나리오별 손익 ───────────────────────────────────
            ★**통째로 갈릴 자리다**: 다음 판에서 여기가 시뮬레이션 탭의 입력
             패널(기간·시나리오·목표 금리·결합 방식 + 실행 단추)로 바뀐다
             [코디네이터 2026-12-03, 배분기 수리 뒤]. 그래서 축 계산도 격자도
             **이 부품 안에** 있다 — 부모는 한 줄만 지운다. */}
        <ScenarioBars scenarios={scenarios} help={ASSUME_HELP} />

        {/* ── 오른쪽 — 표 + DV01 경로 ────────────────────────────────────── */}
        <VStack className="sr-card" flexGrow={1} minWidth={0} minHeight={0}>
          <CardHead
            title="시나리오 결과"
            detail="손익과 최대낙폭은 그 경로의 값이에요 — 낙폭은 손실이라 늘 음수예요."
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
                {scenarios.map((sc) => (
                  <TableRow key={sc.key} style={ROW}
                    title={sc.engineNote ? `${sc.shock}\n${sc.engineNote}` : sc.shock}>
                    <TableCell>
                      <Text font="label2" as="span" noWrap>{sc.label}</Text>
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
            detail="주 끝까지의 누적이에요 — 짙은 선이 결합 북이고, 슬리브 색은 범례의 그 색이에요."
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
  const stopAt = sc.path.findIndex((p) => (p.trigger ?? '').includes('낙폭 스톱'));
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

/** 시나리오별 손익 막대 — 왼쪽 카드 **전부**.
 *
 * 막대 채움은 **부호색**이다 [지시 2026-12-03 #A3]: 양수 빨강 · 음수 파랑,
 * 결합 북만 짙은 잉크. 종전 판은 회색 둘이었는데, 그러면 「Bear 가 +4.66억」
 * 같은 줄에서 색이 아무 말도 안 한다.
 *
 * 슬리브의 **신원색**은 이름 옆 점이 진다 — 막대는 부호를 말하고 점은 누구인지를
 * 말한다. 한 막대에 두 뜻을 싣지 않는다.
 */
function ScenarioBars({ scenarios, help }: {
  scenarios: readonly SimScenario[];
  help: string;
}) {
  /** 가로 눈금 — **모든 시나리오·모든 줄이 한 축**이다. 축이 줄마다 다르면
   *  막대 길이를 눈으로 못 견준다. 0 을 늘 범위에 넣고 부른다(그래야 0 이
   *  눈금에 든다 — `niceTicks` 머리의 그 조건). */
  const grid = useMemo(() => {
    let lo = 0, hi = 0;
    for (const sc of scenarios) {
      for (const v of [sc.total, ...Object.values(sc.bySleeve)]) {
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
    }
    return niceTicks(lo, hi);
  }, [scenarios]);

  /* 축은 **눈금이 정한다** — 자료 끝이 아니라. 그래야 양 끝 글자가 축 끝에
     서고 중간 눈금이 둥근 수가 된다 [지시 #A5]. */
  const lo = grid[0] ?? 0;
  const hi = grid[grid.length - 1] ?? 1;
  const w = hi - lo || 1;
  const x = (v: number) => ((v - lo) / w) * 100;

  return (
    <VStack className="sr-card" width={992} flexShrink={0} minHeight={0}>
      <CardHead
        title="시나리오별 손익"
        detail="짙은 막대가 결합 북, 아래 셋이 슬리브예요 — 모든 줄이 한 가로축을 쓰고, 막대 색은 부호예요."
        titleHelp={help} />

      {/* 가로축 글자 — 트랙과 **같은 칸 배치**라 눈금이 막대와 맞는다. */}
      <HStack gap={1} paddingX={2} paddingTop={1} width="100%" alignItems="center">
        <Box width={NAME_W} flexShrink={0} />
        {/* ★눈금 글자는 **격자선 자리에** 놓는다. `space-between` 으로 두면
            글자 폭이 제각각이라 가운데 것들의 중심이 제 선에서 최대 15px 쯤
            밀린다(실측) — 눈금이 가리키는 곳이 아닌 데 서면 눈금이 아니다.
            양 끝만 안으로 당겨 카드 밖으로 안 나가게 한다. */}
        <Box flexGrow={1} minWidth={0} className="sr-plot" height={16}>
          {grid.map((g, i) => (
            <span key={g} style={{
              position: 'absolute', top: 0, left: `${x(g)}%`,
              transform: i === 0 ? 'none'
                : i === grid.length - 1 ? 'translateX(-100%)' : 'translateX(-50%)',
              fontSize: 13, color: 'var(--color-fgMuted)',
              fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap',
            }}>
              {eokTick(g)}
            </span>
          ))}
        </Box>
        <Box width={VAL_W} flexShrink={0} />
      </HStack>

      {/* 시나리오가 여덟이면 이 열은 카드 높이를 넘는다 — 그때는 **제 안에서
          구른다**(창은 안 구른다). 셋~다섯이면 다 보인다. */}
      <VStack gap={1} paddingX={2} paddingBottom={1.5} paddingTop={0.5}
        width="100%" minWidth={0} minHeight={0} flexGrow={1} overflow="auto">
        {scenarios.map((sc) => (
          <VStack key={sc.key} gap={0.25} width="100%" minWidth={0}>
            <Text font="label1" as="h4" title={sc.shock}>{sc.label}</Text>
            <Text font="legal" as="p" color="fgMuted">{sc.shock}</Text>
            {[{ k: '__book', v: sc.total, book: true, i: -1 },
              ...SIM.keys.map((k, i) => ({ k, v: sc.bySleeve[k] ?? 0, book: false, i }))]
              .map((row) => {
                const name = row.book ? '결합 북' : (KEY_LABEL[row.k] ?? row.k);
                return (
                  <HStack key={row.k} gap={1} width="100%" alignItems="center">
                    <HStack width={NAME_W} flexShrink={0} gap={0.5} alignItems="center">
                      {row.book ? null : <SleeveDot k={row.k} i={row.i} />}
                      <Text font={row.book ? 'label2' : 'legal'} as="span"
                        color={row.book ? undefined : 'fgMuted'} noWrap>{name}</Text>
                    </HStack>
                    <Box flexGrow={1} minWidth={0} height={row.book ? 16 : 12}
                      className="sr-fb-track"
                      title={`${sc.label} · ${name} ${eok(row.v)}`}>
                      {/* 격자 — 둥근 눈금 자리마다. 0 만 짙다. */}
                      {grid.map((g) => (
                        <div key={g} style={{
                          position: 'absolute', top: 0, bottom: 0, left: `${x(g)}%`,
                          borderLeft: '1px solid var(--color-bgLine)',
                        }} />
                      ))}
                      <div style={{
                        position: 'absolute', top: 0, bottom: 0, left: `${x(0)}%`,
                        borderLeft: '1px solid var(--color-fgMuted)',
                      }} />
                      <div className="sr-fb-box" style={{
                        left: `${Math.min(x(0), x(row.v))}%`,
                        width: `${Math.max(0.3, Math.abs(x(row.v) - x(0)))}%`,
                        background: row.book ? BOOK_INK : signInk(row.v),
                      }} />
                    </Box>
                    <Box width={VAL_W} flexShrink={0} justifyContent="flex-end">
                      <Text font={row.book ? 'label2' : 'legal'} as="span"
                        tabularNumbers noWrap>{eok(row.v)}</Text>
                    </Box>
                  </HStack>
                );
              })}
          </VStack>
        ))}
      </VStack>
    </VStack>
  );
}
