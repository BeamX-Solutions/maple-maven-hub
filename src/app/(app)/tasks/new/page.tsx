import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { createTask } from "../actions";
import { taskFormOptions } from "../form-options";
import { TaskForm } from "../task-form";

export const metadata: Metadata = { title: "New task" };

export default async function NewTaskPage(props: PageProps<"/tasks/new">) {
  const user = await requireUser(["DIRECTOR", "PROJECT_MANAGER"]); // can.assignTasks, per project
  const query = await props.searchParams;
  const options = await taskFormOptions(user);
  // ?project=<id> from a project's Tasks tab preselects it, if it's one they can plan.
  const wanted = typeof query.project === "string" ? query.project : "";
  const projectId = options.projects.some((p) => p.value === wanted) ? wanted : options.projects.length === 1 ? options.projects[0].value : "";
  const back = projectId ? `/projects/${projectId}?tab=tasks` : "/tasks";

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-2.5 text-[13px] text-muted">
        <Link href="/tasks" className="hover:underline">Tasks</Link> / New
      </nav>
      <h1 className="mb-6 text-[21px]">New task</h1>
      {options.projects.length === 0 ? (
        <div className="card empty-state max-w-[560px]">
          <h3>No open projects to add tasks to</h3>
          <p className="text-sm">
            {user.role === "DIRECTOR" ? "Create a project first." : "Tasks are added to projects you manage. A director can make you PM of one."}
          </p>
        </div>
      ) : (
        <TaskForm
          action={createTask}
          initial={{ projectId, phaseId: "", title: "", description: "", assigneeId: "", dueDate: "" }}
          {...options}
          submitLabel="Create task"
          cancelHref={back}
        />
      )}
    </>
  );
}
