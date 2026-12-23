import { getAdminSessionFromApi } from "@/lib/api-client";
import { AdminAccountSecurityPanel } from "@/components/features/admin/account/AdminAccountSecurityPanel";

export default async function AdminAccountPage() {
  const session = await getAdminSessionFromApi();

  // The global header already names the page; the heading stays for screen readers.
  return (
    <div className="mx-auto flex w-full max-w-2xl min-w-0 flex-col">
      <h1 className="sr-only">Account &amp; Security</h1>
      <AdminAccountSecurityPanel session={session} />
    </div>
  );
}
