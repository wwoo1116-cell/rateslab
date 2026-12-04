/**
 * 결합 북 화면들의 **공용 숫자 포맷** — 한 곳에서만 돈·DV01·퍼센트를 적는다.
 *
 * 왜 필요한가: 오늘 화면이 자리마다 제각각 포맷해서 raw 원(`2422226678.65`·
 * `-15088612`)이 그대로 섰다. 탭 다섯이 **이 파일 하나**를 쓰면 한쪽만 낡는
 * 일이 없다(캐논 규칙 1).
 *
 * `MINUS`(U+2212)는 **새로 안 만든다** — `src/pm/trading/fmt.tsx` 의 그 글리프를
 * 그대로 쓴다(ASCII 하이픈이 섞이면 그 칸만 다른 기호가 된다).
 *
 * ★반올림한 뒤에 부호를 붙인다(CLAUDE.md 「부호는 반올림한 뒤에」) — 원래 값의
 *  부호를 보고 붙이면 반올림해서 0 이 된 수에 부호만 남아 「−0.0억」처럼 보인다.
 */
import { MINUS } from '@/pm/trading/fmt';

const fmtInt = (n: number): string => n.toLocaleString('en-US');

/** 부호 없는 몸통 — 1억 미만은 만원, 그 위는 억(1 decimal). `money`·`axisMoney`
 *  가 이 몸통에 부호만 더한다. */
function bodyOf(abs: number): string {
  if (abs < 1e8) return `${fmtInt(Math.round(abs / 1e4))}만`;
  return `${(abs / 1e8).toFixed(1)}억`;
}

/** 돈 한 수 — KPI·손익 칸(연손익·최대낙폭 등)이 쓴다. 1억 미만을 「0.0억」으로
 *  적으면 자릿수가 안 읽혀서(실측: 라이브 화면의 raw 원) **만원**으로 내려간다.
 *  부호는 늘 붙인다(WCAG 1.4.1 — 색만으로 방향을 말하지 않는다). */
export function money(v: number | null | undefined): string {
  if (v == null) return '—';
  const body = moneyAbs(v);
  const zero = /^0(\.0)?[만억]$/.test(body);
  const sign = zero ? '' : v < 0 ? MINUS : '+';
  return `${sign}${body}`;
}

/** `money` 의 무부호판 — 변동성·회전액처럼 방향이 없는 칸(한도 사용의 현금 줄). */
export function moneyAbs(v: number | null | undefined): string {
  if (v == null) return '—';
  return bodyOf(Math.abs(v));
}

/** DV01·한도는 **만원/bp** 로 읽는다 — 억으로 적으면 데스크 자릿수(3,000만)가
 *  「0.30억」이 되어 0 이 둘 붙는다(한도 패널 실측). `sign` 을 주면 +/− 를 붙인다
 *  (손익 성격의 DV01 변화 칸). 탭 넷이 이 함수 하나를 쓴다. */
export function dv01(v: number | null | undefined, opts?: { sign?: boolean }): string {
  if (v == null) return '—';
  const man = Math.round(v / 1e4);
  const s = fmtInt(Math.abs(man));
  if (!opts?.sign) return `${man < 0 ? MINUS : ''}${s}만`;
  return `${man < 0 ? MINUS : '+'}${s}만`;
}

/** 「쓴 것 / 한도」 한 벌 — 한도 사용 막대의 오른쪽 글자. */
export const dv01Pair = (v: number, limit: number): string => `${dv01(v)} / ${dv01(limit)}`;

/** 현금처럼 **정수 억**으로 적는 칸(소수를 떼고 천단위 쉼표만) — 「273.62억」은
 *  자릿수가 눈에 안 들어온다(한도 사용 「960억 / 1,000억」 판례). */
export function eokRound(v: number | null | undefined): string {
  if (v == null) return '—';
  return `${fmtInt(Math.round(v / 1e8))}억`;
}

/** 축 눈금 — 차트 y축·크로스헤어 라벨. 눈금은 늘 **억**으로(값 크기에 따라
 *  만원으로 안 갈아탄다) — 한 축 안에서 단위가 바뀌면 눈이 못 따라간다. */
export function axisMoney(v: number): string {
  const t = (Math.abs(v) / 1e8).toFixed(1);
  const sign = Number(t) === 0 ? '' : v < 0 ? MINUS : '';
  return `${sign}${t}억`;
}

/** 차트 안의 퍼센트 — 공간이 좁아 정수로(분위 게이지·도넛 라벨). */
export const pctChart = (v: number | null | undefined): string =>
  v == null ? '—' : `${Math.round(v * 100)}%`;

/** 표 안의 퍼센트 — 1 decimal(배분·비중 표의 그 자릿수). */
export const pctTable = (v: number | null | undefined): string =>
  v == null ? '—' : `${(v * 100).toFixed(1)}%`;

/** 분위 — 변동성 게이지의 「76분위」. 입력은 이미 0~100. */
export const pctile = (v: number | null | undefined): string =>
  v == null ? '—' : `${Math.round(v)}분위`;
