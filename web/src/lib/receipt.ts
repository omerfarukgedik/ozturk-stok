import JsBarcode from "jsbarcode";
import { PAY_LABEL, qtyFmt, tlPlain, type Sale, type Settings } from "./api";

// 80 mm thermal "bilgi fişi", laid out like the shop's existing receipts.

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const GEDIK_MARK = `<svg viewBox="0 0 512 512" width="14" height="14" aria-hidden="true"><path d="M 355 157 A 140 140 0 1 0 396 256" fill="none" stroke="#000" stroke-width="56"/><path d="M 266 256 H 421" fill="none" stroke="#000" stroke-width="56"/><circle cx="392" cy="128" r="30" fill="#000"/></svg>`;

function barcodeSvg(value: string): string {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  JsBarcode(svg, value, { format: "CODE128", displayValue: false, height: 34, width: 1.4, margin: 0 });
  return svg.outerHTML;
}

export function receiptBody(sale: Sale, s: Settings): string {
  const d = new Date(sale.created_at.replace(" ", "T"));
  const date = d.toLocaleDateString("tr-TR");
  const time = d.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
  const contact = [s.shop_phone && `Tel: ${s.shop_phone}`, s.shop_tax].filter(Boolean).join(" ");
  const items = sale.items
    .map(
      (i) => `
      <div class="item">
        <div>${qtyFmt(i.qty)} X ${tlPlain(i.unit_price)} ₺</div>
        <div class="row"><span class="name">${esc(i.name)}</span><span class="vat">%${i.vat_rate}</span><span class="amt">${tlPlain(i.line_total)} ₺</span></div>
      </div>`,
    )
    .join("");
  const credit = sale.payment_type === "credit";
  return `
  <div class="r">
    ${sale.status === "void" ? `<div class="void">İPTAL EDİLDİ</div>` : ""}
    <div class="c b big">${esc(s.shop_name)}</div>
    ${s.shop_address ? `<div class="c">${esc(s.shop_address)}</div>` : ""}
    ${contact ? `<div class="c">${esc(contact)}</div>` : ""}
    <div class="head">
      <table>
        <tr><td>TARİH</td><td>: ${date}</td></tr>
        <tr><td>SAAT</td><td>: ${time}</td></tr>
        <tr><td>FİŞ NO</td><td>: ${sale.no}</td></tr>
        <tr><td>GÜNLÜK FİŞ NO</td><td>: ${sale.daily_no}</td></tr>
      </table>
      <div class="bc">${barcodeSvg(`FIS${sale.no}`)}<div>${sale.no}</div></div>
    </div>
    <div class="row th"><span class="name">ÜRÜN</span><span class="vat">KDV</span><span class="amt">TOPLAM</span></div>
    <div class="dash"></div>
    ${items}
    <div class="dash"></div>
    <div class="row"><span>KALEM SAYISI</span><span>${sale.items.length}</span></div>
    <div class="row"><span>TOPKDV</span><span>${tlPlain(sale.vat_total)} ₺</span></div>
    <div class="row"><span>ARATOP</span><span>${tlPlain(sale.net_total)} ₺</span></div>
    <div class="dash"></div>
    <div class="row"><span>İNDİRİM</span><span>-${tlPlain(sale.discount)} ₺</span></div>
    <div class="row b big"><span>TOPLAM</span><span>${tlPlain(sale.total)} ₺</span></div>
    ${
      credit
        ? `<div class="row"><span>ALINAN</span><span>${tlPlain(sale.paid)} ₺</span></div>
           <div class="row b"><span>HESABA YAZILAN</span><span>${tlPlain(sale.total - sale.paid)} ₺</span></div>`
        : sale.change_amount > 0
          ? `<div class="row"><span>ALINAN</span><span>${tlPlain(sale.total + sale.change_amount)} ₺</span></div>
             <div class="row"><span>PARA ÜSTÜ</span><span>${tlPlain(sale.change_amount)} ₺</span></div>`
          : `<div class="row"><span>PARA ÜSTÜ</span><span>-</span></div>`
    }
    <div class="row"><span>TAH. TÜRÜ</span><span>${PAY_LABEL[sale.payment_type].toLocaleUpperCase("tr-TR")}</span></div>
    <div class="cust">${esc((sale.customer_name ?? "Genel müşteri").toLocaleUpperCase("tr-TR"))}</div>
    <div class="c b foot">${esc(s.receipt_footer)}</div>
    <div class="c small">Bilgi Fişidir. Mali Değeri Yoktur.</div>
    <div class="c tiny gl">${GEDIK_MARK}<span>Gedik Labs</span></div>
  </div>`;
}

export const RECEIPT_CSS = `
  .r { width: 72mm; font-family: Arial, "Helvetica Neue", sans-serif; font-size: 11.5px; line-height: 1.35; color: #000; }
  .c { text-align: center; } .b { font-weight: 700; } .big { font-size: 14px; }
  .small { font-size: 10px; } .tiny { font-size: 9px; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; margin: 8px 0 4px; gap: 6px; }
  .head table { border-collapse: collapse; font-weight: 700; font-size: 11px; }
  .head td { padding: 0 4px 0 0; white-space: nowrap; }
  .bc { text-align: center; font-size: 13px; font-weight: 700; }
  .bc svg { display: block; max-width: 30mm; height: 34px; }
  .row { display: flex; justify-content: space-between; gap: 6px; }
  .row .name { flex: 1; } .row .vat { width: 30px; text-align: right; } .row .amt { width: 70px; text-align: right; white-space: nowrap; }
  .th { font-weight: 700; margin-top: 4px; }
  .item { margin: 3px 0; }
  .dash { border-top: 1px dashed #000; margin: 4px 0; }
  .cust { margin-top: 8px; }
  .foot { margin-top: 12px; font-size: 13px; }
  .gl { margin-top: 6px; display: flex; align-items: center; justify-content: center; gap: 3px; }
  .void { text-align: center; font-weight: 700; font-size: 16px; border: 2px solid #000; margin-bottom: 6px; }
`;

export function printReceipt(sale: Sale, s: Settings) {
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(`<!doctype html><html><head><meta charset="utf-8"><title>Fiş ${sale.no}</title>
    <style>@page { size: 80mm auto; margin: 0 } html,body{margin:0;padding:0} body{padding:2mm 4mm} ${RECEIPT_CSS}</style>
    </head><body>${receiptBody(sale, s)}</body></html>`);
  doc.close();
  setTimeout(() => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 60_000);
  }, 150);
}
