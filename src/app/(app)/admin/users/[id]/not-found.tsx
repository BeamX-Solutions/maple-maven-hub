import Link from "next/link";

export default function PersonNotFound() {
  return (
    <div className="card empty-state">
      <h3>Person not found</h3>
      <p className="mb-4 text-sm">This account doesn&apos;t exist.</p>
      <Link href="/admin/users" className="btn btn-secondary btn-sm">Back to people</Link>
    </div>
  );
}
