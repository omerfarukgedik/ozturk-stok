import type { DB } from "./db";
import { parseTL } from "./money";
import { createProduct, getProduct } from "./routes/products";
import { bad, int, searchKey } from "./util";

// Semicolon-separated (what Turkish Excel saves), header row required:
// ad;kategori;birim;alis;satis;kdv;uyari;barkod;raf
const HEADER = ["ad", "kategori", "birim", "alis", "satis", "kdv", "uyari", "barkod", "raf"];

function splitLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else q = !q;
    } else if (ch === sep && !q) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

export type CsvRow = {
  name: string;
  category: string;
  unit: string;
  buy_price: number; // 0 = not given
  sell_price: number; // 0 = not given
  vat_rate: number;
  min_stock: number;
  barcode: string | null;
  shelf_location: string;
};

export function parseProductsCsv(text: string): CsvRow[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"));
  if (!lines.length) return [];
  const sep = lines[0].includes(";") ? ";" : ",";
  const head = splitLine(lines[0], sep).map((h) => h.toLowerCase());
  const idx = (k: string) => head.indexOf(k);
  if (idx("ad") < 0) bad(`CSV başlığı eksik. Beklenen: ${HEADER.join(";")}`);

  const rows: CsvRow[] = [];
  for (const line of lines.slice(1)) {
    const f = splitLine(line, sep);
    const get = (k: string) => (idx(k) >= 0 ? (f[idx(k)] ?? "") : "");
    if (!get("ad")) continue;
    const price = (k: string) => (get(k) ? parseTL(get(k)) || 0 : 0);
    rows.push({
      name: get("ad"),
      category: get("kategori"),
      unit: get("birim") || "adet",
      buy_price: price("alis"),
      sell_price: price("satis"),
      vat_rate: get("kdv") ? Number(get("kdv")) : 20,
      min_stock: get("uyari") ? Number(get("uyari").replace(",", ".")) : 0,
      barcode: get("barkod") || null,
      shelf_location: get("raf"),
    });
  }
  return rows;
}

/** Adds products whose name is not in the list yet. Used for the starter list. */
export function importProductsCsv(db: DB, text: string): { added: number; skipped: string[] } {
  const skipped: string[] = [];
  let added = 0;
  db.transaction(() => {
    for (const row of parseProductsCsv(text)) {
      if (db.query("SELECT id FROM products WHERE name = ?").get(row.name)) {
        skipped.push(`${row.name} (zaten var)`);
        continue;
      }
      try {
        createProduct(db, row);
        added++;
      } catch (e) {
        skipped.push(`${row.name} (${(e as Error).message})`);
      }
    }
  })();
  return { added, skipped };
}

type Match = { id: number; name: string; unit: string; barcode: string | null; search_key: string };

/** Same product written differently? "14 oz takım çorba" ~ "14 OZ TAKIM ÇORBA 500 ADET", but 250 gr is not 750 gr. */
function similar(a: string, b: string): boolean {
  const [short, long] = [a.split(" "), b.split(" ")].sort((x, y) => x.length - y.length);
  const isNum = (t: string) => /^\d/.test(t);
  const na = a.split(" ").filter(isNum);
  const nb = b.split(" ").filter(isNum);
  const within = (x: string[], y: string[]) => x.every((t) => y.includes(t));
  if (!within(na, nb) && !within(nb, na)) return false;
  // endsWith: names whose start was unreadable on the slip ("…ka kağıt").
  const same = (t: string, u: string) => t === u || (!isNum(t) && t.length > 1 && t.length < 4 && u.endsWith(t));
  const shared = short.filter((t) => long.some((u) => same(t, u) || same(u, t))).length;
  return shared >= 2 && shared / short.length >= 0.75;
}

export type PreviewRow = CsvRow & {
  /** Product this row certainly is (same barcode or same name). */
  match_id: number | null;
  /** Products it may be; the user decides. */
  similar_ids: number[];
};

export function previewProductsCsv(db: DB, text: string): PreviewRow[] {
  const products = db
    .query("SELECT id, name, unit, barcode, search_key FROM products WHERE active = 1")
    .all() as Match[];
  const rows = parseProductsCsv(text).map((r) => {
    const key = searchKey(r.name);
    const m = (r.barcode && products.find((p) => p.barcode === r.barcode)) || products.find((p) => p.search_key === key);
    return { ...r, key, match_id: m ? m.id : null };
  });
  const taken = new Set(rows.map((r) => r.match_id));
  return rows.map(({ key, ...r }) => ({
    ...r,
    similar_ids: r.match_id ? [] : products.filter((p) => !taken.has(p.id) && similar(key, p.search_key)).map((p) => p.id),
  }));
}

/** product_id null = add as new, otherwise only that product's prices change (0 = leave as is). Stock is never touched. */
export function applyProductRows(db: DB, rows: (CsvRow & { product_id: number | null })[]) {
  if (!Array.isArray(rows) || !rows.length) bad("Aktarılacak ürün yok");
  const seen = new Set<number>();
  return db.transaction(() => {
    let added = 0;
    let updated = 0;
    for (const r of rows) {
      if (r.product_id === null) {
        try {
          createProduct(db, r);
        } catch (e) {
          bad(`${r.name}: ${(e as Error).message}`);
        }
        added++;
        continue;
      }
      const p = getProduct(db, int(r.product_id, "Ürün"));
      if (seen.has(p.id)) bad(`"${p.name}" iki satırda seçilmiş`);
      seen.add(p.id);
      const buy = int(r.buy_price, "Alış fiyatı", { min: 0 }) || p.buy_price;
      const sell = int(r.sell_price, "Satış fiyatı", { min: 0 }) || p.sell_price;
      if (buy === p.buy_price && sell === p.sell_price) continue;
      db.query("UPDATE products SET buy_price = ?, sell_price = ?, updated_at = datetime('now','localtime') WHERE id = ?").run(buy, sell, p.id);
      updated++;
    }
    return { added, updated };
  })();
}

function cell(v: unknown): string {
  const s = String(v ?? "");
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const tl = (k: number) => (k / 100).toFixed(2).replace(".", ",");

export function exportProductsCsv(db: DB): string {
  const rows = db
    .query(
      "SELECT name, category, unit, buy_price, sell_price, vat_rate, min_stock, barcode, shelf_location, stock_qty FROM products WHERE active = 1 ORDER BY name",
    )
    .all() as Record<string, string | number | null>[];
  const out = [[...HEADER, "stok"].join(";")];
  for (const r of rows) {
    out.push(
      [r.name, r.category, r.unit, tl(r.buy_price as number), tl(r.sell_price as number), r.vat_rate, r.min_stock, r.barcode ?? "", r.shelf_location, r.stock_qty]
        .map(cell)
        .join(";"),
    );
  }
  return "﻿" + out.join("\r\n");
}
