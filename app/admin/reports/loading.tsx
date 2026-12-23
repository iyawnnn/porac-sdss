import { Skeleton } from "@/components/ui/skeleton";

export default function AdminReportsLoading() {
  return (
    <div aria-busy="true" aria-label="Loading reports and exports" className="flex flex-col gap-6" role="status">
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-4 py-3 sm:px-5">
          <div className="flex flex-col gap-1.5"><Skeleton className="h-4 w-40" /><Skeleton className="h-3 w-28" /></div>
          <Skeleton className="h-8 w-32" />
        </div>
        <div className="grid grid-cols-2 gap-px bg-border lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div className="flex flex-col gap-2 bg-card px-4 py-4 sm:px-5" key={i}><Skeleton className="h-3.5 w-28" /><Skeleton className="h-7 w-14" /></div>
          ))}
        </div>
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="border-b border-border px-4 py-3 sm:px-5"><Skeleton className="h-4 w-28" /></div>
        <div className="flex flex-col md:flex-row">
          <div className="flex gap-1 border-b border-border p-2 md:w-60 md:flex-col md:border-r md:border-b-0">
            {[0, 1, 2, 3, 4].map((i) => <Skeleton className="h-9 w-28 md:w-full" key={i} />)}
          </div>
          <div className="flex flex-1 flex-col gap-4 p-4 sm:p-5">
            <div className="flex flex-col gap-1.5"><Skeleton className="h-4 w-32" /><Skeleton className="h-3.5 w-64" /></div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {[0, 1, 2].map((i) => <div className="flex flex-col gap-1.5" key={i}><Skeleton className="h-3 w-20" /><Skeleton className="h-9 w-full" /></div>)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
