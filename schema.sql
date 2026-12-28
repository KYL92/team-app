-- 표를 만드는 SQL. docs/db-design.md 의 설계와 같아야 한다.
-- 서버를 켤 때마다 실행되므로 CREATE TABLE IF NOT EXISTS, INSERT OR IGNORE 로 적는다.

-- 물품
CREATE TABLE IF NOT EXISTS items (
  id   INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

-- 회원
CREATE TABLE IF NOT EXISTS members (
  id   INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

-- 대여
CREATE TABLE IF NOT EXISTS rentals (
  id        INTEGER PRIMARY KEY AUTOINCREMENT, -- 취소한 번호는 다시 쓰지 않는다
  item_id   INTEGER NOT NULL REFERENCES items(id),
  member_id INTEGER NOT NULL REFERENCES members(id),
  date      TEXT    NOT NULL,
  UNIQUE (item_id, date)
);

-- 처음부터 들어 있는 데이터 (docs/requirements.md 4절)
INSERT OR IGNORE INTO items (name) VALUES
  ('빔프로젝터'),
  ('캠핑 의자 세트'),
  ('블루투스 스피커'),
  ('보드게임 상자');

INSERT OR IGNORE INTO members (name) VALUES
  ('민지'),
  ('준호'),
  ('서연');
