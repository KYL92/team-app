---
name: team-api
description: 빌려줘의 서버와 API(server.js)를 만들거나 고치는 방법. api-developer가 사용한다.
---

# 서버와 API

근거: `docs/api.md`, `docs/requirements.md` 3절(규칙), `docs/db-design.md` 3절, `docs/tech.md`.

1. `server.js`의 `handleApi`에 A1~A5를 `docs/api.md`와 한 줄씩 짝이 맞게 만든다. 주소, 상태 코드, 응답의 키, 까닭 글을 글자 그대로 쓴다. 화면이 까닭 글을 그대로 보여 준다.
2. `lib/app.js`의 `sendJson`, `readJson`, `HttpError`, `isRealDate`, `seoulNow`를 쓴다. "오늘"은 `seoulNow().date`다.
3. SQL은 적지 않고 `db.js`의 함수만 부른다. 중복과 없는 번호의 오류는 `lib/connect.js`의 `isUnique`, `isForeignKey`로 가려 409, 400으로 답한다.
4. `GET /api/hello`와 마지막의 404, `module.exports = createApp(handleApi, module)`은 남긴다. npm 패키지는 쓰지 않는다.
5. 확인할 때는 `PORT`, `DB_FILE`을 임시 값으로 두고 `TURSO_DATABASE_URL`을 비운다. 내가 켠 서버는 끄고 끝낸다.
