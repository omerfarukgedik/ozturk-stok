import QRCode from "qrcode";
import { Download, HardDriveDownload, LogOut } from "lucide-react";
import { useEffect, useState } from "react";
import { GedikLabsMark } from "../components/Layout";
import { Button, Card, Field, Input, toast } from "../components/ui";
import { api, closeLive, useApi, type Settings } from "../lib/api";

export function SettingsPage({ onShopChange }: { onShopChange: () => void }) {
  const s = useApi<Settings>("/api/settings", ["settings"]);
  const [f, setF] = useState<Settings | null>(null);
  useEffect(() => {
    if (s.data && !f) setF(s.data);
  }, [s.data, f]);

  async function save() {
    if (!f) return;
    try {
      const r = await api<Settings>("/api/settings", { method: "PUT", body: f });
      setF(r);
      toast.ok("Ayarlar kaydedildi");
      onShopChange();
    } catch (e) {
      toast.err((e as Error).message);
    }
  }

  const set = (k: keyof Settings) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => (x ? { ...x, [k]: e.target.value } : x));

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-xl font-semibold tracking-tight">Ayarlar</h1>

      <Card className="space-y-3 p-4">
        <h2 className="font-semibold">Dükkan ve fiş bilgileri</h2>
        {f && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Dükkan adı (fiş başlığı)" className="sm:col-span-2">
              <Input value={f.shop_name} onChange={set("shop_name")} />
            </Field>
            <Field label="Adres" className="sm:col-span-2">
              <Input value={f.shop_address} onChange={set("shop_address")} placeholder="Mahalle, sokak, no, Kozan/ADANA" />
            </Field>
            <Field label="Telefon">
              <Input value={f.shop_phone} onChange={set("shop_phone")} placeholder="0532 000 00 00" />
            </Field>
            <Field label="Vergi dairesi / no">
              <Input value={f.shop_tax} onChange={set("shop_tax")} placeholder="VD: KOZAN V.NO: ..." />
            </Field>
            <Field label="Fiş alt yazısı" className="sm:col-span-2">
              <Input value={f.receipt_footer} onChange={set("receipt_footer")} />
            </Field>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input
                type="checkbox"
                checked={f.receipt_auto_print === "1"}
                onChange={(e) => setF({ ...f, receipt_auto_print: e.target.checked ? "1" : "0" })}
                className="h-4 w-4"
              />
              Satış bitince fişi otomatik yazdır
            </label>
          </div>
        )}
        <div className="flex justify-end">
          <Button variant="primary" onClick={save}>
            Kaydet
          </Button>
        </div>
      </Card>

      <PhoneConnect />
      <Backups />
      <ChangePin />

      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <GedikLabsMark size={22} />
        <Button
          variant="ghost"
          onClick={async () => {
            await api("/api/logout", { method: "POST" }).catch(() => {});
            closeLive();
            location.reload();
          }}
        >
          <LogOut size={16} /> Bu cihazdan çıkış
        </Button>
      </Card>
    </div>
  );
}

function PhoneConnect() {
  const { data } = useApi<{ ips: string[]; ports: { http: number; https?: number } }>("/api/network");
  const [qr, setQr] = useState<string | null>(null);
  const url = data?.ips[0] ? (data.ports.https ? `https://${data.ips[0]}:${data.ports.https}` : `http://${data.ips[0]}:${data.ports.http}`) : null;
  useEffect(() => {
    if (url) QRCode.toDataURL(url, { margin: 1, width: 200 }).then(setQr);
  }, [url]);
  return (
    <Card className="p-4">
      <h2 className="font-semibold">Telefon bağlantısı</h2>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        {qr && <img src={qr} alt="Bağlantı QR kodu" className="h-40 w-40 rounded-lg ring-1 ring-slate-200" />}
        <div className="min-w-0 flex-1 space-y-2 text-sm text-slate-600">
          <p>Telefon dükkanın Wi-Fi'ına bağlıyken bu QR'ı okutun ya da adresi yazın:</p>
          {data?.ips.map((ip) => (
            <p key={ip} className="font-mono text-slate-900">
              {data.ports.https ? `https://${ip}:${data.ports.https}` : `http://${ip}:${data.ports.http}`}
            </p>
          ))}
          {!data?.ports.https && (
            <p className="text-amber-700">
              HTTPS kurulu değil: telefonda liste ve satış çalışır ama kamerayla okutma için sertifika kurulumu gerekir (KURULUM.md, adım 4).
            </p>
          )}
          <p className="text-xs text-slate-500">Açılınca tarayıcı menüsünden "Ana ekrana ekle" deyin.</p>
        </div>
      </div>
    </Card>
  );
}

function Backups() {
  const { data, reload } = useApi<{ dir: string; files: { name: string; size: number }[]; last: string | null }>("/api/backup");
  const [busy, setBusy] = useState(false);
  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Yedekler</h2>
        <div className="flex gap-2">
          <a href="/api/backup/download">
            <Button variant="ghost" size="sm">
              <Download size={16} /> İndir
            </Button>
          </a>
          <Button
            size="sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await api("/api/backup", { method: "POST" });
                toast.ok("Yedek alındı");
                reload();
              } catch (e) {
                toast.err((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <HardDriveDownload size={16} /> Şimdi yedekle
          </Button>
        </div>
      </div>
      <p className="text-sm text-slate-600">
        Her gün otomatik yedek alınır, son 30 yedek saklanır. Klasör: <span className="font-mono text-xs break-all">{data?.dir}</span>
      </p>
      <p className="text-xs text-slate-500">
        Bilgisayar bozulursa diye bu klasörü haftada bir USB belleğe kopyalayın ya da "İndir" ile telefona/başka yere alın.
      </p>
      {data?.files.length ? (
        <div className="max-h-40 overflow-y-auto rounded-lg bg-slate-50 p-2 font-mono text-xs text-slate-600">
          {data.files.map((f) => (
            <div key={f.name} className="flex justify-between">
              <span>{f.name}</span>
              <span>{Math.round(f.size / 1024)} KB</span>
            </div>
          ))}
        </div>
      ) : null}
    </Card>
  );
}

function ChangePin() {
  const [oldPin, setOld] = useState("");
  const [pin, setPin] = useState("");
  return (
    <Card className="space-y-3 p-4">
      <h2 className="font-semibold">PIN değiştir</h2>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Eski PIN">
          <Input type="password" inputMode="numeric" value={oldPin} onChange={(e) => setOld(e.target.value)} className="w-32" />
        </Field>
        <Field label="Yeni PIN">
          <Input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} className="w-32" />
        </Field>
        <Button
          onClick={async () => {
            try {
              await api("/api/change-pin", { body: { old_pin: oldPin, pin } });
              toast.ok("PIN değişti. Diğer cihazlardan tekrar giriş istenecek.");
              setOld("");
              setPin("");
            } catch (e) {
              toast.err((e as Error).message);
            }
          }}
        >
          Değiştir
        </Button>
      </div>
    </Card>
  );
}
