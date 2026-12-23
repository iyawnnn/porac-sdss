import { Skeleton } from "@/components/ui/skeleton";
import { gridTemplate, queueMinWidth, visibleColumns } from "./queue/columns";

// Only an account that sees several offices gets the Office column, and those accounts cannot open
// the queue, so the skeleton matches the single-office layout.
const SKELETON_VISIBILITY = { office: false };

const VIEW_TAB_COUNT = 2;
const BODY_ROW_COUNT = 8;

// The queue's cards are white, so a default Skeleton (bg-muted, #f3f4f6) reads
// correctly on them with no override — unlike the dashboard's gray-band cards,
// where the fill had to be forced. Only the two bands that are not white need
// one: the toolbar sits on --card and the header/footer strips on
// --color-surface-subtle, both light enough that bg-border is the readable fill.
const ON_BAND = "bg-border";

export function TicketQueueSkeleton() {
  const gridTemplateColumns = gridTemplate(SKELETON_VISIBILITY);
  const minWidth = queueMinWidth(SKELETON_VISIBILITY);
  const columns = visibleColumns(SKELETON_VISIBILITY);

  return (
    <div aria-busy="true" aria-label="Loading ticket queue" className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-7 w-32" />
        <div className="flex items-center gap-2">
          {/* The Export CSV button. */}
          <Skeleton className="h-8 w-28" />
        </div>
      </div>

      <div className="flex items-center gap-4 border-b border-border pb-2.5">
        {Array.from({ length: VIEW_TAB_COUNT }).map((_, index) => (
          <Skeleton className="h-5 w-16" key={index} />
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {/* Toolbar: search, the single Filters button, and the two-control
            right cluster (sort, columns) — not the six standalone
            selects this stood in for before the filters moved into a popover. */}
        <div className="flex flex-wrap items-center gap-2.5 border-b border-border px-3.5 py-2.5">
          <Skeleton className="h-8 w-full max-w-[340px] min-w-36 flex-1" />
          <Skeleton className="h-8 w-24" />
          <div className="ml-auto flex items-center gap-1.5">
            <Skeleton className="h-8 w-36" />
            <Skeleton className="size-8" />
          </div>
        </div>

        {/* Same in-card horizontal scroller and minWidth floor as the real
            table, so the skeleton cannot show a layout the page then abandons. */}
        <div className="hidden overflow-x-auto md:block">
          <div style={{ minWidth }}>
            <div
              className="grid h-9 items-center gap-2 border-b border-border bg-muted/50 px-3"
              style={{ gridTemplateColumns }}
            >
              {columns.map((column) => (
                <Skeleton className={`h-2.5 w-full ${ON_BAND}`} key={column.key} />
              ))}
            </div>

            {Array.from({ length: BODY_ROW_COUNT }).map((_, row) => (
              <div
                className="grid items-center gap-2 border-b border-muted px-3 py-[9px]"
                key={row}
                style={{ gridTemplateColumns }}
              >
                {columns.map((column) => (
                  <Skeleton className="h-4 w-full max-w-24" key={column.key} />
                ))}
              </div>
            ))}
          </div>
        </div>

        <div className="divide-y divide-border md:hidden">
          {Array.from({ length: BODY_ROW_COUNT }).map((_, row) => (
            <div className="space-y-2 px-4 py-3" key={row}>
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-5 w-24" />
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/50 px-4 py-2">
          <Skeleton className={`h-3 w-40 ${ON_BAND}`} />
          <div className="flex items-center gap-2">
            <Skeleton className={`h-7 w-20 ${ON_BAND}`} />
            <Skeleton className={`h-7 w-32 ${ON_BAND}`} />
          </div>
        </div>
      </div>
    </div>
  );
}
