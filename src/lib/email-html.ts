// Turns a message's plain text into the branded HTML email, so wording lives in one place (messages.ts, the jobs,
// the invoice action) and every email gets the same look. The plain text is still sent alongside as the fallback.
//
// What the text can contain, and how it's drawn:
//   a line that is only an app link   → a button (label from the path), or a small "Open" link when indented
//   "• item" lines                     → a list; indented lines that follow belong to the item
//   other indented lines               → small, muted detail lines
//   an ALL-CAPS line                   → a small section heading (e.g. site names in the weekly summary)
//   OVERDUE / OVER BUDGET              → red
//   "— Maple Maven Operations"         → dropped (the footer says it)

export const LOGO_CID = "mmd-logo";

// Brand colours and fonts (maplemavendesigns.com, letterhead): Poppins for text, Playfair Display for the tagline.
// The fonts load from Google Fonts where the mail app allows it (Apple Mail, iOS); others use their default.
const C = {
  bg: "#f9fafb",
  card: "#ffffff",
  panel: "#f8f5f1",
  fg: "#1f2937",
  muted: "#4b5563",
  border: "#e5e7eb",
  gold: "#c0a080",
  accent: "#7d5f41",
  button: "#7d5f41",
  red: "#b42318",
};
const FONT = "Poppins, sans-serif";
const SERIF = "'Playfair Display', serif";
const FONT_LINK = `<link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400..700;1,400&family=Poppins:wght@400;500;600;700&display=swap" rel="stylesheet">`;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const URL_ONLY = /^\s*(https?:\/\/\S+)\s*$/;
const SIGN_OFF = /^—\s*Maple Maven Operations\s*$/;

/** Button wording from where the link goes. */
function buttonLabel(url: string): string {
  const path = url.replace(/^https?:\/\/[^/]+/, "").split("?")[0];
  if (/^\/tasks\/[^/]+$/.test(path)) return "Open the task";
  if (path === "/tasks") return "See the tasks";
  if (/^\/expenses\/[^/]+$/.test(path)) return "Open the expense";
  if (path.startsWith("/expenses")) return "See the expenses";
  if (/^\/invoices\/[^/]+$/.test(path)) return "Open the invoice";
  if (path.startsWith("/invoices")) return "See the invoices";
  if (/^\/projects\/[^/]+$/.test(path)) return "Open the project";
  return "Open Maple Maven";
}

/** Escaped text with the alarm words in red. */
function inline(s: string): string {
  return esc(s).replace(/\b(OVERDUE|OVER BUDGET)\b/g, `<strong style="color:${C.red};">$1</strong>`);
}

function button(url: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 20px;"><tr>
<td style="border-radius:4px;background:${C.button};"><a href="${esc(url)}" style="display:inline-block;padding:12px 24px;font-family:${FONT};font-size:15px;font-weight:500;letter-spacing:0.01em;color:#ffffff;text-decoration:none;border-radius:4px;">${buttonLabel(url)}</a></td>
</tr></table>`;
}

const smallLink = (url: string) =>
  `<a href="${esc(url)}" style="color:${C.button};font-weight:600;text-decoration:none;">Open &rsaquo;</a>`;

type Item = { head: string; details: string[]; link?: string };

/** A list of items (bullets, or records with detail lines) as a soft panel with dividers. */
function renderItems(items: Item[]): string {
  const rows = items
    .map((it, i) => {
      const details = it.details.map((d) => `<div style="margin-top:2px;font-size:13px;color:${C.muted};">${inline(d)}</div>`).join("");
      const link = it.link ? `<div style="margin-top:4px;font-size:13px;">${smallLink(it.link)}</div>` : "";
      const divider = i ? `border-top:1px solid ${C.border};` : "";
      return `<tr><td style="padding:10px 14px;${divider}font-size:15px;line-height:1.45;color:${C.fg};">${inline(it.head)}${details}${link}</td></tr>`;
    })
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 20px;background:${C.panel};border-radius:8px;">${rows}</table>`;
}

const isIndented = (l: string | undefined) => l !== undefined && /^\s+\S/.test(l);
const isHeading = (l: string) => l.length <= 40 && /[A-Z]{2}/.test(l) && !/[a-z₦\d]/.test(l);

/** One paragraph (the lines between blank lines) → HTML. */
function renderBlock(lines: string[]): string {
  const out: string[] = [];
  let text: string[] = [];
  let items: Item[] = [];
  const flushText = () => {
    if (text.length) out.push(`<p style="margin:0 0 16px;font-size:15px;line-height:1.55;color:${C.fg};">${text.join("<br>")}</p>`);
    text = [];
  };
  const flushItems = () => {
    if (items.length) out.push(renderItems(items));
    items = [];
  };

  lines.forEach((line, i) => {
    if (SIGN_OFF.test(line)) return;
    const url = line.match(URL_ONLY)?.[1];
    const last = items[items.length - 1];
    if (url && isIndented(line) && last) last.link = url;
    else if (url) {
      flushText();
      flushItems();
      out.push(button(url));
    } else if (isIndented(line) && last) last.details.push(line.trim());
    else if (/^•\s/.test(line) || isIndented(lines[i + 1])) {
      // A bullet, or a record whose details follow on indented lines (weekly summary).
      flushText();
      items.push({ head: line.replace(/^•\s*/, ""), details: [] });
    } else if (isHeading(line)) {
      flushText();
      flushItems();
      out.push(`<div style="margin:8px 0 6px;font-size:11px;letter-spacing:0.2em;font-weight:700;color:${C.accent};">${esc(line)}</div>`);
    } else {
      flushItems();
      text.push(inline(line));
    }
  });
  flushText();
  flushItems();
  return out.join("\n");
}

export function renderEmailHtml(subject: string, text: string): string {
  const blocks = text.replace(/\r\n/g, "\n").trim().split(/\n\s*\n/).map((b) => b.split("\n"));
  const body = blocks.map(renderBlock).filter(Boolean).join("\n");
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">${FONT_LINK}<title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:${C.bg};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader(text))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.bg};"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;font-family:${FONT};">
<tr><td align="center" style="padding:0 0 20px;"><img src="cid:${LOGO_CID}" width="88" alt="Maple Maven Designs" style="display:block;width:88px;height:auto;border:0;"></td></tr>
<tr><td style="background:${C.card};border:1px solid ${C.border};border-top:3px solid ${C.gold};border-radius:8px;padding:28px 28px 12px;">
${body}
</td></tr>
<tr><td align="center" style="padding:18px 8px 0;font-size:12px;line-height:1.5;color:${C.muted};">
<div style="font-family:${SERIF};font-style:italic;font-size:13px;color:${C.muted};">Designing Dreams, One Space at a Time</div>
<div style="margin-top:6px;font-size:10px;letter-spacing:0.2em;font-weight:600;color:${C.accent};">INTERIOR DESIGN &middot; ARCHITECTURE</div>
<div style="margin-top:10px;">Maple Maven Designs &middot; Operations<br>Sent automatically; replies go to our team.</div>
</td></tr>
</table></td></tr></table>
</body></html>`;
}

/** The inbox preview line: the first sentence after the greeting. */
function preheader(text: string): string {
  const lines = text.split("\n").map((l) => l.trim()).filter((l) => l && !/^(hello|dear)\b/i.test(l) && !URL_ONLY.test(l));
  return (lines[0] ?? "").slice(0, 140);
}
