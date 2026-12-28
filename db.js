// SQL 을 실행하는 함수를 모아 둔다. SQL 은 이 파일과 schema.sql 에만 적는다.
// 값은 SQL 문장에 이어 붙이지 않고 ? 자리에 따로 넘긴다.  예: all('SELECT * FROM items WHERE id = ?', [id])
const { all, run, place, isUnique, isForeignKey } = require('./lib/connect.js');

// 뼈대: 데이터베이스와 이어졌는지, 표가 몇 개인지 알려 준다.
async function status() {
  const tables = await all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'");
  return { place, tables: tables.length };
}

// A1. 물품 전체 (번호 순)
async function listItems() {
  return all('SELECT id, name FROM items ORDER BY id');
}

// A2. 회원 전체 (번호 순)
async function listMembers() {
  return all('SELECT id, name FROM members ORDER BY id');
}

// A3. 그날 빌린 것 (물품 번호 순). 없으면 [].
async function listRentals(date) {
  return all(
    `SELECT rentals.id, rentals.item_id AS itemId, rentals.member_id AS memberId,
            members.name AS memberName, rentals.date
       FROM rentals JOIN members ON members.id = rentals.member_id
      WHERE rentals.date = ?
      ORDER BY rentals.item_id`,
    [date],
  );
}

// A4. 저장하고 저장한 것 하나를 돌려준다. 날짜는 따지지 않는다(R2 는 서버가 본다).
// R1 은 UNIQUE (item_id, date) 가, 없는 물품이나 회원은 REFERENCES 가 막고 오류를 던진다.
async function createRental({ itemId, memberId, date }) {
  const [rental] = await all(
    `INSERT INTO rentals (item_id, member_id, date) VALUES (?, ?, ?)
     RETURNING id, item_id AS itemId, member_id AS memberId,
       (SELECT name FROM members WHERE members.id = rentals.member_id) AS memberName, date`,
    [itemId, memberId, date],
  );
  return rental;
}

// A5. today 보다 지난 대여는 지우지 않는다(R3).
// 돌려주는 값: 'deleted' (지움), 'past' (지난 날짜라 남김), 'notFound' (없는 대여)
async function cancelRental(id, today) {
  const { changes } = await run('DELETE FROM rentals WHERE id = ? AND date >= ?', [id, today]);
  if (changes > 0) return 'deleted';
  const rows = await all('SELECT id FROM rentals WHERE id = ?', [id]);
  return rows.length > 0 ? 'past' : 'notFound';
}

module.exports = {
  status,
  listItems,
  listMembers,
  listRentals,
  createRental,
  cancelRental,
  isUnique,
  isForeignKey,
};
