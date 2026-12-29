import { existsSync, statSync } from "node:fs";
import { networkInterfaces, tmpdir } from "node:os";
import { join, normalize, resolve } from "node:path";
import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { streamSSE } from "hono/streaming";
import { backupDir, listBackups, runBackup } from "./backup";
import { applyProductRows, exportProductsCsv, previewProductsCsv } from "./csv";
import { getSetting, setSetting, type DB } from "./db";
import { registerAccounts } from "./routes/accounts";
import { registerProducts } from "./routes/products";
import { registerPurchases } from "./routes/purchases";
import { registerSales } from "./routes/sales";
import { bad, body, HttpError, str, today, type Ctx } from "./util";

const COOKIE = "oz_session";
const PUBLIC_API = new Set(["/api/status", "/api/login", "/api/setup"]);

export const SETTING_KEYS = [
  "shop_name",
  "shop_address",
  "shop_phone",
  "shop_tax",
  "receipt_footer",
  "receipt_auto_print",
  "backup_dir",
] as const;

const DEFAULTS: Record<string, string> = {
  shop_name: "ÖZTÜRK AMBALAJ",
  shop_address: "Kozan / ADANA",
  shop_phone: "",
  shop_tax: "",
  receipt_footer: "TEŞEKKÜR EDER YİNE BEKLERİZ",
  receipt_auto_print: "1",
};

export type AppOptions = {
  db: DB;
  dataDir: string;
  baseDir: string;
  publicDir?: string;
  /** url path -> embedded file path (standalone exe). Used when publicDir is absent. */
  embedded?: Record<string, string>;
  ports?: { http: number; https?: number };
  version?: string;
};

export function createApp(opts: AppOptions) {
  const { db } = opts;
  const app = new Hono();

  // --- live updates (SSE) -------------------------------------------------
  const listeners = new Set<(topic: string) => void>();
  const emit = (topic: string) => listeners.forEach((l) => l(topic));
  const ctx: Ctx = { db, emit, dataDir: opts.dataDir, baseDir: opts.baseDir };

  app.onError((err, c) => {
    if (err instanceof HttpError) return c.json({ error: err.message }, err.status);
    const msg = String((err as Error).message ?? err);
    if (msg.includes("UNIQUE constraint failed: products.barcode")) return c.json({ error: "Bu barkod başka üründe kayıtlı" }, 400);
    console.error(err);
    return c.json({ error: "Beklenmeyen bir hata oluştu" }, 500);
  });

  // --- auth ---------------------------------------------------------------
  const isAuthed = (token: string | undefined) =>
    !!token && !!db.query("SELECT 1 FROM sessions WHERE token = ?").get(token);

  const startSession = (c: Parameters<typeof setCookie>[0]) => {
    const token = crypto.randomUUID() + crypto.randomUUID();
    db.query("INSERT INTO sessions(token) VALUES (?)").run(token);
    setCookie(c, COOKIE, token, { httpOnly: true, sameSite: "Lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  };

  app.use("/api/*", async (c, next) => {
    if (PUBLIC_API.has(c.req.path)) return next();
    if (!isAuthed(getCookie(c, COOKIE))) return c.json({ error: "Giriş yapın" }, 401);
    return next();
  });

  const shopInfo = () => {
    const o: Record<string, string> = {};
    for (const k of SETTING_KEYS) o[k] = getSetting(db, k) ?? DEFAULTS[k] ?? "";
    return o;
  };

  app.get("/api/status", (c) =>
    c.json({
      pin_set: !!getSetting(db, "pin_hash"),
      authed: isAuthed(getCookie(c, COOKIE)),
      shop_name: getSetting(db, "shop_name") ?? DEFAULTS.shop_name,
      version: opts.version ?? "dev",
    }),
  );

  app.post("/api/setup", async (c) => {
    if (getSetting(db, "pin_hash")) bad("PIN zaten belirlenmiş");
    const b = await body<{ pin?: string }>(c);
    const pin = str(b.pin, 12);
    if (!/^\d{4,8}$/.test(pin)) bad("PIN 4-8 haneli rakam olmalı");
    setSetting(db, "pin_hash", await Bun.password.hash(pin));
    startSession(c);
    return c.json({ ok: true });
  });

  let failedLogins = 0;
  app.post("/api/login", async (c) => {
    const hash = getSetting(db, "pin_hash");
    if (!hash) bad("Önce PIN belirleyin");
    const b = await body<{ pin?: string }>(c);
    if (!(await Bun.password.verify(str(b.pin, 12), hash))) {
      failedLogins++;
      await Bun.sleep(Math.min(failedLogins, 10) * 300);
      return c.json({ error: "PIN yanlış" }, 401);
    }
    failedLogins = 0;
    startSession(c);
    return c.json({ ok: true });
  });

  app.post("/api/logout", (c) => {
    const t = getCookie(c, COOKIE);
    if (t) db.query("DELETE FROM sessions WHERE token = ?").run(t);
    deleteCookie(c, COOKIE, { path: "/" });
    return c.json({ ok: true });
  });

  app.post("/api/change-pin", async (c) => {
    const b = await body<{ old_pin?: string; pin?: string }>(c);
    const hash = getSetting(db, "pin_hash")!;
    if (!(await Bun.password.verify(str(b.old_pin, 12), hash))) bad("Eski PIN yanlış");
    const pin = str(b.pin, 12);
    if (!/^\d{4,8}$/.test(pin)) bad("PIN 4-8 haneli rakam olmalı");
    setSetting(db, "pin_hash", await Bun.password.hash(pin));
    const keep = getCookie(c, COOKIE);
    db.query("DELETE FROM sessions WHERE token <> ?").run(keep ?? "");
    return c.json({ ok: true });
  });

  // --- live events --------------------------------------------------------
  app.get("/api/events", (c) =>
    streamSSE(c, async (stream) => {
      const queue: string[] = [];
      let wake: (() => void) | null = null;
      const l = (t: string) => {
        queue.push(t);
        wake?.();
      };
      listeners.add(l);
      stream.onAbort(() => {
        listeners.delete(l);
        wake?.();
      });
      await stream.writeSSE({ event: "hello", data: "ok" });
      while (!stream.aborted) {
        if (!queue.length) {
          await Promise.race([new Promise<void>((r) => (wake = r)), Bun.sleep(25_000)]);
          wake = null;
        }
        if (stream.aborted) break;
        const topics = [...new Set(queue.splice(0))];
        if (!topics.length) await stream.writeSSE({ event: "ping", data: "" });
        for (const t of topics) await stream.writeSSE({ event: "change", data: t });
      }
      listeners.delete(l);
    }),
  );

  // --- business routes ----------------------------------------------------
  registerProducts(app, ctx);
  registerSales(app, ctx);
  registerPurchases(app, ctx);
  registerAccounts(app, ctx);

  app.get("/api/dashboard", (c) => {
    const d = today();
    const byType = db
      .query(
        `SELECT payment_type, COUNT(*) AS n, SUM(total) AS total FROM sales
         WHERE date(created_at) = ? AND status = 'ok' GROUP BY payment_type`,
      )
      .all(d) as { payment_type: string; n: number; total: number }[];
    const critical = db
      .query(
        `SELECT id, name, stock_qty, min_stock, unit FROM products
         WHERE active = 1 AND min_stock > 0 AND stock_qty <= min_stock
         ORDER BY (stock_qty * 1.0 / min_stock), name LIMIT 12`,
      )
      .all();
    const criticalCount = (
      db.query("SELECT COUNT(*) AS n FROM products WHERE active = 1 AND min_stock > 0 AND stock_qty <= min_stock").get() as {
        n: number;
      }
    ).n;
    const receivable = (db.query("SELECT COALESCE(SUM(balance),0) AS s FROM customer_balances WHERE balance > 0").get() as { s: number }).s;
    const payable = (db.query("SELECT COALESCE(SUM(balance),0) AS s FROM supplier_balances WHERE balance > 0").get() as { s: number }).s;
    const productCount = (db.query("SELECT COUNT(*) AS n FROM products WHERE active = 1").get() as { n: number }).n;
    const recent = db
      .query(
        `SELECT s.id, s.no, s.created_at, s.total, s.paid, s.payment_type, s.status, c.name AS customer_name
         FROM sales s LEFT JOIN customers c ON c.id = s.customer_id ORDER BY s.id DESC LIMIT 8`,
      )
      .all();
    const last7 = db
      .query(
        `SELECT date(created_at) AS day, SUM(total) AS total FROM sales
         WHERE status = 'ok' AND date(created_at) >= date(?, '-6 days') GROUP BY day ORDER BY day`,
      )
      .all(d);
    return c.json({
      today: {
        total: byType.reduce((s, r) => s + r.total, 0),
        count: byType.reduce((s, r) => s + r.n, 0),
        by_type: Object.fromEntries(byType.map((r) => [r.payment_type, r.total])),
      },
      critical,
      critical_count: criticalCount,
      receivable,
      payable,
      product_count: productCount,
      recent,
      last7,
      last_backup_at: getSetting(db, "last_backup_at"),
    });
  });

  app.get("/api/settings", (c) => c.json({ ...shopInfo(), backup_dir: backupDir(db) }));

  app.put("/api/settings", async (c) => {
    const b = await body<Record<string, string>>(c);
    for (const k of SETTING_KEYS) if (b[k] !== undefined) setSetting(db, k, str(b[k], 300));
    emit("settings");
    return c.json({ ...shopInfo(), backup_dir: backupDir(db) });
  });

  app.get("/api/network", (c) => {
    const ips: string[] = [];
    for (const list of Object.values(networkInterfaces())) {
      for (const i of list ?? []) if (i.family === "IPv4" && !i.internal) ips.push(i.address);
    }
    return c.json({ ips, ports: opts.ports ?? { http: 3000 } });
  });

  app.post("/api/backup", (c) => c.json(runBackup(db)));
  app.get("/api/backup", (c) => c.json({ dir: backupDir(db), files: listBackups(db), last: getSetting(db, "last_backup_at") }));
  app.get("/api/backup/download", async () => {
    const file = join(tmpdir(), `ozturk-indir-${Date.now()}.db`);
    db.query("VACUUM INTO ?").run(file);
    const data = await Bun.file(file).arrayBuffer();
    await Bun.file(file).delete();
    return new Response(data, {
      headers: {
        "content-type": "application/octet-stream",
        "content-disposition": `attachment; filename="ozturk-${today()}.db"`,
      },
    });
  });

  app.get("/api/export/products.csv", () =>
    new Response(exportProductsCsv(db), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="urunler-${today()}.csv"`,
      },
    }),
  );

  app.post("/api/import/preview", async (c) => {
    const text = await c.req.text();
    if (!text.trim()) bad("Dosya boş");
    return c.json(previewProductsCsv(db, text));
  });

  app.post("/api/import/products", async (c) => {
    const b = await body<{ rows: Parameters<typeof applyProductRows>[1] }>(c);
    const r = applyProductRows(db, b.rows);
    emit("products");
    return c.json(r);
  });

  app.all("/api/*", (c) => c.json({ error: "Bulunamadı" }, 404));

  // --- static web app (SPA) ----------------------------------------------
  const MIME: Record<string, string> = {
    html: "text/html;charset=utf-8",
    js: "text/javascript;charset=utf-8",
    css: "text/css;charset=utf-8",
    svg: "image/svg+xml",
    png: "image/png",
    ico: "image/x-icon",
    json: "application/json",
    webmanifest: "application/manifest+json",
  };
  const typeOf = (p: string) => MIME[p.split(".").pop()!.toLowerCase()] ?? "application/octet-stream";
  const cacheOf = (p: string) => (p.includes("assets/") || p.includes("assets\\") ? "public, max-age=31536000, immutable" : "no-cache");

  if (opts.publicDir) {
    const root = resolve(opts.publicDir);
    app.get("*", (c) => {
      const rel = normalize(decodeURIComponent(c.req.path)).replace(/^([/\\])+/, "");
      let file = resolve(root, rel);
      if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) file = join(root, "index.html");
      return new Response(Bun.file(file), { headers: { "content-type": typeOf(file), "cache-control": cacheOf(file) } });
    });
  } else if (opts.embedded && Object.keys(opts.embedded).length) {
    const files = opts.embedded;
    app.get("*", (c) => {
      let key = decodeURIComponent(c.req.path).replace(/^\/+/, "");
      if (!files[key]) key = "index.html";
      return new Response(Bun.file(files[key]), { headers: { "content-type": typeOf(key), "cache-control": cacheOf(key) } });
    });
  }

  return { app, emit };
}
