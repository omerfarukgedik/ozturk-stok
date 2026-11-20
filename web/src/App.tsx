import { useEffect, useState } from "react";
import { Layout } from "./components/Layout";
import { Toaster } from "./components/ui";
import { api, closeLive } from "./lib/api";
import { go, useRoute } from "./lib/router";
import { Accounts } from "./pages/Accounts";
import { Dashboard } from "./pages/Dashboard";
import { Login } from "./pages/Login";
import { ProductDetail } from "./pages/ProductDetail";
import { Products } from "./pages/Products";
import { Purchase } from "./pages/Purchase";
import { Sale } from "./pages/Sale";
import { Sales } from "./pages/Sales";
import { Scan } from "./pages/Scan";
import { SettingsPage } from "./pages/Settings";

type Status = { pin_set: boolean; authed: boolean; shop_name: string };

export function App() {
  const [status, setStatus] = useState<Status | null>(null);
  const [offline, setOffline] = useState(false);
  const route = useRoute();

  const check = () =>
    api<Status>("/api/status")
      .then((s) => {
        setStatus(s);
        setOffline(false);
        document.title = `${s.shop_name} · Stok`;
      })
      .catch(() => setOffline(true));

  useEffect(() => {
    check();
    const on = () => {
      closeLive();
      setStatus((s) => (s ? { ...s, authed: false } : s));
    };
    window.addEventListener("oz:unauthorized", on);
    return () => window.removeEventListener("oz:unauthorized", on);
  }, []);

  // Global shortcuts: F4 sale, F2 focus scan box (handled per page).
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "F4") {
        e.preventDefault();
        go("satis");
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  if (offline)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="font-medium">Dükkan bilgisayarına ulaşılamıyor</p>
        <p className="max-w-sm text-sm text-slate-500">Bilgisayarın açık olduğundan ve telefonun dükkan Wi-Fi'ına bağlı olduğundan emin olun.</p>
        <button className="text-sm font-medium text-brand-600" onClick={check}>
          Tekrar dene
        </button>
      </div>
    );
  if (!status) return null;
  if (!status.authed)
    return (
      <>
        <Login setup={!status.pin_set} shopName={status.shop_name} onDone={check} />
        <Toaster />
      </>
    );

  const [page, ...rest] = route;
  let body;
  switch (page ?? "") {
    case "":
      body = <Dashboard />;
      break;
    case "satis":
      body = <Sale />;
      break;
    case "mal-girisi":
      body = <Purchase />;
      break;
    case "urunler":
      body = rest[0] ? <ProductDetail id={Number(rest[0])} /> : <Products />;
      break;
    case "okut":
      body = <Scan />;
      break;
    case "fisler":
      body = <Sales param={rest} />;
      break;
    case "cari":
      body = <Accounts param={rest} />;
      break;
    case "ayarlar":
      body = <SettingsPage onShopChange={check} />;
      break;
    default:
      body = <Dashboard />;
  }

  return (
    <>
      <Layout route={page ?? ""} shopName={status.shop_name}>
        {body}
      </Layout>
      <Toaster />
    </>
  );
}
