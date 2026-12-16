import "server-only";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont } from "pdf-lib";
import { formatDate } from "../format";
import { PLAYFAIR_BOLD, PLAYFAIR_ITALIC, POPPINS_REGULAR, POPPINS_SEMIBOLD } from "./fonts";
import { LOGO_PNG_BASE64 } from "./logo";

export type InvoicePdfData = {
  number: string;
  /** Shown as a stamp when not simply SENT: DRAFT, PART-PAID, PAID, OVERDUE, VOID. */
  status: "DRAFT" | "SENT" | "PART_PAID" | "PAID" | "OVERDUE" | "VOID";
  issueDate: Date | null;
  dueDate: Date;
  vatRateBp: number;
  client: { name: string; email: string | null; phone: string | null; address: string | null };
  project: { code: string; name: string };
  lines: { description: string; quantity: string; unitPriceKobo: bigint; amountKobo: bigint }[];
  totals: { net: bigint; vat: bigint; gross: bigint; paid: bigint; balance: bigint };
  notes: string | null;
  /** Free text from settings, one item per line. Either may be empty. */
  company: string;
  payment: string;
};

// A4 in points. Brand colours from the website and letterhead: logo gold #C0A080 for rules, a deeper gold for
// gold text (so it still reads when printed), charcoal #1F2937 and grey #4B5563 for text.
const W = 595.28;
const H = 841.89;
const M = 48;
const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const GOLD_RULE = hex("#C0A080");
const GOLD = hex("#9A7A55");
const INK = hex("#1F2937");
const MUTED = hex("#4B5563");
const RULE = hex("#E5E7EB");
const PANEL = hex("#F8F5F1");
const TAGLINE = "Designing Dreams, One Space at a Time";
const SERVICES = "INTERIOR DESIGN  ·  ARCHITECTURE";
const STAMP: Partial<Record<InvoicePdfData["status"], { text: string; color: ReturnType<typeof rgb> }>> = {
  DRAFT: { text: "DRAFT", color: MUTED },
  PART_PAID: { text: "PART-PAID", color: rgb(0.7, 0.45, 0.05) },
  PAID: { text: "PAID", color: rgb(0.13, 0.5, 0.27) },
  OVERDUE: { text: "OVERDUE", color: rgb(0.72, 0.15, 0.15) },
  VOID: { text: "VOID", color: rgb(0.72, 0.15, 0.15) },
};

// Table columns: description, qty, unit price, amount (right edges for the numbers).
const COL_QTY_R = 318;
const COL_PRICE_R = 430;
const COL_AMT_R = W - M;
const DESC_W = 215;

/** NGN 1,234,567.89. The brand fonts have no ₦ glyph. */
function money(kobo: bigint): string {
  const neg = kobo < 0n;
  const abs = neg ? -kobo : kobo;
  const whole = (abs / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}NGN ${whole}.${(abs % 100n).toString().padStart(2, "0")}`;
}

function quantityLabel(q: string): string {
  return q.replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
}

export async function renderInvoicePdf(d: InvoicePdfData): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Invoice ${d.number}`);
  pdf.setAuthor("Maple Maven Designs");
  pdf.setCreator("Maple Maven Operations");
  // Brand fonts only: Poppins for text, Playfair Display for the title, company name and tagline.
  pdf.registerFontkit(fontkit);
  const embed = (b64: string) => pdf.embedFont(Buffer.from(b64, "base64"), { subset: true });
  const regular = await embed(POPPINS_REGULAR);
  const bold = await embed(POPPINS_SEMIBOLD);
  const display = await embed(PLAYFAIR_BOLD);
  const serifItalic = await embed(PLAYFAIR_ITALIC);
  const logo = await pdf.embedPng(Buffer.from(LOGO_PNG_BASE64, "base64"));

  // Characters Poppins lacks (e.g. Ọ, ụ): drop the accent (Ọ → O), and replace anything else rather than fail.
  const safe = makeSanitizer(regular);

  let page = pdf.addPage([W, H]);
  let y = H - M;

  const text = (s: string, x: number, yy: number, o: { font?: PDFFont; size?: number; color?: ReturnType<typeof rgb>; right?: boolean } = {}) => {
    const font = o.font ?? regular;
    const size = o.size ?? 10;
    const str = safe(s);
    const xx = o.right ? x - font.widthOfTextAtSize(str, size) : x;
    page.drawText(str, { x: xx, y: yy, size, font, color: o.color ?? INK });
  };
  const rule = (yy: number, from = M, to = W - M, color = RULE, thickness = 0.75) =>
    page.drawLine({ start: { x: from, y: yy }, end: { x: to, y: yy }, thickness, color });
  /** Widely spaced capitals, as on the letterhead (drawText has no letter-spacing). */
  const tracked = (s: string, x: number, yy: number, size: number, color = GOLD) => {
    let xx = x;
    for (const ch of safe(s)) {
      page.drawText(ch, { x: xx, y: yy, size, font: bold, color });
      xx += bold.widthOfTextAtSize(ch, size) + size * 0.32;
    }
  };

  // ---- Header: logo and company details on the left, INVOICE and dates on the right.
  const logoH = 64;
  const logoW = (logo.width / logo.height) * logoH;
  page.drawImage(logo, { x: M, y: y - logoH, width: logoW, height: logoH });
  let leftY = y - logoH - 16;
  text("Maple Maven Designs", M, leftY, { font: display, size: 11.5 });
  leftY -= 12;
  tracked(SERVICES, M, leftY, 6.5);
  for (const line of splitLines(d.company)) {
    leftY -= 13;
    text(line, M, leftY, { size: 9, color: MUTED });
  }

  text("INVOICE", W - M, y - 22, { font: display, size: 26, color: GOLD, right: true });
  let rightY = y - 44;
  const meta: [string, string][] = [
    ["Invoice no.", d.status === "DRAFT" ? "Draft" : d.number],
    ["Issue date", d.issueDate ? formatDate(d.issueDate) : "Not issued"],
    ["Due date", formatDate(d.dueDate)],
    ["Project", d.project.code],
  ];
  for (const [k, v] of meta) {
    text(k, W - M - 120, rightY, { size: 9, color: MUTED, right: true });
    text(v, W - M, rightY, { font: bold, size: 9.5, right: true });
    rightY -= 14;
  }
  const stamp = STAMP[d.status];
  if (stamp) {
    const size = 13;
    const tw = bold.widthOfTextAtSize(stamp.text, size);
    rightY -= 8;
    page.drawRectangle({ x: W - M - tw - 16, y: rightY - 6, width: tw + 16, height: 22, borderColor: stamp.color, borderWidth: 1.5 });
    text(stamp.text, W - M - 8, rightY, { font: bold, size, color: stamp.color, right: true });
    rightY -= 16;
  }

  // ---- Gold rule under the header, as on the letterhead.
  y = Math.min(leftY, rightY) - 16;
  rule(y, M, W - M, GOLD_RULE, 1);

  // ---- Bill to and project.
  y -= 24;
  text("BILL TO", M, y, { font: bold, size: 8.5, color: GOLD });
  text("PROJECT", 320, y, { font: bold, size: 8.5, color: GOLD });
  y -= 15;
  const billTo = [d.client.name, ...splitLines(d.client.address ?? ""), d.client.email ?? "", d.client.phone ?? ""].filter(Boolean);
  const projectLines = wrap(safe(`${d.project.code} · ${d.project.name}`), regular, 10, W - M - 320);
  for (let i = 0; i < Math.max(billTo.length, projectLines.length); i++) {
    if (billTo[i]) text(billTo[i], M, y, { font: i === 0 ? bold : regular, size: 10 });
    if (projectLines[i]) text(projectLines[i], 320, y, { size: 10 });
    y -= 13.5;
  }

  // ---- Line items.
  y -= 18;
  const tableHead = () => {
    page.drawRectangle({ x: M, y: y - 7, width: W - 2 * M, height: 22, color: PANEL });
    text("Description", M + 8, y, { font: bold, size: 9 });
    text("Qty", COL_QTY_R, y, { font: bold, size: 9, right: true });
    text("Unit price", COL_PRICE_R, y, { font: bold, size: 9, right: true });
    text("Amount", COL_AMT_R - 8, y, { font: bold, size: 9, right: true });
    y -= 24;
  };
  const newPage = () => {
    page = pdf.addPage([W, H]);
    y = H - M;
    text(`Invoice ${d.status === "DRAFT" ? "(draft)" : d.number}, continued`, M, y, { size: 9, color: MUTED });
    y -= 26;
  };
  tableHead();

  for (const line of d.lines) {
    const descLines = wrap(safe(line.description), regular, 10, DESC_W);
    const needed = descLines.length * 13 + 10;
    if (y - needed < M + 40) {
      newPage();
      tableHead();
    }
    text(quantityLabel(line.quantity), COL_QTY_R, y, { size: 10, right: true });
    text(money(line.unitPriceKobo), COL_PRICE_R, y, { size: 10, right: true });
    text(money(line.amountKobo), COL_AMT_R - 8, y, { size: 10, right: true });
    for (const dl of descLines) {
      text(dl, M + 8, y, { size: 10 });
      y -= 13;
    }
    y -= 6;
    rule(y + 8);
    y -= 4;
  }

  // ---- Totals block, kept together.
  const totals: [string, string, boolean][] = [
    ["Subtotal", money(d.totals.net), false],
    [`VAT (${d.vatRateBp / 100}%)`, money(d.totals.vat), false],
    ["Total", money(d.totals.gross), true],
  ];
  if (d.totals.paid > 0n) {
    totals.push(["Paid", `-${money(d.totals.paid)}`, false]);
    totals.push(["Balance due", money(d.totals.balance), true]);
  }
  if (y - totals.length * 18 - 20 < M + 40) newPage();
  y -= 8;
  for (const [k, v, strong] of totals) {
    if (strong) rule(y + 12, 330, W - M, GOLD_RULE);
    text(k, COL_PRICE_R - 60, y, { font: strong ? bold : regular, size: strong ? 11 : 10, color: strong ? INK : MUTED, right: true });
    text(v, COL_AMT_R - 8, y, { font: strong ? bold : regular, size: strong ? 11 : 10, right: true });
    y -= strong ? 20 : 16;
  }

  // ---- Notes and payment details.
  const blocks: [string, string][] = [];
  if (d.notes?.trim()) blocks.push(["NOTES", d.notes]);
  if (d.payment.trim()) blocks.push(["HOW TO PAY", d.payment]);
  for (const [title, body] of blocks) {
    const lines = splitLines(body).flatMap((l) => wrap(safe(l), regular, 9.5, W - 2 * M));
    if (y - 30 - lines.length * 13 < M + 20) newPage();
    y -= 16;
    text(title, M, y, { font: bold, size: 8.5, color: GOLD });
    y -= 14;
    for (const l of lines) {
      text(l, M, y, { size: 9.5 });
      y -= 13;
    }
  }

  // ---- Footer on every page.
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    page = p;
    rule(M - 8, M, W - M, GOLD_RULE);
    text(TAGLINE, M, M - 22, { font: serifItalic, size: 9, color: MUTED });
    const label = d.status === "DRAFT" ? "Draft invoice" : `Invoice ${d.number}`;
    text(`${label}  ·  Page ${i + 1} of ${pages.length}`, W - M, M - 22, { size: 8, color: MUTED, right: true });
  });

  return pdf.save();
}

function splitLines(s: string): string[] {
  return s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}

/** Greedy word wrap; very long words are broken by character. */
function wrap(s: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of splitLines(s).length ? splitLines(s) : [""]) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const tryLine = line ? `${line} ${word}` : word;
      if (safeWidth(font, tryLine, size) <= width) {
        line = tryLine;
        continue;
      }
      if (line) out.push(line);
      line = word;
      while (safeWidth(font, line, size) > width && line.length > 1) {
        let cut = line.length - 1;
        while (cut > 1 && safeWidth(font, line.slice(0, cut), size) > width) cut--;
        out.push(line.slice(0, cut));
        line = line.slice(cut);
      }
    }
    out.push(line);
  }
  return out;
}

function safeWidth(font: PDFFont, s: string, size: number): number {
  try {
    return font.widthOfTextAtSize(s, size);
  } catch {
    return s.length * size * 0.6; // unencodable characters are replaced when drawn; estimate meanwhile
  }
}

function makeSanitizer(font: PDFFont) {
  const supported = new Set(font.getCharacterSet());
  return (s: string) =>
    Array.from(s.replace(/₦/g, "NGN ").normalize("NFKD").replace(/[\u0300-\u036f]/g, ""))
      .map((ch) => (supported.has(ch.codePointAt(0)!) || ch === " " ? ch : "?"))
      .join("");
}
