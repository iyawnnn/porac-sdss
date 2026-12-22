import { Skeleton } from "@/components/ui/skeleton";
import { gridTemplate, FLAGGED_COLUMNS } from "./queue/columns";

// The loading shape of the real table, laid out from the SAME column model the
// header and rows use — so a column added to queue/columns.ts cannot leave the
// skeleton one track short. (The Ticket Queue's skeleton carried a hand-synced
// COLUMN_COUNT before its rebuild; this one never had the chance to drift.)
const GRID_TEMPLATE = gridTemplate();
const COLUMN_COUNT = FLAGGED_COLUMNS.length;
const SKELETON_ROWS = 10;

export function FlaggedQueueSkeleton() {
  return (
    <div aria-label="Loading flagged reports" aria-busy="true" className="flex min-w-0 flex-col gap-4">
      <div className="space-y-2">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-[42ch] max-w-full" />
      </div>

      <div className="flex gap-6 border-b border-border pb-2.5">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton className="h-4 w-24" key={i} />
        ))}
      </div>

      <div className="grid grid-cols-2 gap-4 rounded-xl border border-border bg-card p-4 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i}>
            <Skeleton className="h-3 w-24" />
            <Skeleton className="mt-3 h-7 w-16" />
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex items-center gap-2.5 border-b border-border px-3.5 py-2.5">
          <Skeleton className="h-8 w-[300px]" />
          <Skeleton className="h-8 w-24" />
          <Skeleton className="ml-auto size-8" />
          <Skeleton className="size-8" />
        </div>

        <div className="hidden h-9 border-b border-border bg-muted/50 md:block" />

        {Array.from({ length: SKELETON_ROWS }).map((_, rowIndex) => (
          <div
            className="grid min-h-16 items-center gap-2 border-b border-border px-4 md:min-h-11"
            key={rowIndex}
            style={{ gridTemplateColumns: GRID_TEMPLATE }}
          >
            {Array.from({ length: COLUMN_COUNT }).map((__, cellIndex) => (
              <Skeleton className="hidden h-4 w-full max-w-24 first:block md:block" key={cellIndex} />
            ))}
          </div>
        ))}

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-7 w-48" />
        </div>
      </div>
    </div>
  );
}
