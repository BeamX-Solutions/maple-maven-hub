export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading expense" className="max-w-[1000px]">
      <div className="skeleton mb-3.5 h-4 w-40" />
      <div className="skeleton mb-5 h-11" />
      <div className="grid grid-cols-1 gap-7 lg:grid-cols-[1fr_300px]">
        <div className="skeleton h-48" />
        <div className="skeleton h-80" />
      </div>
    </div>
  );
}
