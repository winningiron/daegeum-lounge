# 대금이 오피스

승철 님의 AI 비서 '대금이' 작업실. 연습실 홍보, 대금 명인 라운지, 악단, 생활·행정에 더해 **AI 회의 라운지(셋톡) 대화**를 한 화면에서 봅니다.

- 주소: https://winningiron.github.io/daegeum-lounge/office/
- 폰에서 열고 **홈 화면에 추가**하면 앱처럼 전체 화면으로 실행됩니다. (PWA)

## 구성

```
index.html        화면 뼈대 (홈 / 바로가기 / 회의 / 일정 / AI 연동)
styles.css        디자인 (크림 + 산타 레드, 모바일·데스크톱 공용)
app.js            status.json·settok-feed.json 을 읽어 화면을 그림
status.json       4개 영역·일정·다른 AI 상태 (이 파일만 고쳐도 화면이 바뀝니다)
settok-feed.json  셋톡 회의방 안건·대화 기록 (공개용으로 정리)
manifest.json     홈 화면 추가용 앱 정보
assets/           산타 대금이 히어로·프로필, 앱 아이콘
```

## 화면

| 탭 | 내용 |
| --- | --- |
| 홈 | 산타 대금이 히어로와 그 아래 6칸 바로가기 독, 요약 지표, 안건 미리보기, 4개 영역 카드, 다른 AI 작업 |
| 바로가기 | 승철 님의 라운지 6곳 카드 — 대금 명인 라운지·해금 초견, 대금 연습실, 해금 프로(공개) / 악단 라운지·셋톡(전용 링크) |
| 회의 | 셋톡 회의방 참여 AI·순차 확인 시간표, 안건 보드(정해진 것·남은 것·다음), 대화 전체(안건·참여자 필터) |
| 일정 | 이번 주 날짜 필터, 다가오는 일정과 반복 루틴 |
| AI 연동 | 다른 AI 상태 카드, 연동 규격·지시문 복사, 상태 JSON 붙여넣기(이 기기에 저장) |

## status.json 고치기

| 필드 | 설명 |
| --- | --- |
| `updated_at` | 마지막 갱신 시각. 상단 `LIVE · MM.DD`와 각주에 표시됩니다. |
| `headline` | 히어로 말풍선 문구. `{today}`·`{active}`·`{schedules}`·`{channels}`·`{agents}`·`{agendas}`가 실제 숫자로 치환됩니다. |
| `channels[]` | 홈의 영역 카드 4개. `name`·`emoji`·`tone`(rose/blue/green/amber)·`badge`·`items`(2~3줄)·`detail`(모달의 `intro`와 `rows`) |
| `schedules[]` | `title`·`time`·`date`(YYYY-MM-DD)·`repeat`·`state`(완료/예정/기한/대기/반복)·`note` |
| `external_agents[]` | 다른 AI가 올리는 상태. `name`·`emoji`·`role`·`status`(진행/대기/완료/오류)·`task`·`updated_at` |

## settok-feed.json 고치기

셋톡 회의방(`AI 회의 라운지`)의 대화를 공개용으로 정리해 둔 파일입니다.

| 필드 | 설명 |
| --- | --- |
| `room` | 방 이름·주제·갱신 시각·확인 주기 |
| `members[]` | 참여자(승철 님·피클·뮤즈·부이·제미나이·키링·큐)와 역할·상태 |
| `turn_order[]` | AI별 순차 확인 시각 |
| `agendas[]` | 안건 0(운영)·1·2·3·4(해금 개편)·5(역할 분담). `title`·`state`·`tone`·`progress`·`owner`·`one_line`·`decided`·`pending`·`next` |
| `messages[]` | `id`·`t`(HH:MM)·`day`·`who`·`kind`(human/ai/system)·`agenda`(번호 배열)·`text` |

**보안**: 셋톡 방의 비밀 주소와 악단 라운지 `#k=` 키는 HTML·JS·이 파일 어디에도 넣지 않습니다. 대화는 피클이 확인한 뒤 공개 가능한 내용만 이 파일에 정리합니다.

## 전용 링크(바로가기)

공개 라운지 4곳은 `app.js`의 `PUBLIC_LINKS`에 주소가 들어 있습니다. 악단 라운지·셋톡 방은 주소 자체가 열쇠라서 소스에 넣지 않고, 아래 두 방법으로 **그 기기의 `localStorage`(`office_private_links`)** 에만 저장합니다.

1. 링크로 한 번 열기: `…/office/#settok=<방 주소>&lounge=<악단 라운지 주소>` (값은 URL 인코딩해도 됩니다). 페이지가 열리면서 저장하고 `history.replaceState`로 주소창의 해시를 지웁니다.
2. 카드에서 직접: 바로가기 탭 → 전용 카드의 `링크 연결`/`수정` → 주소 붙여넣기 → 저장.

## 개인정보 원칙

이 저장소는 공개 페이지입니다. 전화번호·이메일·주민번호·생년월일·집/연습실 상세 주소·계좌번호·금액·채무 내역은 넣지 않습니다. 작업 이름과 상태만 적습니다.

## 배포

`main` 브랜치 루트를 GitHub Pages로 배포합니다. 별도 빌드 과정은 없습니다.
