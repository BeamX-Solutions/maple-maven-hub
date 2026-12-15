import "server-only";
import { EMAIL_LOGO } from "./email-logo";
import { LOGO_CID, renderEmailHtml } from "./email-html";

// Email through Resend or SendGrid, chosen by EMAIL_PROVIDER. Both are called over HTTP, so no SDK is needed.
// Each email goes as plain text plus the branded HTML version (email-html.ts), with the logo as an inline image.
// With no EMAIL_API_KEY the message is printed to the server log instead (development, or before a provider is chosen).

export type Email = {
  to: string;
  subject: string;
  text: string;
  attachments?: { filename: string; content: Uint8Array; contentType: string }[];
};

/** "simulated" means it was only printed to the log. */
export type EmailResult = { id: string; simulated: boolean };

export function emailConfigured(): boolean {
  return Boolean(process.env.EMAIL_API_KEY && process.env.EMAIL_FROM);
}

export async function sendEmail(m: Email): Promise<EmailResult> {
  const key = process.env.EMAIL_API_KEY;
  if (!key) {
    const files = m.attachments?.map((a) => `${a.filename} (${Math.round(a.content.byteLength / 1024)} KB)`).join(", ");
    console.info(`[email:log-only] to=${m.to} subject="${m.subject}"${files ? ` attachments=${files}` : ""}\n${m.text}`);
    return { id: "log-only", simulated: true };
  }
  const from = process.env.EMAIL_FROM;
  if (!from) throw new Error("EMAIL_FROM is not set (e.g. Maple Maven Designs <notifications@your-domain.com>).");
  const replyTo = process.env.EMAIL_REPLY_TO || undefined;
  const provider = (process.env.EMAIL_PROVIDER ?? "resend").toLowerCase();
  if (provider === "resend") return { id: await viaResend(key, from, replyTo, m), simulated: false };
  if (provider === "sendgrid") return { id: await viaSendGrid(key, from, replyTo, m), simulated: false };
  throw new Error(`Unknown EMAIL_PROVIDER "${provider}". Use resend or sendgrid.`);
}

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

async function viaResend(key: string, from: string, replyTo: string | undefined, m: Email): Promise<string> {
  const files = (m.attachments ?? []).map((a) => ({ filename: a.filename, content: b64(a.content), content_type: a.contentType }));
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [m.to],
      subject: m.subject,
      text: m.text,
      html: renderEmailHtml(m.subject, m.text),
      reply_to: replyTo,
      attachments: [...files, { filename: "logo.png", content: EMAIL_LOGO.base64, content_type: "image/png", content_id: LOGO_CID }],
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
  if (!res.ok || !body.id) throw new Error(`Resend ${res.status}: ${body.message ?? res.statusText}`);
  return body.id;
}

async function viaSendGrid(key: string, from: string, replyTo: string | undefined, m: Email): Promise<string> {
  const res = await fetch("https://api.sendgrid.com/v3/mail/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      personalizations: [{ to: [{ email: m.to }] }],
      from: parseAddress(from),
      reply_to: replyTo ? parseAddress(replyTo) : undefined,
      subject: m.subject,
      content: [
        { type: "text/plain", value: m.text },
        { type: "text/html", value: renderEmailHtml(m.subject, m.text) },
      ],
      attachments: [
        ...(m.attachments ?? []).map((a) => ({ content: b64(a.content), filename: a.filename, type: a.contentType, disposition: "attachment" })),
        { content: EMAIL_LOGO.base64, filename: "logo.png", type: "image/png", disposition: "inline", content_id: LOGO_CID },
      ],
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { errors?: { message: string }[] };
    throw new Error(`SendGrid ${res.status}: ${body.errors?.map((e) => e.message).join("; ") ?? res.statusText}`);
  }
  return res.headers.get("x-message-id") ?? "sendgrid";
}

/** "Name <a@b.com>" or "a@b.com" → SendGrid's { email, name }. */
function parseAddress(s: string): { email: string; name?: string } {
  const m = s.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  return m ? { email: m[2], name: m[1].replace(/^"|"$/g, "") || undefined } : { email: s.trim() };
}
