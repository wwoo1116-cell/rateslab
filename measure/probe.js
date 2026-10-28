/* 브라우저 «안»에서 도는 자. `measure.mjs` 가 이 파일을 읽어 그대로 주입한다 —
 * 그래서 바깥 변수를 못 쓴다.
 *
 * ★ 왜 브라우저인가: jsdom 에는 **배치 엔진이 없다**(`getBoundingClientRect` 가
 *   0 을 준다). 「컨트롤이 한 행에 32 로 섰나」·「nowrap 라벨이 이웃을 덮나」·
 *   「틴트 위 대비가 4.5 를 넘나」는 «그려 봐야» 아는 사실이고, `guards/` 123개는
 *   전부 소스 «글자»만 본다.
 *
 * ★★ 이 리포의 캐논이 **실측을 직접 요구하는** 자리가 셋이다. 지금껏 그 셋을
 *   사람이 눈으로만 봤다:
 *     · 얼라인 §6 「새 행·새 카드를 만들면 스크린샷으로 실측한다 — 눈이 마지막 가드다」
 *     · 얼라인 §7 ⚠ 「새 컨트롤을 칸에 더할 때는 **상자 폭과 컨트롤 폭을 따로 재라**
 *       — 같을 것이라 믿지 말 것」
 *     · 말줄임 §3 「잘림의 사촌인 **글자 겹침**도 같은 등급의 결함이다 … 최장
 *       라벨이 들어가는지 **실측**하고」
 */
globalThis.__sauronProbe = function () {
  const out = {};

  /* ★★★ `color(srgb r g b / a)` 는 성분이 **0~1** 이고 `rgb()` 는 **0~255** 다.
     한 정규식으로 읽으면 밝은 색이 검정이 되어 **없는 결함**을 보고한다.
     이 코퍼스에서 네 번째로 밟은 함정이고(2026-10-21 · 10-27 · 10-28 ×2),
     `color-mix()` 의 결과가 전부 이 표기라 틴트를 재는 길은 **항상** 여기를 지난다.
     그래서 아래에 자기검사를 둔다 — 되살아나면 측정 전에 빨개진다. */
  function parse(c) {
    const s = String(c).match(
      /^color\(srgb\s+([\d.eE+-]+)\s+([\d.eE+-]+)\s+([\d.eE+-]+)(?:\s*\/\s*([\d.eE+-]+))?\)/,
    );
    if (s) return [+s[1] * 255, +s[2] * 255, +s[3] * 255, s[4] === undefined ? 1 : +s[4]];
    const m = String(c).match(/[\d.]+/g);
    if (!m) return [0, 0, 0, 0];
    return [+m[0], +m[1], +m[2], m[3] === undefined ? 1 : +m[3]];
  }
  const lin = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const L = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const ratio = (a, b) => {
    const [x, y] = [L(parse(a)), L(parse(b))].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  /** 투명한 면을 그대로 재면 검정으로 읽힌다 — 선 면을 찾아 올라간다. */
  function solidBg(el) {
    let n = el;
    while (n) {
      const c = getComputedStyle(n).backgroundColor;
      if (parse(c)[3] > 0.95) return c;
      n = n.parentElement;
    }
    return getComputedStyle(document.body).backgroundColor;
  }

  /* ── ⓪ 재는 쪽을 먼저 잰다 ───────────────────────────────────────────
     두 표기가 같은 흰색을 가리키므로 셋 다 21 이어야 한다. 0~1 을 0~255 로
     읽는 결함이 되살아나면 srgb 쪽이 1.0x 로 떨어져 즉시 드러난다. */
  out.selfTest = {
    rgb: +ratio('rgb(255,255,255)', 'rgb(0,0,0)').toFixed(2),
    srgb: +ratio('color(srgb 1 1 1)', 'color(srgb 0 0 0)').toFixed(2),
    mixed: +ratio('color(srgb 1 1 1)', 'rgb(0,0,0)').toFixed(2),
  };

  /**
   * ★ 「보인다」는 치수가 0 이 아닌 것만으로는 안 된다. 두 가지가 더 있다:
   *   · `.sr-a11y-only` — 1px·overflow:hidden 의 스크린리더 전용. **잘리는 게 목적**이다.
   *     첫 판에서 이것을 「잘린 글자 3곳」으로 보고했다(거짓 경보).
   *   · `opacity: 0` — 접힌 바닥 띠처럼 아직 안 보이는 것. 못 보는 것을 누르라고
   *     요구할 수 없다. 첫 판에서 `.sr-strip-handle` 을 과녁 미달로 보고했다(거짓 경보).
   */
  const hidden = (el) => {
    if (el.closest('.sr-a11y-only')) return true;
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden' || s.display === 'none') return true;
    if (parseFloat(s.opacity) === 0) return true;
    return false;
  };
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && !hidden(el);
  };
  const rel = (el) => {
    const id = el.id ? `#${el.id}` : '';
    const cls = typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/)[0] ?? ''}` : '';
    return `${el.tagName.toLowerCase()}${id}${cls}`.slice(0, 48);
  };

  /* ── ① 말줄임 — 선언과 «실제로 잘린 것» 둘 다 ──────────────────────
     캐논 「말줄임 절대 금지」. `guards/no-ellipsis.test.ts` 는 소스의 선언을
     보지만, 글자가 **실제로** 잘렸는지는 그려 봐야 안다. */
  /**
   * ★ 선언과 «실제로 잘린 것»을 가른다.
   *   첫 판에서 선언을 전부 실패로 셌는데, 걸린 것이 `<p>전체</p>` 하나였고
   *   `scrollWidth === clientWidth` 라 **아무것도 안 잘리고 있었다**. 게다가
   *   클래스가 `block-bvmbflj` 꼴 — **CDS 가 생성한 CSS** 이지 앱 소스가 아니다.
   *   앱 소스의 선언은 `guards/no-ellipsis.test.ts` 가 이미 범주적으로 막는다
   *   (「허용 목록은 없다」). 그 가드가 **못 보는 것이 벤더 CSS** 이고, 그래서
   *   여기서는 **보고**한다 — 실패로 올리는 것은 「실제로 잘린 글자」쪽이다.
   *   어제 Salt 목업에서 `Dropdown` 이 똑같이 말줄임을 걸고 있었다.
   */
  out.vendorEllipsis = [...document.querySelectorAll('*')]
    .filter((el) => vis(el) && getComputedStyle(el).textOverflow === 'ellipsis')
    .map((el) => `${rel(el)} :: ${(el.textContent || '').trim().slice(0, 18)}`)
    .slice(0, 12);
  out.clipped = [...document.querySelectorAll('*')]
    .filter((el) => {
      if (!vis(el) || el.children.length > 0) return false;
      const s = getComputedStyle(el);
      if (s.overflow === 'visible' && s.overflowX === 'visible') return false;
      return el.scrollWidth > el.clientWidth + 1;
    })
    .map((el) => `${rel(el)} :: ${el.textContent.trim().slice(0, 24)}`)
    .slice(0, 12);

  /* ── ② 글자 겹침 — 캐논이 「잘림의 사촌」이라 부른 것 ────────────────
     고정폭 상자 안의 nowrap 라벨이 이웃 칸 위로 넘치는 것. 형제끼리 가로로
     겹치는지 본다(세로 겹침은 정상적인 레이어가 많아 제외). */
  /**
   * ★★ 범위를 두 번 좁혔다 — 첫 판에서 `[class*="row"]` 로 행을 골랐더니 **CDS 의
   *   원자 클래스**(`flex-ff5rfy6` 류)가 전부 「행」으로 잡혔고, 탭 표시자처럼
   *   **겹치는 것이 설계인** 형제를 「205px 덮는다」로 보고했다(Main·Simulation·
   *   Setting·Lab 모델 네 화면, 2026-10-28). 캐논이 말하는 겹침은
   *   「**nowrap 텍스트가 이웃 «칸» 위로 넘치는 것**」이라 둘을 좁힌다:
   *     · 행은 진짜 `<tr>` 과 이 앱이 이름 붙인 `.sr-*` 줄만
   *     · 흐름 밖에 선 형제(absolute·fixed·sticky)는 겹치는 것이 정상이라 뺀다
   */
  function overlaps() {
    const bad = [];
    const rows = document.querySelectorAll('tr, [class^="sr-"], [class*=" sr-"]');
    const inFlow = (el) => {
      const p = getComputedStyle(el).position;
      return p === 'static' || p === 'relative';
    };
    for (const row of rows) {
      /* ★★ SVG 안은 재지 않는다. `<g>`·`<rect>`·`<circle>`·`<text>` 는 **겹치는 것이
         그리는 방식**이다 — 첫 판에서 Strategy 의 분포 그림과 /terminal 의 배선도를
         「134px 덮는다」로 보고했다(2026-10-28). 캐논이 말하는 겹침은
         「nowrap 텍스트가 이웃 **칸** 위로 넘치는 것」이고 그건 HTML 배치의 일이다.
         그림이 글자를 가리는지는 다른 검사이지 이 검사가 아니다. */
      if (row.closest('svg')) continue;
      const kids = [...row.children].filter((k) => vis(k) && inFlow(k) && !(k instanceof SVGElement));
      for (let i = 0; i + 1 < kids.length; i++) {
        const a = kids[i].getBoundingClientRect();
        const b = kids[i + 1].getBoundingClientRect();
        /* ★★★ 「가로로 나란히 선」 형제만 본다.
           첫 조건은 `a.right > b.left` 였는데, **세로로 쌓인 형제는 거의 항상
           그렇다** — 표(bottom 636) 아래에 블록(top 636)이 오면 right 1127 >
           left 41 이라 「1116px 덮는다」가 된다(2026-10-28 실측). 겹침이 뜻을
           가지려면 **같은 줄에** 서 있어야 하므로, 세로가 서로의 절반 넘게
           겹칠 때만 가로 침범을 따진다. */
        const vOverlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        const sameRow = vOverlap > Math.min(a.height, b.height) * 0.6;
        if (sameRow && a.right > b.left + 1)
          bad.push(`${rel(kids[i])} 가 ${rel(kids[i + 1])} 를 ${Math.round(a.right - b.left)}px 덮는다`);
      }
    }
    return bad.slice(0, 12);
  }
  out.overlap = overlaps();

  /* ── ③ 컨트롤 행 등고 32 — 캐논 얼라인 §1 ───────────────────────────
     한 행에 선 컨트롤들의 높이가 한 수여야 한다. 소스 가드(control-parity)는
     상수를 보지만, 실제로 32 로 «섰는지»는 그려 봐야 안다. */
  const CONTROL = 'button, input, select, [role="combobox"], [role="button"], .sr-pillbtn';
  out.controlHeights = [
    ...new Set(
      [...document.querySelectorAll(CONTROL)]
        .filter(vis)
        .map((el) => Math.round(el.getBoundingClientRect().height)),
    ),
  ].sort((a, b) => a - b);

  /* ── ④ 24px 과녁 — 캐논 키보드 §6 (WCAG 2.2 §2.5.8) ─────────────────
     「그림을 키우지 말고 판정만 넓힌다」이므로 상자가 아니라 **판정**을 잰다.
     ::after/::before 로 덧댄 투명 판정의 음수 inset 을 더한다. */
  function hitHeight(el) {
    const r = el.getBoundingClientRect();
    let grow = 0;
    for (const pseudo of ['::after', '::before']) {
      const a = getComputedStyle(el, pseudo);
      if (!a || a.content === 'none') continue;
      for (const side of ['top', 'bottom']) {
        const n = parseFloat(a[side]);
        if (Number.isFinite(n) && n < 0) grow += -n;
      }
    }
    return r.height + grow;
  }
  /**
   * ★★ §2.5.8 에는 **간격 예외**가 있다 — 24px 보다 작아도, 그 과녁을 중심으로 한
   *   지름 24px 원이 **다른 과녁의 원과 안 겹치면** 통과한다.
   *   `guards/hit-target.test.ts` 는 그 예외를 «산문으로 주장»할 수밖에 없었다
   *   (「실측 1920×12 … 24px 원이 아무것과도 안 겹친다」). 소스로는 겹침을 못 재서다.
   *   **하네스는 그 주장을 실제로 잰다.** 가드가 적어 둔 예외가 아직 참인지
   *   화면이 바뀐 뒤에도 기계가 확인하는 자리가 생긴다.
   */
  /**
   * ★★★ **과녁은 «닿을 수 있어야» 과녁이다** (2026-10-28 오후 · 증거로 고침).
   *
   * 2.5.8 이 재라는 것은 「포인터 동작을 **받아 주는** 화면 영역」이다. 그런데
   * `vis()` 는 「폭·높이 > 0 이고 visibility 가 hidden 이 아니다」만 본다 —
   * 그래서 다음 둘을 과녁으로 셌다:
   *
   *   · **뷰포트 밖**의 것(스크롤해서 안 보이는 표 머리·행). 실측: MR 표의
   *     「진입」 앵커와 그 아래 `tr` 이 중심거리 2.7px 로 겹친다고 나왔는데,
   *     둘의 중심에서 `elementFromPoint` 가 **둘 다 null** 이었다 — 화면 밖이라
   *     그 자리엔 애초에 아무것도 안 눌린다.
   *   · **떠 있는 창 뒤**에 깔린 페이지. 실측(`창 · 포트 다리추가` @1152):
   *     과녁 69 중 **27 이 닿지 않고 27/27 이 창 밖**이었다. 「장부 초기화」
   *     알약(32px)은 아홉 점 중 **0/9** 가 자기에게 간다 — 창이 덮고 있다.
   *
   * 그 27 이 간격 계산의 **이웃**으로 들어가서, 실패가 **스크롤 위치와 열린
   * 창에 따라 달라졌다.** 1152 의 실패 넷이 그것이었다.
   *
   * ⚠ **빼기만 하면 진짜 결함을 숨긴다** — 「같은 층의 컨트롤이 컨트롤을 덮는」
   *   것은 실제 결함이고, 그것도 여기서 「닿지 않음」으로 나온다. 그래서 둘을
   *   가린다: 덮는 것이 **떠 있는 층**(`.sr-window` · `[role="dialog"]` ·
   *   `[role="tooltip"]` · 포털 컨테이너) 안이면 당연한 것이라 보고만 하고,
   *   **아니면 실패로 올린다**(`out.coveredSameLayer`). 재는 범위를 줄이면서
   *   검사 하나를 **더** 세우는 쪽이다.
   */
  const OVERLAY = '.sr-window, [role="dialog"], [role="alertdialog"], [role="tooltip"], [data-cds-portal], #cds-portal';
  function reachInfo(el) {
    const r = el.getBoundingClientRect();
    if (r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth)
      return { ok: false, why: 'viewport', by: null };
    let by = null;
    for (const [fx, fy] of [[0.5, 0.5], [0.25, 0.5], [0.75, 0.5], [0.5, 0.25], [0.5, 0.75]]) {
      const x = r.left + r.width * fx;
      const y = r.top + r.height * fy;
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      const hit = document.elementFromPoint(x, y);
      if (hit && (hit === el || el.contains(hit) || hit.contains(el))) return { ok: true, why: null, by: null };
      if (hit && !by) by = hit;
    }
    return { ok: false, why: 'covered', by };
  }

  const allTargets = [...document.querySelectorAll('button, a[href], [role="button"], [tabindex]:not([tabindex="-1"])')]
    .filter(vis)
    .map((el) => ({ el, r: el.getBoundingClientRect(), reach: reachInfo(el) }));

  const targets = allTargets.filter((t) => t.reach.ok);

  /** 닿지 않는 과녁 — 보고만 한다(위 ⚠ 의 앞쪽).
   *  ★ 목록은 12개로 자르므로 **참값은 따로 센다** — 자른 길이를 수로 쓰면
   *    「12건」이 천장에 붙어 버린다(실측 2026-10-28: 심은 결함 시험에서 ①과 ③이
   *    둘 다 12 로 나와 늘어난 하나가 안 보였다). */
  const unreachable = allTargets.filter((t) => !t.reach.ok);
  out.unreachableCount = unreachable.length;
  out.unreachableTargets = unreachable
    .map((t) => `${rel(t.el)} (${t.reach.why === 'viewport' ? '뷰포트 밖' : '덮여 있다'})`)
    .slice(0, 12);

  /**
   * 떠 있는 층이 아닌 것에 덮인 과녁 — **보고만 한다. 아직 게이트가 아니다.**
   *
   * 「닿을 수 있어야 과녁이다」로 범위를 줄이면 **진짜 결함 하나를 숨길 수 있다** —
   * 같은 층의 컨트롤이 컨트롤을 먹는 것. 그래서 그 후보를 따로 모은다.
   *
   * ★★ 「떠 있는 층」에 **`position: sticky|fixed`** 를 넣는다. 첫 판에서 빼
   *   놓았더니 **고정 열 머리가 행을 덮는 정상 동작**에 빨개졌다 — 작성자가
   *   stacking 층을 **선언한** 것이면 덮는 것이 그 층의 목적이다.
   *
   * ⛔ **그래도 실패로 올리지 않는다** — sticky 를 면제한 뒤에도 남는 둘
   *   (실측 2026-10-28 · 전략 실험·평균회귀)을 **결함이라고 말할 근거가 없었다**:
   *   덮는 것이 `.sr-rv-rank-scroll [absolute]` 안에 있고, 「시그널」 열 머리를
   *   같은 y 의 값(「19.8bp」)이 덮는 모양이다. 보고 눈으로 가려야 하는 자리이고,
   *   가리기 전에 게이트로 올리면 **늑대 소리를 지르는 검사**가 된다. 열거를
   *   고치면서 그 함정에 빠지지 않으려고 여기 멈춘다 — 다음 사람이 이 둘을 눈으로
   *   보고 ①진짜면 실패로 올리고 ②아니면 면제 조건을 하나 더 적으면 된다.
   *
   * ⚠ 맞바꾼 것: sticky 가 스크롤 없이도 뭘 덮는 배치 결함은 이 검사가 놓친다.
   */
  const layered = (el) => {
    for (let p = el; p; p = p.parentElement) {
      if (p.closest && p.matches && p.matches(OVERLAY)) return true;
      const pos = getComputedStyle(p).position;
      if (pos === 'sticky' || pos === 'fixed') return true;
    }
    return false;
  };
  out.coveredSameLayer = allTargets
    .filter((t) => !t.reach.ok && t.reach.why === 'covered' && t.reach.by)
    .filter((t) => !layered(t.reach.by) && !t.el.closest(OVERLAY))
    .map((t) => `${rel(t.el)} 가 ${rel(t.reach.by)} 에 덮였다 (아홉 점 중 어디서도 안 잡힌다)`)
    .slice(0, 8);

  const centre = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  /** 두 과녁의 지름 24 원이 겹치나 — 중심 거리가 24 미만이면 겹친다. */
  function crowded(t) {
    const c = centre(t.r);
    return targets.some((o) => {
      if (o.el === t.el || o.el.contains(t.el) || t.el.contains(o.el)) return false;
      const d = centre(o.r);
      return Math.hypot(c.x - d.x, c.y - d.y) < 24;
    });
  }

  out.smallTargets = targets
    .filter((t) => hitHeight(t.el) < 24)
    .filter(crowded) // 간격 예외를 못 받는 것만 결함이다
    .map((t) => `${rel(t.el)} :hit${Math.round(hitHeight(t.el))} (24px 원이 이웃 과녁과 겹친다)`)
    .slice(0, 14);

  /** 작지만 간격 예외로 통과한 것 — 보고만 한다. 가드의 예외 목록과 대조하는 자리. */
  out.smallButSpaced = targets
    .filter((t) => hitHeight(t.el) < 24 && !crowded(t))
    .map((t) => `${rel(t.el)} :hit${Math.round(hitHeight(t.el))}`)
    .slice(0, 10);

  /* ── ⑤ 방향색 대비 — 틴트 위에서, 그리고 «선택된» 줄 위에서 ──────────
     캐논 규칙 8 이 인용하는 WCAG 2.2 §1.4.3 (텍스트 4.5:1). */
  out.directionContrast = [...document.querySelectorAll('.sr-up, .sr-down')]
    .filter(vis)
    .slice(0, 60)
    .map((el) => {
      const s = getComputedStyle(el);
      return { what: rel(el), r: +ratio(s.color, solidBg(el)).toFixed(2) };
    });
  out.directionMin = out.directionContrast.length
    ? Math.min(...out.directionContrast.map((d) => d.r))
    : null;

  /* ── ⑥ 낱말 중간 줄바꿈 — 캐논 「낱말 중간 줄바꿈 금지」 ──────────────
     뿌리에 keep-all 이 «실제로» 상속되고 있는지. 소스에 있어도 덮이면 소용없다. */
  out.badBreak = [...document.querySelectorAll('*')]
    .filter(vis)
    .filter((el) => {
      const s = getComputedStyle(el);
      return s.wordBreak === 'break-all' || s.overflowWrap === 'anywhere';
    })
    .map(rel)
    .slice(0, 12);
  out.rootWordBreak = getComputedStyle(document.body).wordBreak;

  /* ── ⑦ 화면 밖으로 샌 것 ────────────────────────────────────────── */
  /**
   * ★★ 가로로 «스크롤되는» 조상 안에 있으면 화면 밖으로 나가는 것이 설계다.
   *   첫 판에서 Main 의 `.sr-strip-series`(scrollWidth 587 / clientWidth 250)
   *   안의 여섯을 「샜다」고 보고했다(2026-10-28). 스크롤 띠는 **넘치라고 만든
   *   상자**다. 「샌다」는 말이 뜻을 가지려면 **갈 수 없는 곳으로** 나가야 한다.
   */
  const inScroller = (el) => {
    let n = el.parentElement;
    while (n) {
      const cs = getComputedStyle(n);
      const ox = cs.overflowX === 'auto' || cs.overflowX === 'scroll';
      const oa = cs.overflow === 'auto' || cs.overflow === 'scroll';
      if ((ox || oa) && n.scrollWidth > n.clientWidth + 1) return true;
      n = n.parentElement;
    }
    return false;
  };
  out.offscreen = [...document.querySelectorAll('main *, body > div *')]
    .filter(vis)
    .filter((el) => {
      const r = el.getBoundingClientRect();
      return r.right > window.innerWidth + 1 || r.left < -1;
    })
    .filter((el) => !inScroller(el))
    .map((el) => `${rel(el)} right=${Math.round(el.getBoundingClientRect().right)}`)
    .slice(0, 10);

  /* ── ⑧ 이 표면이 «실제로 떴나» ───────────────────────────────────────
     표면을 스물셋으로 늘리면 그중 몇이 조용히 비어 있어도 전부 통과한다 —
     이 코퍼스가 「없어서 통과」라 부르는 것의 가장 비싼 판본이다(표면마다 다시
     생긴다). 그래서 «무엇을 쟀는지»를 수로 같이 돌려주고, 바닥을 못 넘으면
     measure.mjs 가 실패로 센다. */
  out.nodes = [...document.querySelectorAll('main *, body > div *')].filter(vis).length;
  out.textLen = (document.body.innerText || '').trim().length;
  out.tables = document.querySelectorAll('table').length;
  out.controls = document.querySelectorAll(CONTROL).length;
  /* 「아직 화면이 없다」고 **스스로 말하는** 섹션은 비어 있는 게 맞다 —
     캐논이 그렇게 적어 두었다(page.tsx: "A section with no screen yet says WHY").
     그 자리를 결함으로 세면 가드가 설계를 결함이라 부르게 된다. */
  out.saysEmpty = /아직|준비|없습니다|없어요/.test(document.body.innerText || '');

  /* ★ 모드가 «실제로» 걸렸는지 — 심기만 하고 안 걸리면 라이트를 재고
     「다크 통과」라 적게 된다. 폭에서 했던 확인과 같은 까닭이다. */
  out.scheme = document.querySelector('[data-sr-scheme]')?.getAttribute('data-sr-scheme') ?? 'none';
  out.innerWidth = window.innerWidth;
  out.url = location.pathname + location.search;
  return out;
};
