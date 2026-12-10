import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PencilIcon } from "@/components/icons";
import { FlagBadge, StatusBadge } from "@/components/status-badge";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { daysOverdue, formatDate, formatDateTime, initials, lagosToday, TASK_STATUS } from "@/lib/format";
import { can, taskScope } from "@/lib/permissions";
import { signedUrls } from "@/lib/storage";
import { CommentForm, DeleteCommentButton } from "./comments";
import { TaskPhotos, type PhotoView } from "./photos";
import { StatusPicker } from "./status-picker";

export const metadata: Metadata = { title: "Task" };

export default async function TaskPage(props: PageProps<"/tasks/[id]">) {
  const user = await requireUser();
  const { id } = await props.params;
  // Out of scope looks the same as missing.
  const task = await db.task.findFirst({
    where: { AND: [{ id }, taskScope(user)] },
    include: {
      project: { select: { id: true, code: true, name: true, pmId: true } },
      phase: { select: { name: true } },
      assignee: { select: { id: true, name: true } },
      createdBy: { select: { name: true } },
      comments: { orderBy: { createdAt: "asc" }, include: { author: { select: { id: true, name: true } } } },
      attachments: { orderBy: { createdAt: "asc" }, include: { uploadedBy: { select: { name: true } } } },
    },
  });
  if (!task) notFound();

  const canPlan = can.planProject(user, task.project);
  const canWork = can.workOnTask(user, task, task.project);
  const canSeeProject = user.role !== "SITE_STAFF";
  const now = new Date();
  const overdue = task.status !== "DONE" && task.dueDate < lagosToday(now).start;
  const days = overdue ? daysOverdue(task.dueDate, now) : 0;

  const urls = await signedUrls(task.attachments.map((a) => a.storagePath));
  const photos: PhotoView[] = task.attachments.map((a) => ({
    id: a.id,
    url: urls.get(a.storagePath) ?? null,
    fileName: a.fileName,
    caption: `Added by ${a.uploadedBy.name}, ${formatDateTime(a.createdAt)}`,
    canDelete: a.uploadedById === user.id || canPlan,
  }));

  return (
    <div className="max-w-[760px]">
      <nav aria-label="Breadcrumb" className="mb-2.5 text-[13px] text-muted">
        <Link href="/tasks" className="hover:underline">Tasks</Link> /{" "}
        {canSeeProject ? (
          <Link href={`/projects/${task.project.id}?tab=tasks`} className="hover:underline">{task.project.code}</Link>
        ) : (
          task.project.code
        )}
      </nav>

      <div className="mb-4.5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="mb-2 text-[21px]">{task.title}</h1>
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge meta={TASK_STATUS[task.status]} />
            {overdue && <FlagBadge>{days === 1 ? "1 day overdue" : `${days} days overdue`}</FlagBadge>}
          </div>
        </div>
        {canPlan && (
          <Link href={`/tasks/${task.id}/edit`} className="btn btn-secondary btn-sm">
            <PencilIcon className="icon icon-sm" />
            Edit
          </Link>
        )}
      </div>

      <dl className="card facts-grid mb-5">
        <Fact label="Project" value={`${task.project.code} · ${task.project.name}`} />
        <Fact label="Phase" value={task.phase?.name ?? "None"} muted={!task.phase} />
        <Fact label="Assigned to" value={task.assignee.id === user.id ? `${task.assignee.name} (you)` : task.assignee.name} />
        <Fact
          label={task.status === "DONE" && task.completedAt ? "Done" : "Due"}
          value={formatDate(task.status === "DONE" && task.completedAt ? task.completedAt : task.dueDate)}
          warn={overdue}
        />
      </dl>

      <div className="flex flex-col gap-5">
        {canWork && (
          <section className="card" aria-labelledby="status-heading">
            <h2 id="status-heading" className="mb-3 text-[14.5px]">Status</h2>
            <StatusPicker taskId={task.id} status={task.status} />
            {task.status === "BLOCKED" && (
              <p className="field-help">Say what&apos;s blocking it in a comment, so the PM can help.</p>
            )}
          </section>
        )}

        <section className="card" aria-labelledby="details-heading">
          <h2 id="details-heading" className="mb-2.5 text-[14.5px]">Details</h2>
          {task.description ? (
            <p className="text-sm leading-relaxed whitespace-pre-line">{task.description}</p>
          ) : (
            <p className="text-sm text-muted">No details added.</p>
          )}
          <p className="mt-3 text-xs text-muted">
            Added by {task.createdBy.name}, {formatDate(task.createdAt)}
          </p>
        </section>

        <section className="card" aria-labelledby="photos-heading">
          <h2 id="photos-heading" className="mb-3 text-[14.5px]">
            Photos{photos.length > 0 && <span className="font-normal text-muted"> · {photos.length}</span>}
          </h2>
          <TaskPhotos taskId={task.id} photos={photos} canAdd={canWork} />
        </section>

        <section className="card" aria-labelledby="comments-heading">
          <h2 id="comments-heading" className="mb-3 text-[14.5px]">
            Comments{task.comments.length > 0 && <span className="font-normal text-muted"> · {task.comments.length}</span>}
          </h2>
          {task.comments.length > 0 ? (
            <ol className="mb-4 flex flex-col gap-4">
              {task.comments.map((c) => (
                <li key={c.id} className="flex gap-3">
                  <span className="avatar h-8! w-8! text-xs!" aria-hidden="true">{initials(c.author.name)}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-[13px]">
                        <strong>{c.author.name}</strong> <span className="text-xs text-muted">{formatDateTime(c.createdAt)}</span>
                      </p>
                      {c.author.id === user.id && <DeleteCommentButton commentId={c.id} />}
                    </div>
                    <p className="text-sm leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]">{c.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mb-4 text-sm text-muted">No comments yet.</p>
          )}
          {can.commentOnTask(user) && <CommentForm taskId={task.id} />}
        </section>
      </div>
    </div>
  );
}

function Fact({ label, value, muted = false, warn = false }: { label: string; value: string; muted?: boolean; warn?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col-reverse gap-0.5">
      <dt className="fact-k">{label}</dt>
      <dd className={`fact-v ${muted ? "font-normal! text-muted" : ""} ${warn ? "text-red-fg" : ""}`}>{value}</dd>
    </div>
  );
}
