// Wording of every notification, email and WhatsApp side by side.
//
// WhatsApp messages the business starts must use a template Meta has approved. Submit each body below in Twilio
// (Messaging › Content Template Builder, category "Utility", language English), then put its Content SID (HX…) in
// the env var named next to it. Until a template's SID is set, that WhatsApp message is skipped; email still goes.
// Meta's rules, which these follow: no variable at the very start or end, variables never empty, no line breaks
// inside a variable.

import type { NotificationEvent } from "./notify-events";

export type WhatsAppTemplate = { envVar: string; body: string; sample: Record<string, string> };

export const WHATSAPP_TEMPLATES: Partial<Record<NotificationEvent, WhatsAppTemplate>> = {
  "task.assigned": {
    envVar: "WHATSAPP_TEMPLATE_TASK_ASSIGNED",
    body: "Hello {{1}}, {{2}} has given you a new task on {{3}}:\n{{4}}\nDue: {{5}}\n\nOpen it here: {{6}}\n— Maple Maven Designs",
    sample: { 1: "Chinedu", 2: "Amaka Obi", 3: "LAG-2026-001", 4: "Fix the roof flashing", 5: "12 Dec 2026", 6: "https://ops.example.com/tasks/abc" },
  },
  "task.due_tomorrow": {
    envVar: "WHATSAPP_TEMPLATE_TASK_DUE_TOMORROW",
    body: "Hello {{1}}, a reminder that {{2}} due tomorrow, {{3}}:\n{{4}}\n\nSee the details: {{5}}\n— Maple Maven Designs",
    sample: { 1: "Chinedu", 2: "2 of your tasks are", 3: "12 Dec 2026", 4: "Fix the roof flashing (LAG-2026-001); Order sand (LAG-2026-001)", 5: "https://ops.example.com/tasks" },
  },
  "task.overdue": {
    envVar: "WHATSAPP_TEMPLATE_TASK_OVERDUE",
    body: "Hello {{1}}, {{2}} now overdue:\n{{3}}\n\nPlease update the status, or say what is blocking it: {{4}}\n— Maple Maven Designs",
    sample: { 1: "Chinedu", 2: "your task is", 3: "Fix the roof flashing (LAG-2026-001)", 4: "https://ops.example.com/tasks" },
  },
  "expense.submitted": {
    envVar: "WHATSAPP_TEMPLATE_EXPENSE_SUBMITTED",
    body: "Hello {{1}}, an expense needs your {{2}}:\n{{3}} on {{4}}, {{5}}, logged by {{6}}.\n\nReview it here: {{7}}\n— Maple Maven Designs",
    sample: { 1: "Amaka", 2: "approval", 3: "₦180,000.00", 4: "LAG-2026-001", 5: "Cement, 40 bags", 6: "Chinedu Eze", 7: "https://ops.example.com/expenses/abc" },
  },
  "expense.decided": {
    envVar: "WHATSAPP_TEMPLATE_EXPENSE_DECIDED",
    body: "Hello {{1}}, your expense of {{2}} on {{3}} ({{4}}) was {{5}} by {{6}}.\n\nSee the details: {{7}}\n— Maple Maven Designs",
    sample: { 1: "Chinedu", 2: "₦180,000.00", 3: "LAG-2026-001", 4: "Cement, 40 bags", 5: "approved", 6: "Amaka Obi", 7: "https://ops.example.com/expenses/abc" },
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
    whatsappVars: [first(p.to), phrase, p.date, waVar(list.join("; "), 600), link],
  };
}

export function tasksOverdue(p: { to: string; tasks: TaskLine[]; forPm: boolean }): Message {
  const list = taskList(p.tasks);
  const phrase = countPhrase(p.tasks.length, p.forPm, "is");
  const link = app("/tasks");
  return {
    subject: p.tasks.length === 1 ? `Overdue: ${p.tasks[0].title}` : `${p.tasks.length} tasks are now overdue`,
    text: `Hello ${first(p.to)},\n\n${phrase[0].toUpperCase()}${phrase.slice(1)} now overdue:\n${list.map((l) => `• ${l}`).join("\n")}\n\nPlease update the status, or say what is blocking it:\n${link}${sign}`,
    whatsappVars: [first(p.to), phrase, waVar(list.join("; "), 600), link],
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
    whatsappVars: [first(p.to), need, p.amount, p.projectCode, waVar(p.description, 200), p.by, link],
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
    whatsappVars: [first(p.to), p.amount, p.projectCode, waVar(p.description, 200), p.verdict, p.by, link],
  };
}

/** Fill a template body with its variables, for previews and the console log. */
export function renderTemplate(body: string, vars: string[]): string {
  return body.replace(/\{\{(\d+)\}\}/g, (_m, n: string) => vars[Number(n) - 1] ?? `{{${n}}}`);
}
