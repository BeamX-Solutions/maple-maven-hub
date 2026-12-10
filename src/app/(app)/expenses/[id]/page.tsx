import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertIcon, CheckIcon, CloseIcon } from "@/components/icons";
import { StatusBadge } from "@/components/status-badge";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { EXPENSE_STATUS, formatDate, formatDateTime, ROLE_LABEL } from "@/lib/format";
import { formatNaira } from "@/lib/money";
import { decideExpense, expenseScope } from "@/lib/permissions";
import { directorLimitKobo } from "@/lib/settings";
import { signedUrls } from "@/lib/storage";
import { DecisionPanel, WithdrawButton } from "./decision-panel";

export const metadata: Metadata = { title: "Expense" };

export default async function ExpensePage(props: PageProps<"/expenses/[id]">) {
  const user = await requireUser();
  const [{ id }, query] = await Promise.all([props.params, props.searchParams]);
  const expense = await db.expense.findFirst({
    where: { AND: [{ id }, expenseScope(user)] },
    include: {
      project: { select: { id: true, code: true, name: true, pmId: true, pm: { select: { name: true } } } },
      category: { select: { name: true } },
      submittedBy: { select: { id: true, name: true } },
      receipts: { orderBy: { createdAt: "asc" } },
      approvals: { orderBy: { createdAt: "asc" }, include: { approver: { select: { name: true } } } },
    },
  });
  if (!expense) notFound();

  const limit = await directorLimitKobo();
  const urls = await signedUrls(expense.receipts.map((r) => r.storagePath));
  const isMine = expense.submittedById === user.id;
  const open = expense.status === "SUBMITTED" || expense.status === "AWAITING_DIRECTOR";
  // Show the decision card only to someone decideExpense would let approve.
  const canDecide = open && decideExpense(user, expense, expense.project, "APPROVED", limit).ok;
  const overLimit = expense.amountKobo > limit;
  const canWithdraw = isMine && expense.status === "SUBMITTED" && expense.approvals.length === 0;

  const explain =
    user.role === "DIRECTOR"
      ? "As a director, approving signs it off fully. There is no further step."
      : overLimit
        ? `This is above the ${formatNaira(limit)} sign-off limit, so after you approve it goes to a director.`
        : "Approving signs it off. It then counts against the project's budget.";

  const lastApproval = expense.approvals.at(-1);
  const waiting =
    expense.status === "AWAITING_DIRECTOR"
      ? `Waiting for a director: ${formatNaira(expense.amountKobo)} is above the ${formatNaira(limit)} sign-off limit.`
      : expense.status === "SUBMITTED"
        ? `Waiting for ${expense.project.pm.name} (PM) or accounts to approve.`
        : null;

  return (
    <div className="max-w-[1000px]">
      <nav aria-label="Breadcrumb" className="mb-3.5 text-[13px] text-muted">
        <Link href="/expenses" className="hover:underline">Expenses</Link> / {expense.project.code}
      </nav>

      {query.logged === "1" && isMine && (
        <p className="alert alert-ok mb-5" role="status">
          <CheckIcon className="icon icon-sm mt-0.5" />
          Expense submitted. You&apos;ll be told when it&apos;s approved or rejected.
        </p>
      )}
      {waiting && (
        <p className="mb-5 flex items-center gap-2.5 rounded-md bg-amber-bg px-3.5 py-3 text-[13.5px] font-semibold text-amber-fg">
          <AlertIcon className="icon icon-sm" />
          {waiting}
        </p>
      )}

      <div className="grid grid-cols-1 gap-7 lg:grid-cols-[1fr_300px]">
        <div className="order-2 flex flex-col gap-5 lg:order-1">
          <section className="card">
            <div className="mb-4 flex items-start justify-between gap-3">
              <h1 className="text-base">{expense.description}</h1>
              <StatusBadge meta={EXPENSE_STATUS[expense.status]} />
            </div>
            <dl className="grid grid-cols-2 gap-4">
              <Fact label="Amount"><span className="ds-mono text-[17px] font-bold">{formatNaira(expense.amountKobo)}</span></Fact>
              <Fact label="Category">{expense.category.name}</Fact>
              <Fact label="Logged by">{isMine ? `${expense.submittedBy.name} (you)` : expense.submittedBy.name}</Fact>
              <Fact label="Date spent">{formatDate(expense.spentOn)}</Fact>
              <Fact label="Project">
                {user.role === "SITE_STAFF" ? (
                  `${expense.project.code} · ${expense.project.name}`
                ) : (
                  <Link href={`/projects/${expense.project.id}?tab=expenses`} className="hover:underline">
                    {expense.project.code} · {expense.project.name}
                  </Link>
                )}
              </Fact>
            </dl>
          </section>

          {canDecide && <DecisionPanel expenseId={expense.id} explain={explain} submitterName={expense.submittedBy.name} />}
          {open && isMine && (
            <section className="card flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted">
                {canWithdraw ? "Made a mistake? You can withdraw it until someone acts on it." : "You logged this, so someone else must approve it."}
              </p>
              {canWithdraw && <WithdrawButton expenseId={expense.id} />}
            </section>
          )}
        </div>

        <div className="order-1 flex flex-col gap-4 lg:order-2">
          {expense.receipts.length === 0 ? (
            <div className="grid aspect-[3/4] max-w-[260px] place-items-center rounded-lg border border-border bg-surface-2 text-sm text-muted">No receipt</div>
          ) : (
            expense.receipts.map((r) => {
              const url = urls.get(r.storagePath);
              return url ? (
                <a key={r.id} href={url} target="_blank" rel="noreferrer" className="block max-w-[300px] overflow-hidden rounded-lg border border-border bg-surface-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt={`Receipt: ${r.fileName}`} className="max-h-[420px] w-full object-contain" />
                  <span className="block border-t border-border bg-surface px-3 py-2 text-xs text-muted">Tap to open full size</span>
                </a>
              ) : (
                <div key={r.id} className="grid aspect-[3/4] max-w-[260px] place-items-center rounded-lg border border-border bg-surface-2 text-xs text-muted">
                  Can&apos;t show {r.fileName}
                </div>
              );
            })
          )}

          <section className="card">
            <h2 className="mb-3.5 text-sm">Approval history</h2>
            <ol className="timeline">
              <Step dot="" who={`${expense.submittedBy.name} logged this expense`} when={formatDateTime(expense.createdAt)} />
              {expense.approvals.map((a) => (
                <Step
                  key={a.id}
                  dot={a.decision === "APPROVED" ? "is-approve" : "is-reject"}
                  icon={a.decision === "APPROVED" ? <CheckIcon className="icon h-3! w-3!" /> : <CloseIcon className="icon h-3! w-3!" />}
                  who={`${a.approver.name} (${a.role === "PROJECT_MANAGER" ? "PM" : ROLE_LABEL[a.role].toLowerCase()}) ${a.decision === "APPROVED" ? "approved" : "rejected"}`}
                  when={formatDateTime(a.createdAt)}
                  note={a.note}
                />
              ))}
              {expense.status === "AWAITING_DIRECTOR" && (
                <Step dot="is-wait" who="Waiting for a director" when={`Since ${formatDate(lastApproval?.createdAt ?? expense.createdAt)}`} />
              )}
              {expense.status === "SUBMITTED" && <Step dot="is-wait" who="Waiting for approval" when={`Since ${formatDate(expense.createdAt)}`} />}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col-reverse gap-0.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="text-sm font-semibold">{children}</dd>
    </div>
  );
}

function Step({ dot, icon, who, when, note }: { dot: string; icon?: React.ReactNode; who: string; when: string; note?: string | null }) {
  return (
    <li className="timeline-step">
      <span className={`timeline-dot ${dot}`} aria-hidden="true">{icon}</span>
      <div>
        <p className="text-[13.5px] font-semibold">{who}</p>
        <p className="text-xs text-muted">{when}</p>
        {note && <p className="mt-2 rounded-sm bg-surface-2 px-3 py-2.5 text-[13px] whitespace-pre-line">{note}</p>}
      </div>
    </li>
  );
}
