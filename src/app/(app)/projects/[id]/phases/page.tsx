import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { can, projectScope } from "@/lib/permissions";
import { loadPhases } from "./data";
import { AddPhase, PhaseCard } from "./planner";

export const metadata: Metadata = { title: "Phases & milestones" };

export default async function PlanPhasesPage(props: PageProps<"/projects/[id]/phases">) {
  const user = await requireUser(["DIRECTOR", "PROJECT_MANAGER"]);
  const { id } = await props.params;
  const project = await db.project.findFirst({
    where: { AND: [{ id }, projectScope(user)] },
    select: { id: true, code: true, name: true, pmId: true, startDate: true, endDate: true },
  });
  if (!project || !can.planProject(user, project)) notFound();
  const phases = await loadPhases(project.id);
  const back = `/projects/${project.id}?tab=phases`;

  return (
    <div className="max-w-[760px]">
      <nav aria-label="Breadcrumb" className="mb-2.5 text-[13px] text-muted">
        <Link href="/projects" className="hover:underline">Projects</Link> /{" "}
        <Link href={back} className="hover:underline">{project.code}</Link> / Phases & milestones
      </nav>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="mb-1 text-[21px]">Phases & milestones</h1>
          <p className="text-sm text-muted">
            {project.name} · {formatDate(project.startDate)} – {formatDate(project.endDate)}
          </p>
        </div>
        <Link href={back} className="btn btn-secondary btn-sm">Done</Link>
      </div>

      {phases.length === 0 && (
        <p className="mb-4 text-sm text-muted">
          Break the project into phases (for example foundation, superstructure, finishing), then add the milestones that mark
          progress in each. Tick milestones off as they&apos;re reached.
        </p>
      )}

      <div className="flex flex-col gap-4">
        {phases.length > 0 && (
          <ol className="flex flex-col gap-4">
            {phases.map((phase, i) => (
              <PhaseCard key={phase.id} projectId={project.id} phase={phase} index={i} count={phases.length} />
            ))}
          </ol>
        )}
        <AddPhase projectId={project.id} startOpen={phases.length === 0} />
      </div>
    </div>
  );
}
