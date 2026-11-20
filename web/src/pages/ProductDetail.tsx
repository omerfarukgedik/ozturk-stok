import { ArrowLeft, Pencil } from "lucide-react";
import { useState } from "react";
import { ProductForm } from "../components/ProductForm";
import { Badge, Button, Card, Field, Input, Modal, Segmented, toast } from "../components/ui";
import { api, dt, parseQty, qtyFmt, tlShort, useApi, type Product } from "../lib/api";

type Movement = { id: number; qty: number; type: string; ref_id: number | null; note: string; created_at: string };
const TYPE: Record<string, string> = { purchase: "Mal girişi", sale: "Satış", return: "İade", count_adjust: "Sayım düzeltme", waste: "Fire" };

export function ProductDetail({ id }: { id: number }) {
  const { data: p, error } = useApi<Product & { movements: Movement[] }>(`/api/products/${id}`, ["products"]);
  const [edit, setEdit] = useState(false);
  const [adjust, setAdjust] = useState(false);
  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!p) return null;
  const margin = p.buy_price > 0 && p.sell_price > 0 ? Math.round(((p.sell_price - p.buy_price) / p.buy_price) * 100) : null;
  const low = p.min_stock > 0 && p.stock_qty <= p.min_stock;

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <button onClick={() => history.back()} className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft size={16} /> Geri
      </button>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{p.name}</h1>
          <p className="text-sm text-slate-500">
            {p.barcode ?? "Barkod yok"} {p.category && `· ${p.category}`} {p.shelf_location && `· Raf ${p.shelf_location}`}
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setAdjust(true)}>Stok düzelt</Button>
          <Button onClick={() => setEdit(true)}>
            <Pencil size={15} /> Düzenle
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className={"p-4 " + (low ? "bg-red-50 ring-red-200" : "")}>
          <div className="text-xs text-slate-500">Eldeki stok</div>
          <div className={"text-2xl font-semibold tabular " + (low ? "text-red-600" : "")}>
            {qtyFmt(p.stock_qty)} <span className="text-sm font-normal">{p.unit}</span>
          </div>
          <div className="text-xs text-slate-500">{p.min_stock ? `Uyarı sınırı ${qtyFmt(p.min_stock)}` : "Uyarı sınırı yok"}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Alış</div>
          <div className="text-2xl font-semibold tabular">{tlShort(p.buy_price)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Satış (KDV %{p.vat_rate} dahil)</div>
          <div className="text-2xl font-semibold tabular">{p.sell_price ? tlShort(p.sell_price) : "—"}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Kâr oranı</div>
          <div className="text-2xl font-semibold tabular">{margin === null ? "—" : `%${margin}`}</div>
        </Card>
      </div>

      <Card className="p-4">
        <h2 className="mb-2 font-semibold">Stok hareketleri</h2>
        {p.movements.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">Henüz hareket yok.</p>
        ) : (
          <div className="divide-y divide-slate-100 text-sm">
            {p.movements.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Badge tone={m.qty > 0 ? "green" : "slate"}>{TYPE[m.type] ?? m.type}</Badge>
                    {m.type === "sale" && m.ref_id ? (
                      <a className="truncate text-xs text-brand-600" href={`#/fisler/${m.ref_id}`}>
                        {m.note}
                      </a>
                    ) : (
                      <span className="truncate text-xs text-slate-500">{m.note}</span>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="text-xs text-slate-400">{dt(m.created_at)}</span>
                  <span className={"w-16 text-right font-medium tabular " + (m.qty > 0 ? "text-emerald-700" : "text-slate-700")}>
                    {m.qty > 0 ? "+" : ""}
                    {qtyFmt(m.qty)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <ProductForm open={edit} onClose={() => setEdit(false)} product={p} onSaved={() => {}} />
      <AdjustStock open={adjust} onClose={() => setAdjust(false)} product={p} />
    </div>
  );
}

export function AdjustStock({ open, onClose, product }: { open: boolean; onClose: () => void; product: Product }) {
  const [mode, setMode] = useState<"count" | "waste">("count");
  const [val, setVal] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    const n = parseQty(val);
    if (Number.isNaN(n) || n < 0) return setErr("Geçerli bir sayı girin");
    try {
      await api(`/api/products/${product.id}/adjust`, {
        body: mode === "count" ? { counted: n, note: note || "Sayım" } : { delta: n, type: "waste", note: note || "Fire" },
      });
      toast.ok("Stok güncellendi");
      setVal("");
      setNote("");
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    }
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Stok düzelt"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Vazgeç
          </Button>
          <Button variant="primary" onClick={save}>
            Kaydet
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: "count", label: "Sayım" },
            { value: "waste", label: "Fire / kırık" },
          ]}
        />
        <p className="text-sm text-slate-500">
          Sistemde: <b>{qtyFmt(product.stock_qty)}</b> {product.unit}
        </p>
        <Field label={mode === "count" ? "Rafta sayılan miktar" : "Düşülecek miktar"}>
          <Input autoFocus value={val} onChange={(e) => setVal(e.target.value)} inputMode="decimal" onKeyDown={(e) => e.key === "Enter" && save()} />
        </Field>
        <Field label="Not">
          <Input value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {err && <p className="text-sm text-red-600">{err}</p>}
      </div>
    </Modal>
  );
}
