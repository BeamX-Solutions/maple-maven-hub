import twilio from "twilio";
import { db } from "@/lib/db";

// Twilio calls this as a WhatsApp message moves through queued → sent → delivered → read (or failed/undelivered).
// Only requests signed with our auth token are accepted. Public route: see proxy.ts.

const DONE = new Set(["delivered", "read"]);
const BAD = new Set(["failed", "undelivered"]);

export async function POST(request: Request) {
  const token = process.env.TWILIO_AUTH_TOKEN;
  const appUrl = process.env.APP_URL;
  if (!token || !appUrl) return new Response("Not configured.", { status: 503 });

  const form = await request.formData();
  const params = Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v)]));
  // Twilio signs the exact URL it was given, which is APP_URL + this path (we set it in notify.ts).
  const url = `${appUrl}/api/webhooks/twilio`;
  const signature = request.headers.get("x-twilio-signature") ?? "";
  if (!twilio.validateRequest(token, signature, url, params)) return new Response("Bad signature.", { status: 403 });

  const sid = params.MessageSid;
  const status = params.MessageStatus?.toLowerCase();
  if (!sid || !status) return new Response(null, { status: 204 });

  if (DONE.has(status)) {
    await db.notification.updateMany({ where: { providerId: sid, status: { in: ["QUEUED", "SENT"] } }, data: { status: "DELIVERED" } });
  } else if (BAD.has(status)) {
    const code = params.ErrorCode ? ` (Twilio error ${params.ErrorCode})` : "";
    // Callbacks can arrive out of order; a later "delivered" never gets overwritten by an earlier failure and vice versa.
    await db.notification.updateMany({ where: { providerId: sid, status: { not: "DELIVERED" } }, data: { status: "FAILED", error: `WhatsApp ${status}${code}` } });
  }
  return new Response(null, { status: 204 });
}
