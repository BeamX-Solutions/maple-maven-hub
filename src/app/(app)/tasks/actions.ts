"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { TaskStatus, User } from "@prisma/client";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { taskAssigned } from "@/lib/messages";
import { notify } from "@/lib/notify";
import { can, taskScope } from "@/lib/permissions";
import { createUploadTicket, IMAGE_TYPES, MAX_UPLOAD_BYTES, objectInfo, removeObjects, type UploadTicket } from "@/lib/storage";
import { readTaskValues, validateTask, type TaskFormErrors, type TaskFormValues } from "./task-input";

export type TaskFormState = {
  errors?: TaskFormErrors;
  formError?: string;
  values?: TaskFormValues;
  /** Bumped on every failed submit so the form re-mounts with what was typed. */
  attempt?: number;
};

/** A task the user can see (taskScope), with what the permission checks need. Null if missing or out of scope. */
async function findTask(user: User, taskId: string) {
  return db.task.findFirst({
    where: { AND: [{ id: taskId }, taskScope(user)] },
    include: { project: { select: { id: true, code: true, pmId: true } } },
  });
}

/** Tell the assignee about a new or reassigned task, after the response is sent (so saving never waits on it). */
function notifyAssigned(taskId: string, by: Pick<User, "id" | "name">) {
  after(async () => {
    const task = await db.task.findUnique({
      where: { id: taskId },
      include: { assignee: true, project: { select: { code: true, name: true } } },
    });
    if (!task || task.assignee.id === by.id || !task.assignee.active) return; // no message for giving yourself a task
    await notify(
      "task.assigned",
      { userId: task.assignee.id, phone: task.assignee.phone, email: task.assignee.email },
      taskAssigned({
        to: task.assignee.name,
        by: by.name,
        projectCode: task.project.code,
        projectName: task.project.name,
        title: task.title,
        due: formatDate(task.dueDate),
        taskId: task.id,
      }),
    );
  });
}

// ---------- Create / edit / delete ----------

export async function createTask(prev: TaskFormState, formData: FormData): Promise<TaskFormState> {
  const user = await requireUser(["DIRECTOR", "PROJECT_MANAGER"]);
  const values = readTaskValues(formData);
  const result = await validateTask(values, user);
  if ("errors" in result) return { errors: result.errors, values, attempt: (prev.attempt ?? 0) + 1 };

  const task = await db.task.create({ data: { ...result.data, createdById: user.id }, select: { id: true } });
  notifyAssigned(task.id, user);
  redirect(`/tasks/${task.id}`);
}

export async function updateTask(taskId: string, prev: TaskFormState, formData: FormData): Promise<TaskFormState> {
  const user = await requireUser(["DIRECTOR", "PROJECT_MANAGER"]);
  const values = readTaskValues(formData);
  const fail = (s: Pick<TaskFormState, "errors" | "formError">) => ({ ...s, values, attempt: (prev.attempt ?? 0) + 1 });

  const task = await findTask(user, taskId);
  if (!task || !can.planProject(user, task.project)) return fail({ formError: "You can't edit this task." });
  const result = await validateTask(values, user); // also checks the (possibly new) project is theirs to plan
  if ("errors" in result) return fail({ errors: result.errors });

  await db.task.update({ where: { id: task.id }, data: result.data });
  if (result.data.assigneeId !== task.assigneeId) notifyAssigned(task.id, user);
  redirect(`/tasks/${task.id}`);
}

export async function deleteTask(taskId: string): Promise<void> {
  const user = await requireUser(["DIRECTOR", "PROJECT_MANAGER"]);
  const task = await findTask(user, taskId);
  if (!task || !can.planProject(user, task.project)) return;
  const photos = await db.attachment.findMany({ where: { taskId: task.id }, select: { storagePath: true } });
  await db.task.delete({ where: { id: task.id } }); // comments and attachment rows cascade
  await removeObjects(photos.map((p) => p.storagePath));
  redirect(`/projects/${task.project.id}?tab=tasks`);
}

// ---------- Status ----------

const STATUSES: TaskStatus[] = ["TODO", "IN_PROGRESS", "BLOCKED", "DONE"];

export async function setTaskStatus(taskId: string, status: TaskStatus): Promise<void> {
  const user = await requireUser();
  if (!STATUSES.includes(status)) return;
  const task = await findTask(user, taskId);
  if (!task || !can.workOnTask(user, task, task.project) || task.status === status) return;
  await db.task.update({
    where: { id: task.id },
    data: { status, completedAt: status === "DONE" ? new Date() : null },
  });
  refresh();
}

// ---------- Comments ----------

export type CommentState = { error?: string; ok?: boolean; attempt?: number; body?: string };

const commentBody = z.string().trim().min(1, "Write something first.").max(2000, "Keep comments under 2,000 characters.");

export async function addComment(taskId: string, prev: CommentState, formData: FormData): Promise<CommentState> {
  const user = await requireUser();
  const raw = String(formData.get("body") ?? "");
  const attempt = (prev.attempt ?? 0) + 1;
  const task = await findTask(user, taskId);
  if (!task || !can.commentOnTask(user)) return { error: "You can't comment on this task.", body: raw, attempt };
  const body = commentBody.safeParse(raw);
  if (!body.success) return { error: body.error.issues[0].message, body: raw, attempt };

  await db.taskComment.create({ data: { taskId: task.id, authorId: user.id, body: body.data } });
  refresh();
  return { ok: true, attempt };
}

export async function deleteComment(commentId: string): Promise<void> {
  const user = await requireUser();
  const comment = await db.taskComment.findUnique({ where: { id: commentId }, select: { id: true, authorId: true, taskId: true } });
  if (!comment || comment.authorId !== user.id) return; // only your own
  await db.taskComment.delete({ where: { id: comment.id } });
  refresh();
}

// ---------- Photos ----------
// The browser shrinks the photo, asks for a one-time upload URL, uploads straight to Storage (so big files never
// pass through this server), then confirms here, which records it after checking the file really arrived.

type PhotoMeta = { mimeType: string; sizeBytes: number };

export async function startTaskPhoto(taskId: string, meta: PhotoMeta): Promise<UploadTicket> {
  const user = await requireUser();
  const task = await findTask(user, taskId);
  if (!task || !can.workOnTask(user, task, task.project)) return { ok: false, error: "You can't add photos to this task." };
  return createUploadTicket(`tasks/${task.id}/`, meta.mimeType, meta.sizeBytes);
}

export async function finishTaskPhoto(
  taskId: string,
  upload: { path: string; fileName: string },
): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser();
  const task = await findTask(user, taskId);
  if (!task || !can.workOnTask(user, task, task.project)) return { ok: false, error: "You can't add photos to this task." };
  if (!upload.path.startsWith(`tasks/${task.id}/`) || upload.path.includes("..")) return { ok: false, error: "That upload doesn't belong here." };

  const info = await objectInfo(upload.path);
  if (!info || !(info.mimeType in IMAGE_TYPES) || info.size > MAX_UPLOAD_BYTES) {
    await removeObjects([upload.path]);
    return { ok: false, error: "The photo didn't arrive. Try again." };
  }
  await db.attachment.create({
    data: {
      storagePath: upload.path,
      fileName: upload.fileName.slice(0, 200) || "photo",
      mimeType: info.mimeType,
      sizeBytes: info.size,
      uploadedById: user.id,
      taskId: task.id,
    },
  });
  refresh();
  return { ok: true };
}

export async function deleteTaskPhoto(attachmentId: string): Promise<void> {
  const user = await requireUser();
  const photo = await db.attachment.findUnique({ where: { id: attachmentId }, select: { id: true, taskId: true, uploadedById: true, storagePath: true } });
  if (!photo?.taskId) return;
  const task = await findTask(user, photo.taskId);
  if (!task) return;
  // Whoever added it, or whoever plans the project.
  if (photo.uploadedById !== user.id && !can.planProject(user, task.project)) return;
  await db.attachment.delete({ where: { id: photo.id } });
  await removeObjects([photo.storagePath]);
  refresh();
}
