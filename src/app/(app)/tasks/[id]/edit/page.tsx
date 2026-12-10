import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { toDateInput } from "@/lib/format";
import { can, taskScope } from "@/lib/permissions";
import { deleteTask, updateTask } from "../../actions";
import { taskFormOptions } from "../../form-options";
import { TaskForm } from "../../task-form";
import { DeleteTaskButton } from "./delete-task";

export const metadata: Metadata = { title: "Edit task" };

export default async function EditTaskPage(props: PageProps<"/tasks/[id]/edit">) {
  const user = await requireUser(["DIRECTOR", "PROJECT_MANAGER"]);
  const { id } = await props.params;
  const task = await db.task.findFirst({
    where: { AND: [{ id }, taskScope(user)] },
    include: { project: { select: { pmId: true } } },
  });
  if (!task || !can.planProject(user, task.project)) notFound();
  const options = await taskFormOptions(user, task.projectId);

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-2.5 text-[13px] text-muted">
        <Link href="/tasks" className="hover:underline">Tasks</Link> /{" "}
        <Link href={`/tasks/${task.id}`} className="hover:underline">{task.title}</Link> / Edit
      </nav>
      <h1 className="mb-6 text-[21px]">Edit task</h1>
      <div className="flex flex-col gap-8">
        <TaskForm
          action={updateTask.bind(null, task.id)}
          initial={{
            projectId: task.projectId,
            phaseId: task.phaseId ?? "",
            title: task.title,
            description: task.description ?? "",
            assigneeId: task.assigneeId,
            dueDate: toDateInput(task.dueDate),
          }}
          {...options}
          submitLabel="Save changes"
          cancelHref={`/tasks/${task.id}`}
        />
        <section className="max-w-[560px] border-t border-border pt-6">
          <h2 className="mb-1 text-[15.5px]">Delete this task</h2>
          <p className="mb-3 text-sm text-muted">Its comments and photos are deleted too. This can&apos;t be undone.</p>
          <DeleteTaskButton action={deleteTask.bind(null, task.id)} title={task.title} />
        </section>
      </div>
    </>
  );
}
