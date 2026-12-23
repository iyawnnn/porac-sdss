"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { apiErrorMessage } from "@/lib/utils/api-error-message";
import { reloadTicketDetail } from "./reloadTicketDetail";

// Rejection is a terminal alternative to the status ladder, so it asks for
// confirmation in its own dialog: a required reason (sent to the citizen) and
// a destructive confirm. The API enforces the same rules (POST /reject).
export function RejectTicketDialog({ ticketId, hasActiveWorkOrders }: { ticketId: number; hasActiveWorkOrders: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit() {
    const trimmed = reason.trim();
    if (!trimmed) {
      setError("A reason is required");
      return;
    }
    setSubmitting(true);
    setError("");

    const res = await fetch(`/api/admin/tickets/${ticketId}/reject`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: trimmed }),
    });

    if (res.ok) {
      setOpen(false);
      reloadTicketDetail(router);
    } else {
      const data = await res.json().catch(() => null);
      setError(apiErrorMessage(data, "Reject failed"));
    }
    setSubmitting(false);
  }

  return (
    <Dialog
      onOpenChange={(next) => {
        if (submitting) return;
        setOpen(next);
        if (!next) setError("");
      }}
      open={open}
    >
      <DialogTrigger asChild>
        <Button className="text-destructive hover:bg-destructive/5 hover:text-destructive max-md:min-h-10" size="sm" variant="outline">
          Reject ticket…
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reject Ticket #{ticketId}</DialogTitle>
          <DialogDescription>
            The reason is sent to the citizen. This action cannot be undone.
            {hasActiveWorkOrders && " Complete or cancel active work orders first."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="reject-reason">
            Rejection reason
          </label>
          <Textarea
            id="reject-reason"
            onChange={(e) => setReason(e.target.value)}
            placeholder="Why is this report being rejected?"
            rows={3}
            value={reason}
          />
        </div>
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button disabled={submitting} onClick={() => setOpen(false)} variant="outline">
            Cancel
          </Button>
          <Button disabled={submitting || !reason.trim()} onClick={handleSubmit} variant="destructive">
            {submitting ? "Rejecting..." : "Reject Ticket"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
