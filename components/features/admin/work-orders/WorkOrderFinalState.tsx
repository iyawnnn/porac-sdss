import type { WorkOrderRow } from "@/lib/types/admin-work-orders";

function when(iso: string): string {
  return new Date(iso).toLocaleString();
}

// What a Completed or Cancelled Work Order records (manuscript revision
// Phase 5, step 5b), as a short summary under a Ticket Detail list row: completion
// time, or who cancelled it, when, the reason cut to two lines and the replacement.
// The details panel (WorkOrderDetails) has all of it. A Work Order cancelled before
// 5b has no reason on record. Renders nothing for a pending or in-progress one.
export function WorkOrderFinalState({
  workOrder,
  replacementHref,
}: {
  workOrder: WorkOrderRow;
  replacementHref: (id: number) => string;
}) {
  if (workOrder.status === "completed") {
    return (
      <p className="mt-1 text-xs text-muted-foreground" data-testid="work-order-final">
        Completed{workOrder.completed_at ? ` on ${when(workOrder.completed_at)}` : ""}
      </p>
    );
  }
  if (workOrder.status !== "cancelled") return null;
  if (!workOrder.cancelled_at) {
    return (
      <p className="mt-1 text-xs text-muted-foreground" data-testid="work-order-final">
        Cancelled. No reason recorded (legacy).
      </p>
    );
  }
  return (
    <div className="mt-1 flex flex-col gap-0.5 text-xs wrap-anywhere whitespace-normal text-muted-foreground" data-testid="work-order-final">
      <p>
        Cancelled by {workOrder.cancelled_by_name ?? "a staff member"} on {when(workOrder.cancelled_at)}
      </p>
      <p className="line-clamp-2 text-foreground">Reason: {workOrder.cancellation_reason}</p>
      {workOrder.replacement_work_order_id !== null && (
        <p>
          Replaced by{" "}
          <a className="font-medium underline" href={replacementHref(workOrder.replacement_work_order_id)}>
            Work Order #{workOrder.replacement_work_order_id}
          </a>
        </p>
      )}
    </div>
  );
}
