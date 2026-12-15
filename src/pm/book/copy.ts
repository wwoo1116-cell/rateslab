/**
 * Portfolio Trading 북 — 공유 문구 (2026-12-04, 카피 레인).
 *
 * 오너 평결: 화면은 **상태**를 보여주고 **규칙**은 안 보여준다("설명충"). 긴
 * 규칙·방법 문장은 여기 ⓘ 본문으로만 남고, 화면에는 짧은 헤드라인/태그만
 * 선다 — 전부 `design/compare/copy.md` 의 REWRITE·MOVE-TO-ⓘ 판정을 그대로
 * 옮긴 것이다. 탭 레이아웃 파일들이 이 모듈에서 가져다 쓴다(용어가 한 곳에
 * 있어야 갈리지 않는다 — 캐논 규칙 1·용어집).
 */

// ══════════════════════════════════════════════════════════════════════
// 빈 상태 — StrategyView 「보유」·「최근 거래」 슬롯
// ══════════════════════════════════════════════════════════════════════

/** 전략별 보유 슬롯이 비었을 때 — 「RV 보유 없음」 류. 문장(~없어요)이 아니라
 *  명사형이다(톤 규칙 — "~했어요/~이에요" 금지). */
export function noHoldingsLabel(strategyLabel: string): string {
  return `${strategyLabel} 보유 없음`;
}

/** 「최근 거래」 패널이 빈 구간일 때. */
export const NO_TRADES_LABEL = '북 층 사건 없음';

// ══════════════════════════════════════════════════════════════════════
// 낙폭 관리 — StrategyView 「낙폭 관리」 패널
// ══════════════════════════════════════════════════════════════════════

/** 패널 제목 옆 상태 배지 — 걸려 있으면 "감축 중", 아니면 "정상". */
export function drawdownStatus(cut: boolean): string {
  return cut ? '감축 중' : '정상';
}

/** 차트 기준선 라벨 — 감축선(= threshold)·복원선(= threshold 의 절반). 값은
 *  이미 포맷된 글자(예: `eok()` 결과)를 받는다 — 포맷은 이 모듈이 안 한다. */
export function cutLineLabel(eokText: string): string {
  return `감축선 ${eokText}`;
}
export function restoreLineLabel(eokText: string): string {
  return `복원선 ${eokText}`;
}

/** 「낙폭 관리」 ⓘ 본문 — 백엔드 `drawdown.rule` 문장(오너의 그 워크드
 *  이그잼플)을 대신한다. 평서문 두 개. */
export const INFO_DRAWDOWN =
  '감축선을 넘으면 신호 예산이 절반이 돼요. 낙폭의 절반을 되찾으면(복원선) 예산이 돌아와요.';

// ══════════════════════════════════════════════════════════════════════
// 거래 사유 — RV·MR·Momentum 공통 「최근 거래」 칸의 `reason`
// ══════════════════════════════════════════════════════════════════════

/** 긴 사유 문장을 대신하는 짧은 태그. 백엔드/모형 양쪽의 원문을 키로 매핑
 *  한다 — 못 알아보는 사유는 원문을 그대로 돌려준다(태그가 안 늘어도 깨지지
 *  않는다). `TRADE_REASON_TAG` 에 없는 새 사유 문장이 생기면 이 표에 한 줄
 *  추가한다. */
export const TRADE_REASON_TAG: Record<string, string> = {
  신호발생: '신호 발생',
  평균회귀완료: '평균 회귀 완료',
  교체: '교체',
  진입: '진입',
  월재선정제외: '월 재선정 제외',
  예산절반: '예산 절반',
  예산복원: '예산 복원',
};

/** 거래 사유 문장 → 태그. 패턴 매칭(정확한 문장 비교 대신 핵심 낱말로 거른다
 *  — 백엔드 문장에 금액·종목명이 끼어 있어 통째 비교는 안 맞는다). 매칭이
 *  안 되면 원문을 그대로 돌려준다 — 모르는 사유를 지어내지 않는다. */
export function tradeReasonTag(reason: string): string {
  if (reason.includes('갈아탔')) return TRADE_REASON_TAG.교체;
  if (reason.includes('재선정에서 뽑혔')) return TRADE_REASON_TAG.진입;
  if (reason.includes('재선정에서 빠졌')) return TRADE_REASON_TAG.월재선정제외;
  // ★내부 변수명 `D_s` 가 화면에 찍히던 자리 — 금지어라 통째로 태그로 바꾼다.
  if (reason.includes('예산이 절반이')) return TRADE_REASON_TAG.예산절반;
  if (reason.includes('예산이 돌아왔')) return TRADE_REASON_TAG.예산복원;
  if (reason.includes('왕복비용을 넘었')) return TRADE_REASON_TAG.신호발생;
  if (reason.includes('블록 배율만 조정')) return TRADE_REASON_TAG.평균회귀완료;
  if (reason.includes('비대칭 방 안에서 늘렸')) return TRADE_REASON_TAG.신호발생;
  return reason;
}

// ══════════════════════════════════════════════════════════════════════
// RV — RvHoldings 「대기 중」 이유 + 「보유」 패널 ⓘ
// ══════════════════════════════════════════════════════════════════════

/** 대기 이유 문장 → 태그. 매칭 안 되면 원문 그대로(위 사유 태그와 같은 계약). */
export function rvWaitingTag(why: string): string {
  if (why.includes('듀레이션을 못 구해')) return '듀레이션 미확인';
  if (why.includes('반 장(50억)에 못 미쳐')) return '최소 단위 미달';
  if (why.includes('한도가 남지 않아')) return '한도 소진';
  if (why.includes('왕복비용을 못 넘어')) return '엣지 부족';
  if (why.includes('예산이 다 찼')) return '예산 소진';
  return why;
}

/** RV 「보유」 패널 ⓘ 본문 — 백엔드 `_rv_note`/`calibrationNote` 를 대신한다.
 *  화면에는 열 머리의 "미보정 · 순위용" 태그만 남고, 이 설명은 ⓘ 로 간다. */
export const INFO_RV_CALIBRATION =
  '싸다(σ)는 거래 건수가 적어 보정 없이 원점수 순위로만 썼다. '
  + 'IRS 헤지 다리는 이 북에서 뺐고, 현금은 채권 명목만 반영해요.';

// ══════════════════════════════════════════════════════════════════════
// MR — MrHoldings 「보유」 패널 ⓘ
// ══════════════════════════════════════════════════════════════════════

/** MR 「보유」 패널 ⓘ 본문 — 백엔드 `unchangedNote` 를 대신한다. 화면에는
 *  "블록 배율 N" 헤드라인만 남는다. */
export const INFO_MR_UNCHANGED =
  'MR 내부 신호·사이징 규칙은 바뀌지 않는다. 북은 MR 배수만 조정한다.';

// ══════════════════════════════════════════════════════════════════════
// Momentum — MomHoldings 「목표 · 방」 패널
// ══════════════════════════════════════════════════════════════════════

/** 「목표 · 방」 헤드라인 — `roomNote` 문장을 대신한다. 어느 쪽이 세고 얼마만큼
 *  좁은지만 말한다(상세 규칙은 ⓘ로). `manBp` 로 이미 포맷된 값을 받는다. */
export function roomHeadline(othersNet: number, manBpText: string): string {
  if (othersNet > 0) return `나머지 리시브 우세 · ${manBpText}`;
  if (othersNet < 0) return `나머지 페이 우세 · ${manBpText}`;
  return '대칭';
}

/** 「목표 · 방」 ⓘ 본문 — 왜 한쪽 방이 좁아지는지의 규칙. */
export const INFO_ROOM =
  '나머지 신호가 쓰는 방향만큼 반대쪽 여유가 좁아진다. 여유는 쥐고 있는 DV01 기준이다.';

// ══════════════════════════════════════════════════════════════════════
// Backtest — CombinedView 「배분」·「성과」 패널 ⓘ
// ══════════════════════════════════════════════════════════════════════

/** 「배분」 패널 ⓘ 본문 — 백엔드 `_alloc_note`(현재 화면엔 안 그려지던 문구)를
 *  대신한다. 재배분·네팅의 존재만 말한다. */
export const INFO_ALLOCATION =
  '재배분·네팅으로 이번 주 몫이 바뀐다. 신호 안쪽 거래비용은 신호 손익에 이미 들어 있다.';

/** 「성과」 패널 헤드라인 — 백엔드 N1 대사(`bridge`)를 대신한다. 이미 포맷된
 *  억 단위 글자 셋을 받는다(계산은 이 모듈이 안 한다). */
export function bridgeHeadline(sumContribEok: string, bookCostEok: string, combinedEok: string): string {
  return `대사 ${sumContribEok} = 북 ${combinedEok} + 비용 ${bookCostEok}`;
}

/** 대사의 **더하는 줄** — 신호 셋을 그대로 늘어놓는다 [OWNER 2026-12-07].
 *
 *  전에는 합(`sumContrib`)만 섰다. 그러면 화면이 「9.11억」을 말하는데 그 수가
 *  어느 신호에서 왔는지는 위 표와 **눈으로 맞춰야** 했고, 두 수가 어긋나도
 *  아무도 모른다. 그래서 더하는 항을 **글자로** 세운다.
 *
 *  ★받는 것은 **이미 포맷된 글자**다 — 화면에 선 글자가 더해지는지를 재려면
 *   재는 쪽도 같은 글자를 봐야 한다(`guards/book-bridge-adds-up`).
 */
export function bridgeAddends(parts: readonly { label: string; eok: string }[]): string {
  return parts.map((p) => `${p.label} ${p.eok}`).join('  +  ');
}

/** 「성과」 패널 ⓘ 본문 — 대사가 말하는 것과 「연손익」 칸이 다른 수인 까닭. */
export const INFO_BRIDGE =
  '신호 셋의 기여 합에서 북 되맞춤 비용을 빼면 결합 북 손익이다. '
  + '전략 탭의 \'연손익\'은 신호 혼자의 크기라 이 탭의 기여와 달라요.';
