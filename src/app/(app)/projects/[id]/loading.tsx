export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading project">
      <div className="skeleton mb-2.5 h-4 w-56" />
      <div className="skeleton mb-1.5 h-4 w-28" />
      <div className="skeleton mb-4.5 h-7 w-72 max-w-full" />
      <div className="skeleton mb-5.5 h-[86px]" />
      <div className="skeleton mb-5 h-11" />
      <div className="skeleton h-40" />
    </div>
  );
}
