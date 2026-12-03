import { Skeleton } from "@/components/ui/skeleton";

// Same frame as the loaded page: the phone info strip, then the map filling the rest of the viewport.
export default function CitizenMapLoading() {
  return (
    <div aria-busy="true" aria-label="Loading map" className="citizen-map-page flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-col gap-1.5 border-b border-border px-4 py-2.5 md:hidden">
        <Skeleton className="h-4 w-48 motion-reduce:animate-none" />
        <Skeleton className="h-3 w-64 max-w-full motion-reduce:animate-none" />
      </div>
      <Skeleton className="min-h-0 flex-1 rounded-none motion-reduce:animate-none" />
    </div>
  );
}
