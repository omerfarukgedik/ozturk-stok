import type { DB } from "./db";
import { parseTL } from "./money";
import { createProduct } from "./routes/products";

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

export function importProductsCsv(db: DB, text: string): { added: number; skipped: string[] } {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"));
  if (!lines.length) return { added: 0, skipped: [] };
  const sep = lines[0].includes(";") ? ";" : ",";
  const head = splitLine(lines[0], sep).map((h) => h.toLowerCase());
  const idx = (k: string) => head.indexOf(k);
  if (idx("ad") < 0) throw new Error(`CSV başlığı eksik. Beklenen: ${HEADER.join(";")}`);

  const skipped: string[] = [];
  let added = 0;
  db.transaction(() => {
    for (const line of lines.slice(1)) {
      const f = splitLine(line, sep);
      const get = (k: string) => (idx(k) >= 0 ? (f[idx(k)] ?? "") : "");
      const name = get("ad");
      if (!name) continue;
      const exists = db.query("SELECT id FROM products WHERE name = ?").get(name);
      if (exists) {
        skipped.push(`${name} (zaten var)`);
        continue;
      }
      try {
        const buy = get("alis") ? parseTL(get("alis")) : 0;
        const sell = get("satis") ? parseTL(get("satis")) : 0;
        createProduct(db, {
          name,
          category: get("kategori"),
          unit: get("birim") || "adet",
          buy_price: Number.isNaN(buy) ? 0 : buy,
          sell_price: Number.isNaN(sell) ? 0 : sell,
          vat_rate: get("kdv") ? Number(get("kdv")) : 20,
          min_stock: get("uyari") ? Number(get("uyari").replace(",", ".")) : 0,
          barcode: get("barkod") || null,
          shelf_location: get("raf"),
        });
        added++;
      } catch (e) {
        skipped.push(`${name} (${(e as Error).message})`);
      }
    }
  })();
  return { added, skipped };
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
