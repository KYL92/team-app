# 기술 조건

코드를 만들 때 지키는 것. 팀에서 고치지 않아도 된다.

- Node.js 22.13 이상. npm 패키지는 설치하지 않는다.
- `node server.js` 로 켠다. 주소는 http://localhost:3000 이다.
- 환경 변수 `PORT`(기본 3000)와 `DB_FILE`(기본 data/app.db)을 읽는다. 시험할 때는 이 값을 바꿔 진짜 데이터를 건드리지 않는다.

| 파일 | 하는 일 | 고쳐도 되나 |
|---|---|---|
| `schema.sql` | 표 만들기와 처음 데이터. 서버를 켤 때마다 실행된다 | 고친다 |
| `db.js` | SQL 을 실행하는 함수. 모두 async | 고친다 |
| `server.js` | 주소마다 할 일. `docs/api.md` 의 목록과 짝이 맞는다 | 고친다 |
| `public/` | 화면 | 고친다 |
| `test/` | 자동 시험. `node --test` 로 돌린다 | 고친다 |
| `lib/app.js` | 요청 읽기, 응답 보내기, 켜기. `sendJson`, `readJson`, `HttpError`, `isRealDate`, `seoulNow` 를 준다 | 그대로 쓴다 |
| `lib/connect.js` | 데이터베이스에 잇기. `all`, `run`, `isUnique`, `isForeignKey` 를 준다 | 그대로 쓴다 |
| `api/index.js`, `vercel.json`, `package.json` | Vercel 에 올릴 때 쓴다 | 그대로 둔다 |
| `tools/` | 수업에서 쓰는 도구 | 그대로 둔다 |

- SQL 은 `schema.sql` 과 `db.js` 에만 적는다. 값은 문장에 이어 붙이지 않고 `?` 자리에 따로 넘긴다.
- 확인하고 저장하는 일은 한 문장으로 하거나 표의 제약 조건에 맡긴다. 온라인에서는 요청마다 연결이 새로 열려 `BEGIN` 을 나누어 보낼 수 없다.
- 여러 사람이 동시에 눌러도 규칙이 지켜지게 표의 제약 조건으로 한 번 더 막는다.
- “오늘”은 `seoulNow().date` 로 구한다. 온라인 서버의 시계는 우리나라보다 9시간 늦다.
- `GET /api/hello` 는 서버와 데이터베이스가 이어졌는지 보는 주소다. `docs/api.md` 의 목록에는 없지만 지우지 않는다. `db.js` 의 `status` 도 그대로 둔다.
- 사용자가 적은 글은 화면에 `textContent` 로 넣는다.
- 비밀번호, 열쇠, 접속 주소는 코드와 문서에 적지 않는다. 환경 변수로만 읽는다.
- 온라인 데이터베이스는 `lib/connect.js` 가 맡는다. 따로 만들지 않는다.
