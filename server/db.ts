import { Database } from "bun:sqlite";

// Money is stored as integer kuruş (1 ₺ = 100). Quantities are REAL so that
// metre/kg sales stay possible, but the UI defaults to whole units.

const MIGRATIONS: string[] = [
  `
  CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE sessions (
    token      TEXT PRIMARY KEY,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );

  CREATE TABLE products (
    id             INTEGER PRIMARY KEY,
    name           TEXT NOT NULL,
    search_key     TEXT NOT NULL DEFAULT '',
    barcode        TEXT UNIQUE,
    category       TEXT NOT NULL DEFAULT '',
    unit           TEXT NOT NULL DEFAULT 'adet',
    buy_price      INTEGER NOT NULL DEFAULT 0,
    sell_price     INTEGER NOT NULL DEFAULT 0,
    vat_rate       INTEGER NOT NULL DEFAULT 20,
    shelf_location TEXT NOT NULL DEFAULT '',
    min_stock      REAL NOT NULL DEFAULT 0,
    stock_qty      REAL NOT NULL DEFAULT 0,
    active         INTEGER NOT NULL DEFAULT 1,
    created_at     TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at     TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE INDEX idx_products_search ON products(search_key);

  CREATE TABLE stock_movements (
    id         INTEGER PRIMARY KEY,
    product_id INTEGER NOT NULL REFERENCES products(id),
    qty        REAL NOT NULL,
    type       TEXT NOT NULL CHECK (type IN ('purchase','sale','return','count_adjust','waste')),
    ref_id     INTEGER,
    note       TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE INDEX idx_movements_product ON stock_movements(product_id, created_at);

  CREATE TABLE customers (
    id              INTEGER PRIMARY KEY,
    name            TEXT NOT NULL,
    phone           TEXT NOT NULL DEFAULT '',
    note            TEXT NOT NULL DEFAULT '',
    opening_balance INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );

  CREATE TABLE customer_payments (
    id          INTEGER PRIMARY KEY,
    customer_id INTEGER NOT NULL REFERENCES customers(id),
    amount      INTEGER NOT NULL,
    method      TEXT NOT NULL DEFAULT 'cash',
    note        TEXT NOT NULL DEFAULT '',
    created_at  TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );

  CREATE TABLE sales (
    id            INTEGER PRIMARY KEY,
    no            INTEGER NOT NULL UNIQUE,
    daily_no      INTEGER NOT NULL,
    created_at    TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    customer_id   INTEGER REFERENCES customers(id),
    gross         INTEGER NOT NULL,
    discount      INTEGER NOT NULL DEFAULT 0,
    total         INTEGER NOT NULL,
    net_total     INTEGER NOT NULL,
    vat_total     INTEGER NOT NULL,
    paid          INTEGER NOT NULL DEFAULT 0,
    change_amount INTEGER NOT NULL DEFAULT 0,
    payment_type  TEXT NOT NULL CHECK (payment_type IN ('cash','card','credit')),
    status        TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok','void'))
  );
  CREATE INDEX idx_sales_date ON sales(created_at);

  CREATE TABLE sale_items (
    id         INTEGER PRIMARY KEY,
    sale_id    INTEGER NOT NULL REFERENCES sales(id),
    product_id INTEGER NOT NULL REFERENCES products(id),
    name       TEXT NOT NULL,
    qty        REAL NOT NULL,
    unit_price INTEGER NOT NULL,
    vat_rate   INTEGER NOT NULL,
    line_total INTEGER NOT NULL,
    returned_qty REAL NOT NULL DEFAULT 0
  );

  CREATE TABLE suppliers (
    id              INTEGER PRIMARY KEY,
    name            TEXT NOT NULL,
    phone           TEXT NOT NULL DEFAULT '',
    note            TEXT NOT NULL DEFAULT '',
    opening_balance INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );

  CREATE TABLE purchases (
    id          INTEGER PRIMARY KEY,
    supplier_id INTEGER REFERENCES suppliers(id),
    created_at  TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    total       INTEGER NOT NULL,
    paid        INTEGER NOT NULL DEFAULT 0,
    note        TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE purchase_items (
    id          INTEGER PRIMARY KEY,
    purchase_id INTEGER NOT NULL REFERENCES purchases(id),
    product_id  INTEGER NOT NULL REFERENCES products(id),
    name        TEXT NOT NULL,
    qty         REAL NOT NULL,
    buy_price   INTEGER NOT NULL,
    sell_price  INTEGER NOT NULL,
    line_total  INTEGER NOT NULL
  );

  CREATE TABLE supplier_payments (
    id          INTEGER PRIMARY KEY,
    supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
    amount      INTEGER NOT NULL,
    method      TEXT NOT NULL DEFAULT 'cash',
    note        TEXT NOT NULL DEFAULT '',
    created_at  TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );

  -- What the customer owes us: opening + unpaid part of credit sales - payments.
  CREATE VIEW customer_balances AS
  SELECT c.*,
    c.opening_balance
    + COALESCE((SELECT SUM(s.total - s.paid) FROM sales s
                WHERE s.customer_id = c.id AND s.status = 'ok'), 0)
    - COALESCE((SELECT SUM(p.amount) FROM customer_payments p WHERE p.customer_id = c.id), 0)
    AS balance
  FROM customers c;

  -- What we owe the supplier: opening + unpaid part of purchases - payments.
  CREATE VIEW supplier_balances AS
  SELECT s.*,
    s.opening_balance
    + COALESCE((SELECT SUM(p.total - p.paid) FROM purchases p WHERE p.supplier_id = s.id), 0)
    - COALESCE((SELECT SUM(x.amount) FROM supplier_payments x WHERE x.supplier_id = s.id), 0)
    AS balance
  FROM suppliers s;
  `,
];

export type DB = Database;

export function openDb(path: string): DB {
  const db = new Database(path, { create: true, strict: true });
  // First, so that the statements below wait for a lock instead of failing.
  db.exec("PRAGMA busy_timeout = 3000;");
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  migrate(db);
  return db;
}

function migrate(db: DB) {
  const current = (db.query("PRAGMA user_version").get() as { user_version: number }).user_version;
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
    })();
  }
}

export function getSetting(db: DB, key: string): string | null {
  const row = db.query("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | null;
  return row?.value ?? null;
}

export function setSetting(db: DB, key: string, value: string) {
  db.query("INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(
    key,
    value,
  );
}
