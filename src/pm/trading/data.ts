/* Portfolio Trading 이 읽는 적재물 — **갈아 끼우는 자리 한 곳** [2026-12-03].
 *
 * 면은 엔진을 안 부른다(지시). 두 모드가 각각 JSON 하나를 읽고, 그 임포트가
 * 여기 두 줄에 모여 있다 — 통합날 고칠 곳이 **이 파일뿐**이라는 뜻이다.
 *
 * ## 지금 둘 다 구워진 것에서 온다
 *
 * 2026-12-03 오후에 시뮬도 `src/data/portfolio-sim.json` 으로 옮겼다(손으로 지은
 * 픽스처는 레이아웃을 **가짜 크기**로 시험하게 한다). `__fixtures__/sim.json` 은
 * 그래서 지웠다 — 아무도 안 읽는 145KB 가 남아 있으면 다음 사람이 「어느 쪽이
 * 정본인가」를 먼저 물어야 한다.
 *
 * ## 아직 안 맞는 칸 넷 [개정 2판 · 통합 대기]
 *
 * `types.ts` 는 **동결된 개정 스키마**를 적는다 — `Waterfall.bars` ·
 * `Variant.dv01`/`riskScale` · `SimScenario.dv01`/`riskScale`, 조합은 `'A'`·`'C'`.
 * 지금 서 있는 JSON 은 그 넷이 **없는** 옛 모양이고, 그래서 두 면이 그 자리에서
 * 「한 줄의 말」로 선다(`Dv01Area` 의 그 빈 상태). 적재물이 다시 구워지면 화면은
 * 손 안 대고 채워진다.
 *
 * 그 항등식들은 `guards/portfolio-trading-schema.test.tsx` 가 **적재물을 갈아
 * 끼워서** 미리 잰다 — 옛 JSON 으로만 재는 가드는 통합날 깨질 것을 못 본다.
 */

import backtestJson from '@/data/portfolio-backtest.json';
import simJson from '@/data/portfolio-sim.json';

import type { Backtest, Simulation } from './types';

/* JSON 임포트의 추론 타입은 리터럴까지 들어와 다루기 나쁘다 — 캐스트는 **여기
   한 번**이고, 그래서 두 면이 같은 타입을 본다(`types.ts` 머리의 그 근거). */
export const BT = backtestJson as unknown as Backtest;
export const SIM = simJson as unknown as Simulation;

/* ── 굽는 쪽 산문의 **음수 기호** 한 자리 [2026-12-03 D8] ──────────────────
 *
 * `pf0sim/shock.py::shock_copy` 가 Bull 의 충격을 「지평 끝 -50bp」로 적는다 —
 * **ASCII 하이픈**이고, 이 제품의 음수는 U+2212 다(`fmt::MINUS`). 같은 화면의
 * 모든 수가 U+2212 라서 눈으로는 거의 안 보이는 어긋남이고, 그래서
 * `guards/portfolio-trading-glyph` 가 그것을 수로 잡는다.
 *
 * ⚠**뿌리는 그 파일 한 글자**인데 `backend/scripts/pf0sim/**` 는 다른 레인
 *  소유다(W-P2) — 그래서 고치지 않고 **읽는 자리에서 한 번** 바꾼다. 그쪽이
 *  고쳐지면 이 블록은 지운다(그때는 아무 일도 안 하는 코드가 된다).
 *
 * 범위를 `shock` 한 칸으로 좁힌 까닭: 적재물 전체를 훑어 바꾸면 날짜·식별자까지
 * 손댈 위험이 있고(「2026-12-03」의 하이픈은 맞는 자리다), 지금 어긋난 칸은
 * 실측으로 이 하나다. 새로 생기면 가드가 먼저 빨개진다. */
const ASCII_NEG = /(^|[\s(])-(\d)/g;
for (const combo of Object.values(SIM.combos)) {
  for (const sc of combo.scenarios) {
    sc.shock = sc.shock.replace(ASCII_NEG, '$1−$2');
  }
}

/** **오늘 밤의 go/no-go 한 자리** [오너 2026-12-03 — 20:00 KST].
 *
 * 시뮬 배분기 수리가 20:00 까지 검증되지 않으면 **시뮬 모드를 통째로 감추고**
 * Portfolio 탭은 백테스트만 싣는다. 그 결정을 20:00 에 «코드를 쓰면서» 내리지
 * 않도록, 지금 미리 분기를 세워 두고 그날 밤에는 이 **한 글자**만 뒤집는다.
 *
 * `false` 면:
 *   · 모드 스위치가 **안 그려진다**(비활성이 아니라 부재다 — 죽은 손잡이는
 *     손잡이가 없는 것보다 나쁘다)
 *   · 화면이 백테스트를 바로 세운다 · 제목은 그대로 「Portfolio Trading」
 *   · 시뮬 적재물을 **아무도 안 읽는다** — 낡거나 깨진 `portfolio-sim.json` 이
 *     화면을 못 망친다
 *
 * ★**한계 하나**(정직하게): 위 임포트는 정적이라, JSON 이 **아예 지워지면** 이
 *  깃발과 무관하게 빌드가 깨진다. 깃발이 막아 주는 것은 「내용이 틀렸거나
 *  낡았을 때」다. 파일을 지우는 것은 통합 쪽에서 안 할 일이라 거기까지 코드를
 *  더 쓰지 않았다 —
 *  shortcut: 파일 부재는 못 막는다, 적재물을 지울 계획이 서면 `SimulationView`
 *  를 `React.lazy` 로 떼어 낸다. */
export const SIM_READY = true;
