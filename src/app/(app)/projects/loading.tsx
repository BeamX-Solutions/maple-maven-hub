export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading projects">
      <div className="skeleton mb-4.5 h-7 w-48" />
      <div className="mb-5 grid grid-cols-1 gap-2.5 md:grid-cols-[1fr_160px_160px_180px]">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-[46px]" />
        ))}
      </div>
      <div className="flex flex-col gap-2.5 min-[900px]:gap-1.5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="skeleton h-14" />
        ))}
      </div>
    </div>
  );
}
