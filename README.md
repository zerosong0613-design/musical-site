# 뮤지컬 모아보기

수도권(서울·경기·인천) 대극장 뮤지컬의 캐스팅 스케줄, 티켓 오픈, 캐스팅 공지를 한곳에 모은 사이트예요.

사이트: https://musical-moa.vercel.app

## 무엇을 볼 수 있나

- **작품 목록:** 앞으로 3개월 안에 공연하는 300석 이상 뮤지컬. 어린이·가족 공연과 갈라·콘서트는 빼요.
- **캐스팅 검색:** 작품 페이지에서 배우를 고르면 그 배우가 나오는 회차와 함께 나오는 배우 조합을 볼 수 있어요.
- **티켓 오픈:** 예매처별 오픈 일정을 공연 하나로 묶어 날짜순으로 보여 줘요.
- **할인:** 예매처 공식 공지와 공식 계정에서 확인한 할인을 모아요. 판매 종료일이 지난 항목은 숨기고, 판매 종료일이 없으면 적용 공연 종료일이나 작품 종료일로 판단해요.
- **캐스팅 공지:** 제작사와 예매처의 캐스팅·스케줄 공지를 날짜별로 모아요. 2주가 지난 공지는 「이전 공지 더 보기」 아래로 접혀요.

## 데이터는 어디서 오나

- **공연 정보:** KOPIS(공연예술통합전산망) Open API
- **캐스팅 스케줄:** 샤롯데씨어터, 멜론티켓, 티켓링크의 공개 캐스팅 정보
- **티켓 오픈:** 멜론티켓, 예스24, 티켓링크의 오픈 공지 목록
- **할인:** 예스24·티켓링크·NOL·멜론의 공식 공지 본문과, 따로 확인한 공식 X 계정 할인
- **캐스팅 공지:** 제작사 홈페이지에 실린 공지 글과 예매처 공지 상세
- **네이버 뉴스 검색:** 키를 넣었을 때만 공지 후보 찾기에 써요

차단되거나 접근이 막힌 페이지는 우회하지 않고 건너뛰어요. 수집이 실패하거나 결과가 비어도 기존 데이터를 지우지 않아요.

## 자동 갱신

GitHub Actions가 정해진 시각에 데이터를 받아 저장소에 커밋하고, Vercel이 그 커밋으로 사이트를 다시 만들어요.

| 작업 | 파일 | 시각(KST) | 하는 일 |
| --- | --- | --- | --- |
| 매일 받아오기 | `.github/workflows/daily.yml` | 매일 06:17 | 공연 정보, 포스터, 캐스팅 스케줄, 티켓 오픈, 할인, 공지, 상세 이미지 |
| 공지 확인 | `.github/workflows/notices.yml` | 10·13·16·19·22시 17분 | 새 캐스팅 공지, 티켓 오픈, 할인 |

정각 예약은 GitHub에서 밀리기 쉬워서 17분에 두었어요. 그래도 GitHub가 바쁘면 늦게 돌 수 있어요. Actions 탭에서 **Run workflow**로 바로 돌릴 수도 있어요.

### 필요한 Secrets

저장소 Settings → Secrets and variables → Actions에 넣어요.

- **`KOPIS_API_KEY`:** 공연 정보 받기(필수)
- **`NAVER_CLIENT_ID`, `NAVER_CLIENT_SECRET`:** 네이버 뉴스 검색(없으면 이 단계만 건너뜀)
- **`OPENAI_API_KEY`:** 캐스팅표 이미지 인식(기본 꺼짐, 별도 요금 발생)

이미지 인식 켜는 방법과 비용은 [CASTING_AUTOMATION.md](CASTING_AUTOMATION.md)에 있어요.

## 직접 돌려 보기

Node 22를 써요. 따로 설치할 패키지는 없어요.

```bash
npm run build     # dist/에 사이트 만들기
npm run preview   # 만든 뒤 dist/를 로컬에서 띄우기
npm test          # 테스트
```

데이터를 직접 받으려면 키를 환경변수로 넣고 돌려요.

```bash
KOPIS_API_KEY=... npm run fetch   # 공연 정보
npm run casting                   # data/casting/src/의 캐스팅 표 텍스트를 JSON으로 바꾸기
npm run openings                  # 티켓 오픈
npm run discounts                 # 할인
npm run notices                   # 공지
```

## 폴더 구성

- **`index.html`, `src/`:** 화면과 스타일, 브라우저에서 도는 코드
- **`scripts/`:** 데이터 수집과 사이트 빌드(`build-site.mjs`)
- **`data/`:** 수집한 데이터. `*.manual.json`은 직접 확인해서 넣은 데이터라 자동 수집이 덮어쓰지 않아요
- **`data/casting/`:** 작품별 캐스팅 스케줄(KOPIS 작품 번호 `PF…`가 파일 이름)
- **`config.json`:** 수집 범위(지역, 좌석 수, 기간, 뺄 키워드)와 예매처별 상품 번호
- **`tests/`:** `node --test` 테스트
- **`pages-redirect/`:** 예전 GitHub Pages 주소를 새 주소로 넘겨 주는 페이지

## 배포

`main`에 푸시하면 Vercel이 `node scripts/build-site.mjs`로 `dist/`를 만들어 https://musical-moa.vercel.app 에 올려요. 다른 브랜치는 미리보기 주소로 올라가요.
