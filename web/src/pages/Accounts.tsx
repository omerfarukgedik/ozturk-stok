import { ArrowLeft, Phone, Plus, Users } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, Empty, Field, Input, Modal, PageHeader, Segmented, toast } from "../components/ui";
import { api, dateOnly, PAY_LABEL, parseTL, tl, useApi, type Account } from "../lib/api";
import { go } from "../lib/router";
import { NewAccount } from "./Purchase";

type Kind = "customers" | "suppliers";

export function Accounts({ param }: { param: string[] }) {
  const kind: Kind = param[0] === "tedarikci" ? "suppliers" : "customers";
  if (param[1]) return <Statement kind={kind} id={Number(param[1])} />;
  return <AccountList kind={kind} />;
}

const seg = (k: Kind) => (k === "suppliers" ? "tedarikci" : "musteri");

function AccountList({ kind }: { kind: Kind }) {
  const { data } = useApi<Account[]>(`/api/${kind}`, ["accounts"]);
  const [add, setAdd] = useState(false);
  const [q, setQ] = useState("");
  const rows = (data ?? []).filter((a) => a.name.toLocaleLowerCase("tr").includes(q.toLocaleLowerCase("tr")));
  const total = rows.reduce((s, a) => s + Math.max(a.balance, 0), 0);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Cari hesaplar">
        <Button variant="primary" onClick={() => setAdd(true)}>
          <Plus size={16} /> {kind === "customers" ? "Yeni müşteri" : "Yeni tedarikçi"}
        </Button>
      </PageHeader>
      <Segmented
        className="mb-3 max-w-sm"
        value={kind}
        onChange={(k) => go(`cari/${seg(k)}`)}
        options={[
          { value: "customers", label: "Müşteriler (veresiye)" },
          { value: "suppliers", label: "Tedarikçiler" },
        ]}
      />
      <div className="mb-3 flex items-center justify-between gap-3">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="İsim ara" className="max-w-xs" />
        <span className="text-sm text-slate-600">
          {kind === "customers" ? "Toplam alacak" : "Toplam borcumuz"}: <b className="tabular">{tl(total)}</b>
        </span>
      </div>
      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <Empty icon={<Users size={40} />} title={kind === "customers" ? "Müşteri yok" : "Tedarikçi yok"}>
            {kind === "customers" ? "Veresiye satış yapacağınız müşterileri ekleyin." : "Mal aldığınız toptancıları ekleyin."}
          </Empty>
        ) : (
          <div className="divide-y divide-slate-100">
            {rows.map((a) => (
              <a key={a.id} href={`#/cari/${seg(kind)}/${a.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50">
                <div className="min-w-0">
                  <div className="truncate font-medium">{a.name}</div>
                  {a.phone && <div className="text-xs text-slate-500">{a.phone}</div>}
                </div>
                {a.balance > 0 ? (
                  <span className="font-semibold text-amber-700 tabular">{tl(a.balance)}</span>
                ) : a.balance < 0 ? (
                  <span className="text-sm text-emerald-700 tabular">{tl(-a.balance)} fazla</span>
                ) : (
                  <Badge tone="green">Borç yok</Badge>
                )}
              </a>
            ))}
          </div>
        )}
      </Card>
      <NewAccount kind={kind} open={add} onClose={() => setAdd(false)} onSaved={(a) => toast.ok(`${a.name} eklendi`)} />
    </div>
  );
}

type Row = { kind: "sale" | "purchase" | "payment"; id: number; ref?: number; created_at: string; amount: number; total?: number; paid?: number; method?: string; note?: string };

function Statement({ kind, id }: { kind: Kind; id: number }) {
  const { data } = useApi<{ account: Account; rows: Row[] }>(`/api/${kind}/${id}/statement`, ["accounts", "sales", "purchases"]);
  const [pay, setPay] = useState(false);
  if (!data) return null;
  const a = data.account;
  const owe = kind === "customers" ? "Borcu" : "Borcumuz";
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <button onClick={() => go(`cari/${seg(kind)}`)} className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft size={16} /> Cari hesaplar
      </button>
      <PageHeader
        title={a.name}
        sub={
          a.phone ? (
            <a href={`tel:${a.phone}`} className="inline-flex items-center gap-1">
              <Phone size={13} /> {a.phone}
            </a>
          ) : undefined
        }
      >
        <Button variant="primary" onClick={() => setPay(true)}>
          {kind === "customers" ? "Tahsilat gir" : "Ödeme gir"}
        </Button>
      </PageHeader>
      <Card className={"p-5 " + (a.balance > 0 ? "bg-amber-50 ring-amber-200" : "")}>
        <div className="text-sm text-slate-600">{owe}</div>
        <div className={"text-3xl font-semibold tabular " + (a.balance > 0 ? "text-amber-800" : "")}>{tl(Math.max(a.balance, 0))}</div>
        {a.opening_balance !== 0 && <div className="mt-1 text-xs text-slate-500">Açılış bakiyesi {tl(a.opening_balance)} dahil</div>}
      </Card>
      <Card className="overflow-hidden">
        {data.rows.length === 0 ? (
          <Empty title="Hareket yok" />
        ) : (
          <div className="divide-y divide-slate-100 text-sm">
            {data.rows.map((r) => (
              <div key={`${r.kind}-${r.id}`} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  {r.kind === "payment" ? (
                    <div className="font-medium">
                      {r.method === "return" ? "İade" : kind === "customers" ? "Tahsilat" : "Ödeme"} · {PAY_LABEL[r.method ?? "cash"] ?? r.method}
                    </div>
                  ) : r.kind === "sale" ? (
                    <a href={`#/fisler/${r.id}`} className="font-medium text-brand-700 hover:underline">
                      Fiş {r.ref} · {tl(r.total)}
                    </a>
                  ) : (
                    <div className="font-medium">
                      Alış {r.ref} · {tl(r.total)}
                    </div>
                  )}
                  <div className="text-xs text-slate-500">
                    {dateOnly(r.created_at)}
                    {r.note ? ` · ${r.note}` : ""}
                    {r.kind !== "payment" && r.paid ? ` · ${tl(r.paid)} peşin` : ""}
                  </div>
                </div>
                <span className={"font-medium tabular " + (r.amount < 0 ? "text-emerald-700" : "")}>
                  {r.amount > 0 ? "+" : ""}
                  {tl(r.amount)}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
      <PaymentModal kind={kind} account={a} open={pay} onClose={() => setPay(false)} />
    </div>
  );
}

function PaymentModal({ kind, account, open, onClose }: { kind: Kind; account: Account; open: boolean; onClose: () => void }) {
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"cash" | "card" | "transfer">("cash");
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    const k = parseTL(amount);
    if (Number.isNaN(k) || k <= 0) return setErr("Tutar girin");
    try {
      await api(`/api/${kind}/${account.id}/payments`, { body: { amount: k, method, note } });
      toast.ok("Kaydedildi");
      setAmount("");
      setNote("");
      setErr(null);
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    }
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={kind === "customers" ? `${account.name} · tahsilat` : `${account.name} · ödeme`}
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
        <Field label="Tutar (₺)" hint={account.balance > 0 ? `Kalan borç ${tl(account.balance)}` : undefined}>
          <Input autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0,00" onKeyDown={(e) => e.key === "Enter" && save()} />
        </Field>
        <Segmented
          value={method}
          onChange={setMethod}
          options={[
            { value: "cash", label: "Nakit" },
            { value: "card", label: "Kart" },
            { value: "transfer", label: "Havale" },
          ]}
        />
        <Field label="Not">
          <Input value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {err && <p className="text-sm text-red-600">{err}</p>}
      </div>
    </Modal>
  );
}
