// Pure invoice arithmetic shared by the form (live totals) and the server. No database, no Prisma types.

import { vatKobo } from "./money";

/** "2", "2.5", "1,000.25" → hundredths (250n for 2.5). Null if not a number with at most 2 decimals. */
export function parseQuantity(input: string): bigint | null {
  const clean = input.replace(/[,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const [whole, frac = ""] = clean.split(".");
  return BigInt(whole) * 100n + BigInt(frac.padEnd(2, "0"));
}

/** quantity (hundredths) × unit price, rounded half-up to the kobo. Matches lineKobo in money.ts. */
export function lineNetKobo(quantityHundredths: bigint, unitPriceKobo: bigint): bigint {
  return (unitPriceKobo * quantityHundredths + 50n) / 100n;
}

/** "7.5" → 750. Null unless 0–100 with at most 2 decimals. */
export function parseVatPercent(input: string): number | null {
  const clean = input.replace(/[%\s]/g, "");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(clean)) return null;
  const bp = Math.round(Number(clean) * 100);
  return bp <= 10_000 ? bp : null;
}

/** 750 → "7.5" */
export function vatPercentLabel(bp: number): string {
  return String(bp / 100);
}

export function totalsFromNet(net: bigint, vatRateBp: number) {
  const vat = vatKobo(net, vatRateBp);
  return { net, vat, gross: net + vat };
}
