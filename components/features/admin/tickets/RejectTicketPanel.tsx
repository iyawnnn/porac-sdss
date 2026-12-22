"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { reloadTicketDetail } from "./reloadTicketDetail";
import { apiErrorMessage } from "@/lib/utils/api-error-message";

export function RejectTicketPanel({ ticketId, hasActiveWorkOrders }: { ticketId: number; hasActiveWorkOrders: boolean }) {
  const router = useRouter();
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
      reloadTicketDetail(router);
    } else {
      const data = await res.json().catch(() => null);
      setError(apiErrorMessage(data, "Reject failed"));
      setSubmitting(false);
    }
  }

  return (
    <details>
      <summary className="-mx-2 min-h-8 cursor-pointer rounded-md px-2 py-1.5 text-sm font-medium hover:bg-muted max-md:min-h-10 max-md:py-2.5">
        Reject ticket options
      </summary>
      <p className="mt-1 text-xs text-muted-foreground">
        {hasActiveWorkOrders ? "Complete or cancel active work orders before rejecting." : "Use when the ticket will not be acted on."}
      </p>
      <div className="mt-2 space-y-2">
        <p className="text-xs text-muted-foreground">The reason is sent to the citizen. This action cannot be undone.</p>
        <Textarea
          aria-label="Rejection reason"
          onChange={(e) => setReason(e.target.value)}
          placeholder="Why is this report being rejected?"
          value={reason}
        />
        <Button disabled={submitting || !reason.trim()} onClick={handleSubmit} size="sm" variant="destructive">
          {submitting ? "Rejecting..." : "Reject Ticket"}
        </Button>
        {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
      </div>
    </details>
  );
}
