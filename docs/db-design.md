# 표 설계서

- 마지막으로 고친 날: 2일차

## 1. 표와 관계 (ERD)

| 하나 (1) | 여럿 (N) | 잇는 열 |
|---|---|---|
| items | rentals | rentals.item_id → items.id |
| members | rentals | rentals.member_id → members.id |

## 2. 표

### items (물품)

| 열 | 자료형 | 제약 조건 | 뜻 |
|---|---|---|---|
| id | INTEGER | PRIMARY KEY | 물품 번호 |
| name | TEXT | NOT NULL, UNIQUE | 물품 이름 |

### members (회원)

| 열 | 자료형 | 제약 조건 | 뜻 |
|---|---|---|---|
| id | INTEGER | PRIMARY KEY | 회원 번호 |
| name | TEXT | NOT NULL, UNIQUE | 회원 이름. 같은 이름은 넣지 않는다 |

### rentals (대여)

| 열 | 자료형 | 제약 조건 | 뜻 |
|---|---|---|---|
| id | INTEGER | PRIMARY KEY | 대여 번호 |
| item_id | INTEGER | NOT NULL, REFERENCES items(id) | 어느 물품인가 |
| member_id | INTEGER | NOT NULL, REFERENCES members(id) | 누가 빌렸나 |
| date | TEXT | NOT NULL | 쓰는 날짜 (2027-01-15 모양). 누른 날이 아니다 |

묶은 제약 조건: UNIQUE (item_id, date)

다음에 정할 것: 취소한 대여의 번호가 다시 쓰일 수 있다 (가장 큰 번호를 지웠을 때)

## 3. 규칙을 지키는 자리

| 규칙 | 표에서 막는 것 | 서버에서 막는 것 |
|---|---|---|
| R1 하루에 한 사람 | rentals 의 UNIQUE (item_id, date) | UNIQUE 오류를 409 로 바꿔 답하기 |
| R2 지난 날짜 | 없음 | 오늘과 견주어 400 |
| R3 지난 것은 취소 못 함 | 없음 | 빌린 날짜를 오늘과 견주어 400 |
