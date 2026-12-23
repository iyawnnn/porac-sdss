"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CheckIcon } from "lucide-react";
import { WORK_ORDER_NOTES_MAX_LENGTH, type WorkOrderRow } from "@/lib/types/admin-work-orders";
import { Textarea } from "@/components/ui/textarea";

type SaveState = "idle" | "saving" | "saved" | "error";

// Internal-only progress notes of an active Work Order. Changes save when the field loses
// focus, never per keystroke; `flushRef` lets the panel save pending changes before it closes
// and stay open when that fails, so closing never drops an edit silently.
export function WorkOrderNotesEditor({
  workOrder,
  onUpdated,
  flushRef,
}: {
  workOrder: WorkOrderRow;
  onUpdated: (workOrder: WorkOrderRow) => void;
  flushRef?: React.RefObject<(() => Promise<boolean>) | null>;
}) {
  const statusId = useId();
  const [draft, setDraft] = useState(workOrder.notes ?? "");
  const [state, setState] = useState<SaveState>("idle");
  const [error, setError] = useState("");
  const draftRef = useRef(draft);
  const savedRef = useRef(workOrder.notes ?? "");
  const inflight = useRef<Promise<boolean> | null>(null);

  // Resolves true once the field matches what is stored, false if the save failed.
  async function save(): Promise<boolean> {
    while (inflight.current) await inflight.current;
    const value = draftRef.current;
    if (value === savedRef.current) return true;
    const run = (async () => {
      setState("saving");
      setError("");
      let message = "Could not save the notes. Check your connection and try again.";
      try {
        const res = await fetch(`/api/admin/work-orders/${workOrder.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ notes: value || null }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => null);
          message = data?.message ?? "Could not save the notes.";
          throw new Error(message);
        }
        savedRef.current = value;
        onUpdated((await res.json()) as WorkOrderRow);
        setState(draftRef.current === value ? "saved" : "idle");
        return true;
      } catch {
        setError(message);
        setState("error");
        return false;
      }
    })();
    inflight.current = run;
    try {
      return await run;
    } finally {
      if (inflight.current === run) inflight.current = null;
    }
  }

  useEffect(() => {
    if (!flushRef) return;
    flushRef.current = save;
    return () => {
      flushRef.current = null;
    };
  });

  function discard() {
    draftRef.current = savedRef.current;
    setDraft(savedRef.current);
    setError("");
    setState("idle");
  }

  return (
    <div className="mt-2 space-y-1">
      <Textarea
        aria-describedby={statusId}
        aria-invalid={state === "error" ? true : undefined}
        aria-label={`Notes for work order #${workOrder.id}`}
        maxLength={WORK_ORDER_NOTES_MAX_LENGTH}
        // Moving to Retry or Discard must not save the change first.
        onBlur={(e) => { if (!(e.relatedTarget instanceof Element && e.relatedTarget.closest("[data-notes-status]"))) void save(); }}
        onChange={(e) => {
          draftRef.current = e.target.value;
          setDraft(e.target.value);
          if (state === "saved") setState("idle");
        }}
        placeholder="Add a progress note…"
        rows={4}
        value={draft}
      />
      <div aria-live="polite" className="flex min-h-5 flex-wrap items-center gap-x-3 text-xs" data-notes-status id={statusId}>
        {state === "saving" && <span className="text-muted-foreground">Saving…</span>}
        {state === "saved" && (
          <span className="flex items-center gap-1 text-muted-foreground">
            <CheckIcon aria-hidden="true" className="size-3.5" />
            Saved
          </span>
        )}
        {state === "error" && (
          <>
            <span className="text-destructive" role="alert">{error}</span>
            <button className="font-medium text-foreground underline-offset-2 hover:underline" onClick={() => void save()} type="button">
              Retry
            </button>
            <button className="font-medium text-muted-foreground underline-offset-2 hover:underline" onClick={discard} type="button">
              Discard changes
            </button>
          </>
        )}
      </div>
    </div>
  );
}
