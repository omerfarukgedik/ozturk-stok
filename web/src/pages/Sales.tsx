import { ArrowLeft, Printer, ReceiptText, Undo2, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { ReceiptPreview } from "../components/Receipt";
import { Badge, Button, Card, Empty, Input, Modal, PageHeader, toast } from "../components/ui";
import { api, dt, PAY_LABEL, qtyFmt, tl, useApi, type Sale, type Settings } from "../lib/api";
import { printReceipt } from "../lib/receipt";
import { go } from "../lib/router";

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function Sales({ param }: { param: string[] }) {
  if (param[0] === "no" && param[1]) return <SaleByNo no={param[1]} />;
  if (param[0]) return <SaleDetail id={Number(param[0])} />;
  return <SalesList />;
}

function SalesList() {
  const [date, setDate] = useState(todayStr());
  const [find, setFind] = useState("");
  const { data } = useApi<Sale[]>(`/api/sales?date=${date}`, ["sales"]);
  const ok = (data ?? []).filter((s) => s.status === "ok");
  const sum = (t?: string) => ok.filter((s) => !t || s.payment_type === t).reduce((a, s) => a + s.total, 0);

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Fişler" sub={`${ok.length} fiş · ${tl(sum())} (nakit ${tl(sum("cash"))}, kart ${tl(sum("card"))}, veresiye ${tl(sum("credit"))})`}>
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-40" />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const n = find.replace(/^FIS/i, "").trim();
            if (n) go(`fisler/no/${n}`);
          }}
        >
          <Input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Fiş no / fiş barkodu" className="w-44" />
        </form>
      </PageHeader>
      <Card className="overflow-hidden">
        {!data?.length ? (
          <Empty icon={<ReceiptText size={40} />} title="Bu tarihte fiş yok" />
        ) : (
          <div className="divide-y divide-slate-100">
            {data.map((s) => (
              <a key={s.id} href={`#/fisler/${s.id}`} className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-slate-50">
                <div className="min-w-0">
                  <div className="font-medium">
                    <span className="text-slate-400 tabular">#{s.no}</span> {s.customer_name ?? "Genel müşteri"}
                  </div>
                  <div className="text-xs text-slate-500">
                    {dt(s.created_at)} · {s.item_count} kalem
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className={"font-semibold tabular " + (s.status === "void" ? "text-slate-400 line-through" : "")}>{tl(s.total)}</span>
                  {s.status === "void" ? <Badge tone="red">İptal</Badge> : <Badge tone={s.payment_type === "credit" ? "amber" : "green"}>{PAY_LABEL[s.payment_type]}</Badge>}
                </div>
              </a>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function SaleByNo({ no }: { no: string }) {
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api<Sale>(`/api/sales/no/${encodeURIComponent(no)}`)
      .then((s) => go(`fisler/${s.id}`))
      .catch((e) => setErr((e as Error).message));
  }, [no]);
  return err ? <Empty title={err} /> : null;
}

function SaleDetail({ id }: { id: number }) {
  const { data: sale, error } = useApi<Sale>(`/api/sales/${id}`, ["sales"]);
  const settings = useApi<Settings>("/api/settings", ["settings"]);
  const [ret, setRet] = useState(false);
  if (error) return <Empty title={error} />;
  if (!sale || !settings.data) return null;
  const returnable = sale.items.some((i) => i.qty - i.returned_qty > 0);

  async function voidSale() {
    if (!confirm(`Fiş ${sale!.no} iptal edilsin mi? Ürünler stoğa geri girer.`)) return;
    try {
      await api(`/api/sales/${id}/void`, { method: "POST" });
      toast.ok("Fiş iptal edildi");
    } catch (e) {
      toast.err((e as Error).message);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <button onClick={() => go("fisler")} className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft size={16} /> Fişler
      </button>
      <PageHeader title={`Fiş ${sale.no}`} sub={`${dt(sale.created_at)} · ${sale.customer_name ?? "Genel müşteri"} · ${PAY_LABEL[sale.payment_type]}`}>
        <Button onClick={() => printReceipt(sale, settings.data!)}>
          <Printer size={16} /> Yazdır
        </Button>
        {sale.status === "ok" && returnable && (
          <Button onClick={() => setRet(true)}>
            <Undo2 size={16} /> İade al
          </Button>
        )}
        {sale.status === "ok" && !sale.items.some((i) => i.returned_qty > 0) && (
          <Button variant="ghost" onClick={voidSale} className="text-red-600">
            <XCircle size={16} /> İptal et
          </Button>
        )}
      </PageHeader>
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
        <Card className="p-4">
          <div className="divide-y divide-slate-100 text-sm">
            {sale.items.map((i) => (
              <div key={i.id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <a href={`#/urunler/${i.product_id}`} className="font-medium hover:underline">
                    {i.name}
                  </a>
                  <div className="text-xs text-slate-500">
                    {qtyFmt(i.qty)} × {tl(i.unit_price)} · KDV %{i.vat_rate}
                    {i.returned_qty > 0 && <span className="ml-2 text-amber-700">{qtyFmt(i.returned_qty)} iade</span>}
                  </div>
                </div>
                <span className="font-medium tabular">{tl(i.line_total)}</span>
              </div>
            ))}
          </div>
          <div className="mt-3 space-y-1 border-t border-slate-200 pt-3 text-sm">
            {sale.discount > 0 && (
              <div className="flex justify-between">
                <span>İndirim</span>
                <span className="tabular">-{tl(sale.discount)}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-semibold">
              <span>Toplam</span>
              <span className="tabular">{tl(sale.total)}</span>
            </div>
            {sale.payment_type === "credit" && (
              <div className="flex justify-between text-amber-700">
                <span>Hesaba yazılan</span>
                <span className="tabular">{tl(sale.total - sale.paid)}</span>
              </div>
            )}
          </div>
        </Card>
        <div className="hidden md:block">
          <ReceiptPreview sale={sale} settings={settings.data} />
        </div>
      </div>
      <ReturnModal open={ret} onClose={() => setRet(false)} sale={sale} />
    </div>
  );
}

function ReturnModal({ open, onClose, sale }: { open: boolean; onClose: () => void; sale: Sale }) {
  const [qty, setQty] = useState<Record<number, string>>({});
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setQty({});
      setErr(null);
    }
  }, [open]);
  async function save() {
    const items = Object.entries(qty)
      .map(([id, v]) => ({ sale_item_id: Number(id), qty: Number(v.replace(",", ".")) }))
      .filter((i) => i.qty > 0);
    if (!items.length) return setErr("İade edilecek adet girin");
    try {
      const r = await api<{ refund: number }>(`/api/sales/${sale.id}/return`, { body: { items } });
      toast.ok(sale.payment_type === "credit" && sale.customer_id ? `İade alındı, ${tl(r.refund)} borçtan düşüldü` : `İade alındı. Müşteriye ödenecek: ${tl(r.refund)}`);
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    }
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Fiş ${sale.no} iade`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Vazgeç
          </Button>
          <Button variant="primary" onClick={save}>
            İadeyi kaydet
          </Button>
        </>
      }
    >
      <div className="space-y-2">
        {sale.items.map((i) => {
          const left = i.qty - i.returned_qty;
          return (
            <div key={i.id} className="flex items-center justify-between gap-3">
              <div className="min-w-0 text-sm">
                <div className="truncate font-medium">{i.name}</div>
                <div className="text-xs text-slate-500">İade edilebilir: {qtyFmt(left)}</div>
              </div>
              <Input
                disabled={left <= 0}
                value={qty[i.id] ?? ""}
                onChange={(e) => setQty((q) => ({ ...q, [i.id]: e.target.value }))}
                placeholder="0"
                inputMode="decimal"
                className="w-20 text-right"
              />
            </div>
          );
        })}
        {err && <p className="text-sm text-red-600">{err}</p>}
      </div>
    </Modal>
  );
}
