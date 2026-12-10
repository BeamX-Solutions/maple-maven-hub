"use server";

import { refresh } from "next/cache";
import { requireUser } from "@/lib/auth";
import { runDailyJob } from "@/lib/jobs/daily";
import { runWeeklySummary } from "@/lib/jobs/weekly";
import { notify } from "@/lib/notify";

export type AdminActionState = { ok?: string; warn?: string; error?: string };

/** Send a test email (and WhatsApp, if switched on) to the director pressing the button. */
export async function sendTest(): Promise<AdminActionState> {
  const me = await requireUser(["DIRECTOR"]);
  const when = new Intl.DateTimeFormat("en-GB", { timeStyle: "short", timeZone: "Africa/Lagos" }).format(new Date());
  const deliveries = await notify("system.test", { userId: me.id, phone: me.phone, email: me.email }, {
    subject: "Test message from Maple Maven Operations",
    text: `Hello ${me.name.split(" ")[0]},\n\nThis is a test sent at ${when} from Admin › Notifications. If you can read it, this channel works.\n\n— Maple Maven Operations`,
  });
  refresh();
  if (deliveries.length === 0) return { warn: "Nothing was sent: you have no email or WhatsApp number on your account." };
  const parts = deliveries.map((d) =>
    d.status === "FAILED" ? `${label(d.channel)} failed: ${d.error}` : d.simulated ? `${label(d.channel)} only written to the server log (no provider set up)` : `${label(d.channel)} sent`,
  );
  const failed = deliveries.some((d) => d.status === "FAILED");
  const simulated = deliveries.some((d) => d.simulated);
  return failed ? { error: `${parts.join(". ")}.` } : simulated ? { warn: `${parts.join(". ")}.` } : { ok: `${parts.join(". ")}. Check your inbox and phone.` };
}

const label = (c: "WHATSAPP" | "EMAIL") => (c === "WHATSAPP" ? "WhatsApp" : "Email");

/** Run a scheduled job now. Anything it already sent today (or this week) is skipped, so it's safe to press twice. */
export async function runJob(job: "daily" | "weekly"): Promise<AdminActionState> {
  await requireUser(["DIRECTOR"]);
  const report = job === "daily" ? await runDailyJob() : await runWeeklySummary();
  refresh();
  const summary = `${report.details.join(", ")}. ${report.messages === 1 ? "1 message" : `${report.messages} messages`} sent${report.failed ? `, ${report.failed} failed` : ""}.`;
  return report.failed ? { warn: summary } : { ok: summary };
}
