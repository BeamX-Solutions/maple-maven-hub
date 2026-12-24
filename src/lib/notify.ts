import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { sendEmail } from "./email";
import { renderTemplate, WHATSAPP_TEMPLATES, type Message as Wording } from "./messages";
import { NOTIFICATION_EVENTS, type NotificationEvent } from "./notify-events";

export { NOTIFICATION_EVENTS, type NotificationEvent };

type Recipient = { userId?: string; phone?: string | null; email?: string | null };

/** Email attachments (e.g. an invoice PDF). Sent but not stored in the notification log. */
export type Attachment = { filename: string; content: Uint8Array; contentType: string };

export type Message = Wording & {
  attachments?: Attachment[];
  /**
   * Makes a send happen once: if this event already went to this address with the same ref (and didn't fail),
   * it is skipped. Scheduled jobs use it so a re-run on the same day sends nothing twice.
   */
  ref?: string;
};

/** `simulated`: no email provider is configured yet, so the message was only written to the server log. */
export type Delivery = { channel: "WHATSAPP" | "EMAIL"; status: "SENT" | "FAILED"; error?: string; simulated?: boolean };

export const whatsappEnabled = () => process.env.WHATSAPP_ENABLED === "true";

/** The name of the event's approved WhatsApp template, if one is configured. */
export function whatsappTemplateName(event: NotificationEvent): string | null {
  const t = WHATSAPP_TEMPLATES[event];
  return (t && process.env[t.envVar]?.trim()) || null;
}

/**
 * Sends an event to one recipient on each of its channels, logging every message.
 * WhatsApp needs WHATSAPP_ENABLED=true and the event's approved template (see messages.ts); otherwise it's skipped.
 * Returns what happened on each channel it tried (none if the recipient has no address for it).
 */
export async function notify(event: NotificationEvent, to: Recipient, message: Message): Promise<Delivery[]> {
  const deliveries: Delivery[] = [];
  const def: { channels: readonly Channel[]; fallback?: Channel } = NOTIFICATION_EVENTS[event];
  for (const channel of def.channels) {
    const d = await sendOn(channel, event, to, message);
    if (d) deliveries.push(d);
  }
  if (def.fallback && !deliveries.some((d) => d.channel === "WHATSAPP" && d.status === "SENT")) {
    const d = await sendOn(def.fallback, event, to, message);
    if (d) deliveries.push(d);
  }
  return deliveries;
}

type Channel = "WHATSAPP" | "EMAIL";

/** One channel. Null when it isn't tried: no address, WhatsApp off or without a template, or already sent (ref). */
async function sendOn(channel: Channel, event: NotificationEvent, to: Recipient, message: Message): Promise<Delivery | null> {
  const { attachments, ...logged } = message;
  const address = channel === "WHATSAPP" ? to.phone : to.email;
  if (!address) return null;

  let template: string | null = null;
  if (channel === "WHATSAPP") {
    if (!whatsappEnabled()) return null;
    template = whatsappTemplateName(event);
    // Business-initiated free text is refused outside a 24-hour reply window, so without a template we don't try.
    // The test message is the exception: it reaches a number that wrote to the business in the last 24 hours.
    if (!template && event !== "system.test") return null;
  }

  if (message.ref && (await alreadySent(event, channel, address, message.ref))) return null;

  const log = await db.notification.create({
    data: {
      userId: to.userId,
      toAddress: address,
      channel,
      event,
      templateKey: template,
      payload: {
        ...logged,
        attachments: attachments?.map((a) => ({ filename: a.filename, bytes: a.content.byteLength })),
      } as unknown as Prisma.InputJsonValue,
    },
  });

  try {
    let providerId: string;
    let simulated = false;
    if (channel === "WHATSAPP") {
      providerId = await sendWhatsApp(address, template, message);
    } else {
      const r = await sendEmail({ to: address, subject: message.subject, text: message.text, attachments });
      providerId = r.id;
      simulated = r.simulated;
    }
    await db.notification.update({ where: { id: log.id }, data: { status: "SENT", providerId, sentAt: new Date() } });
    return { channel, status: "SENT", simulated };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    await db.notification.update({ where: { id: log.id }, data: { status: "FAILED", error } });
    return { channel, status: "FAILED", error };
  }
}

async function alreadySent(event: string, channel: Channel, toAddress: string, ref: string): Promise<boolean> {
  const hit = await db.notification.findFirst({
    where: { event, channel, toAddress, status: { not: "FAILED" }, payload: { path: ["ref"], equals: ref } },
    select: { id: true },
  });
  return hit !== null;
}

/** Meta's WhatsApp Cloud API. Returns the message id (wamid…) that delivery webhooks refer to. */
async function sendWhatsApp(phone: string, template: string | null, m: Message): Promise<string> {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  if (!phoneNumberId || !token) throw new Error("WhatsApp isn't set up: WHATSAPP_PHONE_NUMBER_ID or WHATSAPP_ACCESS_TOKEN is missing.");
  const version = process.env.WHATSAPP_API_VERSION?.trim() || "v25.0";

  const to = phone.replace(/^\+/, "");
  const body = template
    ? {
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: {
          name: template,
          language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE?.trim() || "en" },
          components: [{ type: "body", parameters: (m.whatsappVars ?? []).map((text) => ({ type: "text", text })) }],
        },
      }
    : { messaging_product: "whatsapp", to, type: "text", text: { body: m.text } };

  const res = await fetch(`https://graph.facebook.com/${version}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as {
    messages?: { id: string }[];
    error?: { message?: string; code?: number; error_data?: { details?: string } };
  };
  const id = data.messages?.[0]?.id;
  if (!res.ok || !id) {
    const e = data.error;
    const detail = e?.error_data?.details ? ` ${e.error_data.details}` : "";
    throw new Error(e ? `WhatsApp error ${e.code ?? res.status}: ${e.message ?? "unknown"}${detail}` : `WhatsApp error: HTTP ${res.status}`);
  }
  return id;
}

/** What a WhatsApp template message will say, for previews. */
export function previewWhatsApp(event: NotificationEvent, vars: string[]): string | null {
  const t = WHATSAPP_TEMPLATES[event];
  return t ? renderTemplate(t.body, vars) : null;
}
