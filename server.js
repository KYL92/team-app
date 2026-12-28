// 주소마다 할 일. docs/api.md 의 API 목록과 한 줄씩 짝이 맞아야 한다.
const { createApp, HttpError, sendJson, readJson, isRealDate, seoulNow } = require('./lib/app.js');
const db = require('./db.js');

async function handleApi(req, res, pathname, query) {
  const { method } = req;

  // 뼈대: 서버와 데이터베이스가 이어졌는지 확인한다.
  if (method === 'GET' && pathname === '/api/hello') {
    return sendJson(res, 200, await db.status());
  }

  // A1. 물품 목록
  if (method === 'GET' && pathname === '/api/items') {
    return sendJson(res, 200, await db.listItems());
  }

  // A2. 회원 목록
  if (method === 'GET' && pathname === '/api/members') {
    return sendJson(res, 200, await db.listMembers());
  }

  // A3. 그날 빌린 목록
  if (method === 'GET' && pathname === '/api/rentals') {
    const date = query.get('date');
    if (!isRealDate(date)) throw new HttpError(400, '날짜를 골라 주세요.');
    return sendJson(res, 200, await db.listRentals(date));
  }

  // A4. 빌리기
  if (method === 'POST' && pathname === '/api/rentals') {
    const { itemId, memberId, date } = await readJson(req);
    if (!Number.isSafeInteger(itemId) || !Number.isSafeInteger(memberId) || !isRealDate(date)) {
      throw new HttpError(400, '물품, 이름, 날짜를 모두 골라 주세요.');
    }
    if (date < seoulNow().date) throw new HttpError(400, '지난 날짜는 빌릴 수 없습니다.'); // R2
    try {
      return sendJson(res, 201, await db.createRental({ itemId, memberId, date }));
    } catch (error) {
      if (db.isUnique(error)) throw new HttpError(409, '그날은 이미 빌린 물품입니다.'); // R1
      if (db.isForeignKey(error)) throw new HttpError(400, '없는 물품이거나 없는 회원입니다.');
      throw error;
    }
  }

  // A5. 취소하기
  const rentalPath = pathname.match(/^\/api\/rentals\/([^/]+)$/);
  if (method === 'DELETE' && rentalPath) {
    const id = Number(rentalPath[1]);
    if (!/^\d+$/.test(rentalPath[1]) || !Number.isSafeInteger(id)) {
      throw new HttpError(400, '대여 번호가 올바르지 않습니다.');
    }
    const result = await db.cancelRental(id, seoulNow().date);
    if (result === 'past') throw new HttpError(400, '지난 날짜의 대여는 취소할 수 없습니다.'); // R3
    if (result === 'notFound') throw new HttpError(404, '없는 대여입니다.');
    return sendJson(res, 204);
  }

  throw new HttpError(404, '없는 주소입니다.');
}

module.exports = createApp(handleApi, module);
