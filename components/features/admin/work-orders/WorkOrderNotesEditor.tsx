"use client";

import { useState } from "react";
import { isFinalWorkOrder, type WorkOrderRow } from "@/lib/types/admin-work-orders";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";

// Internal-only progress notes for the staff workspace and ticket detail.
export function WorkOrderNotesEditor({
  workOrder,
  onUpdated,
}: {
  workOrder: WorkOrderRow;
  onUpdated: (workOrder: WorkOrderRow) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(workOrder.notes ?? "");
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    const res = await fetch(`/api/admin/work-orders/${workOrder.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notes: draft || null }),
    });
    if (res.ok) {
      onUpdated((await res.json()) as WorkOrderRow);
      setEditing(false);
    }
    setSaving(false);
  }

  // Completed and Cancelled are final for every field (step 5b).
  if (isFinalWorkOrder(workOrder.status)) {
    return workOrder.notes ? (
      <p className="mt-1.5 text-sm wrap-anywhere whitespace-pre-wrap text-foreground">{workOrder.notes}</p>
    ) : null;
  }

  if (!editing) {
    return (
      <button
        aria-label={`Edit notes for work order #${workOrder.id}`}
        className="mt-2 block min-h-20 w-full rounded-lg border border-input px-3 py-2 text-left text-sm/6 wrap-anywhere whitespace-pre-wrap transition-colors hover:bg-muted/60 motion-reduce:transition-none"
        onClick={() => {
          setDraft(workOrder.notes ?? "");
          setEditing(true);
        }}
        type="button"
      >
        {workOrder.notes ? (
          <span className="text-ink-700">{workOrder.notes}</span>
        ) : (
          <span className="text-muted-foreground italic">Add a progress note…</span>
        )}
      </button>
    );
  }

  return (
    <div className="mt-2 space-y-2">
      <Textarea
        aria-label={`Notes for work order #${workOrder.id}`}
        autoFocus
        onChange={(e) => setDraft(e.target.value)}
        placeholder="Internal progress note (never shown to citizens)"
        rows={4}
        value={draft}
      />
      <div className="flex justify-end gap-1.5">
        <Button disabled={saving} onClick={() => setEditing(false)} size="sm" type="button" variant="ghost">
          Cancel
        </Button>
        <Button disabled={saving} onClick={save} size="sm" type="button">
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}
