import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { AdminErrorCard } from "@/components/features/admin/shared/AdminErrorCard";

function Rows({ count }: { count: number }) {
  return Array.from({ length: count }, (_, index) => (
    <div className="flex min-h-12 items-center justify-between gap-4 px-4 py-3" key={index}>
      <Skeleton className="h-4 w-2/5" />
      <Skeleton className="h-4 w-12" />
    </div>
  ));
}

export function DashboardSkeleton() {
  return (
    <div className="@container/dash flex min-w-0 flex-col gap-4" aria-busy="true" aria-label="Loading operational dashboard">
      <div className="space-y-2"><Skeleton className="h-6 w-52" /><Skeleton className="h-4 w-32" /></div>
      <div className="grid gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <Card className="min-h-28 gap-2 p-4" key={index}>
            <Skeleton className="h-4 w-28" />
            <div className="flex items-end justify-between gap-3"><div className="space-y-2"><Skeleton className="h-7 w-14" /><Skeleton className="h-3 w-24" /></div><Skeleton className="h-9 w-20" /></div>
          </Card>
        ))}
      </div>
      <div className="grid min-w-0 gap-4 @5xl/dash:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card className="gap-0 divide-y divide-border py-0"><Rows count={7} /></Card>
        <Card className="gap-0 divide-y divide-border py-0"><Rows count={7} /></Card>
      </div>
      <div className="grid min-w-0 gap-4 md:grid-cols-2">
        {Array.from({ length: 2 }, (_, index) => (
          <Card className="gap-0 py-0" key={index}>
            <div className="flex min-h-12 items-center border-b border-border px-4"><Skeleton className="h-4 w-40" /></div>
            <div className="flex items-center justify-center gap-6 p-6"><Skeleton className="size-40 rounded-full" /><div className="grid w-40 gap-2"><Skeleton className="h-4" /><Skeleton className="h-4" /><Skeleton className="h-4" /><Skeleton className="h-4" /></div></div>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function DashboardError({ detail }: { detail?: string }) {
  return (
    <AdminErrorCard
      detail={detail}
      message={"The operations dashboard couldn't load live data from the API. Ticket Queue and the Interactive Map are unaffected — try reloading this page in a moment."}
      title="Dashboard Data Unavailable"
    />
  );
}
