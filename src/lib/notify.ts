import "server-only";
import twilio from "twilio";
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

/** The approved template's Content SID for an event, if one is configured. */
export function whatsappTemplateSid(event: NotificationEvent): string | null {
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

  let contentSid: string | null = null;
  if (channel === "WHATSAPP") {
    if (!whatsappEnabled()) return null;
    contentSid = whatsappTemplateSid(event);
    // Business-initiated free text is refused outside a 24-hour reply window, so without a template we don't try.
    // The test message is the exception: it's meant for the Twilio sandbox, or a number that just wrote to us.
    if (!contentSid && event !== "system.test") return null;
  }

  if (message.ref && (await alreadySent(event, channel, address, message.ref))) return null;

  const log = await db.notification.create({
    data: {
      userId: to.userId,
      toAddress: address,
      channel,
      event,
      templateKey: contentSid,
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
      providerId = await sendWhatsApp(address, contentSid, message);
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

async function sendWhatsApp(phone: string, contentSid: string | null, m: Message): Promise<string> {
  const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
  const vars = Object.fromEntries((m.whatsappVars ?? []).map((v, i) => [String(i + 1), v]));
  const msg = await client.messages.create({
    from: `whatsapp:${process.env.TWILIO_WHATSAPP_FROM}`,
    to: `whatsapp:${phone}`,
    ...(contentSid ? { contentSid, contentVariables: JSON.stringify(vars) } : { body: m.text }),
    statusCallback: process.env.APP_URL?.startsWith("https://") ? `${process.env.APP_URL}/api/webhooks/twilio` : undefined,
  });
  return msg.sid;
}

/** What a WhatsApp template message will say, for previews. */
export function previewWhatsApp(event: NotificationEvent, vars: string[]): string | null {
  const t = WHATSAPP_TEMPLATES[event];
  return t ? renderTemplate(t.body, vars) : null;
}
