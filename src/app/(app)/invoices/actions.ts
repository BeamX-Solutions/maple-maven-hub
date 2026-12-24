"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma, type User } from "@prisma/client";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, lagosToday, parseDateInput, toDateInput } from "@/lib/format";
import { draftNumber, invoiceFigures, nextInvoiceNumber, OPEN_STATUSES, PAYMENT_METHODS, statusFromPayments } from "@/lib/invoices";
import { formatNaira, nairaToKobo } from "@/lib/money";
import { notify } from "@/lib/notify";
import { can, invoiceScope } from "@/lib/permissions";
import { renderInvoicePdf } from "@/lib/pdf/invoice-pdf";
import { invoiceNumbering } from "@/lib/settings";
import { readInvoiceValues, validateInvoice, type InvoiceFormErrors, type InvoiceFormValues, type InvoiceInput } from "./invoice-input";
import { loadInvoicePdfData } from "./pdf-data";

export type InvoiceFormState = {
  errors?: InvoiceFormErrors;
  formError?: string;
  values?: InvoiceFormValues;
  attempt?: number;
};

/** Result of a button on the invoice page: a message to show, good or bad. */
export type InvoiceActionState = { ok?: string; warn?: string; error?: string };

/** Only directors and accounts write invoices; the invoice must also be in their scope. */
async function issuer(): Promise<User> {
  const user = await requireUser();
  if (!can.issueInvoice(user)) redirect("/invoices");
  return user;
}

async function findInScope(user: User, id: string) {
  const scope = invoiceScope(user);
  if (!scope) return null;
  return db.invoice.findFirst({
    where: { AND: [{ id }, scope] },
    include: { client: true, lines: true, payments: { select: { amountKobo: true } } },
  });
}

function clientConnect(client: InvoiceInput["client"]) {
  return "id" in client
    ? { connect: { id: client.id } }
    : { create: { name: client.name, email: client.email, address: client.address } };
}

const lineRows = (lines: InvoiceInput["lines"]) =>
  lines.map((l, order) => ({
    description: l.description,
    quantity: new Prisma.Decimal(l.quantity),
    unitPriceKobo: l.unitPriceKobo,
    isHeading: l.isHeading,
    order,
  }));

// ---------- Drafts ----------

export async function createInvoice(prev: InvoiceFormState, formData: FormData): Promise<InvoiceFormState> {
  const user = await issuer();
  const values = readInvoiceValues(formData);
  const result = await validateInvoice(values, user);
  if ("errors" in result) return { errors: result.errors, values, attempt: (prev.attempt ?? 0) + 1 };
  const d = result.data;

  const invoice = await db.invoice.create({
    data: {
      number: draftNumber(),
      project: { connect: { id: d.projectId } },
      client: clientConnect(d.client),
      dueDate: d.dueDate,
      vatRateBp: d.vatRateBp,
      notes: d.notes,
      createdBy: { connect: { id: user.id } },
      lines: { create: lineRows(d.lines) },
    },
    select: { id: true },
  });
  redirect(`/invoices/${invoice.id}?saved=1`);
}

export async function updateInvoice(id: string, prev: InvoiceFormState, formData: FormData): Promise<InvoiceFormState> {
  const user = await issuer();
  const values = readInvoiceValues(formData);
  const existing = await findInScope(user, id);
  if (!existing) redirect("/invoices");
  if (existing.status !== "DRAFT") return { formError: "This invoice has been issued, so it can't be edited.", values, attempt: (prev.attempt ?? 0) + 1 };

  const result = await validateInvoice(values, user);
  if ("errors" in result) return { errors: result.errors, values, attempt: (prev.attempt ?? 0) + 1 };
  const d = result.data;

  const updated = await db.$transaction(async (tx) => {
    // Guard on DRAFT so an edit can't land on an invoice issued a moment ago.
    const { count } = await tx.invoice.updateMany({
      where: { id, status: "DRAFT" },
      data: { projectId: d.projectId, dueDate: d.dueDate, vatRateBp: d.vatRateBp, notes: d.notes },
    });
    if (count === 0) return false;
    if (!("id" in d.client)) {
      const client = await tx.client.create({ data: { name: d.client.name, email: d.client.email, address: d.client.address } });
      await tx.invoice.update({ where: { id }, data: { clientId: client.id } });
    } else {
      await tx.invoice.update({ where: { id }, data: { clientId: d.client.id } });
    }
    await tx.invoiceLine.deleteMany({ where: { invoiceId: id } });
    await tx.invoiceLine.createMany({ data: lineRows(d.lines).map((l) => ({ ...l, invoiceId: id })) });
    return true;
  });
  if (!updated) return { formError: "This invoice has been issued, so it can't be edited.", values, attempt: (prev.attempt ?? 0) + 1 };
  redirect(`/invoices/${id}?saved=1`);
}

export async function deleteDraft(id: string): Promise<void> {
  const user = await issuer();
  const existing = await findInScope(user, id);
  if (!existing) redirect("/invoices");
  // Issued invoices are voided, never deleted, so numbers stay in sequence.
  await db.invoice.deleteMany({ where: { id, status: "DRAFT" } });
  redirect("/invoices?deleted=1");
}

// ---------- Issue and email ----------

/** Gives the draft its number and today's date, marks it sent, and emails the PDF to the client if they have an email. */
export async function issueInvoice(id: string): Promise<InvoiceActionState> {
  const user = await issuer();
  const inv = await findInScope(user, id);
  if (!inv) return { error: "Invoice not found." };
  if (inv.status !== "DRAFT") return { error: "This invoice has already been issued." };
  const today = lagosToday(new Date());
  if (inv.dueDate < today.start) return { error: "The due date has passed. Edit the draft and set a new one first." };
  if (inv.lines.length === 0) return { error: "Add at least one line item first." };

  const numbering = await invoiceNumbering();
  const year = Number(toDateInput(today.start).slice(0, 4));
  let number: string | null = null;
  for (let attempt = 0; attempt < 3 && !number; attempt++) {
    try {
      number = await db.$transaction(async (tx) => {
        const next = await nextInvoiceNumber(tx, numbering, year);
        const { count } = await tx.invoice.updateMany({
          where: { id, status: "DRAFT" },
          data: { number: next, status: "SENT", issueDate: today.start },
        });
        if (count === 0) throw new AlreadyIssued();
        return next;
      });
    } catch (err) {
      if (err instanceof AlreadyIssued) return { error: "Someone else issued this invoice a moment ago." };
      // Two invoices issued at the same instant can pick the same number: try again with the next one.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") continue;
      throw err;
    }
  }
  if (!number) return { error: "Couldn't assign an invoice number. Try again." };

  const sent = await emailInvoice(id);
  refresh();
  return { ...sent, ok: `Invoice ${number} issued.${sent.ok ? ` ${sent.ok}` : ""}` };
}

class AlreadyIssued extends Error {}

/** Email the PDF again, e.g. after a payment or when the client asks for another copy. */
export async function resendInvoice(id: string): Promise<InvoiceActionState> {
  const user = await issuer();
  const inv = await findInScope(user, id);
  if (!inv) return { error: "Invoice not found." };
  if (inv.status === "DRAFT" || inv.status === "VOID") return { error: "Only issued invoices can be emailed." };
  const result = await emailInvoice(id);
  refresh();
  return result;
}

async function emailInvoice(id: string): Promise<InvoiceActionState> {
  const data = await loadInvoicePdfData(id);
  if (!data) return { error: "Invoice not found." };
  const to = data.client.email;
  if (!to) return { warn: `${data.client.name} has no email address. Add one under Bill to, or download the PDF and send it yourself.` };

  const pdf = await renderInvoicePdf(data);
  const balanceLine = data.totals.paid > 0n ? `Balance due: ${formatNaira(data.totals.balance)}` : `Amount due: ${formatNaira(data.totals.gross)}`;
  const [delivery] = await notify(
    "invoice.sent",
    { email: to },
    {
      subject: `Invoice ${data.number} from Maple Maven Designs`,
      text: [
        `Dear ${data.client.name},`,
        "",
        `Please find attached invoice ${data.number} for ${data.project.code} · ${data.project.name}.`,
        balanceLine,
        `Due date: ${formatDate(data.dueDate)}`,
        "",
        "Thank you,",
        "Maple Maven Designs",
      ].join("\n"),
      attachments: [{ filename: `${data.number}.pdf`, content: pdf, contentType: "application/pdf" }],
    },
  );
  if (!delivery || delivery.status === "FAILED") {
    return { error: `Couldn't email ${to}${delivery?.error ? ` (${delivery.error})` : ""}. Download the PDF and send it yourself.` };
  }
  if (delivery.simulated) return { warn: `Email isn't set up yet, so nothing was sent to ${to}. Download the PDF and send it yourself for now.` };
  return { ok: `Emailed to ${to}.` };
}

// ---------- Void ----------

export async function voidInvoice(id: string): Promise<InvoiceActionState> {
  const user = await issuer();
  const inv = await findInScope(user, id);
  if (!inv) return { error: "Invoice not found." };
  if (!OPEN_STATUSES.includes(inv.status)) return { error: "Only an issued, unpaid invoice can be voided." };
  const { count } = await db.invoice.updateMany({
    where: { id, status: { in: OPEN_STATUSES }, payments: { none: {} } },
    data: { status: "VOID" },
  });
  if (count === 0) return { error: "This invoice has payments recorded. Delete them first if they were a mistake." };
  refresh();
  return { ok: "Invoice voided. Its number stays used, so the sequence has no gaps." };
}

// ---------- Payments ----------

export type PaymentFormValues = { amount: string; paidOn: string; method: string; reference: string };
export type PaymentFormState = {
  errors?: Partial<Record<keyof PaymentFormValues, string>>;
  formError?: string;
  values?: PaymentFormValues;
  attempt?: number;
  ok?: string;
};

export async function recordPayment(invoiceId: string, prev: PaymentFormState, formData: FormData): Promise<PaymentFormState> {
  const user = await requireUser();
  if (!can.recordPayment(user)) return { formError: "Only accounts or a director can record payments." };
  const get = (k: string) => String(formData.get(k) ?? "").trim();
  const values: PaymentFormValues = { amount: get("amount"), paidOn: get("paidOn"), method: get("method"), reference: get("reference") };
  const fail = (s: Omit<PaymentFormState, "values" | "attempt">): PaymentFormState => ({ ...s, values, attempt: (prev.attempt ?? 0) + 1 });

  const inv = await findInScope(user, invoiceId);
  if (!inv) return fail({ formError: "Invoice not found." });
  if (!OPEN_STATUSES.includes(inv.status)) {
    return fail({ formError: inv.status === "PAID" ? "This invoice is already paid in full." : "Payments can only be recorded on issued invoices." });
  }

  const errors: PaymentFormState["errors"] = {};
  let amountKobo = 0n;
  try {
    amountKobo = nairaToKobo(values.amount);
    if (amountKobo <= 0n) errors.amount = "Enter an amount above ₦0.";
  } catch {
    errors.amount = values.amount ? "Enter an amount in naira, e.g. 1,500,000." : "Enter the amount received.";
  }
  const { balance } = invoiceFigures(inv);
  if (!errors.amount && amountKobo > balance) errors.amount = `That's more than the ${formatNaira(balance)} still owed.`;
  const paidOn = parseDateInput(values.paidOn);
  if (!values.paidOn) errors.paidOn = "Choose the date it was received.";
  else if (!paidOn) errors.paidOn = "That isn't a valid date.";
  else if (paidOn >= lagosToday(new Date()).end) errors.paidOn = "The date can't be in the future.";
  if (values.method && !(PAYMENT_METHODS as readonly string[]).includes(values.method)) errors.method = "Choose a method from the list.";
  if (values.reference.length > 100) errors.reference = "Keep the reference under 100 characters.";
  if (Object.keys(errors).length > 0) return fail({ errors });

  const saved = await db.$transaction(async (tx) => {
    // Re-read inside the transaction: another payment may have landed since the form opened.
    const fresh = await tx.invoice.findUnique({ where: { id: invoiceId }, include: { lines: true, payments: { select: { amountKobo: true } } } });
    if (!fresh || !OPEN_STATUSES.includes(fresh.status)) return "closed" as const;
    const figures = invoiceFigures(fresh);
    if (amountKobo > figures.balance) return "over" as const;
    await tx.payment.create({
      data: { invoiceId, amountKobo, paidOn: paidOn!, method: values.method || null, reference: values.reference || null, recordedById: user.id },
    });
    await tx.invoice.update({ where: { id: invoiceId }, data: { status: statusFromPayments(figures.gross, figures.paid + amountKobo) } });
    return figures.balance - amountKobo;
  });
  if (saved === "closed") return fail({ formError: "This invoice was closed a moment ago. Reload the page." });
  if (saved === "over") return fail({ errors: { amount: "Another payment was recorded meanwhile; this is now more than what's owed. Reload the page." } });

  refresh();
  return { ok: saved === 0n ? `${formatNaira(amountKobo)} recorded. The invoice is paid in full.` : `${formatNaira(amountKobo)} recorded. ${formatNaira(saved)} still owed.`, attempt: (prev.attempt ?? 0) + 1 };
}

/** Undo a payment entered by mistake. */
export async function deletePayment(paymentId: string): Promise<InvoiceActionState> {
  const user = await requireUser();
  if (!can.recordPayment(user)) return { error: "Only accounts or a director can change payments." };
  const payment = await db.payment.findUnique({ where: { id: paymentId }, select: { invoiceId: true } });
  if (!payment || !(await findInScope(user, payment.invoiceId))) return { error: "Payment not found." };

  const result = await db.$transaction(async (tx) => {
    const inv = await tx.invoice.findUnique({ where: { id: payment.invoiceId }, include: { lines: true, payments: { select: { id: true, amountKobo: true } } } });
    if (!inv || inv.status === "VOID" || inv.status === "DRAFT") return false;
    await tx.payment.delete({ where: { id: paymentId } });
    const remaining = inv.payments.filter((p) => p.id !== paymentId);
    const { gross } = invoiceFigures({ ...inv, payments: remaining });
    const paid = remaining.reduce((s, p) => s + p.amountKobo, 0n);
    await tx.invoice.update({ where: { id: inv.id }, data: { status: statusFromPayments(gross, paid) } });
    return true;
  });
  if (!result) return { error: "This payment can't be removed." };
  refresh();
  return { ok: "Payment removed." };
}

// ---------- Client details ----------

export type ClientFormValues = { name: string; email: string; phone: string; address: string };
export type ClientFormState = { errors?: Partial<Record<keyof ClientFormValues, string>>; values?: ClientFormValues; attempt?: number; ok?: boolean };

const clientSchema = z.object({
  name: z.string().trim().min(1, "Enter the client's name.").max(120, "Keep it under 120 characters."),
  email: z.union([z.literal(""), z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address, or leave it blank."))]),
  phone: z.string().trim().max(40, "Keep it under 40 characters."),
  address: z.string().trim().max(500, "Keep it under 500 characters."),
});

/** Edit the invoice's client (shared by all their projects and invoices). */
export async function saveClientDetails(invoiceId: string, prev: ClientFormState, formData: FormData): Promise<ClientFormState> {
  const user = await issuer();
  const get = (k: string) => String(formData.get(k) ?? "");
  const values: ClientFormValues = { name: get("name"), email: get("email").trim(), phone: get("phone"), address: get("address") };
  const inv = await findInScope(user, invoiceId);
  if (!inv) return { errors: { name: "Invoice not found." }, values, attempt: (prev.attempt ?? 0) + 1 };

  const parsed = clientSchema.safeParse(values);
  if (!parsed.success) {
    const errors: ClientFormState["errors"] = {};
    for (const issue of parsed.error.issues) errors[issue.path[0] as keyof ClientFormValues] ??= issue.message;
    return { errors, values, attempt: (prev.attempt ?? 0) + 1 };
  }
  const c = parsed.data;
  await db.client.update({
    where: { id: inv.clientId },
    data: { name: c.name, email: c.email || null, phone: c.phone || null, address: c.address || null },
  });
  refresh();
  return { ok: true, attempt: (prev.attempt ?? 0) + 1 };
}
