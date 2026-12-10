"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { AlertIcon, TrashIcon } from "@/components/icons";
import { addComment, deleteComment, type CommentState } from "../actions";

export function CommentForm({ taskId }: { taskId: string }) {
  const [state, action, pending] = useActionState<CommentState, FormData>(addComment.bind(null, taskId), {});
  return (
    // key: a fresh, empty box after posting; the typed text back after an error
    <form key={state.attempt ?? 0} action={action} className="flex flex-col gap-2.5">
      <label htmlFor="comment-body" className="sr-only">Add a comment</label>
      <textarea id="comment-body" name="body" className="textarea min-h-20!" placeholder="Add a comment: progress, a problem, a question…"
        defaultValue={state.ok ? "" : (state.body ?? "")} maxLength={2000} aria-invalid={state.error ? true : undefined} />
      {state.error && (
        <p className="field-error mt-0!" role="alert">
          <AlertIcon className="icon icon-sm" />
          {state.error}
        </p>
      )}
      <button type="submit" className="btn btn-primary btn-sm self-start" disabled={pending}>
        {pending ? "Posting…" : "Post comment"}
      </button>
    </form>
  );
}

export function DeleteCommentButton({ commentId }: { commentId: string }) {
  return (
    <form
      action={deleteComment.bind(null, commentId)}
      onSubmit={(e) => {
        if (!confirm("Delete your comment?")) e.preventDefault();
      }}
    >
      <Submit />
    </form>
  );
}

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="btn-icon h-8! w-8!" aria-label="Delete comment" title="Delete comment">
      <TrashIcon className="icon icon-sm" />
    </button>
  );
}
