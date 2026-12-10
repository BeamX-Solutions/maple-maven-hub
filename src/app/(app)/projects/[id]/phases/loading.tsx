export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading phases" className="max-w-[760px]">
      <div className="skeleton mb-2.5 h-4 w-56" />
      <div className="skeleton mb-6 h-7 w-64" />
      <div className="flex flex-col gap-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton h-36" />
        ))}
      </div>
    </div>
  );
}
