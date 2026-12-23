"use client";

import { useState } from "react";
import type { WorkOrderRow, WorkOrderStatus } from "@/lib/types/admin-work-orders";
import { WORK_ORDER_NEXT_STATUS, isFinalWorkOrder } from "@/lib/types/admin-work-orders";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { WorkOrderStatusBadge } from "./WorkOrderStatusBadge";

const STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  in_progress: "In Progress",
  completed: "Completed",
};

// Only the forward moves the API allows (manuscript revision Phase 5, step 5b):
// the current status and its one next status (pending -> in progress -> completed).
// Cancelling is a separate, destructive action in the details panel.
// Completed and Cancelled are final: just the badge, no control.
export function WorkOrderStatusSelect({
  workOrder,
  onUpdated,
}: {
  workOrder: WorkOrderRow;
  onUpdated: (workOrder: WorkOrderRow) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  if (isFinalWorkOrder(workOrder.status)) {
    return <WorkOrderStatusBadge status={workOrder.status} />;
  }

  const next = WORK_ORDER_NEXT_STATUS[workOrder.status];
  const options: WorkOrderStatus[] = [workOrder.status, ...(next ? [next] : [])];

  async function handleChange(status: string) {
    if (status === workOrder.status) return;
    setSaving(true);
    setError("");
    const res = await fetch(`/api/admin/work-orders/${workOrder.id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      onUpdated((await res.json()) as WorkOrderRow);
    } else {
      const data = await res.json().catch(() => null);
      setError(data?.message ?? "Could not change the status.");
    }
    setSaving(false);
  }

  return (
    <>
      <Select disabled={saving} onValueChange={handleChange} value={workOrder.status}>
        <SelectTrigger aria-label={`Status for work order #${workOrder.id}`} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((s) => (
            <SelectItem key={s} value={s}>
              {STATUS_LABELS[s]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
    </>
  );
}
