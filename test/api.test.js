// API 검사. 기대값은 docs/requirements.md, docs/api.md, docs/db-design.md, docs/tech.md 에서 가져왔다.
// 진짜 데이터를 건드리지 않게 임시 DB_FILE 을 쓰고 온라인 접속 환경 변수는 뺀다.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-api-'));
const DB_FILE = path.join(DIR, 'qa.db');

process.env.DB_FILE = DB_FILE; // 아래에서 db.js 를 불러 지난 대여를 넣는다
delete process.env.TURSO_DATABASE_URL;
delete process.env.TURSO_AUTH_TOKEN;

// 서울의 오늘에서 offset 일 떨어진 날짜
function day(offset) {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

const ITEMS = [
  { id: 1, name: '빔프로젝터' },
  { id: 2, name: '캠핑 의자 세트' },
  { id: 3, name: '블루투스 스피커' },
  { id: 4, name: '보드게임 상자' },
];
const MEMBERS = [{ id: 1, name: '민지' }, { id: 2, name: '준호' }, { id: 3, name: '서연' }];
const RENTAL_KEYS = ['id', 'itemId', 'memberId', 'memberName', 'date'];

const MSG = {
  date: '날짜를 골라 주세요.',
  missing: '물품, 이름, 날짜를 모두 골라 주세요.',
  unknown: '없는 물품이거나 없는 회원입니다.',
  past: '지난 날짜는 빌릴 수 없습니다.',
  taken: '그날은 이미 빌린 물품입니다.',
  badId: '대여 번호가 올바르지 않습니다.',
  cancelPast: '지난 날짜의 대여는 취소할 수 없습니다.',
  noRental: '없는 대여입니다.',
};

let server;
let port;
let serverLog = '';

function freePort() {
  return new Promise((resolve) => {
    const probe = net.createServer().listen(0, () => {
      const { port: free } = probe.address();
      probe.close(() => resolve(free));
    });
  });
}

async function start() {
  port = await freePort();
  // 서버의 시계가 서울이 아니어도 '오늘'은 서울 날짜여야 한다
  server = spawn(process.execPath, ['server.js'], {
    cwd: ROOT, env: { ...process.env, PORT: String(port), DB_FILE, TZ: 'Pacific/Honolulu' },
  });
  server.stderr.on('data', (d) => { serverLog += d; });
  for (let i = 0; i < 80; i += 1) {
    if (server.exitCode !== null) break;
    if (await fetch(`http://localhost:${port}/api/hello`).catch(() => null)) return;
    await new Promise((r) => { setTimeout(r, 100); });
  }
  throw new Error(`서버가 켜지지 않음: ${serverLog}`);
}

async function stop() {
  if (!server || server.exitCode !== null || server.signalCode !== null) return;
  const closed = new Promise((r) => { server.once('exit', r); });
  server.kill();
  await closed;
}

async function call(method, url, body, raw) {
  const res = await fetch(`http://localhost:${port}${url}`, {
    method,
    headers: body === undefined && raw === undefined ? {} : { 'Content-Type': 'application/json' },
    body: raw !== undefined ? raw : body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return {
    status: res.status,
    type: res.headers.get('content-type'),
    text,
    body: text ? JSON.parse(text) : undefined,
  };
}

const rent = (itemId, memberId, date) => call('POST', '/api/rentals', { itemId, memberId, date });
const list = (date) => call('GET', `/api/rentals?date=${date}`);

function assertFail(res, status, message, label = '') {
  assert.equal(res.status, status, `${label} ${res.text}`);
  assert.deepEqual(res.body, { error: message }, label);
  assert.match(res.type, /application\/json/);
}

// 키의 차례까지 견준다
function assertJson(res, status, expected) {
  assert.equal(res.status, status, res.text);
  assert.match(res.type, /application\/json/);
  assert.equal(JSON.stringify(res.body), JSON.stringify(expected));
}

before(start);
after(async () => {
  await stop();
  fs.rmSync(DIR, { recursive: true, force: true });
});

test('A1 물품 네 개가 번호 순, 키는 id, name', async () => {
  assertJson(await call('GET', '/api/items'), 200, ITEMS);
});

test('A2 회원 세 명이 번호 순, 키는 id, name', async () => {
  assertJson(await call('GET', '/api/members'), 200, MEMBERS);
});

test('A3 빌린 것이 없으면 []', async () => {
  assertJson(await list(day(100)), 200, []);
});

test('A3 date 가 없거나 모양이 아니면 400', async () => {
  for (const url of ['/api/rentals', '/api/rentals?date=', '/api/rentals?date=abc',
    '/api/rentals?date=2027-1-5', '/api/rentals?date=20270115', '/api/rentals?date=2027/01/15',
    '/api/rentals?date=2027-01-15x']) {
    assertFail(await call('GET', url), 400, MSG.date, url);
  }
});

test('F1, F2, A3, A4 빌리면 201 로 저장한 것이 오고 그날 목록에 물품 번호 순으로 보인다', async () => {
  const date = day(10);
  const made = {};
  for (const [itemId, memberId] of [[3, 1], [1, 2], [4, 3], [2, 1]]) {
    const res = await rent(itemId, memberId, date);
    assert.equal(res.status, 201, res.text);
    assert.deepEqual(Object.keys(res.body), RENTAL_KEYS);
    assert.ok(Number.isInteger(res.body.id));
    assert.deepEqual(res.body, {
      id: res.body.id, itemId, memberId, memberName: MEMBERS[memberId - 1].name, date,
    });
    made[itemId] = res.body;
  }
  assertJson(await list(date), 200, [made[1], made[2], made[3], made[4]]);
  assertJson(await list(day(11)), 200, []);
});

test('A4 세 값이 빠졌거나 숫자, 날짜의 모양이 아니면 400', async () => {
  const date = day(20);
  const ok = { itemId: 1, memberId: 1, date };
  const bodies = [
    {}, { memberId: 1, date }, { itemId: 1, date }, { itemId: 1, memberId: 1 },
    { ...ok, itemId: null }, { ...ok, memberId: null }, { ...ok, date: null },
    { ...ok, itemId: 'abc' }, { ...ok, memberId: 'abc' }, { ...ok, itemId: 1.5 },
    { ...ok, itemId: true }, { ...ok, memberId: [1] }, { ...ok, date: '' },
    { ...ok, date: '2027-1-5' }, { ...ok, date: 20270115 },
  ];
  for (const body of bodies) {
    assertFail(await call('POST', '/api/rentals', body), 400, MSG.missing, JSON.stringify(body));
  }
  assertJson(await list(date), 200, []);
});

test('A4 JSON 이 아닌 본문도 400 과 { error } 로 답한다', async () => {
  for (const raw of ['', '{', 'null', '[]', '"x"']) {
    const res = await call('POST', '/api/rentals', undefined, raw);
    assert.equal(res.status, 400, `${raw} ${res.text}`);
    assert.deepEqual(Object.keys(res.body), ['error']);
  }
});

test('A4 없는 물품이나 회원은 400', async () => {
  const date = day(21);
  for (const [itemId, memberId] of [[99, 1], [1, 99], [99, 99], [0, 1], [1, -1]]) {
    assertFail(await rent(itemId, memberId, date), 400, MSG.unknown, `${itemId},${memberId}`);
  }
  assertJson(await list(date), 200, []);
});

test('R2 어제와 그 전은 400, 오늘과 내일은 201', async () => {
  assertFail(await rent(1, 1, day(-1)), 400, MSG.past, '어제');
  assertFail(await rent(1, 1, day(-400)), 400, MSG.past, '오래 전');
  assert.equal((await rent(1, 1, day(0))).status, 201);
  assert.equal((await rent(1, 1, day(1))).status, 201);
  assertJson(await list(day(-1)), 200, []);
});

test('R1 같은 물품, 같은 날 두 번이면 409. 다른 물품, 다른 날은 된다', async () => {
  const date = day(30);
  assert.equal((await rent(1, 1, date)).status, 201);
  assertFail(await rent(1, 2, date), 409, MSG.taken, '다른 회원');
  assertFail(await rent(1, 1, date), 409, MSG.taken, '같은 회원');
  assert.equal((await rent(2, 2, date)).status, 201);
  assert.equal((await rent(1, 2, day(31))).status, 201);
  assert.equal((await list(date)).body.length, 2);
});

test('R1 동시에 30번 보내면 하나만 201, 나머지는 409 (10번 되풀이)', async () => {
  for (let round = 0; round < 10; round += 1) {
    const date = day(40 + round);
    const results = await Promise.all(Array.from({ length: 30 }, (_, i) => rent(1, (i % 3) + 1, date)));
    const won = results.filter((r) => r.status === 201);
    assert.equal(won.length, 1, results.map((r) => r.status).join(','));
    for (const r of results.filter((x) => x.status !== 201)) assertFail(r, 409, MSG.taken);
    assertJson(await list(date), 200, [won[0].body]);
  }
});

test('R1 서버를 거치지 않아도 표의 제약 조건이 막는다', async () => {
  const db = require('../db.js');
  const date = day(60);
  await db.createRental({ itemId: 1, memberId: 1, date });
  await assert.rejects(db.createRental({ itemId: 1, memberId: 2, date }), (e) => db.isUnique(e));
});

test('F3, A5 취소하면 204 본문 없음, 그날이 비고 다시 빌릴 수 있다. 두 번 취소는 404', async () => {
  // 그날의 다른 물품 대여는 남아 있을 수 있으므로 물품 3 만 본다
  const item3 = async (date) => (await list(date)).body.filter((r) => r.itemId === 3);
  for (const date of [day(0), day(70)]) {
    const made = await rent(3, 1, date);
    assert.equal(made.status, 201, made.text);
    const res = await call('DELETE', `/api/rentals/${made.body.id}`);
    assert.equal(res.status, 204, res.text);
    assert.equal(res.text, '');
    assert.deepEqual(await item3(date), []);
    assertFail(await call('DELETE', `/api/rentals/${made.body.id}`), 404, MSG.noRental);
    const again = await rent(3, 2, date);
    assert.equal(again.status, 201, again.text);
    assert.deepEqual(await item3(date), [again.body]);
  }
});

test('db-design.md: 취소한 대여 번호는 다시 쓰지 않는다. 옛 번호의 취소가 남의 새 대여를 지우지 않는다', async () => {
  const date = day(75);
  const old = await rent(4, 1, date); // 가장 큰 번호
  assert.equal(old.status, 201, old.text);
  assert.equal((await call('DELETE', `/api/rentals/${old.body.id}`)).status, 204);
  await stop(); // 껐다 켜도 번호를 다시 쓰지 않아야 한다
  await start();
  const fresh = await rent(4, 2, date);
  assert.equal(fresh.status, 201, fresh.text);
  assert.ok(fresh.body.id > old.body.id, `옛 ${old.body.id}, 새 ${fresh.body.id}`);
  assertFail(await call('DELETE', `/api/rentals/${old.body.id}`), 404, MSG.noRental);
  assert.deepEqual((await list(date)).body.filter((r) => r.itemId === 4), [fresh.body]);
});

test('A5 번호가 숫자 모양이 아니면 400', async () => {
  for (const id of ['abc', '1.5', '-1', '1e3', '0x1', '7a', '%20']) {
    assertFail(await call('DELETE', `/api/rentals/${id}`), 400, MSG.badId, id);
  }
});

test('A5 없는 대여는 404', async () => {
  for (const id of ['999999', '0']) {
    assertFail(await call('DELETE', `/api/rentals/${id}`), 404, MSG.noRental, id);
  }
});

test('R3 지난 날짜의 대여는 취소하면 400 이고 기록이 남는다', async () => {
  const db = require('../db.js');
  for (const date of [day(-1), day(-400)]) {
    const past = await db.createRental({ itemId: 4, memberId: 3, date });
    assertFail(await call('DELETE', `/api/rentals/${past.id}`), 400, MSG.cancelPast, date);
    assertJson(await list(date), 200, [{ id: past.id, itemId: 4, memberId: 3, memberName: '서연', date }]);
  }
});

test('서버를 껐다 켜도 데이터가 남고, 처음 데이터가 늘지 않고, 취소한 것은 되살아나지 않는다', async () => {
  const date = day(80);
  const kept = await rent(1, 1, date);
  const gone = await rent(2, 2, date);
  assert.equal(kept.status, 201);
  assert.equal(gone.status, 201);
  assert.equal((await call('DELETE', `/api/rentals/${gone.body.id}`)).status, 204);
  await stop();
  await start();
  assertJson(await list(date), 200, [kept.body]);
  assertJson(await call('GET', '/api/items'), 200, ITEMS);
  assertJson(await call('GET', '/api/members'), 200, MEMBERS);
  assertFail(await rent(1, 2, date), 409, MSG.taken);
});

test('tech.md: GET /api/hello 가 그대로 있고, 없는 API 주소는 404 { error }', async () => {
  const hello = await call('GET', '/api/hello');
  assert.equal(hello.status, 200);
  assert.deepEqual(hello.body, { place: '내 컴퓨터', tables: 3 });
  const none = await call('GET', '/api/none');
  assert.equal(none.status, 404);
  assert.deepEqual(Object.keys(none.body), ['error']);
});

test('schema.sql 의 열, 자료형, 제약 조건이 docs/db-design.md 와 같다', () => {
  const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
  const clean = (s) => s.replace(/\s+/g, ' ').trim();

  const design = {};
  for (const section of read('docs/db-design.md').split(/^### /m).slice(1)) {
    const table = section.match(/^(\w+)/)[1];
    design[table] = [...section.split(/^## /m)[0].matchAll(/^\| (\w+) \| (\w+) \| ([^|]+) \|/gm)]
      .map(([, name, type, rule]) => clean(`${name} ${type} ${rule.replace(/,(?![^(]*\))/g, '')}`));
  }
  const unique = read('docs/db-design.md').match(/묶은 제약 조건: (UNIQUE \([^)]+\))/)[1];
  design.rentals.push(unique);

  const schema = {};
  const sql = read('schema.sql').replace(/--.*$/gm, '');
  for (const [, table, inside] of sql.matchAll(/CREATE TABLE IF NOT EXISTS (\w+) \(([\s\S]*?)\n\);/g)) {
    schema[table] = inside.split(/,\s*\n/).map(clean);
  }
  assert.deepEqual(schema, design);
});

test('tech.md: SQL 문은 server.js, api/, public/ 에 없다', () => {
  const sql = /\b(SELECT\s+[\w*]+.*\bFROM|INSERT\s+(OR\s+\w+\s+)?INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|CREATE\s+TABLE|DROP\s+TABLE)\b/;
  const files = ['server.js', 'api/index.js', 'public/app.js', 'public/index.html'];
  for (const file of files) {
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, file), 'utf8'), sql, file);
  }
});

test('서버가 시험 중에 오류를 남기지 않았다', () => {
  assert.doesNotMatch(serverLog.replace(/.*ExperimentalWarning.*\n?|.*--trace-warnings.*\n?/g, ''), /Error/);
});
