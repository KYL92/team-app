// 데이터베이스에 잇는 부분. 고치지 않는다. SQL 은 db.js 와 schema.sql 에 적는다.
// 환경 변수 TURSO_DATABASE_URL 이 없으면 내 컴퓨터의 파일(SQLite), 있으면 온라인 데이터베이스(Turso).
const fs = require('node:fs');
const path = require('node:path');
const { HttpError } = require('./app.js');

const SCHEMA_FILE = path.join(__dirname, '..', 'schema.sql');
const TURSO_URL = process.env.TURSO_DATABASE_URL;
const ON_VERCEL = Boolean(process.env.VERCEL) || __dirname.startsWith('/var/task');

function openFile() {
  const { DatabaseSync } = require('node:sqlite'); // 온라인일 때는 불러오지 않는다
  const file = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'app.db');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(fs.readFileSync(SCHEMA_FILE, 'utf8'));
  return {
    all: async (sql, args = []) => db.prepare(sql).all(...args).map((row) => ({ ...row })),
    run: async (sql, args = []) => {
      const { changes, lastInsertRowid } = db.prepare(sql).run(...args);
      return { changes: Number(changes), lastInsertRowid: Number(lastInsertRowid) };
    },
  };
}

// Vercel 에는 파일을 저장할 수 없다. 온라인 데이터베이스를 잇기 전(3, 4일차)에는 까닭을 알려 준다.
function openNothing() {
  const fail = async () => { throw new HttpError(503, '온라인 데이터베이스를 아직 잇지 않았습니다.'); };
  return { all: fail, run: fail };
}

function openTurso(url) {
  const endpoint = `${url.replace(/^libsql:\/\//, 'https://').replace(/\/+$/, '')}/v2/pipeline`;
  const toArg = (value) => {
    if (value === null || value === undefined) return { type: 'null' };
    if (typeof value === 'string') return { type: 'text', value };
    if (Number.isSafeInteger(value)) return { type: 'integer', value: String(value) };
    if (typeof value === 'number') return { type: 'float', value };
    throw new TypeError(`SQL 에 넘길 수 없는 값입니다: ${typeof value}`);
  };
  const fromValue = ({ type, value }) => (type === 'null' ? null : type === 'integer' ? Number(value) : value);

  // SQL 여러 개를 한 번에 보내고 결과를 차례로 돌려준다.
  async function send(statements) {
    const requests = [{ sql: 'PRAGMA foreign_keys = ON' }, ...statements].map((stmt) => ({ type: 'execute', stmt }));
    requests.push({ type: 'close' });
    let response;
    let body;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.TURSO_AUTH_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ requests }),
      });
      if (response.ok) body = await response.json();
    } catch {
      throw new Error('온라인 데이터베이스에 닿지 못했습니다.'); // 주소나 열쇠가 기록에 남지 않게 원래 오류는 붙이지 않는다
    }
    if (!response.ok) throw new Error(`온라인 데이터베이스가 거절했습니다. (HTTP ${response.status})`);
    return requests.slice(0, -1).map((_, i) => {
      const item = body?.results?.[i];
      if (item?.type !== 'ok') throw new Error(item?.error?.message || '온라인 데이터베이스의 답을 읽지 못했습니다.');
      return item.response.result;
    }).slice(1);
  }

  // 표는 첫 요청 때 한 번만 만든다. 실패하면 다음 요청에서 다시 해 본다.
  let ready;
  const makeTables = () => {
    ready ??= send(fs.readFileSync(SCHEMA_FILE, 'utf8').replace(/--.*$/gm, '').split(';')
      .map((sql) => sql.trim()).filter(Boolean).map((sql) => ({ sql })))
      .catch((error) => { ready = undefined; throw error; });
    return ready;
  };
  const execute = async (sql, args = []) => {
    await makeTables();
    const [result] = await send([{ sql, args: args.map(toArg) }]);
    return result;
  };
  return {
    all: async (sql, args) => {
      const { cols, rows } = await execute(sql, args);
      return rows.map((row) => Object.fromEntries(cols.map((col, i) => [col.name, fromValue(row[i])])));
    },
    run: async (sql, args) => {
      const result = await execute(sql, args);
      return { changes: result.affected_row_count, lastInsertRowid: Number(result.last_insert_rowid) };
    },
  };
}

// all(sql, 값들): 찾은 행의 배열.  run(sql, 값들): { changes, lastInsertRowid }.
const { all, run } = TURSO_URL ? openTurso(TURSO_URL) : ON_VERCEL ? openNothing() : openFile();

module.exports = {
  all,
  run,
  place: TURSO_URL ? '온라인' : '내 컴퓨터',
  isUnique: (error) => error.message.includes('UNIQUE constraint failed'),
  isForeignKey: (error) => error.message.includes('FOREIGN KEY constraint failed'),
};
