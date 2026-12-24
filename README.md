# 한경희생활과학 경쟁사 모니터

한경희생활과학과 경쟁사의 **네이버쇼핑 클릭지수 · 블로그 언급 지수 · 메타 광고**를 한 화면에서 봅니다.
위쪽 탭에서 전체 경쟁사 / 스팀청소기 / 스팀다리미 / 침구청소기를 바꿔 볼 수 있습니다.

| 항목 | 수집 방법 |
|---|---|
| 쇼핑 클릭지수 | 네이버 쇼핑인사이트 API. 매일 오전 9시 GitHub에서 자동 실행 |
| 블로그 언급 지수 | 네이버 블로그 검색 API. 매일 오전 9시 GitHub에서 자동 실행 |
| 메타 광고 | Claude의 메타 커넥터로 조회해 `data/meta/날짜.json`에 저장한 뒤 GitHub에 올림 |

## 처음 한 번 설정

1. GitHub 저장소를 만들고 이 폴더 안의 파일을 모두 올립니다(`_site` 제외, `.github` 폴더 포함).
2. **Settings → Pages → Source**를 **GitHub Actions**로 바꿉니다.
3. **Settings → Secrets and variables → Actions**에 네이버 키를 넣습니다. 홈앤힐 저장소와 같은 이름, 같은 키를 쓰면 됩니다.
   - 공통 키: `NAVER_CLIENT_ID`, `NAVER_CLIENT_SECRET`
   - 종류별 키를 쓰는 경우: `NAVER_BLOG_CLIENT_ID/SECRET`, `NAVER_SHOP_CLIENT_ID/SECRET`
4. **Actions → 한경희생활과학 경쟁사 모니터링 자동 수집 → Run workflow**를 한 번 누릅니다.

## 업체·키워드 바꾸기

`config/brands.json`에서 바꿉니다. 업체는 `brands`에, 제품별 비교 업체는 `groups`의 `brands`에 id로 넣습니다.

## 집계 기준

- 지수는 표에 보이는 칸 중 가장 높은 값을 100으로 둔 상대값입니다.
- 쇼핑 전체 표는 업체명, 제품별 표는 ‘업체명+제품명’(예: 샤크스팀청소기) 검색어의 클릭입니다. 네이버는 ‘스팀청소기’만 검색한 뒤의 클릭을 업체별로 나눠 주지 않습니다.
- 블로그는 제목이나 요약에 업체명과 제품명이 함께 나온 글만 셉니다. 검색어당 최신 1,000건까지만 읽을 수 있어, 그 이전 주는 ‘–’로 둡니다.
- 메타는 업체마다 최근 광고 25건까지 조회하며, 링크 제목과 게재 시작일만 제공됩니다.

## 메타 광고 저장

```
node scripts/meta-import.mjs <조회 결과 raw.json>
node scripts/build.mjs
```
