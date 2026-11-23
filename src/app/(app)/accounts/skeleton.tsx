export function AccountsSkeleton() {
  return (
    <div role="status" aria-label="Loading accounts" className="flex flex-col gap-3">
      {[0, 1].map((i) => (
        <div key={i} className="h-28 animate-pulse rounded-card border border-line bg-surface-2" />
      ))}
    </div>
  );
}
