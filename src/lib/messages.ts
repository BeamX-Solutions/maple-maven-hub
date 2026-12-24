// Wording of every notification, email and WhatsApp side by side.
//
// WhatsApp messages the business starts must use a template Meta has approved. Create each one below in Meta's
// WhatsApp Manager (Message templates: category "Utility", language English, the suggested name, this body), and once
// it's approved put its name in the env var named next to it. Until that's set, the WhatsApp message is skipped;
// email still goes.
// Meta's rules, which these follow: no variable at the very start or end, variables never empty, no line breaks
// inside a variable. Keep the wording plainly about the person's own task or expense ("your tasks", "in Maple Maven
// Operations"): vaguer wording ("a reminder that…", "See the details:") was flagged by Meta as marketing.

import type { NotificationEvent } from "./notify-events";

export type WhatsAppTemplate = { envVar: string; name: string; body: string; sample: Record<string, string> };

export const WHATSAPP_TEMPLATES: Partial<Record<NotificationEvent, WhatsAppTemplate>> = {
  "task.assigned": {
    envVar: "WHATSAPP_TEMPLATE_TASK_ASSIGNED",
    name: "task_assigned",
    body: "Hello {{1}}, {{2}} has assigned you a new task on project {{3}}:\n{{4}}\nDue: {{5}}\n\nPlease view it in Maple Maven Operations: {{6}}\nThank you.",
    sample: { 1: "Chinedu", 2: "Amaka Obi", 3: "LAG-2026-001", 4: "Fix the roof flashing", 5: "12 Dec 2026", 6: "https://maple-maven-hub.vercel.app/tasks" },
  },
  "task.due_tomorrow": {
    envVar: "WHATSAPP_TEMPLATE_TASK_DUE_TOMORROW",
    name: "task_due_tomorrow",
    body: "Hello {{1}}, here are your tasks due tomorrow, {{2}}:\n{{3}}\n\nPlease update their status in Maple Maven Operations: {{4}}\nThank you.",
    sample: { 1: "Chinedu", 2: "12 Dec 2026", 3: "Fix the roof flashing (LAG-2026-001); Order sand (LAG-2026-001)", 4: "https://maple-maven-hub.vercel.app/tasks" },
  },
  "task.overdue": {
    envVar: "WHATSAPP_TEMPLATE_TASK_OVERDUE",
    name: "task_overdue",
    body: "Hello {{1}}, here are your tasks that are now overdue:\n{{2}}\n\nPlease update their status, or note what is blocking them, in Maple Maven Operations: {{3}}\nThank you.",
    sample: { 1: "Chinedu", 2: "Fix the roof flashing (LAG-2026-001)", 3: "https://maple-maven-hub.vercel.app/tasks" },
  },
  "expense.submitted": {
    envVar: "WHATSAPP_TEMPLATE_EXPENSE_SUBMITTED",
    name: "expense_submitted",
    body: "Hello {{1}}, an expense on project {{2}} is waiting for your {{3}}:\nAmount: {{4}}\nFor: {{5}}\nLogged by: {{6}}\n\nPlease review it in Maple Maven Operations: {{7}}\nThank you.",
    sample: { 1: "Amaka", 2: "LAG-2026-001", 3: "approval", 4: "₦180,000.00", 5: "Cement, 40 bags", 6: "Chinedu Eze", 7: "https://maple-maven-hub.vercel.app/expenses" },
  },
  "expense.decided": {
    envVar: "WHATSAPP_TEMPLATE_EXPENSE_DECIDED",
    name: "expense_decided",
    body: "Hello {{1}}, your expense on project {{2}} has been {{3}} by {{4}}.\nAmount: {{5}}\nFor: {{6}}\n\nSee the details in Maple Maven Operations: {{7}}\nThank you.",
    sample: { 1: "Chinedu", 2: "LAG-2026-001", 3: "approved", 4: "Amaka Obi", 5: "₦180,000.00", 6: "Cement, 40 bags", 7: "https://maple-maven-hub.vercel.app/expenses" },
  },
};

export type Message = {
  subject: string;
  text: string;
  /** Template variables, in order: {{1}}, {{2}}, … */
  whatsappVars?: string[];
};

/** A variable as Meta accepts it: one line, not empty, not too long. */
export function waVar(s: string, max = 300): string {
  const one = s.replace(/\s+/g, " ").trim();
  return (one.length > max ? `${one.slice(0, max - 1)}…` : one) || "-";
}

const app = (path: string) => `${process.env.APP_URL ?? ""}${path}`;
const first = (name: string) => name.split(/\s+/)[0] || name;
const sign = "\n\n— Maple Maven Operations";

// ---------- Tasks ----------

export function taskAssigned(p: { to: string; by: string; projectCode: string; projectName: string; title: string; due: string; taskId: string }): Message {
  const link = app(`/tasks/${p.taskId}`);
  return {
    subject: `New task: ${p.title}`,
    text: `Hello ${first(p.to)},\n\n${p.by} has given you a task on ${p.projectCode} (${p.projectName}):\n${p.title}\nDue: ${p.due}\n\n${link}${sign}`,
    whatsappVars: [first(p.to), p.by, p.projectCode, p.title, p.due, link],
  };
}

type TaskLine = { title: string; projectCode: string; assignee?: string };
const taskList = (tasks: TaskLine[]) =>
  tasks.map((t) => `${t.title} (${t.projectCode}${t.assignee ? `, ${t.assignee}` : ""})`);

function countPhrase(n: number, forPm: boolean, verb: "is" | "are"): string {
  if (forPm) return n === 1 ? `1 task on your projects ${verb}` : `${n} tasks on your projects are`;
  return n === 1 ? `your task ${verb}` : `${n} of your tasks are`;
}

export function tasksDueTomorrow(p: { to: string; tasks: TaskLine[]; date: string; forPm: boolean }): Message {
  const list = taskList(p.tasks);
  const phrase = countPhrase(p.tasks.length, p.forPm, "is");
  const link = app("/tasks");
  return {
    subject: p.tasks.length === 1 ? `Due tomorrow: ${p.tasks[0].title}` : `${p.tasks.length} tasks due tomorrow`,
    text: `Hello ${first(p.to)},\n\nA reminder that ${phrase} due tomorrow, ${p.date}:\n${list.map((l) => `• ${l}`).join("\n")}\n\n${link}${sign}`,
    whatsappVars: [first(p.to), p.date, waVar(list.join("; "), 600), link],
  };
}

export function tasksOverdue(p: { to: string; tasks: TaskLine[]; forPm: boolean }): Message {
  const list = taskList(p.tasks);
  const phrase = countPhrase(p.tasks.length, p.forPm, "is");
  const link = app("/tasks");
  return {
    subject: p.tasks.length === 1 ? `Overdue: ${p.tasks[0].title}` : `${p.tasks.length} tasks are now overdue`,
    text: `Hello ${first(p.to)},\n\n${phrase[0].toUpperCase()}${phrase.slice(1)} now overdue:\n${list.map((l) => `• ${l}`).join("\n")}\n\nPlease update the status, or say what is blocking it:\n${link}${sign}`,
    whatsappVars: [first(p.to), waVar(list.join("; "), 600), link],
  };
}

// ---------- Expenses ----------

export function expenseSubmitted(p: {
  to: string; amount: string; projectCode: string; description: string; by: string; expenseId: string; directorSignOff: boolean;
}): Message {
  const link = app(`/expenses/${p.expenseId}`);
  const need = p.directorSignOff ? "sign-off as a director" : "approval";
  return {
    subject: p.directorSignOff ? `Director sign-off needed: ${p.amount} on ${p.projectCode}` : `Expense to approve: ${p.amount} on ${p.projectCode}`,
    text: `Hello ${first(p.to)},\n\nAn expense needs your ${need}:\n${p.amount} on ${p.projectCode}, ${p.description}, logged by ${p.by}.${
      p.directorSignOff ? "\nIt has been approved once but is above the sign-off limit." : ""
    }\n\n${link}${sign}`,
    whatsappVars: [first(p.to), p.projectCode, need, p.amount, waVar(p.description, 200), p.by, link],
  };
}

export function expenseDecided(p: {
  to: string; amount: string; projectCode: string; description: string; verdict: "approved" | "rejected"; by: string; note: string | null; expenseId: string;
}): Message {
  const link = app(`/expenses/${p.expenseId}`);
  return {
    subject: `Expense ${p.verdict}: ${p.amount}`,
    text: `Hello ${first(p.to)},\n\nYour expense of ${p.amount} on ${p.projectCode} (${p.description}) was ${p.verdict} by ${p.by}.${
      p.note ? `\n\nTheir note: ${p.note}` : ""
    }\n\n${link}${sign}`,
    whatsappVars: [first(p.to), p.projectCode, p.verdict, p.by, p.amount, waVar(p.description, 200), link],
  };
}

/** Fill a template body with its variables, for previews and the console log. */
export function renderTemplate(body: string, vars: string[]): string {
  return body.replace(/\{\{(\d+)\}\}/g, (_m, n: string) => vars[Number(n) - 1] ?? `{{${n}}}`);
}
