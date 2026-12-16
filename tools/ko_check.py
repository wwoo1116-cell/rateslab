#!/usr/bin/env python
"""한국어 글 검사기. 용어집과 금지 기호와 커밋 메시지를 지킨다.

같은 파일이 네 자리에서 돈다.

    python tools/ko_check.py docs       <경로...>   글(*.md)
    python tools/ko_check.py screens    <경로...>   화면 소스(*.ts, *.tsx)
    python tools/ko_check.py commit-msg <파일>      커밋 메시지
    python tools/ko_check.py tree       <루트>      글과 화면을 한 번에
    python tools/ko_check.py selftest   <루트>      심은 결함에 빨개지나
    python tools/ko_check.py hook                  Claude Code 훅 (stdin 으로 받는다)

규칙은 docs/STYLE.md 의 용어집 표에서 읽는다. 같은 표를 두 자리에 적지 않는다.
파이썬 표준 라이브러리만 쓴다. 두 리포의 사본은 바이트까지 같아야 한다.
"""
from __future__ import annotations

import os
import re
import sys
from pathlib import Path

HANGUL = re.compile(r'[가-힣]')

# ── 금지 기호 ───────────────────────────────────────────────────────────────
#   주석은 안 본다. 규칙을 설명한 글이 규칙에 걸리면 다음 사람은 설명을 지워
#   초록을 얻는다. 그래서 이 사전의 글자들도 주석이 아니라 값으로만 산다.
CORNER_OPEN = chr(0x300C)
CORNER_CLOSE = chr(0x300D)
ARROW = chr(0x21D2)
NO_ENTRY = chr(0x26D4)
WARNING = chr(0x26A0)
STAR = chr(0x2605)
EMDASH = chr(0x2014)

BANNED_SYMBOLS = {
    CORNER_OPEN: '작은따옴표를 쓴다',
    CORNER_CLOSE: '작은따옴표를 쓴다',
    ARROW: '그래서 또는 따라서라고 적는다',
    NO_ENTRY: '하지 않는다고 글로 적는다',
    WARNING: '주의할 것을 글로 적는다',
    STAR: '강조는 글로 적는다',
}

#   엠대시 하나만 든 글자는 빈 칸 표시다. 따옴표나 백틱에 싸인 것도 같다.
#   홀로 선 엠대시와, 라벨 끝에 값 자리로 붙은 엠대시는 빈 값 표시다.
#   `search` 로 본다. `match` 는 글 앞에만 붙어서 끝을 못 본다.
EMDASH_OK = re.compile(r'(?:^|\s)' + EMDASH + r'\s*$')
#   역슬래시는 작은따옴표 리터럴 안의 escape 다. 따옴표의 일부로 읽는다.
_Q = '[' + re.escape('\'‘’"“”`') + ']'
_BS = re.escape(chr(92)) + '?'
EMDASH_QUOTED = re.compile(_BS + _Q + r'\s*' + EMDASH + r'\s*' + _BS + _Q)

STYLE_REL = 'docs/STYLE.md'


def load_glossary(style_md: Path, scope: str | None = None
                  ) -> list[tuple[str, str, str]]:
    """STYLE.md 의 용어집 표를 읽는다. (쓰지 않는 말, 쓰는 말, 뜻) 로 낸다.

    `scope='screens'` 면 표의 '어디' 열이 `글` 인 줄은 뺀다. 그 줄들은 화면에서
    뜻이 거의 늘 다르거나(색 이름 `빨강`, 단위 명사 `두 가지`), UI 문자열을
    아직 안 고친 자리다. 어느 쪽인지는 STYLE.md 가 적는다. 네 번째 열이 없는
    표는 예전 형식이므로 전부 둘 다에 건다.
    """
    rows: list[tuple[str, str, str]] = []
    if not style_md.is_file():
        return rows
    in_table = False
    for line in style_md.read_text(encoding='utf-8').splitlines():
        if line.startswith('| 뜻 '):
            in_table = True
            continue
        if not in_table:
            continue
        if not line.startswith('|'):
            in_table = False
            continue
        cells = [c.strip() for c in line.strip('|').split('|')]
        if len(cells) < 3 or set(cells[0]) <= {'-', ' ', ':'}:
            continue
        meaning, good, bad = cells[0], cells[1], cells[2]
        where = cells[3] if len(cells) > 3 else ''
        if scope == 'screens' and where == '글':
            continue
        for b in bad.split(','):
            b = b.strip().strip('`')
            if b and b != '-':
                rows.append((b, good, meaning))
    return rows


# ── 소스에서 사람이 읽는 글만 꺼낸다 ─────────────────────────────────────────
def strip_comments(src: str) -> str:
    """두 꼴의 주석을 공백으로 바꾼다. 줄 번호는 그대로 둔다."""
    out: list[str] = []
    i, n = 0, len(src)
    while i < n:
        c = src[i]
        if c in '"\'`':
            q, j = c, i + 1
            while j < n:
                if src[j] == chr(92):
                    j += 2
                    continue
                if src[j] == q:
                    break
                j += 1
            out.append(src[i:j + 1])
            i = j + 1
            continue
        if c == '/' and i + 1 < n and src[i + 1] == '/':
            j = src.find('\n', i)
            j = n if j < 0 else j
            out.append(' ' * (j - i))
            i = j
            continue
        if c == '/' and i + 1 < n and src[i + 1] == '*':
            j = src.find('*/', i + 2)
            j = n if j < 0 else j + 2
            out.append(re.sub(r'[^\n]', ' ', src[i:j]))
            i = j
            continue
        out.append(c)
        i += 1
    return ''.join(out)


LIT = re.compile(r"""(?P<q>['"`])(?P<body>(?:\\.|(?!\1)[^\\])*)\1""", re.S)
JSXTEXT = re.compile(r'>(?P<body>[^<>{}]*[가-힣][^<>{}]*)<')


def screen_strings(path: Path):
    """화면 소스의 한국어 글. (줄, 글) 을 낸다."""
    try:
        src = path.read_bytes().decode('utf-8')
    except (OSError, UnicodeDecodeError):
        return
    clean = strip_comments(src.replace(chr(13) + chr(10), '\n'))
    for pat in (LIT, JSXTEXT):
        for m in pat.finditer(clean):
            body = m.group('body')
            if not HANGUL.search(body):
                continue
            yield clean.count('\n', 0, m.start()) + 1, body


def md_lines(path: Path):
    """글의 줄. 코드 담장과 들여쓴 코드는 명령이라 안 본다."""
    try:
        body = path.read_bytes().decode('utf-8')
    except (OSError, UnicodeDecodeError):
        return
    fence = False
    for i, line in enumerate(body.replace(chr(13), '').split('\n'), 1):
        if line.lstrip().startswith('```'):
            fence = not fence
            continue
        if fence or line.startswith('    '):
            continue
        yield i, line


# ── 검사 ────────────────────────────────────────────────────────────────────
#   셰이더 본문은 사람이 읽는 글이 아니라 GPU 가 읽는 코드다.
SHADER = re.compile(r'precision\s+(?:high|medium|low)p|uniform\s+\w+\s+u|gl_')


#:  줄 단위 예외. 용어집이 가르지 못하는 **다른 뜻**을 쓸 때만 붙인다.
#:
#:      상승은 빨강(--sr-up)입니다.  <!-- ko_check-ok: 빨강 = 색 이름 -->
#:
#:  뜻을 적어야 빠진다. 낱말만 적고 뜻을 안 적으면 안 빠진다. 전역으로 규칙을
#:  끄는 길은 두지 않는다 — 그러면 다음 사람이 규칙째 지운다.
#:  2026-12-16 에 생겼다. 그날 `빨강`(색 이름)과 `가지`(단위 명사)가 용어집에
#:  올라가면서, 뜻이 다른 바른 문장 둘이 실패로 나왔다.
EXEMPT_RE = re.compile(r'ko_check-ok:\s*([^=\->]+?)\s*=')


def check_text(text: str, glossary):
    """한 토막의 글을 본다. 어긋난 것을 (까닭, 무엇) 으로 낸다."""
    if SHADER.search(text):
        return []
    bad: list[tuple[str, str]] = []
    #   백틱 안은 코드 이름이다. 손대지 않는 것이 하드라인이다.
    probe = re.sub(r'`[^`]*`', ' ', text)
    for sym, fix in BANNED_SYMBOLS.items():
        if sym in probe:
            bad.append(('금지 기호', f'{sym} 를 썼다. {fix}'))
    if not EMDASH_OK.search(text) and EMDASH in EMDASH_QUOTED.sub(' ', probe):
        bad.append(('금지 기호',
                    EMDASH + ' 를 문장부호로 썼다. 마침표나 쉼표나 가운뎃점을 쓴다'))
    exempt = {w.strip() for w in EXEMPT_RE.findall(text)}
    for banned, good, meaning in glossary:
        if banned in exempt:
            continue
        #   앞에 한글이 붙어 있으면 다른 낱말이다. 원자재는, 앞선다, 들머리.
        if re.search(r'(?<![가-힣])' + re.escape(banned), probe):
            bad.append(('용어집', f'{banned} 대신 {good} 를 쓴다 ({meaning})'))
    return bad



# ── 글 전용 규칙 셋 [2026-12-16] ────────────────────────────────────────────
#   왜 생겼나. 용어집은 **이미 걸린 말**의 명단이라 새로 지어낸 말은 그냥
#   지나갔다. 그리고 조사를 라틴 낱말 뒤에 띄어 쓴 자리가 300군데 가까이
#   있었는데 아무 규칙도 그것을 안 봤다. 아래 셋은 글에만 건다. 화면 글의
#   규칙은 한 글자도 안 바뀐다.

PARTICLES = ('은', '는', '이', '가', '을', '를', '의', '와', '과',
             '에', '에서', '로', '으로', '도', '만', '부터', '까지')

#:  조사를 띄어 쓴 자리. 앞이 라틴 낱말이거나 코드 스팬이거나 경로이거나 숫자다.
#:  코드 스팬 **안**은 손대지 않는다(자리표시자로 바꿔 두고 그 뒤만 본다).
CODE_SPAN = re.compile(r'`[^`]*`')
SPAN_MARK = chr(1)
#   ⚠ 숫자 토막이 쉼표나 마침표로 끝나면 조사 자리가 아니다. `2026-12-14, 이
#     커밋` 의 `이` 는 관형사이지 조사가 아니다(실측 2026-12-16 에 그 한 줄이
#     거짓 실패로 나왔다). 라틴 낱말도 같은 이유로 끝의 마침표를 뺀다.
SPACED_PARTICLE = re.compile(
    r'(' + SPAN_MARK + r'|[A-Za-z][A-Za-z0-9_:/+-]*[A-Za-z0-9]|[A-Za-z]'
    r'|[0-9]+(?:[.,][0-9]+)*)'
    r' (' + '|'.join(sorted(PARTICLES, key=len, reverse=True)) + r')'
    r'(?![가-힣A-Za-z0-9])')

#:  열한 개가 넘는 개수를 고유어 수사로 적은 자리.
#   열(10)은 그대로 둔다. 열한 개부터가 과녁이다. 뒤에 한글이 이어지면
#   수사가 아니라 다른 낱말이다(쉰다, 열쇠) ⇒ 뒤를 막는다.
_NATIVE_ONES = r'(하나|한|둘|두|셋|세|넷|네|다섯|여섯|일곱|여덟|아홉)'
NATIVE_COUNT = re.compile(
    r'(?<![가-힣])('
    r'열' + _NATIVE_ONES
    + r'|(스물|스무|서른|마흔|쉰|예순|일흔|여든|아흔)' + _NATIVE_ONES + r'?'
    r')(?![가-힣])')

#:  받침이 있는 숫자 읽기. 0 영, 1 일, 3 삼, 6 육, 7 칠, 8 팔, 10 십.
DIGIT_HAS_BATCHIM = {'0': True, '1': True, '2': False, '3': True, '4': False,
                     '5': False, '6': True, '7': True, '8': True, '9': False}

#:  앞말에 안 맞는 조사. 라틴 낱말은 읽는 법이 조사를 정하므로(`Raven은`,
#:  `API는`) 이 규칙에서 뺀다.
#:
#:  shortcut: **숫자 뒤만 본다.** 한글 음절 뒤는 형태소 분석 없이 가를 수 없다.
#:  `없는`·`있는`·`굽는` 의 `는` 은 조사가 아니라 관형사형 어미이고, `사이`·`트이`
#:  의 `이` 도 조사가 아니다. 실측 2026-12-16 에 한글까지 보게 두었더니 88건이
#:  전부 그런 거짓 실패였다. 거짓 실패를 내는 규칙은 바른 한국어를 고치게 만들어
#:  검사기를 못 믿게 한다. 형태소 분석기를 들이면 그때 한글 뒤까지 넓힌다.
PARTICLE_PAIRS = (('은', '는'), ('이', '가'), ('을', '를'), ('과', '와'))
AFTER_BATCHIM = {p[0] for p in PARTICLE_PAIRS}
AFTER_VOWEL = {p[1] for p in PARTICLE_PAIRS}
MISMATCH = re.compile(r'([0-9])(은|는|이|가|을|를|과|와|으로|로)'
                      r'(?![가-힣A-Za-z0-9])')


def _batchim(ch: str) -> bool | None:
    """그 글자에 받침이 있나. 한글도 숫자도 아니면 None."""
    if '0' <= ch <= '9':
        return DIGIT_HAS_BATCHIM[ch]
    if '가' <= ch <= '힣':
        return (ord(ch) - 0xAC00) % 28 != 0
    return None


def _jong(ch: str) -> int:
    return (ord(ch) - 0xAC00) % 28 if '가' <= ch <= '힣' else -1


def check_doc_particles(text: str):
    """글 한 줄의 조사와 수. (까닭, 무엇) 목록을 낸다."""
    bad: list[tuple[str, str]] = []
    marked = CODE_SPAN.sub(SPAN_MARK, text)

    for m in SPACED_PARTICLE.finditer(marked):
        what = '코드 스팬' if m.group(1) == SPAN_MARK else repr(m.group(1))
        bad.append(('조사 띄어쓰기',
                    f'{what} 뒤의 조사 {m.group(2)} 를 붙여 쓴다'))

    for m in NATIVE_COUNT.finditer(marked):
        bad.append(('개수 표기',
                    f'{m.group(0)} 대신 아라비아 숫자와 단위 명사를 쓴다'))

    for m in MISMATCH.finditer(marked):
        head, par = m.group(1), m.group(2)
        has = _batchim(head)
        if has is None:
            continue
        if par in ('으로', '로'):
            #   ㄹ 받침은 로 를 쓴다. 서울로, 1로.
            ok = '로' if (not has or _jong(head) == 8) else '으로'
        elif par in AFTER_BATCHIM:
            ok = par if has else dict(PARTICLE_PAIRS)[par]
        else:
            inv = {v: k for k, v in PARTICLE_PAIRS}
            ok = par if not has else inv[par]
        if ok != par:
            bad.append(('조사 짝',
                        f'{head}{par} 가 아니라 {head}{ok} 다'))
    return bad


def check_doc_text(text: str, glossary):
    """글 한 줄. 용어집과 금지 기호에 더해 위 셋을 같이 본다."""
    return check_text(text, glossary) + check_doc_particles(text)

#   조사가 붙어도 주어가 없는 것은 같다. 여기저기만 뺀다.
SUBJ = re.compile(r'(?<![가-힣])(그 경우|그것만|이것만)'
                  r'|(?<![가-힣])여기(?!저)|(?<![가-힣])거기(?!저)')


def check_screen_text(text: str, glossary):
    bad = check_text(text, glossary)
    m = SUBJ.search(text)
    if m and len(HANGUL.findall(text)) >= 6:
        bad.append(('주어 없음', m.group(0) + ' 가 무엇인지 이름을 댄다'))
    return bad


# ── 커밋 메시지 ─────────────────────────────────────────────────────────────
SCOPES = ('rateslab', 'raven', 'export', 'docs', 'ui')
SUBJECT = re.compile(r'^(?:(?P<scope>' + '|'.join(SCOPES) + r'): )?'
                     r'(?P<verb>[A-Za-z][a-z]+)\b')
NOT_IMPERATIVE = re.compile(r'^[A-Za-z][a-z]*(?:ed|ing|es|s)\b')
IMPERATIVE_OK = ('address', 'process', 'express', 'pass', 'dress', 'focus',
                 'fix', 'discuss', 'cross')


def check_commit_msg(body: str):
    bad: list[str] = []
    lines = [l for l in body.replace(chr(13), '').rstrip('\n').split('\n')
             if not l.startswith('#')]
    while lines and not lines[0].strip():
        lines.pop(0)
    if not lines:
        return ['메시지가 비었다']
    subject = lines[0]
    if HANGUL.search(subject):
        bad.append('제목에 한국어가 있다. 커밋 제목은 영어 명령형이다')
    if len(subject) > 72:
        bad.append(f'제목이 {len(subject)}자다. 72자가 한계다')
    elif len(subject) > 50:
        bad.append(f'제목이 {len(subject)}자다. 50자 아래로 줄인다')
    if subject.endswith('.'):
        bad.append('제목 끝에 마침표를 찍지 않는다')
    m = SUBJECT.match(subject)
    if not m:
        bad.append(f'제목이 동사로 시작하지 않는다: {subject!r}')
    else:
        rest = subject[(len(m.group('scope')) + 2) if m.group('scope') else 0:]
        verb = rest.split(' ')[0].lower()
        if NOT_IMPERATIVE.match(rest) and verb not in IMPERATIVE_OK:
            bad.append(f'제목 동사가 명령형이 아니다: {rest.split(" ")[0]!r}')
    head = subject.split(':', 1)[0]
    if ':' in subject and ' ' not in head and head not in SCOPES:
        bad.append(f'범위 {head!r} 가 목록에 없다: ' + ', '.join(SCOPES))
    if len(lines) > 1 and lines[1].strip():
        bad.append('제목과 본문 사이에 빈 줄이 없다')
    if not any(l.strip() for l in lines[2:]):
        bad.append('본문이 비었다. 왜 고쳤는지 빈 줄 뒤에 적는다')
    return bad


# ── 길 고르기 ───────────────────────────────────────────────────────────────
SKIP_DIRS = {'node_modules', '.next', '.git', 'dist', 'coverage', '__pycache__',
             'test-results', 'shots', 'reports', 'out', 'playwright-report',
             'backup', 'cleanroom', 'staging'}

#   화면 소스만 본다. 가드와 검사기는 규칙을 설명하는 글이라 안 본다.
#   내보낸 나무에서는 앱 이름이 한 겹 앞에 붙는다. 그 꼴도 넣지 않으면
#   관문이 화면 0파일을 세고 조용히 통과한다(실측 2026-12-15).
SCREEN_ROOTS = ('src', 'apps/web-astryx/src', 'apps/web-astryx/app',
                'rateslab/src', 'raven/apps/web-astryx/src',
                'raven/apps/web-astryx/app')
SCREEN_SKIP = ('guards/', 'measure/', 'e2e/', 'tools/', 'scripts/',
               '.test.', '.spec.')
#   다음 사람이 **처음 읽는 글**만 본다. 지나간 세션의 기록은 고치면 기록이
#   아니게 되므로 안 본다. 더 볼 글이 생기면 이 목록에 이름을 적는다.
DOC_KEEP = ('README.md', 'CLAUDE.md')


def walk(root: Path, exts):
    for dirpath, dirnames, files in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for f in files:
            if f.endswith(exts):
                yield Path(dirpath) / f


def rel(root: Path, p: Path) -> str:
    #   드라이브가 다르면 상대경로가 없다. 훅에서 터지면 안 되므로
    #   그때는 경로를 그대로 쓴다.
    try:
        return os.path.relpath(p, root).replace(chr(92), '/')
    except ValueError:
        return str(p).replace(chr(92), '/')


#:  글 과녁을 넓혔다 [2026-12-16]. `docs/HANDOVER.md` 와 복원 꾸러미가 밖에
#:  있어서, 받는 사람이 **처음 읽는 글** 가운데 검사를 안 받는 것이 있었다.
DOC_EXTRA = ('docs/HANDOVER.md', 'docs/VOICE_PASS_MAP.md',
             'restore/RESTORE.md')
#:  열쇠 서식은 주석 줄만 본다. 등호 오른쪽은 값이 들어갈 자리다.
DOC_COMMENT_ONLY = ('restore/KEYS.template.env',)


def wanted_doc(r: str) -> bool:
    #   용어집을 담은 파일 자신은 안 본다. 금지어 목록이 금지어로 잡힌다.
    if r == STYLE_REL or r.endswith('/' + STYLE_REL):
        return False
    if r in DOC_EXTRA or r in DOC_COMMENT_ONLY:
        return True
    if r.startswith('restore/') and r.endswith('.md'):
        return True
    #   뿌리의 것과, 공개 트리의 앱 폴더 한 겹까지만. 하위 폴더의 README 는
    #   그 폴더를 열어 본 사람이 읽는 글이라 과녁이 아니다.
    return (r in DOC_KEEP
            or any(r == f'{app}/{k}' for k in DOC_KEEP
                   for app in ('rateslab', 'raven')))


def doc_lines(root: Path, p: Path):
    """그 글의 볼 줄. 열쇠 서식은 주석 줄만 낸다."""
    r = rel(root, p)
    if r in DOC_COMMENT_ONLY or r.endswith('/KEYS.template.env'):
        try:
            body = p.read_bytes().decode('utf-8')
        except (OSError, UnicodeDecodeError):
            return
        for i, line in enumerate(body.replace(chr(13), '').split(chr(10)), 1):
            s = line.lstrip()
            if s.startswith('#'):
                yield i, s.lstrip('#').strip()
        return
    yield from md_lines(p)


def wanted_screen(r: str) -> bool:
    #   뿌리에서 시작하는 것만. `/src/` 를 어디서나 찾으면 읽기 전용인
    #   `apps/web/src`(옛 ARGUS UI)가 따라 들어온다.
    if not any(r.startswith(x + '/') for x in SCREEN_ROOTS):
        return False
    return not any(s in r for s in SCREEN_SKIP)


def find_style(root: Path) -> Path:
    for cand in (root / STYLE_REL, root / 'rateslab' / STYLE_REL,
                 root / 'raven' / STYLE_REL):
        if cand.is_file():
            return cand
    return root / STYLE_REL


def find_root(first: Path) -> Path:
    """용어집을 든 자리까지 **올라가며** 찾는다.

    과녁 하나를 뿌리로 믿으면 파일 하나를 검사할 때 용어집을 못 읽는다.
    """
    env = os.environ.get('KO_CHECK_ROOT')
    if env:
        return Path(env).resolve()
    here = first.resolve()
    here = here if here.is_dir() else here.parent
    for cand in (here, *here.parents):
        if find_style(cand).is_file():
            return cand
    return here


def run(mode: str, targets: list[Path], root: Path) -> int:
    style = find_style(root)
    glossary = load_glossary(style, 'docs' if mode == 'docs' else 'screens')
    if not glossary:
        print(f'STOP 용어집을 못 읽었다: {style}')
        return 2
    bad: list[str] = []
    seen = 0
    for t in targets:
        #   열쇠 서식은 `.md` 가 아니므로 확장자 목록에 같이 넣는다.
        files = [t] if t.is_file() else list(
            walk(t, ('.md', '.env') if mode == 'docs' else ('.ts', '.tsx')))
        for f in files:
            r = rel(root, f)
            if mode == 'docs':
                if not wanted_doc(r):
                    continue
                seen += 1
                for line, text in doc_lines(root, f):
                    if not HANGUL.search(text):
                        continue
                    for why, what in check_doc_text(text, glossary):
                        bad.append(f'{r}:{line}  [{why}] {what}')
            else:
                if not wanted_screen(r):
                    continue
                seen += 1
                for line, text in screen_strings(f):
                    for why, what in check_screen_text(text, glossary):
                        bad.append(f'{r}:{line}  [{why}] {what}')
    for b in bad:
        print(b)
    print(f'-- {mode}: 파일 {seen}개, 어긋남 {len(bad)}건')
    return 1 if bad else 0


# ── 심은 결함에 빨개지는지 ──────────────────────────────────────────────────
#   초록은 아무것도 증명하지 않는다. 결함을 심어서 본다.
RED_CASES = [
    ('카드 머리 오른쪽을 보세요', '용어집'),
    ('표에 n/a 로 선다', '용어집'),
    ('손잡이를 돌리세요', '용어집'),
    ('여기 적힌 값입니다', '주어 없음'),
    ('값이 없어요 ' + EMDASH + ' 위를 보세요', '금지 기호'),
    ('값은 ' + CORNER_OPEN + '없음' + CORNER_CLOSE + '입니다', '금지 기호'),
    (WARNING + ' 주의하세요 이 값은 추정입니다', '금지 기호'),
    ('끝값을 적으세요', '용어집'),
    ('말풍선이 수를 적는다', '용어집'),
    ('적재물을 못 읽었어요', '용어집'),
]
#:  글 전용 규칙 셋의 자가 시험 [2026-12-16].
DOC_RED_CASES = [
    ('`pnpm gate` 를 돌립니다', '조사 띄어쓰기'),
    ('Raven 의 화면입니다', '조사 띄어쓰기'),
    (':8200 을 씁니다', '조사 띄어쓰기'),
    ('2026 은 지난해입니다', '조사 띄어쓰기'),
    ('3 은 홀수입니다', '조사 띄어쓰기'),
    ('1,000 을 더합니다', '조사 띄어쓰기'),
    ('열두 개를 고쳤습니다', '개수 표기'),
    ('스물여섯 자리입니다', '개수 표기'),
    ('37가 실패입니다', '조사 짝'),
    ('8를 더합니다', '조사 짝'),
    ('3는 홀수입니다', '조사 짝'),
    #   낱말만 적고 뜻을 안 적은 예외는 안 통한다.
    ('상승은 빨강입니다  <!-- ko_check-ok: 빨강 -->', '용어집'),
]
DOC_GREEN_CASES = [
    '`pnpm gate`를 돌립니다',
    'Raven의 화면입니다',
    ':8200을 씁니다',
    '37개를 봅니다',
    '파일 54개 중 7개가 실패입니다',
    '37이 실패입니다',
    '8을 더합니다',
    '3은 홀수입니다',
    '2는 짝수입니다',
    '값이 없는 화면입니다',
    '스냅샷을 만드는 작업입니다',
    '사이에 빈 줄을 둡니다',
    '실측 2026-12-14, 이 커밋에서 구했습니다',
    '파일은 `a.md`, `b.md`, 이 둘입니다',
    '1. 이 파일을 복사합니다',
    '값은 1.43 이고 비는 그대로입니다',
    #   ↓ 2026-12-16 에 거짓 실패로 나왔던 셋. 다시 나면 검사기를 고친다.
    '실측 2026-12-14, 이 커밋(`fa538661`)에서 구했습니다',
    '#    1. 이 파일을 저장소 바깥 한 자리로 복사합니다.',
    '값 하나의 정의는 한 곳입니다. 오너 결정 2026-12-10.',
    '값이 없습니다',
    '파일이 없습니다',
    '서울로 갑니다',
    '세 자리를 고쳤습니다',
    '두 앱이 뜹니다',
    '```',
]
GREEN_CASES = [
    '내재 ' + EMDASH,
    EMDASH,
    "빈 칸은 '" + EMDASH + "'입니다. 0 이 아닙니다",
    '원자재는 직전과 값이 같다',
    '기준일이 화면의 기준일보다 앞선다',
    '테너 1Y 3Y 10Y 의 DV01 과 bp',
    '캐리와 롤다운은 그대로 씁니다',
]
#:  화면 과녁에서 뺀 낱말. 2026-12-16 에 화면 글 전수를 읽어 보니 색 이름과
#:  단위 명사뿐이었다. 다시 걸리면 STYLE.md 의 '어디' 열이 틀어진 것이다.
SCREEN_SCOPE_GREEN = [
    '금리가 오르면 빨강이다',
    '손실(빨강)',
    '초록이 Cheap · 빨강이 Rich 다',
    '두 가지로 볼 수 있습니다',
    '아무 신호에도 가지 않은 몫입니다',
    '값매겨지지 않은 자산 갈래',
    #   뜻을 적은 줄 단위 예외는 빠진다.
    '상승은 빨강(--sr-up)입니다.  <!-- ko_check-ok: 빨강 = 색 이름 -->',
]
MSG_RED = [
    '오너가 가른 셋 ' + EMDASH + ' 뒤바뀐 두 열',
    'Fixed the thing',
    'ui: Add help buttons to every card in the portfolio view and more',
    'Add help buttons' + chr(10) + '본문이 바로 붙었다',
    'Add help buttons',
]
MSG_GREEN = [
    'rateslab: Empty the simulation tab body' + chr(10) * 2
    + 'The owner turned it off.',
    'Add a Korean copy checker' + chr(10) * 2
    + 'It reads the glossary from docs/STYLE.md.',
]


def selftest(root: Path) -> int:
    style = find_style(root)
    glossary = load_glossary(style, 'docs')
    screen_glossary = load_glossary(style, 'screens')
    if not glossary:
        print(f'STOP 용어집을 못 읽었다: {style}')
        return 2
    bad = 0
    for text, why in RED_CASES:
        hits = check_screen_text(text, screen_glossary)
        if not any(w == why for w, _ in hits):
            print(f'STOP 안 빨개졌다 [{why}]: {text!r}')
            bad += 1
    for text in GREEN_CASES:
        hits = check_screen_text(text, screen_glossary)
        if hits:
            print(f'STOP 거짓 빨강: {text!r} -> {hits}')
            bad += 1
    for m in MSG_RED:
        if not check_commit_msg(m):
            print(f'STOP 커밋 메시지가 통과했다: {m!r}')
            bad += 1
    for text in SCREEN_SCOPE_GREEN:
        hits = check_screen_text(text, screen_glossary)
        if hits:
            print(f'STOP 화면 과녁에서 뺐어야 할 낱말이 걸렸다: {text!r} -> {hits}')
            bad += 1
    for text, why in DOC_RED_CASES:
        hits = check_doc_text(text, glossary)
        if not any(w == why for w, _ in hits):
            print(f'STOP 글 규칙이 안 걸렸다 [{why}]: {text!r}')
            bad += 1
    for text in DOC_GREEN_CASES:
        hits = check_doc_text(text, glossary)
        if hits:
            print(f'STOP 글 규칙 거짓 실패: {text!r} -> {hits}')
            bad += 1
    for m in MSG_GREEN:
        r = check_commit_msg(m)
        if r:
            print(f'STOP 좋은 메시지가 막혔다: {m!r} -> {r}')
            bad += 1
    print('자가 시험: ' + ('통과' if bad == 0 else f'{bad} 건 실패'))
    return 1 if bad else 0


# ── Claude Code 훅 ──────────────────────────────────────────────────────────
def hook() -> int:
    """글이나 화면 소스를 쓴 **직후에** 그 파일만 본다.

    세션이 바로 보도록 어긋남을 stderr 로 내고 2 로 끝낸다. 과녁이 글도
    화면도 아니면 아무 말 없이 0 이다.
    """
    import json
    try:
        payload = json.loads(sys.stdin.read() or '{}')
    except json.JSONDecodeError:
        return 0
    target = ((payload.get('tool_input') or {}).get('file_path')
              or (payload.get('tool_input') or {}).get('notebook_path') or '')
    if not target:
        return 0
    p = Path(target)
    if not p.is_file():
        return 0
    root = find_root(p)
    r = rel(root, p)
    if p.suffix == '.md':
        mode = 'docs' if wanted_doc(r) else ''
    elif p.suffix in ('.ts', '.tsx'):
        mode = 'screens' if wanted_screen(r) else ''
    else:
        mode = ''
    if not mode:
        return 0
    glossary = load_glossary(find_style(root))
    if not glossary:
        return 0
    bad = []
    if mode == 'docs':
        for line, text in md_lines(p):
            if HANGUL.search(text):
                for why, what in check_text(text, glossary):
                    bad.append(f'{r}:{line}  [{why}] {what}')
    else:
        for line, text in screen_strings(p):
            for why, what in check_screen_text(text, glossary):
                bad.append(f'{r}:{line}  [{why}] {what}')
    if not bad:
        return 0
    print('글 규약에 어긋난 줄이 있습니다 (docs/STYLE.md):', file=sys.stderr)
    for b in bad[:40]:
        print('  ' + b, file=sys.stderr)
    if len(bad) > 40:
        print(f'  ... 모두 {len(bad)}건', file=sys.stderr)
    return 2


def main(argv: list[str]) -> int:
    #   훅 모드만 과녁을 stdin 으로 받는다. 나머지는 경로가 있어야 한다.
    if len(argv) == 2 and argv[1] == 'hook':
        return hook()
    if len(argv) < 3:
        print(__doc__)
        return 2
    mode, rest = argv[1], [Path(p) for p in argv[2:]]
    if mode == 'commit-msg':
        bad = check_commit_msg(rest[0].read_bytes().decode('utf-8'))
        for b in bad:
            print(f'커밋 메시지: {b}')
        if bad:
            print('\n꼴: <scope>: <Imperative verb> <what>'
                  '\n    제목 50자(한계 72), 끝에 마침표 없음'
                  '\n    빈 줄 한 줄, 그다음 본문에 왜 고쳤는지'
                  '\n    범위: ' + ', '.join(SCOPES) + ' (없어도 된다)')
        return 1 if bad else 0
    root = find_root(rest[0])
    if mode == 'selftest':
        return selftest(find_root(rest[0]))
    if mode == 'hook':
        return hook()
    if mode == 'tree':
        return max(run('docs', rest, root), run('screens', rest, root))
    if mode in ('docs', 'screens'):
        return run(mode, rest, root)
    print(__doc__)
    return 2


if __name__ == '__main__':
    raise SystemExit(main(sys.argv))
