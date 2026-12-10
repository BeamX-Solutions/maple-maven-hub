import type { BadgeTone } from "@/lib/format";

/** A status pill. Pass the meta from PROJECT_STATUS, TASK_STATUS, EXPENSE_STATUS or INVOICE_STATUS. */
export function StatusBadge({ meta }: { meta: { label: string; tone: BadgeTone } }) {
  return <span className={`badge badge-${meta.tone}`}>{meta.label}</span>;
}

/** The red outline flag layered on top of a status: "Overdue", "Over budget". */
export function FlagBadge({ children }: { children: React.ReactNode }) {
  return <span className="badge badge-outline">{children}</span>;
}
