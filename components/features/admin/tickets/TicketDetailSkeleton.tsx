import { Skeleton } from "@/components/ui/skeleton";

// Mirrors the Ticket Detail workspace (compact header, tab bar, then Evidence & Location: the
// report with its photo and details beside the map), so the page settles without a jump. Skeleton
// stops pulsing under prefers-reduced-motion.
export function TicketDetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading ticket detail" className="flex min-w-0 flex-col gap-4" role="status">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="min-w-0 flex-1 space-y-2.5">
          <Skeleton className="h-7 w-[22rem] max-w-full" />
          <div className="flex flex-wrap gap-4">
            <Skeleton className="h-7 w-28 rounded-full" />
            <Skeleton className="h-5 w-24 self-center" />
            <Skeleton className="h-5 w-16 self-center" />
            <Skeleton className="h-5 w-40 self-center" />
          </div>
        </div>
        <Skeleton className="h-8 w-36" />
      </div>

      <div className="flex gap-6 overflow-hidden border-b border-border py-3">
        {["w-32", "w-28", "w-20", "w-14"].map((w) => (
          <Skeleton className={`h-4 shrink-0 ${w}`} key={w} />
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <PanelSkeleton>
          <div className="space-y-3 p-4">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="mx-auto h-72 w-full max-w-md rounded-lg" />
            <Skeleton className="h-16 w-full rounded-lg" />
          </div>
        </PanelSkeleton>
        <PanelSkeleton>
          <Skeleton className="h-80 rounded-none" />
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
