import { BrowserMultiFormatReader, type IScannerControls } from "@zxing/browser";
import { CameraOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { beep } from "./ui";

/**
 * Live camera barcode reader. Calls onCode for each new code; the same code is
 * ignored for 1.5 s so a steady hand does not add it ten times.
 */
export function CameraScanner({ onCode, paused, className }: { onCode: (code: string) => void; paused?: boolean; className?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const last = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const cb = useRef(onCode);
  cb.current = onCode;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    if (!window.isSecureContext) {
      setError("Kamera için uygulamanın https:// adresinden açılması gerekiyor. Ayarlar > Telefon bağlantısı'na bakın.");
      return;
    }
    let controls: IScannerControls | null = null;
    let stopped = false;
    const reader = new BrowserMultiFormatReader(undefined, { delayBetweenScanAttempts: 120 });
    reader
      .decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } },
        video.current!,
        (result) => {
          if (!result || pausedRef.current) return;
          const code = result.getText();
          const now = Date.now();
          if (code === last.current.code && now - last.current.at < 1500) return;
          last.current = { code, at: now };
          beep(true);
          navigator.vibrate?.(60);
          cb.current(code);
        },
      )
      .then((c) => {
        controls = c;
        if (stopped) c.stop();
      })
      .catch((e: Error) => {
        setError(
          e.name === "NotAllowedError"
            ? "Kamera izni verilmedi. Tarayıcı ayarlarından bu siteye kamera izni verin."
            : "Kamera açılamadı: " + e.message,
        );
      });
    return () => {
      stopped = true;
      controls?.stop();
    };
  }, []);

  if (error)
    return (
      <div className={"flex flex-col items-center justify-center gap-2 rounded-xl bg-slate-100 p-6 text-center text-sm text-slate-600 " + (className ?? "")}>
        <CameraOff className="text-slate-400" />
        {error}
      </div>
    );

  return (
    <div className={"relative overflow-hidden rounded-xl bg-black " + (className ?? "")}>
      <video ref={video} className="h-full w-full object-cover" muted playsInline />
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div className="relative h-24 w-4/5 rounded-lg border-2 border-white/80">
          <div className="scanline absolute inset-x-2 top-1/2 h-0.5 bg-red-500" />
        </div>
      </div>
      {paused && <div className="absolute inset-0 bg-black/40" />}
    </div>
  );
}
