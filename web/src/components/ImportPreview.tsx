import { useState } from "react";
import { api, parseTL, tlShort, toInput, type Product } from "../lib/api";
import { Badge, Button, Input, Modal, Select, toast } from "./ui";

export type PreviewRow = {
  name: string;
  category: string;
  unit: string;
  buy_price: number;
  sell_price: number;
  vat_rate: number;
  min_stock: number;
  barcode: string | null;
  shelf_location: string;
  match_id: number | null;
  similar_ids: number[];
};

// "" = the user still has to decide, "new", "skip" or a product id
type Line = PreviewRow & { target: string; sell: string };

const sameUnit = (a: string, b: string) => a.toLocaleLowerCase("tr-TR") === b.toLocaleLowerCase("tr-TR");

/** Shows what a product CSV would change; nothing is saved until the user confirms. */
export function ImportPreview({ preview, products, onClose }: { preview: PreviewRow[]; products: Product[]; onClose: () => void }) {
  const byId = new Map(products.map((p) => [String(p.id), p]));
  const [lines, setLines] = useState<Line[]>(() =>
    preview.map((r) => {
      const m = r.match_id ? byId.get(String(r.match_id)) : undefined;
      // A price per koli must not silently replace a price per paket.
      const target = m ? (sameUnit(m.unit, r.unit) ? String(m.id) : "") : r.similar_ids.length ? "" : "new";
      return { ...r, target, sell: toInput(r.sell_price) };
    }),
  );
  const [busy, setBusy] = useState(false);
  const set = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)));

  const info = lines.map((l) => {
    const p = byId.get(l.target);
    const sell = l.sell.trim() ? parseTL(l.sell) : 0;
    const buyChanged = !!p && l.buy_price > 0 && l.buy_price !== p.buy_price;
    const changed = buyChanged || (!!p && sell > 0 && sell !== p.sell_price);
    return { p, sell, buyChanged, changed, finalSell: sell || p?.sell_price || 0 };
  });
  const added = lines.filter((l) => l.target === "new").length;
  const updated = info.filter((x) => x.changed).length;
  const undecided = lines.filter((l) => !l.target).length;

  async function save() {
    if (info.some((x) => Number.isNaN(x.sell) || x.sell < 0)) return toast.err("Satış fiyatlarından biri geçersiz");
    setBusy(true);
    try {
      const rows = lines.flatMap((l, i) =>
        l.target === "skip" ? [] : [{ ...l, sell_price: info[i].sell, product_id: l.target === "new" ? null : Number(l.target) }],
      );
      const r = await api<{ added: number; updated: number }>("/api/import/products", { body: { rows } });
      toast.ok(`${r.added} ürün eklendi, ${r.updated} ürünün fiyatı güncellendi`);
      onClose();
    } catch (e) {
      toast.err((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title="Listeyi içe aktar"
      footer={
        <>
          <Button onClick={onClose}>Vazgeç</Button>
          <Button variant="primary" onClick={save} disabled={busy || undecided > 0 || added + updated === 0}>
            {undecided ? `${undecided} ürün seçim bekliyor` : `Kaydet (${added} yeni, ${updated} fiyat)`}
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-500">
        Yalnızca ürün ve fiyatlar değişir, stok değişmez. Satış fiyatını boş bırakırsanız eskisi kalır.
      </p>
      <ul className="divide-y divide-slate-100">
        {lines.map((l, i) => {
          const { p, buyChanged, changed, finalSell } = info[i];
          const guesses = l.match_id ? [l.match_id] : l.similar_ids;
          const unitDiffers = !!p && !sameUnit(p.unit, l.unit);
          return (
            <li key={i} className="grid gap-2 py-3 sm:grid-cols-[1fr_15rem_7rem] sm:items-center">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  {l.name}
                  {!l.target && <Badge tone="amber">{l.match_id ? "Birim farklı" : "Aynı ürün mü?"}</Badge>}
                  {l.target === "new" && <Badge tone="green">Yeni</Badge>}
                  {p && (changed ? <Badge tone="blue">Fiyat değişecek</Badge> : <Badge>Aynı</Badge>)}
                  {unitDiffers && <Badge tone="amber">Birim farklı: {p.unit}</Badge>}
                  {l.target !== "skip" && finalSell > 0 && finalSell < l.buy_price && <Badge tone="red">Satış alışın altında</Badge>}
                </div>
                <div className="text-xs text-slate-500 tabular">
                  Alış {buyChanged && <s>{tlShort(p!.buy_price)}</s>} {tlShort(l.buy_price || p?.buy_price)} / {l.unit}
                </div>
              </div>
              <Select aria-label={`${l.name}: ne yapılsın`} value={l.target} onChange={(e) => set(i, { target: e.target.value })}>
                {!l.target && <option value="">Seçin…</option>}
                <option value="new">Yeni ürün olarak ekle</option>
                <option value="skip">Atla</option>
                {guesses.length > 0 && (
                  <optgroup label="Olası eşleşme">
                    {guesses.map((id) => (
                      <option key={id} value={id}>
                        {byId.get(String(id))?.name} ({byId.get(String(id))?.unit})
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="Tüm ürünler">
                  {products
                    .filter((x) => !guesses.includes(x.id))
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name} ({x.unit})
                      </option>
                    ))}
                </optgroup>
              </Select>
              <Input
                aria-label={`${l.name}: satış fiyatı`}
                inputMode="decimal"
                value={l.sell}
                onChange={(e) => set(i, { sell: e.target.value })}
                placeholder={p?.sell_price ? toInput(p.sell_price) : "Satış ₺"}
                disabled={l.target === "skip"}
              />
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
