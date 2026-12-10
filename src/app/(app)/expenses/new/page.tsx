import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { lagosToday, toDateInput } from "@/lib/format";
import { loggableProjects } from "../expense-input";
import { LogExpenseForm } from "./log-expense-form";

export const metadata: Metadata = { title: "Log expense" };

export default async function LogExpensePage(props: PageProps<"/expenses/new">) {
  const user = await requireUser();
  const query = await props.searchParams;
  const [projects, categories] = await Promise.all([
    db.project.findMany({ where: loggableProjects(user), select: { id: true, code: true, name: true }, orderBy: { code: "asc" } }),
    db.expenseCategory.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const wanted = typeof query.project === "string" ? query.project : "";
  const projectId = projects.some((p) => p.id === wanted) ? wanted : projects.length === 1 ? projects[0].id : "";
  const today = toDateInput(lagosToday(new Date()).start);

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-2.5 text-[13px] text-muted">
        <Link href="/expenses" className="hover:underline">Expenses</Link> / Log
      </nav>
      <h1 className="mb-1 text-[21px]">Log expense</h1>
      <p className="mb-6 max-w-[560px] text-sm text-muted">It goes to the project&apos;s PM or accounts for approval.</p>
      {projects.length === 0 ? (
        <div className="card empty-state max-w-[560px]">
          <h3>No projects to log against</h3>
          <p className="text-sm">
            {user.role === "SITE_STAFF"
              ? "You can log expenses on projects where you have tasks. Ask your PM to add you to one."
              : "There are no open projects in your list yet."}
          </p>
        </div>
      ) : (
        <LogExpenseForm
          initial={{ projectId, categoryId: "", amount: "", spentOn: today, description: "", receiptPath: "", receiptName: "" }}
          projects={projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }))}
          categories={categories.map((c) => ({ value: c.id, label: c.name }))}
          today={today}
        />
      )}
    </>
  );
}
