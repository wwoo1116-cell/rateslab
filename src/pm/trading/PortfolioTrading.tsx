'use client';

/* **Portfolio Trading** — Portfolio 탭의 화면 [2026-12-03].
 *
 * ## 이 화면이 페이퍼 북을 «대신한다» — 지우는 것이 아니다
 *
 * [OWNER 2026-12-03 개정] 「Portfolio 탭 안에서 페이퍼 북 화면은 빠지고 Portfolio 가
 * Portfolio Trading 이 된다. **UI 에서만** 빼고, 깃발을 끄면 페이퍼 북이 오늘 그대로
 * 돌아온다. 코드·백엔드 라우트·쌓인 자료는 지우지 마라.」
 *
 * 그래서 바뀐 자리는 **`app/page.tsx` 의 분기 한 줄**뿐이다:
 *
 *     깃발 ON   <PortfolioTrading />     ← 이 파일
 *     깃발 OFF  <PortfolioPage />        ← 페이퍼 북, 오늘과 한 글자도 안 다름
 *
 * `src/pm/PortfolioPage.tsx`(1,829줄)도 `src/pm/api.ts` 도 `/api/paper/*` 도
 * `backend/data/paper_book.json` 도 **그대로 있다.**
 *
 * ⚠Portfolio 탭 **밖**에 페이퍼 백엔드를 쓰는 자리가 하나 있다 —
 *  `src/lab/irs/api.ts` 가 `/api/paper/live` 로 실시간 IRS 마크를 읽는다.
 *  라우트를 안 건드리므로 그 화면은 영향이 없다(전수조사 2026-12-03).
 *
 * ## 모드 둘
 *
 *     백테스트    미리 구운 변형 여섯 — 744영업일
 *     시뮬레이션  시나리오마다 경로 하나 · 결합 방식과 스톱의 조합 넷
 *
 * 둘 다 **엔진을 안 부른다**(지시). 면은 JSON 만 읽는다 — `data.ts` 한 곳에서.
 *
 * ## 이 파일이 지는 것은 **틀** 셋뿐이다 [지시 2026-12-03]
 *
 *   ① 제목 **하나** — 「Portfolio」 머리를 따로 두지 않는다. 탭 이름이 이미 그
 *      말을 하고, 두 벌이면 같은 낱말이 세로로 두 번 선다.
 *   ② 모드 스위치가 제목 **바로 오른쪽**에 붙는다(종전에는 줄 반대쪽 끝이라
 *      제목과 스위치가 서로 무관한 것처럼 보였다).
 *   ③ 높이를 **채운다** — `flexGrow` + `minHeight={0}`. 바깥 셸이 `100vh ·
 *      overflow: hidden` 이므로(`app/page.tsx:484`) 창은 안 구르고, 대신 안쪽이
 *      안 자라면 카드가 회색 바탕 위에 떠서 밑에 빈 띠가 남는다.
 *
 * 메타 줄·손잡이·카드는 모드마다 다르므로 **모드 화면이** 진다.
 */

import { useState } from 'react';

import { Box, HStack, VStack } from '@coinbase/cds-web/layout';
import { Text } from '@coinbase/cds-web/typography';

import { Segmented } from '@/ui/ControlCard';

import { BacktestView } from './BacktestView';
import { SIM_READY } from './data';
import { SEG_LIGHT } from './fmt';
import { SimulationView } from './SimulationView';

export type Mode = 'backtest' | 'sim';

export function PortfolioTrading() {
  const [mode, setMode] = useState<Mode>('backtest');
  /* `SIM_READY` 가 꺼지면 **스위치를 안 그린다** — 비활성 알약을 남기면 「눌러도
     아무 일이 없는 칸」이 서고, 그건 손잡이가 없는 것보다 나쁘다. 근거와 한계는
     `data.ts::SIM_READY` 머리에 있다 [오너 2026-12-03 20:00 go/no-go]. */
  const sim = SIM_READY && mode === 'sim';
  return (
    <VStack gap={1} width="100%" minWidth={0} minHeight={0} flexGrow={1}>
      <HStack gap={2} alignItems="center" width="100%" minWidth={0}>
        <Text font="title3" as="h1" noWrap>Portfolio Trading</Text>
        {/* 240px — 「백테스트」·「시뮬레이션」이 한 줄에 서는 최소폭 실측. */}
        {SIM_READY ? (
          <Box width={240} style={SEG_LIGHT}>
            <Segmented label="모드" value={mode} fill
              onChange={(v) => setMode(v as Mode)}
              options={[
                { value: 'backtest', label: '백테스트', title: '지난 744영업일 자료로 돌린 결과' },
                { value: 'sim', label: '시뮬레이션', title: '시나리오마다 경로 하나를 앞으로 돌린 결과' },
              ]} />
          </Box>
        ) : null}
      </HStack>
      {sim ? <SimulationView /> : <BacktestView />}
    </VStack>
  );
}
