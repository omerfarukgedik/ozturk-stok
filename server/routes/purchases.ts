import type { Hono } from "hono";
import type { DB } from "../db";
import { lineTotal } from "../money";
import { bad, body, int, notFound, num, str, type Ctx } from "../util";
import { addMovement, getProduct } from "./products";

type PurchaseInput = {
  supplier_id?: number | null;
  items: { product_id: number; qty: number; buy_price: number; sell_price?: number }[];
  paid?: number;
  note?: string;
  update_prices?: boolean;
};

export function getPurchase(db: DB, id: number) {
  const p = db
    .query(
      `SELECT p.*, s.name AS supplier_name FROM purchases p
       LEFT JOIN suppliers s ON s.id = p.supplier_id WHERE p.id = ?`,
    )
    .get(id) as Record<string, unknown> | null;
  if (!p) notFound("Alış fişi bulunamadı");
  return { ...p, items: db.query("SELECT * FROM purchase_items WHERE purchase_id = ? ORDER BY id").all(id) };
}

export function createPurchase(db: DB, b: PurchaseInput) {
  if (!Array.isArray(b.items) || b.items.length === 0) bad("Alış fişinde ürün yok");
  return db.transaction(() => {
    let supplierId: number | null = null;
    if (b.supplier_id) {
      const s = db.query("SELECT id FROM suppliers WHERE id = ?").get(int(b.supplier_id, "Tedarikçi"));
      if (!s) notFound("Tedarikçi bulunamadı");
      supplierId = (s as { id: number }).id;
    }
    const lines = b.items.map((it) => {
      const p = getProduct(db, int(it.product_id, "Ürün"));
      const qty = num(it.qty, "Adet", { positive: true });
      const buy = int(it.buy_price, "Alış fiyatı", { min: 0 });
      const sell = it.sell_price === undefined || it.sell_price === null ? p.sell_price : int(it.sell_price, "Satış fiyatı", { min: 0 });
      return { p, qty, buy, sell, total: lineTotal(qty, buy) };
    });
    const total = lines.reduce((s, l) => s + l.total, 0);
    const paid = supplierId ? Math.min(Math.max(0, int(b.paid ?? 0, "Ödenen")), total) : total;

    const { id } = db
      .query("INSERT INTO purchases(supplier_id, total, paid, note) VALUES (?, ?, ?, ?) RETURNING id")
      .get(supplierId, total, paid, str(b.note, 300)) as { id: number };
    const ins = db.query(
      "INSERT INTO purchase_items(purchase_id, product_id, name, qty, buy_price, sell_price, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    for (const l of lines) {
      ins.run(id, l.p.id, l.p.name, l.qty, l.buy, l.sell, l.total);
      addMovement(db, l.p.id, l.qty, "purchase", id, `Alış ${id}`);
      if (b.update_prices !== false) {
        db.query("UPDATE products SET buy_price = ?, sell_price = ? WHERE id = ?").run(l.buy, l.sell, l.p.id);
      }
    }
    return getPurchase(db, id);
  })();
}

export function registerPurchases(app: Hono, { db, emit }: Ctx) {
  app.post("/api/purchases", async (c) => {
    const p = createPurchase(db, await body<PurchaseInput>(c));
    emit("products");
    emit("accounts");
    emit("purchases");
    return c.json(p, 201);
  });

  app.get("/api/purchases", (c) => {
    const sup = c.req.query("supplier_id");
    const rows = db
      .query(
        `SELECT p.*, s.name AS supplier_name,
           (SELECT COUNT(*) FROM purchase_items i WHERE i.purchase_id = p.id) AS item_count
         FROM purchases p LEFT JOIN suppliers s ON s.id = p.supplier_id
         ${sup ? "WHERE p.supplier_id = ?" : ""} ORDER BY p.id DESC LIMIT 300`,
      )
      .all(...(sup ? [Number(sup)] : []));
    return c.json(rows);
  });

  app.get("/api/purchases/:id", (c) => c.json(getPurchase(db, Number(c.req.param("id")))));
}
