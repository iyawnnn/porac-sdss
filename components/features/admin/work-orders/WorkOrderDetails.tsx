"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowRightIcon, BanIcon, EyeIcon, LockIcon, PencilIcon } from "lucide-react";
import { isFinalWorkOrder, type WorkOrderListRow, type WorkOrderRow } from "@/lib/types/admin-work-orders";
import type { AdminDirectoryRow } from "@/lib/types/admin-directory";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { WorkOrderAssigneeSelect } from "./WorkOrderAssigneeSelect";
import { WorkOrderDueDateEditor } from "./WorkOrderDueDateEditor";
import { WorkOrderNotesEditor } from "./WorkOrderNotesEditor";
import { getDueState, WorkOrderStatusBadge } from "./WorkOrderStatusBadge";
import { WorkOrderStatusSelect } from "./WorkOrderStatusSelect";
import { PriorityBadge } from "./TicketComboboxSelect";
import { CancelWorkOrderDialog } from "./CancelWorkOrderDialog";

function formatDate(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function WorkOrderDue({ workOrder, className = "text-xs text-muted-foreground" }: { workOrder: WorkOrderRow; className?: string }) {
  const dueState = getDueState(workOrder.due_date, workOrder.status);
  return (
    <div className={`tabular-nums ${className}`}>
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

const dateTime = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });

// A staff name from the active-staff directory, or null while it is unknown here.
function staffName(id: number | null, directory: AdminDirectoryRow[] | null | undefined): string | null {
  if (id === null || !directory) return null;
  return directory.find((row) => row.id === id)?.name ?? `Former or unavailable staff (#${id})`;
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
  workOrder: WorkOrderRow | WorkOrderListRow;
  directory: AdminDirectoryRow[] | null | undefined;
  onUpdated: (workOrder: WorkOrderRow) => void;
  readOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  // Saves changed notes; false when that failed and the change is still unsaved.
  const flushNotes = useRef<(() => Promise<boolean>) | null>(null);
  const notesSaved = () => flushNotes.current?.() ?? Promise.resolve(true);
  const final = isFinalWorkOrder(workOrder.status);
  const record = readOnly || final;
  const createdBy = staffName(workOrder.created_by_admin_id, directory);
  // Only the Work Orders list joins the linked ticket's Operational Priority.
  const priority = "priority_index" in workOrder ? workOrder.priority_index : undefined;
  return (
    <Sheet onOpenChange={(next) => { if (next) setOpen(true); else void notesSaved().then((saved) => saved && setOpen(false)); }} open={open}>
      <SheetTrigger asChild>
        {/* Same outlined button either way, fixed width so the action column lines up; only the
            label and icon say whether the panel edits or just shows a closed Work Order. */}
        <Button aria-label={`${record ? "View" : "Edit"} work order #${workOrder.id}`} className="w-28 max-md:min-h-10" size="sm" variant="outline">
          {record ? <EyeIcon aria-hidden="true" /> : <PencilIcon aria-hidden="true" />}
          {record ? "View details" : "Edit"}
        </Button>
      </SheetTrigger>
      <SheetContent className="gap-0 overflow-y-auto bg-card data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
        <SheetHeader className="gap-1.5 border-b border-border px-5 py-4 pr-12">
          <div className="flex flex-wrap items-center gap-2">
            {/* The dialog's name: "Work order #id". The title below is its description. */}
            <SheetTitle className="font-mono text-xs font-normal text-muted-foreground tabular-nums">Work order #{workOrder.id}</SheetTitle>
            <WorkOrderStatusBadge status={workOrder.status} />
          </div>
          <SheetDescription className="text-base/6 font-semibold text-pretty wrap-anywhere text-foreground">{workOrder.title}</SheetDescription>
          {record && (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <LockIcon aria-hidden="true" className="size-3.5" />
              {final ? "Final record. It can no longer be changed." : "Read-only for this ticket."}
            </p>
          )}
        </SheetHeader>
        {/* A link can lead to this same page (a replacement's row), so following one closes the panel. */}
        <div
          className="flex flex-col divide-y divide-border px-5 [&>section]:py-4"
          onClick={(event) => { if ((event.target as Element).closest("a")) setOpen(false); }}
        >
          <section aria-labelledby={`wo-${workOrder.id}-overview`}>
            <h3 className={SECTION_TITLE} id={`wo-${workOrder.id}-overview`}>Overview</h3>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3">
              <Fact label="Responsible office">{workOrder.assigned_office}</Fact>
              <Fact label="Created">{dateTime.format(new Date(workOrder.created_at))}</Fact>
              {createdBy && <Fact label="Created by">{createdBy}</Fact>}
              {!final && <Fact label="Last updated">{dateTime.format(new Date(workOrder.updated_at))}</Fact>}
            </dl>
          </section>

          <section aria-labelledby={`wo-${workOrder.id}-ticket`}>
            <h3 className={SECTION_TITLE} id={`wo-${workOrder.id}-ticket`}>Linked ticket</h3>
            <Link
              className="group mt-2 flex items-center gap-3 rounded-lg border border-border px-3 py-2.5 transition-colors hover:bg-muted motion-reduce:transition-none"
              href={`/admin/tickets/${workOrder.ticket_id}`}
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">Ticket #{workOrder.ticket_id}</span>
                <span className="block text-xs text-muted-foreground">Evidence, assessment and location</span>
              </span>
              {priority !== undefined && priority !== null && (
                <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                  Op. Priority <PriorityBadge priorityIndex={priority} />
                </span>
              )}
              <ArrowRightIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
            </Link>
          </section>

          <section aria-labelledby={`wo-${workOrder.id}-assignment`}>
            <h3 className={SECTION_TITLE} id={`wo-${workOrder.id}-assignment`}>Assignment and scheduling</h3>
            {record ? (
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3">
                <Fact label="Assigned personnel">{assigneeName(workOrder, directory)}</Fact>
                <Fact label="Due date"><WorkOrderDue className="" workOrder={workOrder} /></Fact>
              </dl>
            ) : (
              <FieldGroup className="mt-3 grid gap-4 sm:grid-cols-2 max-md:[&_[role=combobox]]:h-10! max-md:[&_input]:h-10 max-md:[&_button]:min-h-10">
                <Field>
                  <FieldLabel asChild><span>Status</span></FieldLabel>
                  <WorkOrderStatusSelect onUpdated={onUpdated} workOrder={workOrder} />
                </Field>
                <Field>
                  <FieldLabel asChild><span>Due date</span></FieldLabel>
                  <WorkOrderDueDateEditor onUpdated={onUpdated} workOrder={workOrder} />
                </Field>
                <Field className="sm:col-span-2">
                  <FieldLabel asChild><span>Assigned personnel</span></FieldLabel>
                  <WorkOrderAssigneeSelect directory={directory} onUpdated={onUpdated} workOrder={workOrder} />
                </Field>
              </FieldGroup>
            )}
          </section>

          <section aria-labelledby={`wo-${workOrder.id}-notes`}>
            <h3 className={SECTION_TITLE} id={`wo-${workOrder.id}-notes`}>Internal notes</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">Staff only. Never shown to citizens.</p>
            {record ? (
              workOrder.notes
                ? <p className="mt-2 text-sm/6 wrap-anywhere whitespace-pre-wrap">{workOrder.notes}</p>
                : <p className="mt-2 text-sm text-muted-foreground">No notes.</p>
            ) : (
              <WorkOrderNotesEditor flushRef={flushNotes} onUpdated={onUpdated} workOrder={workOrder} />
            )}
          </section>

          {final && <FinalDetails workOrder={workOrder} />}

          {!record && (
            <section className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <p className="text-xs text-muted-foreground">Cancelling is final and needs a reason.</p>
              <Button
                className="border-danger-edge text-destructive hover:bg-danger-tint hover:text-destructive max-md:min-h-10"
                onClick={() => void notesSaved().then((saved) => saved && setCancelOpen(true))}
                size="sm"
                type="button"
                variant="outline"
              >
                <BanIcon aria-hidden="true" />
                Cancel Work Order
              </Button>
            </section>
          )}
        </div>
        {/* Outside the section above, which unmounts once the Work Order is cancelled. */}
        <CancelWorkOrderDialog onCancelled={onUpdated} onOpenChange={setCancelOpen} open={cancelOpen} workOrder={workOrder} />
      </SheetContent>
    </Sheet>
  );
}

const SECTION_TITLE = "text-sm font-semibold";

function Fact({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "col-span-full min-w-0" : "min-w-0"}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm wrap-anywhere">{children}</dd>
    </div>
  );
}

// What a Completed or Cancelled Work Order records (manuscript revision Phase 5, step 5b): the
// completion time, or the cancellation time, who, why and the replacement if one was named. A Work
// Order cancelled before 5b has none of these on record.
function FinalDetails({ workOrder }: { workOrder: WorkOrderRow }) {
  const completed = workOrder.status === "completed";
  return (
    <section aria-labelledby={`wo-${workOrder.id}-final`} data-testid="work-order-final">
      <h3 className={SECTION_TITLE} id={`wo-${workOrder.id}-final`}>{completed ? "Completion" : "Cancellation"}</h3>
      {completed ? (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3">
          <Fact label="Completed">{workOrder.completed_at ? dateTime.format(new Date(workOrder.completed_at)) : "Not recorded"}</Fact>
        </dl>
      ) : workOrder.cancelled_at ? (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3">
          <Fact label="Cancelled">{dateTime.format(new Date(workOrder.cancelled_at))}</Fact>
          <Fact label="Cancelled by">{workOrder.cancelled_by_name ?? "A staff member"}</Fact>
          <Fact label="Reason" wide><span className="whitespace-pre-wrap">{workOrder.cancellation_reason}</span></Fact>
          {workOrder.replacement_work_order_id !== null && (
            <Fact label="Replacement" wide>
              <Link
                className="font-medium text-primary underline-offset-2 hover:underline"
                href={`/admin/tickets/${workOrder.ticket_id}?tab=operations#work-order-${workOrder.replacement_work_order_id}`}
              >
                Work Order #{workOrder.replacement_work_order_id}
              </Link>
            </Fact>
          )}
        </dl>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">No cancellation details were recorded for this older Work Order.</p>
      )}
    </section>
  );
}
