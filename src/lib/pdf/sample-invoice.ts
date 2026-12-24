import "server-only";
import { invoiceTotals, lineKobo } from "../money";
import type { InvoiceTemplate } from "../settings";
import type { InvoicePdfData } from "./invoice-pdf";

// A made-up invoice for checking the PDF layout from Admin › Invoices: a heading, materials, labour and logistics,
// shaped like Maple Maven's own gypsum invoices. The client and figures are samples.
const LINES: [description: string, quantity: string, unitNaira: number][] = [
  ["Board (12mm)", "245.00", 16_000],
  ["Profile", "850.00", 3_000],
  ["Wall angle", "500.00", 1_500],
  ["Corner bead", "230.00", 1_500],
  ["Labour (per sqm)", "640.00", 6_500],
  ["Logistics: Port Harcourt to Calabar (transport, loading and offloading)", "1.00", 750_000],
  ["Contingency", "1.00", 150_000],
];

export function sampleInvoicePdfData(template: InvoiceTemplate, vatRateBp: number, signature: Uint8Array | null, number: string): InvoicePdfData {
  const lines = LINES.map(([description, quantity, naira]) => {
    const unitPriceKobo = BigInt(naira) * 100n;
    return { heading: false, description, quantity, unitPriceKobo, amountKobo: lineKobo({ toFixed: () => quantity }, unitPriceKobo) };
  });
  const totals = invoiceTotals(lines.map((l) => ({ quantity: { toFixed: () => l.quantity }, unitPriceKobo: l.unitPriceKobo })), vatRateBp);
  const today = new Date();
  return {
    number,
    status: "SENT",
    issueDate: today,
    dueDate: new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000),
    vatRateBp,
    client: { name: "Sample Client", email: null, phone: null, address: "12 Sample Street, Calabar" },
    project: { code: "SAMPLE", name: "Gypsum ceiling, sample project" },
    lines: [{ heading: true, description: "GYPSUM BOARD INSTALLATION", quantity: "0.00", unitPriceKobo: 0n, amountKobo: 0n }, ...lines],
    totals: { ...totals, paid: 0n, balance: totals.gross },
    notes: "This is a sample to check the layout. It is not an invoice.",
    companyName: template.companyName,
    company: template.company,
    payment: template.payment,
    terms: template.terms,
    signature,
  };
}
