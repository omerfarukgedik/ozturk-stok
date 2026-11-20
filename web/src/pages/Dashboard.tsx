import { AlertTriangle, ShoppingCart, Truck } from "lucide-react";
import { Badge, Button, Card, Empty } from "../components/ui";
import { dt, PAY_LABEL, qtyFmt, tl, tlShort, useApi } from "../lib/api";
import { go } from "../lib/router";

type Dash = {
  today: { total: number; count: number; by_type: Record<string, number> };
  critical: { id: number; name: string; stock_qty: number; min_stock: number; unit: string }[];
  critical_count: number;
  receivable: number;
  payable: number;
  product_count: number;
  recent: { id: number; no: number; created_at: string; total: number; paid: number; payment_type: string; status: string; customer_name: string | null }[];
  last7: { day: string; total: number }[];
  last_backup_at: string | null;
};

function Metric({ label, value, sub, tone, onClick }: { label: string; value: string; sub?: string; tone?: "red" | "amber"; onClick?: () => void }) {
  return (
    <button onClick={onClick} className="rounded-xl bg-white p-4 text-left ring-1 ring-slate-200 transition hover:ring-slate-300">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className={"mt-1 text-2xl font-semibold tracking-tight tabular " + (tone === "red" ? "text-red-600" : tone === "amber" ? "text-amber-600" : "")}>{value}</div>
      {sub && <div className="mt-0.5 truncate text-xs text-slate-500">{sub}</div>}
    </button>
  );
}

export function Dashboard() {
  const { data } = useApi<Dash>("/api/dashboard", ["sales", "products", "accounts", "purchases"]);
  if (!data) return null;
  const t = data.today;
  const days = buildDays(data.last7);
  const max = Math.max(...days.map((d) => d.total), 1);
  const backupOld = !data.last_backup_at || Date.now() - new Date(data.last_backup_at).getTime() > 1000 * 60 * 60 * 36;

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight">Özet</h1>
        <div className="flex gap-2">
          <Button onClick={() => go("mal-girisi")}>
            <Truck size={16} /> Mal girişi
          </Button>
          <Button variant="primary" onClick={() => go("satis")}>
            <ShoppingCart size={16} /> Yeni satış
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric
          label="Bugünkü satış"
          value={tlShort(t.total)}
          sub={`${t.count} fiş${t.by_type.card ? ` · kart ${tlShort(t.by_type.card)}` : ""}${t.by_type.credit ? ` · veresiye ${tlShort(t.by_type.credit)}` : ""}`}
          onClick={() => go("fisler")}
        />
        <Metric label="Azalan ürün" value={String(data.critical_count)} sub={`${data.product_count} ürün kayıtlı`} tone={data.critical_count ? "red" : undefined} onClick={() => go("urunler?f=critical")} />
        <Metric label="Müşteri alacağı" value={tlShort(data.receivable)} sub="Veresiye toplamı" tone={data.receivable ? "amber" : undefined} onClick={() => go("cari")} />
        <Metric label="Tedarikçi borcu" value={tlShort(data.payable)} sub="Ödenecek" onClick={() => go("cari/tedarikci")} />
      </div>

      {backupOld && (
        <div className="flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-amber-200">
          <AlertTriangle size={16} /> Son 1 günde yedek alınmamış.
          <a href="#/ayarlar" className="font-medium underline">
            Ayarlar'dan yedek alın
          </a>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Azalan ürünler</h2>
            <a href="#/urunler?f=critical" className="text-xs font-medium text-brand-600">
              Tümü
            </a>
          </div>
          {data.critical.length === 0 ? (
            <Empty title="Uyarı yok">Stoğu uyarı sınırının altına düşen ürün olunca burada görünür.</Empty>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.critical.map((p) => (
                <a key={p.id} href={`#/urunler/${p.id}`} className="flex items-center justify-between gap-3 py-2 text-sm hover:bg-slate-50">
                  <span className="truncate">{p.name}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="text-xs text-slate-500 tabular">
                      {qtyFmt(p.stock_qty)} / {qtyFmt(p.min_stock)} {p.unit}
                    </span>
                    <Badge tone={p.stock_qty <= 0 ? "red" : "amber"}>{p.stock_qty <= 0 ? "Bitti" : "Az"}</Badge>
                  </span>
                </a>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Son fişler</h2>
            <a href="#/fisler" className="text-xs font-medium text-brand-600">
              Tümü
            </a>
          </div>
          {data.recent.length === 0 ? (
            <Empty title="Henüz satış yok">İlk satışı Hızlı satış ekranından yapın.</Empty>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recent.map((s) => (
                <a key={s.id} href={`#/fisler/${s.id}`} className="flex items-center justify-between gap-3 py-2 text-sm hover:bg-slate-50">
                  <span className="min-w-0 truncate">
                    <span className="text-slate-400 tabular">#{s.no}</span> {s.customer_name ?? "Genel müşteri"}
                    <span className="ml-2 text-xs text-slate-400">{dt(s.created_at)}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="font-medium tabular">{tl(s.total)}</span>
                    {s.status === "void" ? (
                      <Badge tone="red">İptal</Badge>
                    ) : s.payment_type === "credit" && s.total > s.paid ? (
                      <Badge tone="amber">Veresiye</Badge>
                    ) : (
                      <Badge tone="green">{PAY_LABEL[s.payment_type]}</Badge>
                    )}
                  </span>
                </a>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card className="p-4">
        <h2 className="mb-3 font-semibold">Son 7 gün satış</h2>
        <div className="flex h-36 items-end gap-2">
          {days.map((d) => (
            <div key={d.day} className="flex flex-1 flex-col items-center gap-1">
              <span className="text-[10px] text-slate-500 tabular">{d.total ? tlShort(d.total).replace(" ₺", "") : ""}</span>
              <div className="w-full rounded-t-md bg-brand-600/85" style={{ height: `${Math.max((d.total / max) * 100, d.total ? 4 : 1)}px` }} />
              <span className="text-[11px] text-slate-500">{d.label}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function buildDays(rows: { day: string; total: number }[]) {
  const out: { day: string; label: string; total: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    out.push({ day: key, label: d.toLocaleDateString("tr-TR", { weekday: "short" }), total: rows.find((r) => r.day === key)?.total ?? 0 });
  }
  return out;
}
