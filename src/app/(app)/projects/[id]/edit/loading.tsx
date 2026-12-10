export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading form" className="max-w-[560px]">
      <div className="skeleton mb-2.5 h-4 w-40" />
      <div className="skeleton mb-6 h-7 w-56" />
      <div className="flex flex-col gap-4.5">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="skeleton h-[70px]" />
        ))}
      </div>
    </div>
  );
}
