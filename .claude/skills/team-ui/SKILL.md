---
name: team-ui
description: 빌려줘의 화면(public 폴더)을 만들거나 고치는 방법. ui-developer가 사용한다.
---

# 화면

근거: `docs/ui.md`, `docs/api.md`, `docs/tech.md`.

1. `public/`에는 시안이 있다. 새로 만들지 말고 `app.js`의 예시 데이터와 가짜 API를 `fetch`(A1~A5)로 바꾼다.
2. 배치, 색, 알림 글, 누르면 일어나는 일, 비어 있을 때와 기다릴 때는 `docs/ui.md` 그대로 한다.
3. 실패하면 응답의 `error` 글을 그대로 보여 준다. 204는 본문이 없으므로 JSON으로 읽지 않는다.
4. 사용자가 적은 글과 서버에서 받은 글은 `textContent`로 넣는다.
5. 시안에 이미 있는 처리(기다리는 단추 막기, 늦게 온 날짜 응답 버리기)는 지키고, 새로고침해도 빌린 것이 남는지 확인한다.
