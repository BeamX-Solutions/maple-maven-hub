// Amounts are stored as kobo (bigint). 1 NGN = 100 kobo.

const formatter = new Intl.NumberFormat("en-NG", {
  style: "currency",
  currency: "NGN",
  minimumFractionDigits: 2,
});

export function formatNaira(kobo: bigint | number): string {
  return formatter.format(Number(kobo) / 100);
}

/**
 * Short form for cards and narrow columns: ₦42.0m, ₦21.75m, ₦850k, ₦0. Negative amounts get a true minus: −₦7.2m.
 * Display only: never parse it back or add it up.
 */
export function formatNairaShort(kobo: bigint | number): string {
  const naira = Number(kobo) / 100;
  const sign = naira < 0 ? "−" : "";
  const abs = Math.abs(naira);
  const scaled = (value: number, unit: string) => {
    const fixed = value.toFixed(2).replace(/0$/, ""); // keep at least one decimal: 42.0, 21.75
    return `${sign}₦${fixed}${unit}`;
  };
  if (abs >= 1_000_000_000) return scaled(abs / 1_000_000_000, "bn");
  if (abs >= 1_000_000) return scaled(abs / 1_000_000, "m");
  if (abs >= 1_000) return `${sign}₦${Math.round(abs / 1_000)}k`;
  return `${sign}₦${Math.round(abs)}`;
}

/** Parse a naira amount typed by a user ("1,250,000.50") into kobo. */
export function nairaToKobo(input: string): bigint {
  const clean = input.replace(/[₦,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) throw new Error(`Invalid naira amount: ${input}`);
  const [whole, frac = ""] = clean.split(".");
  return BigInt(whole) * 100n + BigInt(frac.padEnd(2, "0"));
}

/** Kobo as a plain naira string for a form field: 4200000000n → "42000000.00". Exact, no float rounding. */
export function koboToInput(kobo: bigint): string {
  const sign = kobo < 0n ? "-" : "";
  const abs = kobo < 0n ? -kobo : kobo;
  return `${sign}${abs / 100n}.${(abs % 100n).toString().padStart(2, "0")}`;
}

/** VAT on a net amount, rounded half-up to the nearest kobo. rateBp: 750 = 7.5%. */
export function vatKobo(netKobo: bigint, rateBp: number): bigint {
  return (netKobo * BigInt(rateBp) + 5000n) / 10000n;
}

/** A line's net amount: quantity (Prisma Decimal, 2 dp) × unit price, rounded half-up to the kobo. */
export function lineKobo(quantity: { toFixed(dp: number): string }, unitPriceKobo: bigint): bigint {
  const hundredths = BigInt(quantity.toFixed(2).replace(".", ""));
  return (unitPriceKobo * hundredths + 50n) / 100n;
}

/** Invoice net, VAT and gross from its lines. VAT is charged once on the net, not per line. */
export function invoiceTotals(
  lines: { quantity: { toFixed(dp: number): string }; unitPriceKobo: bigint }[],
  vatRateBp: number,
): { net: bigint; vat: bigint; gross: bigint } {
  const net = lines.reduce((sum, l) => sum + lineKobo(l.quantity, l.unitPriceKobo), 0n);
  const vat = vatKobo(net, vatRateBp);
  return { net, vat, gross: net + vat };
}
