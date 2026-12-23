"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { WrenchIcon } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TABLE_HEAD_CLASS } from "@/components/features/admin/shared/tableHead";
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
    <>
      <header className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-border px-4 py-2">
        <h2 className="text-sm font-medium">
          Work orders <span className="font-normal text-muted-foreground tabular-nums">({workOrders.length})</span>
        </h2>
        {!readOnly && hasAssessment && <CreateWorkOrderDialog office={office} onCreated={handleCreated} ticketId={ticketId} />}
      </header>

      {/* Why there is no New Work Order button: the assessment section above holds the action. */}
      {!readOnly && !hasAssessment && (
        <p className="border-b border-border px-4 py-2 text-xs text-muted-foreground" data-testid="work-order-assessment-required">
          {ASSESSMENT_REQUIRED_MESSAGE}
        </p>
      )}
      {readOnly && <p className="border-b border-border px-4 py-2 text-xs text-muted-foreground">Work orders are read-only for this ticket.</p>}

      {workOrders.length === 0 ? (
        <EmptyState
          className="px-4 py-6"
          description={!readOnly && hasAssessment ? "Create a work order to assign a task to the responsible office." : undefined}
          icon={WrenchIcon}
          title="No work orders yet for this ticket."
        />
      ) : (
        // The Work Orders page's table: same columns and the same View/Edit drawer per row.
        <div className="min-w-0 overflow-x-auto">
          <Table className="min-w-[40rem] table-fixed [&_td]:px-3 [&_td]:py-2.5 [&_td:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th]:h-9 [&_th]:px-3 [&_th:first-child]:pl-4 [&_th:last-child]:pr-4">
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead className={TABLE_HEAD_CLASS}>Work order</TableHead>
                <TableHead className={`${TABLE_HEAD_CLASS} w-28 text-center`}>Status</TableHead>
                <TableHead className={`${TABLE_HEAD_CLASS} w-28 text-center`}>Due date</TableHead>
                <TableHead className={`${TABLE_HEAD_CLASS} w-[22%]`}>Assigned personnel</TableHead>
                <TableHead className={`${TABLE_HEAD_CLASS} w-36 text-right`}>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {workOrders.map((wo) => {
                // A reassigned ticket can keep final Work Orders of its previous office.
                const directory = wo.assigned_office === office ? officeDirectory : undefined;
                return (
                  <TableRow className="scroll-mt-28" data-testid={`work-order-${wo.id}`} id={`work-order-${wo.id}`} key={wo.id}>
                    <TableCell className="whitespace-normal">
                      <p className="text-sm font-medium wrap-anywhere">
                        <span className="mr-1 font-mono text-xs font-normal text-muted-foreground tabular-nums">#{wo.id}</span>
                        {wo.title}
                      </p>
                      {wo.notes && <p className="mt-0.5 line-clamp-1 text-xs wrap-anywhere text-muted-foreground">{wo.notes}</p>}
                      <WorkOrderFinalState replacementHref={(id) => `#work-order-${id}`} workOrder={wo} />
                    </TableCell>
                    <TableCell className="text-center">
                      <WorkOrderStatusBadge status={wo.status} />
                    </TableCell>
                    <TableCell className="text-center text-xs">
                      <WorkOrderDue workOrder={wo} />
                    </TableCell>
                    <TableCell className="text-sm whitespace-normal">
                      <span className="line-clamp-2 wrap-anywhere">{assigneeName(wo, directory)}</span>
                    </TableCell>
                    <TableCell className="text-right">
                      <WorkOrderDetails directory={directory} onUpdated={handleUpdated} readOnly={readOnly} workOrder={wo} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
