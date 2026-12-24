import { Skeleton } from "@/components/ui/skeleton";

// Mirrors the Ticket Detail workspace (header card with its stage tracker, tab bar, then Evidence &
// Location: the report's details across the top, its photo beside the map), so the page settles
// without a jump. Skeleton stops pulsing under prefers-reduced-motion.
export function TicketDetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading ticket detail" className="flex min-w-0 flex-col gap-4" role="status">
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex flex-col gap-3 px-4 py-3.5 md:flex-row md:items-start md:justify-between md:gap-6">
          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <Skeleton className="h-7 w-[20rem] max-w-full" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
            <div className="flex flex-wrap gap-4">
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-5 w-16" />
              <Skeleton className="h-5 w-44" />
            </div>
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-8 w-32" />
            <Skeleton className="h-8 w-40" />
          </div>
        </div>
        <div className="border-t border-border px-4 pt-3 pb-2.5">
          <div className="mx-auto grid max-w-3xl grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div className="flex flex-col items-center gap-1.5" key={i}>
                <Skeleton className="size-6 rounded-full" />
                <Skeleton className="h-3 w-16" />
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex gap-6 overflow-hidden border-b border-border py-3">
        {["w-32", "w-28", "w-20", "w-14"].map((w) => (
          <Skeleton className={`h-4 shrink-0 ${w}`} key={w} />
        ))}
      </div>

      <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex min-h-11 items-center border-b border-border px-4">
          <Skeleton className="h-4 w-36" />
        </div>
        <div className="space-y-2 border-b border-border px-4 py-3">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-3 w-1/3" />
          <Skeleton className="h-5 w-40 rounded-full" />
        </div>
        <div className="grid divide-y divide-border lg:grid-cols-[minmax(0,11fr)_minmax(0,9fr)] lg:divide-x lg:divide-y-0">
          {[0, 1].map((i) => (
            <div className="space-y-3 p-4" key={i}>
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-64 w-full rounded-lg sm:h-72 xl:h-80" />
              <div className="grid grid-cols-2 gap-5">
                <Skeleton className="h-9" />
                <Skeleton className="h-9" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
