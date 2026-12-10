export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading tasks">
      <div className="skeleton mb-4.5 h-7 w-40" />
      <div className="skeleton mb-5 h-[46px]" />
      <div className="flex flex-col gap-2">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="skeleton h-[70px]" />
        ))}
      </div>
    </div>
  );
}
