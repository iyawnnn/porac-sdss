import { getAdminSessionFromApi } from "@/lib/api-client";
import { AdminAccountSecurityPanel } from "@/components/features/admin/account/AdminAccountSecurityPanel";

export default async function AdminAccountPage() {
  const session = await getAdminSessionFromApi();

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Account &amp; Security</h1>
        <p className="text-sm text-muted-foreground">Your staff profile and password.</p>
      </div>
      <AdminAccountSecurityPanel session={session} />
    </div>
  );
}
