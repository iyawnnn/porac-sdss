import { getAdminSessionFromApi } from "@/lib/api-client";
import { MUNICIPALITY } from "@/lib/municipality-config";
import { isOperationalPersonnel } from "@/lib/utils/adminScope";
import { ReportsWorkspace } from "@/components/features/admin/reports/ReportsWorkspace";
import { AdminAccessDenied } from "@/components/features/admin/shared/AdminAccessDenied";

// Renders the export workspace straight away: the Operational Summary loads its counts in the
// browser, so the page no longer waits on the full dashboard request (~17 s on the preview data).
export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [query, session] = await Promise.all([searchParams, getAdminSessionFromApi()]);
  // Exports and the summary are operational Personnel only (OperationalStaffGuard); the System
  // Administrator and Focal Personnel see the same access-denied state the API would give.
  if (!session || !isOperationalPersonnel(session) || !session.office) return <AdminAccessDenied />;

  return (
    <ReportsWorkspace
      adminName={session.adminName}
      initialQuery={query}
      municipalityName={MUNICIPALITY.name}
      office={session.office}
    />
  );
}
