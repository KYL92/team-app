---
name: team-db
description: 빌려줘의 표와 SQL(schema.sql, db.js)을 만들거나 고치는 방법. db-designer가 사용한다.
---

# 표와 SQL

근거: `docs/db-design.md`(표), `docs/api.md`(API가 필요로 하는 값), `docs/requirements.md` 4절(처음 데이터), `docs/tech.md`.

1. `schema.sql`을 `docs/db-design.md`와 열, 자료형, 제약 조건까지 맞대어 본다. 이미 맞으면 그대로 둔다. 서버를 켤 때마다 실행되므로 두 번 실행해도 같아야 한다.
2. `db.js`에 A1~A5가 필요로 하는 함수를 async로 만든다. `status`는 남긴다.
3. SQL은 `schema.sql`과 `db.js`에만 적고, 값은 `?`로 넘긴다. `lib/connect.js`의 `all`, `run`을 쓴다.
4. 하루 한 사람(R1)은 `UNIQUE (item_id, date)`에 맡긴다. 먼저 조회하고 저장하면 동시에 누를 때 뚫린다.
5. 온라인에서는 `BEGIN`을 나누어 보낼 수 없으므로, 확인과 저장은 한 문장으로 한다. 취소(R3)도 지난 날짜가 지워지지 않는 조건을 삭제 문장에 함께 건다.
6. 날짜가 지났는지 판단하는 "오늘"은 서버가 값으로 넘긴다. SQL의 `date('now')`는 우리나라 날짜가 아니다. 저장 함수는 날짜를 따지지 않는다(시험에서 지난 대여를 넣을 때 쓴다).
7. 확인할 때는 `DB_FILE`을 임시 파일로 두고 `TURSO_DATABASE_URL`을 비운다. 진짜 데이터를 건드리지 않기 위해서다.
