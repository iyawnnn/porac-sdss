"use client";

import { useState } from "react";
import Link from "next/link";
import { EyeIcon, PencilIcon } from "lucide-react";
import { isFinalWorkOrder, type WorkOrderRow } from "@/lib/types/admin-work-orders";
import type { AdminDirectoryRow } from "@/lib/types/admin-directory";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { WorkOrderAssigneeSelect } from "./WorkOrderAssigneeSelect";
import { WorkOrderDueDateEditor } from "./WorkOrderDueDateEditor";
import { WorkOrderFinalState } from "./WorkOrderFinalState";
import { WorkOrderNotesEditor } from "./WorkOrderNotesEditor";
import { getDueState, WorkOrderStatusBadge } from "./WorkOrderStatusBadge";
import { WorkOrderStatusSelect } from "./WorkOrderStatusSelect";

function formatDate(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function WorkOrderDue({ workOrder }: { workOrder: WorkOrderRow }) {
  const dueState = getDueState(workOrder.due_date, workOrder.status);
  return (
    <div className="text-xs text-muted-foreground tabular-nums">
      {workOrder.due_date ? <time dateTime={workOrder.due_date}>{formatDate(workOrder.due_date)}</time> : "No due date"}
      {dueState === "overdue" && <p className="font-medium text-destructive">Overdue</p>}
      {dueState === "due_today" && <p className="font-medium text-warning">Due today</p>}
    </div>
  );
}

export function assigneeName(workOrder: WorkOrderRow, directory: AdminDirectoryRow[] | null | undefined) {
  if (workOrder.assigned_admin_id === null) return "Unassigned";
  return directory?.find(({ id }) => id === workOrder.assigned_admin_id)?.name
    // The directory lists active staff only, so a missing id is usually a deactivated account.
    ?? (directory ? `Former or unavailable staff (#${workOrder.assigned_admin_id})` : "Loading…");
}

// Edit panel for an active Work Order, read-only record for a Completed or
// Cancelled one (or any one on a read-only ticket). Shared by the Work Orders
// list and Ticket Detail's Work Orders panel.
export function WorkOrderDetails({
  workOrder,
  directory,
  onUpdated,
  readOnly = false,
}: {
  workOrder: WorkOrderRow;
  directory: AdminDirectoryRow[] | null | undefined;
  onUpdated: (workOrder: WorkOrderRow) => void;
  readOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const record = readOnly || isFinalWorkOrder(workOrder.status);
  return (
    <Sheet onOpenChange={setOpen} open={open}>
      <SheetTrigger asChild>
        {/* Same outlined button either way, fixed width so the action column lines up; only the
            label and icon say whether the panel edits or just shows a closed Work Order. */}
        <Button aria-label={`${record ? "View" : "Edit"} work order #${workOrder.id}`} className="w-28 max-md:min-h-10" size="sm" variant="outline">
          {record ? <EyeIcon aria-hidden="true" /> : <PencilIcon aria-hidden="true" />}
          {record ? "View details" : "Edit"}
        </Button>
      </SheetTrigger>
      <SheetContent className="gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader className="border-b border-border pr-12">
          <SheetTitle className="wrap-anywhere">Work order #{workOrder.id}</SheetTitle>
          <SheetDescription className="wrap-anywhere">{workOrder.title}</SheetDescription>
        </SheetHeader>
        {/* A link can lead to this same page (a replacement's row), so following one closes the panel. */}
        <div className="flex flex-col gap-4 px-4 py-4" onClick={(event) => { if ((event.target as Element).closest("a")) setOpen(false); }}>
          <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <div><dt className="text-xs text-muted-foreground">Office</dt><dd>{workOrder.assigned_office}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Created</dt><dd>{formatDate(workOrder.created_at)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Linked ticket</dt><dd><Link className="inline-flex min-h-6 items-center text-primary hover:underline" href={`/admin/tickets/${workOrder.ticket_id}`}>Ticket #{workOrder.ticket_id}</Link></dd></div>
          </dl>
          {record ? (
            <>
              <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                <div><dt className="text-xs text-muted-foreground">Status</dt><dd><WorkOrderStatusBadge status={workOrder.status} /></dd></div>
                <div><dt className="text-xs text-muted-foreground">Assigned</dt><dd>{assigneeName(workOrder, directory)}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Due</dt><dd><WorkOrderDue workOrder={workOrder} /></dd></div>
              </dl>
              <WorkOrderFinalState replacementHref={(id) => `/admin/tickets/${workOrder.ticket_id}#work-order-${id}`} workOrder={workOrder} />
              {workOrder.notes && <section aria-labelledby="work-order-notes"><h3 className="text-sm font-medium" id="work-order-notes">Internal notes</h3><p className="mt-1.5 text-sm wrap-anywhere whitespace-pre-wrap">{workOrder.notes}</p></section>}
            </>
          ) : (
            <FieldGroup className="gap-4 max-md:[&_[role=combobox]]:h-10! max-md:[&_input]:h-10 max-md:[&_button]:min-h-10">
              <Field>
                <FieldLabel asChild><span>Status</span></FieldLabel>
                <WorkOrderStatusSelect onUpdated={onUpdated} workOrder={workOrder} />
              </Field>
              <Field>
                <FieldLabel asChild><span>Assigned admin</span></FieldLabel>
                <WorkOrderAssigneeSelect directory={directory} onUpdated={onUpdated} workOrder={workOrder} />
              </Field>
              <Field>
                <FieldLabel asChild><span>Due date</span></FieldLabel>
                <WorkOrderDueDateEditor onUpdated={onUpdated} workOrder={workOrder} />
              </Field>
              <Field>
                <FieldLabel asChild><span>Internal notes</span></FieldLabel>
                <WorkOrderNotesEditor onUpdated={onUpdated} workOrder={workOrder} />
              </Field>
            </FieldGroup>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
