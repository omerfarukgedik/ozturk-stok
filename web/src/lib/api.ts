import { useCallback, useEffect, useRef, useState } from "react";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; raw?: BodyInit } = {}): Promise<T> {
  const res = await fetch(path, {
    method: opts.method ?? (opts.body !== undefined || opts.raw !== undefined ? "POST" : "GET"),
    headers: opts.raw !== undefined ? { "content-type": "text/plain" } : { "content-type": "application/json" },
    body: opts.raw ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body)),
    credentials: "same-origin",
  });
  let data: any = null;
  try {
    data = await res.json();
  } catch {}
  if (!res.ok) {
    if (res.status === 401 && path !== "/api/login") window.dispatchEvent(new Event("oz:unauthorized"));
    throw new ApiError(res.status, data?.error ?? "Sunucuya ulaşılamadı");
  }
  return data as T;
}

// --- money / numbers -------------------------------------------------------
const tlFmt = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** kuruş -> "1.250,75 ₺" */
export const tl = (k: number | null | undefined) => `${tlFmt.format((k ?? 0) / 100)} ₺`;
/** kuruş -> "1.250,75" (no symbol) */
export const tlPlain = (k: number | null | undefined) => tlFmt.format((k ?? 0) / 100);
/** short form for prices on screens: drops ",00" */
export const tlShort = (k: number | null | undefined) => {
  const v = (k ?? 0) / 100;
  return `${new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 2 }).format(v)} ₺`;
};
export const qtyFmt = (q: number) => new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 3 }).format(q);

/** "29,41" | "1.250,75" | "22.5" -> kuruş, NaN when invalid */
export function parseTL(input: string): number {
  let s = input.trim().replace(/\s|₺/g, "");
  if (!s) return NaN;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
}
export const toInput = (k: number | null | undefined) => (k ? String(k / 100).replace(".", ",") : "");

export function parseQty(input: string): number {
  const n = Number(input.trim().replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
}

export const dt = (s: string) => {
  const d = new Date(s.replace(" ", "T"));
  return d.toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
};
export const dateOnly = (s: string) => new Date(s.replace(" ", "T")).toLocaleDateString("tr-TR");

export const PAY_LABEL: Record<string, string> = { cash: "Nakit", card: "Kart", credit: "Veresiye", transfer: "Havale", return: "İade" };

// --- live updates -----------------------------------------------------------
type Listener = (topic: string) => void;
const listeners = new Set<Listener>();
let source: EventSource | null = null;

function ensureSource() {
  if (source) return;
  source = new EventSource("/api/events");
  source.addEventListener("change", (e) => listeners.forEach((l) => l((e as MessageEvent).data)));
  source.onerror = () => {
    // Browser reconnects on its own; refresh everything once it is back.
    source?.addEventListener("hello", () => listeners.forEach((l) => l("*")), { once: true });
  };
}

export function closeLive() {
  source?.close();
  source = null;
}

export function useLive(topics: string[], cb: () => void) {
  const ref = useRef(cb);
  ref.current = cb;
  const key = topics.join(",");
  useEffect(() => {
    ensureSource();
    const l: Listener = (t) => {
      if (t === "*" || key.split(",").includes(t)) ref.current();
    };
    listeners.add(l);
    return () => void listeners.delete(l);
  }, [key]);
}

/** Fetch + refetch on live change events. */
export function useApi<T>(path: string | null, topics: string[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!path) return;
    const my = ++seq.current;
    setLoading(true);
    try {
      const d = await api<T>(path);
      if (my === seq.current) {
        setData(d);
        setError(null);
      }
    } catch (e) {
      if (my === seq.current) setError((e as Error).message);
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    load();
  }, [load]);
  useLive(topics, load);
  return { data, error, loading, reload: load, setData };
}

// --- shared types -----------------------------------------------------------
export type Product = {
  id: number;
  name: string;
  barcode: string | null;
  category: string;
  unit: string;
  buy_price: number;
  sell_price: number;
  vat_rate: number;
  shelf_location: string;
  min_stock: number;
  stock_qty: number;
  active: number;
};

export type SaleItem = {
  id: number;
  product_id: number;
  name: string;
  qty: number;
  unit_price: number;
  vat_rate: number;
  line_total: number;
  returned_qty: number;
};

export type Sale = {
  id: number;
  no: number;
  daily_no: number;
  created_at: string;
  customer_id: number | null;
  customer_name: string | null;
  gross: number;
  discount: number;
  total: number;
  net_total: number;
  vat_total: number;
  paid: number;
  change_amount: number;
  payment_type: "cash" | "card" | "credit";
  status: "ok" | "void";
  items: SaleItem[];
  item_count?: number;
};

export type Account = {
  id: number;
  name: string;
  phone: string;
  note: string;
  opening_balance: number;
  balance: number;
};

export type Settings = {
  shop_name: string;
  shop_address: string;
  shop_phone: string;
  shop_tax: string;
  receipt_footer: string;
  receipt_auto_print: string;
  backup_dir: string;
};
