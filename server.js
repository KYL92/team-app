// 주소마다 할 일. docs/api.md 의 API 목록과 한 줄씩 짝이 맞아야 한다.
const { createApp, HttpError, sendJson } = require('./lib/app.js');
const db = require('./db.js');

async function handleApi(req, res, pathname, query) {
  const { method } = req;

  // 뼈대: 서버와 데이터베이스가 이어졌는지 확인한다.
  if (method === 'GET' && pathname === '/api/hello') {
    return sendJson(res, 200, await db.status());
  }

  throw new HttpError(404, '없는 주소입니다.');
}

module.exports = createApp(handleApi, module);
