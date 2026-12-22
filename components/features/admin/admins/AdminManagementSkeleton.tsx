import { Skeleton } from "@/components/ui/skeleton";

export function AdminManagementSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading admin management" className="flex min-w-0 flex-col gap-4" role="status">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-6 w-44" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <Skeleton className="h-7 w-28 max-md:h-10" />
      </div>
      <div className="rounded-xl border border-border bg-card">
        <div className="flex flex-wrap gap-2 border-b border-border px-4 py-2.5">
          <Skeleton className="h-8 w-full max-md:h-10 sm:w-72" />
          <Skeleton className="h-8 w-32 max-md:h-10" />
          <Skeleton className="h-8 w-32 max-md:h-10" />
        </div>
        <div className="hidden h-9 border-b border-border bg-muted/50 xl:block" />
        <div className="divide-y divide-border">
          {Array.from({ length: 5 }).map((_, row) => (
            <div className="flex min-h-13 items-center justify-between gap-4 px-4 py-2" key={row}>
              <div className="space-y-1.5"><Skeleton className="h-4 w-36" /><Skeleton className="h-3 w-44" /></div>
              <Skeleton className="hidden h-4 w-28 xl:block" />
              <Skeleton className="hidden h-4 w-20 xl:block" />
              <Skeleton className="h-7 w-20 xl:w-56" />
            </div>
          ))}
        </div>
        <div className="h-11 border-t border-border" />
      </div>
    </div>
  );
}
