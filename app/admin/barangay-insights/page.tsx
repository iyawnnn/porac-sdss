import { Suspense } from "react";
import { ApiError, apiGet, getAdminSessionFromApi } from "@/lib/api-client";
import type { BarangayInsightsResponse } from "@/lib/types/admin-barangay-insights";
import { isSystemAdmin } from "@/lib/utils/adminScope";
import { BarangayInsightsWorkspace } from "@/components/features/admin/barangay-insights/BarangayInsightsWorkspace";
import { AdminErrorCard } from "@/components/features/admin/shared/AdminErrorCard";
import { AdminAccessDenied } from "@/components/features/admin/shared/AdminAccessDenied";
import { Skeleton } from "@/components/ui/skeleton";

async function BarangayInsightsData({ query }: { query: Record<string, string | undefined> }) {
  const session = await getAdminSessionFromApi();
  const office = query.office === "MEO" || query.office === "MDRRMO" ? query.office : undefined;
  const qs = office ? `?office=${office}` : "";

  let initialData: BarangayInsightsResponse;
  try {
    initialData = await apiGet<BarangayInsightsResponse>(`/admin/barangay-insights${qs}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) return <AdminAccessDenied />;
    return (
      <AdminErrorCard
        detail={err instanceof Error ? err.message : undefined}
        message="Barangay Insights couldn't load live data from the API. The Dashboard and Ticket Queue are unaffected — try reloading this page in a moment."
        title="Barangay Insights Unavailable"
      />
    );
  }

  return (
    <BarangayInsightsWorkspace
      initialData={initialData}
      isSystemAdmin={session ? isSystemAdmin(session) : false}
      sessionOffice={session?.office ?? undefined}
    />
  );
}

function BarangayInsightsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading barangay insights" className="flex min-w-0 flex-col gap-4">
      <Skeleton className="h-6 w-40" />
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="border-b border-border px-4 py-3"><Skeleton className="h-9 w-80 max-w-full" /></div>
        <div className="divide-y divide-border">
          {Array.from({ length: 9 }, (_, i) => (
            <div className="flex h-12 items-center justify-between gap-3 px-4" key={i}>
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-4 w-16" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default async function AdminBarangayInsightsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const query = await searchParams;
  return (
    <Suspense fallback={<BarangayInsightsSkeleton />}>
      <BarangayInsightsData query={query} />
    </Suspense>
  );
}
