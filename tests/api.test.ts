import { beforeEach, describe, expect, test } from "bun:test";
import { createApp } from "../server/app";
import { openDb } from "../server/db";
import { computeTotals, parseTL } from "../server/money";

describe("money", () => {
  test("VAT is extracted from VAT-inclusive totals", () => {
    const t = computeTotals([{ qty: 34, unit_price: 2941, vat_rate: 20 }]);
    expect(t.total).toBe(99994);
    expect(t.net_total).toBe(83328);
    expect(t.vat_total).toBe(16666);
  });

  test("discount is spread across VAT groups", () => {
    const t = computeTotals(
      [
        { qty: 1, unit_price: 12000, vat_rate: 20 },
        { qty: 1, unit_price: 11000, vat_rate: 10 },
      ],
      2300,
    );
    expect(t.total).toBe(20700);
    expect(t.vat_breakdown.reduce((s, b) => s + b.base + b.vat, 0)).toBe(20700);
  });

  test("parseTL understands Turkish formats", () => {
    expect(parseTL("29,41")).toBe(2941);
    expect(parseTL("1.250,75")).toBe(125075);
    expect(parseTL("22.5")).toBe(2250);
  });
});

describe("api", () => {
  let call: (method: string, path: string, body?: unknown) => Promise<{ status: number; json: any }>;

  let callRaw: (path: string, text: string) => Promise<{ status: number; json: any }>;

  beforeEach(async () => {
    const db = openDb(":memory:");
    const { app } = createApp({ db, dataDir: "/tmp", baseDir: "/tmp" });
    let cookie = "";
    call = async (method, path, body) => {
      const res = await app.request(path, {
        method,
        headers: { "content-type": "application/json", cookie },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const set = res.headers.get("set-cookie");
      if (set) cookie = set.split(";")[0];
      return { status: res.status, json: await res.json() };
    };
    callRaw = async (path, text) => {
      const res = await app.request(path, { method: "POST", headers: { cookie }, body: text });
      return { status: res.status, json: await res.json() };
    };
    expect((await call("GET", "/api/products")).status).toBe(401);
    expect((await call("POST", "/api/setup", { pin: "1234" })).status).toBe(200);
  });

  async function product(over: Record<string, unknown> = {}) {
    const r = await call("POST", "/api/products", {
      name: "Mandallı mop",
      barcode: "8690000000011",
      buy_price: 9500,
      sell_price: 12500,
      min_stock: 5,
      ...over,
    });
    expect(r.status).toBe(201);
    return r.json;
  }

  test("login with wrong pin fails", async () => {
    const r = await call("POST", "/api/login", { pin: "0000" });
    expect(r.status).toBe(401);
  });

  test("purchase adds stock and supplier debt, sale removes stock", async () => {
    const p = await product();
    const sup = (await call("POST", "/api/suppliers", { name: "Akçalı" })).json;
    const pur = await call("POST", "/api/purchases", {
      supplier_id: sup.id,
      items: [{ product_id: p.id, qty: 24, buy_price: 10000, sell_price: 13000 }],
      paid: 100000,
    });
    expect(pur.status).toBe(201);
    let cur = (await call("GET", `/api/products/${p.id}`)).json;
    expect(cur.stock_qty).toBe(24);
    expect(cur.sell_price).toBe(13000);
    const s = (await call("GET", "/api/suppliers")).json.find((x: any) => x.id === sup.id);
    expect(s.balance).toBe(240000 - 100000);

    const sale = await call("POST", "/api/sales", {
      items: [{ product_id: p.id, qty: 3 }],
      payment_type: "cash",
      received: 50000,
    });
    expect(sale.status).toBe(201);
    expect(sale.json.total).toBe(39000);
    expect(sale.json.change_amount).toBe(11000);
    expect(sale.json.no).toBe(1);
    cur = (await call("GET", `/api/products/barcode/8690000000011`)).json;
    expect(cur.stock_qty).toBe(21);
  });

  test("credit sale needs a customer and creates a balance; payment reduces it", async () => {
    const p = await product();
    const bad = await call("POST", "/api/sales", { items: [{ product_id: p.id, qty: 1 }], payment_type: "credit" });
    expect(bad.status).toBe(400);
    const cu = (await call("POST", "/api/customers", { name: "Erkan Abi" })).json;
    await call("POST", "/api/sales", {
      items: [{ product_id: p.id, qty: 4 }],
      payment_type: "credit",
      customer_id: cu.id,
      received: 20000,
    });
    let bal = (await call("GET", "/api/customers")).json[0].balance;
    expect(bal).toBe(50000 - 20000);
    await call("POST", `/api/customers/${cu.id}/payments`, { amount: 10000 });
    bal = (await call("GET", "/api/customers")).json[0].balance;
    expect(bal).toBe(20000);
    const st = (await call("GET", `/api/customers/${cu.id}/statement`)).json;
    expect(st.rows.length).toBe(2);
  });

  test("return and void put stock back", async () => {
    const p = await product();
    await call("POST", `/api/products/${p.id}/adjust`, { counted: 10 });
    const sale = (await call("POST", "/api/sales", { items: [{ product_id: p.id, qty: 4 }], payment_type: "card" })).json;
    const ret = await call("POST", `/api/sales/${sale.id}/return`, { items: [{ sale_item_id: sale.items[0].id, qty: 1 }] });
    expect(ret.status).toBe(200);
    expect(ret.json.refund).toBe(12500);
    expect((await call("GET", `/api/products/${p.id}`)).json.stock_qty).toBe(7);
    const tooMany = await call("POST", `/api/sales/${sale.id}/return`, { items: [{ sale_item_id: sale.items[0].id, qty: 5 }] });
    expect(tooMany.status).toBe(400);

    const sale2 = (await call("POST", "/api/sales", { items: [{ product_id: p.id, qty: 2 }], payment_type: "cash" })).json;
    await call("POST", `/api/sales/${sale2.id}/void`);
    expect((await call("GET", `/api/products/${p.id}`)).json.stock_qty).toBe(7);
    const dash = (await call("GET", "/api/dashboard")).json;
    expect(dash.today.count).toBe(1);
  });

  test("duplicate barcode is rejected and Turkish search works", async () => {
    await product();
    const dup = await call("POST", "/api/products", { name: "Başka", barcode: "8690000000011" });
    expect(dup.status).toBe(400);
    await product({ name: "ÇÖP KOVASI 90 LT", barcode: "1" });
    const r = (await call("GET", "/api/products?q=cop kova")).json;
    expect(r.map((x: any) => x.name)).toEqual(["ÇÖP KOVASI 90 LT"]);
  });

  test("csv import", async () => {
    expect((await call("POST", "/api/import/products", undefined)).status).toBe(400);
  });

  test("csv import updates prices of known products and adds the rest", async () => {
    const add = async (name: string, unit: string, buy_price: number, sell_price: number) =>
      (await call("POST", "/api/products", { name, unit, buy_price, sell_price, initial_stock: 5 })).json;
    const seka = await add("Seka kağıt", "kg", 4000, 6000);
    const soup = await add("14 oz takım çorba", "adet", 83000, 0);
    await add("Petkap 750 gr sızdırmaz 100 adet", "paket", 20000, 0);

    const csv = [
      "ad;birim;alis;satis",
      "SEKA KAĞIT;kg;46;",
      "14 oz takım çorba 500 adet;adet;925;",
      "Petkap 250 gr sızdırmaz 100 adet;paket;82,50;",
    ].join("\n");
    const rows = (await callRaw("/api/import/preview", csv)).json;
    expect(rows.map((r: any) => [r.match_id, r.similar_ids])).toEqual([
      [seka.id, []],
      [null, [soup.id]],
      [null, []],
    ]);

    const pick = [seka.id, soup.id, null];
    const body = { rows: rows.map((r: any, i: number) => ({ ...r, product_id: pick[i] })) };
    expect((await call("POST", "/api/import/products", body)).json).toEqual({ added: 1, updated: 2 });
    const after = (await call("GET", `/api/products/${seka.id}`)).json;
    expect([after.buy_price, after.sell_price, after.stock_qty]).toEqual([4600, 6000, 5]);

    body.rows[1].product_id = seka.id;
    expect((await call("POST", "/api/import/products", body)).status).toBe(400);
  });
});
