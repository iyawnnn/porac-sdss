import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, apiGet } from "@/lib/api-client";
import { INTAKE_STATES, type FocalIntakeRow } from "@/lib/types/admin-focal-intake";
import { FocalIntakeQueue, type IntakeFilters } from "@/components/features/admin/focal/FocalIntakeQueue";
import { AdminErrorCard } from "@/components/features/admin/shared/AdminErrorCard";
import { AdminAccessDenied } from "@/components/features/admin/shared/AdminAccessDenied";

async function FocalIntakeQueueData({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const query = await searchParams;
  const flagged = query.flagged;
  // Validate-or-ignore, so an unknown value never becomes a filter that silently matches nothing.
  const pick = <T extends string>(value: string | undefined, allowed: readonly T[]): T | "" => (allowed as readonly string[]).includes(value ?? "") ? (value as T) : "";
  const filters: IntakeFilters = {
    state: pick(query.state, INTAKE_STATES),
    ack: pick(query.ack, ["pending", "done"] as const),
    screening: pick(query.screening, ["needed"] as const),
    ticket: pick(query.ticket, ["active", "closed"] as const),
    office: pick(query.office, ["MEO", "MDRRMO"] as const),
    category: query.category ?? "",
    barangay: query.barangay ?? "",
  };
  let rows: FocalIntakeRow[];
  try {
    rows = await apiGet<FocalIntakeRow[]>("/admin/intake");
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) return <AdminAccessDenied />;
    return (
      <AdminErrorCard
        detail={err instanceof Error ? err.message : undefined}
        message="The Intake Queue couldn't load live data from the API. Try reloading this page in a moment."
        title="Intake Queue Unavailable"
      />
    );
  }

  return <FocalIntakeQueue initialFilters={filters} initialFlaggedOnly={flagged === "true"} initialRows={rows} key={flagged === "true" ? "flagged" : "all"} />;
}

export default function FocalIntakeQueuePage(props: Parameters<typeof FocalIntakeQueueData>[0]) {
  return (
    <Suspense fallback={
      <div aria-label="Loading intake queue" aria-busy="true" className="flex flex-col gap-4">
        <Skeleton className="h-7 w-40" />
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="flex gap-2.5 border-b border-border px-3.5 py-2.5"><Skeleton className="h-8 w-80 max-w-full" /><Skeleton className="h-8 w-24" /></div>
          <div className="h-9 border-b border-border bg-muted/50" />
          {Array.from({ length: 8 }, (_, index) => (
            <div className="flex h-12 items-center gap-6 border-b border-border px-4" key={index}>
              <Skeleton className="h-4 w-28" /><Skeleton className="h-4 w-40" /><Skeleton className="h-4 w-24" /><Skeleton className="ml-auto h-4 w-20" />
            </div>
          ))}
        </div>
      </div>
    }>
      <FocalIntakeQueueData {...props} />
    </Suspense>
  );
}
