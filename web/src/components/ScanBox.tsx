import { Camera, ScanBarcode } from "lucide-react";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { api, ApiError, qtyFmt, tlShort, type Product } from "../lib/api";
import { CameraScanner } from "./CameraScanner";
import { beep, cx, Modal } from "./ui";

export type ScanBoxHandle = { focus: () => void; submit: (code: string) => void };

type Props = {
  onProduct: (p: Product, qty: number) => void;
  /** Barcode not in the system. */
  onUnknown?: (code: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  /** Pull focus back after clicks elsewhere (sale screen with USB scanner). */
  keepFocus?: boolean;
  className?: string;
  size?: "md" | "lg";
  showCamera?: boolean;
};

const isBarcode = (s: string) => /^[0-9A-Za-z\-]{6,}$/.test(s) && /\d{6,}/.test(s);

/**
 * One box for USB scanner, camera and typing.
 *  - "8690001234567" + Enter      -> product by barcode
 *  - "34*8690001234567" + Enter   -> same product, 34 pieces
 *  - "çöp kova"                   -> suggestions; arrows + Enter to choose
 */
export const ScanBox = forwardRef<ScanBoxHandle, Props>(function ScanBox(
  { onProduct, onUnknown, placeholder, autoFocus, keepFocus, className, size = "lg", showCamera = true },
  ref,
) {
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [hits, setHits] = useState<Product[]>([]);
  const [active, setActive] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);
  const busy = useRef(false);

  const parsed = () => {
    const m = text.match(/^\s*(\d+(?:[.,]\d+)?)\s*[*xX]\s*(.*)$/);
    return m ? { qty: Number(m[1].replace(",", ".")), term: m[2].trim() } : { qty: 1, term: text.trim() };
  };

  useImperativeHandle(ref, () => ({ focus: () => input.current?.focus(), submit: (c) => submit(c) }));

  // Suggestions while typing a name.
  useEffect(() => {
    const { term } = parsed();
    if (term.length < 2 || isBarcode(term)) {
      setHits([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const r = await api<Product[]>(`/api/products?limit=8&q=${encodeURIComponent(term)}`);
        setHits(r);
        setActive(0);
      } catch {}
    }, 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  useEffect(() => {
    if (!keepFocus) return;
    const t = setInterval(() => {
      const a = document.activeElement;
      const modalOpen = !!document.querySelector("[data-modal-open]");
      if (!modalOpen && (!a || a === document.body) && !camera) input.current?.focus();
    }, 700);
    return () => clearInterval(t);
  }, [keepFocus, camera]);

  function pick(p: Product, qty: number) {
    setText("");
    setHits([]);
    setMsg(null);
    onProduct(p, qty);
  }

  async function submit(raw?: string) {
    if (busy.current) return;
    const { qty, term } = raw !== undefined ? { qty: 1, term: raw.trim() } : parsed();
    if (!term) return;
    const receipt = term.match(/^FIS(\d+)$/i);
    if (receipt) {
      setText("");
      location.hash = `/fisler/no/${receipt[1]}`;
      return;
    }
    if (hits.length && raw === undefined && !isBarcode(term)) return pick(hits[active] ?? hits[0], qty);
    busy.current = true;
    try {
      const p = await api<Product>(`/api/products/barcode/${encodeURIComponent(term)}`);
      beep(true);
      pick(p, qty);
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 404) {
        setMsg((e as Error).message);
        return;
      }
      if (isBarcode(term)) {
        beep(false);
        setText("");
        if (onUnknown) onUnknown(term);
        else setMsg(`${term} kayıtlı değil`);
        return;
      }
      const r = await api<Product[]>(`/api/products?limit=8&q=${encodeURIComponent(term)}`);
      if (r.length === 1) pick(r[0], qty);
      else if (r.length === 0) setMsg(`"${term}" ile eşleşen ürün yok`);
      else setHits(r);
    } finally {
      busy.current = false;
    }
  }

  return (
    <div className={cx("relative", className)}>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <ScanBarcode className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-brand-600" size={20} />
          <input
            ref={input}
            autoFocus={autoFocus}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setMsg(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submit();
              } else if (e.key === "ArrowDown" && hits.length) {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, hits.length - 1));
              } else if (e.key === "ArrowUp" && hits.length) {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === "Escape") {
                setHits([]);
                setText("");
              }
            }}
            placeholder={placeholder ?? "Barkod okut veya ürün adı yaz"}
            autoComplete="off"
            spellCheck={false}
            inputMode="search"
            className={cx(
              "w-full rounded-xl bg-white pr-3 pl-10 ring-1 ring-slate-300 outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-brand-600",
              size === "lg" ? "h-12 text-base" : "h-10 text-sm",
            )}
          />
        </div>
        {showCamera && (
          <button
            type="button"
            onClick={() => setCamera(true)}
            className={cx(
              "flex shrink-0 items-center justify-center rounded-xl bg-white text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50",
              size === "lg" ? "h-12 w-12" : "h-10 w-10",
            )}
            aria-label="Kamerayla okut"
            title="Kamerayla okut"
          >
            <Camera size={20} />
          </button>
        )}
      </div>
      {msg && <p className="mt-1.5 text-sm text-red-600">{msg}</p>}
      {hits.length > 0 && (
        <div className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-xl bg-white shadow-lg ring-1 ring-slate-200">
          {hits.map((h, i) => (
            <button
              key={h.id}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(h, parsed().qty)}
              className={cx("flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm", i === active ? "bg-brand-50" : "hover:bg-slate-50")}
            >
              <span className="min-w-0 truncate">{h.name}</span>
              <span className="shrink-0 text-xs text-slate-500 tabular">
                {qtyFmt(h.stock_qty)} {h.unit} · {tlShort(h.sell_price)}
              </span>
            </button>
          ))}
        </div>
      )}
      <Modal open={camera} onClose={() => setCamera(false)} title="Kamerayla okut">
        <div>
          <CameraScanner
            className="aspect-[4/3] w-full"
            onCode={(c) => {
              setCamera(false);
              submit(c);
            }}
          />
          <p className="mt-2 text-center text-xs text-slate-500">Barkodu çerçevenin içine getirin.</p>
        </div>
      </Modal>
    </div>
  );
});
