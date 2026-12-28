# 표 설계서

- 마지막으로 고친 날: 4일차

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
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | 대여 번호. 취소한 번호는 다시 쓰지 않는다 |
| item_id | INTEGER | NOT NULL, REFERENCES items(id) | 어느 물품인가 |
| member_id | INTEGER | NOT NULL, REFERENCES members(id) | 누가 빌렸나 |
| date | TEXT | NOT NULL | 쓰는 날짜 (2027-01-15 모양). 누른 날이 아니다 |

묶은 제약 조건: UNIQUE (item_id, date)

## 3. 규칙을 지키는 자리

| 규칙 | 표에서 막는 것 | 서버에서 막는 것 |
|---|---|---|
| R1 하루에 한 사람 | rentals 의 UNIQUE (item_id, date) | UNIQUE 오류를 409 로 바꿔 답하기 |
| R2 지난 날짜 | 없음 | 오늘과 견주어 400 |
| R3 지난 것은 취소 못 함 | 없음 | 빌린 날짜를 오늘과 견주어 400 |

## 4. 처음부터 들어 있는 데이터

`schema.sql` 이 넣는다. 이미 있으면 다시 넣지 않는다. (requirements.md 4절)

| 표 | 넣는 이름 (적힌 차례) |
|---|---|
| items | 빔프로젝터, 캠핑 의자 세트, 블루투스 스피커, 보드게임 상자 |
| members | 민지, 준호, 서연 |
