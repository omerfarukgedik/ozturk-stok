import { Download, Package, Plus, Search, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ImportPreview, type PreviewRow } from "../components/ImportPreview";
import { ProductForm } from "../components/ProductForm";
import { Badge, Button, Card, cx, Empty, Input, PageHeader, Select, toast } from "../components/ui";
import { api, qtyFmt, tlShort, useApi, type Product } from "../lib/api";
import { go, hashQuery } from "../lib/router";

const FILTERS = [
  { v: "", l: "Tümü" },
  { v: "critical", l: "Azalan" },
  { v: "negative", l: "Eksi stok" },
  { v: "noprice", l: "Fiyatsız" },
  { v: "nobarcode", l: "Barkodsuz" },
];

export function Products() {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [filter, setFilter] = useState(hashQuery().get("f") ?? "");
  const [cat, setCat] = useState("");
  const [form, setForm] = useState(false);
  const [imported, setImported] = useState<{ preview: PreviewRow[]; products: Product[] } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 200);
    return () => clearTimeout(t);
  }, [q]);

  const list = useApi<Product[]>(`/api/products?limit=2000&filter=${filter}&q=${encodeURIComponent(debounced)}`, ["products"]);
  const cats = useApi<string[]>("/api/products/categories", ["products"]);
  const rows = (list.data ?? []).filter((p) => !cat || p.category === cat);
  const stockValue = rows.reduce((s, p) => s + Math.max(p.stock_qty, 0) * p.buy_price, 0);

  async function importCsv(file: File) {
    try {
      const preview = await api<PreviewRow[]>("/api/import/preview", { raw: await file.text() });
      if (!preview.length) return toast.err("Dosyada ürün yok");
      setImported({ preview, products: await api<Product[]>("/api/products?limit=2000") });
    } catch (e) {
      toast.err((e as Error).message);
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Ürünler" sub={`${rows.length} ürün · stok değeri (alış) ${tlShort(Math.round(stockValue))}`}>
        <Button variant="ghost" size="sm" onClick={() => fileRef.current?.click()} title="CSV'den ürün ekle, fiyat güncelle">
          <Upload size={16} /> İçe aktar
        </Button>
        <a href="/api/export/products.csv">
          <Button variant="ghost" size="sm">
            <Download size={16} /> Excel'e aktar
          </Button>
        </a>
        <Button variant="primary" onClick={() => setForm(true)}>
          <Plus size={16} /> Yeni ürün
        </Button>
        <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ""; // so the same file can be picked again
            if (file) importCsv(file);
          }} />
      </PageHeader>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ürün adı veya barkod" className="pl-9" />
        </div>
        <Select value={cat} onChange={(e) => setCat(e.target.value)} className="w-44">
          <option value="">Tüm kategoriler</option>
          {cats.data?.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Select>
        <div className="flex flex-wrap gap-1">
          {FILTERS.map((f) => (
            <button
              key={f.v}
              onClick={() => setFilter(f.v)}
              className={cx("h-8 rounded-full px-3 text-xs font-medium ring-1", filter === f.v ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-600 ring-slate-300 hover:bg-slate-50")}
            >
              {f.l}
            </button>
          ))}
        </div>
      </div>

      <Card className="overflow-hidden">
        {rows.length === 0 && !list.loading ? (
          <Empty icon={<Package size={40} />} title="Ürün bulunamadı" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Ürün</th>
                  <th className="hidden px-3 py-2 font-medium md:table-cell">Kategori</th>
                  <th className="px-3 py-2 text-right font-medium">Stok</th>
                  <th className="hidden px-3 py-2 text-right font-medium sm:table-cell">Alış</th>
                  <th className="px-3 py-2 text-right font-medium">Satış</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((p) => {
                  const low = p.min_stock > 0 && p.stock_qty <= p.min_stock;
                  return (
                    <tr key={p.id} onClick={() => go(`urunler/${p.id}`)} className="cursor-pointer hover:bg-slate-50">
                      <td className="px-4 py-2.5">
                        <div className="font-medium">{p.name}</div>
                        <div className="text-xs text-slate-500">{p.barcode ?? <span className="text-amber-600">barkod yok</span>}</div>
                      </td>
                      <td className="hidden px-3 py-2.5 text-slate-600 md:table-cell">{p.category}</td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap tabular">
                        <span className={cx(p.stock_qty < 0 ? "text-red-600" : low ? "text-amber-700" : "", "font-medium")}>{qtyFmt(p.stock_qty)}</span>{" "}
                        <span className="text-xs text-slate-400">{p.unit}</span>
                        {low && (
                          <span className="ml-1.5">
                            <Badge tone={p.stock_qty <= 0 ? "red" : "amber"}>{p.stock_qty <= 0 ? "Bitti" : "Az"}</Badge>
                          </span>
                        )}
                      </td>
                      <td className="hidden px-3 py-2.5 text-right text-slate-600 tabular sm:table-cell">{tlShort(p.buy_price)}</td>
                      <td className="px-3 py-2.5 text-right font-medium tabular">{p.sell_price ? tlShort(p.sell_price) : <Badge tone="red">yok</Badge>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {imported && <ImportPreview {...imported} onClose={() => setImported(null)} />}
      <ProductForm open={form} onClose={() => setForm(false)} onSaved={(p) => go(`urunler/${p.id}`)} />
    </div>
  );
}
