/**
 * MR 대사의 **블록과 세로합** — 자료층. (2026-10-28 이관)
 *
 * ## 왜 옮겼나
 *
 * 캐논 「화면은 셈하지 않는다 — 집계는 자료층 한 곳이다」. 이 둘은 이미
 * **컴포넌트가 아닌 순수 함수**였는데 `StrategyWindow.tsx` 안에 살고 있었다.
 *
 * ★ 옮길 까닭은 원래 주석이 이미 적어 두었다 — 「목록으로 두는 이유는 **세로합·
 *   검산이 한 곳에서 돌아야** 하기 때문이고(블록이 다시 늘어도 여기만 산다)」.
 *   의도는 「한 곳」이었는데 자리가 화면 안이었다. 이제 자리가 의도를 따른다.
 *
 * ★★ 옮기기 전에 **ReconStack 의 합과 같은 수인지 먼저 봤다**(2026-10-28).
 *   아니다 — 여기 `reconTotal` 은 «실현 손익(actual)»의 세로합이고,
 *   `lib/reconTotals.ts` 는 KRD·추정·잔차다. 서로 다른 양이라 갈림 결함이 아니다.
 *   같은 수였다면 그것이 캐논이 경고한 바로 그 자리였을 것이다.
 *
 * 동작은 그대로다 — 글자 하나 안 바꾸고 옮겼다.
 */
import type { BacktestRecon } from '@/lib/api';
import type { MrRecon } from '@/mr/api';

/** 실가격 대사의 **거래 총손익** — 행의 「그날」을 세로로 더한다.
 *
 * 이월 앵커 행은 `actual` 이 `null` 이라 자연히 빠진다(그 행은 «내일 아침에
 * 들고 갈 리스크»이지 오늘의 돈이 아니다 — `ReconStack` 머리의 그 규약).
 * 이 값이 백테스트 성과표의 거래 손익과 다른 이유는 `realPane` 머리에. */
export function reconTotal(r: Extract<MrRecon, { available: true }>): number {
  return reconBlocks(r).reduce(
    (a, b) => a + b.rows.reduce((n: number, x) => n + (x.actual ?? 0), 0),
    0,
  );
}

/** 이 대사가 **몇 표인가.**
 *
 * **어느 계열이든 하나다** [OWNER 2026-09-07]. BSS 는 자산스왑 한 표(다리 둘이
 * 그 안에 선다). 선물 계열은 블록으로 오는데 FUT 은 선물 달력 하나, FSW 도
 * 하나다 — IRS 다리가 그 표 **안에** 서서 하루가 일곱 줄이 된다(백테스트 창이
 * 간 그 길, `futures.book_recon` 의 «버킷»). 종전에는 FSW 가 둘이었고, 그래서
 * 화면 둘이 같은 상품을 다른 모양으로 그렸다.
 *
 * 그래도 목록으로 두는 이유는 **세로합·검산이 한 곳에서 돌아야** 하기 때문이고
 * (블록이 다시 늘어도 여기만 산다), 응답이 여전히 `blocks` 로 오기 때문이다. */
export function reconBlocks(
  r: Extract<MrRecon, { available: true }>,
): ({ name?: string } & BacktestRecon)[] {
  return 'blocks' in r ? r.blocks : [r];
}
