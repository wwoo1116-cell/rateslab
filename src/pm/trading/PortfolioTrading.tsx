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
 *     백테스트    미리 구운 변형 여섯 — `portfolio-backtest.json`
 *     시뮬레이션  경로마다 전략·배분을 다시 돌린 결과 — `portfolio-sim.json`
 *
 * 둘 다 **엔진을 안 부른다**(지시). 면은 JSON 만 읽는다.
 */

import { useState } from 'react';

import { Box, HStack, VStack } from '@coinbase/cds-web/layout';
import { Text } from '@coinbase/cds-web/typography';

import { Segmented } from '@/ui/ControlCard';

import { BacktestView } from './BacktestView';
import { SimulationView } from './SimulationView';

export type Mode = 'backtest' | 'sim';

export function PortfolioTrading() {
  const [mode, setMode] = useState<Mode>('backtest');
  return (
    <VStack gap={1} width="100%" minWidth={0}>
      <HStack gap={2} alignItems="center" width="100%" minWidth={0}>
        <Text font="title3" as="h1" noWrap>Portfolio Trading</Text>
        <Box flexGrow={1} />
        <Box width={200}>
          <Segmented label="모드" value={mode} fill
            onChange={(v) => setMode(v as Mode)}
            options={[
              { value: 'backtest', label: '백테스트', title: '지난 자료로 돌린 결과' },
              { value: 'sim', label: '시뮬레이션', title: '경로를 만들어 앞을 보는 결과' },
            ]} />
        </Box>
      </HStack>
      {mode === 'backtest' ? <BacktestView /> : <SimulationView />}
    </VStack>
  );
}
