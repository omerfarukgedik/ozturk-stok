import type { Hono } from "hono";
import type { DB } from "../db";
import { computeTotals, lineTotal } from "../money";
import { bad, body, int, notFound, num, today, type Ctx } from "../util";
import { addMovement, getProduct } from "./products";

type SaleInput = {
  items: { product_id: number; qty: number; unit_price?: number }[];
  discount?: number;
  payment_type: "cash" | "card" | "credit";
  received?: number; // cash handed over (cash) or partial payment (credit)
  customer_id?: number | null;
};

type SaleItemRow = { id: number; product_id: number; name: string; qty: number; unit_price: number; vat_rate: number; line_total: number; returned_qty: number };
type SaleRow = {
  id: number;
  no: number;
  status: string;
  customer_id: number | null;
  payment_type: string;
  gross: number;
  total: number;
  paid: number;
  [k: string]: unknown;
};

export function getSale(db: DB, id: number): SaleRow & { items: SaleItemRow[] } {
  const sale = db
    .query(
      `SELECT s.*, c.name AS customer_name FROM sales s
       LEFT JOIN customers c ON c.id = s.customer_id WHERE s.id = ?`,
    )
    .get(id) as SaleRow | null;
  if (!sale) notFound("Fiş bulunamadı");
  const items = db.query("SELECT * FROM sale_items WHERE sale_id = ? ORDER BY id").all(id) as SaleItemRow[];
  return { ...sale, items };
}

export function createSale(db: DB, b: SaleInput) {
  if (!Array.isArray(b.items) || b.items.length === 0) bad("Fişte ürün yok");
  if (!["cash", "card", "credit"].includes(b.payment_type)) bad("Ödeme türü geçersiz");

  return db.transaction(() => {
    const lines = b.items.map((it) => {
      const p = getProduct(db, int(it.product_id, "Ürün"));
      const qty = num(it.qty, "Adet", { positive: true });
      const unit_price = it.unit_price === undefined ? p.sell_price : int(it.unit_price, "Fiyat", { min: 0 });
      return { p, qty, unit_price, vat_rate: p.vat_rate };
    });
    const t = computeTotals(lines, b.discount ?? 0);

    let customerId: number | null = null;
    if (b.customer_id) {
      const cu = db.query("SELECT id FROM customers WHERE id = ?").get(int(b.customer_id, "Müşteri"));
      if (!cu) notFound("Müşteri bulunamadı");
      customerId = (cu as { id: number }).id;
    }

    let paid: number;
    let change = 0;
    if (b.payment_type === "credit") {
      if (!customerId) bad("Veresiye satış için müşteri seçin");
      paid = Math.min(Math.max(0, int(b.received ?? 0, "Alınan")), t.total);
    } else if (b.payment_type === "card") {
      paid = t.total;
    } else {
      const received = b.received ? int(b.received, "Alınan") : t.total;
      if (received < t.total) bad("Alınan tutar toplamdan az. Kalanı veresiyeye yazmak için müşteri seçin.");
      paid = t.total;
      change = received - t.total;
    }

    const no = ((db.query("SELECT MAX(no) AS m FROM sales").get() as { m: number | null }).m ?? 0) + 1;
    const dailyNo =
      (db.query("SELECT COUNT(*) AS n FROM sales WHERE date(created_at) = ?").get(today()) as { n: number }).n + 1;

    const { id } = db
      .query(
        `INSERT INTO sales(no, daily_no, customer_id, gross, discount, total, net_total, vat_total, paid, change_amount, payment_type)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      )
      .get(no, dailyNo, customerId, t.gross, t.discount, t.total, t.net_total, t.vat_total, paid, change, b.payment_type) as {
      id: number;
    };

    const ins = db.query(
      "INSERT INTO sale_items(sale_id, product_id, name, qty, unit_price, vat_rate, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    for (const l of lines) {
      ins.run(id, l.p.id, l.p.name, l.qty, l.unit_price, l.vat_rate, lineTotal(l.qty, l.unit_price));
      addMovement(db, l.p.id, -l.qty, "sale", id, `Fiş ${no}`);
    }
    return getSale(db, id);
  })();
}

export function registerSales(app: Hono, { db, emit }: Ctx) {
  app.post("/api/sales", async (c) => {
    const sale = createSale(db, await body<SaleInput>(c));
    emit("sales");
    emit("products");
    return c.json(sale, 201);
  });

  app.get("/api/sales", (c) => {
    const date = c.req.query("date");
    const customer = c.req.query("customer_id");
    const where: string[] = [];
    const params: (string | number)[] = [];
    if (date) {
      where.push("date(s.created_at) = ?");
      params.push(date);
    }
    if (customer) {
      where.push("s.customer_id = ?");
      params.push(Number(customer));
    }
    const rows = db
      .query(
        `SELECT s.*, c.name AS customer_name,
           (SELECT COUNT(*) FROM sale_items i WHERE i.sale_id = s.id) AS item_count
         FROM sales s LEFT JOIN customers c ON c.id = s.customer_id
         ${where.length ? "WHERE " + where.join(" AND ") : ""}
         ORDER BY s.id DESC LIMIT 300`,
      )
      .all(...params);
    return c.json(rows);
  });

  app.get("/api/sales/no/:no", (c) => {
    const row = db.query("SELECT id FROM sales WHERE no = ?").get(Number(c.req.param("no"))) as { id: number } | null;
    if (!row) notFound("Bu numarada fiş yok");
    return c.json(getSale(db, row.id));
  });

  app.get("/api/sales/:id", (c) => c.json(getSale(db, Number(c.req.param("id")))));

  // Partial or full return of items; stock goes back. For credit sales of a
  // customer the returned amount is booked as a payment so the debt shrinks.
  app.post("/api/sales/:id/return", async (c) => {
    const id = Number(c.req.param("id"));
    const b = await body<{ items: { sale_item_id: number; qty: number }[] }>(c);
    const result = db.transaction(() => {
      const sale = getSale(db, id);
      if (sale.status !== "ok") bad("İptal edilmiş fişte iade yapılamaz");
      if (!Array.isArray(b.items) || !b.items.length) bad("İade edilecek ürün seçin");
      let refund = 0;
      for (const r of b.items) {
        const it = sale.items.find((x) => x.id === r.sale_item_id);
        if (!it) bad("Fişte olmayan satır");
        const qty = num(r.qty, "İade adedi", { positive: true });
        if (qty > it.qty - it.returned_qty + 1e-9) bad("İade adedi satılandan fazla");
        db.query("UPDATE sale_items SET returned_qty = returned_qty + ? WHERE id = ?").run(qty, it.id);
        addMovement(db, it.product_id, qty, "return", id, `Fiş ${sale.no} iade`);
        // Refund at the discounted share of the line.
        refund += Math.round(((it.line_total / it.qty) * qty * sale.total) / Math.max(sale.gross, 1));
      }
      if (sale.customer_id && sale.payment_type === "credit") {
        db.query("INSERT INTO customer_payments(customer_id, amount, method, note) VALUES (?, ?, 'return', ?)").run(
          sale.customer_id,
          refund,
          `Fiş ${sale.no} iade`,
        );
      }
      return { refund, sale: getSale(db, id) };
    })();
    emit("sales");
    emit("products");
    emit("accounts");
    return c.json(result);
  });

  // Cancel a whole receipt (wrong sale). Puts back what was not already returned.
  app.post("/api/sales/:id/void", (c) => {
    const id = Number(c.req.param("id"));
    const result = db.transaction(() => {
      const sale = getSale(db, id);
      if (sale.status !== "ok") bad("Fiş zaten iptal");
      if (sale.items.some((i) => i.returned_qty > 0)) bad("İadesi yapılmış fiş iptal edilemez");
      for (const it of sale.items) addMovement(db, it.product_id, it.qty, "return", id, `Fiş ${sale.no} iptal`);
      db.query("UPDATE sales SET status = 'void' WHERE id = ?").run(id);
      return getSale(db, id);
    })();
    emit("sales");
    emit("products");
    emit("accounts");
    return c.json(result);
  });
}
