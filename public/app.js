// 첫 화면. 데이터는 docs/api.md 의 A1~A5 로 주고받는다.

// 우리나라 날짜. 0 은 오늘, -1 은 어제.
const seoulDate = (days = 0) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date(Date.now() + days * 86_400_000));

// ----- API (A1~A5) -----
// 실패하면 응답의 error 글을 그대로 던진다. 204 는 본문이 없다.
// 연결하지 못했거나 응답을 JSON 으로 읽지 못하면 OFFLINE 글을 던진다.
const OFFLINE = '서버에 연결하지 못했습니다. 잠시 뒤 다시 해 주세요.';

async function request(url, options) {
  let response;
  let body;
  try {
    response = await fetch(url, options);
    if (response.status === 204) return undefined;
    body = await response.json();
  } catch {
    throw new Error(OFFLINE);
  }
  if (!response.ok) throw new Error(body.error);
  return body;
}

const getItems = () => request('/api/items');
const getMembers = () => request('/api/members');
const getRentals = (date) => request(`/api/rentals?date=${encodeURIComponent(date)}`);
const createRental = (rental) =>
  request('/api/rentals', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rental) });
const deleteRental = (id) => request(`/api/rentals/${id}`, { method: 'DELETE' });

// ----- 화면 -----
const dateInput = document.getElementById('date');
const memberSelect = document.getElementById('member');
const message = document.getElementById('message');
const list = document.getElementById('items');

let items = []; // 물품
let shown = []; // 고른 날짜의 대여
let ready = false; // 고른 날짜의 대여를 받았는가
let latest = 0; // 마지막으로 보낸 날짜 요청의 차례
let loading; // 마지막으로 보낸 날짜 요청
const pending = new Set(); // 답을 기다리는 카드 (날짜:물품)

const say = (text, kind = '') => {
  message.textContent = text;
  message.className = kind;
};

const make = (tag, text) => {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
};

function render() {
  const date = dateInput.value;
  list.replaceChildren(...items.map((item) => {
    const rental = ready ? shown.find((r) => r.itemId === item.id) : undefined;
    const card = make('li', '');
    card.className = rental ? 'card taken' : 'card';
    const who = make('p', rental ? `${rental.memberName} 님이 빌림` : '');
    who.className = 'who';
    const button = make('button', rental ? '취소' : '빌리기');
    button.type = 'button';
    button.disabled = !ready || date < seoulDate() || pending.has(`${date}:${item.id}`);
    button.addEventListener('click', () => (rental ? cancel(rental) : borrow(item.id)));
    card.append(make('h2', item.name), who, button);
    return card;
  }));
}

// 물품과 회원은 한 번만 받는다. 받지 못했으면 날짜를 바꿀 때 다시 받는다.
async function loadLists() {
  if (items.length) return;
  const [newItems, members] = await Promise.all([getItems(), getMembers()]);
  if (items.length) return; // 다른 요청이 먼저 채웠다
  items = newItems;
  memberSelect.append(...members.map((m) => new Option(m.name, m.id)));
}

// 고른 날짜의 대여를 서버에서 다시 받는다.
// 그사이 새 요청을 보냈으면 이 답은 버리고 새 요청이 끝날 때까지 기다린다.
function refresh() {
  const turn = ++latest;
  loading = (async () => {
    try {
      await loadLists();
      const result = await getRentals(dateInput.value);
      if (turn !== latest) return loading;
      shown = result;
      ready = true;
    } catch (error) {
      if (turn !== latest) return loading;
      ready = false;
      say(error.message, 'bad');
    }
    render();
    return undefined;
  })();
  return loading;
}

function loadDate() {
  ready = false;
  say('');
  refresh();
  render();
}

// 빌리기와 취소의 공통 부분
async function act(date, itemId, work, done) {
  const key = `${date}:${itemId}`;
  pending.add(key);
  say('');
  render();
  let outcome = [done, 'ok'];
  try {
    await work();
  } catch (error) {
    outcome = [error.message, 'bad'];
  }
  // 성공해도 실패해도 다시 받는다. 그사이 다른 사람이 바꿨을 수 있다.
  // 다 받을 때까지 단추를 막아 두어 옛 번호로 취소하지 않게 한다.
  await refresh();
  // 다시 받기에 실패했으면 그 까닭 글을 '성공' 글로 덮지 않는다.
  if (ready || outcome[1] === 'bad') say(...outcome);
  pending.delete(key);
  render();
}

function borrow(itemId) {
  const date = dateInput.value;
  // 이름을 안 골랐으면 null 을 보낸다. Number('') 는 0 이라 다른 까닭 글이 나온다.
  const memberId = memberSelect.value ? Number(memberSelect.value) : null;
  act(date, itemId, () => createRental({ itemId, memberId, date }), '빌렸습니다');
}

function cancel(rental) {
  act(rental.date, rental.itemId, () => deleteRental(rental.id), '취소했습니다');
}

memberSelect.append(new Option('이름 고르기', ''));
dateInput.value = seoulDate();
dateInput.addEventListener('change', loadDate);
loadDate();
