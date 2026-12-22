"use client";

import { useEffect, useState } from "react";
import { isFinalWorkOrder, type WorkOrderRow } from "@/lib/types/admin-work-orders";
import type { AdminDirectoryRow } from "@/lib/types/admin-directory";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const UNASSIGNED = "unassigned";

export function useWorkOrderDirectory(office: WorkOrderRow["assigned_office"] | undefined) {
  const [result, setResult] = useState<{ office: WorkOrderRow["assigned_office"]; entries: AdminDirectoryRow[] }>();
  useEffect(() => {
    if (!office) return;
    const controller = new AbortController();
    fetch(`/api/admin/admins/directory?office=${office}`, { signal: controller.signal })
      .then((res) => res.ok ? res.json() : [])
      .catch(() => [])
      .then((entries: AdminDirectoryRow[]) => {
        if (!controller.signal.aborted) setResult({ office, entries });
      });
    return () => controller.abort();
  }, [office]);
  return result && result.office === office ? result.entries : null;
}

// Office-scoped by the work order's own (fixed) assigned_office — never the
// caller's office — so this reflects exactly who GET /admin/admins/directory
// would let a caller assign here, on the same office the backend validates
// assignedAdminId against.
export function WorkOrderAssigneeSelect({
  workOrder,
  onUpdated,
  directory: suppliedDirectory,
}: {
  workOrder: WorkOrderRow;
  onUpdated: (workOrder: WorkOrderRow) => void;
  directory?: AdminDirectoryRow[] | null;
}) {
  const fetchedDirectory = useWorkOrderDirectory(suppliedDirectory === undefined ? workOrder.assigned_office : undefined);
  const directory = suppliedDirectory === undefined ? fetchedDirectory : suppliedDirectory;
  const [saving, setSaving] = useState(false);

  async function handleChange(value: string) {
    const assignedAdminId = value === UNASSIGNED ? null : Number(value);
    if (assignedAdminId === workOrder.assigned_admin_id) return;
    setSaving(true);
    const res = await fetch(`/api/admin/work-orders/${workOrder.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assignedAdminId }),
    });
    if (res.ok) {
      onUpdated((await res.json()) as WorkOrderRow);
    }
    setSaving(false);
  }

  return (
    <Select
      disabled={!directory || saving || isFinalWorkOrder(workOrder.status)}
      onValueChange={handleChange}
      value={workOrder.assigned_admin_id != null ? String(workOrder.assigned_admin_id) : UNASSIGNED}
    >
      <SelectTrigger aria-label={`Assigned admin for work order #${workOrder.id}`} className="h-8 w-48" size="sm">
        <SelectValue placeholder="Unassigned / Office-wide" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={UNASSIGNED}>Unassigned / Office-wide</SelectItem>
        {directory?.map((a) => (
          <SelectItem key={a.id} value={String(a.id)}>{a.name}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
