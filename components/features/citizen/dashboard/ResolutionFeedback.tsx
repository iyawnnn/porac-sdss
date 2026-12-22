"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MessageSquareWarning, ThumbsUp } from "lucide-react";
import type { MyResolutionFeedback } from "@/lib/types/citizens-reports";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import { Textarea } from "@/components/ui/textarea";

// The citizen's own one-time answer on a resolved ticket (manuscript revision
// Phase 3, step 3g). Only their own answer is ever shown: once given it is
// locked, and another reporter's answer on the same ticket never changes
// what this citizen sees or can do. The dispute reason stays with the
// office (it is not repeated here). It is the last block of the report
// page's status card, under the Case Closure Summary, so it has no frame of
// its own; the answer is stated here only (the summary no longer recaps it).

const BLOCK = "border-t border-border px-5 py-5 sm:px-6";
const ACTION = "h-10 px-4 sm:h-9";

export default function ResolutionFeedback({
  reportId,
  myFeedback,
}: {
  reportId: number;
  myFeedback: MyResolutionFeedback | null;
}) {
  const router = useRouter();
  const [showForm, setShowForm] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The answer just given, or the one the server sent (also after the
  // refresh a 409 triggers).
  const [given, setGiven] = useState<MyResolutionFeedback | null>(null);
  const answer = given ?? myFeedback;
  const answeredOn = answer
    ? new Date(answer.created_at).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })
    : null;

  if (answer) {
    const disputed = answer.feedback_type === "DISPUTED";
    return (
      <div className={BLOCK} data-testid="resolution-feedback-locked">
        <Text as="h2" variant="label">Resolution Feedback</Text>
        <p className="mt-1.5 flex items-start gap-2 text-sm text-foreground">
          {disputed
            ? <MessageSquareWarning aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            : <ThumbsUp aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-status-resolved-ink" />}
          <span>
            {disputed
              ? "You reported that this issue isn't actually fixed. The assigned office has been notified."
              : "You confirmed this issue was fixed. Thanks for confirming — glad this got fixed."}
          </span>
        </p>
        <p className="mt-1 ps-6 text-xs text-muted-foreground">Answered {answeredOn}. Your answer can&apos;t be changed.</p>
      </div>
    );
  }

  // 409: this citizen already answered (another tab, say). The refresh
  // brings in their locked answer.
  async function handleResult(res: Response) {
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setGiven(data.feedback);
      router.refresh();
    } else {
      setError(data.message ?? "Couldn't submit your feedback. Please try again.");
      if (res.status === 409) router.refresh();
    }
  }

  async function submitConfirm() {
    setBusy(true);
    setError("");
    const res = await fetch(`/api/reports/mine/${reportId}/confirm-resolution`, {
      method: "POST",
    });
    await handleResult(res);
    setBusy(false);
  }

  async function submitDispute(e: React.FormEvent) {
    e.preventDefault();
    if (!reason.trim()) {
      setError("Please enter a short reason.");
      return;
    }
    setBusy(true);
    setError("");
    const res = await fetch(`/api/reports/mine/${reportId}/dispute`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason }),
    });
    await handleResult(res);
    setBusy(false);
  }

  return (
    <div className={BLOCK}>
      <Text as="h2" variant="label">Resolution Feedback</Text>
      <p className="mt-0.5 text-sm text-muted-foreground">This issue was marked resolved. Is it actually fixed?</p>

      {!showForm ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" onClick={submitConfirm} disabled={busy} className={ACTION}>
            {busy && <Spinner data-icon="inline-start" />}
            {busy ? "Confirming…" : "Confirm Fixed"}
          </Button>
          <Button type="button" variant="outline" onClick={() => setShowForm(true)} disabled={busy} className={ACTION}>
            Report Still Not Fixed
          </Button>
        </div>
      ) : (
        <form onSubmit={submitDispute} noValidate className="mt-3 flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="dispute-reason">What&apos;s still wrong?</Label>
            <Textarea
              id="dispute-reason"
              required
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "dispute-error" : undefined}
              placeholder="e.g. The pothole is still there"
            />
          </div>
          {error && <p id="dispute-error" role="alert" className="text-xs text-destructive">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" disabled={busy} className={ACTION}>
              {busy && <Spinner data-icon="inline-start" />}
              {busy ? "Submitting…" : "Submit"}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setShowForm(false);
                setError("");
              }}
              disabled={busy}
              className={ACTION}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}

      {!showForm && error && <p role="alert" className="mt-3 text-xs text-destructive">{error}</p>}
    </div>
  );
}
