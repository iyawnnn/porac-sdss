"use client";

import { useEffect, useId, useState } from "react";
import { ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import {
  WORK_ORDER_CANCELLATION_REASON_MAX_LENGTH,
  isFinalWorkOrder,
  type WorkOrderRow,
} from "@/lib/types/admin-work-orders";
import { WorkOrderStatusBadge } from "./WorkOrderStatusBadge";
import styles from "./TicketComboboxSelect.module.css";

// Plain substring match on "id title", so "#12" or "12" finds Work Order #12 (and titles with "12").
function matchCandidate(value: string, search: string) {
  return value.toLowerCase().includes(search.trim().replace(/^#/, "").toLowerCase()) ? 1 : 0;
}

// Cancel a pending or in-progress Work Order (manuscript revision Phase 5,
// step 5b): a required reason, and optionally the Work Order of the same
// ticket that replaces it (only its other active ones are offered). Cancelling
// is final and never changes the ticket's status; the API enforces the same
// rules (POST /admin/work-orders/:id/cancel).
export function CancelWorkOrderDialog({
  workOrder,
  open,
  onOpenChange,
  onCancelled,
}: {
  workOrder: WorkOrderRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCancelled: (workOrder: WorkOrderRow) => void;
}) {
  const reasonId = useId();
  const replacementLabelId = useId();
  const [reason, setReason] = useState("");
  const [replacement, setReplacement] = useState<number | null>(null);
  const [candidates, setCandidates] = useState<WorkOrderRow[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  // The picker's portal goes inside the dialog so its list scrolls with the wheel (see TicketComboboxSelect).
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [reasonError, setReasonError] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    let ignore = false;
    fetch(`/api/admin/work-orders?ticketId=${workOrder.ticket_id}&status=all&limit=50`)
      .then((res) => (res.ok ? res.json() : { workOrders: [] }))
      .then((data: { workOrders: WorkOrderRow[] }) => {
        if (!ignore) {
          setCandidates(data.workOrders.filter((w) => w.id !== workOrder.id && !isFinalWorkOrder(w.status)));
        }
      })
      .catch(() => {
        if (!ignore) setCandidates([]);
      });
    return () => {
      ignore = true;
    };
  }, [open, workOrder.id, workOrder.ticket_id]);

  const selected = candidates.find((w) => w.id === replacement) ?? null;

  function close() {
    setReason("");
    setReplacement(null);
    setPickerOpen(false);
    setReasonError("");
    setError("");
    setSubmitting(false);
    onOpenChange(false);
  }

  async function handleSubmit() {
    const trimmed = reason.trim();
    if (!trimmed) {
      setReasonError("A cancellation reason is required.");
      return;
    }
    setReasonError("");
    setError("");
    setSubmitting(true);
    const res = await fetch(`/api/admin/work-orders/${workOrder.id}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: trimmed, replacementWorkOrderId: replacement }),
    });
    if (res.ok) {
      onCancelled((await res.json()) as WorkOrderRow);
      close();
    } else {
      const data = await res.json().catch(() => null);
      setError(data?.message ?? "Could not cancel the work order.");
      setSubmitting(false);
    }
  }

  return (
    <Dialog onOpenChange={(next) => (next ? onOpenChange(true) : close())} open={open}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Cancel Work Order #{workOrder.id}</DialogTitle>
          <DialogDescription className="wrap-anywhere">
            &ldquo;{workOrder.title}&rdquo; becomes final and can no longer be edited or reopened. The ticket&apos;s
            status does not change.
          </DialogDescription>
        </DialogHeader>
        <FieldGroup className="gap-5">
          <Field data-invalid={reasonError ? true : undefined}>
            <FieldLabel htmlFor={reasonId}>Cancellation reason</FieldLabel>
            <Textarea
              aria-describedby={reasonError ? `${reasonId}-error` : undefined}
              aria-invalid={reasonError ? true : undefined}
              aria-required="true"
              id={reasonId}
              maxLength={WORK_ORDER_CANCELLATION_REASON_MAX_LENGTH}
              onChange={(e) => {
                setReason(e.target.value);
                if (reasonError && e.target.value.trim()) setReasonError("");
              }}
              placeholder="Why is this Work Order being cancelled?"
              rows={3}
              value={reason}
            />
            {reasonError && <FieldError id={`${reasonId}-error`}>{reasonError}</FieldError>}
          </Field>
          <Field>
            <FieldLabel id={replacementLabelId}>
              Replacement work order <span className="font-normal text-muted-foreground">(optional)</span>
            </FieldLabel>
            <div className="contents" ref={setContainer}>
              <Popover onOpenChange={setPickerOpen} open={pickerOpen}>
                <PopoverTrigger asChild>
                  <Button
                    aria-expanded={pickerOpen}
                    aria-labelledby={`${replacementLabelId} ${replacementLabelId}-value`}
                    className="w-full justify-between font-normal"
                    role="combobox"
                    type="button"
                    variant="outline"
                  >
                    <span className="flex min-w-0 items-center gap-1.5" id={`${replacementLabelId}-value`}>
                      {selected ? (
                        <>
                          <span className="font-mono text-xs text-muted-foreground tabular-nums">#{selected.id}</span>
                          <span className="truncate">{selected.title}</span>
                        </>
                      ) : (
                        <span className="text-muted-foreground">No replacement</span>
                      )}
                    </span>
                    <ChevronsUpDown aria-hidden="true" className="size-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-(--radix-popover-trigger-width) p-0" container={container}>
                  <Command filter={matchCandidate}>
                    <CommandInput placeholder="Search by ID or title…" />
                    <CommandList className={`${styles.scrollViewport} max-h-[min(16rem,40vh)] pr-1`}>
                      <CommandGroup forceMount>
                        <CommandItem
                          data-checked={replacement === null}
                          forceMount
                          onSelect={() => {
                            setReplacement(null);
                            setPickerOpen(false);
                          }}
                          value="no replacement"
                        >
                          No replacement
                        </CommandItem>
                      </CommandGroup>
                      {candidates.length > 0 && (
                        <CommandGroup heading="Active Work Orders on this ticket">
                          {candidates.map((w) => (
                            <CommandItem
                              data-checked={replacement === w.id}
                              key={w.id}
                              onSelect={() => {
                                setReplacement(w.id);
                                setPickerOpen(false);
                              }}
                              title={w.title}
                              value={`${w.id} ${w.title}`}
                            >
                              <span className="font-mono text-xs text-muted-foreground tabular-nums">#{w.id}</span>{" "}
                              <span className="min-w-0 flex-1 truncate">{w.title}</span>{" "}
                              <WorkOrderStatusBadge status={w.status} />
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      )}
                      <CommandEmpty>No matching Work Orders.</CommandEmpty>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>
            <FieldDescription>
              {candidates.length > 0
                ? "The other active Work Order that takes over this task, if any."
                : "This ticket has no other active Work Order."}
            </FieldDescription>
          </Field>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        </FieldGroup>
        <DialogFooter>
          <Button disabled={submitting} onClick={close} variant="outline">Keep Work Order</Button>
          <Button disabled={submitting} onClick={handleSubmit} variant="destructive">
            {submitting ? "Cancelling…" : "Cancel Work Order"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
