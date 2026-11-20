import { Delete } from "lucide-react";
import { useEffect, useState } from "react";
import { GedikLabsMark } from "../components/Layout";
import { cx } from "../components/ui";
import { api } from "../lib/api";

export function Login({ setup, shopName, onDone }: { setup: boolean; shopName: string; onDone: () => void }) {
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(value: string) {
    if (value.length < 4) return setErr("PIN en az 4 haneli olmalı");
    if (setup && confirm === null) {
      setConfirm(value);
      setPin("");
      setErr(null);
      return;
    }
    if (setup && confirm !== value) {
      setConfirm(null);
      setPin("");
      return setErr("PIN'ler aynı değil, baştan girin");
    }
    setBusy(true);
    try {
      await api(setup ? "/api/setup" : "/api/login", { body: { pin: value } });
      onDone();
    } catch (e) {
      setErr((e as Error).message);
      setPin("");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) setPin((p) => (p.length < 8 ? p + e.key : p));
      else if (e.key === "Backspace") setPin((p) => p.slice(0, -1));
      else if (e.key === "Enter") submit(pin);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  const title = setup ? (confirm === null ? "Bir PIN belirleyin" : "PIN'i tekrar girin") : "PIN girin";

  return (
    <div className="flex min-h-full flex-col items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-xs text-center">
        <img src="/icon.svg" className="mx-auto mb-3 h-14 w-14 rounded-2xl" alt="" />
        <h1 className="text-lg font-semibold">{shopName}</h1>
        <p className="mt-1 text-sm text-slate-500">{title}</p>
        {setup && confirm === null && <p className="mt-1 text-xs text-slate-400">4-8 haneli. Uygulamayı açarken bu PIN sorulacak.</p>}
        <div className="my-6 flex justify-center gap-3">
          {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => (
            <span key={i} className={cx("h-3.5 w-3.5 rounded-full", i < pin.length ? "bg-brand-600" : "bg-slate-200")} />
          ))}
        </div>
        {err && <p className="-mt-3 mb-3 text-sm text-red-600">{err}</p>}
        <div className="grid grid-cols-3 gap-3">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", "del", "0", "ok"].map((k) => (
            <button
              key={k}
              disabled={busy}
              onClick={() => {
                setErr(null);
                if (k === "del") setPin((p) => p.slice(0, -1));
                else if (k === "ok") submit(pin);
                else setPin((p) => (p.length < 8 ? p + k : p));
              }}
              className={cx(
                "flex h-14 items-center justify-center rounded-xl text-xl font-medium ring-1 ring-slate-200 active:scale-95",
                k === "ok" ? "bg-brand-600 text-base text-white ring-brand-600" : "bg-white",
              )}
            >
              {k === "del" ? <Delete size={20} /> : k === "ok" ? (setup ? "Devam" : "Giriş") : k}
            </button>
          ))}
        </div>
      </div>
      <GedikLabsMark className="mt-10" />
    </div>
  );
}
