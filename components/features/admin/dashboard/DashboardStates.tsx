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
    <div className="flex min-w-0 flex-col gap-4" aria-busy="true" aria-label="Loading operational dashboard">
      <div className="flex min-h-12 items-center justify-between gap-3">
        <div className="space-y-2"><Skeleton className="h-5 w-44" /><Skeleton className="h-4 w-28" /></div>
        <Skeleton className="h-8 w-36" />
      </div>
      <div className="grid min-w-0 gap-4 dashboard:grid-cols-[minmax(0,3fr)_minmax(0,7fr)]">
        <Card className="gap-0 divide-y divide-border py-0"><Rows count={7} /></Card>
        <Card className="gap-0 divide-y divide-border py-0"><Rows count={7} /></Card>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <Card className="min-h-28 gap-2 p-4" key={index}>
            <Skeleton className="h-4 w-28" />
            <div className="flex items-end justify-between gap-3"><Skeleton className="h-11 w-14" /><Skeleton className="h-9 w-20" /></div>
          </Card>
        ))}
      </div>
      <Card className="gap-0 py-0">
        <div className="flex min-h-12 items-center border-b border-border px-4"><Skeleton className="h-4 w-40" /></div>
        <div className="p-4"><Skeleton className="h-64 w-full" /></div>
      </Card>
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
