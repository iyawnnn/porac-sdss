"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SEVERITY_SCREENING_LABEL } from "@/lib/utils/ui/severity-screening";
import type { FocalIntakeDetail, SeverityScreeningOutcome } from "@/lib/types/admin-focal-intake";

const OUTCOMES: SeverityScreeningOutcome[] = ["NO_CONCERN_NOTED", "REQUIRES_OPERATIONAL_VALIDATION"];
const REMARKS_MAX = 1000;
export const SCREENING_ADVISORY = "Screening is advisory; it does not change the citizen's severity or Operational Priority.";

// The stored screening result (or "Not reviewed"), shown on the report workspace.
export function SeverityScreeningSummary({ report }: { report: FocalIntakeDetail }) {
  const screening = report.severityScreening;
  return (
    <div className="text-[13px]" data-testid="severity-screening-current">
      {screening.status === "NOT_REVIEWED" ? (
        <p className="text-muted-foreground">Not reviewed</p>
      ) : (
        <>
          <p className="font-medium">{SEVERITY_SCREENING_LABEL[screening.status]}</p>
          {screening.remarks && <p className="mt-0.5 wrap-break-word">&ldquo;{screening.remarks}&rdquo;</p>}
          <p className="mt-0.5 text-xs text-muted-foreground">
            {screening.screenedByName ?? "Focal Personnel"}
            {screening.screenedAt ? ` · ${new Date(screening.screenedAt).toLocaleString()}` : ""}
          </p>
        </>
      )}
    </div>
  );
}

// Focal severity screening (Appendix H REPORTS severity_screening_*, manuscript Table 2; manuscript
// revision Phase 3, step 3f), in the Admin Management drawer frame. Saving calls router.refresh()
// rather than keeping local state, so the page always shows what the server stored. Advisory only:
// the citizen's severity and Operational Priority stay as they are. Only opened while screening is
// allowed (blockedReason null); the server still enforces it.
export function SeverityScreeningDrawer({ report, open, onOpenChange }: { report: FocalIntakeDetail; open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const screening = report.severityScreening;
  const [outcome, setOutcome] = useState<SeverityScreeningOutcome | null>(screening.status === "NOT_REVIEWED" ? null : screening.status);
  const [remarks, setRemarks] = useState(screening.remarks ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!outcome) return;
    setSubmitting(true);
    setError("");
    const res = await fetch(`/api/admin/intake/${report.reportId}/severity-screening`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: outcome, remarks: remarks.trim() || undefined }),
    });
    setSubmitting(false);
    if (res.ok) {
      onOpenChange(false);
      router.refresh();
    } else {
      const data = await res.json().catch(() => null);
      setError(data?.message ?? "Could not save the screening.");
    }
  }

  return (
    <Sheet onOpenChange={(next) => !submitting && onOpenChange(next)} open={open}>
      <SheetContent className="gap-0 bg-card data-[side=right]:w-full data-[side=right]:sm:max-w-md" data-testid="severity-screening">
        <SheetHeader className="gap-1 border-b border-border px-5 py-4 pr-12">
          <SheetTitle className="text-base font-semibold">Severity screening</SheetTitle>
          <SheetDescription className="text-xs">{report.reportReference} · {report.category}</SheetDescription>
        </SheetHeader>
        <form autoComplete="off" className="flex min-h-0 flex-1 flex-col" onSubmit={handleSave}>
          <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg border border-border px-3 py-2.5">
              <div>
                <dt className="text-xs text-muted-foreground">Citizen-reported severity</dt>
                <dd className="mt-0.5 text-[13px] font-medium">{report.citizenSeverity}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Current screening</dt>
                <dd className="mt-0.5 text-[13px]">{screening.status === "NOT_REVIEWED" ? "Not reviewed" : SEVERITY_SCREENING_LABEL[screening.status]}</dd>
              </div>
            </dl>
            <fieldset className="space-y-2" disabled={submitting}>
              <legend className="mb-1.5 text-sm font-medium">{screening.status === "NOT_REVIEWED" ? "Screening outcome" : "Update outcome"}</legend>
              {OUTCOMES.map((value) => (
                <label className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg border border-border px-3 text-[13px] has-checked:border-[var(--brand-border)] has-checked:bg-[var(--brand-subtle)]" key={value}>
                  <input checked={outcome === value} className="size-4 accent-[var(--brand)]" name="severity-screening-outcome" onChange={() => setOutcome(value)} type="radio" value={value} />
                  {SEVERITY_SCREENING_LABEL[value]}
                </label>
              ))}
            </fieldset>
            <div className="space-y-1.5">
              <label className="text-sm font-medium" htmlFor="severity-screening-remarks">Remarks (optional)</label>
              <Textarea disabled={submitting} id="severity-screening-remarks" maxLength={REMARKS_MAX} onChange={(e) => setRemarks(e.target.value)} rows={4} value={remarks} />
            </div>
            <p className="text-xs text-muted-foreground">{SCREENING_ADVISORY}</p>
            {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
          </div>
          <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
            <SheetClose asChild><Button className="max-md:min-h-10" disabled={submitting} type="button" variant="outline">Cancel</Button></SheetClose>
            <Button className="max-md:min-h-10" disabled={!outcome || submitting} type="submit">{submitting ? "Saving…" : "Save screening"}</Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
