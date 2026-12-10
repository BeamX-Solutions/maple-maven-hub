export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading task" className="max-w-[760px]">
      <div className="skeleton mb-2.5 h-4 w-40" />
      <div className="skeleton mb-2 h-7 w-80 max-w-full" />
      <div className="skeleton mb-4.5 h-6 w-24" />
      <div className="skeleton mb-5 h-[86px]" />
      <div className="flex flex-col gap-5">
        <div className="skeleton h-28" />
        <div className="skeleton h-32" />
      </div>
    </div>
  );
}
