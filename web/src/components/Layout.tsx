import { BookUser, LayoutDashboard, Menu, Package, ReceiptText, ScanBarcode, Settings, ShoppingCart, Truck } from "lucide-react";
import { useState, type ReactNode } from "react";
import { go } from "../lib/router";
import { cx, Modal } from "./ui";

const NAV = [
  { path: "", label: "Özet", icon: LayoutDashboard },
  { path: "satis", label: "Hızlı satış", icon: ShoppingCart, key: "F4" },
  { path: "mal-girisi", label: "Mal girişi", icon: Truck },
  { path: "urunler", label: "Ürünler", icon: Package },
  { path: "okut", label: "Okut / sayım", icon: ScanBarcode },
  { path: "fisler", label: "Fişler", icon: ReceiptText },
  { path: "cari", label: "Cari hesaplar", icon: BookUser },
  { path: "ayarlar", label: "Ayarlar", icon: Settings },
];

const MOBILE = ["", "satis", "okut", "urunler"];

export function GedikLabsMark({ className, size = 16 }: { className?: string; size?: number }) {
  return (
    <a href="https://labs.gedik.dev" target="_blank" rel="noreferrer" className={cx("inline-flex items-center gap-1.5 text-slate-400 hover:text-slate-600", className)}>
      <img src="/gedik-labs-icon.svg" width={size} height={size} alt="" className="rounded-[4px]" />
      <span className="text-[11px]">
        <span className="font-semibold">Gedik</span> Labs tarafından geliştirildi
      </span>
    </a>
  );
}

export function Layout({ route, shopName, children }: { route: string; shopName: string; children: ReactNode }) {
  const [menu, setMenu] = useState(false);
  return (
    <div className="flex h-full">
      <aside className="hidden w-56 shrink-0 flex-col border-r border-slate-200 bg-white md:flex">
        <div className="flex items-center gap-2.5 px-4 py-4">
          <img src="/icon.svg" className="h-9 w-9 rounded-lg" alt="" />
          <div className="min-w-0 leading-tight">
            <div className="truncate text-sm font-semibold">{shopName}</div>
            <div className="text-xs text-slate-500">Stok takip</div>
          </div>
        </div>
        <nav className="flex-1 space-y-0.5 px-2">
          {NAV.map((n) => {
            const on = route === n.path;
            return (
              <a
                key={n.path}
                href={`#/${n.path}`}
                className={cx(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium",
                  on ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                )}
              >
                <n.icon size={18} />
                <span className="flex-1">{n.label}</span>
                {n.key && <kbd className="text-[10px] text-slate-400">{n.key}</kbd>}
              </a>
            );
          })}
        </nav>
        <div className="border-t border-slate-100 px-4 py-3">
          <GedikLabsMark />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 border-b border-slate-200 bg-white px-4 py-2.5 md:hidden">
          <img src="/icon.svg" className="h-7 w-7 rounded-md" alt="" />
          <span className="truncate text-sm font-semibold">{shopName}</span>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-24 md:px-6 md:pt-6 md:pb-6">{children}</main>
        <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
          {MOBILE.map((p) => {
            const n = NAV.find((x) => x.path === p)!;
            const on = route === p;
            return (
              <a key={p} href={`#/${p}`} className={cx("flex flex-col items-center gap-0.5 py-2 text-[11px]", on ? "text-brand-600" : "text-slate-500")}>
                <n.icon size={22} />
                {n.label.split(" ")[0]}
              </a>
            );
          })}
          <button onClick={() => setMenu(true)} className="flex flex-col items-center gap-0.5 py-2 text-[11px] text-slate-500">
            <Menu size={22} />
            Diğer
          </button>
        </nav>
      </div>

      <Modal open={menu} onClose={() => setMenu(false)} title="Menü">
        <div className="grid grid-cols-2 gap-2">
          {NAV.filter((n) => !MOBILE.includes(n.path)).map((n) => (
            <button
              key={n.path}
              onClick={() => {
                setMenu(false);
                go(n.path);
              }}
              className="flex items-center gap-3 rounded-xl bg-slate-50 px-4 py-4 text-left text-sm font-medium ring-1 ring-slate-200"
            >
              <n.icon size={20} className="text-brand-600" />
              {n.label}
            </button>
          ))}
        </div>
        <div className="mt-4 flex justify-center">
          <GedikLabsMark />
        </div>
      </Modal>
    </div>
  );
}
