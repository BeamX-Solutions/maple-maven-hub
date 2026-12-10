export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading form" className="max-w-[860px]">
      <div className="skeleton mb-2.5 h-4 w-40" />
      <div className="skeleton mb-6 h-7 w-56" />
      <div className="flex max-w-[560px] flex-col gap-4.5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton h-[70px]" />
        ))}
      </div>
      <div className="skeleton mt-6 h-40" />
    </div>
  );
}
