import "server-only";
import type { InvoiceStatus, Prisma, User } from "@prisma/client";
import { INVOICE_STATUS } from "@/lib/format";
import { statusWhere } from "@/lib/invoices";
import { invoiceScope } from "@/lib/permissions";

export type InvoiceFilters = { q: string; project: string; client: string; status: string };

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() ?? "";

export function readInvoiceFilters(params: Params): InvoiceFilters {
  const status = one(params.status);
  return {
    q: one(params.q),
    project: one(params.project),
    client: one(params.client),
    status: status in INVOICE_STATUS || status === "open" ? status : "",
  };
}

/** The list's filters as a Prisma filter, inside the user's invoice scope. Shared by the page and the CSV export. */
export function invoiceWhere(user: Pick<User, "id" | "role">, f: InvoiceFilters, todayStart: Date): Prisma.InvoiceWhereInput {
  const and: Prisma.InvoiceWhereInput[] = [invoiceScope(user) ?? { id: "none" }];
  if (f.q) {
    and.push({
      OR: [
        { number: { contains: f.q, mode: "insensitive" } },
        { client: { name: { contains: f.q, mode: "insensitive" } } },
        { project: { code: { contains: f.q, mode: "insensitive" } } },
        { project: { name: { contains: f.q, mode: "insensitive" } } },
      ],
    });
  }
  if (f.project) and.push({ projectId: f.project });
  if (f.client) and.push({ clientId: f.client });
  if (f.status === "open") and.push({ status: { in: ["SENT", "PART_PAID", "OVERDUE"] } });
  else if (f.status) and.push(statusWhere(f.status as InvoiceStatus, todayStart));
  return { AND: and };
}

export function filtersToQuery(f: InvoiceFilters): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : "";
}
