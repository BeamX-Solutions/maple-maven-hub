import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { User } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, PROJECT_STATUS } from "@/lib/format";
import { StatusBadge } from "@/components/status-badge";
import { can, invoiceScope, projectScope } from "@/lib/permissions";
import { ExpensesTab, InvoicesTab, OverviewTab, PhasesTab, TabSkeleton, TasksTab } from "./tabs";

const OFFICE_ROLES: User["role"][] = ["DIRECTOR", "PROJECT_MANAGER", "ACCOUNTS"];

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "phases", label: "Phases & milestones" },
  { key: "tasks", label: "Tasks" },
  { key: "expenses", label: "Expenses" },
  { key: "invoices", label: "Invoices" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

async function findProject(id: string, user: User) {
  return db.project.findFirst({
    where: { AND: [{ id }, projectScope(user)] },
    include: {
      site: { select: { name: true } },
      pm: { select: { name: true } },
      client: { select: { name: true } },
    },
  });
}

export async function generateMetadata(props: PageProps<"/projects/[id]">): Promise<Metadata> {
  const user = await requireUser(OFFICE_ROLES);
  const project = await findProject((await props.params).id, user);
  return { title: project ? project.name : "Project not found" };
}

export default async function ProjectPage(props: PageProps<"/projects/[id]">) {
  const user = await requireUser(OFFICE_ROLES);
  const [{ id }, query] = await Promise.all([props.params, props.searchParams]);
  // Out of scope looks the same as missing: a PM can't probe for other PMs' project ids.
  const project = await findProject(id, user);
  if (!project) notFound();

  const tabs = TABS.filter((t) => t.key !== "invoices" || invoiceScope(user) !== null);
  const requested = typeof query.tab === "string" ? query.tab : "";
  const tab: TabKey = tabs.find((t) => t.key === requested)?.key ?? "overview";

  return (
    <>
      <div className="mb-5.5">
        <nav aria-label="Breadcrumb" className="mb-2.5 text-[13px] text-muted">
          <Link href="/projects" className="hover:underline">
            Projects
          </Link>{" "}
          / {project.site.name} / {project.code}
        </nav>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <span className="ds-mono text-[13px] text-muted">{project.code}</span>
            <h1 className="text-[21px]">{project.name}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge meta={PROJECT_STATUS[project.status]} />
            {can.planProject(user, project) && (
              <Link href={`/projects/${project.id}/edit`} className="btn btn-secondary btn-sm">
                Edit
              </Link>
            )}
          </div>
        </div>

        <dl className="card facts-grid mt-4.5">
          <Fact label="Site" value={project.site.name} />
          <Fact label="Client" value={project.client?.name ?? "Not set"} muted={!project.client} />
          <Fact label="Project manager" value={project.pm.name} />
          <Fact label="Timeline" value={`${formatDate(project.startDate)} – ${formatDate(project.endDate)}`} wrap />
        </dl>
      </div>

      <nav className="tabs" aria-label="Project sections">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={t.key === "overview" ? `/projects/${project.id}` : `/projects/${project.id}?tab=${t.key}`}
            className="tab-btn"
            aria-current={t.key === tab ? "page" : undefined}
            scroll={false}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      <section className="pt-5" aria-label={tabs.find((t) => t.key === tab)?.label}>
        <Suspense key={tab} fallback={<TabSkeleton />}>
          {tab === "overview" && <OverviewTab project={project} showBudget={can.seeBudgets(user)} />}
          {tab === "phases" && <PhasesTab projectId={project.id} canPlan={can.planProject(user, project)} />}
          {tab === "tasks" && <TasksTab projectId={project.id} user={user} canPlan={can.planProject(user, project)} />}
          {tab === "expenses" && <ExpensesTab projectId={project.id} user={user} />}
          {tab === "invoices" && <InvoicesTab projectId={project.id} user={user} />}
        </Suspense>
      </section>
    </>
  );
}

function Fact({ label, value, muted = false, wrap = false }: { label: string; value: string; muted?: boolean; wrap?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col-reverse gap-0.5">
      <dt className="fact-k">{label}</dt>
      <dd className={`fact-v ${wrap ? "" : "truncate"} ${muted ? "font-normal! text-muted" : ""}`}>{value}</dd>
    </div>
  );
}
