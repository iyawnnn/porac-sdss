import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function TicketDetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading ticket detail" className="space-y-4">
      <div className="space-y-2">
        <Skeleton className="h-7 w-96 max-w-full" />
        <Skeleton className="h-6 w-64 max-w-full" />
        <Skeleton className="h-4 w-64 max-w-full" />
      </div>

      <Card className="gap-0 py-0">
        <div className="flex h-12 items-center border-b border-border px-4"><Skeleton className="h-4 w-24" /></div>
        <CardContent className="flex flex-col gap-4 px-4 py-3 md:flex-row md:items-center">
          <div className="grid flex-1 grid-cols-4 gap-1">
            {Array.from({ length: 4 }).map((_, i) => (
              <div className="mx-auto flex flex-col items-center gap-2" key={i}>
                <Skeleton className="size-8 rounded-full" />
                <Skeleton className="h-3 w-12" />
              </div>
            ))}
          </div>
          <div className="space-y-2 md:w-56 md:border-l md:pl-4">
            <Skeleton className="h-10 w-full md:h-9 md:w-36" />
            <Skeleton className="h-3 w-full max-w-48" />
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card className="gap-0 py-0">
          <div className="flex h-12 items-center border-b border-border px-4"><Skeleton className="h-4 w-28" /></div>
          <CardContent className="space-y-3 px-4 py-3">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-4 w-64 max-w-full" />
            <Skeleton className="h-56 w-full rounded-lg sm:h-64" />
            <Skeleton className="h-4 w-48" />
          </CardContent>
        </Card>
        <Card className="gap-0 py-0">
          <div className="flex h-12 items-center border-b border-border px-4"><Skeleton className="h-4 w-28" /></div>
          <CardContent className="space-y-3 px-4 py-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-8 w-32" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
