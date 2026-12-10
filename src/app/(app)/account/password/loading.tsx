export default function Loading() {
  return (
    <div className="max-w-md" aria-busy="true" aria-label="Loading">
      <div className="skeleton mb-2 h-7 w-56" />
      <div className="skeleton mb-6 h-4 w-72" />
      <div className="skeleton h-64" />
    </div>
  );
}
