import Link from "next/link";

export default function InvoiceNotFound() {
  return (
    <div className="card empty-state">
      <h3>Invoice not found</h3>
      <p className="mb-4 text-sm">It may have been a draft that was deleted, or it isn&apos;t one you can see.</p>
      <Link href="/invoices" className="btn btn-secondary btn-sm">Back to invoices</Link>
    </div>
  );
}
