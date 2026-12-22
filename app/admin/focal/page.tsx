import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, apiGet } from "@/lib/api-client";
import type { FocalDashboardCounts, FocalDashboardReports } from "@/lib/types/admin-focal-dashboard";
import { FocalDashboard } from "@/components/features/admin/focal/FocalDashboard";
import { AdminErrorCard } from "@/components/features/admin/shared/AdminErrorCard";
import { AdminAccessDenied } from "@/components/features/admin/shared/AdminAccessDenied";

async function FocalDashboardData({ searchParams }: {
  searchParams: Promise<{ page?: string; pageSize?: string }>;
}) {
  const query = await searchParams;
  const params = new URLSearchParams();
  if (query.page) params.set("page", query.page);
  if (query.pageSize) params.set("pageSize", query.pageSize);
  let counts: FocalDashboardCounts;
  let reports: FocalDashboardReports;
  try {
    [counts, reports] = await Promise.all([
      apiGet<FocalDashboardCounts>("/admin/focal-dashboard"),
      apiGet<FocalDashboardReports>(`/admin/focal-dashboard/reports?${params}`),
    ]);
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) return <AdminAccessDenied />;
    return (
      <AdminErrorCard
        detail={err instanceof Error ? err.message : undefined}
        message="The Focal Dashboard couldn't load live data from the API. Try reloading this page in a moment."
        title="Focal Dashboard Unavailable"
      />
    );
  }

  return <FocalDashboard counts={counts} reportsPage={reports} />;
}

export default function FocalDashboardPage(props: Parameters<typeof FocalDashboardData>[0]) {
  return (
    <Suspense fallback={
      <div aria-label="Loading Focal Dashboard" aria-busy="true" className="space-y-4">
        <Skeleton className="h-12 w-56 max-w-full" />
        <Skeleton className="h-56 rounded-xl sm:h-40" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    }>
      <FocalDashboardData {...props} />
    </Suspense>
  );
}
