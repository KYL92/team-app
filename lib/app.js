// 서버의 공통 부분: 요청 읽기, 응답 보내기, 화면 파일 보내기, 켜기. 고치지 않는다.
// 주소마다 할 일은 server.js 에 적는다.
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const MAX_BODY_BYTES = 10_000;
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};
// 서버를 어디서 켜든 '오늘'은 우리나라 날짜다 (Vercel 의 시계는 UTC).
const SEOUL_CLOCK = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
});

// throw new HttpError(409, '까닭') 을 하면 { "error": "까닭" } 이 409 로 나간다.
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// 상태 코드와 함께 JSON 을 보낸다. 본문이 없는 204 는 sendJson(res, 204).
function sendJson(res, status, body) {
  if (body === undefined) {
    res.writeHead(status);
    return res.end();
  }
  res.writeHead(status, { 'Content-Type': CONTENT_TYPES['.json'] });
  res.end(JSON.stringify(body));
}

async function readRaw(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= MAX_BODY_BYTES) chunks.push(chunk);
  }
  if (size > MAX_BODY_BYTES) throw new HttpError(413, '요청 본문이 너무 큽니다.');
  return Buffer.concat(chunks).toString();
}

// 요청 본문을 읽어 JSON 객체로 돌려준다. 모양이 틀리면 400.
async function readJson(req) {
  let body;
  try {
    // Vercel 은 본문을 미리 읽어 req.body 에 넣는다. 깨진 JSON 이면 읽는 순간 오류가 난다.
    body = req.body === undefined ? await readRaw(req) : req.body;
    if (typeof body === 'string' || Buffer.isBuffer(body)) body = JSON.parse(body.toString());
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, '요청 본문이 올바른 JSON 이 아닙니다.');
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, '요청 본문은 JSON 객체여야 합니다.');
  }
  return body;
}

// 2027-01-15 모양이고 실제로 있는 날짜인가.
function isRealDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// 우리나라의 오늘 날짜와 지금 시. 예: { date: '2027-01-15', hour: 14 }
function seoulNow() {
  const parts = Object.fromEntries(SEOUL_CLOCK.formatToParts(new Date()).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

async function sendFile(req, res, pathname) {
  const notFound = new HttpError(404, '없는 주소입니다.');
  if (req.method !== 'GET' && req.method !== 'HEAD') throw notFound;
  let name;
  try {
    name = decodeURIComponent(pathname);
  } catch {
    throw new HttpError(400, '주소가 올바르지 않습니다.');
  }
  const file = path.join(PUBLIC_DIR, name === '/' ? 'index.html' : name);
  if (!file.startsWith(PUBLIC_DIR + path.sep)) throw notFound;
  const content = await fs.readFile(file).catch(() => { throw notFound; });
  const type = CONTENT_TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': content.length });
  res.end(content);
}

// server.js 의 handleApi 를 받아 서버를 만든다.
// 내 컴퓨터: node server.js 로 켜면 포트를 연다. Vercel: 돌려준 함수를 요청마다 부른다.
function createApp(handleApi, mainModule) {
  async function handler(req, res) {
    try {
      const [pathname, ...rest] = req.url.split('?');
      if (pathname.startsWith('/api/')) {
        await handleApi(req, res, pathname, new URLSearchParams(rest.join('?')));
      } else {
        await sendFile(req, res, pathname);
      }
    } catch (error) {
      if (error instanceof HttpError) return sendJson(res, error.status, { error: error.message });
      console.error(error);
      if (!res.headersSent) sendJson(res, 500, { error: '서버에서 문제가 생겼습니다.' });
    }
  }
  if (require.main === mainModule) {
    http.createServer(handler).listen(PORT, () => console.log(`http://localhost:${PORT}`));
  }
  return handler;
}

module.exports = { createApp, HttpError, sendJson, readJson, isRealDate, seoulNow };
