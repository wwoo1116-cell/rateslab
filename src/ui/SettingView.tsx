'use client';

/* Setting — 다른 화면이 읽는 값을 정하는 자리 [OWNER, 2026-08-14].
 *
 * 지금은 조달금리 하나뿐이다. 데이터 화면이 아니라 **계산 규약**을 정하는
 * 자리라 최상위 섹션이고, 여기서 고른 값은 `state/funding.ts` 에 남아 Cash
 * Bond 백테스트 요청에 실려 간다.
 *
 * 화면이 값을 저장하지 서버가 저장하지 않는다. 서버 쪽 `/api/settings/funding`
 * 은 "그 스펙이 유효한가, 지금 몇 %인가" 만 답한다 — 그래서 이 화면은 고르는
 * 즉시 그 답을 다시 물어 **출처를 보여 준다**. 조달금리는 손익을 직접 움직이는
 * 숫자라, 어느 시계열의 어느 구간을 쓰는지가 화면에 없으면 안 된다.
 *
 * ── V2 — 기준금리는 실패 상태일 수 있다 ────────────────────────────────────
 * v2 의 base 는 SQL `infomax.기준금리` 이고 그 테이블은 2026-03-21 에 멈춰
 * 있다(`backend/app/funding.py` 의 V2 절). 그걸 고르면 서버가 422 로 이유를
 * 말하고, 이 화면은 그 문장을 **그대로** 보여준다 — 폴백 없이 실패 상태를
 * 보여주는 것이 데이터 소스 규칙이다 [OWNER 2026-08-18].
 */

import { useEffect, useState } from 'react';
import { CardHelp } from '@/ui/CardHelp';

import { Button } from '@coinbase/cds-web/buttons';
import { Chip } from '@coinbase/cds-web/chips';
import { Select } from '@coinbase/cds-web/alpha/select';
import { TextInput } from '@coinbase/cds-web/controls';
import { Box, HStack, VStack } from '@coinbase/cds-web/layout';
import { Text, TextBody, TextCaption, TextHeadline, TextLabel2, TextTitle3 } from '@coinbase/cds-web/typography';

import { fetchFundingSettings, type FundingSettings } from '@/lib/api';
import { DROPDOWN_STYLES } from '@/ui/window/popup';
import { CHIP_ACTIVE, Segmented } from '@/ui/ControlCard';
import { fmtLevel } from '@/lib/format';
import {
  MA_COLOR_LABEL,
  MA_COLOR_TOKENS,
  MA_COLOR_WARNING,
  OVERLAY_DEFAULT,
  maColorOf,
  maColorVar,
  useOverlayPrefs,
  type MaColorToken,
} from '@/state/overlays';
import {
  FUNDING_DEFAULT,
  SPREAD_MAX,
  SPREAD_MIN,
  useFunding,
  type FundingBasis,
} from '@/state/funding';

const BASIS_TABS: { id: FundingBasis; label: string }[] = [
  { id: 'base', label: '기준금리' },
  { id: 'call', label: '콜금리' },
];

const BASIS_NOTE: Record<FundingBasis, string> = {
  base: '한국은행이 정한 기준금리예요. 금통위가 바꾼 날에만 계단으로 움직여요.',
  call: '시장에서 실제로 거래된 하루짜리 금리예요. 매일 조금씩 움직여요.',
};

/** 스프레드 칸 — 시뮬레이션의 `NumField` 와 같은 커밋 규율(blur/Enter). 부호
 * 있는 칸이라 `onChange` 즉시 파싱은 `-` 를 0 으로 만든다(그쪽 실측). */
function SpreadField({ value, onCommit }: { value: number; onCommit: (v: number) => void }) {
  const shown = String(value);
  const [text, setText] = useState(shown);
  const [editing, setEditing] = useState(false);
  if (!editing && text !== shown) setText(shown);

  const commit = () => {
    setEditing(false);
    const n = Number(text);
    if (text.trim() !== '' && Number.isFinite(n)) onCommit(n);
    else setText(shown);
  };

  return (
    <Box width={96}>
      {/* fontSize legal(13) — 컨트롤 값 13px 규칙(popup.ts 의 근거).
          height 36 — **이 행의** 등고. 다른 행들은 32(Select·date·알약)이지만
          이 칸의 이웃은 기준 SegmentedTabs 이고 그건 36 이다(실측). 32 로 내리면
          중심선이 2px 벌어지고, CDS 기본값 38 로 두면 1px 벌어진다 — 36 만이
          0 이다. 등고는 앱 전역 상수가 아니라 **행의 성질**이라는 실측 사례다
          (`guards/control-parity.test.ts` 의 예외 목록에 이 사유가 있다). */}
      <TextInput
        size="s"
        fontSize="legal"
        height={36}
        accessibilityLabel="조달 스프레드 (bp)"
        suffix="bp"
        value={text}
        onChange={(e) => {
          setEditing(true);
          setText(e.target.value);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
        }}
      />
    </Box>
  );
}

export function SettingView() {
  const [spec, { setBasis, setSpreadBp, reset }] = useFunding();

  const [data, setData] = useState<FundingSettings>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let live = true;
    setData(undefined);
    setError(undefined);
    fetchFundingSettings(spec)
      .then((d) => {
        if (live) setData(d);
      })
      .catch((e: unknown) => {
        if (live) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      live = false;
    };
  }, [spec]);

  const isDefault =
    spec.basis === FUNDING_DEFAULT.basis && spec.spreadBp === FUNDING_DEFAULT.spreadBp;

  return (
    /* ★★★ **두 열이다** [OWNER 2026-12-08 · 결정 6].
     *
     * 종전은 `maxWidth={640}` 한 열이었다. 1920×911 에서 그것은 두 가지를 한꺼번에
     * 틀리는 모양이었다 — 오른쪽 **1,280px 이 비어 있는데** 내용은 아래로 넘쳐
     * **223px 이 잘리고**(실측 `세로 잘림 +223px`), 겹쳐 그리기 카드의 「MA20」이
     * 바닥 띠 밑으로 들어갔다(펼침 27px · 접힘 5px, 라이트·다크 넷 다).
     * 「폭이 남는데 높이가 모자라다」는 한 열의 값이 화면과 무관하게 박혀 있을 때
     * 나는 전형적인 꼴이다.
     *
     * 두 열로 나누면 쓰는 폭이 늘고 **쓰는 높이가 줄어서** 잘림과 가림이 같이
     * 사라진다. 폭은 `flexBasis` 로 주고 `flexWrap` 으로 좁은 창에서 한 열로
     * 되돌린다 — CDS 스타일 prop 이라 인라인 style 이 아니다(캐논 §UI 4).
     * `maxWidth` 를 남겨 두는 까닭: 아주 넓은 창에서 한 줄이 끝없이 길어지면
     * 읽는 거리가 늘어난다. */
    <HStack gap={2} paddingY={1} width="100%" alignItems="flex-start" flexWrap="wrap">
      <VStack gap={2} flexGrow={1} minWidth={0} flexBasis={560} maxWidth={760}>
      <VStack className="sr-card" gap={1.5} padding={3}>
        <HStack gap={1} alignItems="center" width="100%" minWidth={0}>
        <TextTitle3 as="h2">조달금리</TextTitle3>
        <HStack gap={1} alignItems="center"
          style={{ marginInlineStart: 'auto' }}>
          <CardHelp id="set.funding" title="조달금리" />
        </HStack>
      </HStack>
        <TextBody as="p" color="fgMuted">
          현금채권은 원금을 빌려서 사요. 그 이자를 빼야 손익이 실제로 번 돈이
          돼요. 여기서 정한 값은 <b>Cash Bond 백테스트</b>와 <b>Strategy</b>가
          같이 써요. IRS 백테스트는 안 써요.
        </TextBody>

        <HStack gap={2} alignItems="flex-end" flexWrap="wrap">
          <VStack gap={0.25}>
            <TextCaption as="span" color="fgMuted">
              기준
            </TextCaption>
            {/* 집 부품을 지난다 [OWNER 2026-12-09 D4 「한 역할 한 해법」].
                2026-12-09 까지 이 자리만 날 `SegmentedTabs` 를 직접 불러서,
                고른 칸이 **라이트에서 검은 알약**이었다(실측 인디케이터
                `rgb(10,11,13)` on 트랙 `rgb(238,240,243)`) — 같은 앱의 다른
                스물다섯 자리는 흰 알약인데 여기만 반대였다. */}
            <Segmented
              label="조달 기준"
              value={spec.basis}
              options={BASIS_TABS.map((t) => ({ value: t.id, label: t.label }))}
              onChange={setBasis}
            />
          </VStack>
          <VStack gap={0.25}>
            <TextCaption as="span" color="fgMuted">
              스프레드
            </TextCaption>
            <SpreadField
              value={spec.spreadBp}
              onCommit={(v) => setSpreadBp(Math.min(SPREAD_MAX, Math.max(SPREAD_MIN, v)))}
            />
          </VStack>
          {!isDefault ? (
            <Button variant="secondary" size="s" onClick={reset}>
              기본값으로
            </Button>
          ) : null}
        </HStack>

        <TextCaption as="p" color="fgMuted">
          {BASIS_NOTE[spec.basis]}
        </TextCaption>

        {/* 출처. 이 숫자가 어느 시계열의 어느 구간에서 왔는지를 화면이 말한다 —
            조달은 손익을 직접 움직이므로 근거가 보이지 않으면 안 된다. */}
        <VStack gap={0.75} className="sr-setting-prov">
          {error ? (
            <TextBody as="p" color="fgMuted">
              이 기준은 지금 쓸 수 없어요 — 서버가 이렇게 말해요:{' '}
              <TextBody as="span">{error}</TextBody>
            </TextBody>
          ) : !data ? (
            <TextCaption as="span" color="fgMuted">
              불러오는 중이에요…
            </TextCaption>
          ) : (
            <>
              <HStack gap={1} alignItems="baseline">
                <TextCaption as="span" color="fgMuted">
                  지금 조달금리
                </TextCaption>
                <TextHeadline as="span" tabularNumbers>
                  {fmtLevel(data.latest, '%')}%
                </TextHeadline>
                <TextLabel2 as="span" color="fgMuted">
                  = {data.label}
                </TextLabel2>
              </HStack>
              <HStack gap={1} alignItems="baseline">
                <TextCaption as="span" color="fgMuted">
                  시계열 구간
                </TextCaption>
                <TextLabel2 as="span" tabularNumbers>
                  {data.from} ~ {data.to}
                </TextLabel2>
              </HStack>
              <HStack gap={1} alignItems="baseline">
                <TextCaption as="span" color="fgMuted">
                  구간 밖
                </TextCaption>
                <TextLabel2 as="span">가장 가까운 끝값을 그대로 이어써요.</TextLabel2>
              </HStack>
            </>
          )}
        </VStack>
      </VStack>

      <TextCaption as="p" color="fgMuted">
        조달비용은 <b>초기 투자금액</b>에 실경과일수 ÷ 365 로 붙어요. 이표를
        받아도 줄지 않아요 — 매수금액을 텀 레포로 통째로 조달한다고 봐요. 매도
        포지션에는 붙지 않아요: 공매도는 돈이 아니라 채권을 빌리는 것이고, 그
        비용은 이 화면이 아는 값이 아니에요.
      </TextCaption>
      </VStack>

      {/* 둘째 열 — 겹쳐 그리기. 조달금리와 **서로 안 읽는** 설정이라 나란히
          세워도 읽는 순서가 깨지지 않는다(한쪽이 다른 쪽의 입력이면 못 나눈다). */}
      <VStack gap={2} flexGrow={1} minWidth={0} flexBasis={560} maxWidth={760}>
        <OverlayCard />
      </VStack>
    </HStack>
  );
}


/**
 * 이동평균 — 켤 창과 그 색 [OWNER, 2026-08-26 — "당연히 껏다 켰다 가능하게 …
 * 색도 회색이 아니라 컬러토큰에서 가져와서 배정해주고 OR 내가 색상 지정할 수
 * 있게 해주고 컬러토큰에서"]. 둘 다 했다: 기본 배정이 있고, 여기서 바꾼다.
 *
 * **창 목록은 서버 것이다**(`derive.MA_WINDOWS`). 이 화면은 그걸 다시 적지 않고
 * `OVERLAY_DEFAULT.colors` 의 열쇠에서 읽는다 — 창을 두 곳에 적으면 갈린다.
 *
 * 색은 **CDS 시맨틱 토큰만** 고를 수 있다. hex 상자를 놓으면 다크에서 안 따라가고
 * `guards/color-source.test.ts` 도 깨진다. 대신 이미 뜻을 가진 색과 겹치는
 * 선택지는 **경고 문장을 달아** 알려 준다 — 막지는 않는다. 겹치는 색을 쓸지는
 * 읽는 사람이 정할 일이다.
 */
/** 두 열의 폭. 머리와 줄이 같은 수를 읽어야 열이 선다 — 두 번 적으면 어긋난다. */
const MA_W_COL = 104;
const MA_COLOR_COL = 160;

function OverlayCard() {
  const [prefs, ov] = useOverlayPrefs();
  const windows = Object.keys(OVERLAY_DEFAULT.colors)
    .map(Number)
    .sort((a, b) => a - b);
  const isDefault =
    prefs.shown.join() === OVERLAY_DEFAULT.shown.join() &&
    prefs.refs.cd === OVERLAY_DEFAULT.refs.cd &&
    prefs.refs.policy === OVERLAY_DEFAULT.refs.policy &&
    windows.every((w) => maColorOf(prefs, w) === OVERLAY_DEFAULT.colors[w]);

  return (
    <VStack className="sr-card" gap={1.5} padding={3}>
      <HStack gap={1} alignItems="center" width="100%" minWidth={0}>
        <TextTitle3 as="h2">차트에 겹쳐 그리기</TextTitle3>
        <HStack gap={1} alignItems="center"
          style={{ marginInlineStart: 'auto' }}>
          <CardHelp id="set.overlay" title="차트에 겹쳐 그리기" />
        </HStack>
      </HStack>
      <TextBody as="p" color="fgMuted">
        종목 차트 위에 같이 그릴 것들이에요. <b>차트 범례의 칩을 눌러도</b> 켜고
        꺼져요 — 여기와 같은 값을 봐요.
      </TextBody>

      {/* 기준선 — **색은 없다.** 두 색은 오너가 확정한 값이라 고르는 대상이
          아니고, 여기서 정하는 것은 «그릴까» 하나다. 그래서 색 열이 없는
          한 줄이고, 그 차이가 곧 이 절과 아래 절의 차이다. */}
      <VStack gap={0.75}>
        <Text font="caption" as="span" color="fgMuted">
          기준선
        </Text>
        <HStack gap={1} flexWrap="wrap">
          <Chip
            size="xs"
            accessibilityLabel={`CD 91일 ${prefs.refs.cd ? '끄기' : '켜기'}`}
            start={
              <span
                className="sr-casedash"
                style={{ background: 'var(--sr-ref-cd)', opacity: prefs.refs.cd ? 0.9 : 0.3 }}
              />
            }
            active={prefs.refs.cd}
            {...CHIP_ACTIVE}
            onClick={() => ov.toggleRef('cd')}
          >
            CD 91일
          </Chip>
          <Chip
            size="xs"
            accessibilityLabel={`기준금리 ${prefs.refs.policy ? '끄기' : '켜기'}`}
            start={
              <span
                className="sr-casedash"
                style={{
                  background: 'var(--sr-ref-policy)',
                  opacity: prefs.refs.policy ? 0.9 : 0.3,
                }}
              />
            }
            active={prefs.refs.policy}
            {...CHIP_ACTIVE}
            onClick={() => ov.toggleRef('policy')}
          >
            기준금리
          </Chip>
        </HStack>
        <TextCaption as="span" color="fgMuted">
          %-단위 차트에서는 종목과 같은 축에, bp·가격 차트에서는 왼쪽에 자기 %축을
          달고 서요. 둘 다 끄면 그 축도 내려가요.
        </TextCaption>
      </VStack>

      <Text font="caption" as="span" color="fgMuted">
        이동평균
      </Text>
      <TextCaption as="span" color="fgMuted">
        창은 증권사 HTS 기본값과 같아요 — <b>5일=1주 · 10일=2주 · 20일=1개월 ·
        60일=1분기 · 120일=반기</b>.
      </TextCaption>

      {/* 같은 모양의 줄이 다섯이라 **머리를 한 번만** 적는다 — 줄마다 「색」을
          붙이면 라벨이 다섯 번 반복되고, 그게 CLAUDE.md 「얼라인」 2 가 설정
          패널에 대해 «고정폭 라벨 열» 을 말하는 이유다. 창 이름은 칩이 이미
          지고 있으므로 첫 열의 라벨은 칩 자신이다. */}
      <VStack gap={0.75}>
        <HStack gap={2} alignItems="flex-end">
          <Box width={MA_W_COL}>
            <Text font="caption" as="span" color="fgMuted" noWrap>
              창
            </Text>
          </Box>
          <Box width={MA_COLOR_COL}>
            <Text font="caption" as="span" color="fgMuted" noWrap>
              색
            </Text>
          </Box>
        </HStack>

        {windows.map((w) => {
          const on = prefs.shown.includes(w);
          const color = maColorOf(prefs, w);
          const warn = MA_COLOR_WARNING[color];
          return (
            <HStack key={w} gap={2} alignItems="center" flexWrap="wrap">
              <Box width={MA_W_COL} flexShrink={0}>
                <Chip
                  size="xs"
                  accessibilityLabel={`MA${w} ${on ? '끄기' : '켜기'}`}
                  start={
                    <span
                      className="sr-casedash"
                      style={{ background: maColorVar(color), opacity: on ? 1 : 0.3 }}
                    />
                  }
                  active={on}
                  {...CHIP_ACTIVE}
                  onClick={() => ov.toggle(w)}
                >
                  {`MA${w}`}
                </Chip>
              </Box>
              {/* 폭은 감싸는 `Box` 가 주고, 트리거를 그 끝까지 채우는 것은
                  `DROPDOWN_STYLES` 다 — 안 주면 «지금 값» 만큼만 넓어져 이 열이
                  줄마다 계단이 진다(CLAUDE.md 「얼라인」 7). */}
              <Box width={MA_COLOR_COL} flexShrink={0}>
                <Select
                  font="legal"
                  compact
                  styles={DROPDOWN_STYLES}
                  accessibilityLabel={`MA${w} 색`}
                  value={color}
                  onChange={(v) => ov.setColor(w, v as MaColorToken)}
                  options={MA_COLOR_TOKENS.map((c) => ({
                    value: c,
                    label: MA_COLOR_LABEL[c],
                  }))}
                />
              </Box>
              {warn ? (
                <Text font="caption" as="span" color="fgMuted">
                  {warn}
                </Text>
              ) : null}
            </HStack>
          );
        })}
      </VStack>

      <HStack>
        <Button
          variant="secondary"
          size="s"
          disabled={isDefault}
          onClick={() => ov.reset()}
        >
          기본값으로
        </Button>
      </HStack>
    </VStack>
  );
}
