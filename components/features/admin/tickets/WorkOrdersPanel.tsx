"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ASSESSMENT_REQUIRED_MESSAGE, type WorkOrderRow } from "@/lib/types/admin-work-orders";
import { CreateWorkOrderDialog } from "@/components/features/admin/work-orders/CreateWorkOrderDialog";
import { WorkOrderStatusBadge } from "@/components/features/admin/work-orders/WorkOrderStatusBadge";
import { useWorkOrderDirectory } from "@/components/features/admin/work-orders/WorkOrderAssigneeSelect";
import { assigneeName, WorkOrderDetails, WorkOrderDue } from "@/components/features/admin/work-orders/WorkOrderDetails";
import { WorkOrderFinalState } from "@/components/features/admin/work-orders/WorkOrderFinalState";
import { EmptyState } from "@/components/features/admin/shared/EmptyState";
import { reloadTicketDetail } from "./reloadTicketDetail";

// Internal-only panel — work orders (and their notes) never appear on any
// citizen-facing route. Only rendered on the admin Ticket Detail page.
export function WorkOrdersPanel({
  ticketId,
  office,
  initialWorkOrders,
  readOnly = false,
  hasAssessment = true,
}: {
  ticketId: number;
  office: "MEO" | "MDRRMO";
  initialWorkOrders: WorkOrderRow[];
  // A merged-away ticket (manuscript revision Phase 3, step 3d) or a
  // Rejected one (step 5b): its Work Orders stay listed as history, with
  // no create or edit controls. The API refuses both.
  readOnly?: boolean;
  // Step 5b: a ticket needs an Operational Assessment with observed
  // conditions before a Work Order can be created (the API enforces it).
  hasAssessment?: boolean;
}) {
  const router = useRouter();
  const [workOrders, setWorkOrders] = useState(initialWorkOrders);
  const officeDirectory = useWorkOrderDirectory(workOrders.length > 0 ? office : undefined);

  // A new Work Order, or one moving to another status, changes what the rest
  // of Ticket Detail allows (Reassign, Refer, resolving), so the page
  // re-renders; notes, assignee and due-date edits only update this panel.
  function handleCreated(created: WorkOrderRow) {
    setWorkOrders((prev) => [created, ...prev]);
    reloadTicketDetail(router);
  }
  function handleUpdated(updated: WorkOrderRow) {
    const statusChanged = workOrders.find((w) => w.id === updated.id)?.status !== updated.status;
    setWorkOrders((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
    if (statusChanged) reloadTicketDetail(router);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium">Work orders ({workOrders.length})</h3>
        {!readOnly && hasAssessment && <CreateWorkOrderDialog office={office} onCreated={handleCreated} ticketId={ticketId} />}
      </div>
      {!readOnly && !hasAssessment && (
        <p className="text-xs text-muted-foreground" data-testid="work-order-assessment-required">
          {ASSESSMENT_REQUIRED_MESSAGE}
        </p>
      )}
      {!readOnly && !hasAssessment && (
        <a className="-mt-2 flex w-fit min-h-6 items-center text-xs font-medium text-primary hover:underline max-md:min-h-10" href="#operational-assessment">
          Go to Operational Assessment
        </a>
      )}
      {readOnly && <p className="text-xs text-muted-foreground">Work orders are read-only for this ticket.</p>}
      {!readOnly && hasAssessment && <p className="text-xs text-muted-foreground">Create a work order to assign a task to the responsible office.</p>}
      {workOrders.length === 0 ? (
        <EmptyState className="items-start p-0 text-left" title="No work orders yet for this ticket." />
      ) : (
        <ul className="divide-y divide-border">
          {workOrders.map((wo) => {
            // A reassigned ticket can keep final Work Orders of its previous office.
            const directory = wo.assigned_office === office ? officeDirectory : undefined;
            return (
              <li className="scroll-mt-20 py-3" data-testid={`work-order-${wo.id}`} id={`work-order-${wo.id}`} key={wo.id}>
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 text-sm font-medium wrap-anywhere">
                    <span className="text-muted-foreground tabular-nums">#{wo.id}</span> {wo.title}
                  </p>
                  <WorkOrderStatusBadge status={wo.status} />
                </div>
                <div className="mt-1 flex items-end justify-between gap-2">
                  <div className="min-w-0 text-xs text-muted-foreground">
                    <p className="wrap-anywhere">{assigneeName(wo, directory)}</p>
                    <WorkOrderDue workOrder={wo} />
                  </div>
                  <WorkOrderDetails directory={directory} onUpdated={handleUpdated} readOnly={readOnly} workOrder={wo} />
                </div>
                {wo.notes && <p className="mt-1 line-clamp-2 text-xs wrap-anywhere text-muted-foreground">{wo.notes}</p>}
                <WorkOrderFinalState compact replacementHref={(id) => `#work-order-${id}`} workOrder={wo} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
