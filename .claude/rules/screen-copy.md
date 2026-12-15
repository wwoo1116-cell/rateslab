---
paths:
  - src/**/*.ts
  - src/**/*.tsx
---

# 화면 글 규칙

정본은 `docs/STYLE.md` 다. 그 파일의 용어집 표를 `tools/ko_check.py` 가 읽어서
돌고, 이 리포에서는 `.claude/settings.json` 의 PostToolUse 훅이 파일을 쓴 직후에
그 파일만 본다.

이 자리에 적는 것은 **검사기가 못 잡는 것** 셋뿐이다.

- 라벨은 데스크에서 쓰는 이름씨다. 터미널 티커(`LKTB` 계열)만 금지이고 그 목록은
  `guards/label-abbrev.test.ts` 가 들고 있다. DV01, bp, IRS, RV, MR, CD, MTD,
  YTD 는 데스크의 일상 어휘라 **그대로 쓴다**.
- 어미는 종류마다 다르다. 화면 문장은 해요체(오늘 85퍼센트), 카드 도움 패널은
  합니다체(오늘 85퍼센트)다. 가드가 둘을 각각 잠근다 (`guards/card-help.test.ts`
  와 `backend/tests/test_register.py`). 섞지 않는다.
- `세운`, `세울`, `세워요` 와 `칸` 은 바른 쓰임과 글자가 같아서 검사기가 가르지
  못한다. 눈으로 본다.

오너가 낱말을 고쳐 주면 **같은 턴에** `docs/STYLE.md` 용어집의 금지 열에 적는다.
