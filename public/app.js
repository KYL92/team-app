// 첫 화면 시안. 서버 없이 화면에서만 바뀐다. 새로고침하면 처음으로 돌아간다.
// 데이터와 실패 글은 docs/api.md 의 모양을 따른다. T6 에서 '가짜 API' 부분을 fetch 로 바꾼다.

// 우리나라 날짜. 0 은 오늘, -1 은 어제.
const seoulDate = (days = 0) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date(Date.now() + days * 86_400_000));

// ----- 예시 데이터 -----
const items = [
  { id: 1, name: '빔프로젝터' },
  { id: 2, name: '캠핑 의자 세트' },
  { id: 3, name: '블루투스 스피커' },
  { id: 4, name: '보드게임 상자' },
];
const members = [
  { id: 1, name: '민지' },
  { id: 2, name: '준호' },
  { id: 3, name: '서연' },
];
let rentals = [
  { id: 5, itemId: 3, memberId: 1, memberName: '민지', date: seoulDate(-1) }, // 지난 날짜 모습 보기용
  { id: 6, itemId: 2, memberId: 3, memberName: '서연', date: seoulDate() }, // 첫 화면의 파란 카드
  { id: 7, itemId: 1, memberId: 2, memberName: '준호', date: '2027-01-15' },
];
let nextId = 8;

// ----- 가짜 API (A3, A4, A5) -----
const wait = () => new Promise((resolve) => { setTimeout(resolve, 400); }); // 기다리는 모습 보기용

async function getRentals(date) {
  await wait();
  if (!date) throw new Error('날짜를 골라 주세요.');
  return rentals.filter((r) => r.date === date);
}

async function createRental({ itemId, memberId, date }) {
  await wait();
  if (!itemId || !memberId || !date) throw new Error('물품, 이름, 날짜를 모두 골라 주세요.');
  if (date < seoulDate()) throw new Error('지난 날짜는 빌릴 수 없습니다.');
  if (rentals.some((r) => r.itemId === itemId && r.date === date)) throw new Error('그날은 이미 빌린 물품입니다.');
  const member = members.find((m) => m.id === memberId);
  const rental = { id: nextId++, itemId, memberId, memberName: member.name, date };
  rentals.push(rental);
  return rental;
}

async function deleteRental(id) {
  await wait();
  const rental = rentals.find((r) => r.id === id);
  if (!rental) throw new Error('없는 대여입니다.');
  if (rental.date < seoulDate()) throw new Error('지난 날짜의 대여는 취소할 수 없습니다.');
  rentals = rentals.filter((r) => r.id !== id);
}

// ----- 화면 -----
const dateInput = document.getElementById('date');
const memberSelect = document.getElementById('member');
const message = document.getElementById('message');
const list = document.getElementById('items');

let shown = []; // 고른 날짜의 대여
let ready = false; // 고른 날짜의 대여를 받았는가
let latest = 0; // 마지막으로 보낸 날짜 요청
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

async function loadDate() {
  const request = ++latest;
  ready = false;
  say('');
  render();
  try {
    const result = await getRentals(dateInput.value);
    if (request !== latest) return; // 그사이 날짜를 또 바꿨다
    shown = result;
    ready = true;
  } catch (error) {
    if (request !== latest) return;
    say(error.message, 'bad');
  }
  render();
}

// 빌리기와 취소의 공통 부분
async function act(date, itemId, work, done) {
  const key = `${date}:${itemId}`;
  pending.add(key);
  say('');
  render();
  try {
    await work();
    say(done, 'ok');
  } catch (error) {
    say(error.message, 'bad');
  }
  pending.delete(key);
  // 기다리는 사이 날짜를 바꿨어도 지금 고른 날짜의 모습을 보여 준다.
  if (ready) shown = rentals.filter((r) => r.date === dateInput.value);
  render();
}

function borrow(itemId) {
  const date = dateInput.value;
  const memberId = Number(memberSelect.value);
  act(date, itemId, () => createRental({ itemId, memberId, date }), '빌렸습니다');
}

function cancel(rental) {
  act(rental.date, rental.itemId, () => deleteRental(rental.id), '취소했습니다');
}

memberSelect.append(new Option('이름 고르기', ''), ...members.map((m) => new Option(m.name, m.id)));
dateInput.value = seoulDate();
dateInput.addEventListener('change', loadDate);
loadDate();
