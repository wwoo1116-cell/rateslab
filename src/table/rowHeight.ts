/**
 * THE row height. One number, one edit, one visible effect.
 *
 * 60 px [OWNER 2026-08-13], carrying a two-line name cell (instrument + its
 * tenor/curve position). The previous value was 48 — v1's shipped single-line
 * row — and it was chosen before there was a second line to fit.
 *
 * ── Why 60 and not a tuned number ───────────────────────────────────────────
 * It is not hand-picked. CDS's recommended cell density is
 * `spacingVariant="condensed"`: padding `--space-1` top and bottom, no
 * min-height, so the row is exactly its content plus that padding. With CDS's
 * own scale (`space[1]` = 8) a two-line stack computes to
 *
 *     title (body, line-height 24) + description (label2, line-height 20) = 44
 *     + 8 top + 8 bottom                                                  = 60
 *
 * So 60 is what CDS's recommended variant produces for the row this product
 * actually needs; the design mockup landed at 58 independently, which is the
 * same row. `normal` (80) and `compact` (40) are both deprecated in CDS 9.15
 * and neither fits a two-line rates row.
 *
 * ── Why it is declared rather than allowed to add up ────────────────────────
 * Virtualization makes this mandatory rather than merely preferable: spacer
 * heights above and below the rendered window are computed from it, so a row
 * that is not exactly this tall makes the scrollbar lie. The row declares the
 * height explicitly and `guards/virtualization.test.tsx` holds it to a finite
 * number, so tuning the space scale cannot silently drift the two apart.
 *
 * ── The number, verified in the running app rather than derived ─────────────
 * The declared height is a MINIMUM as far as the DOM is concerned, so it is only
 * honest if the cell's NATURAL height is not above it. Measured live, with the
 * inline height removed so the content spoke for itself:
 *
 *     name stack            36   (label1 line-height 20 + legal line-height 16)
 *     CDS inner cell pad    12   (--space-1 ×2)
 *     CDS outer cell pad    12   (--space-1 ×2)
 *                          ───
 *     natural content box   60   ← exactly ROW_H, no headroom spent and none owed
 *
 * CDS nests TWO paddings inside a `TableCell`, which is why this lands on 60
 * with `sauronTheme.space['1'] = 6` rather than CDS's 8 — at 8 the same stack
 * would be 68. The arithmetic in the block above (CDS `condensed` = 44 + 16)
 * predicts the same 60 from CDS's own scale by a different route.
 *
 * ── Known, and PRE-EXISTING: the row's RECT is 60.5, not 60 ─────────────────
 * `getBoundingClientRect()` reports 60.5–61 because `Table variant="ruled"`
 * draws a 1px rule under each row under `border-collapse: collapse`, and half
 * of that shared border falls inside each neighbour's box. The content box is
 * exactly 60; the rule is the remainder.
 *
 * The virtualiser estimates 60 and does not measure elements, so spacer
 * arithmetic accumulates that half pixel — about 38px over 77 rows, which makes
 * the scrollbar slightly optimistic and breaks nothing. This is not new at 60:
 * at the previous 48 the rect was 48.5 for the same reason. Fixing it means
 * either a fractional ROW_H (which is not uniform — the first and last rows
 * carry a different share of the collapsed border) or giving up the rule, and
 * neither is worth doing silently.
 *
 * **This is the owner's dial.** Change this number and the table changes
 * density; nothing else needs to move.
 */
export const ROW_H = 60;

/** The header is its own height — sticky, and not part of the virtual window. */
export const HEADER_H = 40;

/**
 * 표 **아래** 알림 줄의 높이 [2026-12-08].
 *
 * 「N개 열이 폭에 맞춰 숨었어요」·「정렬 키가 없는 종목 N개」가 서는 줄이다.
 * 이 수가 **선언돼야 하는** 까닭은 `ROW_H` 와 같다: 부르는 쪽은 `height` 가
 * 컴포넌트의 높이라고 믿고 카드 높이를 거기서 빼는데, 알림 줄이 그 밑에 더
 * 서면 컴포넌트가 `height` 보다 높아지고 카드는 `overflow: hidden` 이라
 * **넘친 만큼을 조용히 자른다**. 실측 2026-12-08(1920×911): 백테스트 종목군
 * 여덟 탭이 라이트·다크 양쪽에서 8px 잘려 있었고, 잘린 것이 바로 이 알림이었다.
 *
 * 24 = CDS caption 줄상자 16 + `paddingY={0.5}` 양쪽 4+4. 내용이 자라서 규약을
 * 깨지 않게 **줄에 직접 박고** 같은 수를 스크롤 통에서 뺀다. 알림이 없으면
 * 줄을 아예 안 그리므로 그 화면은 한 픽셀도 잃지 않는다.
 */
export const FOOT_H = 24;

/** How many rows to render beyond the visible window. Small enough that the node
 * count stays viewport-bound, large enough that a fast scroll does not show gaps. */
export const OVERSCAN = 8;

/**
 * 읽기 전용 **조밀 표**의 행 높이 [2026-12-03].
 *
 * `ROW_H`(60) 는 두 줄 이름칸을 안는 **제품 표**의 높이다. Portfolio Trading 의
 * 비교 표는 그 높이를 못 쓴다 — 지시가 **1920×911 한 화면 · 창/패널 가로
 * 스크롤 금지**이고, 그 표에 변형 둘 + 슬리브 셋이 서는데 60px 이면 오른쪽
 * 카드의 차트·폭포가 화면 밖으로 밀린다(실측 2026-12-03).
 *
 * ## 왜 32 이고, 왜 `CONTROL_H` 가 아닌가
 *
 * 32 는 **WCAG 2.2 §2.5.8 의 24px 을 넘는 가장 가까운 눈금**이다. 이 표의 행은
 * **누른다**(오른쪽 그림에 겹쳐 그린다) — 그래서 24 미만으로 못 내린다.
 * `ui/controlHeight.CONTROL_H` 도 32 지만 **같은 수를 쓰는 다른 뜻**이다(저쪽은
 * 컨트롤 등고). 거기서 가져다 쓰면 컨트롤 높이를 바꾸는 날 표가 같이 움직인다.
 * ⇒ 수는 같아도 **자리는 여기**다. 행 높이는 이 파일이 소유한다.
 *
 * ⚠이 상수를 쓰는 표에 **두 줄 이름칸**을 넣으면 안 된다 — 32px 에 두 줄이 안
 *  들어간다. 두 줄이 필요하면 `ROW_H` 를 쓰고 레이아웃을 다시 재라.
 */
export const DENSE_ROW_H = 32;
