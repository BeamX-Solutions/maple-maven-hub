export default function Loading() {
  return (
    <main className="flex min-h-screen items-center justify-center p-6" aria-busy="true">
      <div className="skeleton h-[360px] w-full max-w-[392px] rounded-lg!" />
    </main>
  );
}
