import { Skeleton } from "@/components/ui/skeleton";

export function ActivityLogSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading activity log" className="flex min-w-0 flex-col gap-4" role="status">
      <div className="space-y-2">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <div className="rounded-xl border border-border bg-card">
        <div className="grid grid-cols-2 gap-2 border-b border-border px-4 py-2.5 md:flex md:flex-wrap">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton className="h-10 md:h-8 md:w-32" key={index} />
          ))}
        </div>
        <div className="hidden h-9 border-b border-border bg-muted/50 xl:block" />
        <div className="divide-y divide-border">
          {Array.from({ length: 8 }).map((_, row) => (
            <div className="grid min-h-13 grid-cols-2 items-center gap-4 px-4 py-2 xl:grid-cols-5" key={row}>
              {Array.from({ length: 5 }).map((_, col) => (
                <Skeleton className={col > 1 ? "hidden h-4 w-28 xl:block" : "h-4 w-28"} key={col} />
              ))}
            </div>
          ))}
        </div>
        <div className="h-11 border-t border-border" />
      </div>
    </div>
  );
}
