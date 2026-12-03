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
 * ## 개정 2판에서 **없어진 것 둘** [지시 2026-12-03]
 *
 * ① **Calmar** — 이 화면에서 통째로 없앴다. 경로가 매끄러운 램프라 구성상 낙폭이
 *    거의 0 이고, 그러면 Calmar(=손익÷|낙폭|)는 분모가 0 에 붙어 **아무 뜻이 없는
 *    큰 수**가 된다(Bear 가 127 로 섰다). 백테스트에는 그대로 남는다 — 거기는
 *    실제 경로라 낙폭이 분모 구실을 한다.
 *    ★`SIM.assumptions` 중 **Calmar 를 말하는 줄도 걸러 낸다**: 그 줄은 「이 칸을
 *     백테스트와 나란히 읽지 마라」는 주의였고, 칸이 없어진 지금 화면에 남으면
 *     없는 칸을 가리키는 말이 된다.
 * ② **드로다운 스톱 손잡이** — 16칸 중 **0칸**에서 걸렸다(적재물의 가정문이
 *    그렇게 적는다). 안 걸리는 손잡이는 손잡이가 아니다. 그래서 조합이
 *    `'A'`·`'C'` 둘뿐이고 손잡이 줄은 결합 방식 하나다. 스톱은 백테스트에
 *    남는다(거기서는 비용 2.0x 에서 실제로 걸린다).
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

import { AreaNote, AXIS_NOTE_SIM, Dv01Area, KEY_LABEL, SleeveDot } from './Dv01Area';
import { SIM } from './data';
import {
  BOOK_INK, CardHead, Headline, METHOD_LABEL, Meta, Num, SEG_LIGHT, Th,
  eok, eokAbs, eokLoss, niceTicks, signInk,
} from './fmt';
import type { SimScenario } from './types';

const ROW = { height: DENSE_ROW_H } as const;

/** 경로가 **매끄러운 램프**라는 사실 — 카드의 회색 한 줄 [지시 2026-12-03 #6,
 *  글자까지 못 박았다]. 각주도 툴팁도 아니다: 이 화면의 모든 수가 이 성질에
 *  기대고 있어서, 읽는 사람이 찾아가야 하는 자리에 두면 안 된다. */
const RAMP_NOTE = '시나리오 경로는 매끄러운 램프예요 — 추세 추종에 유리하고 평균회귀에 불리해요.';

/** 눈금 글자 — 억. 음수만 부호를 받는다. */
const tick = (v: number) => (v < 0 ? eokLoss(v) : eokAbs(v));

/** 이름 열·값 열의 폭. 최장 글자(「Momentum」·「−1.65억」)를 담는 실측값이다. */
const NAME_W = 92;
const VAL_W = 80;

/** 화면이 세우는 가정문 — **Calmar 를 말하는 줄은 뺀다**(위 머리의 그 근거).
 *  ★한글 「칼마」도 같이 거른다 — 라틴 철자만 걸렀더니 적재물이 한글로 적은
 *   줄 하나가 그대로 화면에 섰다(가드가 잡았다, 2026-12-03). */
const ASSUME = SIM.assumptions.filter((a) => !/calmar|칼마/i.test(a));
const ASSUME_HELP = ASSUME.join('\n');

export function SimulationView() {
  /* 조합이 `'A'`·`'C'` 둘뿐이라 **고른 값이 곧 방식**이다 — 쪼갤 문자열이 없다. */
  const [method, setMethod] = useState<'A' | 'C'>(
    SIM.defaultCombo.startsWith('C') ? 'C' : 'A');
  /* 개정 적재물이 들어왔으므로 임시 다리(`'A|stop'` 꼴도 받던 줄)는 걷었다
     [2026-12-03 통합]. 조합은 `'A'`·`'C'` 둘뿐이다. */
  const comboKey = method;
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
  const deepest = useMemo(
    () => [...scenarios].sort((a, b) => b.maxDrawdown - a.maxDrawdown)[0],
    [scenarios]);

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
        <Meta label="배분" value="주간 · 사전 변동성 동일 · 버퍼 적용" />
        <Box flexGrow={1} />
        {/* 손잡이가 **하나**다 — 스톱 칸이 없어졌다(위 머리 ②). */}
        <HStack gap={1} alignItems="center" style={SEG_LIGHT}>
          <Box width={300}>
            <Segmented label="결합 방식" value={method} fill
              onChange={setMethod}
              options={[
                { value: 'A', label: METHOD_LABEL.A, title: '슬리브를 주간 사전 변동성 동일로' },
                { value: 'C', label: METHOD_LABEL.C, title: '거기에 북 전체 총위험을 목표에 맞춤' },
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
          + ` ${eokLoss(deepest.maxDrawdown)} · ${METHOD_LABEL[method]}`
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
            title="시나리오 요약"
            detail="손익과 최대낙폭은 그 경로의 값이에요 — 낙폭은 손실이라 늘 음수예요."
            titleHelp={ASSUME_HELP} />
          <Box overflow="auto" minHeight={0}>
            <Table>
              <TableHeader>
                <TableRow>
                  <Th>시나리오</Th>
                  <Th num>손익</Th>
                  <Th num>최대낙폭</Th>
                  <Th num title="버퍼를 넘어 실제로 친 주의 수">재배분 횟수</Th>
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
                    <Num tone={-1}>{eokLoss(sc.maxDrawdown)}</Num>
                    <Num>{`${sc.reallocations}회`}</Num>
                    {SIM.keys.map((k) => (
                      <Num key={k} tone={sc.bySleeve[k] ?? 0}>{eok(sc.bySleeve[k] ?? 0)}</Num>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>

          <CardHead
            title="경로 위 슬리브 DV01"
            detail="같은 위험을 지려고 슬리브마다 얹는 크기예요 — 색은 범례의 그 색이에요."
            titleHelp={ASSUME_HELP} />
          {/* ★시나리오 스위치는 **제 줄**이다. 카드 머리 오른쪽에 붙였더니 여섯
              칸이 92px 씩으로 눌려 「크레딧 와이드닝」이 두 줄로 접혔고, 그만큼
              머리가 높아져 그림이 눌렸다(실측 2026-12-03). 개수가 변수(3~8)라
              **줄 전체를 주는 쪽**이 늘어나도 덜 깨진다. */}
          <Box paddingX={2} paddingBottom={0.5} width="100%" style={SEG_LIGHT}>
            <Segmented label="배분 시나리오" value={wSc.key} fill
              onChange={setWKey}
              options={scenarios.map((s) => ({ value: s.key, label: s.label }))} />
          </Box>
          <SimDv01 sc={wSc} />
        </VStack>
      </HStack>
    </VStack>
  );
}

/** 주간 DV01 겹친면 — `dv01[key][i]` 가 `path[i]` 와 **같은 주**다. */
function SimDv01({ sc }: { sc: SimScenario }) {
  if (sc.terminalOnly) {
    return (
      <AreaNote
        /* 「<이름> 는」으로 쓰면 받침에 따라 은/는 이 갈린다 — 이름이 자료에서
           오므로 조사를 **고정 낱말 뒤로** 옮긴다(「시나리오」는 받침이 없다). */
        title={`${sc.label} 시나리오는 끝값만 있어요.`}
        detail="주간 경로가 없어서 DV01 띠를 그릴 자리가 없어요 — 그릴 수 없는 것을 0 으로 깔면 「그 주에 아무것도 안 들었다」가 되는데 그건 다른 말이에요." />
    );
  }
  return (
    /* `?? {}`·`?? null` 은 **통합 전**의 보호대다 — 지금 `src/data` 에 서 있는
       JSON 은 아직 옛 모양이라 두 칸이 없다. 타입은 둘을 필수로 적고(동결된
       스키마), 적재물이 갈아 끼워지면 이 두 `??` 는 죽은 가지가 된다. 없는 칸을
       만나면 `Dv01Area` 가 한 줄의 말로 서고 화면이 안 터진다. */
    <Dv01Area
      keys={SIM.keys}
      dv01={sc.dv01 ?? {}}
      weights={sc.weights}
      riskScale={sc.riskScale ?? null}
      labelAt={(i) => {
        const p = sc.path[i];
        return p
          ? `${p.week}주 · ${p.date} · IRS 10Y ${p.irs10y.toFixed(2)}%`
            + ` · ${p.trigger ?? '재배분·방아쇠 없음'}`
          : `${i + 1}번째 주`;
      }}
      axisLeft={`오늘 ${SIM.start}`}
      axisRight={SIM.horizon.end}
      /* ★축 밑 한 줄이 **돌아왔다** [2026-12-03 통합 · 실측으로 확인].
         한때 뺐던 까닭은 그 문장이 거짓이었기 때문이다 — 배분기가 시뮬 경로
         자신의 손익에서 σ 를 재는 바람에 위험 몫이 momentum 0.998 까지 쏠렸다.
         σ 를 시작일 기준 과거 60영업일로 **얼린** 뒤 다시 구운 적재물에서
         624칸(조합 둘 × 시나리오 넷 × 26주 × 슬리브 셋) **전부** 1/3 이고
         최악 편차가 3.33e-07(6자리 저장 반올림)이다. 이제 참이라 적는다. */
      note={AXIS_NOTE_SIM}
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
              {tick(g)}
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
