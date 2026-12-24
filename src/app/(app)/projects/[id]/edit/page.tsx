import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { toDateInput } from "@/lib/format";
import { koboToInput } from "@/lib/money";
import { can, projectScope } from "@/lib/permissions";
import { updateProject } from "../../actions";
import { projectFormOptions } from "../../form-options";
import { ProjectForm } from "../../project-form";

export const metadata: Metadata = { title: "Edit project" };

export default async function EditProjectPage(props: PageProps<"/projects/[id]/edit">) {
  const user = await requireUser(["DIRECTOR", "PROJECT_MANAGER"]);
  const { id } = await props.params;
  const project = await db.project.findFirst({ where: { AND: [{ id }, projectScope(user)] } });
  if (!project || !can.planProject(user, project)) notFound();
  const options = await projectFormOptions();

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-2.5 text-[13px] text-muted">
        <Link href="/projects" className="hover:underline">Projects</Link> /{" "}
        <Link href={`/projects/${project.id}`} className="hover:underline">{project.code}</Link> / Edit
      </nav>
      <h1 className="mb-6 text-[21px]">Edit {project.name}</h1>
      <ProjectForm
        action={updateProject.bind(null, project.id)}
        initial={{
          name: project.name,
          code: project.code,
          siteId: project.siteId,
          pmId: project.pmId,
          clientId: project.clientId ?? "",
          newClientName: "",
          status: project.status,
          budget: can.seeBudgets(user) ? koboToInput(project.budgetKobo) : "", // PMs don't see budgets
          startDate: toDateInput(project.startDate),
          endDate: toDateInput(project.endDate),
          description: project.description ?? "",
        }}
        {...options}
        directorFieldsLocked={user.role !== "DIRECTOR"}
        submitLabel="Save changes"
        cancelHref={`/projects/${project.id}`}
      />
    </>
  );
}
