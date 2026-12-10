import "server-only";
import type { User } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { parseDateInput } from "@/lib/format";
import { lineNetKobo, parseQuantity, parseVatPercent } from "@/lib/invoice-math";
import { nairaToKobo } from "@/lib/money";
import { projectScope } from "@/lib/permissions";
import { NEW_CLIENT } from "../projects/form-shared";

export type LineValues = { description: string; quantity: string; unitPrice: string };

export type InvoiceFormValues = {
  projectId: string;
  clientId: string;
  newClientName: string;
  newClientEmail: string;
  newClientAddress: string;
  dueDate: string;
  vatPercent: string;
  notes: string;
  lines: LineValues[];
};

/** Keyed by field name, or `lines.<i>.<field>` for a line item, or `lines` for the list as a whole. */
export type InvoiceFormErrors = Record<string, string>;

export type InvoiceInput = {
  projectId: string;
  client: { id: string } | { name: string; email: string | null; address: string | null };
  dueDate: Date;
  vatRateBp: number;
  notes: string | null;
  lines: { description: string; quantity: string; unitPriceKobo: bigint }[];
};

export const MAX_LINES = 100;
const MAX_QTY_HUNDREDTHS = 100_000_000n; // 1,000,000 units
const MAX_PRICE_KOBO = 100_000_000_000n; // ₦1bn a unit

export function readInvoiceValues(formData: FormData): InvoiceFormValues {
  const get = (key: string) => String(formData.get(key) ?? "");
  const all = (key: string) => formData.getAll(key).map(String);
  const descriptions = all("lineDescription");
  const quantities = all("lineQuantity");
  const prices = all("lineUnitPrice");
  return {
    projectId: get("projectId"),
    clientId: get("clientId"),
    newClientName: get("newClientName"),
    newClientEmail: get("newClientEmail"),
    newClientAddress: get("newClientAddress"),
    dueDate: get("dueDate"),
    vatPercent: get("vatPercent"),
    notes: get("notes"),
    lines: descriptions.slice(0, MAX_LINES + 1).map((description, i) => ({
      description,
      quantity: quantities[i] ?? "",
      unitPrice: prices[i] ?? "",
    })),
  };
}

const email = z.email("Enter a valid email address, or leave it blank.");

/** Projects an invoice can be raised on: in the user's scope and not cancelled. */
export function invoiceableProjects(actor: Pick<User, "id" | "role">) {
  return { AND: [projectScope(actor), { status: { not: "CANCELLED" as const } }] };
}

export async function validateInvoice(
  values: InvoiceFormValues,
  actor: Pick<User, "id" | "role">,
): Promise<{ data: InvoiceInput } | { errors: InvoiceFormErrors }> {
  const errors: InvoiceFormErrors = {};

  if (!values.projectId) errors.projectId = "Choose a project.";
  if (!values.clientId) errors.clientId = "Choose who the invoice is for.";

  const isNewClient = values.clientId === NEW_CLIENT;
  const newName = values.newClientName.trim();
  const newEmail = values.newClientEmail.trim().toLowerCase();
  const newAddress = values.newClientAddress.trim();
  if (isNewClient) {
    if (!newName) errors.newClientName = "Enter the client's name.";
    else if (newName.length > 120) errors.newClientName = "Keep the name under 120 characters.";
    if (newEmail && !email.safeParse(newEmail).success) errors.newClientEmail = "Enter a valid email address, or leave it blank.";
    if (newAddress.length > 500) errors.newClientAddress = "Keep the address under 500 characters.";
  }

  const dueDate = values.dueDate ? parseDateInput(values.dueDate) : null;
  if (!values.dueDate) errors.dueDate = "Choose the due date.";
  else if (!dueDate) errors.dueDate = "That isn't a valid date.";

  const vatRateBp = parseVatPercent(values.vatPercent);
  if (vatRateBp === null) errors.vatPercent = "Enter VAT as a percentage from 0 to 100, e.g. 7.5.";

  const notes = values.notes.trim();
  if (notes.length > 2000) errors.notes = "Keep the notes under 2,000 characters.";

  // Rows left completely empty are ignored (the form always offers a blank one).
  const rows = values.lines
    .map((l, index) => ({ ...l, index }))
    .filter((l) => l.description.trim() || l.quantity.trim() || l.unitPrice.trim());
  if (rows.length === 0) errors.lines = "Add at least one line item.";
  if (rows.length > MAX_LINES) errors.lines = `An invoice can have up to ${MAX_LINES} lines.`;

  const lines: InvoiceInput["lines"] = [];
  let net = 0n;
  for (const row of rows) {
    const key = (field: string) => `lines.${row.index}.${field}`;
    const description = row.description.trim();
    if (!description) errors[key("description")] = "Describe the item.";
    else if (description.length > 500) errors[key("description")] = "Keep it under 500 characters.";

    const qty = parseQuantity(row.quantity);
    if (!row.quantity.trim()) errors[key("quantity")] = "Enter a quantity.";
    else if (qty === null) errors[key("quantity")] = "A number, up to 2 decimals.";
    else if (qty <= 0n) errors[key("quantity")] = "More than 0.";
    else if (qty > MAX_QTY_HUNDREDTHS) errors[key("quantity")] = "Too large.";

    let price: bigint | null = null;
    if (!row.unitPrice.trim()) errors[key("unitPrice")] = "Enter a price.";
    else {
      try {
        price = nairaToKobo(row.unitPrice);
        if (price > MAX_PRICE_KOBO) errors[key("unitPrice")] = "Too large. Check the zeros.";
      } catch {
        errors[key("unitPrice")] = "An amount in naira, e.g. 45,000.";
      }
    }

    if (description && qty !== null && qty > 0n && price !== null) {
      lines.push({ description, quantity: `${qty / 100n}.${(qty % 100n).toString().padStart(2, "0")}`, unitPriceKobo: price });
      net += lineNetKobo(qty, price);
    }
  }
  if (!errors.lines && lines.length === rows.length && net === 0n && rows.length > 0) {
    errors.lines = "The invoice total is ₦0. Check the prices.";
  }

  const [project, client] = await Promise.all([
    values.projectId
      ? db.project.findFirst({ where: { AND: [{ id: values.projectId }, invoiceableProjects(actor)] }, select: { id: true } })
      : null,
    values.clientId && !isNewClient ? db.client.findUnique({ where: { id: values.clientId }, select: { id: true } }) : null,
  ]);
  if (values.projectId && !project) errors.projectId = "You can't invoice that project.";
  if (values.clientId && !isNewClient && !client) errors.clientId = "That client wasn't found. Choose another.";

  if (Object.keys(errors).length > 0) return { errors };
  return {
    data: {
      projectId: values.projectId,
      client: isNewClient ? { name: newName, email: newEmail || null, address: newAddress || null } : { id: values.clientId },
      dueDate: dueDate!,
      vatRateBp: vatRateBp!,
      notes: notes || null,
      lines,
    },
  };
}
