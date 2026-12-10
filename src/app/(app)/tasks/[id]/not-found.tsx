import Link from "next/link";

export default function TaskNotFound() {
  return (
    <div className="card empty-state">
      <h3>Task not found</h3>
      <p className="mb-4 text-sm">It may have been deleted, or it isn&apos;t one you can see.</p>
      <Link href="/tasks" className="btn btn-secondary btn-sm">Back to tasks</Link>
    </div>
  );
}
