// Pure price math. All amounts are integer kuruş; prices are VAT-inclusive
// (as on the shop's existing receipts: "34 X 29,41 ₺ ... %20 ... 999,94 ₺").

export type PriceLine = { qty: number; unit_price: number; vat_rate: number };

export function lineTotal(qty: number, unitPrice: number): number {
  return Math.round(qty * unitPrice);
}

export type SaleTotals = {
  gross: number; // sum of line totals before discount
  discount: number;
  total: number; // what the customer pays
  net_total: number; // total without VAT ("ARATOP")
  vat_total: number; // "TOPKDV"
  vat_breakdown: { rate: number; base: number; vat: number }[];
};

export function computeTotals(lines: PriceLine[], discount = 0): SaleTotals {
  const gross = lines.reduce((s, l) => s + lineTotal(l.qty, l.unit_price), 0);
  const disc = Math.max(0, Math.min(Math.round(discount), gross));
  const total = gross - disc;

  // Spread the discount over VAT groups proportionally, then extract VAT per group.
  const groups = new Map<number, number>();
  for (const l of lines) groups.set(l.vat_rate, (groups.get(l.vat_rate) ?? 0) + lineTotal(l.qty, l.unit_price));

  const breakdown: SaleTotals["vat_breakdown"] = [];
  let allocated = 0;
  const entries = [...groups.entries()].sort((a, b) => b[0] - a[0]);
  entries.forEach(([rate, groupGross], i) => {
    const groupTotal =
      i === entries.length - 1 ? total - allocated : gross === 0 ? 0 : Math.round((groupGross * total) / gross);
    allocated += groupTotal;
    const base = Math.round(groupTotal / (1 + rate / 100));
    breakdown.push({ rate, base, vat: groupTotal - base });
  });

  const vat_total = breakdown.reduce((s, b) => s + b.vat, 0);
  return { gross, discount: disc, total, net_total: total - vat_total, vat_total, vat_breakdown: breakdown };
}

/** "34,5" | "34.5" | "1.250,75" -> kuruş */
export function parseTL(input: string | number): number {
  if (typeof input === "number") return Math.round(input * 100);
  let s = input.trim().replace(/\s|₺/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
}
