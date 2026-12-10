import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { lagosToday, toDateInput } from "@/lib/format";
import { createProject } from "../actions";
import { projectFormOptions } from "../form-options";
import { ProjectForm } from "../project-form";

export const metadata: Metadata = { title: "New project" };

export default async function NewProjectPage() {
  await requireUser(["DIRECTOR"]); // can.createProject
  const options = await projectFormOptions();

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-2.5 text-[13px] text-muted">
        <Link href="/projects" className="hover:underline">Projects</Link> / New
      </nav>
      <h1 className="mb-1 text-[21px]">New project</h1>
      <p className="mb-6 text-sm text-muted">Phases, milestones and tasks are added after the project is created.</p>
      <ProjectForm
        action={createProject}
        initial={{
          name: "",
          code: "",
          siteId: options.sites.length === 1 ? options.sites[0].value : "",
          pmId: "",
          clientId: "",
          newClientName: "",
          status: "PLANNING",
          budget: "",
          startDate: toDateInput(lagosToday(new Date()).start),
          endDate: "",
          description: "",
        }}
        {...options}
        submitLabel="Create project"
        cancelHref="/projects"
      />
    </>
  );
}
