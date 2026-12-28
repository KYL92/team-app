// 뼈대 화면: 서버에 GET /api/hello 를 보내 답을 보여 준다.
const show = (id, text, good) => {
  const el = document.getElementById(id);
  el.textContent = text;
  el.className = good ? 'ok' : 'bad';
};

async function start() {
  try {
    const res = await fetch('/api/hello');
    const alive = res.ok || res.status === 503; // 503: 서버는 켜졌고 데이터베이스만 아직 없음
    show('server', `${alive ? '답이 왔음' : '문제가 생김'} (${res.status})`, alive);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    show('place', `${data.place}에 저장`, true);
    show('tables', `${data.tables}개`, true);
  } catch (error) {
    show('place', error.message || '이어지지 않음', false);
    show('tables', '알 수 없음', false);
  }
}
start();
