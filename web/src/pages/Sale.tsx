import { Minus, Plus, Printer, ShoppingCart, Trash2, UserRound } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { computeTotals } from "../../../server/money";
import { UnknownBarcode } from "../components/ProductForm";
import { ReceiptPreview } from "../components/Receipt";
import { ScanBox, type ScanBoxHandle } from "../components/ScanBox";
import { Badge, Button, Card, cx, Empty, Input, Modal, Segmented, Select, toast } from "../components/ui";
import { api, parseQty, parseTL, qtyFmt, tl, tlPlain, toInput, useApi, type Account, type Product, type Sale as SaleT, type Settings } from "../lib/api";
import { printReceipt } from "../lib/receipt";

type Line = { key: string; product: Product; qty: number; unit_price: number };
type Pay = "cash" | "card" | "credit";

const CART_KEY = "oz_cart_v1";
const loadCart = (): Line[] => {
  try {
    return JSON.parse(localStorage.getItem(CART_KEY) ?? "[]");
  } catch {
    return [];
  }
};

export function Sale() {
  const [lines, setLines] = useState<Line[]>(loadCart);
  const [flashKey, setFlashKey] = useState<string | null>(null);
  const [discount, setDiscount] = useState("");
  const [pay, setPay] = useState<Pay>("cash");
  const [received, setReceived] = useState("");
  const [customerId, setCustomerId] = useState<string>("");
  const [showCustomer, setShowCustomer] = useState(false);
  const [unknown, setUnknown] = useState<string | null>(null);
  const [done, setDone] = useState<SaleT | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const scan = useRef<ScanBoxHandle>(null);
  const settings = useApi<Settings>("/api/settings", ["settings"]);
  const customers = useApi<Account[]>("/api/customers", ["accounts"]);

  useEffect(() => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(lines));
    } catch {}
  }, [lines]);

  const disc = discount ? parseTL(discount) : 0;
  const totals = useMemo(
    () => computeTotals(lines.map((l) => ({ qty: l.qty, unit_price: l.unit_price, vat_rate: l.product.vat_rate })), Number.isNaN(disc) ? 0 : disc),
    [lines, disc],
  );
  const recv = received ? parseTL(received) : NaN;
  const change = pay === "cash" && !Number.isNaN(recv) ? recv - totals.total : 0;
  const customer = customers.data?.find((c) => String(c.id) === customerId);

  function add(p: Product, qty: number) {
    if (p.sell_price === 0) toast.err(`${p.name}: satış fiyatı girilmemiş, satırdan fiyat yazın`);
    setLines((ls) => {
      const i = ls.findIndex((l) => l.product.id === p.id);
      if (i >= 0) {
        const l = { ...ls[i], qty: ls[i].qty + qty };
        setFlashKey(l.key + l.qty);
        return [l, ...ls.slice(0, i), ...ls.slice(i + 1)];
      }
      const key = `${p.id}-${Date.now()}`;
      setFlashKey(key + qty);
      return [{ key, product: p, qty, unit_price: p.sell_price }, ...ls];
    });
    setErr(null);
  }

  const update = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const remove = (key: string) => setLines((ls) => ls.filter((l) => l.key !== key));

  function reset() {
    setLines([]);
    setDiscount("");
    setReceived("");
    setPay("cash");
    setCustomerId("");
    setShowCustomer(false);
    setErr(null);
    setTimeout(() => scan.current?.focus(), 50);
  }

  async function complete() {
    if (saving) return;
    if (!lines.length) return setErr("Fişte ürün yok");
    if (Number.isNaN(disc)) return setErr("İndirim tutarı geçersiz");
    if (pay === "credit" && !customerId) return setErr("Veresiye için müşteri seçin");
    if (pay === "cash" && !Number.isNaN(recv) && recv < totals.total) return setErr("Alınan tutar toplamdan az");
    setSaving(true);
    try {
      const sale = await api<SaleT>("/api/sales", {
        body: {
          items: lines.map((l) => ({ product_id: l.product.id, qty: l.qty, unit_price: l.unit_price })),
          discount: disc || 0,
          payment_type: pay,
          received: Number.isNaN(recv) ? undefined : recv,
          customer_id: customerId ? Number(customerId) : null,
        },
      });
      setDone(sale);
      if (settings.data?.receipt_auto_print === "1") printReceipt(sale, settings.data);
      setLines([]);
      setDiscount("");
      setReceived("");
      setCustomerId("");
      setShowCustomer(false);
      setPay("cash");
      setErr(null);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "F9") {
        e.preventDefault();
        if (done) {
          setDone(null);
          reset();
        } else complete();
      } else if (e.key === "F2") {
        e.preventDefault();
        scan.current?.focus();
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  const quick = [50, 100, 200, 500, 1000].map((x) => x * 100).filter((x) => x >= totals.total).slice(0, 3);

  return (
    <div className="mx-auto grid max-w-6xl gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-3">
        <ScanBox
          ref={scan}
          autoFocus
          keepFocus
          onProduct={add}
          onUnknown={setUnknown}
          placeholder="Barkod okut, ürün adı yaz (adet için: 12*barkod)"
        />
        <Card className="overflow-hidden @container">
          {lines.length === 0 ? (
            <Empty icon={<ShoppingCart size={40} />} title="Fiş boş">
              Barkod okutun ya da ürün adını yazın. <kbd className="rounded bg-slate-100 px-1">F9</kbd> satışı tamamlar.
            </Empty>
          ) : (
            <div className="divide-y divide-slate-100">
              <div className="hidden grid-cols-[minmax(0,1fr)_132px_104px_100px_36px] gap-3 px-4 py-2 text-xs font-medium text-slate-500 @lg:grid">
                <span>Ürün</span>
                <span className="text-center">Adet</span>
                <span className="text-right">Birim fiyat</span>
                <span className="text-right">Tutar</span>
                <span />
              </div>
              {lines.map((l) => (
                <LineRow key={l.key} line={l} flash={flashKey?.startsWith(l.key) ? flashKey : null} onChange={(p) => update(l.key, p)} onRemove={() => remove(l.key)} />
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="space-y-3 lg:sticky lg:top-0 lg:self-start">
        <Card className="p-4">
          <div className="space-y-1.5 text-sm">
            <Row label={`Kalem (${lines.length})`} value={tl(totals.gross)} />
            <Row label="KDV" value={tl(totals.vat_total)} muted />
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-600">İndirim</span>
              <Input value={discount} onChange={(e) => setDiscount(e.target.value)} inputMode="decimal" placeholder="0,00" className="h-8 w-28 text-right" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline justify-between border-t border-slate-200 pt-3">
            <span className="text-sm font-medium text-slate-600">Toplam</span>
            <span className="text-3xl font-semibold tracking-tight tabular">{tl(totals.total)}</span>
          </div>
        </Card>

        <Card className="space-y-3 p-4">
          <Segmented<Pay>
            value={pay}
            onChange={(v) => {
              setPay(v);
              setErr(null);
            }}
            options={[
              { value: "cash", label: "Nakit" },
              { value: "card", label: "Kart" },
              { value: "credit", label: "Veresiye" },
            ]}
          />
          {(pay === "credit" || showCustomer) && (
            <div className="flex items-center gap-2">
              <UserRound size={18} className="shrink-0 text-slate-400" />
              <Select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                <option value="">{pay === "credit" ? "Müşteri seçin" : "Genel müşteri"}</option>
                {customers.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.balance ? `· borç ${tlPlain(c.balance)}` : ""}
                  </option>
                ))}
              </Select>
            </div>
          )}
          {pay !== "card" && (
            <div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-slate-600">{pay === "credit" ? "Peşin alınan" : "Alınan"}</span>
                <Input
                  value={received}
                  onChange={(e) => setReceived(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && complete()}
                  inputMode="decimal"
                  placeholder={pay === "credit" ? "0,00" : tlPlain(totals.total)}
                  className="h-10 w-36 text-right text-base"
                />
              </div>
              {pay === "cash" && (
                <div className="mt-2 flex flex-wrap justify-end gap-1.5">
                  {quick.map((q) => (
                    <button key={q} onClick={() => setReceived(toInput(q))} className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200">
                      {q / 100} ₺
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {pay === "cash" && change > 0 && <Row label="Para üstü" value={tl(change)} big />}
          {pay === "credit" && customer && (
            <Row label="Hesaba yazılacak" value={tl(totals.total - (Number.isNaN(recv) ? 0 : Math.min(recv, totals.total)))} big />
          )}
          {pay !== "credit" && !showCustomer && (
            <button onClick={() => setShowCustomer(true)} className="text-xs font-medium text-brand-600">
              Müşteri seç
            </button>
          )}
          {err && <p className="text-sm text-red-600">{err}</p>}
          <Button variant="success" size="lg" className="w-full" onClick={complete} disabled={saving || !lines.length}>
            Satışı tamamla <kbd className="text-xs opacity-70">F9</kbd>
          </Button>
          {lines.length > 0 && (
            <button
              onClick={() => confirm("Fiş temizlensin mi?") && reset()}
              className="w-full text-center text-xs font-medium text-slate-500 hover:text-red-600"
            >
              Fişi temizle
            </button>
          )}
        </Card>
      </div>

      <UnknownBarcode code={unknown} onClose={() => {
          setUnknown(null);
          scan.current?.focus();
        }}
        onSaved={(p) => add(p, 1)}
      />

      <Modal
        open={!!done}
        onClose={() => {
          setDone(null);
          reset();
        }}
        title={done ? `Fiş ${done.no} kesildi` : ""}
        footer={
          <>
            <Button onClick={() => done && settings.data && printReceipt(done, settings.data)}>
              <Printer size={16} /> Yazdır
            </Button>
            <Button
              variant="primary"
              autoFocus
              onClick={() => {
                setDone(null);
                reset();
              }}
            >
              Yeni satış <kbd className="text-xs opacity-70">F9</kbd>
            </Button>
          </>
        }
      >
        {done && (
          <div className="space-y-4">
            {done.change_amount > 0 && (
              <div className="rounded-xl bg-emerald-50 p-4 text-center">
                <div className="text-sm text-emerald-700">Para üstü</div>
                <div className="text-3xl font-semibold text-emerald-700 tabular">{tl(done.change_amount)}</div>
              </div>
            )}
            {done.payment_type === "credit" && (
              <div className="rounded-xl bg-amber-50 p-4 text-center text-amber-800">
                <div className="text-sm">{done.customer_name} hesabına yazıldı</div>
                <div className="text-2xl font-semibold tabular">{tl(done.total - done.paid)}</div>
              </div>
            )}
            {settings.data && <ReceiptPreview sale={done} settings={settings.data} />}
          </div>
        )}
      </Modal>
    </div>
  );
}

function Row({ label, value, muted, big }: { label: string; value: string; muted?: boolean; big?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className={cx(muted ? "text-slate-400" : "text-slate-600", big && "font-medium")}>{label}</span>
      <span className={cx("tabular", muted && "text-slate-400", big && "text-xl font-semibold")}>{value}</span>
    </div>
  );
}

function LineRow({ line, flash, onChange, onRemove }: { line: Line; flash: string | null; onChange: (p: Partial<Line>) => void; onRemove: () => void }) {
  const [price, setPrice] = useState(toInput(line.unit_price));
  const [qty, setQty] = useState(qtyFmt(line.qty));
  useEffect(() => setQty(qtyFmt(line.qty)), [line.qty]);
  useEffect(() => setPrice(toInput(line.unit_price)), [line.unit_price]);
  const low = line.product.stock_qty < line.qty;
  const commitPrice = () => {
    const v = parseTL(price);
    if (Number.isNaN(v) || v < 0) setPrice(toInput(line.unit_price));
    else onChange({ unit_price: v });
  };
  const commitQty = () => {
    const v = parseQty(qty);
    if (Number.isNaN(v) || v <= 0) setQty(qtyFmt(line.qty));
    else onChange({ qty: v });
  };
  return (
    <div
      key={flash ?? undefined}
      className={cx("flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 @lg:grid @lg:grid-cols-[minmax(0,1fr)_132px_104px_100px_36px]", flash && "flash")}
    >
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{line.product.name}</div>
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span className="truncate">{line.product.barcode ?? "barkodsuz"}</span>
          {low && <Badge tone="amber">stok {qtyFmt(line.product.stock_qty)}</Badge>}
          {line.unit_price === 0 && <Badge tone="red">fiyat yok</Badge>}
        </div>
      </div>
      <div className="text-sm font-semibold tabular @lg:hidden">{tl(Math.round(line.qty * line.unit_price))}</div>
      <div className="h-0 basis-full @lg:hidden" />
      <div className="flex items-center gap-1 @lg:justify-center">
        <button className="flex h-8 w-8 items-center justify-center rounded-lg ring-1 ring-slate-300 hover:bg-slate-50" onClick={() => line.qty > 1 && onChange({ qty: line.qty - 1 })} aria-label="Azalt">
          <Minus size={14} />
        </button>
        <input
          value={qty}
          onChange={(e) => setQty(e.target.value)}
          onBlur={commitQty}
          onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
          inputMode="decimal"
          className="h-8 w-12 rounded-lg text-center text-sm ring-1 ring-slate-300 outline-none focus:ring-2 focus:ring-brand-600 tabular"
          aria-label="Adet"
        />
        <button className="flex h-8 w-8 items-center justify-center rounded-lg ring-1 ring-slate-300 hover:bg-slate-50" onClick={() => onChange({ qty: line.qty + 1 })} aria-label="Artır">
          <Plus size={14} />
        </button>
      </div>
      <input
        value={price}
        onChange={(e) => setPrice(e.target.value)}
        onBlur={commitPrice}
        onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
        inputMode="decimal"
        className="h-8 w-24 rounded-lg px-2 text-right text-sm ring-1 ring-slate-300 outline-none focus:ring-2 focus:ring-brand-600 tabular @lg:w-full"
        aria-label="Birim fiyat"
      />
      <div className="hidden text-right text-sm font-semibold tabular @lg:block">{tl(Math.round(line.qty * line.unit_price))}</div>
      <button onClick={onRemove} className="ml-auto flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 @lg:ml-0" aria-label="Satırı sil">
        <Trash2 size={16} />
      </button>
    </div>
  );
}
