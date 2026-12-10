// Events from the brief, with who is told and on which channel.
// `fallback`: if the WhatsApp message doesn't go (WhatsApp off, no approved template, no phone number, or it failed),
// send an email instead. That keeps reminders working on an email-only pilot.
export const NOTIFICATION_EVENTS = {
  "task.assigned": { channels: ["WHATSAPP", "EMAIL"], label: "Task assigned" }, // assignee
  "task.due_tomorrow": { channels: ["WHATSAPP"], fallback: "EMAIL", label: "Tasks due tomorrow" }, // assignee, PM (daily job)
  "task.overdue": { channels: ["WHATSAPP"], fallback: "EMAIL", label: "Tasks overdue" }, // assignee, PM (daily job, first day late)
  "expense.submitted": { channels: ["WHATSAPP", "EMAIL"], label: "Expense to approve" }, // approver
  "expense.decided": { channels: ["WHATSAPP"], fallback: "EMAIL", label: "Expense decided" }, // submitter
  "invoice.sent": { channels: ["EMAIL"], label: "Invoice sent" }, // client
  "invoice.overdue": { channels: ["EMAIL"], label: "Invoice overdue" }, // accounts (and the client, if switched on)
  "site.weekly_summary": { channels: ["EMAIL"], label: "Weekly summary" }, // directors, PMs (Mondays)
  "system.test": { channels: ["WHATSAPP", "EMAIL"], label: "Test message" }, // Admin › Notifications
} as const satisfies Record<string, { channels: readonly ("WHATSAPP" | "EMAIL")[]; fallback?: "EMAIL"; label: string }>;

export type NotificationEvent = keyof typeof NOTIFICATION_EVENTS;
