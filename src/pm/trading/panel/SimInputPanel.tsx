'use client';

/* Portfolio Trading / 시뮬레이션 모드의 **입력 패널** (B 패널) — 2026-12-03.
 *
 * ★★★이 파일은 `src/sim/SimulationPage.tsx` 의 설정 카드 열을 **의도적으로
 *  복제한 것**이다. 2026-12-03 발표를 위해서다: 그 파일의 `Card`·`Collapsible`
 *  과 일곱 섹션 몸통이 전부 **인라인**이라 섹션 단위로 임포트할 수가 없고
 *  (`src/sim/**` 은 이 작업에서 동결), 발표 전에 저쪽을 쪼개는 것은 시뮬 탭의
 *  수를 움직일 위험이 있었다. **발표가 끝나면 중복을 걷어야 한다** — 쪼갤 것은
 *  `SimulationPage` 의 `Card`·`Collapsible`·섹션 일곱이고, 그러면 이 파일은
 *  입력 상태와 「실행」 배관만 남는다. 코디네이터가 릴리스 문서의 「발표 뒤
 *  정리」에 이 줄을 적는다.
 *
 * 임포트할 수 있는 것은 임포트했다 [캐논 규칙 1]: 상태 모형과 규칙 전부가
 * `@/sim/scenario` 에서 오고(`DEFAULT_SCENARIO`·`SIM_CASES`·`ANCHOR_TENORS`·
 * `waypointGrid`·`shownWaypointBp`·`pruneWaypoints`·`waypointClampMax`·
 * `anchorError`·`toWireBp`), 컨트롤은 `@/ui/ControlCard` 의 `Field`·`NumField`·
 * `Segmented` 와 `@/ui/IsoDateField` 다. 복제한 것은 **카드 껍데기와 섹션의
 * 배치**뿐이다.
 *
 * ## 시뮬 탭과 **다른 것 둘**
 *
 * ① 「포지션」 섹션이 **「결합 방식」**(A Composite · C 변동성 타이밍)으로 바뀐다 —
 *    이 면의 북은 사람이 고르는 것이 아니라 세 슬리브의 결합이다.
 * ② **「경유점 (구간별 램프)」 섹션이 새로 있다** [OWNER 2026-12-03]. 까닭은
 *    「한 줄 램프는 추세 추종에 구성상 유리하고 평균회귀에 불리하다」이고,
 *    시뮬 탭의 경유지 격자로는 오너가 말한 경로(+60bp by D+60, 다시 +20bp by
 *    D+121)를 **못 만든다** — 그 격자는 30일의 배수만 손댈 수 있다. 여기서는
 *    날을 직접 적는다. 구간 안의 모양은 **엔진의 `_factor` 분기**(점 사이 달력일
 *    선형)가 정한다 — 새 보간을 만들지 않았다.
 *
 * ## 프리셋은 즉시, 고친 입력은 「실행」
 *
 * 케이스 넷은 구워져 있다(`src/data/portfolio-sim.json`) — 그 넷을 그대로 고른
 * 상태에서는 네트워크가 없다. 입력을 하나라도 고치면 「시뮬레이션 실행」이
 * 켜지고, 그때 `POST /api/pf-sim/run` 이 그 경로를 돈다(새 경로 하나에 실측
 * 31~53초). 결과는 입력 **전부**의 해시로 캐시되므로 같은 입력을 다시 누르면
 * 즉시다.
 */

import { useCallback, useMemo, useState } from 'react';

import { Button } from '@coinbase/cds-web/buttons';
import { Collapsible as CdsCollapsible } from '@coinbase/cds-web/collapsible';
import { Box, HStack, VStack } from '@coinbase/cds-web/layout';
import { Pressable } from '@coinbase/cds-web/system';
import { Text } from '@coinbase/cds-web/typography';

import { CardHelp } from '@/ui/CardHelp';
import { runErrorMessage } from '@/lib/api';
import {
  ANCHOR_TENORS,
  anchorError,
  activeCase,
  DEFAULT_SCENARIO,
  newEvent,
  pruneWaypoints,
  shownWaypointBp,
  SIM_CASES,
  toWireBp,
  WAYPOINT_STEP_BP,
  waypointClampMax,
  waypointGrid,
  type RateEvent,
  type Scenario,
  type ScenarioCase,
} from '@/sim/scenario';
import { CONTROL_H } from '@/ui/controlHeight';
import { Field, NumField, Segmented } from '@/ui/ControlCard';
import { IsoDateField } from '@/ui/IsoDateField';

import { CardHead, SEG_LIGHT } from '../fmt';
import { SIM } from '../data';
import type { SimScenario } from '../types';
import { fetchProgress, runPanel, type PanelInputs } from './api';

/** 한 시나리오에 이벤트 여섯 — 시뮬 탭의 그 상수. */
const MAX_EVENTS = 6;
/** 경유점 여섯. 이보다 많으면 그건 경로 설계가 아니라 커브다. */
const MAX_VIAS = 6;

/** 설정 카드 한 장 — `SimulationPage` 의 그것(복제, 위 머리의 그 까닭).
 *
 *  ★`helpId` 를 받으면 머리 **오른끝**에 도움 단추가 선다 — 다른 모든 카드와
 *   같은 부품·같은 자리다(`ui/CardHelp`). 이 파일이 `sim/SimulationPage` 의
 *   복제라, 제목이 같은 카드는 **같은 설명을 다시 쓰지 않고 그대로 쓴다**. */
function Card({ title, aside, helpId, children }: {
  title: string;
  aside?: React.ReactNode;
  helpId?: string;
  children: React.ReactNode;
}) {
  return (
    <VStack className="sr-simcard" gap={1} width="100%">
      <HStack alignItems="baseline" gap={1} width="100%">
        <Text as="span" font="label1" noWrap>{title}</Text>
        {aside ? <Box style={{ marginInlineStart: 'auto' }}>{aside}</Box> : null}
        {helpId ? (
          <Box style={aside ? undefined : { marginInlineStart: 'auto' }}>
            <CardHelp id={helpId} title={title} />
          </Box>
        ) : null}
      </HStack>
      {children}
    </VStack>
  );
}

/** 접히는 카드. **요약은 접힌 채로도 무엇이 설정돼 있는지 말한다** [v1] —
 *  펼쳐야만 알 수 있으면 설정된 값이 조용히 잊힌다. (복제) */
function Collapsible({ title, summary, helpId, children }: {
  title: string;
  summary: string;
  helpId?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <VStack className="sr-simcard" gap={open ? 1 : 0} width="100%">
      {/* ★도움 단추는 `Pressable` **바깥**이다 — 안에 두면 button 안의 button
          이고(불법 중첩), 도움을 누를 때 카드가 같이 접힌다.
          `sim/SimulationPage.tsx` 가 같은 까닭으로 같은 모양을 쓴다. */}
      <HStack alignItems="baseline" gap={1} width="100%">
      <Pressable
        as="button"
        className="sr-simcard-head"
        noScaleOnPress
        accessibilityLabel={`${title} — ${summary}`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        style={{ flexGrow: 1, minWidth: 0 }}
      >
        <HStack alignItems="baseline" gap={1} width="100%">
          <Text as="span" font="label1" noWrap>{title}</Text>
          <HStack gap={0.5} alignItems="baseline" style={{ marginInlineStart: 'auto' }}>
            <Text as="span" font="legal" color="fgMuted" noWrap>{summary}</Text>
            <span aria-hidden className="sr-simcard-chev" data-open={open || undefined}>
              ⌄
            </span>
          </HStack>
        </HStack>
      </Pressable>
        {helpId ? <CardHelp id={helpId} title={title} /> : null}
      </HStack>
      <CdsCollapsible collapsed={!open}>
        <VStack gap={1} width="100%" paddingTop={open ? 1 : 0}>{children}</VStack>
      </CdsCollapsible>
    </VStack>
  );
}

/** 달력 일수를 더한 ISO 날짜 — 마감일 표시용(복제). 영업일 환산은 엔진이 한다. */
function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 경유점 하나 — 날은 **달력일**이고 bp 는 **앵커 기둥**의 누적 변동이다. */
type Via = { key: string; day: number; bp: number };
let viaSeq = 0;
const newVia = (day: number, bp: number): Via => ({ key: `v${(viaSeq += 1)}`, day, bp });

/** 지금 입력이 **구워진 프리셋 그대로**인가. 그렇다면 네트워크가 없다. */
function isPristinePreset(sc: Scenario, vias: Via[]): boolean {
  const c = activeCase(sc);
  const seed = { base: 30, bull: -50, bear: 100, crisis: 250 }[sc.activeCase];
  return (
    sc.days === DEFAULT_SCENARIO.days &&
    sc.shape === DEFAULT_SCENARIO.shape &&
    sc.anchorTenor === DEFAULT_SCENARIO.anchorTenor &&
    c.shockBp === seed &&
    c.spread1y === 0 &&
    c.spread10y === 0 &&
    c.events.length === 0 &&
    Object.keys(c.waypoints).length === 0 &&
    vias.length === 0
  );
}

/** 패널 상태 → 백엔드가 받는 입력. **경유점이 격자를 덮는다**(아래 그 각주). */
function toInputs(sc: Scenario, vias: Via[], combo: string): PanelInputs {
  const c = activeCase(sc);
  const grid = vias.length
    ? vias.map((v) => ({ day: v.day, bp: v.bp }))
    : waypointGrid(sc.days)
        .filter((d) => typeof c.waypoints[d] === 'number')
        .map((d) => ({ day: d, bp: c.waypoints[d] }));
  return {
    days: sc.days,
    case: sc.activeCase,
    anchorTenor: sc.anchorTenor,
    shockBp: c.shockBp,
    spread1yBp: c.spread1y,
    spread10yBp: c.spread10y,
    shape: sc.shape,
    waypoints: grid,
    events: c.events
      .filter((e) => e.date)
      .map((e) => ({ date: e.date, shiftBp: e.shiftBp, cdSpreadBp: e.cdSpreadBp })),
    method: methodOf(combo),
    stop: stopOf(combo),
  };
}

/* 조합 열쇠는 **두 손잡이의 곱**이다 — `방식|스톱`(`SimulationView` 의 그 줄).
   패널은 방식 칸만 고르고 스톱은 **부모가 쥔 것을 읽는다** — 같은 것을 정하는
   손잡이를 둘 두지 않는다(그 대신 결합 방식 카드가 지금 값을 글자로 적는다). */
const methodOf = (k: string): 'A' | 'C' => (k.startsWith('C') ? 'C' : 'A');
const stopOf = (k: string): 'stop' | 'nostop' =>
  (k.endsWith('nostop') ? 'nostop' : 'stop');
/* `STOP_WORD` 는 **지웠다** [통합 2026-12-03] — 스톱이 늘 켜져 있어 고를 값이
   없으므로 「켬/끔」을 글자로 고를 일이 없다. `stopOf` 는 남긴다: 옛 모양의
   조합 열쇠(`A|stop`)가 들어와도 패널이 안 깨지게 읽어 주는 자리다. */

/**
 * B 패널. `SimulationView` 의 왼쪽 카드(`ScenarioBars`) 자리에 **그대로** 선다 —
 * 프롭이 그 부품과 같은 둘(`scenarios`·`help`)이고, 나머지 셋은 선택이다.
 */
export function SimInputPanel({
  help,
  combo: comboProp,
  onScenarios,
  caseId,
}: {
  /** 지금 조합의 **구워진** 시나리오 넷 — 프리셋 줄을 즉시 세우는 자리. */
  /** 가정문 툴팁(`ASSUME_HELP`). */
  help: string;
  /** 부모가 쥔 조합 열쇠(`A|stop`). 안 주면 적재물의 기본 조합으로 선다. */
  combo?: string;
  /** 주면 결합 방식 칸이 **부모 상태를 움직인다**(오른쪽 면과 한 몸이 된다).
   *  안 주면 패널이 자기 덮어쓰기로 든다. */
  /** 주면 오른쪽 면(표·DV01)이 이 패널의 결과를 따라온다. 안 주면 패널 안에서만 선다. */
  onScenarios?: (s: readonly SimScenario[] | null) => void;
  /** ★시나리오 고르기는 **페이지가 쥔다** [OWNER 2026-12-03]. 패널이 제 칸을
   *  또 만들면 같은 것을 정하는 손잡이가 한 화면에 둘이 된다 — 실측으로 그랬다
   *  (`role="tablist"` 둘, 둘 다 Base|Bull|Bear|Crisis). 고르는 자리는 그림 옆
   *  하나이고, 패널은 그 값을 **받아서** 돌린다. */
  caseId?: string;
}) {
  const asOf = SIM.start;
  const [scenarioState, setScenario] = useState<Scenario>(DEFAULT_SCENARIO);
  const [vias, setVias] = useState<Via[]>([]);
  const combo = comboProp ?? SIM.defaultCombo;
  /* ★`method`/`setMethod` 는 **없다** [OWNER 2026-12-03 밤]: 이 면에서 C 는 A 의
     상수배라 결합 방식 칸을 걷었다. `stopOf` 만 남는다 — 옛 모양의 조합 열쇠
     (`A|stop`)가 들어와도 패널이 안 깨지게 읽어 주는 자리다. */

  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<{ sc: SimScenario; wallMs: number; hash: string }>();
  /** 진행 표기 — **서버가 말하는 단계 글자**와 경과 초. 비율은 안 적는다. */
  const [prog, setProg] = useState<{ label: string | null; secs: number }>();

  /* 부모가 고른 케이스를 **따라간다** — 패널이 제 상태로 또 쥐면 둘이 어긋난다.
     `useMemo` 로 감싸는 까닭: 렌더마다 새 객체를 만들면 아래 입력 해시
     `useMemo` 가 매번 다시 돌고, 그러면 「고친 것이 없는데 실행하라」가 뜬다. */
  const scenario = useMemo(
    () => (caseId && caseId !== scenarioState.activeCase
      ? { ...scenarioState, activeCase: caseId as typeof scenarioState.activeCase }
      : scenarioState),
    [caseId, scenarioState]);
  const cur = activeCase(scenario);
  const patchCase = (next: Partial<ScenarioCase>) =>
    setScenario({
      ...scenario,
      cases: { ...scenario.cases, [scenario.activeCase]: { ...cur, ...next } },
    });
  /* 기간을 바꾸면 경유지 격자가 바뀐다 — 새 격자에 없는 편집은 **버린다**(v1).
     네 케이스 전부를 정리한다: 셋은 케이스 전환기 뒤에 숨어 있다. */
  const setDays = (days: number) =>
    setScenario({
      ...scenario,
      days,
      cases: Object.fromEntries(
        SIM_CASES.map((c) => [
          c.id,
          { ...scenario.cases[c.id], waypoints: pruneWaypoints(scenario.cases[c.id].waypoints, days) },
        ]),
      ) as Scenario['cases'],
    });
  const patchEvent = (key: string, next: Partial<RateEvent>) =>
    patchCase({ events: cur.events.map((e) => (e.key === key ? { ...e, ...next } : e)) });

  const grid = waypointGrid(scenario.days);
  const touched = grid.filter((d) => typeof cur.waypoints[d] === 'number').length;
  const pristine = isPristinePreset(scenario, vias);
  const inputs = useMemo(() => toInputs(scenario, vias, combo), [scenario, vias, combo]);
  const bad = anchorError(cur, scenario.anchorTenor);

  /** 구워진 프리셋 줄 — 지금 고른 케이스. */

  const run = useCallback(async () => {
    setRunning(true);
    setError(undefined);
    setProg({ label: null, secs: 0 });
    /* 1초마다 **서버에** 묻는다. 면이 단계를 지어내지 않는 것이 요점이다 —
       단계 길이가 입력에 따라 몇 배로 달라져서(다리가 캐시에 있으면 그 단계가
       0초다) 면이 추측하면 그게 거짓말이 된다. 실패하면 경과만 센다. */
    const started = Date.now();
    const timer = window.setInterval(() => {
      void fetchProgress().then((p) => {
        setProg({
          label: p && !p.done ? p.label : null,
          secs: Math.round((p && !p.done ? p.elapsedMs : Date.now() - started) / 1000),
        });
      });
    }, 1000);
    try {
      const got = await runPanel(inputs);
      setResult({ sc: got.scenario, wallMs: got.wallMs, hash: got.hash });
      onScenarios?.([got.scenario]);
    } catch (e) {
      setError(runErrorMessage(e));
      /* 터진 런은 **지난 결과를 치운다** — 안 치우면 화면의 수가 지금 입력의
         답인 줄 읽힌다(이 리포의 공란 정책). */
      setResult(undefined);
      onScenarios?.(null);
    } finally {
      window.clearInterval(timer);
      setProg(undefined);
      setRunning(false);
    }
  }, [inputs, onScenarios]);

  return (
    <VStack className="sr-card" width={992} flexShrink={0} minHeight={0}>
      <CardHead
        title="시뮬레이션 입력"
        detail="프리셋 넷은 생성돼 있어서 바로 보여요. 입력을 고치면 그 경로를 그때 실행해요."
        helpId="ptsim.input"
        helpExtra={[help]} />

      {/* ★간격이 1 이다(다른 카드는 1.5) — 1920×911 에서 **창이 안 구르는** 것이
          이 면의 계약이고, 1.5 에서는 패널 안쪽이 84px 넘쳤다(실측 2026-12-03).
          넘친 만큼은 각주를 한 줄로 줄여 함께 걷었다(카드당 각주 한 줄 규칙). */}
      <VStack gap={1} paddingX={2} paddingBottom={1} paddingTop={0.5}
        width="100%" minWidth={0} minHeight={0} flexGrow={1}>
        {/* ★구르는 것은 **입력 구역**뿐이다. 접힌 카드를 펴면 입력이 길어지는데,
            그때 바깥이 구르면 실행 단추와 결과 표가 화면 밖으로 밀려난다 —
            방금 돌린 수가 안 보이는 결과 표는 결과 표가 아니다(실측 2026-12-03:
            경유점을 펴고 돌렸더니 표가 152px 밖에 있었다). */}
        <HStack gap={2} width="100%" minWidth={0} minHeight={0} flexGrow={1}
          overflow="auto" alignItems="flex-start">
          {/* ── 왼쪽 열 ─────────────────────────────────────────────────── */}
          <VStack gap={1} flexGrow={1} flexBasis={0} minWidth={0}>
            <Card title="기간" helpId="sim.period"
              aside={<Text as="span" font="legal" color="fgMuted">D+{scenario.days}</Text>}>
              <HStack gap={1.5} alignItems="flex-end" flexWrap="wrap">
                {/* 시작일은 **고르는 것이 아니다** — 자료가 있는 마지막 날이다.
                    컨트롤이 아닌 **값**도 같은 32px 상자에 담는다(얼라인 1). */}
                <Field label="시작일">
                  <VStack height={CONTROL_H} justifyContent="center">
                    <Text as="span" font="legal" tabularNumbers noWrap>{asOf}</Text>
                  </VStack>
                </Field>
                <Field label="기간 (일)">
                  <NumField label="기간(일)" width={90} min={1}
                    value={scenario.days} onCommit={setDays} />
                </Field>
                <Field label="마감일">
                  <VStack height={CONTROL_H} justifyContent="center">
                    <Text as="span" font="legal" tabularNumbers noWrap>
                      {addDays(asOf, scenario.days)}
                    </Text>
                  </VStack>
                </Field>
              </HStack>
              <Text as="span" font="legal" color="fgMuted" noWrap>
                세 신호를 이 경로에 재워요 · 날은 달력일이에요
              </Text>
            </Card>

            {/* ── 「포지션」 자리 — 이 면의 북은 **결합**이다 ─────────────── */}
            {/* ★「결합 방식」 칸은 **없다** [OWNER 2026-12-03 밤]. 이 면에서
                C 는 A 의 상수배(σ 가 시작일에 얼려 있어 총위험 배율이
                상수다 — 실측 0.617067)라 고를 것이 없다. 스톱도 늘 켜져
                있다. 그 사실은 카드 위 한 줄이 적는다. */}

            {/* ★「시나리오」 칸은 **여기 없다** [OWNER 2026-12-03]. 고르는 자리는
                그림 옆 하나뿐이고(「경로 위 누적 손익」의 스위치), 패널은 그 값을
                `caseId` 로 받아 돌린다. 같은 것을 정하는 칸이 둘이면 둘이
                어긋나는 날이 온다 — 실측에서 화면에 `tablist` 가 둘이었다. */}
            <Card title="목표 금리" helpId="sim.target"
              aside={<Text as="span" font="legal" color="fgMuted">국고</Text>}>
              <Field label="앵커 테너">
                <Box style={SEG_LIGHT}>
                  <Segmented label="앵커 테너" value={scenario.anchorTenor} fill
                    options={ANCHOR_TENORS.map((t) => ({ value: t, label: t }))}
                    onChange={(v) => setScenario({ ...scenario, anchorTenor: v })} />
                </Box>
              </Field>
              <HStack gap={1.5} alignItems="flex-end">
                <Field label={`국고 ${scenario.anchorTenor} 목표 변동`}>
                  <NumField label="목표 변동(bp)" width={110}
                    value={cur.shockBp} onCommit={(v) => patchCase({ shockBp: v })} />
                </Field>
                <VStack height={CONTROL_H} justifyContent="center">
                  <Text as="span" font="legal" color="fgMuted" noWrap>
                    bp · D+{scenario.days} 시점
                  </Text>
                </VStack>
              </HStack>
              {bad ? (
                <Text as="span" font="legal" className="sr-up">{bad}</Text>
              ) : (
                <Text as="span" font="legal" color="fgMuted" tabularNumbers noWrap>
                  3Y 환산 {toWireBp(cur, scenario.anchorTenor).toFixed(2)}bp 로 나가요
                </Text>
              )}
            </Card>

            <Collapsible title="경로 설계" helpId="sim.path"
              summary={scenario.shape === 'step' ? '첫날 한 번에'
                : vias.length ? '경유점이 정해요'
                : touched > 0 ? `${touched}개 조정함` : '직선'}>
              <Box style={SEG_LIGHT}>
                <Segmented label="경로 모양" value={scenario.shape} fill
                  options={[
                    { value: 'ramp', label: '경유지' },
                    { value: 'step', label: '첫날 한 번에' },
                  ]}
                  onChange={(v) => setScenario({ ...scenario, shape: v })} />
              </Box>
              {scenario.shape === 'step' ? (
                <Text as="span" font="legal" color="fgMuted">
                  첫날 목표까지 한 번에 가요. 경유지도 경유점도 안 써요.
                </Text>
              ) : vias.length ? (
                /* 손잡이 둘이 같은 것을 정하면 안 된다 — 경유점이 있으면 이 격자는
                   **안 그린다**(비활성이 아니라 부재다, 캐논의 그 규율). */
                <Text as="span" font="legal" color="fgMuted">
                  경유점을 뒀으니 이 격자는 안 써요. 아래 &apos;경유점&apos;이 경로를 정해요.
                </Text>
              ) : grid.length === 0 ? (
                <Text as="span" font="legal" color="fgMuted">
                  기간이 60일보다 짧아서 중간 지점이 없어요. 경로는 직선이에요.
                </Text>
              ) : (
                <VStack gap={0.5} width="100%">
                  {grid.map((day) => {
                    const bp = shownWaypointBp(cur, day, scenario.days);
                    const clamp = waypointClampMax(cur.shockBp);
                    const set = (v: number) =>
                      patchCase({
                        waypoints: { ...cur.waypoints, [day]: Math.max(-clamp, Math.min(clamp, v)) },
                      });
                    return (
                      <HStack key={day} gap={0.75} alignItems="center">
                        <Text as="span" font="legal" color="fgMuted" tabularNumbers noWrap>
                          D+{day}
                        </Text>
                        <Box style={{ marginInlineStart: 'auto' }}>
                          <NumField label={`D+${day} 변동폭`} width={86} value={bp} onCommit={set} />
                        </Box>
                        <Button variant="secondary" size="xs" className="sr-ctlfont"
                          accessibilityLabel={`D+${day} ${WAYPOINT_STEP_BP}bp 내리기`}
                          onClick={() => set(bp - WAYPOINT_STEP_BP)}>−</Button>
                        <Button variant="secondary" size="xs" className="sr-ctlfont"
                          accessibilityLabel={`D+${day} ${WAYPOINT_STEP_BP}bp 올리기`}
                          onClick={() => set(bp + WAYPOINT_STEP_BP)}>+</Button>
                        <Text as="span" font="legal" color="fgMuted" noWrap>bp</Text>
                      </HStack>
                    );
                  })}
                  {touched > 0 ? (
                    <Box>
                      <Button variant="tertiary" size="xs" className="sr-ctlfont"
                        onClick={() => patchCase({ waypoints: {} })}>
                        직선으로 되돌리기
                      </Button>
                    </Box>
                  ) : null}
                </VStack>
              )}
            </Collapsible>

            {/* ── 새 섹션 — 이름은 지시가 못 박았다 ───────────────────────── */}
            <Collapsible title="경유점 (구간별 램프)" helpId="ptsim.via"
              summary={vias.length ? `${vias.length}점` : '없음'}>
              <Text as="span" font="legal" color="fgMuted">
                날을 직접 적어요(30일 배수가 아니어도 돼요) · 점 사이는 엔진이 달력일 선형으로
                잇고 단조가 아니어도 돼요 · D+0 은 0, D+{scenario.days} 는 목표로 고정이에요.
              </Text>
              {vias.map((v) => (
                <HStack key={v.key} gap={1} alignItems="flex-end" flexWrap="wrap">
                  <Field label="D+">
                    <NumField label="경유점 날(D+)" width={84} min={1} value={v.day}
                      onCommit={(n) => setVias(vias.map((x) => (x.key === v.key
                        ? { ...x, day: Math.max(1, Math.min(scenario.days - 1, Math.round(n))) }
                        : x)))} />
                  </Field>
                  <Field label={`국고 ${scenario.anchorTenor} 변동`}>
                    <NumField label="경유점 변동(bp)" width={96} value={v.bp}
                      onCommit={(n) => setVias(vias.map((x) => (x.key === v.key
                        ? { ...x, bp: n } : x)))} />
                  </Field>
                  <VStack height={CONTROL_H} justifyContent="center">
                    <Text as="span" font="legal" color="fgMuted" noWrap>bp</Text>
                  </VStack>
                  <Button variant="tertiary" size="xs" className="sr-ctlfont"
                    onClick={() => setVias(vias.filter((x) => x.key !== v.key))}>
                    삭제
                  </Button>
                </HStack>
              ))}
              <Box>
                <Button variant="secondary" size="xs" className="sr-ctlfont"
                  disabled={vias.length >= MAX_VIAS || scenario.shape !== 'ramp'}
                  onClick={() => setVias([
                    ...vias,
                    newVia(Math.max(1, Math.round(scenario.days / 3)),
                      Math.round(cur.shockBp * 2)),
                  ])}>
                  경유점 추가
                </Button>
              </Box>
            </Collapsible>

            <Collapsible title="커브 스프레드" helpId="sim.spread"
              summary={cur.spread1y === 0 && cur.spread10y === 0 ? '평행'
                : `1Y ${cur.spread1y} · 10Y ${cur.spread10y}`}>
              <Text as="span" font="legal" color="fgMuted">
                3Y 대비 얼마나 더(덜) 움직이는지예요. 둘 다 0이면 나란히 움직여요.
              </Text>
              <HStack gap={1.5} alignItems="flex-end">
                <Field label="1Y (bp)">
                  <NumField label="1Y 스프레드(bp)" width={100} value={cur.spread1y}
                    onCommit={(v) => patchCase({ spread1y: v })} />
                </Field>
                <Field label="10Y (bp)">
                  <NumField label="10Y 스프레드(bp)" width={100} value={cur.spread10y}
                    onCommit={(v) => patchCase({ spread10y: v })} />
                </Field>
              </HStack>
            </Collapsible>

            <Collapsible title="기준금리 이벤트" helpId="sim.mpc"
              summary={cur.events.length ? `${cur.events.length}건` : '없음'}>
              <Text as="span" font="legal" color="fgMuted">
                기준금리가 얼마나 움직이는지, CD는 기준금리 대비 얼마나 움직이는지 알려주세요.
                없으면 지평 내내 그대로예요. 그때는 짧은 끝도 안 움직여요.
              </Text>
              {cur.events.map((ev) => (
                <HStack key={ev.key} gap={1} alignItems="flex-end" flexWrap="wrap">
                  <Box width={160}>
                    <IsoDateField label="날짜" value={ev.date} min={asOf}
                      onChange={(iso) => patchEvent(ev.key, { date: iso })}
                      outOfRangeMessage="기준일보다 앞선 날짜는 못 써요." />
                  </Box>
                  <Field label="기준금리">
                    <NumField label="기준금리 변동(bp)" width={84} value={ev.shiftBp}
                      onCommit={(v) => patchEvent(ev.key, { shiftBp: v })} />
                  </Field>
                  <Field label="CD 추가">
                    <NumField label="CD 추가(bp)" width={84} value={ev.cdSpreadBp}
                      onCommit={(v) => patchEvent(ev.key, { cdSpreadBp: v })} />
                  </Field>
                  <Button variant="tertiary" size="xs" className="sr-ctlfont"
                    onClick={() => patchCase({ events: cur.events.filter((x) => x.key !== ev.key) })}>
                    삭제
                  </Button>
                </HStack>
              ))}
              <Box>
                <Button variant="secondary" size="xs" className="sr-ctlfont"
                  disabled={cur.events.length >= MAX_EVENTS}
                  onClick={() => patchCase({ events: [...cur.events, newEvent('')] })}>
                  이벤트 추가
                </Button>
              </Box>
            </Collapsible>
          </VStack>
        </HStack>

        {/* ── 실행 ────────────────────────────────────────────────────────
            프리셋 그대로면 **누를 것이 없다** — 구워진 수가 이미 아래 표에 있다.
            그 상태에서 버튼을 살려 두면 31초를 들여 같은 수를 다시 내는 꼴이다. */}
        {/* ★「무엇을 돌리는가」는 **누르는 자리 옆**에 적는다 [OWNER 2026-12-03 밤].
            결합 방식 칸이 없어지면서(C 는 A 의 상수배) 그 사실을 적던 카드도
            같이 없어졌는데, 고를 수 없다는 것과 **적용되지 않는다**는 것은 다른
            말이다. 스톱은 늘 켜져 있고 σ 는 시작일에 얼려 있다 — 둘 다 가정이고
            가정은 화면에 선다. 한 줄이다. */}
        <Text as="span" font="legal" color="fgMuted" noWrap>
          낙폭 스톱 늘 켬 · 조합 {combo} · σ 는 시작일에 얼려요
        </Text>
        <HStack gap={1.5} alignItems="center" width="100%" minWidth={0}
          flexShrink={0}>
          <Button size="xs" className="sr-ctlfont"
            onClick={() => void run()} disabled={running || pristine || Boolean(bad)}>
            {running ? '이 경로를 돌리는 중…' : '시뮬레이션 실행'}
          </Button>
          <Text as="span" font="legal" color="fgMuted" tabularNumbers>
            {running
              ? `${prog?.secs ?? 0}초 · ${prog?.label ?? '경로를 세우는 중'}`
              : bad ? '앵커 환산을 먼저 고쳐 주세요.'
                : pristine ? '지금은 생성된 프리셋 그대로예요. 실행할 것이 없어요.'
                  : result ? `돌렸어요 · ${(result.wallMs / 1000).toFixed(1)}초 · 키 ${result.hash.slice(0, 8)}`
                    : '입력을 고쳤어요. 실행을 눌러 주세요.'}
          </Text>
        </HStack>
        {error ? (
          <Text as="p" font="body" className="sr-up">실행하지 못했어요 — {error}</Text>
        ) : null}

        {/* ★결과 표는 **여기 없다** [OWNER 2026-12-03]. 한 화면에 결과 표가
            둘이면(패널의 「경로」 표 + 오른쪽 「시나리오 결과」) 어느 쪽이 참인지
            읽는 사람이 물어야 한다 — 실측으로 둘이었다. 돌린 결과는 `onScenarios`
            로 **올려 보내고**, 오른쪽 표가 「사용자 (방금)」 줄로 받는다.
            그래야 프리셋과 나란히 보는 일도 거기 한 자리에서 된다. */}
      </VStack>
    </VStack>
  );
}
