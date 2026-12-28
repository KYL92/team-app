// SQL 을 실행하는 함수를 모아 둔다. SQL 은 이 파일과 schema.sql 에만 적는다.
// 값은 SQL 문장에 이어 붙이지 않고 ? 자리에 따로 넘긴다.  예: all('SELECT * FROM items WHERE id = ?', [id])
const { all, place } = require('./lib/connect.js');

// 뼈대: 데이터베이스와 이어졌는지, 표가 몇 개인지 알려 준다.
async function status() {
  const tables = await all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'");
  return { place, tables: tables.length };
}

module.exports = { status };
