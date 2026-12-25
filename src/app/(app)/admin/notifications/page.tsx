import type { Metadata } from "next";
import Link from "next/link";
import type { NotificationStatus, Prisma } from "@prisma/client";
import { AlertIcon, CheckIcon } from "@/components/icons";
import { StatusBadge } from "@/components/status-badge";
import { UrlFilters } from "@/components/url-filters";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { emailConfigured } from "@/lib/email";
import { formatDateTime, lagosToday, type StatusMeta } from "@/lib/format";
import { WHATSAPP_TEMPLATES } from "@/lib/messages";
import { NOTIFICATION_EVENTS, whatsappEnabled, type NotificationEvent } from "@/lib/notify";
import { AdminTabs } from "../admin-tabs";
import { RunJobButton, TestButton } from "./buttons";

export const metadata: Metadata = { title: "Notifications" };

const STATUS: Record<NotificationStatus, StatusMeta> = {
  QUEUED: { label: "Queued", tone: "grey" },
  SENT: { label: "Sent", tone: "blue" },
  DELIVERED: { label: "Delivered", tone: "green" },
  FAILED: { label: "Failed", tone: "red" },
};
const COLS = { "--dt-cols": "1fr 1.1fr 1.3fr 0.7fr 0.7fr" } as React.CSSProperties;
const LIMIT = 150;

export default async function NotificationsPage(props: PageProps<"/admin/notifications">) {
  const me = await requireUser(["DIRECTOR"]);
  const params = await props.searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const status = one(params.status) in STATUS ? (one(params.status) as NotificationStatus) : "";
  const event = one(params.event) in NOTIFICATION_EVENTS ? one(params.event) : "";
  const channel = one(params.channel) === "EMAIL" || one(params.channel) === "WHATSAPP" ? (one(params.channel) as "EMAIL" | "WHATSAPP") : "";
  const q = one(params.q).trim();

  const where: Prisma.NotificationWhereInput = {
    ...(status ? { status } : {}),
    ...(event ? { event } : {}),
    ...(channel ? { channel } : {}),
    ...(q ? { OR: [{ toAddress: { contains: q, mode: "insensitive" } }, { user: { name: { contains: q, mode: "insensitive" } } }] } : {}),
  };
  const since = new Date(lagosToday(new Date()).start.getTime() - 7 * 24 * 60 * 60 * 1000);
  const [rows, total, failedWeek] = await Promise.all([
    db.notification.findMany({ where, orderBy: { createdAt: "desc" }, take: LIMIT, include: { user: { select: { name: true } } } }),
    db.notification.count({ where }),
    db.notification.count({ where: { status: "FAILED", createdAt: { gte: since } } }),
  ]);

  const email = emailConfigured();
  const provider = (process.env.EMAIL_PROVIDER ?? "resend").toLowerCase() === "sendgrid" ? "SendGrid" : "Resend";
  const wa = whatsappEnabled();
  const metaSet = Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() && process.env.WHATSAPP_ACCESS_TOKEN?.trim());
  const receipts = Boolean(process.env.WHATSAPP_APP_SECRET?.trim() && process.env.WHATSAPP_VERIFY_TOKEN?.trim());
  const templates = Object.entries(WHATSAPP_TEMPLATES).map(([ev, t]) => ({ event: ev as NotificationEvent, ...t!, set: Boolean(process.env[t!.envVar]?.trim()) }));
  const cron = Boolean(process.env.CRON_SECRET);

  return (
    <>
      <AdminTabs current="/admin/notifications" />
      <div className="mb-4.5 flex flex-wrap items-baseline gap-x-2.5">
        <h1 className="text-[19px]">Notifications</h1>
        {failedWeek > 0 && (
          <Link href="/admin/notifications?status=FAILED" className="text-[13px] font-semibold text-red-fg hover:underline">
            {failedWeek} failed in the last 7 days
          </Link>
        )}
      </div>

      <div className="mb-7 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section className="card flex flex-col gap-3">
          <h2 className="text-sm">Email</h2>
          <Check ok={email}>
            {email ? `Sending through ${provider} as ${process.env.EMAIL_FROM}.` : "Not set up. Emails are only written to the server log, and nobody receives them."}
          </Check>
          {!email && (
            <p className="text-xs text-muted">
              Choose Resend or SendGrid, verify the company domain with them, then set <code>EMAIL_PROVIDER</code>, <code>EMAIL_API_KEY</code> and{" "}
              <code>EMAIL_FROM</code> in the environment and restart.
            </p>
          )}
          <p className="text-xs text-muted">Your test goes to {me.email}{me.phone ? ` and ${me.phone} on WhatsApp` : ""}.</p>
          <TestButton />
        </section>

        <section className="card flex flex-col gap-3">
          <h2 className="text-sm">WhatsApp</h2>
          <Check ok={wa && metaSet}>
            {!wa
              ? "Switched off (WHATSAPP_ENABLED=false) until Meta approves the number and templates. Reminders go by email meanwhile."
              : metaSet
                ? "On, through Meta's WhatsApp Cloud API."
                : "Switched on, but WHATSAPP_PHONE_NUMBER_ID or WHATSAPP_ACCESS_TOKEN is missing."}
          </Check>
          {wa && metaSet && !receipts && (
            <p className="text-xs text-muted">
              Delivery receipts are off: set <code>WHATSAPP_APP_SECRET</code> and <code>WHATSAPP_VERIFY_TOKEN</code>, and point the app&apos;s webhook at{" "}
              <code>/api/webhooks/whatsapp</code>. Messages still send; the log just won&apos;t show them as delivered.
            </p>
          )}
          <ul className="flex flex-col gap-1.5 text-[13px]">
            {templates.map((t) => (
              <li key={t.event}>
                <details>
                  <summary className="cursor-pointer">
                    <span className={t.set ? "text-green-fg" : "text-muted"}>{t.set ? "✓" : "○"}</span> {NOTIFICATION_EVENTS[t.event].label}
                  </summary>
                  <div className="mt-1.5 mb-2 rounded-sm bg-surface-2 px-3 py-2.5 text-xs">
                    <p className="mb-1.5 text-muted">
                      Create in WhatsApp Manager as <code>{t.name}</code> (Utility, English) with this body. Once approved, put the name in <code>{t.envVar}</code>.
                    </p>
                    <pre className="font-sans whitespace-pre-wrap">{t.body}</pre>
                    <p className="mt-1.5 text-muted">Sample values: {Object.values(t.sample).join(" | ")}</p>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </section>

        <section className="card flex flex-col gap-3">
          <h2 className="text-sm">Scheduled jobs</h2>
          <Check ok={cron}>{cron ? "Ready. Vercel runs them at 07:00 Lagos time." : "CRON_SECRET isn't set, so Vercel can't run them."}</Check>
          <p className="text-xs text-muted">
            Daily: tasks due tomorrow, tasks that became overdue yesterday, invoices 1, 7, 14 and 30 days late (to accounts). Mondays: the weekly summary for
            directors and PMs. Running one again the same day sends nothing twice.
          </p>
          <RunJobButton job="daily" label="Run the daily reminders now" confirmText="Send today's reminders now? Anything already sent today is skipped." />
          <RunJobButton job="weekly" label="Send this week's summary now" confirmText="Send the weekly summary now? If it already went this week, it's skipped." />
        </section>
      </div>

      <h2 className="mb-3 text-base">Message log</h2>
      <UrlFilters
        key={`${q}|${status}|${event}|${channel}`}
        search={{ value: q, placeholder: "Search name, email or phone", label: "Search messages" }}
        selects={[
          { name: "status", label: "Filter by status", value: status, emptyLabel: "All statuses", options: Object.entries(STATUS).map(([value, m]) => ({ value, label: m.label })) },
          { name: "event", label: "Filter by event", value: event, emptyLabel: "All events", options: Object.entries(NOTIFICATION_EVENTS).map(([value, m]) => ({ value, label: m.label })) },
          { name: "channel", label: "Filter by channel", value: channel, emptyLabel: "Email and WhatsApp", options: [{ value: "EMAIL", label: "Email" }, { value: "WHATSAPP", label: "WhatsApp" }] },
        ]}
      />
      {rows.length === 0 ? (
        <div className="card empty-state">
          <h3>No messages {status || event || channel || q ? "match these filters" : "yet"}</h3>
          <p className="text-sm">Every email and WhatsApp the app sends is listed here, with whether it arrived.</p>
        </div>
      ) : (
        <div style={COLS}>
          <div className="dt-head" aria-hidden="true">
            <span>When</span>
            <span>Event</span>
            <span>To</span>
            <span>Channel</span>
            <span>Status</span>
          </div>
          <ul className="flex flex-col gap-2.5 min-[900px]:gap-1.5">
            {rows.map((n) => {
              const payload = (n.payload ?? {}) as { subject?: string; text?: string };
              return (
                <li key={n.id} className="card p-0!">
                  <details>
                    <summary className="dt-row cursor-pointer list-none border-0! shadow-none!">
                      <Cell label="When">{formatDateTime(n.createdAt)}</Cell>
                      <Cell label="Event">{NOTIFICATION_EVENTS[n.event as NotificationEvent]?.label ?? n.event}</Cell>
                      <Cell label="To">{n.user ? `${n.user.name} · ${n.toAddress}` : n.toAddress}</Cell>
                      <Cell label="Channel">{n.channel === "EMAIL" ? "Email" : "WhatsApp"}</Cell>
                      <Cell label="Status"><StatusBadge meta={STATUS[n.status]} /></Cell>
                    </summary>
                    <div className="border-t border-border px-4 py-3 text-[13px]">
                      {n.error && <p className="mb-2 font-semibold text-red-fg">{n.error}</p>}
                      {payload.subject && <p className="mb-1 font-semibold">{payload.subject}</p>}
                      <pre className="font-sans whitespace-pre-wrap text-muted">{payload.text}</pre>
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
          {total > rows.length && <p className="mt-3 text-xs text-muted">Showing the latest {rows.length} of {total}.</p>}
        </div>
      )}
    </>
  );
}

function Check({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <p className={`flex items-start gap-2 text-[13.5px] ${ok ? "" : "text-amber-fg"}`}>
      {ok ? <CheckIcon className="icon icon-sm mt-0.5 text-green-fg" /> : <AlertIcon className="icon icon-sm mt-0.5" />}
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </p>
  );
}

function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span className="dt-cell text-sm">
      <span className="dt-cell-label font-sans">{label}</span>
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}
