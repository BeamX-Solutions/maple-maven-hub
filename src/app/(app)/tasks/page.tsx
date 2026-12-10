import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma, TaskStatus } from "@prisma/client";
import { CheckIcon, PlusIcon, SearchIcon } from "@/components/icons";
import { FlagBadge, StatusBadge } from "@/components/status-badge";
import { UrlFilters } from "@/components/url-filters";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { daysOverdue, formatDate, lagosToday, TASK_STATUS } from "@/lib/format";
import { projectScope, taskScope } from "@/lib/permissions";

export const metadata: Metadata = { title: "Tasks" };

const LIMIT = 200;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() ?? "";
const STATUS_FILTERS = [
  { value: "open", label: "Open (not done)" },
  ...(["TODO", "IN_PROGRESS", "BLOCKED", "DONE"] as const).map((s) => ({ value: s, label: TASK_STATUS[s].label })),
  { value: "all", label: "Any status" },
];

export default async function TasksPage(props: PageProps<"/tasks">) {
  const user = await requireUser();
  const params = await props.searchParams;
  const isStaff = user.role === "SITE_STAFF";
  // "My tasks" by default; office roles can widen it to everything in their scope.
  const who = !isStaff && one(params.who) === "all" ? "all" : "me";
  const statusParam = one(params.status);
  const status = STATUS_FILTERS.some((s) => s.value === statusParam) ? statusParam : "open";
  const q = one(params.q);
  const projectId = one(params.project);
  const canAdd = user.role === "DIRECTOR" || user.role === "PROJECT_MANAGER";

  const filters: Prisma.TaskWhereInput[] = [taskScope(user)];
  if (who === "me") filters.push({ assigneeId: user.id });
  if (projectId) filters.push({ projectId });
  if (q) filters.push({ title: { contains: q, mode: "insensitive" } });
  if (status === "open") filters.push({ status: { not: "DONE" } });
  else if (status !== "all") filters.push({ status: status as TaskStatus });
  const where = { AND: filters };
  const narrowed = Boolean(q || projectId || status !== "open");

  const [tasks, total, projects] = await Promise.all([
    db.task.findMany({
      where,
      orderBy: status === "DONE" ? [{ completedAt: { sort: "desc", nulls: "last" } }] : [{ dueDate: "asc" }, { createdAt: "asc" }],
      take: LIMIT,
      select: {
        id: true,
        title: true,
        status: true,
        dueDate: true,
        completedAt: true,
        project: { select: { code: true } },
        assignee: { select: { id: true, name: true } },
      },
    }),
    db.task.count({ where }),
    // Staff can't open project pages, but can still narrow their list by project.
    db.project.findMany({
      where: isStaff ? { tasks: { some: { assigneeId: user.id } } } : projectScope(user),
      select: { id: true, code: true, name: true },
      orderBy: { code: "asc" },
    }),
  ]);

  const now = new Date();
  const today = lagosToday(now);
  const isOverdue = (t: (typeof tasks)[number]) => t.status !== "DONE" && t.dueDate < today.start;
  // Open work reads best by urgency; any other filter is one plain list.
  const groups =
    status === "open"
      ? [
          { title: "Overdue", items: tasks.filter(isOverdue) },
          { title: "Due today", items: tasks.filter((t) => t.dueDate >= today.start && t.dueDate < today.end) },
          { title: "Coming up", items: tasks.filter((t) => t.dueDate >= today.end) },
        ].filter((g) => g.items.length > 0)
      : [{ title: "", items: tasks }];

  return (
    <>
      <div className="mb-4.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-2.5">
          <h1 className="text-[19px]">{who === "me" ? "My tasks" : "All tasks"}</h1>
          <span className="text-[13px] text-muted">{total === 1 ? "1 task" : `${total} tasks`}</span>
        </div>
        {canAdd && (
          <Link href="/tasks/new" className="btn btn-primary btn-sm">
            <PlusIcon className="icon icon-sm" />
            New task
          </Link>
        )}
      </div>

      <UrlFilters
        key={`${who}|${status}|${q}|${projectId}`}
        search={{ value: q, placeholder: "Search tasks", label: "Search tasks" }}
        selects={[
          ...(isStaff
            ? []
            : [{ name: "who", label: "Whose tasks", value: who, options: [{ value: "me", label: "Assigned to me" }, { value: "all", label: "Everyone's" }] }]),
          { name: "status", label: "Filter by status", value: status, options: STATUS_FILTERS },
          { name: "project", label: "Filter by project", value: projectId, emptyLabel: "All projects", options: projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` })) },
        ]}
      />

      {tasks.length === 0 ? (
        <div className="card empty-state">
          {narrowed ? (
            <>
              <SearchIcon className="icon icon-lg mx-auto mb-3" />
              <h3>No tasks match these filters</h3>
              <p className="text-sm">
                Try another status or project, or{" "}
                <Link href={who === "all" ? "/tasks?who=all" : "/tasks"} className="font-semibold text-accent-strong underline">clear the filters</Link>.
              </p>
            </>
          ) : (
            <>
              <CheckIcon className="icon icon-lg mx-auto mb-3 text-green-fg" />
              <h3>{who === "me" ? "Nothing on your list" : "No open tasks"}</h3>
              <p className="text-sm">
                {who === "me" ? "Tasks given to you will appear here." : "Open tasks across your projects will appear here."}
              </p>
            </>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-7">
          {groups.map((g) => (
            <section key={g.title || "all"} aria-label={g.title || "Tasks"}>
              {g.title && (
                <h2 className={`mb-2.5 flex items-baseline gap-2 text-[15.5px] ${g.title === "Overdue" ? "text-red-fg" : ""}`}>
                  {g.title} <span className="text-[12.5px] font-normal text-muted">{g.items.length}</span>
                </h2>
              )}
              <ul className="flex flex-col gap-2">
                {g.items.map((t) => {
                  const overdue = isOverdue(t);
                  const days = overdue ? daysOverdue(t.dueDate, now) : 0;
                  const when =
                    t.status === "DONE" && t.completedAt
                      ? `done ${formatDate(t.completedAt)}`
                      : overdue
                        ? `${days === 1 ? "1 day" : `${days} days`} overdue`
                        : `due ${formatDate(t.dueDate)}`;
                  return (
                    <li key={t.id}>
                      <Link href={`/tasks/${t.id}`}
                        className="card-interactive flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3.5">
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="text-[14.5px] font-semibold">{t.title}</span>
                          <span className="truncate text-[12.5px] text-muted">
                            {t.project.code}
                            {t.assignee.id !== user.id && ` · ${t.assignee.name}`} · {when}
                          </span>
                        </span>
                        <span className="flex flex-none flex-col items-end gap-1.5">
                          <StatusBadge meta={TASK_STATUS[t.status]} />
                          {overdue && <FlagBadge>Overdue</FlagBadge>}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {total > tasks.length && <p className="text-xs text-muted">Showing the first {tasks.length} of {total}. Narrow the filters to see the rest.</p>}
        </div>
      )}
    </>
  );
}
