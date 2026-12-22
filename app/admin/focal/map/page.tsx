import { ApiError, apiGet } from "@/lib/api-client";
import type { FocalIntakeGeoRow } from "@/lib/types/admin-focal-intake";
import FocalMapLoader from "@/components/features/admin/focal/FocalMapLoader";
import { AdminErrorCard } from "@/components/features/admin/shared/AdminErrorCard";
import { AdminAccessDenied } from "@/components/features/admin/shared/AdminAccessDenied";

export default async function FocalMapPage() {
  let reports: FocalIntakeGeoRow[];
  try {
    reports = await apiGet<FocalIntakeGeoRow[]>("/admin/intake/geo");
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) return <AdminAccessDenied />;
    return (
      <AdminErrorCard
        detail={err instanceof Error ? err.message : undefined}
        message="The Interactive Map couldn't load live data from the API. Try reloading this page in a moment."
        title="Interactive Map Unavailable"
      />
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Interactive Map</h1>
        <p className="mt-1 text-sm text-muted-foreground tabular-nums">{reports.length === 0 ? "No intake reports on the map" : `${reports.length.toLocaleString("en-PH")} ${reports.length === 1 ? "intake report" : "intake reports"} on the map`}</p>
      </div>
      <div className="h-[calc(100dvh-11rem)] min-h-100 overflow-hidden rounded-xl border border-border">
        <FocalMapLoader reports={reports} />
      </div>
    </div>
  );
}
