export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading invoices">
      <div className="skeleton mb-4.5 h-7 w-40" />
      <div className="skeleton mb-4.5 h-[38px] w-56 rounded-full!" />
      <div className="skeleton mb-5 h-[46px]" />
      <div className="flex flex-col gap-2.5 min-[900px]:gap-1.5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="skeleton h-14" />
        ))}
      </div>
    </div>
  );
}
