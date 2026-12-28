// 화면 검사. 기대값은 docs/ui.md, docs/api.md, docs/requirements.md 에서 가져왔다.
// 설치된 Chrome 을 headless 로 켜 DevTools 프로토콜로 누른다 (npm 패키지 없음). Chrome 이 없으면 건너뛴다.
// CHROME=실행 파일 경로, SHOT_DIR=캡처를 남길 폴더 를 줄 수 있다.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const CHROME = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium'].find((f) => f && fs.existsSync(f));
const skip = CHROME ? false : 'Chrome 이 없음';
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-ui-'));
const DB_FILE = path.join(DIR, 'qa.db');

process.env.DB_FILE = DB_FILE; // 아래에서 db.js 를 불러 지난 대여를 넣는다
delete process.env.TURSO_DATABASE_URL;
delete process.env.TURSO_AUTH_TOKEN;

function day(offset) {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

const ITEMS = ['빔프로젝터', '캠핑 의자 세트', '블루투스 스피커', '보드게임 상자'];
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

let server;
let chrome;
let socket;
let base;
let nextId = 0;
const waiting = new Map();
const held = []; // 붙잡아 둔 요청
let hold = null; // (request) => 붙잡을지
const sent = []; // 화면이 보낸 API 요청
const pageErrors = [];

function freePort() {
  return new Promise((resolve) => {
    const probe = net.createServer().listen(0, () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

function cdp(method, params = {}) {
  const id = ++nextId;
  socket.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => { waiting.set(id, { resolve, reject, method }); });
}

function onMessage({ data }) {
  const msg = JSON.parse(data);
  if (msg.id) {
    const w = waiting.get(msg.id);
    waiting.delete(msg.id);
    if (msg.error) w.reject(new Error(`${w.method}: ${msg.error.message}`));
    else w.resolve(msg.result);
    return;
  }
  if (msg.method === 'Runtime.exceptionThrown') pageErrors.push(msg.params.exceptionDetails.text);
  if (msg.method === 'Fetch.requestPaused') {
    const { requestId, request } = msg.params;
    sent.push({ method: request.method, url: request.url.replace(base, ''), body: request.postData });
    if (hold?.(request)) held.push(requestId);
    else cdp('Fetch.continueRequest', { requestId }).catch(() => {});
  }
}

async function js(expression) {
  const { result, exceptionDetails } = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
  return result.value;
}

async function until(check, label) {
  let last;
  for (let i = 0; i < 100; i += 1) {
    last = await check();
    if (last) return last;
    await sleep(50);
  }
  throw new Error(`기다려도 안 됨: ${label}`);
}

const state = () => js(`({
  date: document.querySelector('#date').value,
  message: document.querySelector('#message').textContent,
  color: getComputedStyle(document.querySelector('#message')).color,
  cards: [...document.querySelectorAll('#items li')].map((li) => ({
    name: li.querySelector('h2').textContent,
    who: li.querySelector('.who').textContent,
    button: li.querySelector('button').textContent,
    disabled: li.querySelector('button').disabled,
    bg: getComputedStyle(li).backgroundColor,
  })),
})`);
const WHITE = 'rgb(255, 255, 255)';
const GREEN = 'rgb(30, 142, 78)';
const RED = 'rgb(200, 55, 45)';
const isPaleBlue = (c) => { const [r, g, b] = c.match(/\d+/g).map(Number); return b > r && b > g && r > 200; };

// 진짜 마우스 누르기
async function click(index) {
  const { x, y } = await js(`(() => { const b = document.querySelectorAll('#items button')[${index}];
    b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  for (const type of ['mousePressed', 'mouseReleased']) {
    await cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  }
}
const pickDate = (value) => js(`(() => { const d = document.querySelector('#date'); d.value = '${value}';
  d.dispatchEvent(new Event('change', { bubbles: true })); })()`);
const pickMember = (value) => js(`document.querySelector('#member').value = '${value}'`);
const settled = (label, check) => until(async () => { const s = await state(); return check(s) && s; }, label);
const ready = () => settled('카드 네 개', (s) => s.cards.length === 4 && s.cards.every((c) => !c.disabled));

async function open() {
  await cdp('Page.navigate', { url: 'about:blank' });
  await cdp('Page.navigate', { url: `${base}/` });
  await until(() => js('document.querySelectorAll("#items li").length === 4'), '화면 열기');
}

const api = async (method, url, body) => {
  const res = await fetch(`${base}${url}`, { method, body: body && JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : undefined };
};

async function shot(name, width = 1024, height = 768) {
  if (!process.env.SHOT_DIR) return;
  await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 500 });
  const { data } = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  fs.writeFileSync(path.join(process.env.SHOT_DIR, `${name}.png`), Buffer.from(data, 'base64'));
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 1, mobile: false });
}

// 이 시험이 켠 서버만 켜고 끈다. 다시 켤 때도 같은 주소를 쓴다.
async function startServer() {
  server = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: new URL(base).port, DB_FILE } });
  await until(() => fetch(`${base}/api/hello`).catch(() => null), '서버 켜기');
}
async function stopServer() {
  if (server.exitCode !== null || server.signalCode !== null) return;
  const closed = new Promise((r) => { server.once('exit', r); });
  server.kill();
  await closed;
}

before(async () => {
  if (skip) return;
  const port = await freePort();
  base = `http://localhost:${port}`;
  await startServer();

  const profile = path.join(DIR, 'chrome');
  chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' });
  const portFile = path.join(profile, 'DevToolsActivePort');
  const debugPort = await until(() => fs.existsSync(portFile) && fs.readFileSync(portFile, 'utf8').split('\n')[0], 'Chrome 켜기');
  const target = await until(async () => (await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json())
    .find((t) => t.type === 'page'), 'Chrome 탭');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  socket.addEventListener('message', onMessage);
  await new Promise((r, j) => { socket.addEventListener('open', r); socket.addEventListener('error', j); });
  await cdp('Page.enable');
  await cdp('Runtime.enable');
  await cdp('Fetch.enable', { patterns: [{ urlPattern: `${base}/api/*` }] });
  // 컴퓨터의 시간대가 서울이 아니어도 '오늘'은 서울 날짜여야 한다
  await cdp('Emulation.setTimezoneOverride', { timezoneId: 'Pacific/Honolulu' });
});

after(async () => {
  socket?.close();
  for (const child of [chrome, server]) {
    if (child && child.exitCode === null && child.signalCode === null) {
      const closed = new Promise((r) => { child.once('exit', r); });
      child.kill();
      await closed;
    }
  }
  fs.rmSync(DIR, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

test('2절 배치: 머리띠, 날짜(오늘)와 이름 나란히, 알림 줄, 카드 네 개', { skip }, async () => {
  await open();
  const s = await ready();
  assert.equal(s.date, day(0));
  assert.equal(s.message, '');
  assert.deepEqual(s.cards.map((c) => [c.name, c.who, c.button, c.bg]), ITEMS.map((n) => [n, '', '빌리기', WHITE]));
  const layout = await js(`(() => { const top = (q) => document.querySelector(q).getBoundingClientRect().top;
    return { header: document.querySelector('header').textContent.trim(),
      headerBg: getComputedStyle(document.querySelector('header')).backgroundColor,
      order: [top('header'), top('#date'), top('#message'), top('#items')], date: top('#date'), member: top('#member'),
      options: [...document.querySelector('#member').options].map((o) => o.text) }; })()`);
  assert.equal(layout.header, '빌려줘');
  const [r, g, b] = layout.headerBg.match(/\d+/g).map(Number);
  assert.ok(b > r && b > g, layout.headerBg);
  assert.deepEqual(layout.order, [...layout.order].sort((x, y) => x - y));
  assert.equal(layout.date, layout.member);
  assert.deepEqual(layout.options.slice(1), ['민지', '준호', '서연']);
  await shot('1-first');
});

test('3절 F2 빌리기: A4 를 부르고 파란 카드, 이름, [취소], 초록 "빌렸습니다". 새로고침해도 남는다', { skip }, async () => {
  await open();
  await ready();
  await pickMember(2);
  sent.length = 0;
  await click(0);
  let s = await settled('빌렸습니다', (x) => x.message === '빌렸습니다' && !x.cards[0].disabled);
  assert.equal(s.color, GREEN);
  assert.equal(s.cards[0].button, '취소');
  assert.match(s.cards[0].who, /준호/);
  assert.ok(isPaleBlue(s.cards[0].bg), s.cards[0].bg);
  assert.equal(s.cards[1].bg, WHITE);
  const post = sent.find((q) => q.method === 'POST');
  assert.equal(post.url, '/api/rentals');
  assert.deepEqual(JSON.parse(post.body), { itemId: 1, memberId: 2, date: day(0) });
  await shot('2-borrowed');
  await open();
  s = await settled('새로고침', (x) => x.cards[0].button === '취소');
  assert.match(s.cards[0].who, /준호/);
});

test('3절 F3 취소: A5 를 부르고 흰 카드, 초록 "취소했습니다"', { skip }, async () => {
  await open();
  await settled('빌린 카드', (x) => x.cards[0].button === '취소' && !x.cards[0].disabled);
  sent.length = 0;
  await click(0);
  const s = await settled('취소', (x) => x.message === '취소했습니다' && !x.cards[0].disabled);
  assert.equal(s.color, GREEN);
  assert.deepEqual([s.cards[0].button, s.cards[0].who, s.cards[0].bg], ['빌리기', '', WHITE]);
  assert.match(sent.find((q) => q.method === 'DELETE').url, /^\/api\/rentals\/\d+$/);
  assert.deepEqual((await api('GET', `/api/rentals?date=${day(0)}`)).body, []);
  await shot('3-cancelled');
});

test('3절 F1 날짜 바꾸기: A3 를 부르고 그날의 모습으로 바뀐다', { skip }, async () => {
  await api('POST', '/api/rentals', { itemId: 3, memberId: 3, date: day(5) });
  await open();
  await ready();
  sent.length = 0;
  await pickDate(day(5));
  let s = await settled('그날', (x) => x.cards[2].button === '취소');
  assert.match(s.cards[2].who, /서연/);
  assert.deepEqual(sent.map((q) => [q.method, q.url]), [['GET', `/api/rentals?date=${day(5)}`]]);
  await pickDate(day(6));
  s = await settled('다른 날', (x) => x.cards[2].button === '빌리기' && !x.cards[2].disabled);
  assert.equal(s.cards[2].who, '');
});

test('3절 실패: 까닭 글이 붉은 글자 (이름 안 고름 400, 남이 먼저 빌림 409, 없는 대여 404, 날짜 비움 400)', { skip }, async () => {
  const date = day(7);
  await open();
  await ready();
  await pickDate(date);
  await ready();
  const failed = async (message) => {
    const s = await settled(message, (x) => x.message === message);
    assert.equal(s.color, RED);
    return s;
  };
  await click(0);
  await failed('물품, 이름, 날짜를 모두 골라 주세요.');
  await ready();

  await pickMember(1);
  const other = await api('POST', '/api/rentals', { itemId: 2, memberId: 3, date });
  await click(1);
  let s = await failed('그날은 이미 빌린 물품입니다.');
  await shot('4-failed');
  s = await settled('남의 대여가 보임', (x) => x.cards[1].button === '취소' && !x.cards[1].disabled);
  assert.match(s.cards[1].who, /서연/);

  await api('DELETE', `/api/rentals/${other.body.id}`);
  await click(1);
  await failed('없는 대여입니다.');

  await pickDate('');
  s = await failed('날짜를 골라 주세요.');
  assert.ok(s.cards.every((c) => c.disabled));
});

test('4절 지난 날짜: 빌리기와 취소를 누를 수 없다', { skip }, async () => {
  const db = require('../db.js');
  await db.createRental({ itemId: 4, memberId: 1, date: day(-1) });
  await open();
  await ready();
  await pickDate(day(-1));
  const s = await settled('어제', (x) => x.cards[3].button === '취소');
  assert.ok(s.cards.every((c) => c.disabled), JSON.stringify(s.cards));
  assert.match(s.cards[3].who, /민지/);
  sent.length = 0;
  await click(0);
  await click(3);
  await sleep(300);
  assert.deepEqual(sent, []);
  await shot('5-past');
});

test('4절 기다리는 동안: 누른 단추를 다시 누를 수 없다 (빌리기, 취소, 날짜를 오가도)', { skip }, async () => {
  const date = day(8);
  await open();
  await ready();
  await pickDate(date);
  await ready();
  await pickMember(1);
  for (const [method, done] of [['POST', '빌렸습니다'], ['DELETE', '취소했습니다']]) {
    sent.length = 0;
    hold = (request) => request.method === method;
    await click(0);
    await until(() => held.length === 1, `${method} 붙잡기`);
    assert.equal((await state()).cards[0].disabled, true);
    await click(0);
    await click(0);
    await pickDate(day(9));
    await settled('다른 날', (x) => !x.cards[0].disabled);
    await pickDate(date);
    await sleep(300);
    assert.equal((await state()).cards[0].disabled, true, '돌아와도 막혀 있어야 함');
    await click(0);
    await sleep(200);
    assert.equal(sent.filter((q) => q.method === method).length, 1);
    hold = null;
    await cdp('Fetch.continueRequest', { requestId: held.pop() });
    await settled(done, (x) => x.message === done && !x.cards[0].disabled);
  }
});

test('늦게 온 앞 날짜의 답이 지금 날짜를 덮지 않는다', { skip }, async () => {
  await open();
  await ready();
  hold = (request) => request.url.endsWith(`date=${day(5)}`);
  await pickDate(day(5)); // 3번 물품이 빌려진 날
  await until(() => held.length === 1, '앞 날짜 붙잡기');
  assert.ok((await state()).cards.every((c) => c.disabled), '답을 기다리는 동안에는 옛 모습을 누를 수 없음');
  await pickDate(day(6));
  await ready();
  hold = null;
  await cdp('Fetch.continueRequest', { requestId: held.pop() });
  await sleep(300);
  const s = await state();
  assert.equal(s.date, day(6));
  assert.equal(s.cards[2].button, '빌리기');
});

test('innerHTML 로 글을 넣지 않고, 가짜 데이터가 남아 있지 않다', () => {
  const code = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
  assert.doesNotMatch(code, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
  assert.doesNotMatch(code, /빔프로젝터|캠핑|민지|준호|서연|setTimeout/);
});

test('좁은 화면(320, 375px)에서 옆으로 넘치지 않고 날짜와 이름이 나란하다', { skip }, async () => {
  await api('POST', '/api/rentals', { itemId: 2, memberId: 3, date: day(0) });
  await open();
  await settled('카드', (x) => x.cards[1].button === '취소');
  for (const width of [320, 375]) {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height: 700, deviceScaleFactor: 1, mobile: true });
    const size = await js(`({ scroll: document.documentElement.scrollWidth,
      date: document.querySelector('#date').getBoundingClientRect().toJSON(),
      member: document.querySelector('#member').getBoundingClientRect().toJSON() })`);
    assert.ok(size.scroll <= width, `${width}: ${size.scroll}`);
    assert.equal(size.date.top, size.member.top);
    assert.ok(size.date.right <= size.member.left, `${width}: 겹침`);
    await shot(`6-narrow-${width}`, width, 700);
  }
});

test('오래 켜 둔 화면의 [취소]가 남의 새 대여를 지우지 않는다', { skip }, async () => {
  const date = day(12);
  const old = await api('POST', '/api/rentals', { itemId: 4, memberId: 1, date }); // 가장 큰 번호
  await open();
  await ready();
  await pickDate(date);
  await settled('민지의 대여', (x) => x.cards[3].button === '취소' && !x.cards[3].disabled);

  // 화면은 그대로 두고, 다른 사람이 취소한 뒤 새로 빌린다
  assert.equal((await api('DELETE', `/api/rentals/${old.body.id}`)).status, 204);
  const fresh = await api('POST', '/api/rentals', { itemId: 4, memberId: 3, date });
  assert.equal(fresh.status, 201);

  sent.length = 0;
  await click(3);
  const s = await settled('없는 대여', (x) => x.message === '없는 대여입니다.' && !x.cards[3].disabled);
  assert.equal(s.color, RED);
  assert.equal(sent.find((q) => q.method === 'DELETE').url, `/api/rentals/${old.body.id}`);
  assert.match(s.cards[3].who, /서연/);
  assert.deepEqual((await api('GET', `/api/rentals?date=${date}`)).body, [fresh.body]);
});

// 기대 글은 사용자가 정한 것이다 (docs 에는 없다)
const OFFLINE = '서버에 연결하지 못했습니다. 잠시 뒤 다시 해 주세요.';
const offline = async () => {
  const s = await settled('연결 실패 글', (x) => x.message === OFFLINE);
  assert.equal(s.color, RED);
  return s;
};

test('서버가 꺼지면 빌리기, 취소, 날짜 바꾸기에서 우리말 글이 붉은 글자로 나온다', { skip }, async () => {
  const date = day(13);
  await api('POST', '/api/rentals', { itemId: 2, memberId: 3, date });
  const show = async () => {
    await pickDate(day(14));
    await ready();
    await pickDate(date);
    await settled('서버가 다시 켜진 화면', (x) => x.message === '' && x.cards[1].button === '취소' && !x.cards[1].disabled);
  };
  await open();
  await ready();
  await pickMember(1);
  try {
    for (const action of [() => click(0), () => click(1), () => pickDate(day(15))]) {
      await show();
      await stopServer();
      await action();
      await offline();
      await sleep(300);
      assert.equal((await state()).message, OFFLINE);
      await startServer();
    }
    await show();
  } finally {
    hold = null;
    if (server.exitCode !== null || server.signalCode !== null) await startServer();
  }
});

test('처음 목록을 못 받거나 응답이 JSON 이 아니어도 같은 우리말 글이 나오고, 다시 받으면 돌아온다', { skip }, async () => {
  hold = (request) => request.url.endsWith('/api/items');
  await cdp('Page.navigate', { url: 'about:blank' });
  await cdp('Page.navigate', { url: `${base}/` });
  await until(() => held.length === 1, '물품 목록 붙잡기');
  hold = null;
  await cdp('Fetch.failRequest', { requestId: held.pop(), errorReason: 'ConnectionRefused' });
  await offline();
  await pickDate(day(16));
  await ready();

  await pickMember(1);
  hold = (request) => request.method === 'POST';
  await click(0);
  await until(() => held.length === 1, '빌리기 붙잡기');
  hold = null;
  await cdp('Fetch.fulfillRequest', { requestId: held.pop(), responseCode: 502,
    body: Buffer.from('<h1>Bad Gateway</h1>').toString('base64') });
  await offline();
});

test('화면에서 잡히지 않은 오류가 없다', { skip }, () => {
  assert.deepEqual(pageErrors, []);
});
