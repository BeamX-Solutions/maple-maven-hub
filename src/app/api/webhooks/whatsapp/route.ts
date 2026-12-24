import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";

// Meta's WhatsApp Cloud API webhook. Public route (see proxy.ts).
// GET: Meta checks the URL once, when it's saved in the app dashboard, by asking us to echo hub.challenge.
// POST: status updates as a message moves sent → delivered → read (or failed). Only requests signed with the
// app secret are accepted. Incoming messages from people arrive here too; we don't act on them.

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const expected = process.env.WHATSAPP_VERIFY_TOKEN?.trim();
  if (expected && params.get("hub.mode") === "subscribe" && params.get("hub.verify_token") === expected) {
    return new Response(params.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden.", { status: 403 });
}

type Status = { id?: string; status?: string; errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[] };
type Payload = { entry?: { changes?: { value?: { statuses?: Status[] } }[] }[] };

export async function POST(request: Request) {
  const secret = process.env.WHATSAPP_APP_SECRET?.trim();
  if (!secret) return new Response("Not configured.", { status: 503 });

  const raw = await request.text();
  const given = request.headers.get("x-hub-signature-256") ?? "";
  const wanted = `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`;
  if (given.length !== wanted.length || !timingSafeEqual(Buffer.from(given), Buffer.from(wanted))) {
    return new Response("Bad signature.", { status: 403 });
  }

  let payload: Payload;
  try {
    payload = JSON.parse(raw) as Payload;
  } catch {
    return new Response(null, { status: 200 });
  }

  const statuses = (payload.entry ?? []).flatMap((e) => (e.changes ?? []).flatMap((c) => c.value?.statuses ?? []));
  for (const s of statuses) {
    if (!s.id || !s.status) continue;
    if (s.status === "delivered" || s.status === "read") {
      await db.notification.updateMany({ where: { providerId: s.id, status: { in: ["QUEUED", "SENT"] } }, data: { status: "DELIVERED" } });
    } else if (s.status === "failed") {
      const e = s.errors?.[0];
      const why = e ? ` (error ${e.code ?? "?"}: ${e.error_data?.details ?? e.message ?? e.title ?? "unknown"})` : "";
      // Updates can arrive out of order; a later "delivered" is never overwritten by a failure.
      await db.notification.updateMany({ where: { providerId: s.id, status: { not: "DELIVERED" } }, data: { status: "FAILED", error: `WhatsApp failed${why}` } });
    }
  }
  // Meta retries anything but a 200, so always answer 200 once the signature checks out.
  return new Response(null, { status: 200 });
}
