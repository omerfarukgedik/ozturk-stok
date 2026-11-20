import { Camera, CameraOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CameraScanner } from "../components/CameraScanner";
import { UnknownBarcode } from "../components/ProductForm";
import { ScanBox, type ScanBoxHandle } from "../components/ScanBox";
import { Badge, Button, Card, cx, Input, Segmented, toast } from "../components/ui";
import { api, ApiError, parseQty, qtyFmt, tlShort, type Product } from "../lib/api";

type Mode = "info" | "in" | "count";
const MODE_KEY = "oz_scan_mode";

export function Scan() {
  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem(MODE_KEY) as Mode) || "info");
  const [camera, setCamera] = useState(() => matchMedia("(pointer: coarse)").matches);
  const [product, setProduct] = useState<Product | null>(null);
  const [qty, setQty] = useState("");
  const [unknown, setUnknown] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const box = useRef<ScanBoxHandle>(null);
  const qtyRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch {}
  }, [mode]);

  function show(p: Product, n = 1) {
    setProduct(p);
    setQty(mode === "in" ? qtyFmt(n) : "");
    if (mode !== "info") setTimeout(() => qtyRef.current?.focus(), 50);
  }

  async function onCode(code: string) {
    try {
      show(await api<Product>(`/api/products/barcode/${encodeURIComponent(code)}`));
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setUnknown(code);
      else toast.err((e as Error).message);
    }
  }

  async function apply() {
    if (!product) return;
    const n = parseQty(qty);
    if (Number.isNaN(n) || (mode === "in" ? n <= 0 : n < 0)) return toast.err("Geçerli bir miktar girin");
    try {
      let updated: Product;
      if (mode === "in") {
        await api("/api/purchases", {
          body: { items: [{ product_id: product.id, qty: n, buy_price: product.buy_price, sell_price: product.sell_price }], note: "Hızlı giriş (telefon)" },
        });
        updated = await api<Product>(`/api/products/${product.id}`);
        setLog((l) => [`+${qtyFmt(n)} ${product.name}`, ...l].slice(0, 8));
      } else {
        updated = await api<Product>(`/api/products/${product.id}/adjust`, { body: { counted: n, note: "Sayım (telefon)" } });
        setLog((l) => [`${product.name}: ${qtyFmt(n)} sayıldı`, ...l].slice(0, 8));
      }
      toast.ok(`${updated.name}: stok ${qtyFmt(updated.stock_qty)}`);
      setProduct(null);
      setQty("");
      box.current?.focus();
    } catch (e) {
      toast.err((e as Error).message);
    }
  }

  const low = product && product.min_stock > 0 && product.stock_qty <= product.min_stock;

  return (
    <div className="mx-auto max-w-md space-y-3">
      <Segmented<Mode>
        value={mode}
        onChange={(m) => {
          setMode(m);
          setProduct(null);
        }}
        options={[
          { value: "info", label: "Stok sor" },
          { value: "in", label: "Mal girişi" },
          { value: "count", label: "Sayım" },
        ]}
      />
      <p className="text-center text-xs text-slate-500">
        {mode === "info" && "Okuttuğunuz ürünün stoğunu ve fiyatını gösterir."}
        {mode === "in" && "Okutun, gelen adedi yazın, stoğa eklenir."}
        {mode === "count" && "Okutun, raftaki adedi yazın; stok buna göre düzeltilir."}
      </p>

      {camera ? (
        <div className="relative">
          <CameraScanner className="aspect-[4/3] w-full" onCode={onCode} paused={!!unknown} />
          <button onClick={() => setCamera(false)} className="absolute top-2 right-2 rounded-full bg-black/50 p-2 text-white" aria-label="Kamerayı kapat">
            <CameraOff size={18} />
          </button>
        </div>
      ) : (
        <Button className="w-full" onClick={() => setCamera(true)}>
          <Camera size={18} /> Kamerayı aç
        </Button>
      )}

      <ScanBox ref={box} size="md" showCamera={false} onProduct={(p, n) => show(p, n)} onUnknown={setUnknown} placeholder="veya barkod / ürün adı yaz" />

      {product && (
        <Card className="p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <a href={`#/urunler/${product.id}`} className="font-semibold hover:underline">
                {product.name}
              </a>
              <div className="text-xs text-slate-500">
                {product.barcode} {product.shelf_location && `· Raf ${product.shelf_location}`}
              </div>
            </div>
            {low && <Badge tone="red">Azaldı</Badge>}
          </div>
          <div className={cx("my-3 rounded-xl p-3 text-center", low ? "bg-red-50 text-red-700" : "bg-slate-50")}>
            <div className="text-xs">Eldeki stok</div>
            <div className="text-3xl font-semibold tabular">
              {qtyFmt(product.stock_qty)} <span className="text-base font-normal">{product.unit}</span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-lg bg-slate-50 px-3 py-2">
              <div className="text-xs text-slate-500">Alış</div>
              <div className="font-medium tabular">{tlShort(product.buy_price)}</div>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2">
              <div className="text-xs text-slate-500">Satış</div>
              <div className="font-medium tabular">{product.sell_price ? tlShort(product.sell_price) : "—"}</div>
            </div>
          </div>
          {mode !== "info" && (
            <div className="mt-3 flex gap-2">
              <Input
                ref={qtyRef}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && apply()}
                inputMode="decimal"
                placeholder={mode === "in" ? "Gelen adet" : "Sayılan adet"}
                className="h-12 text-center text-lg"
              />
              <Button variant="primary" size="lg" onClick={apply}>
                {mode === "in" ? "Stoğa ekle" : "Kaydet"}
              </Button>
            </div>
          )}
        </Card>
      )}

      {log.length > 0 && (
        <div className="space-y-1 text-xs text-slate-500">
          {log.map((l, i) => (
            <div key={i}>{l}</div>
          ))}
        </div>
      )}

      <UnknownBarcode code={unknown} onClose={() => setUnknown(null)} onSaved={(p) => show(p)} />
    </div>
  );
}
