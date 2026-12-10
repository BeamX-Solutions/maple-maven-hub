"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { AlertIcon } from "@/components/icons";
import type { TaskFormState } from "./actions";
import type { TaskProjectOption } from "./form-options";
import type { TaskFormValues } from "./task-input";

type Props = {
  action: (prev: TaskFormState, formData: FormData) => Promise<TaskFormState>;
  initial: TaskFormValues;
  projects: TaskProjectOption[];
  people: { value: string; label: string }[];
  submitLabel: string;
  cancelHref: string;
};

export function TaskForm(props: Props) {
  const [state, action, pending] = useActionState<TaskFormState, FormData>(props.action, {});
  // Re-mount on each failed submit so the fields show what was typed (React resets a form after its action runs).
  return <Fields key={state.attempt ?? 0} {...props} state={state} formAction={action} pending={pending} />;
}

function Fields({
  initial,
  projects,
  people,
  submitLabel,
  cancelHref,
  state,
  formAction,
  pending,
}: Props & { state: TaskFormState; formAction: (fd: FormData) => void; pending: boolean }) {
  const v = state.values ?? initial;
  const errors = state.errors ?? {};
  const errorCount = Object.keys(errors).length;
  const [projectId, setProjectId] = useState(v.projectId);
  const phases = projects.find((p) => p.value === projectId)?.phases ?? [];

  return (
    <form action={formAction} className="flex max-w-[560px] flex-col gap-4.5" noValidate>
      {(state.formError || errorCount > 0) && (
        <p className="alert alert-error" role="alert">
          <AlertIcon className="icon icon-sm mt-0.5" />
          {state.formError ?? (errorCount === 1 ? "One field needs fixing." : `${errorCount} fields need fixing.`)}
        </p>
      )}

      <Field id="title" label="Task" required error={errors.title}>
        <input className="input" id="title" name="title" defaultValue={v.title} maxLength={160} placeholder="e.g. Cast roof slab, level 2"
          required {...invalid("title", errors.title)} />
      </Field>

      <div className="grid grid-cols-1 gap-4.5 sm:grid-cols-2 sm:gap-3">
        <Field id="projectId" label="Project" required error={errors.projectId}>
          <div className="select-wrap">
            <select className="select" id="projectId" name="projectId" value={projectId} onChange={(e) => setProjectId(e.target.value)}
              required {...invalid("projectId", errors.projectId)}>
              <option value="">Choose a project</option>
              {projects.map((p) => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
            </select>
          </div>
        </Field>
        <Field id="phaseId" label="Phase" error={errors.phaseId}
          help={projectId && phases.length === 0 ? "This project has no phases yet." : undefined}>
          <div className="select-wrap">
            {/* key: start over when the project changes, so a phase from another project can't stay selected */}
            <select key={projectId} className="select" id="phaseId" name="phaseId"
              defaultValue={projectId === v.projectId ? v.phaseId : ""} disabled={phases.length === 0} {...invalid("phaseId", errors.phaseId)}>
              <option value="">No phase</option>
              {phases.map((p) => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
            </select>
          </div>
        </Field>
      </div>

      <div className="grid grid-cols-1 gap-4.5 sm:grid-cols-2 sm:gap-3">
        <Field id="assigneeId" label="Assigned to" required error={errors.assigneeId}
          help="They're told by WhatsApp once notifications are switched on.">
          <div className="select-wrap">
            <select className="select" id="assigneeId" name="assigneeId" defaultValue={v.assigneeId} required
              {...invalid("assigneeId", errors.assigneeId)}>
              <option value="">Choose a person</option>
              {people.map((p) => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
            </select>
          </div>
        </Field>
        <Field id="dueDate" label="Due date" required error={errors.dueDate}>
          <input className="input" type="date" id="dueDate" name="dueDate" defaultValue={v.dueDate} required {...invalid("dueDate", errors.dueDate)} />
        </Field>
      </div>

      <Field id="description" label="Details" error={errors.description}>
        <textarea className="textarea" id="description" name="description" defaultValue={v.description} maxLength={5000}
          placeholder="What exactly needs doing, materials, who to call…" {...invalid("description", errors.description)} />
      </Field>

      <div className="flex flex-col-reverse gap-2.5 pt-1 sm:flex-row">
        <Link href={cancelHref} className="btn btn-secondary">Cancel</Link>
        <button type="submit" className="btn btn-primary sm:min-w-44" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}

const invalid = (id: string, error?: string) =>
  error ? { "aria-invalid": true as const, "aria-describedby": `${id}-error` } : {};

function Field({ id, label, required = false, help, error, children }: {
  id: string; label: string; required?: boolean; help?: string; error?: string; children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label className="field-label" htmlFor={id}>
        {label}
        {required && <span className="req" aria-hidden="true">*</span>}
      </label>
      {children}
      {error ? (
        <p className="field-error" id={`${id}-error`}>
          <AlertIcon className="icon icon-sm" />
          {error}
        </p>
      ) : (
        help && <p className="field-help">{help}</p>
      )}
    </div>
  );
}
