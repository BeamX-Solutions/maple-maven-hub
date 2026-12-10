import Link from "next/link";

export default function ExpenseNotFound() {
  return (
    <div className="card empty-state">
      <h3>Expense not found</h3>
      <p className="mb-4 text-sm">It may have been withdrawn, or it isn&apos;t one you can see.</p>
      <Link href="/expenses" className="btn btn-secondary btn-sm">Back to expenses</Link>
    </div>
  );
}
