'use client';

/* 만기물 × 주체 순매수 — 개정판의 왼쪽 표 [2026-12-03 · 깃발 `SAURON_DEMO_2026_12_03`].
 *
 * `FlowMatrix`(오늘의 표)를 **고치지 않고 옆에 세운다.** 깃발을 끄면 오늘과 한
 * 글자도 달라서는 안 되므로(그것이 이 레인의 계약이다), 저 파일에 손잡이를
 * 더하는 쪽은 길이 아니었다. 바뀐 것은 셋이고 나머지는 그 파일과 같은 클래스·
 * 같은 문법이다.
 *
 * ## ① 칸 색이 **백분위**다
 *
 * 오늘의 표는 칸에 색이 없다(글자만 방향색). 개정판은 「이 칸의 구간 합이 같은
 * 길이 창을 전 구간에서 굴린 분포의 몇 번째인가」로 배경을 칠한다 — 50 위는 빨강,
 * 아래는 파랑, 진하기는 50 에서의 거리다. 칠하는 부품은 **캐논**이다
 * (`table/tint.ts::flowPctTint`) — 그 램프가 이미 이 자(백분위)로 눈금이
 * 매겨져 있고, 새 색을 지으면 `guards/color-source` 가 맞게 잡는다.
 *
 * 백분위는 **서버가 낸다**(`flow.window_pct`). 화면이 재면 표와 그림이 다른
 * 분포를 보게 된다(§16).
 *
 * ## ② 20·30·50년이 **늘 한 줄**이다
 *
 * 오늘의 표는 토글로 접는다. 개정판의 만기물 손잡이가 일곱 칸(`전체·2년·3년·
 * 5년·10년·20년+·물가`)이라, 표의 줄과 손잡이의 칸이 **같아야** 「고른 줄이
 * 어느 칸인가」가 눈으로 이어진다. 합은 서버의 `fold` 줄이고 화면은 세 줄을
 * 빼고 그 줄을 끼우는 **고르기**만 한다(오늘의 표와 같은 규율).
 *
 * ## ③ 표가 **탭 정지 하나**다
 *
 * 오늘의 표는 칸마다 `<button>` 이라 탭 정지가 **일흔 개**다. CLAUDE.md
 * 「키보드와 접근성」 규칙 1 이 금지하는 바로 그 꼴이고, 이 리포에 그 실측
 * 판례가 있다(`terminal/apps/TableApp.tsx:34` — 「탭 348번」). 그래서 WAI-ARIA
 * grid 문법으로 다시 짰다: 탭 정지 한 칸 · 안에서는 화살표 · `Enter`/`Space`
 * 가 고른다 · 짚은 자리를 `aria-live` 한 줄이 읽는다.
 *
 * 캐논은 `table/InstrumentTable.tsx` 의 그 블록이다(roving tabindex + 복원).
 * 다른 것 하나: 저쪽은 줄만 움직이고 여기는 **칸**이라 축이 둘이다.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Box, VStack } from '@coinbase/cds-web/layout';
import { Text } from '@coinbase/cds-web/typography';

import { fmtJo } from '@/lib/format';
import { directionClass, flowPctTint } from '@/table/tint';
import { ThHelp } from '@/ui/ThHelp';

import type { CashTenor, FlowMatrixBoard } from './api';

/** 「발행」 열은 **방향색도 틴트도 안 받는다**.
 *
 *  공급은 늘 양수라 칠하면 표가 한쪽 색으로 기울고, 그 옆 주체 칸의 빨강·파랑이
 *  안 읽힌다. 공급은 **크기**이지 방향이 아니다(오늘의 표와 같은 판단). */
function supplyText(v: number): string {
  return fmtJo(v).replace('+', '');
}

/** 표가 그리는 한 줄 — 서버의 줄 하나 + 「고르면 어느 만기물인가」. */
type Line = {
  key: string;
  label: string;
  supply: number;
  cols: Record<string, number>;
  pct?: Record<string, number | null>;
  /** 이 줄을 고르면 서버에 보낼 만기물. 합계 줄은 `ALL`, 접은 줄은 `LONG`. */
  pick: CashTenor;
};

/** 서버의 줄들을 **접은 차례**로 — 산술이 한 줄도 없다(고르기만 한다). */
export function foldedLines(matrix: FlowMatrixBoard): Line[] {
  const fold = matrix.fold ?? null;
  const hidden = new Set<string>(fold?.of ?? []);
  const rows: Line[] = matrix.rows.flatMap((r): Line[] => {
    if (!fold || !hidden.has(r.key)) {
      return [{ ...r, pick: r.key }];
    }
    /* 접힌 세 줄 중 **첫 줄 자리**에 합산 줄을 끼운다 — 차례가 만기물 순서를
       지켜야 손잡이의 칸 순서와 같다. */
    return r.key === fold.of[0]
      ? [{ ...fold, key: fold.key, pick: fold.key as CashTenor }]
      : [];
  });
  return [...rows, {
    key: '__total', label: matrix.total.label, supply: matrix.total.supply,
    cols: matrix.total.cols, pct: matrix.total.pct, pick: 'ALL' as CashTenor,
  }];
}

export function FlowDemoMatrix({
  matrix, tenor, picked, onPick, unitWord, fmt,
}: {
  matrix: FlowMatrixBoard;
  /** 지금 그림에 선 만기물 — 그 줄이 `data-pick` 으로 표시된다. */
  tenor: CashTenor;
  /** 지금 그림에 선 주체 열쇠. */
  picked: string | null;
  onPick: (tenor: CashTenor, subject: string) => void;
  /** 칸 옆에 붙는 단위 말 — 툴팁이 쓴다(열 머리는 제목이 진다). */
  unitWord: string;
  fmt: (v: number) => string;
}) {
  const cols = matrix.cols;
  const lines = useMemo(() => foldedLines(matrix), [matrix]);

  /* ── roving tabindex — 표 전체가 탭 정지 **한 칸** ──────────────────────
     커서는 (줄, 열) 두 수다. 고른 칸이 있으면 거기서 시작한다 — 탭으로 들어온
     사람이 보고 있던 자리에서 화살표를 시작해야 한다. */
  const at0 = lines.findIndex((l) => l.pick === tenor);
  const ac0 = cols.findIndex((c) => c.key === picked);
  const [cur, setCur] = useState<{ r: number; c: number }>({
    r: at0 < 0 ? 0 : at0, c: ac0 < 0 ? 0 : ac0,
  });
  const host = useRef<HTMLDivElement | null>(null);
  /** 화살표가 부른 이동만 초점을 옮긴다 — 마우스로 고른 뒤 초점이 튀면 안 된다. */
  const want = useRef(false);

  const r = Math.min(cur.r, lines.length - 1);
  const c = Math.min(cur.c, cols.length - 1);

  useEffect(() => {
    if (!want.current) return;
    want.current = false;
    host.current?.querySelector<HTMLElement>('td[data-cursor]')?.focus({ preventScroll: false });
  }, [r, c]);

  const move = useCallback((dr: number, dc: number) => {
    want.current = true;
    setCur((p) => ({
      r: Math.min(Math.max(0, p.r + dr), lines.length - 1),
      c: Math.min(Math.max(0, p.c + dc), cols.length - 1),
    }));
  }, [lines.length, cols.length]);

  const onKey = useCallback((e: React.KeyboardEvent) => {
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); return move(1, 0);
      case 'ArrowUp': e.preventDefault(); return move(-1, 0);
      case 'ArrowRight': e.preventDefault(); return move(0, 1);
      case 'ArrowLeft': e.preventDefault(); return move(0, -1);
      case 'Home': e.preventDefault(); want.current = true; return setCur({ r, c: 0 });
      case 'End': e.preventDefault(); want.current = true;
        return setCur({ r, c: cols.length - 1 });
      case 'Enter':
      case ' ': {
        /* Space 의 기본 동작은 «한 화면 스크롤» 이라 막는다(캐논과 같은 까닭). */
        e.preventDefault();
        const line = lines[r];
        const col = cols[c];
        if (line && col) onPick(line.pick, col.key);
        return;
      }
      default: return;
    }
  }, [move, lines, cols, r, c, onPick]);

  /** 짚은 칸을 **말로** — 캔버스가 아니어도 2차원 이동은 소리가 안 난다
   *  (CLAUDE.md 키보드 규칙 7 의 그 자리). */
  const say = (() => {
    const line = lines[r];
    const col = cols[c];
    if (!line || !col) return '';
    const v = line.cols[col.key] ?? 0;
    const p = line.pct?.[col.key] ?? null;
    return `${line.label} ${col.label} ${fmt(v)}${unitWord}`
      + (p == null ? '' : ` · 같은 길이 창 중 ${Math.round(p)} 백분위`);
  })();

  return (
    <Box as="div" display="block" width="100%" height="100%"
      ref={host} onKeyDown={onKey} className="sr-rv-rank-fill">
      <div className="sr-rv-rank-scroll">
        <table className="sr-rv-table sr-rv-divided">
          <thead>
            <tr>
              <th className="sr-rv-th sr-rv-left">만기물</th>
              <th className="sr-rv-th">
                <ThHelp
                  font="inherit"
                  label="발행"
                  help="그 만기물의 경쟁 낙찰에 비경쟁 인수를 더하고 매입(바이백)을 뺀 수예요. 고른 구간의 합이고, 공급은 크기라서 방향색을 안 칠해요."
                />
              </th>
              {cols.map((col) => (
                <th key={col.key} className="sr-rv-th">
                  {/* ★열 머리가 **버튼이 아니다** — 표가 탭 정지 하나이므로
                      (머리 §③) 여기 버튼을 두면 열마다 탭 정지가 또 생긴다.
                      「그 주체 전체」는 합계 줄의 그 칸이 같은 일을 한다. */}
                  <span className="sr-rv-stack">
                    <span className="sr-rv-name">{col.label}</span>
                    {/* ★가정이 섞인 열은 **표 안에서** 구별된다 [OWNER 2026-10-20].
                        PD 를 켜면 은행 3년물이 +12.9 → +27.8조가 되는데, 표에
                        표식이 없으면 「은행이 3년을 27.8조 담았다」로 읽힌다. */}
                    {col.pd ? <span className="sr-rv-sub">PD 포함</span> : null}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map((line, ri) => (
              <tr
                key={line.key}
                className={line.key === '__total' ? 'sr-rv-row sr-rv-total' : 'sr-rv-row'}
                data-pick={line.pick === tenor || undefined}
              >
                <td className="sr-rv-td sr-rv-left">
                  <span className="sr-rv-name">{line.label}</span>
                </td>
                <td className="sr-rv-td">
                  <Text as="span" font="inherit" color="fgMuted">{supplyText(line.supply)}</Text>
                </td>
                {cols.map((col, ci) => {
                  const v = line.cols[col.key] ?? 0;
                  const p = line.pct?.[col.key] ?? null;
                  const on = line.pick === tenor && col.key === picked;
                  const cursor = ri === r && ci === c;
                  return (
                    <td
                      key={col.key}
                      className="sr-rv-td"
                      /* 짚기와 고르기는 **다른 모양**이다(키보드 규칙 2) —
                         짚은 칸은 초점 링, 고른 칸은 윤곽선. */
                      data-cursor={cursor || undefined}
                      data-pick={on || undefined}
                      tabIndex={cursor ? 0 : -1}
                      aria-current={on ? 'true' : undefined}
                      /* ★칸마다 **네이티브 `title`** 이다 — 일흔 칸에 팝오버
                         기계를 하나씩 달지 않는다(`ui/ThHelp` 머리의 그 판단).
                         열 머리 몇 개만 CDS `Tooltip` 을 쓴다. */
                      title={`${line.label} ${col.label} · ${fmt(v)}${unitWord}`
                        + (p == null
                          ? ' · 구간이 「전체」라 백분위를 못 재요'
                          : ` · 제 역사의 같은 길이 창 중 ${Math.round(p)}번째 백분위`)
                        + (col.pd ? ' · PD 인수 가정이 더해진 칸이에요' : '')}
                      onClick={() => {
                        setCur({ r: ri, c: ci });
                        onPick(line.pick, col.key);
                      }}
                      style={{
                        ...flowPctTint(p),
                        /* 고른 칸의 윤곽 — 틴트와 **같은 상자**에 적는다. 따로
                           적으면 한쪽이 다른 쪽을 덮는다(React 가 style 객체를
                           합치지 않는다). 색은 토큰이다. */
                        ...(on
                          ? { outline: '2px solid var(--color-fg)', outlineOffset: '-2px' }
                          : null),
                      }}
                    >
                      <span className={directionClass(v)}>{fmt(v)}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {/* 짚은 칸을 읽어 주는 줄 — 보이지 않는다(`.sr-a11y-only`). */}
        <VStack className="sr-a11y-only" aria-live="polite">{say}</VStack>
      </div>
    </Box>
  );
}
