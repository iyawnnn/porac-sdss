import { Skeleton } from "@/components/ui/skeleton";

// Mirrors the Ticket Detail layout (header and fields, status tracker, then the 60/40 columns), so
// the page settles without a jump. Skeleton stops pulsing under prefers-reduced-motion.
export function TicketDetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading ticket detail" className="flex min-w-0 flex-col gap-4" role="status">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-2.5">
          <Skeleton className="h-7 w-[28rem] max-w-full" />
          <div className="flex gap-2">
            <Skeleton className="h-7 w-28 rounded-full" />
            <Skeleton className="h-7 w-24 rounded-full" />
          </div>
        </div>
        <Skeleton className="h-[62px] w-36 rounded-xl" />
      </div>
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div className={`space-y-2 bg-card px-4 py-3 ${i === 4 ? "max-lg:col-span-2" : ""}`} key={i}>
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-4 w-28" />
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 md:flex-row md:items-center md:gap-6">
        <div className="grid flex-1 grid-cols-4 gap-1">
          {Array.from({ length: 4 }).map((_, i) => (
            <div className="flex flex-col items-center gap-2" key={i}>
              <Skeleton className="size-8 rounded-full" />
              <Skeleton className="h-3 w-16" />
            </div>
          ))}
        </div>
        <Skeleton className="h-[92px] rounded-lg md:w-72" />
      </div>

      <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <PanelSkeleton>
            <div className="space-y-3 p-4">
              <Skeleton className="h-4 w-56" />
              <Skeleton className="h-3 w-40" />
              <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_13.5rem]">
                <Skeleton className="h-56 sm:h-60" />
                <div className="space-y-3">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div className="space-y-1.5" key={i}>
                      <Skeleton className="h-3 w-20" />
                      <Skeleton className="h-4 w-32" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </PanelSkeleton>
          <PanelSkeleton>
            <div className="flex flex-col items-center gap-2 px-4 py-6">
              <Skeleton className="size-5 rounded" />
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-3 w-64 max-w-full" />
            </div>
          </PanelSkeleton>
          <PanelSkeleton>
            {Array.from({ length: 2 }).map((_, i) => (
              <div className="space-y-2 border-b border-border px-4 py-3 last:border-0" key={i}>
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-24" />
              </div>
            ))}
          </PanelSkeleton>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <PanelSkeleton>
            <Skeleton className="h-60 rounded-none" />
            <div className="grid grid-cols-2 gap-4 px-4 py-3">
              <Skeleton className="h-9" />
              <Skeleton className="h-9" />
            </div>
          </PanelSkeleton>
          <PanelSkeleton>
            <div className="space-y-3 p-4">
              <Skeleton className="h-4 w-56" />
              <Skeleton className="h-24" />
              <Skeleton className="h-14" />
            </div>
          </PanelSkeleton>
          <PanelSkeleton>
            <div className="space-y-4 p-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <div className="flex gap-3" key={i}>
                  <Skeleton className="size-7 shrink-0 rounded-full" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-3 w-32" />
                  </div>
                </div>
              ))}
            </div>
          </PanelSkeleton>
        </div>
      </div>
    </div>
  );
}

function PanelSkeleton({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl border border-border bg-card">
      <div className="flex min-h-11 items-center border-b border-border px-4">
        <Skeleton className="h-4 w-32" />
      </div>
      {children}
    </div>
  );
}
