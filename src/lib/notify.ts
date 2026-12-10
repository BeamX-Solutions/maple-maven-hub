import "server-only";
import twilio from "twilio";
import type { Prisma } from "@prisma/client";
import { db } from "./db";

// Events from the brief, with who is told and on which channel.
export const NOTIFICATION_EVENTS = {
  "task.assigned": { channels: ["WHATSAPP", "EMAIL"] }, // assignee
  "task.due_tomorrow": { channels: ["WHATSAPP"] }, // assignee, PM
  "task.overdue": { channels: ["WHATSAPP"] }, // assignee, PM
  "expense.submitted": { channels: ["WHATSAPP", "EMAIL"] }, // approver
  "expense.decided": { channels: ["WHATSAPP"] }, // submitter
  "invoice.sent": { channels: ["EMAIL"] }, // client, accounts
  "invoice.overdue": { channels: ["EMAIL"] }, // client, accounts
  "site.weekly_summary": { channels: ["EMAIL"] }, // directors, PMs
} as const;

export type NotificationEvent = keyof typeof NOTIFICATION_EVENTS;

type Recipient = { userId?: string; phone?: string | null; email?: string | null };

/**
 * Sends an event to one recipient on each of its channels, logging every message.
 * WhatsApp business-initiated messages must use a Meta-approved template: `contentSid` + variables.
 * Until templates are approved (WHATSAPP_ENABLED=false), only email goes out.
 */
export async function notify(
  event: NotificationEvent,
  to: Recipient,
  message: { subject: string; text: string; whatsappContentSid?: string; whatsappVars?: Record<string, string> },
) {
  for (const channel of NOTIFICATION_EVENTS[event].channels) {
    const address = channel === "WHATSAPP" ? to.phone : to.email;
    if (!address) continue;
    if (channel === "WHATSAPP" && process.env.WHATSAPP_ENABLED !== "true") continue;

    const log = await db.notification.create({
      data: {
        userId: to.userId,
        toAddress: address,
        channel,
        event,
        templateKey: message.whatsappContentSid,
        payload: message as unknown as Prisma.InputJsonValue,
      },
    });

    try {
      const providerId =
        channel === "WHATSAPP" ? await sendWhatsApp(address, message) : await sendEmail(address, message);
      await db.notification.update({
        where: { id: log.id },
        data: { status: "SENT", providerId, sentAt: new Date() },
      });
    } catch (err) {
      await db.notification.update({
        where: { id: log.id },
        data: { status: "FAILED", error: err instanceof Error ? err.message : String(err) },
      });
    }
  }
}

async function sendWhatsApp(
  phone: string,
  m: { text: string; whatsappContentSid?: string; whatsappVars?: Record<string, string> },
): Promise<string> {
  const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
  const msg = await client.messages.create({
    from: `whatsapp:${process.env.TWILIO_WHATSAPP_FROM}`,
    to: `whatsapp:${phone}`,
    ...(m.whatsappContentSid
      ? { contentSid: m.whatsappContentSid, contentVariables: JSON.stringify(m.whatsappVars ?? {}) }
      : { body: m.text }), // free text only works inside a 24-hour customer-service window
    statusCallback: process.env.APP_URL ? `${process.env.APP_URL}/api/webhooks/twilio` : undefined,
  });
  return msg.sid;
}

async function sendEmail(email: string, m: { subject: string; text: string }): Promise<string> {
  // Provider to be chosen (Resend or SendGrid). Until then, log to the console in development.
  if (!process.env.EMAIL_API_KEY) {
    console.info(`[email:dev] to=${email} subject="${m.subject}"\n${m.text}`);
    return "dev-console";
  }
  throw new Error("Email provider not configured yet");
}
