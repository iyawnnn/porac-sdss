import { Skeleton } from "@/components/ui/skeleton";

export function BarangayProfileSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading barangay profile" className="flex min-w-0 flex-col gap-4">
      <Skeleton className="h-6 w-48 max-w-full" />
      <Skeleton className="h-44 w-full sm:h-28" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
      <Skeleton className="h-72 w-full" />
      <Skeleton className="h-36 w-full" />
    </div>
  );
}
