import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma, ProjectStatus } from "@prisma/client";
import { StatusBadge } from "@/components/status-badge";
import { FolderIcon, PlusIcon, SearchIcon } from "@/components/icons";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { PROJECT_STATUS } from "@/lib/format";
import { formatNairaShort } from "@/lib/money";
import { can, projectScope } from "@/lib/permissions";
import { approvedSpendByProject, budgetFigures } from "@/lib/projects";
import { UrlFilters } from "@/components/url-filters";

export const metadata: Metadata = { title: "Projects" };

// Columns: code, project, site, PM, status, budget, spent, remaining. PMs don't see budgets: no budget or remaining.
const COLS = { "--dt-cols": "1.1fr 1.6fr 0.8fr 0.9fr 0.8fr 0.9fr 0.9fr 0.9fr" } as React.CSSProperties;
const COLS_NO_BUDGET = { "--dt-cols": "1.1fr 1.8fr 0.9fr 1fr 0.9fr 0.9fr" } as React.CSSProperties;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() ?? "";

export default async function ProjectsPage(props: PageProps<"/projects">) {
  // Site staff work from My tasks; budgets and other people's projects aren't theirs to see.
  const user = await requireUser(["DIRECTOR", "PROJECT_MANAGER", "ACCOUNTS"]);
  const params = await props.searchParams;
  const q = one(params.q);
  const site = one(params.site);
  const pm = one(params.pm);
  const statusParam = one(params.status);
  const status = statusParam in PROJECT_STATUS ? (statusParam as ProjectStatus) : "";
  const showPmFilter = user.role !== "PROJECT_MANAGER"; // a PM only ever sees their own
  const showBudget = can.seeBudgets(user);

  const filters: Prisma.ProjectWhereInput[] = [projectScope(user)];
  if (q) filters.push({ OR: [{ name: { contains: q, mode: "insensitive" } }, { code: { contains: q, mode: "insensitive" } }] });
  if (site) filters.push({ siteId: site });
  if (status) filters.push({ status });
  if (pm && showPmFilter) filters.push({ pmId: pm });
  const filtered = filters.length > 1;

  const [projects, totalInScope, sites, pms] = await Promise.all([
    db.project.findMany({
      where: { AND: filters },
      include: { site: { select: { name: true } }, pm: { select: { name: true } } },
      orderBy: [{ site: { name: "asc" } }, { code: "asc" }],
    }),
    db.project.count({ where: projectScope(user) }),
    db.site.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    showPmFilter
      ? db.user.findMany({
          where: { managedProjects: { some: projectScope(user) } },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        })
      : Promise.resolve([]),
  ]);
  const spentBy = await approvedSpendByProject(projects.map((p) => p.id));
  const siteCount = new Set(projects.map((p) => p.siteId)).size;

  return (
    <>
      <div className="mb-4.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-2.5">
          <h1 className="text-[19px]">{user.role === "PROJECT_MANAGER" ? "Your projects" : "All projects"}</h1>
          {projects.length > 0 && (
            <span className="text-[13px] text-muted">
              {projects.length === 1 ? "1 project" : `${projects.length} projects`}
              {siteCount > 1 ? ` across ${siteCount} sites` : ""}
              {filtered ? ` of ${totalInScope}` : ""}
            </span>
          )}
        </div>
        {can.createProject(user) && (
          <Link href="/projects/new" className="btn btn-primary btn-sm">
            <PlusIcon className="icon icon-sm" />
            New project
          </Link>
        )}
      </div>

      {totalInScope > 0 && (
        <UrlFilters
          key={`${q}|${site}|${status}|${pm}`}
          search={{ value: q, placeholder: "Search by name or code", label: "Search projects" }}
          selects={[
            { name: "site", label: "Filter by site", value: site, emptyLabel: "All sites", options: sites.map((x) => ({ value: x.id, label: x.name })) },
            {
              name: "status",
              label: "Filter by status",
              value: status,
              emptyLabel: "All statuses",
              options: Object.entries(PROJECT_STATUS).map(([value, meta]) => ({ value, label: meta.label })),
            },
            ...(showPmFilter
              ? [{ name: "pm", label: "Filter by project manager", value: pm, emptyLabel: "All PMs", options: pms.map((u) => ({ value: u.id, label: u.name })) }]
              : []),
          ]}
        />
      )}

      {projects.length === 0 ? (
        <div className="card empty-state">
          {filtered ? (
            <>
              <SearchIcon className="icon icon-lg mx-auto mb-3" />
              <h3>No projects match these filters</h3>
              <p className="text-sm">
                Try a different site, status or search term, or{" "}
                <Link href="/projects" className="font-semibold text-accent-strong underline">
                  clear the filters
                </Link>
                .
              </p>
            </>
          ) : (
            <>
              <FolderIcon className="icon icon-lg mx-auto mb-3" />
              <h3>No projects yet</h3>
              <p className="text-sm">
                {user.role === "PROJECT_MANAGER"
                  ? "Projects you manage will appear here once a director creates them."
                  : can.createProject(user)
                    ? "Create the first one with “New project”."
                    : "Projects will appear here once a director creates them."}
              </p>
            </>
          )}
        </div>
      ) : (
        <div style={showBudget ? COLS : COLS_NO_BUDGET}>
          <div className="dt-head" aria-hidden="true">
            <span>Code</span>
            <span>Project</span>
            <span>Site</span>
            <span>PM</span>
            <span>Status</span>
            {showBudget && <span>Budget</span>}
            <span>Spent</span>
            {showBudget && <span>Remaining</span>}
          </div>
          <ul className="flex flex-col gap-2.5 min-[900px]:gap-1.5">
            {projects.map((p) => {
              const spent = spentBy.get(p.id) ?? 0n;
              const { remaining, over } = budgetFigures(p.budgetKobo, spent);
              const warn = showBudget && over ? "text-red-fg" : "";
              return (
                <li key={p.id}>
                  <Link href={`/projects/${p.id}`} className="dt-row card-interactive">
                    <span className="dt-cell ds-mono text-[13px] text-muted">{p.code}</span>
                    <span className="dt-cell">
                      <strong className="truncate text-sm">{p.name}</strong>
                    </span>
                    <Cell label="Site">{p.site.name}</Cell>
                    <Cell label="PM">{p.pm.name}</Cell>
                    <Cell label="Status">
                      <StatusBadge meta={PROJECT_STATUS[p.status]} />
                    </Cell>
                    {showBudget && (
                      <Cell label="Budget" num>
                        {formatNairaShort(p.budgetKobo)}
                      </Cell>
                    )}
                    <Cell label="Spent" num className={warn}>
                      {formatNairaShort(spent)}
                    </Cell>
                    {showBudget && (
                      <Cell label="Remaining" num className={warn}>
                        {formatNairaShort(remaining)}
                      </Cell>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}

function Cell({
  label,
  num = false,
  className = "",
  children,
}: {
  label: string;
  num?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span className={`dt-cell text-sm ${num ? "dt-num" : ""} ${className}`}>
      <span className="dt-cell-label font-sans">{label}</span>
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}
