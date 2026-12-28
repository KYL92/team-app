// GitHub 에 올리기 전에 돌려 보는 점검.  node tools/check.js
// 켜지는지, 화면이 나오는지, Vercel 이 부를 함수가 있는지, 비밀 값이 파일에 남지 않았는지 본다.
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const PORT = 3900 + Math.floor(Math.random() * 90);
const BASE = `http://localhost:${PORT}`;
let bad = 0;
const say = (good, name, hint = '') => {
  if (!good) bad += 1;
  console.log(`${good ? '✓' : '✗'} ${name}${good || !hint ? '' : `\n    → ${hint}`}`);
};

// 비밀 값으로 보이는 글자의 모양. 찾은 값은 화면에 적지 않는다.
const SECRETS = [
  ['데이터베이스 열쇠', /\beyJ[\w-]{20,}\.[\w-]{20,}\.[\w-]{10,}/],
  ['비밀번호가 든 접속 주소', /\b[a-z+]+:\/\/[^\s:/@<]+:[^\s@<]{4,}@/],
  ['API 열쇠', /\b(sk-[\w-]{20,}|gh[pousr]_\w{30,}|github_pat_\w{30,})/],
];

// 올라갈 파일의 목록. Git 저장소가 아니면 폴더를 직접 훑는다.
function files() {
  try {
    return execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
      .split('\0').filter((f) => f && fs.existsSync(path.join(ROOT, f)));
  } catch {
    return fs.readdirSync(ROOT, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile()).map((e) => path.relative(ROOT, path.join(e.parentPath ?? e.path, e.name)))
      .filter((f) => !/^(data|node_modules|\.git)[\\/]|^\.env/.test(f));
  }
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-'));
  const env = { ...process.env, PORT: String(PORT), DB_FILE: path.join(dir, 'check.db') }; // 진짜 데이터는 건드리지 않는다
  delete env.TURSO_DATABASE_URL;
  const server = spawn(process.execPath, ['server.js'], { cwd: ROOT, env });
  let log = '';
  server.stderr.on('data', (d) => { log += d; });
  let up = null;
  for (let i = 0; i < 40 && !up && server.exitCode === null; i += 1) {
    await new Promise((r) => { setTimeout(r, 100); });
    up = await fetch(`${BASE}/`).catch(() => null);
  }
  const why = log.split('\n').find((l) => /Error|오류/.test(l)) || 'node server.js 로 켜서 오류 글을 읽기';
  say(up !== null, '서버가 켜짐', why.trim());
  say(up?.status === 200, '첫 화면이 나옴 (200)', 'public/index.html 이 있는지 보기');
  const none = up && await fetch(`${BASE}/api/none`).catch(() => null);
  say(none?.status === 404, '없는 API 주소에는 404', 'server.js 의 마지막 줄 throw new HttpError(404, …) 가 있는지 보기');
  server.kill();

  const ask = 'console.log(typeof require("./api/index.js"))';
  let kind = '';
  try { kind = execFileSync(process.execPath, ['-e', ask], { cwd: ROOT, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* 아래에서 알린다 */ }
  say(kind === 'function', 'Vercel 이 부를 함수가 있음', 'server.js 의 맨 아래에 module.exports = createApp(handleApi, module); 이 있는지 보기');

  const list = files();
  say(!list.some((f) => /^data[\\/]|(^|[\\/])\.env($|\.(?!example))/.test(f)), 'data 폴더와 .env 는 올라가지 않음', '.gitignore 에 data/ 와 .env 가 있는지 보기');
  const found = [];
  for (const f of list) {
    if (fs.statSync(path.join(ROOT, f)).size > 1_000_000) continue;
    const text = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const [name, shape] of SECRETS) if (shape.test(text)) found.push(`${f}: ${name}`);
  }
  say(found.length === 0, `비밀 값으로 보이는 글자가 없음 (파일 ${list.length}개)`, found.join(' / '));

  fs.rmSync(dir, { recursive: true, force: true });
  console.log(bad ? `\n고칠 것 ${bad}개` : '\n모두 통과. 올려도 됨');
  process.exitCode = bad ? 1 : 0;
}
main();
