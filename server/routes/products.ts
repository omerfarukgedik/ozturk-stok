import type { Hono } from "hono";
import type { DB } from "../db";
import { bad, body, int, notFound, num, searchKey, str, type Ctx } from "../util";

export type Product = {
  id: number;
  name: string;
  barcode: string | null;
  category: string;
  unit: string;
  buy_price: number;
  sell_price: number;
  vat_rate: number;
  shelf_location: string;
  min_stock: number;
  stock_qty: number;
  active: number;
};

const COLS =
  "id, name, barcode, category, unit, buy_price, sell_price, vat_rate, shelf_location, min_stock, stock_qty, active, updated_at";

export function getProduct(db: DB, id: number): Product {
  const p = db.query(`SELECT ${COLS} FROM products WHERE id = ?`).get(id) as Product | null;
  if (!p) notFound("Ürün bulunamadı");
  return p;
}

export function addMovement(
  db: DB,
  productId: number,
  qty: number,
  type: "purchase" | "sale" | "return" | "count_adjust" | "waste",
  refId: number | null,
  note = "",
) {
  if (qty === 0) return;
  db.query("INSERT INTO stock_movements(product_id, qty, type, ref_id, note) VALUES (?, ?, ?, ?, ?)").run(
    productId,
    qty,
    type,
    refId,
    note,
  );
  db.query(
    "UPDATE products SET stock_qty = stock_qty + ?, updated_at = datetime('now','localtime') WHERE id = ?",
  ).run(qty, productId);
}

type ProductInput = Partial<Omit<Product, "id" | "stock_qty">> & { name?: string; initial_stock?: number };

function cleanInput(b: ProductInput, partial: boolean) {
  const out: Record<string, string | number | null> = {};
  if (!partial || b.name !== undefined) {
    const name = str(b.name, 120);
    if (!name) bad("Ürün adı boş olamaz");
    out.name = name;
    out.search_key = searchKey(name);
  }
  if (b.barcode !== undefined) {
    const code = str(b.barcode, 64).replace(/\s/g, "");
    out.barcode = code || null;
  }
  if (b.category !== undefined) out.category = str(b.category, 60);
  if (b.unit !== undefined) out.unit = str(b.unit, 20) || "adet";
  if (b.buy_price !== undefined) out.buy_price = int(b.buy_price, "Alış fiyatı", { min: 0 });
  if (b.sell_price !== undefined) out.sell_price = int(b.sell_price, "Satış fiyatı", { min: 0 });
  if (b.vat_rate !== undefined) {
    const v = int(b.vat_rate, "KDV oranı", { min: 0 });
    if (v > 100) bad("KDV oranı geçersiz");
    out.vat_rate = v;
  }
  if (b.shelf_location !== undefined) out.shelf_location = str(b.shelf_location, 40);
  if (b.min_stock !== undefined) out.min_stock = Math.max(0, num(b.min_stock, "Uyarı sınırı"));
  if (b.active !== undefined) out.active = b.active ? 1 : 0;
  return out;
}

function assertBarcodeFree(db: DB, barcode: string | null | undefined, exceptId?: number) {
  if (!barcode) return;
  const other = db.query("SELECT id, name FROM products WHERE barcode = ?").get(barcode) as
    | { id: number; name: string }
    | null;
  if (other && other.id !== exceptId) bad(`Bu barkod zaten "${other.name}" ürününde kayıtlı`);
}

export function createProduct(db: DB, b: ProductInput): Product {
  const data = cleanInput(b, false);
  assertBarcodeFree(db, data.barcode as string | null);
  const keys = Object.keys(data);
  const id = db
    .query(`INSERT INTO products(${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")}) RETURNING id`)
    .get(...(Object.values(data) as (string | number | null)[])) as { id: number };
  const initial = b.initial_stock ? num(b.initial_stock, "Başlangıç stoğu") : 0;
  if (initial) addMovement(db, id.id, initial, "count_adjust", null, "Açılış stoğu");
  return getProduct(db, id.id);
}

export function registerProducts(app: Hono, { db, emit }: Ctx) {
  app.get("/api/products", (c) => {
    const q = c.req.query("q")?.trim() ?? "";
    const filter = c.req.query("filter") ?? "";
    const limit = Math.min(Number(c.req.query("limit") ?? 200) || 200, 2000);
    const where: string[] = ["active = 1"];
    const params: (string | number)[] = [];
    if (q) {
      const parts = searchKey(q).split(" ").filter(Boolean);
      const sub = parts.map(() => "search_key LIKE ?");
      where.push(`(barcode = ? ${sub.length ? "OR (" + sub.join(" AND ") + ")" : ""})`);
      params.push(q, ...parts.map((p) => `%${p}%`));
    }
    if (filter === "critical") where.push("min_stock > 0 AND stock_qty <= min_stock");
    if (filter === "nobarcode") where.push("barcode IS NULL");
    if (filter === "noprice") where.push("sell_price = 0");
    if (filter === "negative") where.push("stock_qty < 0");
    const rows = db
      .query(`SELECT ${COLS} FROM products WHERE ${where.join(" AND ")} ORDER BY name COLLATE NOCASE LIMIT ${limit}`)
      .all(...params);
    return c.json(rows);
  });

  app.get("/api/products/categories", (c) => {
    const rows = db
      .query("SELECT DISTINCT category FROM products WHERE category <> '' ORDER BY category")
      .all() as { category: string }[];
    return c.json(rows.map((r) => r.category));
  });

  app.get("/api/products/barcode/:code", (c) => {
    const p = db.query(`SELECT ${COLS} FROM products WHERE barcode = ?`).get(c.req.param("code"));
    if (!p) notFound("Bu barkod kayıtlı değil");
    return c.json(p);
  });

  app.get("/api/products/:id", (c) => {
    const p = getProduct(db, Number(c.req.param("id")));
    const movements = db
      .query("SELECT id, qty, type, ref_id, note, created_at FROM stock_movements WHERE product_id = ? ORDER BY id DESC LIMIT 100")
      .all(p.id);
    return c.json({ ...p, movements });
  });

  app.post("/api/products", async (c) => {
    const b = await body<ProductInput>(c);
    const p = db.transaction(() => createProduct(db, b))();
    emit("products");
    return c.json(p, 201);
  });

  app.put("/api/products/:id", async (c) => {
    const id = Number(c.req.param("id"));
    getProduct(db, id);
    const data = cleanInput(await body<ProductInput>(c), true);
    if ("barcode" in data) assertBarcodeFree(db, data.barcode as string | null, id);
    const keys = Object.keys(data);
    if (keys.length) {
      db.query(
        `UPDATE products SET ${keys.map((k) => `${k} = ?`).join(", ")}, updated_at = datetime('now','localtime') WHERE id = ?`,
      ).run(...(Object.values(data) as (string | number | null)[]), id);
    }
    emit("products");
    return c.json(getProduct(db, id));
  });

  // Stock count ("sayım") or waste ("fire"). counted = what is on the shelf now.
  app.post("/api/products/:id/adjust", async (c) => {
    const id = Number(c.req.param("id"));
    const b = await body<{ counted?: number; delta?: number; type?: string; note?: string }>(c);
    const result = db.transaction(() => {
      const p = getProduct(db, id);
      const type = b.type === "waste" ? "waste" : "count_adjust";
      let delta: number;
      if (b.counted !== undefined && b.counted !== null) delta = num(b.counted, "Sayılan miktar") - p.stock_qty;
      else delta = num(b.delta, "Miktar");
      if (type === "waste") delta = -Math.abs(delta);
      addMovement(db, id, delta, type, null, str(b.note));
      return { ...getProduct(db, id), delta };
    })();
    emit("products");
    return c.json(result);
  });
}
