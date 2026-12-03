# 대금이 오피스

승철 님의 개인 AI 비서실 현황판. 연습실 홍보, 초견 악보 라운지, 악단 라운지, 생활·행정 진행 상황을 한 화면에서 봅니다.

- 주소: https://winningiron.github.io/daegeum-office/
- 폰에서 열고 **홈 화면에 추가**하면 앱처럼 전체 화면으로 실행됩니다. (PWA)

## 구성

```
index.html      화면 뼈대 (상단 헤더 · 홈 / 예약·일정 / AI 연동 탭)
styles.css      디자인 (크림 톤 · 카드형 모바일 대시보드)
app.js          status.json 을 읽어 화면을 그림
status.json     현황 데이터 (이 파일만 고치면 화면이 바뀝니다)
manifest.json   홈 화면 추가용 앱 정보
assets/         히어로 일러스트, 앱 아이콘
```

## status.json 고치기

| 필드 | 설명 |
| --- | --- |
| `updated_at` | 마지막 갱신 시각. 상단 `LIVE · MM.DD` 와 각주에 표시됩니다. |
| `headline` | 히어로 말풍선 문구. `{today}` · `{active}` · `{schedules}` · `{channels}` · `{agents}` 는 실제 숫자로 자동 치환됩니다. |
| `channels[]` | 홈의 영역별 카드 4개. `name` · `emoji` · `tone`(rose/blue/green/amber) · `badge` · `items`(2~3줄) · `detail`(상세 보기 모달의 `intro` 와 `rows`) |
| `schedules[]` | `예약·일정` 탭 목록. `title` · `time` · `date`(YYYY-MM-DD) · `repeat` · `state`(완료/예정/기한/대기) · `note` |
| `external_agents[]` | 다른 AI가 올리는 작업 상태. `name` · `emoji` · `role` · `status`(진행/대기/완료/오류) · `task` · `updated_at` |

`status.json` 은 화면에서 바로 읽히므로, 고친 뒤 GitHub에 커밋하면 모든 기기에 반영됩니다.

## 다른 AI 연동

`AI 연동` 탭의 **규격 복사 / 지시문 복사** 버튼으로 다른 AI에게 그대로 보낼 수 있는 문구를 복사합니다.
받은 상태 JSON은 두 가지 방법으로 반영됩니다.

1. 이 페이지의 **올라온 상태 붙여넣기** 칸에 붙여넣기 — 이 기기에만 저장되고 홈에도 바로 표시됩니다.
2. `status.json` 의 `external_agents` 를 직접 수정하고 커밋 — 모든 기기에 반영됩니다.

## 개인정보 원칙

이 저장소는 공개 페이지입니다. 전화번호·이메일·주민번호·생년월일·집/연습실 상세 주소·계좌번호·금액이나 채무 내역은 넣지 않습니다. 작업 이름과 상태만 적습니다.

## 배포

`main` 브랜치 루트를 GitHub Pages 로 배포합니다. 별도 빌드 과정은 없습니다.
