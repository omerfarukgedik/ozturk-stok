import type { Hono } from "hono";
import { bad, body, int, notFound, str, type Ctx } from "../util";

// Customers (veresiye: they owe us) and suppliers (we owe them) share the same shape.
type Kind = "customers" | "suppliers";

const CFG = {
  customers: {
    view: "customer_balances",
    payTable: "customer_payments",
    fk: "customer_id",
    docSql: `SELECT 'sale' AS kind, id, no AS ref, created_at, total, paid, (total - paid) AS amount
             FROM sales WHERE customer_id = ? AND status = 'ok'`,
  },
  suppliers: {
    view: "supplier_balances",
    payTable: "supplier_payments",
    fk: "supplier_id",
    docSql: `SELECT 'purchase' AS kind, id, id AS ref, created_at, total, paid, (total - paid) AS amount
             FROM purchases WHERE supplier_id = ?`,
  },
} as const;

export function registerAccounts(app: Hono, { db, emit }: Ctx) {
  for (const kind of ["customers", "suppliers"] as Kind[]) {
    const cfg = CFG[kind];
    const table = kind;

    app.get(`/api/${kind}`, (c) => {
      return c.json(db.query(`SELECT * FROM ${cfg.view} ORDER BY name COLLATE NOCASE`).all());
    });

    app.post(`/api/${kind}`, async (c) => {
      const b = await body<{ name?: string; phone?: string; note?: string; opening_balance?: number }>(c);
      const name = str(b.name, 80);
      if (!name) bad("İsim boş olamaz");
      const { id } = db
        .query(`INSERT INTO ${table}(name, phone, note, opening_balance) VALUES (?, ?, ?, ?) RETURNING id`)
        .get(name, str(b.phone, 30), str(b.note, 300), int(b.opening_balance ?? 0, "Açılış bakiyesi")) as { id: number };
      emit("accounts");
      return c.json(db.query(`SELECT * FROM ${cfg.view} WHERE id = ?`).get(id), 201);
    });

    app.put(`/api/${kind}/:id`, async (c) => {
      const id = Number(c.req.param("id"));
      const b = await body<{ name?: string; phone?: string; note?: string; opening_balance?: number }>(c);
      const cur = db.query(`SELECT * FROM ${table} WHERE id = ?`).get(id) as Record<string, unknown> | null;
      if (!cur) notFound();
      const name = b.name !== undefined ? str(b.name, 80) : (cur.name as string);
      if (!name) bad("İsim boş olamaz");
      db.query(`UPDATE ${table} SET name = ?, phone = ?, note = ?, opening_balance = ? WHERE id = ?`).run(
        name,
        b.phone !== undefined ? str(b.phone, 30) : (cur.phone as string),
        b.note !== undefined ? str(b.note, 300) : (cur.note as string),
        b.opening_balance !== undefined ? int(b.opening_balance, "Açılış bakiyesi") : (cur.opening_balance as number),
        id,
      );
      emit("accounts");
      return c.json(db.query(`SELECT * FROM ${cfg.view} WHERE id = ?`).get(id));
    });

    // Statement: documents (adds to balance) and payments (reduces it), newest first.
    app.get(`/api/${kind}/:id/statement`, (c) => {
      const id = Number(c.req.param("id"));
      const acc = db.query(`SELECT * FROM ${cfg.view} WHERE id = ?`).get(id);
      if (!acc) notFound();
      const docs = db.query(cfg.docSql).all(id) as Record<string, unknown>[];
      const pays = db
        .query(`SELECT 'payment' AS kind, id, method, note, created_at, -amount AS amount FROM ${cfg.payTable} WHERE ${cfg.fk} = ?`)
        .all(id) as Record<string, unknown>[];
      const rows = [...docs, ...pays].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      return c.json({ account: acc, rows });
    });

    app.post(`/api/${kind}/:id/payments`, async (c) => {
      const id = Number(c.req.param("id"));
      if (!db.query(`SELECT id FROM ${table} WHERE id = ?`).get(id)) notFound();
      const b = await body<{ amount?: number; method?: string; note?: string }>(c);
      const amount = int(b.amount, "Tutar", { min: 1 });
      const method = ["cash", "card", "transfer"].includes(String(b.method)) ? String(b.method) : "cash";
      db.query(`INSERT INTO ${cfg.payTable}(${cfg.fk}, amount, method, note) VALUES (?, ?, ?, ?)`).run(
        id,
        amount,
        method,
        str(b.note, 300),
      );
      emit("accounts");
      return c.json(db.query(`SELECT * FROM ${cfg.view} WHERE id = ?`).get(id), 201);
    });
  }
}
