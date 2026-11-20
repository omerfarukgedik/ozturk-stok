import { useEffect, useState } from "react";
import { api, parseQty, parseTL, toInput, type Product } from "../lib/api";
import { Button, Field, Input, Modal, Select, toast } from "./ui";

export const UNITS = ["adet", "paket", "set", "takım", "koli", "kg", "metre", "litre"];

type Props = {
  open: boolean;
  onClose: () => void;
  product?: Product | null;
  /** Prefill barcode for "unknown barcode -> new product". */
  barcode?: string;
  onSaved: (p: Product) => void;
};

export function ProductForm({ open, onClose, product, barcode, onSaved }: Props) {
  const [f, setF] = useState<Record<string, string>>({});
  const [cats, setCats] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErr(null);
    setF({
      name: product?.name ?? "",
      barcode: product?.barcode ?? barcode ?? "",
      category: product?.category ?? "",
      unit: product?.unit ?? "adet",
      buy_price: toInput(product?.buy_price),
      sell_price: toInput(product?.sell_price),
      vat_rate: String(product?.vat_rate ?? 20),
      min_stock: product ? String(product.min_stock || "") : "",
      shelf_location: product?.shelf_location ?? "",
      initial_stock: "",
    });
    api<string[]>("/api/products/categories").then(setCats).catch(() => {});
  }, [open, product, barcode]);

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const buy = parseTL(f.buy_price ?? "");
  const sell = parseTL(f.sell_price ?? "");
  const margin = buy > 0 && sell > 0 ? Math.round(((sell - buy) / buy) * 100) : null;

  async function save(e?: React.FormEvent) {
    e?.preventDefault();
    if (!f.name?.trim()) return setErr("Ürün adı yazın");
    for (const [k, label] of [
      ["buy_price", "Alış fiyatı"],
      ["sell_price", "Satış fiyatı"],
    ]) {
      if (f[k] && Number.isNaN(parseTL(f[k]))) return setErr(`${label} geçersiz`);
    }
    const payload: Record<string, unknown> = {
      name: f.name,
      barcode: f.barcode,
      category: f.category,
      unit: f.unit,
      buy_price: f.buy_price ? buy : 0,
      sell_price: f.sell_price ? sell : 0,
      vat_rate: Number(f.vat_rate),
      min_stock: f.min_stock ? parseQty(f.min_stock) || 0 : 0,
      shelf_location: f.shelf_location,
    };
    if (!product && f.initial_stock) {
      const q = parseQty(f.initial_stock);
      if (Number.isNaN(q)) return setErr("Başlangıç stoğu geçersiz");
      payload.initial_stock = q;
    }
    setSaving(true);
    try {
      const p = product
        ? await api<Product>(`/api/products/${product.id}`, { method: "PUT", body: payload })
        : await api<Product>("/api/products", { body: payload });
      toast.ok(product ? "Ürün güncellendi" : "Ürün eklendi");
      onSaved(p);
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={product ? "Ürünü düzenle" : "Yeni ürün"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Vazgeç
          </Button>
          <Button variant="primary" onClick={() => save()} disabled={saving}>
            Kaydet
          </Button>
        </>
      }
    >
      <form onSubmit={save} className="grid grid-cols-2 gap-3">
        <Field label="Ürün adı" className="col-span-2">
          <Input autoFocus value={f.name ?? ""} onChange={set("name")} placeholder="Mandallı mop" />
        </Field>
        <Field label="Barkod" className="col-span-2" hint="Okuyucuyla bu kutuya okutabilirsiniz">
          <Input value={f.barcode ?? ""} onChange={set("barcode")} placeholder="8690000000000" inputMode="numeric" onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} />
        </Field>
        <Field label="Kategori">
          <Input value={f.category ?? ""} onChange={set("category")} list="oz-cats" placeholder="Temizlik" />
          <datalist id="oz-cats">
            {cats.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <Field label="Birim">
          <Select value={f.unit} onChange={set("unit")}>
            {UNITS.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </Select>
        </Field>
        <Field label="Alış fiyatı (₺)">
          <Input value={f.buy_price ?? ""} onChange={set("buy_price")} inputMode="decimal" placeholder="0,00" />
        </Field>
        <Field label="Satış fiyatı (₺, KDV dahil)" hint={margin !== null ? `Kâr oranı %${margin}` : undefined}>
          <Input value={f.sell_price ?? ""} onChange={set("sell_price")} inputMode="decimal" placeholder="0,00" />
        </Field>
        <Field label="KDV">
          <Select value={f.vat_rate} onChange={set("vat_rate")}>
            {[20, 10, 1, 0].map((v) => (
              <option key={v} value={v}>
                %{v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Uyarı sınırı" hint="Stok bunun altına inince uyarır">
          <Input value={f.min_stock ?? ""} onChange={set("min_stock")} inputMode="decimal" placeholder="5" />
        </Field>
        <Field label="Raf yeri">
          <Input value={f.shelf_location ?? ""} onChange={set("shelf_location")} placeholder="B3" />
        </Field>
        {!product && (
          <Field label="Şu an elde kaç tane var?">
            <Input value={f.initial_stock ?? ""} onChange={set("initial_stock")} inputMode="decimal" placeholder="0" />
          </Field>
        )}
        {err && <p className="col-span-2 text-sm text-red-600">{err}</p>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

/**
 * Scanned barcode is not in the system. Most starter products have no barcode
 * yet, so first offer to attach it to one of them; otherwise create a product.
 */
export function UnknownBarcode({ code, onClose, onSaved }: { code: string | null; onClose: () => void; onSaved: (p: Product) => void }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Product[]>([]);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (code) {
      setQ("");
      setCreating(false);
    }
  }, [code]);

  useEffect(() => {
    if (!code || creating) return;
    const t = setTimeout(() => {
      api<Product[]>(`/api/products?filter=nobarcode&limit=8&q=${encodeURIComponent(q)}`).then(setHits).catch(() => {});
    }, 150);
    return () => clearTimeout(t);
  }, [q, code, creating]);

  async function link(p: Product) {
    try {
      const r = await api<Product>(`/api/products/${p.id}`, { method: "PUT", body: { barcode: code } });
      toast.ok(`Barkod "${r.name}" ürününe bağlandı`);
      onSaved(r);
      onClose();
    } catch (e) {
      toast.err((e as Error).message);
    }
  }

  if (creating) return <ProductForm open={!!code} barcode={code ?? undefined} onClose={onClose} onSaved={onSaved} />;

  return (
    <Modal
      open={!!code}
      onClose={onClose}
      title="Barkod tanınmadı"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Vazgeç
          </Button>
          <Button variant="primary" onClick={() => setCreating(true)}>
            Yeni ürün olarak ekle
          </Button>
        </>
      }
    >
      <p className="text-sm text-slate-600">
        <span className="font-mono font-medium text-slate-900">{code}</span> kayıtlı değil. Listede barkodu olmayan bir ürünse seçin, barkod ona bağlansın.
      </p>
      <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ürün adı ara (ör. mop)" className="mt-3" />
      <div className="mt-2 divide-y divide-slate-100">
        {hits.map((h) => (
          <button key={h.id} onClick={() => link(h)} className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left text-sm hover:bg-brand-50">
            <span className="truncate">{h.name}</span>
            <span className="shrink-0 text-xs font-medium text-brand-600">Bağla</span>
          </button>
        ))}
        {hits.length === 0 && <p className="py-3 text-center text-sm text-slate-500">Barkodsuz ürün bulunamadı.</p>}
      </div>
    </Modal>
  );
}
