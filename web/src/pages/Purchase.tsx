import { Trash2, Truck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { UnknownBarcode } from "../components/ProductForm";
import { ScanBox, type ScanBoxHandle } from "../components/ScanBox";
import { Button, Card, Empty, Field, Input, Modal, PageHeader, Select, toast } from "../components/ui";
import { api, parseQty, parseTL, qtyFmt, tl, tlPlain, toInput, useApi, type Account, type Product } from "../lib/api";

// @2xl:col-start-2 @2xl:col-start-3 @2xl:col-start-4 (used dynamically below)
type Line = { key: string; product: Product; qty: string; buy: string; sell: string };
const KEY = "oz_purchase_v1";

export function Purchase() {
  const [lines, setLines] = useState<Line[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? "[]");
    } catch {
      return [];
    }
  });
  const [supplierId, setSupplierId] = useState("");
  const [paid, setPaid] = useState("");
  const [note, setNote] = useState("");
  const [unknown, setUnknown] = useState<string | null>(null);
  const [newSup, setNewSup] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const scan = useRef<ScanBoxHandle>(null);
  const suppliers = useApi<Account[]>("/api/suppliers", ["accounts"]);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(lines));
    } catch {}
  }, [lines]);

  function add(p: Product, qty: number) {
    setLines((ls) => {
      const i = ls.findIndex((l) => l.product.id === p.id);
      if (i >= 0) {
        const cur = parseQty(ls[i].qty) || 0;
        const l = { ...ls[i], qty: qtyFmt(cur + qty) };
        return [l, ...ls.slice(0, i), ...ls.slice(i + 1)];
      }
      return [{ key: `${p.id}-${Date.now()}`, product: p, qty: qtyFmt(qty), buy: toInput(p.buy_price), sell: toInput(p.sell_price) }, ...ls];
    });
  }
  const upd = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const parsed = lines.map((l) => ({ ...l, q: parseQty(l.qty), b: parseTL(l.buy || "0"), s: l.sell ? parseTL(l.sell) : 0 }));
  const total = parsed.reduce((s, l) => s + (Number.isNaN(l.q) || Number.isNaN(l.b) ? 0 : Math.round(l.q * l.b)), 0);
  const paidK = paid ? parseTL(paid) : 0;

  async function save() {
    if (!lines.length) return setErr("Listede ürün yok");
    const bad = parsed.find((l) => Number.isNaN(l.q) || l.q <= 0 || Number.isNaN(l.b) || Number.isNaN(l.s));
    if (bad) return setErr(`${bad.product.name}: adet veya fiyat geçersiz`);
    if (Number.isNaN(paidK)) return setErr("Ödenen tutar geçersiz");
    setSaving(true);
    try {
      await api("/api/purchases", {
        body: {
          supplier_id: supplierId ? Number(supplierId) : null,
          items: parsed.map((l) => ({ product_id: l.product.id, qty: l.q, buy_price: l.b, sell_price: l.s })),
          paid: paidK,
          note,
        },
      });
      toast.ok(`Mal girişi kaydedildi: ${lines.length} kalem, ${tl(total)}`);
      setLines([]);
      setPaid("");
      setNote("");
      setErr(null);
      scan.current?.focus();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Mal girişi" sub="Gelen malı okutun; adet, alış ve satış fiyatını girin. Stok ve fiyatlar güncellenir." />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-3">
          <ScanBox ref={scan} autoFocus onProduct={add} onUnknown={setUnknown} placeholder="Gelen ürünü okut veya adını yaz" />
          <Card className="overflow-hidden @container">
            {lines.length === 0 ? (
              <Empty icon={<Truck size={40} />} title="Liste boş">
                Tanınmayan barkod okutursanız yeni ürün olarak eklemenizi isteriz.
              </Empty>
            ) : (
              <div className="divide-y divide-slate-100">
                <div className="hidden grid-cols-[minmax(0,1fr)_80px_96px_96px_100px_36px] gap-3 px-4 py-2 text-xs font-medium text-slate-500 @2xl:grid">
                  <span>Ürün</span>
                  <span className="text-right">Adet</span>
                  <span className="text-right">Alış</span>
                  <span className="text-right">Satış</span>
                  <span className="text-right">Tutar</span>
                  <span />
                </div>
                {parsed.map((l) => {
                  const margin = l.b > 0 && l.s > 0 ? Math.round(((l.s - l.b) / l.b) * 100) : null;
                  return (
                    <div
                      key={l.key}
                      className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_36px] items-center gap-x-2 gap-y-1.5 px-4 py-2.5 @2xl:grid-cols-[minmax(0,1fr)_80px_96px_96px_100px_36px] @2xl:gap-x-3"
                    >
                      <div className="col-span-2 min-w-0 @2xl:col-span-1">
                        <div className="truncate text-sm font-medium">{l.product.name}</div>
                        <div className="text-xs text-slate-500">
                          Eldeki: {qtyFmt(l.product.stock_qty)} {l.product.unit}
                          {margin !== null && <span className={margin < 0 ? "text-red-600" : ""}> · kâr %{margin}</span>}
                        </div>
                      </div>
                      <div className="col-span-2 col-start-3 row-start-1 self-start text-right text-sm font-semibold whitespace-nowrap tabular @2xl:col-span-1 @2xl:col-start-5 @2xl:self-center">
                        {Number.isNaN(l.q) || Number.isNaN(l.b) ? "-" : tl(Math.round(l.q * l.b))}
                      </div>
                      {(
                        [
                          ["qty", "Adet", l.qty, 2],
                          ["buy", "Alış", l.buy, 3],
                          ["sell", "Satış", l.sell, 4],
                        ] as const
                      ).map(([k, label, v, col]) => (
                        <label key={k} className={`row-start-2 @2xl:row-start-1 @2xl:col-start-${col}`}>
                          <span className="block text-[10px] text-slate-500 @2xl:hidden">{label}</span>
                          <Input className="h-8 text-right" inputMode="decimal" aria-label={label} placeholder={label.toLocaleLowerCase("tr")} value={v} onChange={(e) => upd(l.key, { [k]: e.target.value })} />
                        </label>
                      ))}
                      <button
                        onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                        className="col-start-4 row-start-2 flex h-8 w-8 items-center justify-center self-end justify-self-end rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 @2xl:col-start-6 @2xl:row-start-1 @2xl:self-center"
                        aria-label="Satırı sil"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>

        <Card className="space-y-3 self-start p-4 lg:sticky lg:top-0">
          <Field label="Tedarikçi">
            <div className="flex gap-2">
              <Select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                <option value="">Belirtilmedi (peşin)</option>
                {suppliers.data?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.balance ? ` · borç ${tlPlain(s.balance)}` : ""}
                  </option>
                ))}
              </Select>
              <Button onClick={() => setNewSup(true)} aria-label="Yeni tedarikçi">
                +
              </Button>
            </div>
          </Field>
          <div className="flex items-baseline justify-between border-t border-slate-200 pt-3">
            <span className="text-sm text-slate-600">Toplam</span>
            <span className="text-2xl font-semibold tabular">{tl(total)}</span>
          </div>
          {supplierId && (
            <>
              <Field label="Şimdi ödenen (₺)">
                <Input value={paid} onChange={(e) => setPaid(e.target.value)} inputMode="decimal" placeholder="0,00" />
              </Field>
              {!Number.isNaN(paidK) && total - paidK > 0 && (
                <p className="text-sm text-amber-700">
                  Tedarikçiye borç olarak yazılacak: <b className="tabular">{tl(total - paidK)}</b>
                </p>
              )}
            </>
          )}
          <Field label="Not">
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Fatura no, açıklama" />
          </Field>
          {err && <p className="text-sm text-red-600">{err}</p>}
          <Button variant="primary" size="lg" className="w-full" onClick={save} disabled={saving || !lines.length}>
            Stoğa ekle
          </Button>
        </Card>
      </div>

      <UnknownBarcode code={unknown} onClose={() => setUnknown(null)} onSaved={(p) => add(p, 1)} />
      <NewAccount
        kind="suppliers"
        open={newSup}
        onClose={() => setNewSup(false)}
        onSaved={(a) => {
          setSupplierId(String(a.id));
          suppliers.reload();
        }}
      />
    </div>
  );
}

export function NewAccount({
  kind,
  open,
  onClose,
  onSaved,
}: {
  kind: "customers" | "suppliers";
  open: boolean;
  onClose: () => void;
  onSaved: (a: Account) => void;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [opening, setOpening] = useState("");
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setName("");
      setPhone("");
      setOpening("");
      setErr(null);
    }
  }, [open]);
  async function save() {
    if (!name.trim()) return setErr("İsim yazın");
    const ob = opening ? parseTL(opening) : 0;
    if (Number.isNaN(ob)) return setErr("Açılış bakiyesi geçersiz");
    try {
      const a = await api<Account>(`/api/${kind}`, { body: { name, phone, opening_balance: ob } });
      onSaved(a);
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    }
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={kind === "customers" ? "Yeni müşteri" : "Yeni tedarikçi"}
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
        <Field label="İsim">
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === "customers" ? "Erkan Abi" : "Akçalı"} onKeyDown={(e) => e.key === "Enter" && save()} />
        </Field>
        <Field label="Telefon">
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="0532 000 00 00" />
        </Field>
        <Field label={kind === "customers" ? "Şu anki borcu (₺)" : "Ona olan borcumuz (₺)"} hint="Defterde kalan eski borç varsa">
          <Input value={opening} onChange={(e) => setOpening(e.target.value)} inputMode="decimal" placeholder="0,00" />
        </Field>
        {err && <p className="text-sm text-red-600">{err}</p>}
      </div>
    </Modal>
  );
}
