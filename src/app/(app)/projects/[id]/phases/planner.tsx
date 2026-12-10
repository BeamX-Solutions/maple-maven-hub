"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { AlertIcon, ArrowDownIcon, ArrowUpIcon, CheckIcon, PencilIcon, PlusIcon, TrashIcon } from "@/components/icons";
import {
  deleteMilestone,
  deletePhase,
  movePhase,
  saveMilestone,
  savePhase,
  setMilestoneDone,
  type PlanFormState,
} from "./actions";

// Dates arrive pre-formatted from the server (Lagos time), so nothing here depends on the browser's time zone.
export type MilestoneData = {
  id: string;
  name: string;
  dueDate: string; // YYYY-MM-DD for the date input
  dueLabel: string; // "15 Mar 2027"
  doneLabel: string | null; // "10 Jan 2026" when completed
  overdue: boolean;
};
export type PhaseData = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  rangeLabel: string;
  milestones: MilestoneData[];
};

type Action = (prev: PlanFormState, formData: FormData) => Promise<PlanFormState>;

/** useActionState that also runs `onSuccess` (e.g. close the inline editor) when the server says ok. */
function useInlineAction(action: Action, onSuccess?: () => void) {
  return useActionState<PlanFormState, FormData>(async (prev, formData) => {
    const result = await action(prev, formData);
    if (result.ok) onSuccess?.();
    return result;
  }, {});
}

// ---------- Phases ----------

export function PhaseCard({ projectId, phase, index, count }: { projectId: string; phase: PhaseData; index: number; count: number }) {
  const [editing, setEditing] = useState(false);

  return (
    <li className="card card-pad-sm sm:p-5">
      {editing ? (
        <PhaseForm
          action={savePhase.bind(null, projectId, phase.id)}
          initial={{ name: phase.name, startDate: phase.startDate, endDate: phase.endDate }}
          submitLabel="Save phase"
          onDone={() => setEditing(false)}
        />
      ) : (
        <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
          <div className="min-w-0 flex-1">
            <p className="eyebrow mb-0.5">Phase {index + 1}</p>
            <h2 className="text-[15.5px]">{phase.name}</h2>
            <p className="text-xs text-muted">{phase.rangeLabel || "No dates set"}</p>
          </div>
          <div className="flex items-center">
            <form action={movePhase.bind(null, projectId, phase.id, "up")}>
              <IconSubmit label={`Move ${phase.name} up`} disabled={index === 0}>
                <ArrowUpIcon className="icon icon-sm" />
              </IconSubmit>
            </form>
            <form action={movePhase.bind(null, projectId, phase.id, "down")}>
              <IconSubmit label={`Move ${phase.name} down`} disabled={index === count - 1}>
                <ArrowDownIcon className="icon icon-sm" />
              </IconSubmit>
            </form>
            <button type="button" className="btn-icon" aria-label={`Edit ${phase.name}`} title="Edit" onClick={() => setEditing(true)}>
              <PencilIcon className="icon icon-sm" />
            </button>
            <ConfirmForm
              action={deletePhase.bind(null, projectId, phase.id)}
              message={`Delete the phase “${phase.name}”${
                phase.milestones.length ? ` and its ${phase.milestones.length === 1 ? "milestone" : `${phase.milestones.length} milestones`}` : ""
              }? Tasks in this phase stay on the project.`}
            >
              <IconSubmit label={`Delete ${phase.name}`} danger>
                <TrashIcon className="icon icon-sm" />
              </IconSubmit>
            </ConfirmForm>
          </div>
        </div>
      )}

      <ul className="mt-3 border-t border-border">
        {phase.milestones.map((m) => (
          <MilestoneRow key={m.id} projectId={projectId} phaseId={phase.id} milestone={m} />
        ))}
      </ul>
      <AddMilestone projectId={projectId} phaseId={phase.id} empty={phase.milestones.length === 0} />
    </li>
  );
}

export function AddPhase({ projectId, startOpen }: { projectId: string; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  if (!open) {
    return (
      <button type="button" className="btn btn-secondary self-start" onClick={() => setOpen(true)}>
        <PlusIcon className="icon icon-sm" />
        Add phase
      </button>
    );
  }
  return (
    <div className="card card-pad-sm sm:p-5">
      <h2 className="mb-3 text-[15.5px]">New phase</h2>
      <PhaseForm
        action={savePhase.bind(null, projectId, null)}
        initial={{ name: "", startDate: "", endDate: "" }}
        submitLabel="Add phase"
        onDone={() => setOpen(false)}
        onCancel={startOpen ? undefined : () => setOpen(false)}
      />
    </div>
  );
}

function PhaseForm({
  action,
  initial,
  submitLabel,
  onDone,
  onCancel = onDone,
}: {
  action: Action;
  initial: { name: string; startDate: string; endDate: string };
  submitLabel: string;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const [state, formAction, pending] = useInlineAction(action, onDone);
  const v = state.ok ? initial : (state.values ?? initial);
  const e = state.errors ?? {};
  return (
    <form key={state.attempt ?? 0} action={formAction} noValidate className="flex flex-col gap-3">
      {state.error && <FormAlert>{state.error}</FormAlert>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_160px_160px]">
        <InlineField label="Phase name" error={e.name}>
          <input className="input" name="name" defaultValue={v.name} placeholder="e.g. Foundation & substructure" maxLength={80}
            autoFocus aria-invalid={e.name ? true : undefined} />
        </InlineField>
        <InlineField label="Starts" error={e.startDate} optional>
          <input className="input" type="date" name="startDate" defaultValue={v.startDate} aria-invalid={e.startDate ? true : undefined} />
        </InlineField>
        <InlineField label="Ends" error={e.endDate} optional>
          <input className="input" type="date" name="endDate" defaultValue={v.endDate} aria-invalid={e.endDate ? true : undefined} />
        </InlineField>
      </div>
      <FormButtons submitLabel={submitLabel} pending={pending} onCancel={onCancel} />
    </form>
  );
}

// ---------- Milestones ----------

function MilestoneRow({ projectId, phaseId, milestone: m }: { projectId: string; phaseId: string; milestone: MilestoneData }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <li className="border-b border-border py-3">
        <MilestoneForm
          action={saveMilestone.bind(null, projectId, phaseId, m.id)}
          initial={{ name: m.name, dueDate: m.dueDate }}
          submitLabel="Save"
          onDone={() => setEditing(false)}
        />
      </li>
    );
  }
  return (
    <li className="flex items-center gap-2.5 border-b border-border py-1.5 text-[13.5px]">
      <MilestoneToggle projectId={projectId} milestoneId={m.id} name={m.name} done={!!m.doneLabel} />
      <span className="min-w-0 flex-1">{m.name}</span>
      <MilestoneDate milestone={m} />
      <span className="flex flex-none items-center">
        <button type="button" className="btn-icon h-9! w-9!" aria-label={`Edit ${m.name}`} title="Edit" onClick={() => setEditing(true)}>
          <PencilIcon className="icon icon-sm" />
        </button>
        <ConfirmForm action={deleteMilestone.bind(null, projectId, m.id)} message={`Delete the milestone “${m.name}”?`}>
          <IconSubmit label={`Delete ${m.name}`} danger small>
            <TrashIcon className="icon icon-sm" />
          </IconSubmit>
        </ConfirmForm>
      </span>
    </li>
  );
}

/** Done date, red overdue badge, or due date. Shared by the planner and the project's Phases tab. */
export function MilestoneDate({ milestone: m }: { milestone: Pick<MilestoneData, "doneLabel" | "overdue" | "dueLabel"> }) {
  if (m.doneLabel) return <span className="text-xs whitespace-nowrap text-muted">Done {m.doneLabel}</span>;
  if (m.overdue) return <span className="badge badge-red flex-none">Overdue · was {m.dueLabel}</span>;
  return <span className="text-xs whitespace-nowrap text-muted">Due {m.dueLabel}</span>;
}

function AddMilestone({ projectId, phaseId, empty }: { projectId: string; phaseId: string; empty: boolean }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-3 pt-2.5">
        {empty && <span className="text-[13px] text-muted">No milestones yet.</span>}
        <button type="button" className="btn btn-ghost btn-sm -ml-3 text-accent-strong" onClick={() => setOpen(true)}>
          <PlusIcon className="icon icon-sm" />
          Add milestone
        </button>
      </div>
    );
  }
  // Stays open after saving, ready for the next one.
  return (
    <div className="pt-3">
      <MilestoneForm
        action={saveMilestone.bind(null, projectId, phaseId, null)}
        initial={{ name: "", dueDate: "" }}
        submitLabel="Add milestone"
        onCancel={() => setOpen(false)}
      />
    </div>
  );
}

function MilestoneForm({
  action,
  initial,
  submitLabel,
  onDone,
  onCancel = onDone,
}: {
  action: Action;
  initial: { name: string; dueDate: string };
  submitLabel: string;
  onDone?: () => void;
  onCancel?: () => void;
}) {
  const [state, formAction, pending] = useInlineAction(action, onDone);
  const v = state.ok ? initial : (state.values ?? initial);
  const e = state.errors ?? {};
  return (
    <form key={state.attempt ?? 0} action={formAction} noValidate className="flex flex-col gap-3">
      {state.error && <FormAlert>{state.error}</FormAlert>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_160px]">
        <InlineField label="Milestone" error={e.name}>
          <input className="input" name="name" defaultValue={v.name} placeholder="e.g. Roof level reached" maxLength={120} autoFocus
            aria-invalid={e.name ? true : undefined} />
        </InlineField>
        <InlineField label="Due" error={e.dueDate}>
          <input className="input" type="date" name="dueDate" defaultValue={v.dueDate} aria-invalid={e.dueDate ? true : undefined} />
        </InlineField>
      </div>
      <FormButtons submitLabel={submitLabel} pending={pending} onCancel={onCancel} />
    </form>
  );
}

/** The milestone's checkbox square, as a button that marks it done or not done. */
export function MilestoneToggle({ projectId, milestoneId, name, done }: { projectId: string; milestoneId: string; name: string; done: boolean }) {
  return (
    <form action={setMilestoneDone.bind(null, projectId, milestoneId, !done)} className="flex-none">
      <ToggleButton done={done} name={name} />
    </form>
  );
}

function ToggleButton({ done, name }: { done: boolean; name: string }) {
  const { pending } = useFormStatus();
  // Show the new state straight away while the server saves it.
  const shown = pending ? !done : done;
  return (
    <button
      type="submit"
      className="-m-2.5 grid h-10 w-10 place-items-center rounded-md hover:bg-surface-2"
      aria-label={done ? `Mark “${name}” not done` : `Mark “${name}” done`}
      aria-pressed={done}
      title={done ? "Mark not done" : "Mark done"}
      disabled={pending}
    >
      <span className={`milestone-check ${shown ? "is-done" : ""}`}>{shown && <CheckIcon className="icon h-[11px]! w-[11px]!" />}</span>
    </button>
  );
}

// ---------- Shared bits ----------

function InlineField({ label, error, optional = false, children }: { label: string; error?: string; optional?: boolean; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="field-label">
        {label}
        {optional && <span className="font-normal text-muted"> (optional)</span>}
      </span>
      {children}
      {error && (
        <span className="field-error" role="alert">
          <AlertIcon className="icon icon-sm" />
          {error}
        </span>
      )}
    </label>
  );
}

function FormButtons({ submitLabel, pending, onCancel }: { submitLabel: string; pending: boolean; onCancel?: () => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      <button type="submit" className="btn btn-primary btn-sm" disabled={pending}>
        {pending ? "Saving…" : submitLabel}
      </button>
      {onCancel && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
          Cancel
        </button>
      )}
    </div>
  );
}

function FormAlert({ children }: { children: React.ReactNode }) {
  return (
    <p className="alert alert-error" role="alert">
      <AlertIcon className="icon icon-sm mt-0.5" />
      {children}
    </p>
  );
}

function ConfirmForm({ action, message, children }: { action: () => Promise<void>; message: string; children: React.ReactNode }) {
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm(message)) e.preventDefault();
      }}
    >
      {children}
    </form>
  );
}

function IconSubmit({
  label,
  disabled = false,
  danger = false,
  small = false,
  children,
}: {
  label: string;
  disabled?: boolean;
  danger?: boolean;
  small?: boolean;
  children: React.ReactNode;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={`btn-icon disabled:cursor-not-allowed disabled:opacity-35 ${danger ? "hover:text-red-fg!" : ""} ${small ? "h-9! w-9!" : ""}`}
      aria-label={label}
      title={label}
      disabled={disabled || pending}
    >
      {children}
    </button>
  );
}
