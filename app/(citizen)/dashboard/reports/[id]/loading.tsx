import { Skeleton } from "@/components/ui/skeleton";

const S = "motion-reduce:animate-none";
const PANEL = "flex flex-col overflow-hidden rounded-xl border border-border bg-card";

// A panel's header bar: icon and title on the left, a meta caption on the right.
function PanelHeader({ title, meta }: { title: string; meta?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border bg-muted/40 px-5 py-3">
      <div className="flex items-center gap-2">
        <Skeleton className={`size-4 rounded ${S}`} />
        <Skeleton className={`h-4 ${title} ${S}`} />
      </div>
      {meta && <Skeleton className={`h-3.5 w-24 ${S}`} />}
    </div>
  );
}

// Mirrors page.tsx: back link, title and status, the facts strip, then two columns (status and your report,
// beside the timeline and the location).
export default function ReportDetailLoading() {
  return (
    <main aria-busy="true" aria-label="Loading report" className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <div aria-hidden="true" className="contents">
        <div className="flex flex-col gap-4">
          <Skeleton className={`h-5 w-28 ${S}`} />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
            <Skeleton className={`h-9 w-3/4 max-w-xl ${S}`} />
            <Skeleton className={`h-8 w-24 rounded-full ${S}`} />
          </div>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-3 xl:grid-cols-5">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className={`flex flex-col gap-2 bg-card px-4 py-3.5${i === 4 ? " col-span-2 xl:col-span-1" : ""}`}>
                <Skeleton className={`h-3 w-16 ${S}`} />
                <Skeleton className={`h-4 w-24 ${S}`} />
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-6">
            <div className={PANEL}>
              <PanelHeader title="w-32" meta />
              <div className="flex flex-col gap-8 p-6">
                <div className="flex gap-4">
                  <Skeleton className={`size-10 shrink-0 rounded-full ${S}`} />
                  <div className="flex flex-1 flex-col gap-2">
                    <Skeleton className={`h-6 w-3/5 ${S}`} />
                    <Skeleton className={`h-5 w-4/5 ${S}`} />
                  </div>
                </div>
                <div className="flex flex-col gap-2">
                  <Skeleton className={`h-11 w-full rounded-none ${S}`} />
                  <Skeleton className={`mx-auto h-3.5 w-2/3 ${S}`} />
                </div>
              </div>
            </div>
            <div className={`${PANEL} lg:flex-1`}>
              <PanelHeader title="w-24" />
              <Skeleton className={`min-h-56 flex-1 rounded-none sm:min-h-72 ${S}`} />
              <div className="flex flex-col gap-2 p-5">
                <Skeleton className={`h-3 w-20 ${S}`} />
                <Skeleton className={`h-5 w-4/5 ${S}`} />
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-6">
            <div className={PANEL}>
              <PanelHeader title="w-20" meta />
              <div className="flex flex-col gap-5 p-5">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="flex gap-3">
                    <Skeleton className={`size-[1.875rem] shrink-0 rounded-full ${S}`} />
                    <div className="flex flex-1 flex-col gap-1.5 pt-1">
                      <Skeleton className={`h-4 w-1/2 ${S}`} />
                      <Skeleton className={`h-3 w-1/3 ${S}`} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className={`${PANEL} lg:flex-1`}>
              <PanelHeader title="w-20" />
              <Skeleton className={`min-h-44 flex-1 rounded-none ${S}`} />
              <div className="grid grid-cols-2 gap-px border-t border-border bg-border">
                {[0, 1].map((i) => (
                  <div key={i} className="flex flex-col gap-2 bg-card px-5 py-3">
                    <Skeleton className={`h-3 w-16 ${S}`} />
                    <Skeleton className={`h-4 w-24 ${S}`} />
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between gap-4 border-t border-border px-5 py-3">
                <Skeleton className={`h-9 w-40 ${S}`} />
                <Skeleton className={`h-10 w-36 rounded-md ${S}`} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
