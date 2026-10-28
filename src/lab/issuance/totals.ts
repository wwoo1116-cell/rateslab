/**
 * 발행 달력의 **합** — 자료층. (2026-10-28 이관)
 *
 * ## 왜 화면이 접고 있었나 — 그리고 왜 그래도 옮기나
 *
 * 원래 주석이 까닭을 적어 두었다: 「**필터가 켠 섹터만 더한다.** 서버가 미리
 * 더하지 않는 이유가 이 한 줄이다」. 맞는 말이다 — 합이 **보는 사람의 필터에**
 * 달려 있으니 서버가 못 더한다.
 *
 * 그렇다고 «화면이» 접어야 하는 것은 아니다. 캐논이 금지하는 것은 **집계가
 * 컴포넌트 안에 사는 것**이지 클라이언트에서 도는 것이 아니다. 필터를 인자로
 * 받는 순수 함수면 자료층에 설 수 있고, 그래야 다음 화면이 같은 합을 제 손으로
 * 한 번 더 적지 않는다(캐논 「같은 것은 한 번만 만든다」).
 *
 * 동작은 그대로다 — 식을 글자 그대로 옮겼다.
 */
import type { CalDay } from './api';

/** 섹터 필터. `off` 에 든 섹터는 빼고 더한다. */
export type SectorFilter = ReadonlySet<string>;

/** 섹터별 수치 묶음을 필터에 맞춰 더한다 — 금액·건수가 같은 모양이라 한 함수다. */
function sumSectors(by: Record<string, number>, off: SectorFilter): number {
  let sum = 0;
  for (const [sector, v] of Object.entries(by)) if (!off.has(sector)) sum += v;
  return sum;
}

/** 하루의 발행 **금액** — 켠 섹터만. */
export function dayAmount(d: CalDay, off: SectorFilter): number {
  return sumSectors(d.isec, off);
}

/** 하루의 발행 **건수** — 켠 섹터만. */
export function dayCount(d: CalDay, off: SectorFilter): number {
  return sumSectors(d.isn, off);
}

/** 한 달의 발행 금액. */
export function monthAmount(days: readonly CalDay[], off: SectorFilter): number {
  let sum = 0;
  for (const d of days) sum += dayAmount(d, off);
  return sum;
}

/** 한 달의 발행 건수. */
export function monthCount(days: readonly CalDay[], off: SectorFilter): number {
  let sum = 0;
  for (const d of days) sum += dayCount(d, off);
  return sum;
}

/**
 * 하루 시트의 합 — **조 단위**.
 *
 * 억에서 조로 가는 `/ 1e4` 가 이 함수 안에 있는 까닭: 밖에 두면 「조인가 억인가」를
 * 호출부마다 다시 판단하게 되고, 그 판단이 한 번 어긋나면 **10,000배 틀린 수**가
 * 화면에 선다. 단위를 바꾸는 자리는 수를 만드는 자리와 같아야 한다.
 */
export function sheetTotalJo(rows: readonly { eok: number }[]): number {
  let eok = 0;
  for (const r of rows) eok += r.eok;
  return eok / 1e4;
}
