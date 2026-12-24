import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, apiGet } from "@/lib/api-client";
import type { FocalDashboardCounts, FocalDashboardReports } from "@/lib/types/admin-focal-dashboard";
import { isActiveTicketStatus, type FocalIntakeRow } from "@/lib/types/admin-focal-intake";
import type { FocalQueueCounts } from "@/components/features/admin/focal/FocalDashboard";
import { focalNextStep, type FocalNextStep } from "@/lib/utils/focal-next-step";
import { FocalDashboard } from "@/components/features/admin/focal/FocalDashboard";
import { AdminErrorCard } from "@/components/features/admin/shared/AdminErrorCard";
import { AdminAccessDenied } from "@/components/features/admin/shared/AdminAccessDenied";

async function FocalDashboardData({ searchParams }: {
  searchParams: Promise<{ page?: string; pageSize?: string }>;
}) {
  const query = await searchParams;
  const params = new URLSearchParams();
  if (query.page) params.set("page", query.page);
  params.set("pageSize", query.pageSize ?? "10");
  let counts: FocalDashboardCounts;
  let reports: FocalDashboardReports;
  let rows: FocalIntakeRow[];
  try {
    [counts, reports, rows] = await Promise.all([
      apiGet<FocalDashboardCounts>("/admin/focal-dashboard"),
      apiGet<FocalDashboardReports>(`/admin/focal-dashboard/reports?${params}`),
      apiGet<FocalIntakeRow[]>("/admin/intake"),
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

  // The action counts come from the same rows and rules the Intake Queue filters, so each KPI
  // matches the queue it links to. Only active tickets count as waiting on Focal.
  const queue: FocalQueueCounts = {
    awaitingAck: rows.filter((r) => r.intakeState === "New" && isActiveTicketStatus(r.ticketStatus)).length,
    needsScreening: rows.filter((r) => r.needsScreening).length,
    flaggedActive: rows.filter((r) => r.flags.length > 0 && isActiveTicketStatus(r.ticketStatus)).length,
  };
  // The dashboard rows carry no ticket status or acknowledgment time, so each Next Step comes
  // from the same intake row the queue shows.
  const byId = new Map(rows.map((r) => [r.reportId, r]));
  const steps: Record<number, FocalNextStep> = {};
  for (const item of reports.items) {
    const row = byId.get(item.reportId);
    if (row) steps[item.reportId] = focalNextStep(row);
  }
  return <FocalDashboard counts={counts} queue={queue} reportsPage={reports} steps={steps} />;
}

export default function FocalDashboardPage(props: Parameters<typeof FocalDashboardData>[0]) {
  return (
    <Suspense fallback={
      <div aria-label="Loading Focal Dashboard" aria-busy="true" className="flex flex-col gap-4">
        <Skeleton className="h-7 w-48" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => <Skeleton className="h-[106px] rounded-xl" key={i} />)}
        </div>
        <Skeleton className="h-[540px] rounded-xl" />
      </div>
    }>
      <FocalDashboardData {...props} />
    </Suspense>
  );
}
