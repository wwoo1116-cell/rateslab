# `backend/data/raw/` — 이 쉰두 장의 CSV 가 어디서 왔나

**전부 공개 출처다.** 둘뿐이고, 받는 자가 **이 리포에 같이 들어 있다**.
그래서 이 폴더는 「없으면 다시 만들 수 있는 캐시」이지 자료 원본이 아니다.

| 출처 | 파일 | 받는 자 | 엔드포인트 |
|---|---|---|---|
| **ECOS** — 한국은행 경제통계시스템 | 36장 (`base_rate_d.csv` · `bigfoot_*.csv` · `core_cpi_db_q.csv` · `gdp_real_sa_q.csv` · `msb_1y_d.csv`) | `backend/bigfoot/data/ecos.py` | `https://ecos.bok.or.kr/api` |
| **FRED** — Federal Reserve Bank of St. Louis | 16장 (`fred_<SERIESID>.csv`) | `backend/bigfoot/data/fred.py` | `https://api.stlouisfed.org/fred/series/observations` |

`fred_*` 는 **파일 이름이 곧 계열 번호**다(`fred_FEDFUNDS` · `fred_DEXKOUS` ·
`fred_GDPC1` · `fred_PCEPILFE` · `fred_WTISPLC` …). ECOS 쪽 계열 번호는 짐작이
아니라 **카탈로그 검색으로 찾은 것**이고 `ecos.py` 머리말에 적혀 있다
(`901Y010/DB` 근원물가 · `200Y108/10601` 실질GDP(계절조정) · `721Y001/1010000`
무담보콜금리 …).

## 줄마다 **받은 날**이 적혀 있다

열이 셋이다 — `TIME,DATA_VALUE,retrieved_at`. 세 번째가 그 응답을 받은 날이라
이 캐시가 **언제 것인지**를 파일 자신이 말한다.

```
TIME,DATA_VALUE,retrieved_at
20080101,5,2026-08-05
```

## 다시 만들기

열쇠는 **이름만** 적는다 — 값은 이 리포 어디에도 없다.

| 환경변수 | 쓰는 자 |
|---|---|
| `ECOS_API_KEY` | `ecos.py:137` |
| `FRED_API_KEY` | `fred.py:27` |
| `BIGFOOT_OFFLINE=1` | 둘 다 — **망을 안 타고 이 캐시로만** 돈다 |

⚠ **일괄로 받는 자는 없다.** 두 파일은 라이브러리이고 `__main__` 이 없다 —
계열 하나씩 받는다(`ecos.fetch_ecos(name)` · `fred.fetch_fred(series_id)`).
부르는 쪽은 `korea_core_dataset()` 같은 윗자들이고, 그것이 제게 필요한 계열을
차례로 부르면서 이 폴더를 채운다. 즉 **다시 만드는 길은 「그 계열을 쓰는 코드를
한 번 돌리는 것」**이고, 받은 것은 그 자리에 캐시로 남는다.

망이 안 되거나 API 가 안 서면 **이 캐시로 끝까지 돈다** — `BIGFOOT_OFFLINE=1` 이
그 길이고, `ecos.py` 머리말이 「reruns end-to-end from cache when the API is
unreachable」이라 적어 둔 그것이다. 즉 **이 폴더를 지워도 망과 열쇠가 있으면
다시 차고, 망이 없어도 이 폴더가 있으면 돈다.** 그래서 공개 스냅샷은 이 폴더를
**담아 간다** — 담는 쪽이 새 PC 를 망 없이도 돌게 한다.

## 왜 이 글이 생겼나

공개 스냅샷의 안전 검사가 「시장 계열을 든 CSV 는 **공개 출처를 옆에 적지 않으면**
담지 않는다」를 묻는데, 이 쉰두 장은 그 글이 **없어서** 걸렸다(2026-12-14).
자료가 수상해서가 아니라 **출처가 안 적혀 있어서**였다 — 그래서 지우는 대신 적는다.
