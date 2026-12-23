import { Skeleton } from "@/components/ui/skeleton";

export default function AdminAccountLoading() {
  return (
    <div aria-busy="true" aria-label="Loading account" className="mx-auto flex w-full max-w-2xl flex-col gap-6" role="status">
      <div className="rounded-xl border border-border bg-card">
        <div className="flex items-center gap-4 p-5 sm:p-6">
          <Skeleton className="size-14 rounded-full" />
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3.5 w-48" />
          </div>
        </div>
        <div className="grid border-t border-border sm:grid-cols-2">
          <div className="flex flex-col gap-2 px-5 py-4 sm:px-6"><Skeleton className="h-3 w-20" /><Skeleton className="h-4 w-24" /></div>
          <div className="flex flex-col gap-2 px-5 py-4 sm:px-6"><Skeleton className="h-3 w-28" /><Skeleton className="h-4 w-16" /></div>
        </div>
      </div>
      <div className="rounded-xl border border-border bg-card">
        <div className="flex flex-col gap-2 border-b border-border px-5 py-4 sm:px-6"><Skeleton className="h-4 w-32" /><Skeleton className="h-3.5 w-64" /></div>
        <div className="flex flex-col gap-5 p-5 sm:px-6">
          {[0, 1, 2].map((i) => (
            <div className="flex flex-col gap-2" key={i}><Skeleton className="h-3.5 w-32" /><Skeleton className="h-9 w-full" /></div>
          ))}
        </div>
        <div className="flex justify-end border-t border-border px-5 py-4 sm:px-6"><Skeleton className="h-9 w-36" /></div>
      </div>
    </div>
  );
}
