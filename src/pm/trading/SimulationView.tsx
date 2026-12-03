'use client';

/* Portfolio Trading / **시뮬레이션** 모드 [2026-12-03 — 적재물 교체].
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
 *  전부 배열에서 온다. 종전 판은 `'base'`·`'crisis'` 를 열한 자리에서 집었고,
 *  시나리오가 셋이 되는 날 그 화면은 조용히 빈 카드가 됐을 것이다.
 *
 * ## 경로가 없는 시나리오
 *
 * `terminalOnly` 가 서면 끝값만 있고 주간 경로가 없다. 그때 비중 띠는 **깨진
 * 그림이 아니라 한 줄의 말**로 선다 — 없는 수를 그린 그림이 제일 나쁜 실패다.
 *
 * ## 손잡이 셋이 아니라 둘이다
 *
 * **기간 손잡이가 없다** [지시] — 엔진의 기간이 하나다. 종전 판은 3·6·12개월을
 * 세워 뒀는데, 그건 굽는 쪽이 세 벌을 구웠기 때문이고 지금은 한 벌이다. 죽은
 * 손잡이를 안 둔다.
 */

import { useMemo, useState } from 'react';

import { Box, HStack, VStack } from '@coinbase/cds-web/layout';
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@coinbase/cds-web/tables';
import { Text } from '@coinbase/cds-web/typography';

import { DENSE_ROW_H } from '@/table/rowHeight';
import { Segmented } from '@/ui/ControlCard';
import { useFillHeight } from '@/ui/useFillHeight';

import { SIM } from './data';
import {
  CalmarCell, CardHead, Headline, METHOD_LABEL, Meta, Num, SEG_LIGHT, Th,
  eok, eokAbs, eokLoss,
} from './fmt';
import type { SimScenario } from './types';

const ROW = { height: DENSE_ROW_H } as const;

const KEY_LABEL: Record<string, string> = { rv: 'RV', mr: 'MR', momentum: 'Momentum' };

/** 슬리브 띠의 **중립 회색 셋** [지시: 「three Rateslab neutral grays, darkest =
 *  Momentum」].
 *
 *  ★방향색(`--sr-up`/`--sr-down`)은 여기서 쓰면 안 된다 — 이 그림의 색은
 *   **누구인가**를 뜻하지 좋고 나쁨이 아니다. 기준색(`--sr-ref-*`)도 안 쓴다:
 *   그 넷은 「기준금리·CD·선물·롤」이라는 **다른 뜻**이 붙은 색이고, 여기 셋은
 *   한 가지(위험 몫)의 세 조각이라 같은 색의 농도 셋이 맞다. */
const SLEEVE_INK: Record<string, string> = {
  momentum: 'color-mix(in srgb, var(--color-fg) 55%, var(--sr-card))',
  mr: 'color-mix(in srgb, var(--color-fg) 32%, var(--sr-card))',
  rv: 'color-mix(in srgb, var(--color-fg) 14%, var(--sr-card))',
};
/** 키가 셋이 아닐 때의 사다리 — 자료가 키를 더 주면 농도로 이어 간다. */
const INK_LADDER = [14, 32, 55, 44, 24, 64, 36, 20];

const inkFor = (key: string, i: number) =>
  SLEEVE_INK[key]
  ?? `color-mix(in srgb, var(--color-fg) ${INK_LADDER[i % INK_LADDER.length]}%, var(--sr-card))`;

/** 결합 북의 막대 — 짙은 중립. 슬리브는 회색(지시). */
const BOOK_INK = 'color-mix(in srgb, var(--color-fg) 62%, var(--sr-card))';
const PART_INK = 'color-mix(in srgb, var(--color-fgMuted) 34%, var(--sr-card))';

/** 눈금 글자 — 억. 음수만 부호를 받는다. */
const tick = (v: number) => (v < 0 ? eokLoss(v) : eokAbs(v));

/** 이름 열·값 열의 폭. 최장 글자(「Momentum」·「−1.65억」)를 담는 실측값이다. */
const NAME_W = 92;
const VAL_W = 80;

export function SimulationView() {
  const [combo, setCombo] = useState(SIM.defaultCombo);
  const [method, stopKey] = combo.split('|') as ['A' | 'C', 'stop' | 'nostop'];
  /* `?? []` 가 렌더마다 **새 배열**이라 아래 `useMemo` 들이 매번 다시 돌았다
     (eslint `react-hooks/exhaustive-deps` 가 잡았다). 고르기 하나에 여섯
     시나리오의 축을 다시 접는 것은 공짜가 아니다. */
  const scenarios = useMemo(() => SIM.combos[combo]?.scenarios ?? [], [combo]);
  const [wKey, setWKey] = useState<string | null>(null);

  /** 비중 패널이 보는 시나리오 — **배열의 첫째가 기본**이다(이름을 안 박는다). */
  const wSc = scenarios.find((s) => s.key === wKey) ?? scenarios[0];

  /** 가로 눈금 — **모든 시나리오·모든 줄이 한 축**이다. 축이 줄마다 다르면
   *  막대 길이를 눈으로 못 견준다. */
  const span = useMemo(() => {
    let lo = 0, hi = 0;
    for (const sc of scenarios) {
      for (const v of [sc.total, ...Object.values(sc.bySleeve)]) {
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
    }
    return { lo, hi, w: hi - lo || 1 };
  }, [scenarios]);

  const x = (v: number) => ((v - span.lo) / span.w) * 100;

  /** 격자 — 끝값 둘 + 사이 셋. 0 은 따로 그린다(짙게). */
  const grid = useMemo(() => {
    const n = 4;
    return Array.from({ length: n + 1 }, (_, i) => span.lo + (span.w * i) / n);
  }, [span]);

  const [areaRef, areaH] = useFillHeight(140);

  const extremes = useMemo(() => {
    if (scenarios.length === 0) return null;
    const byTotal = [...scenarios].sort((a, b) => b.total - a.total);
    const deepest = [...scenarios].sort((a, b) => b.maxDrawdown - a.maxDrawdown)[0];
    return {
      best: byTotal[0], worst: byTotal[byTotal.length - 1], deepest,
      stops: scenarios.filter((s) => s.stopDate !== null).length,
    };
  }, [scenarios]);

  if (scenarios.length === 0 || !extremes || !wSc) {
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
        <HStack gap={1} alignItems="center" style={SEG_LIGHT}>
          <Box width={300}>
            <Segmented label="결합 방식" value={method} fill
              onChange={(v) => setCombo(`${v}|${stopKey}`)}
              options={[
                { value: 'A', label: METHOD_LABEL.A, title: '슬리브를 주간 사전 변동성 동일로' },
                { value: 'C', label: METHOD_LABEL.C, title: '거기에 북 전체 총위험을 목표에 맞춤' },
              ]} />
          </Box>
          <Box width={132}>
            <Segmented label="드로다운 스톱" value={stopKey} fill
              onChange={(v) => setCombo(`${method}|${v}`)}
              options={[
                { value: 'nostop', label: '끔', title: '낙폭에 반응하지 않아요' },
                { value: 'stop', label: '켬', title: '고점 대비 낙폭이 연환산 변동성의 1.5배를 넘으면 총위험을 절반으로' },
              ]} />
          </Box>
        </HStack>
      </HStack>

      <Headline
        label="시나리오마다 경로 하나를 돌리면"
        statement={
          `${extremes.best.label} ${eok(extremes.best.total)}`
          + ` · ${extremes.worst.label} ${eok(extremes.worst.total)}`
        }
        detail={
          `가장 깊은 낙폭은 ${extremes.deepest.label} ${eokLoss(extremes.deepest.maxDrawdown)}`
          + ` · 스톱이 걸린 시나리오 ${extremes.stops}개 / ${scenarios.length}개`
          + ` · ${METHOD_LABEL[method]} · 스톱 ${stopKey === 'stop' ? '켬' : '끔'}`
        } />

      <HStack gap={1} width="100%" minWidth={0} minHeight={0} flexGrow={1}
        alignItems="stretch">
        {/* ── 왼쪽 — 시나리오별 손익 ─────────────────────────────────────── */}
        <VStack className="sr-card" width={992} flexShrink={0} minHeight={0}>
          <CardHead
            title="시나리오별 손익"
            detail="짙은 막대가 결합 북, 아래 회색 셋이 슬리브예요 — 모든 줄이 한 가로축을 써요."
            titleHelp={SIM.assumptions.join('\n')} />

          {/* 가로축 글자 — 트랙과 **같은 칸 배치**라 눈금이 막대와 맞는다. */}
          <HStack gap={1} paddingX={2} width="100%" alignItems="center">
            <Box width={NAME_W} flexShrink={0} />
            {/* ★눈금 글자는 **격자선 자리에** 놓는다. `space-between` 으로 두면
                글자 폭이 제각각이라 가운데 셋의 중심이 제 선에서 최대 15px 쯤
                밀린다(실측) — 눈금이 가리키는 곳이 아닌 데 서면 눈금이 아니다.
                양 끝만 안으로 당겨 카드 밖으로 안 나가게 한다. */}
            <Box flexGrow={1} minWidth={0} className="sr-plot" height={16}>
              {grid.map((g, i) => (
                <span key={i} style={{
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
                <Text font="label1" as="h4">{sc.label}</Text>
                <Text font="legal" as="p" color="fgMuted">{sc.shock}</Text>
                {[{ k: '__book', v: sc.total, book: true },
                  ...SIM.keys.map((k) => ({ k, v: sc.bySleeve[k] ?? 0, book: false }))]
                  .map((row) => (
                    <HStack key={row.k} gap={1} width="100%" alignItems="center">
                      <Box width={NAME_W} flexShrink={0}>
                        <Text font={row.book ? 'label2' : 'legal'} as="span"
                          color={row.book ? undefined : 'fgMuted'} noWrap>
                          {row.k === '__book' ? '결합 북' : (KEY_LABEL[row.k] ?? row.k)}
                        </Text>
                      </Box>
                      <Box flexGrow={1} minWidth={0} height={row.book ? 16 : 12}
                        className="sr-fb-track"
                        title={`${sc.label} · ${row.k === '__book' ? '결합 북' : (KEY_LABEL[row.k] ?? row.k)} ${eok(row.v)}`}>
                        {/* 격자 — 끝값 둘과 사이 셋. 0 만 짙다. */}
                        {grid.map((g, i) => (
                          <div key={i} style={{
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
                          background: row.book ? BOOK_INK : PART_INK,
                        }} />
                      </Box>
                      <Box width={VAL_W} flexShrink={0} justifyContent="flex-end">
                        <Text font={row.book ? 'label2' : 'legal'} as="span"
                          tabularNumbers noWrap>{eok(row.v)}</Text>
                      </Box>
                    </HStack>
                  ))}
              </VStack>
            ))}
          </VStack>
        </VStack>

        {/* ── 오른쪽 — 표 + 배분 경로 ────────────────────────────────────── */}
        <VStack className="sr-card" flexGrow={1} minWidth={0} minHeight={0}>
          <CardHead
            title="시나리오 요약"
            detail="손익과 최대낙폭은 그 경로의 값이에요 — 낙폭은 손실이라 늘 음수예요."
            titleHelp={SIM.assumptions.join('\n')} />
          <Box overflow="auto" minHeight={0}>
            <Table>
              <TableHeader>
                <TableRow>
                  <Th>시나리오</Th>
                  <Th num>손익</Th>
                  <Th num>최대낙폭</Th>
                  <Th num title="Calmar = 기간 손익 ÷ |최대낙폭|">Calmar</Th>
                  <Th num title="버퍼를 넘어 실제로 친 주의 수">재배분 횟수</Th>
                  <Th num>스톱 발동</Th>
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
                    <CalmarCell v={sc.calmar} />
                    <Num>{`${sc.reallocations}회`}</Num>
                    <Num>{sc.stopDate ?? '미발동'}</Num>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>

          <CardHead
            title="경로 위 슬리브 배분"
            detail={`위험 비중이에요 — 주마다 셋이 100% 로 더해져요. 짙은 쪽이 ${KEY_LABEL.momentum} 이에요.`} />
          {/* ★시나리오 스위치는 **제 줄**이다. 카드 머리 오른쪽에 붙였더니 여섯
              칸이 92px 씩으로 눌려 「크레딧 와이드닝」이 두 줄로 접혔고, 그만큼
              머리가 높아져 그림이 눌렸다(실측 2026-12-03). 개수가 변수(3~8)라
              **줄 전체를 주는 쪽**이 늘어나도 덜 깨진다. */}
          <Box paddingX={2} paddingBottom={0.5} width="100%" style={SEG_LIGHT}>
            <Segmented label="배분 시나리오" value={wSc.key} fill
              onChange={setWKey}
              options={scenarios.map((s) => ({ value: s.key, label: s.label }))} />
          </Box>
          <WeightArea sc={wSc} h={areaH} boxRef={areaRef} />
        </VStack>
      </HStack>
    </VStack>
  );
}

/** 주간 위험 비중 띠.
 *
 * `weights[key][i]` 는 `path[i]` 와 **같은 주**다 — 주마다 하나씩 들어온다.
 * 길이가 어긋나면 짧은 쪽까지만 그린다(지어내지 않는다).
 */
function WeightArea({ sc, h, boxRef }: {
  sc: SimScenario;
  h: number;
  boxRef: (node: HTMLElement | null) => void;
}) {
  const weeks = useMemo(() => {
    if (sc.terminalOnly) return [];
    const lens = SIM.keys.map((k) => sc.weights[k]?.length ?? 0);
    const n = Math.min(sc.path.length, ...lens);
    return Array.from({ length: Math.max(0, n) }, (_, i) => {
      let acc = 0;
      const segs = SIM.keys.map((k, j) => {
        const v = sc.weights[k]![i]!;
        const from = acc;
        acc += v;
        return { key: k, from, to: acc, v, ink: inkFor(k, j) };
      });
      return { ...sc.path[i]!, segs };
    });
  }, [sc]);

  if (weeks.length === 0) {
    /* 경로가 없다 — **한 줄의 말**로 선다(깨진 그림 대신). */
    return (
      <VStack gap={0.25} paddingX={2} paddingBottom={1.5} width="100%"
        minHeight={0} flexGrow={1} justifyContent="center">
        {/* 「<이름> 는」으로 쓰면 받침에 따라 은/는 이 갈린다 — 이름이 자료에서
            오므로 조사를 **고정 낱말 뒤로** 옮긴다(「시나리오」는 받침이 없다). */}
        <Text font="label2" as="p">{`${sc.label} 시나리오는 끝값만 있어요.`}</Text>
        <Text font="legal" as="p" color="fgMuted">
          주간 경로가 없어서 비중 띠를 그릴 자리가 없어요 — 그릴 수 없는 것을 0 으로
          깔면 「그 주에 아무것도 안 들었다」가 되는데 그건 다른 말이에요.
        </Text>
      </VStack>
    );
  }

  return (
    <VStack gap={0.5} paddingX={2} paddingBottom={1.5} width="100%"
      minWidth={0} minHeight={0} flexGrow={1}>
      <HStack gap={0.5} width="100%" minWidth={0} minHeight={0} flexGrow={1}
        alignItems="stretch">
        {/* 세로축 — 0~100%. 축 이름은 그림 **밖**이다(겹침 금지). */}
        <VStack width={56} flexShrink={0} justifyContent="space-between">
          <Text font="legal" as="span" color="fgMuted" noWrap>100%</Text>
          <Text font="legal" as="span" color="fgMuted" noWrap>위험 비중</Text>
          <Text font="legal" as="span" color="fgMuted" noWrap>0%</Text>
        </VStack>
        <Box ref={boxRef} className="sr-fb-area" width="100%" minWidth={0}
          minHeight={80} flexGrow={1} height={h}>
          {weeks.map((w, i) => (
            <div key={w.week} className="sr-fb-col"
              style={{ left: `${(i / weeks.length) * 100}%`,
                       width: `${100 / weeks.length}%` }}
              title={`${w.week}주 · ${w.date} · IRS 10Y ${w.irs10y.toFixed(2)}%\n`
                + w.segs.map((s) => `${KEY_LABEL[s.key] ?? s.key} ${(s.v * 100).toFixed(0)}%`)
                  .join(' · ')
                + `\n${w.trigger ?? '재배분·방아쇠 없음'}`}>
              {w.segs.map((s) => (
                <div key={s.key} className="sr-fb-seg" style={{
                  bottom: `${s.from * 100}%`,
                  height: `${(s.to - s.from) * 100}%`,
                  background: s.ink,
                }} />
              ))}
            </div>
          ))}
        </Box>
      </HStack>
      {/* 가로축 — 오늘에서 기간 끝까지. 왼쪽 빈 상자가 세로축 열(56)을 비낀다. */}
      <HStack gap={0.5} width="100%" minWidth={0}>
        <Box width={56} flexShrink={0} />
        <HStack width="100%" minWidth={0} flexGrow={1} justifyContent="space-between">
          <Text font="legal" as="span" color="fgMuted" noWrap>{`오늘 ${SIM.start}`}</Text>
          <Text font="legal" as="span" color="fgMuted" noWrap>{SIM.horizon.end}</Text>
        </HStack>
      </HStack>
      <HStack gap={1.5} flexWrap="wrap">
        {SIM.keys.map((k, j) => (
          <HStack key={k} gap={0.5} alignItems="center">
            <Box width={10} height={10} borderRadius={100}
              style={{ background: inkFor(k, j) }} />
            <Text font="legal" as="span" color="fgMuted" noWrap>
              {KEY_LABEL[k] ?? k}
            </Text>
          </HStack>
        ))}
        <Box flexGrow={1} />
        <Text font="legal" as="span" color="fgMuted" noWrap>
          {`재배분 ${sc.reallocations}회 · 버퍼로 건너뛴 주 ${sc.bufferSkipped}`
            + ` · 스톱 ${sc.stopDate ?? '미발동'}`}
        </Text>
      </HStack>
    </VStack>
  );
}
