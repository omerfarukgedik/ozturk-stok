import { useMemo } from "react";
import type { Sale, Settings } from "../lib/api";
import { RECEIPT_CSS, receiptBody } from "../lib/receipt";

/** On-screen preview of the thermal receipt (same HTML as the printout). */
export function ReceiptPreview({ sale, settings }: { sale: Sale; settings: Settings }) {
  const html = useMemo(() => receiptBody(sale, settings), [sale, settings]);
  return (
    <div className="flex justify-center rounded-xl bg-slate-100 p-4">
      <style>{`.rp { ${RECEIPT_CSS} }`}</style>
      <div className="rp bg-white px-3 py-4 shadow-sm" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
