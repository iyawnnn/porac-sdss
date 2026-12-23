"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ResolutionOutcome } from "@/lib/types/admin-tickets";
import { apiErrorMessage } from "@/lib/utils/api-error-message";
import { reloadTicketDetail } from "./reloadTicketDetail";

// The header's primary status action: the one eligible next step on the ladder
// Reported → Under Review → In Progress → Resolved, or why there is none. The
// stages themselves are history and live in the Activity feed.
export function TicketStatusAction({
  ticketId,
  currentStatus,
  nextStatus,
  readOnlyNote,
  hasActiveWorkOrders,
  workOrdersLink,
}: {
  ticketId: number;
  currentStatus: string;
  nextStatus: string | undefined;
  // Shown instead of the button on a read-only (merged-away) ticket.
  readOnlyNote?: string;
  hasActiveWorkOrders: boolean;
  // Shown under the restriction when active Work Orders hold back resolving.
  workOrdersLink?: ReactNode;
}) {
  const router = useRouter();
  const [advancing, setAdvancing] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [advanceError, setAdvanceError] = useState("");
  const [showResolveModal, setShowResolveModal] = useState(false);

  async function advanceStatus() {
    setAdvancing(true);
    setAdvanceError("");
    // expectedStatus is the status this page shows: if the ticket has moved
    // on since (another tab, another admin), the API answers 409 instead of
    // advancing it a second step (IAN-32).
    const res = await fetch(`/api/admin/tickets/${ticketId}/status`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ expectedStatus: currentStatus }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      setAdvanceError(apiErrorMessage(data, "Could not advance this ticket's status."));
    }
    // Refresh either way (a 409 means this page is out of date), and keep the
    // button disabled until the refreshed page has rendered.
    startRefresh(() => reloadTicketDetail(router));
    setAdvancing(false);
  }

  function handleAdvanceClick() {
    if (nextStatus === "Resolved") {
      setShowResolveModal(true);
      return;
    }
    void advanceStatus();
  }

  const blockedByWorkOrders = nextStatus === "Resolved" && hasActiveWorkOrders;
  const busy = advancing || refreshing;

  return (
    <div className="flex min-w-0 flex-col items-start gap-1 sm:items-end sm:text-right">
      {readOnlyNote ? (
        <p className="text-sm text-muted-foreground">{readOnlyNote}</p>
      ) : nextStatus ? (
        <>
          <Button
            aria-describedby={blockedByWorkOrders ? "ticket-next-step" : undefined}
            className="max-md:min-h-10"
            disabled={busy}
            onClick={handleAdvanceClick}
            size="sm"
          >
            {busy ? "Updating..." : nextStatus === "Resolved" ? "Resolve ticket" : `Advance to ${nextStatus}`}
          </Button>
          {blockedByWorkOrders && (
            <>
              <p className="max-w-72 text-xs text-muted-foreground" id="ticket-next-step">
                Resolve after all work orders are completed or cancelled.
              </p>
              {workOrdersLink}
            </>
          )}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">{currentStatus === "Rejected" ? "This ticket was rejected." : "No further status transition."}</p>
      )}
      {advanceError && (
        <p className="max-w-72 text-xs text-destructive" role="alert">
          {advanceError}
        </p>
      )}

      <ResolveDialog
        onOpenChange={setShowResolveModal}
        expectedStatus={currentStatus}
        onResolved={() => {
          setShowResolveModal(false);
          startRefresh(() => reloadTicketDetail(router));
        }}
        open={showResolveModal}
        ticketId={ticketId}
      />
    </div>
  );
}

// Resolving needs an outcome and resolution notes (manuscript revision Phase
// 5, step 5c); the photo stays optional. The API enforces the same rules and
// its 400/409 messages (a missing referral for External referral, an active
// Work Order) are shown inline as they come back.
const RESOLUTION_OUTCOMES: { value: ResolutionOutcome; label: string; hint: string }[] = [
  {
    value: "MUNICIPAL_ACTION_COMPLETED",
    label: "Municipal action completed",
    hint: "The office fixed it.",
  },
  {
    value: "EXTERNAL_REFERRAL",
    label: "External referral",
    hint: "Handed to an outside agency. Needs a referral recorded on this ticket.",
  },
];
const RESOLUTION_NOTES_MAX_LENGTH = 2000;

function ResolveDialog({
  ticketId,
  expectedStatus,
  open,
  onOpenChange,
  onResolved,
}: {
  ticketId: number;
  expectedStatus: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onResolved: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ResolutionOutcome | "">("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [outcomeError, setOutcomeError] = useState("");
  const [notesError, setNotesError] = useState("");
  const [error, setError] = useState("");

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const next = e.target.files?.[0] ?? null;
    setFile(next);
    setPreview(next ? URL.createObjectURL(next) : null);
  }

  async function handleSubmit() {
    const trimmed = notes.trim();
    const missingOutcome = outcome === "";
    const notesProblem = !trimmed
      ? "Resolution notes are required."
      : trimmed.length > RESOLUTION_NOTES_MAX_LENGTH
        ? `Resolution notes must be ${RESOLUTION_NOTES_MAX_LENGTH} characters or fewer.`
        : "";
    setOutcomeError(missingOutcome ? "Choose an outcome." : "");
    setNotesError(notesProblem);
    if (missingOutcome || notesProblem) return;

    setSubmitting(true);
    setError("");

    const formData = new FormData();
    if (file) formData.append("image", file);
    formData.append("outcome", outcome);
    formData.append("notes", trimmed);
    formData.append("expectedStatus", expectedStatus);

    const res = await fetch(`/api/admin/tickets/${ticketId}/status`, { method: "POST", body: formData });
    if (res.ok) {
      onResolved();
    } else {
      const data = await res.json().catch(() => null);
      setError(
        res.status === 413
          ? "This photo is too large. Choose a photo under 8 MB."
          : apiErrorMessage(data, "Could not mark this ticket resolved."),
      );
      setSubmitting(false);
    }
  }

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent aria-label="Mark ticket resolved" className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Mark ticket resolved</DialogTitle>
          <DialogDescription>Choose the outcome and write the resolution notes. A proof photo is optional.</DialogDescription>
        </DialogHeader>

        <fieldset aria-describedby={outcomeError ? "resolve-outcome-error" : undefined}>
          <legend className="mb-1.5 block text-sm font-medium">Outcome</legend>
          <div className="space-y-2">
            {RESOLUTION_OUTCOMES.map((option) => (
              <label
                className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border p-3 text-sm transition-colors hover:bg-muted/50 has-[:checked]:border-primary has-[:checked]:bg-accent"
                key={option.value}
              >
                <input
                  checked={outcome === option.value}
                  className="mt-0.5 accent-primary"
                  name="resolve-outcome"
                  onChange={() => {
                    setOutcome(option.value);
                    setOutcomeError("");
                  }}
                  type="radio"
                  value={option.value}
                />
                <span>
                  <span className="block font-medium">{option.label}</span>
                  <span className="block text-xs text-muted-foreground">{option.hint}</span>
                </span>
              </label>
            ))}
          </div>
          {outcomeError && (
            <p className="mt-1 text-xs text-destructive" id="resolve-outcome-error">
              {outcomeError}
            </p>
          )}
        </fieldset>

        <div>
          <label className="mb-1.5 block text-sm font-medium" htmlFor="resolve-notes">
            Resolution notes (shown to the citizen)
          </label>
          <Textarea
            aria-describedby={notesError ? "resolve-notes-error" : undefined}
            aria-invalid={notesError ? true : undefined}
            id="resolve-notes"
            maxLength={RESOLUTION_NOTES_MAX_LENGTH}
            onChange={(e) => {
              setNotes(e.target.value);
              setNotesError("");
            }}
            placeholder="What was done, or which agency it was referred to"
            rows={3}
            value={notes}
          />
          {notesError && (
            <p className="mt-1 text-xs text-destructive" id="resolve-notes-error">
              {notesError}
            </p>
          )}
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-medium" htmlFor="resolve-photo">
            Resolution photo (optional)
          </label>
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img alt="Preview of the selected resolution proof photo, not yet uploaded" className="mb-2 h-32 w-full rounded-lg object-cover" src={preview} />
          ) : (
            <div className="mb-2 flex h-32 w-full items-center justify-center rounded-lg border border-dashed border-border bg-muted/40 text-xs text-muted-foreground">No photo selected</div>
          )}
          <Input accept="image/*" id="resolve-photo" onChange={handleFileChange} type="file" />
        </div>

        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}

        <DialogFooter>
          <Button disabled={submitting} onClick={() => onOpenChange(false)} variant="outline">
            Cancel
          </Button>
          <Button disabled={submitting} onClick={handleSubmit}>
            {submitting ? "Resolving..." : "Mark resolved"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
