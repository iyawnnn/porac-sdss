import { Skeleton } from "@/components/ui/skeleton";

// Mirrors the Ticket Detail workspace (compact header, status strip, tab bar, then the Overview's
// two columns), so the page settles without a jump. Skeleton stops pulsing under prefers-reduced-motion.
export function TicketDetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading ticket detail" className="flex min-w-0 flex-col gap-4" role="status">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-7 w-[26rem] max-w-full" />
          <Skeleton className="h-4 w-64 max-w-full" />
          <div className="flex gap-3 pt-0.5">
            <Skeleton className="h-7 w-28 rounded-full" />
            <Skeleton className="h-7 w-16" />
            <Skeleton className="h-7 w-32" />
          </div>
        </div>
        <Skeleton className="h-[58px] w-36 rounded-xl" />
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card px-4 py-3 md:flex-row md:items-center md:gap-6">
        <div className="grid flex-1 grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div className="flex flex-col items-center gap-1.5" key={i}>
              <Skeleton className="size-5 rounded-full" />
              <Skeleton className="h-3 w-16" />
            </div>
          ))}
        </div>
        <div className="space-y-2 md:w-80">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-3 w-48" />
        </div>
      </div>

      <div className="flex gap-5 overflow-hidden border-b border-border pb-3">
        {["w-16", "w-[4.5rem]", "w-28", "w-24", "w-14"].map((w) => (
          <Skeleton className={`h-4 shrink-0 ${w}`} key={w} />
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <PanelSkeleton>
            <div className="grid grid-cols-2 gap-x-6 gap-y-4 p-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <div className="space-y-1.5" key={i}>
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="h-4 w-32 max-w-full" />
                </div>
              ))}
            </div>
          </PanelSkeleton>
          <PanelSkeleton>
            <div className="flex flex-col gap-3 p-4 sm:flex-row">
              <Skeleton className="h-36 shrink-0 rounded-lg sm:w-52" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
                <Skeleton className="h-3 w-full" />
              </div>
            </div>
          </PanelSkeleton>
        </div>
        <PanelSkeleton>
          <Skeleton className="h-72 rounded-none" />
          <div className="grid grid-cols-2 gap-4 px-4 py-3">
            <Skeleton className="h-9" />
            <Skeleton className="h-9" />
          </div>
        </PanelSkeleton>
      </div>
    </div>
  );
}

function PanelSkeleton({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex min-h-11 items-center border-b border-border px-4">
        <Skeleton className="h-4 w-32" />
      </div>
      {children}
    </div>
  );
}
