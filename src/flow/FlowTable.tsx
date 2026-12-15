'use client';

/* 수급 순위표 — **손 표**다 [2026-10-19].
 *
 * CDS `Table` 을 안 쓰는 이유는 `rv/RankingTable.tsx:28` 과 같다: 셀당 32px 이
 * 이 밀도에 안 맞는다. 그 파일의 클래스 다섯 벌(`.sr-rv-rank-fill` ·
 * `-scroll` · `-table` · `-th` · `-td`)을 그대로 쓴다 — 이름이 `rv` 로
 * 시작하지만 **앱 공용**이다(MrPage 도 같은 두 벌을 쓴다, CLAUDE.md 캐논 규칙 2:
 * 「클래스 이름은 소유권이 아니다」).
 *
 * ## 이 표가 지는 것
 *
 * 그림에는 **최대 4계열**만 올라간다(이 리포에 N계열 범주형 팔레트가 없다).
 * 그래서 **전수는 표가 진다** — 열한 주체가 전부 여기 서고, 순위 밖인 줄도
 * 지우지 않고 흐리게 남는다. 「안 보인다」와 「없다」는 다른 말이다.
 *
 * ## 이름이 버튼이다 [OWNER 2026-10-19 — 「각 엔드수요별로 MA」]
 *
 * 일별 그림(+이동평균)은 한 주체만 세울 수 있다. 어느 주체를 세울지 고르는
 * 손잡이가 **이 표의 이름 칸**이다 — `rv/RankingTable.tsx:188` 과 같은 꼴로 `<tr>`
 * 에 role 을 얹지 않고 칸 안에 진짜 `<button>` 을 둔다(스크린리더의 표 탐색을
 * 지킨다). 짚기(hover·focus → `data-on`)와 고르기(click → `data-pick`)는 다른
 * 모양이다(CLAUDE.md 키보드 규칙 2).
 */

import { Text } from '@coinbase/cds-web/typography';

import { fmtContracts, fmtEok, fmtJo } from '@/lib/format';
import { directionClass, flowPctTint } from '@/table/tint';
import { ThHelp } from '@/ui/ThHelp';

import type { FlowRow, FlowSide, FlowUnit } from './api';

/** 값 한 칸 — **면마다, 그리고 열마다** 자가 다르다.
 *
 *  선물은 전부 계약수다. 현물은 서버가 백만원으로 주는데 **일별과 누적의 크기가
 *  1,000배 다르다** — 일별을 조로 적으면 전부 `+0.0조` 로 뭉개지고(실측: 보험
 *  1,455억이 0.1조), 누적을 억으로 적으면 `−936,000억` 이 된다. 그래서 열이
 *  자기 단위를 지고 머리가 그것을 적는다. */
/** ★눈금이 `dv01` 이면 값이 **원/bp** 다 — `side` 와 무관하게 같은 자로 적는다.
 *
 *  그게 DV01 눈금을 들인 이유다: 계약과 백만원이 한 눈금에 선다. `fmtEok` 은
 *  **백만원**을 받으므로 원을 `1e6` 으로 나눠 넘긴다.
 *
 *  ⚠`dv01` 에서는 일별과 올해가 **같은 자**(억원/bp)다. 조로 적으면 1년 누적도
 *  소수 둘째 자리라 해상도가 없다(실측: 현물 1년 DV01 누적이 2,000억원/bp 대). */
function val(v: number, side: FlowSide, scale: 'day' | 'year' = 'day',
             unit: FlowUnit = 'native'): string {
  if (unit === 'dv01') return fmtEok(v / 1e6);
  if (side !== 'cash') return fmtContracts(v);
  return scale === 'year' ? fmtJo(v) : fmtEok(v);
}

/** 열 머리에 붙는 단위 — 숫자 칸에 단위를 반복하지 않는다(폭 낭비). */
function unitOf(side: FlowSide, scale: 'day' | 'year',
                unit: FlowUnit = 'native'): string {
  if (unit === 'dv01') return '억원/bp';
  if (side !== 'cash') return '계약';
  return scale === 'year' ? '조' : '억';
}

export function FlowTable({
  rows, side, floor, highlight, onHover, picked, onPick, unit = 'native',
  showHold = false,
}: {
  rows: readonly FlowRow[];
  side: FlowSide;
  floor: number;
  /** 눈금 — `dv01` 이면 모든 칸이 억원/bp 다. */
  unit?: FlowUnit;
  /** 보유 칸을 세우나. 선물 면과 원천을 못 읽은 날은 `false` 다 —
   *  빈 열을 세우면 「0 을 들고 있다」로 읽힌다. */
  showHold?: boolean;
  highlight?: string | null;
  onHover?: (key: string | null) => void;
  /** 일별 그림에 서 있는 주체 — 그 줄의 이름에 밑줄이 선다. */
  picked?: string | null;
  /** 이름을 누르면 그 주체가 일별 그림에 선다. */
  onPick?: (key: string) => void;
}) {
  return (
    <div className="sr-rv-rank-fill">
      <div className="sr-rv-rank-scroll">
        <table className="sr-rv-table sr-rv-divided">
          <thead>
            <tr>
              <th className="sr-rv-th">순위</th>
              <th className="sr-rv-th sr-rv-left">
                <ThHelp
                  font="inherit"
                  label="주체"
                  help="이름을 누르면 그 주체가 오른쪽 일별 그림(과 이동평균)에 표시돼요."
                />
              </th>
              <th className="sr-rv-th">오늘 ({unitOf(side, 'day', unit)})</th>
              <th className="sr-rv-th">
                <ThHelp
                  font="inherit"
                  label="분포 자리"
                  help="그 주체의 지난 1년 분포에서 오늘이 몇 번째 백분위인지예요. 50 이 평소, 100 이 가장 큰 순매수, 0 이 가장 큰 순매도예요. 창에서 오늘은 빼고 구해요(오늘이 제 잣대를 키우면 안 되니까요). 꼬리의 크기는 이 수로 안 갈려요. 같은 줄의 '오늘'과 '일평균'을 보세요."
                />
              </th>
              <th className="sr-rv-th">5일 ({unitOf(side, 'day', unit)})</th>
              <th className="sr-rv-th">20일 ({unitOf(side, 'day', unit)})</th>
              <th className="sr-rv-th">올해 ({unitOf(side, 'year', unit)})</th>
              {/* ★보유 — 흐름 옆의 **수준**. 누적 순매수는 시작일이 임의라
                  포지션이 아니다. 선물 면과 원천을 못 읽은 날은 칸이 아예 없다. */}
              {showHold ? (
                <th className="sr-rv-th">
                  <ThHelp
                    font="inherit"
                    label="보유 (조)"
                    help="지금 들고 있는 국고채 액면이에요. 거래가 아니라 보유라서 누적 순매수와 다른 측정이고, 서로를 판정하지 않아요. 괄호는 그 만기물 보유 합 대비 몫이에요. 딜러(금융투자)와 기금공제는 잔고표에 짝이 없어서 비어 있어요."
                  />
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.key}
                className="sr-rv-row"
                /* 순위 밖은 흐리게. 지우지 않는 이유는 위 머리에. */
                style={r.ranked ? undefined : { opacity: 0.52 }}
                data-on={r.key === highlight || undefined}
                data-pick={r.key === picked || undefined}
                onMouseEnter={() => onHover?.(r.key)}
                onMouseLeave={() => onHover?.(null)}
              >
                <td className="sr-rv-td">{r.rank ?? '—'}</td>
                <td className="sr-rv-td sr-rv-left">
                  {/* 2줄 이름 스택 — 캐논(`table/InstrumentTable.tsx`)의 그 꼴.
                      아랫줄이 **모집단**을 좁힌다: 어느 층의 주체이고 평소에
                      얼마나 움직이나. 스택 전체가 버튼이다(머리 §이름이 버튼이다). */}
                  <button
                    type="button"
                    className="sr-rv-linkbtn sr-rv-stack"
                    aria-label={`${r.label} 일별 그림에 표시하기`}
                    aria-pressed={r.key === picked}
                    onFocus={() => onHover?.(r.key)}
                    onBlur={() => onHover?.(null)}
                    onClick={() => onPick?.(r.key)}
                  >
                    <span className="sr-rv-name">{r.label}</span>
                    {/* ★소속은 **카드 제목**이 이미 말한다(「기관계 세분 순위」).
                        여기 또 적으면 열 폭만 먹고(실측 90px) 오른쪽 카드의
                        리드아웃 칸 하나가 값을 떨군다. 아랫줄은 **모집단**만
                        좁힌다 — 「평소에 얼마나 움직이나」. */}
                    <span className="sr-rv-sub">
                      {/* ★이 수와 단위는 **날것**이다 — 하한을 재는 그 계열이고
                          표시 눈금을 따라가지 않는다(`flow._series_row` 의 규율).
                          따라가게 두면 아래 하한 설명과 단위가 어긋난다. */}
                      일평균 {val(Math.abs(r.avgAbs), side).replace('+', '')}
                      {unitOf(side, 'day')}
                    </span>
                  </button>
                </td>
                {/* 틴트 축은 **백분위**다 — 크기로 칠하면 계약수가 천장을 뚫는다
                    (`table/tint.ts::flowPctTint` 머리). 세우는 축과 같아야 눈과
                    순위가 서로를 반박하지 않는다. */}
                <td className="sr-rv-td" style={flowPctTint(r.pct)}>
                  <span className={directionClass(r.d1)}>{val(r.d1, side, 'day', unit)}</span>
                </td>
                <td className="sr-rv-td">
                  {/* ★백분위 — 0~100 이고 **50 이 평소**다. 방향색은 50 기준으로
                      가른다(위가 순매수 쪽). 소수는 안 적는다 — 0.1 백분위 차이는
                      읽는 사람에게 뜻이 없고 열만 넓어진다. */}
                  {r.pct == null ? (
                    '—'
                  ) : (
                    <span className={directionClass(r.pct - 50)}>
                      {Math.round(r.pct)}
                    </span>
                  )}
                </td>
                <td className="sr-rv-td">
                  <span className={directionClass(r.d5)}>{val(r.d5, side, 'day', unit)}</span>
                </td>
                <td className="sr-rv-td">
                  <span className={directionClass(r.d20)}>{val(r.d20, side, 'day', unit)}</span>
                </td>
                <td className="sr-rv-td">
                  <span className={directionClass(r.ytd)}>{val(r.ytd, side, 'year', unit)}</span>
                </td>
                {showHold ? (
                  <td className="sr-rv-td">
                    {/* ⚠`null` 은 **「짝이 없다」**다 — 0 이 아니다. `—` 로 세운다.
                        0 으로 그리면 「안 들고 있다」로 읽힌다. */}
                    {r.hold == null ? (
                      '—'
                    ) : (
                      <>
                        {fmtJo(r.hold.face)}
                        {r.hold.share != null ? (
                          <span className="sr-rv-sub">
                            {' '}({(r.hold.share * 100).toFixed(1)}%)
                          </span>
                        ) : null}
                      </>
                    )}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
        {/* 조용히 빼지 않는다 — 왜 순위 밖인지 표가 말한다. */}
        <Text as="p" font="legal" color="fgMuted" paddingX={1} paddingY={1}>
          흐린 줄은 순위 밖이에요 — 지난 1년 일평균 순매수가{' '}
          {val(floor, side).replace('+', '')}{unitOf(side, 'day')}에 못 미쳐요. 그만큼 작게 움직이는
          주체는 분포 자리로 세우면 아주 작은 수가 1위가 돼요 — 종금이 10계약
          거래한 날이 그 주체의 97번째 백분위예요. 맞는 수지만 뜻이 없어요.
          이름을 누르면 그 주체가 일별 그림에 서요.
        </Text>
      </div>
    </div>
  );
}
