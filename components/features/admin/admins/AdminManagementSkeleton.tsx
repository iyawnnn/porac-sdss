import { Skeleton } from "@/components/ui/skeleton";

export function AdminManagementSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading admin management" className="flex min-w-0 flex-col gap-4" role="status">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-7 w-44" />
        <Skeleton className="h-7 w-28 max-md:h-10" />
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex flex-wrap gap-2.5 border-b border-border px-3.5 py-2.5">
          <Skeleton className="h-10 w-full md:h-8 md:w-80" />
          <Skeleton className="h-10 w-24 md:h-8" />
        </div>
        <div className="hidden h-9 border-b border-border bg-muted/50 lg:block" />
        <div className="divide-y divide-border">
          {Array.from({ length: 6 }).map((_, row) => (
            <div className="flex min-h-14 items-center gap-4 px-4 py-2.5" key={row}>
              <Skeleton className="size-8 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1 space-y-1.5 lg:max-w-[28%]"><Skeleton className="h-4 w-36" /><Skeleton className="h-3 w-44 max-w-full" /></div>
              <Skeleton className="hidden h-4 w-24 lg:mx-auto lg:block" />
              <Skeleton className="hidden h-4 w-12 lg:mx-auto lg:block" />
              <Skeleton className="hidden h-5 w-16 rounded-full lg:mx-auto lg:block" />
              <Skeleton className="size-8 shrink-0" />
            </div>
          ))}
        </div>
        <div className="h-11 border-t border-border bg-muted/50" />
      </div>
    </div>
  );
}
