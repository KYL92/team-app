// SQL 문을 직접 실행해 보는 수업용 도구
// 켜기:   node tools/sql.js              (서비스가 쓰는 data/app.db 를 연다)
//         node tools/sql.js 연습.db      (다른 파일을 연다. 없으면 새로 만든다)
// 한 번만: node tools/sql.js data/app.db "SELECT * FROM items;"

const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const { DatabaseSync } = require('node:sqlite');

const file = process.argv[2] || process.env.DB_FILE || path.join('data', 'app.db');
fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
const db = new DatabaseSync(file);

// 한글은 두 칸으로 세어 표의 줄을 맞춘다
const width = (s) => [...s].reduce((n, c) => n + (/[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(c) ? 2 : 1), 0);
const pad = (s, n) => s + ' '.repeat(n - width(s));

function show(rows) {
  if (rows.length) {
    const names = Object.keys(rows[0]);
    const text = rows.map((r) => names.map((k) => (r[k] === null ? 'NULL' : String(r[k]))));
    const w = names.map((k, i) => Math.max(width(k), ...text.map((t) => width(t[i]))));
    const line = (t) => t.map((s, i) => pad(s, w[i])).join(' | ').trimEnd();
    console.log(line(names));
    console.log(w.map((n) => '-'.repeat(n)).join('-+-'));
    for (const t of text) console.log(line(t));
  }
  console.log(`(${rows.length}행)\n`);
}

function run(sql) {
  try {
    if (/^\s*(select|with|pragma|explain)\b/i.test(sql) || /\breturning\b/i.test(sql)) return show(db.prepare(sql).all());
    const { changes } = db.prepare(sql).run();
    console.log(/^\s*(insert|update|delete)\b/i.test(sql) ? `실행했습니다. ${changes}행이 바뀌었습니다.\n` : '실행했습니다.\n');
  } catch (error) {
    console.log(`오류: ${error.message}\n`);
  }
}

function command(text) {
  const [name, arg] = text.split(/\s+/);
  if (name === '.tables') return run("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name;");
  if (name === '.schema') {
    for (const r of db.prepare('SELECT sql FROM sqlite_master WHERE sql IS NOT NULL').all()) console.log(`${r.sql};\n`);
    return;
  }
  if (name === '.read') {
    try {
      db.exec(fs.readFileSync(arg, 'utf8'));
      console.log(`${arg} 의 SQL 을 실행했습니다.\n`);
    } catch (error) {
      console.log(`오류: ${error.message}\n`);
    }
    return;
  }
  console.log('쓸 수 있는 명령: .tables  .schema  .read 파일  .exit\n');
}

if (process.argv[3]) {
  run(process.argv[3]);
} else {
  console.log(`${file} 을 열었습니다. SQL 문은 세미콜론(;)으로 끝냅니다.`);
  console.log('표 목록 .tables   표 모양 .schema   파일 실행 .read 파일   끝내기 .exit\n');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  let sql = '';
  const ask = () => { rl.setPrompt(sql ? '...> ' : 'sql> '); rl.prompt(); };
  rl.on('close', () => process.exit(0));
  rl.on('line', (line) => {
    const text = line.trim();
    if (!sql && text.startsWith('.')) {
      if (text === '.exit' || text === '.quit') return rl.close();
      command(text);
    } else if (text) {
      sql += `${sql ? '\n' : ''}${line}`;
      if (text.endsWith(';')) { run(sql); sql = ''; }
    }
    ask();
  });
  ask();
}
