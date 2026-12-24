import { Skeleton } from "@/components/ui/skeleton";

export function ActivityLogSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading activity log" className="flex min-w-0 flex-col gap-4" role="status">
      <Skeleton className="h-7 w-32" />
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between gap-2 border-b border-border px-3.5 py-2.5">
          <Skeleton className="h-10 w-24 md:h-8" />
          <Skeleton className="h-3 w-20" />
        </div>
        <div className="h-8 border-b border-border bg-muted/50" />
        <div className="divide-y divide-border/60">
          {Array.from({ length: 9 }).map((_, row) => (
            <div className="flex min-h-12 items-center gap-3 px-4 py-2" key={row}>
              <Skeleton className="size-8 shrink-0 rounded-full" />
              <div className="flex-1 space-y-1.5"><Skeleton className="h-3.5 w-40" /><Skeleton className="h-3.5 w-56 max-w-full" /></div>
              <Skeleton className="h-3 w-14" />
            </div>
          ))}
        </div>
        <div className="h-11 border-t border-border bg-muted/50" />
      </div>
    </div>
  );
}
