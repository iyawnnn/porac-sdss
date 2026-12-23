"use client";

import { useState } from "react";
import Link from "next/link";
import { BanIcon, ChevronLeftIcon, ChevronRightIcon, CircleCheckIcon, CopyIcon, XIcon, type LucideIcon } from "lucide-react";
import type { ModerationAction, ModerationQueueRow } from "@/lib/types/admin-moderation";
import { apiErrorMessage } from "@/lib/utils/api-error-message";
import { computeRiskScore, getFlagCategory, riskBand } from "@/lib/utils/flag-risk";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetClose, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { Hint } from "@/components/ui/tooltip";
import { PhotoGallery } from "@/components/ui/PhotoGallery";
import { PhotoEvidenceList } from "@/components/features/admin/tickets/ReportPhotoEvidence";
import { FlagBadge } from "../FlagBadge";
import { flagExplanations, flagLabel, moderationStatusLabel } from "../flagText";

// The three weights computeRiskScore adds up, restated for the explanation line
// only. They are NOT a second scoring implementation — the number shown is
// always computeRiskScore's, and this map just names where it came from.
// lib/utils/flag-risk.ts is the one place a weight may change.
const CATEGORY_WEIGHT_LABEL: Record<string, number> = {
  duplicate: 35,
  location: 30,
  authenticity: 25,
  other: 15,
};

const RISK_TONE: Record<string, { surface: string; border: string; chip: string; ink: string }> = {
  high: {
    surface: "bg-danger-tint",
    border: "border-danger-edge",
    chip: "bg-danger text-white",
    ink: "text-danger-ink",
  },
  medium: {
    surface: "bg-warning-tint",
    border: "border-warning-edge",
    chip: "bg-warning-ink text-white",
    ink: "text-warning-ink",
  },
  low: {
    surface: "bg-info-tint",
    border: "border-info-edge",
    chip: "bg-info-ink text-white",
    ink: "text-info-ink",
  },
};

const SECTION_LABEL_CLASS =
  "text-sm font-medium";

// Why the score is what it is, in the moderator's words rather than the
// formula's. Deterministic and inspectable on purpose — a moderator who cannot
// tell where a number came from will not trust it, and this one decides whether
// a citizen's report gets hidden.
function riskExplanation(flags: string[]): string {
  const categories = [...new Set(flags.map((f) => getFlagCategory(f).key))];
  if (categories.length === 0) return "No signals fired on this report.";
  const parts = categories.map((key) => `${key} ${CATEGORY_WEIGHT_LABEL[key]}`);
  // computeRiskScore adds a flat 10 when a category fires more than once, so
  // the explanation has to account for it or the parts will not sum to the
  // number in the chip beside them.
  const repeated = flags.length > categories.length;
  return `Deterministic heuristic, not a model score. ${parts.join(" + ")}${
    repeated ? " + repeat signal 10" : ""
  }.`;
}

export function FlaggedReviewDrawer({
  report,
  position,
  total,
  onPrevious,
  onNext,
  onClose,
  onCloseAutoFocus,
  onModerated,
}: {
  report: ModerationQueueRow | null;
  position: number;
  total: number;
  onPrevious: () => void;
  onNext: () => void;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
  onModerated: () => void;
}) {
  return (
    <Sheet onOpenChange={(open) => !open && onClose()} open={report !== null}>
      <SheetContent
        aria-describedby={undefined}
        className="gap-0 overflow-hidden bg-card p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[480px]"
        onCloseAutoFocus={onCloseAutoFocus}
        showCloseButton={false}
        side="right"
      >
        <SheetHeader className="flex-row items-center justify-between gap-2 border-b border-border px-4 py-2">
          <SheetTitle className="text-sm font-semibold">Review report</SheetTitle>
          <div className="flex shrink-0 items-center gap-1">
            <span aria-live="polite" className="mr-1 whitespace-nowrap text-xs text-muted-foreground tabular-nums">
              {position} of {total}
            </span>
            <NavButton disabled={position <= 1} label="Previous report" onClick={onPrevious}>
              <ChevronLeftIcon aria-hidden="true" className="size-4" />
            </NavButton>
            <NavButton disabled={position >= total} label="Next report" onClick={onNext}>
              <ChevronRightIcon aria-hidden="true" className="size-4" />
            </NavButton>
            <Hint label="Close review">
              <SheetClose asChild>
                <Button aria-label="Close" className="ml-1 size-8" size="icon-sm" variant="ghost">
                  <XIcon aria-hidden="true" />
                </Button>
              </SheetClose>
            </Hint>
          </div>
        </SheetHeader>
        {report && (
          <DrawerBody
            key={report.id}
            onModerated={onModerated}
            report={report}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

type PendingAction = ModerationAction | null;

function DrawerBody({
  report,
  onModerated,
}: {
  report: ModerationQueueRow;
  onModerated: () => void;
}) {
  const score = computeRiskScore(report.flags);
  const tone = RISK_TONE[riskBand(score)];
  const signalCategoryCount = new Set(report.flags.map((f) => getFlagCategory(f).key)).size;
  const cleanRate =
    report.citizen_report_count > 0
      ? Math.round((1 - report.citizen_flag_count / report.citizen_report_count) * 100)
      : 100;
  const isPending = report.moderation_status === null;

  const [pending, setPending] = useState<PendingAction>(null);
  const [note, setNote] = useState("");
  const [duplicateId, setDuplicateId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  function startAction(action: ModerationAction) {
    setPending(action);
    setNote("");
    setDuplicateId("");
    setActionError(null);
  }

  async function confirmAction() {
    if (!pending) return;
    if (pending === "quarantine" && !note.trim()) {
      setActionError("A moderation note is required to quarantine a report.");
      return;
    }
    if (pending === "duplicate" && !duplicateId.trim()) {
      setActionError("Enter the canonical report ID first.");
      return;
    }

    setSubmitting(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/reports/${report.id}/moderate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: pending,
          canonicalReportId: pending === "duplicate" ? Number(duplicateId) : undefined,
          note: note.trim() || undefined,
        }),
      });
      if (res.ok) {
        onModerated();
      } else {
        const responseData = await res.json().catch(() => null);
        setActionError(apiErrorMessage(responseData, "Action failed."));
      }
    } catch {
      setActionError("Action failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 wrap-break-word">
        <div>
          <div className="mb-2 flex items-center gap-2">
            <span className="font-mono text-xs text-muted-foreground tabular-nums">#{report.id}</span>
            <StatusChip status={report.moderation_status} />
          </div>
          <h3 aria-live="polite" className="text-base font-semibold wrap-break-word">
            {report.title}
          </h3>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {report.category} &middot; {report.barangay_name} &middot; {report.assigned_office}{" "}
            &middot;{" "}
            <Link className="text-primary hover:underline" href={`/admin/tickets/${report.ticket_id}`}>
              Ticket #{report.ticket_id}
            </Link>
          </p>
        </div>

        <div className={`flex items-start gap-3 rounded-xl border p-3 ${tone.surface} ${tone.border}`}>
          <div
            className={`flex size-[58px] shrink-0 flex-col items-center justify-center rounded-lg ${tone.chip}`}
          >
            <span className="font-mono text-[22px] leading-6 font-semibold tabular-nums">{score}</span>
            <span className="text-[9px] font-bold tracking-[0.08em] uppercase opacity-90">
              {riskBand(score)}
            </span>
          </div>
          <div className="min-w-0">
            <h3 className={`text-[13px] font-semibold ${tone.ink}`}>Evidence review</h3>
            <p className={`text-[13px] ${tone.ink}`}>
              {signalCategoryCount === 0
                ? "No signals"
                : `${signalCategoryCount} distinct signal ${
                    signalCategoryCount === 1 ? "category" : "categories"
                  }`}
            </p>
            <p className={`mt-0.5 text-[13px] ${tone.ink} opacity-90`}>
              {riskExplanation(report.flags)}
            </p>
          </div>
        </div>

        <section>
          <h3 className={SECTION_LABEL_CLASS}>Photo evidence</h3>
          {report.attachments.length > 0 && (
            <PhotoGallery
              className="mt-2 h-52 overflow-hidden rounded-lg bg-muted sm:h-56"
              label="Evidence photos"
              layout="carousel"
              mainClassName="h-full"
              photos={report.attachments.map((photo) => ({
                src: photo.image_url,
                alt: `Evidence photo ${photo.position} of ${report.attachments.length} for "${report.title}"`,
              }))}
            />
          )}
          <div className="mt-2">
            <PhotoEvidenceList attachments={report.attachments} reportId={report.id} submittedAt={report.created_at} />
          </div>
          {report.max_location_mismatch_m !== null && (
            <p className="mt-1.5 text-xs text-muted-foreground">
              Largest photo distance from pin: {report.max_location_mismatch_m.toFixed(0)} m
            </p>
          )}
        </section>

        <section>
          <h3 className={SECTION_LABEL_CLASS}>Flag breakdown</h3>
          <ul className="mt-2 space-y-1.5">
            {report.flags.map((flag) => {
              const category = getFlagCategory(flag);
              const explanations = flagExplanations(flag, report);
              return (
                <li className="flex items-start gap-2 text-[13px]" key={flag}>
                  <span className="shrink-0">
                    <FlagBadge flag={flag} size="compact" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col text-muted-foreground">
                    {explanations.length > 0
                      ? explanations.map((line) => <span key={line}>{line}</span>)
                      : flagLabel(flag)}
                  </span>
                  <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                    +{CATEGORY_WEIGHT_LABEL[category.key]}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        <dl className="grid grid-cols-2 gap-x-3 gap-y-3 rounded-xl border border-border p-3">
          <Fact label="Report / Ticket">
            <span className="font-mono">
              #{report.id} / #{report.ticket_id}
            </span>
          </Fact>
          <Fact label="Citizen severity">{report.citizen_severity}</Fact>
          <Fact label="Office">
            <span className="font-mono">{report.assigned_office}</span>
          </Fact>
          <Fact label="Submitted">{new Date(report.created_at).toLocaleString()}</Fact>
        </dl>

        {report.description && (
          <section>
            <h3 className={SECTION_LABEL_CLASS}>Description</h3>
            <p className="mt-1.5 text-[13px] wrap-break-word">{report.description}</p>
          </section>
        )}

        <section className="rounded-xl border border-border bg-[var(--color-surface-subtle)] p-3">
          <h3 className={SECTION_LABEL_CLASS}>Reporter history</h3>
          <p className="mt-1.5 text-[13px]">
            {report.citizen_name} &middot; {report.citizen_report_count} report
            {report.citizen_report_count === 1 ? "" : "s"} submitted, {report.citizen_flag_count}{" "}
            flagged
          </p>
          <div className="mt-2 flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="h-1 flex-1 overflow-hidden rounded-full bg-[var(--color-meter-track)]"
            >
              <span
                className="block h-1 rounded-full bg-info-ink"
                style={{ width: `${cleanRate}%` }}
              />
            </span>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {cleanRate}% clean
            </span>
          </div>
        </section>

        {!isPending && (
          <section className="rounded-xl border border-border bg-[var(--color-surface-subtle)] p-3 text-[13px]">
            <h3 className={SECTION_LABEL_CLASS}>Moderation decision</h3>
            <p className="mt-1.5">
              {moderationStatusLabel(report.moderation_status)} by {report.moderated_by ?? "—"}
              {report.moderated_at && ` on ${new Date(report.moderated_at).toLocaleString()}`}
            </p>
            {report.moderation_status === "duplicate" ? (
              <p className="text-muted-foreground">Canonical report #{report.moderation_note}</p>
            ) : (
              report.moderation_note && (
                <p className="text-muted-foreground">&ldquo;{report.moderation_note}&rdquo;</p>
              )
            )}
          </section>
        )}
      </div>
      {isPending && (
        // Outside the scrolling body, so the decision stays in reach however long the evidence runs.
        <SheetFooter className="max-h-[60%] shrink-0 gap-0 overflow-y-auto border-t border-border bg-card p-4">
          {pending ? (
            <section aria-labelledby="moderation-confirm-title" className="space-y-3">
              <div className="flex items-start gap-2.5">
                <ActionGlyph action={pending} />
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold" id="moderation-confirm-title">{CONFIRM_COPY[pending].title(report.id)}</h3>
                  <p className="mt-0.5 text-[13px] text-muted-foreground">{CONFIRM_COPY[pending].body}</p>
                </div>
              </div>
              {pending === "duplicate" ? (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium" htmlFor="canonical-report-id">
                    Canonical report ID this duplicates
                  </label>
                  <Input
                    aria-invalid={actionError ? true : undefined}
                    id="canonical-report-id"
                    onChange={(e) => setDuplicateId(e.target.value)}
                    placeholder="e.g. 96"
                    type="number"
                    value={duplicateId}
                  />
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium" htmlFor="moderation-note">
                    Moderation note {pending === "quarantine" ? "(required)" : "(optional)"}
                  </label>
                  <Textarea
                    aria-describedby={pending === "quarantine" ? "moderation-note-help" : undefined}
                    aria-invalid={actionError && pending === "quarantine" ? true : undefined}
                    aria-required={pending === "quarantine" ? true : undefined}
                    id="moderation-note"
                    onChange={(e) => setNote(e.target.value)}
                    placeholder={pending === "quarantine" ? "Why is this report being hidden?" : "Why are these flags not a problem?"}
                    value={note}
                  />
                  {pending === "quarantine" && (
                    <p className="text-xs text-muted-foreground" id="moderation-note-help">
                      A reason is required. It is saved with the decision so other staff can see why the report was hidden.
                    </p>
                  )}
                </div>
              )}
              {actionError && <p role="alert" className="text-[13px] text-destructive">{actionError}</p>}
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  className="h-10 md:h-8"
                  disabled={submitting}
                  onClick={() => setPending(null)}
                  size="sm"
                  variant="outline"
                >
                  Cancel
                </Button>
                <Button
                  className={pending === "quarantine" ? "h-10 bg-danger text-white hover:bg-danger/90 md:h-8" : "h-10 md:h-8"}
                  disabled={submitting}
                  onClick={confirmAction}
                  size="sm"
                  variant={pending === "quarantine" ? "destructive" : "default"}
                >
                  {submitting ? "Working…" : CONFIRM_COPY[pending].confirm}
                </Button>
              </div>
            </section>
          ) : (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-3">
                {MODERATION_ACTIONS.map(({ action, label, hint, icon: Icon }) => (
                  <Hint key={action} label={hint} side="top">
                    <Button
                      className="h-10 w-full md:h-8"
                      onClick={() => startAction(action)}
                      size="sm"
                      variant={action === "quarantine" ? "destructive" : "outline"}
                    >
                      <Icon aria-hidden="true" />
                      {label}
                    </Button>
                  </Hint>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Each decision is recorded in the activity log. You confirm it on the next step.
              </p>
            </div>
          )}
        </SheetFooter>
      )}
    </>
  );
}

// Neutral first, the one action with a public consequence last.
const MODERATION_ACTIONS: { action: ModerationAction; label: string; hint: string; icon: LucideIcon }[] = [
  { action: "dismiss", label: "Dismiss flags", hint: "Clears the review. The report stays visible as it is.", icon: CircleCheckIcon },
  { action: "duplicate", label: "Mark duplicate", hint: "Links this report to the original it repeats.", icon: CopyIcon },
  { action: "quarantine", label: "Quarantine", hint: "Hides the report from the public map immediately. Needs a reason.", icon: BanIcon },
];

const CONFIRM_COPY: Record<ModerationAction, { title: (id: number) => string; body: string; confirm: string }> = {
  dismiss: {
    title: (id) => `Dismiss flags on report #${id}?`,
    body: "The report stays visible as it is. Only the review is cleared.",
    confirm: "Confirm dismissal",
  },
  duplicate: {
    title: (id) => `Mark report #${id} as a duplicate?`,
    body: "Enter the report this one repeats.",
    confirm: "Confirm duplicate",
  },
  quarantine: {
    title: (id) => `Quarantine report #${id}?`,
    body: "It is hidden from the public map immediately.",
    confirm: "Confirm quarantine",
  },
};

function ActionGlyph({ action }: { action: ModerationAction }) {
  const Icon = MODERATION_ACTIONS.find((a) => a.action === action)!.icon;
  return (
    <span
      aria-hidden="true"
      className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full ${action === "quarantine" ? "bg-danger-tint text-danger-ink" : "bg-muted text-muted-foreground"}`}
    >
      <Icon className="size-4" />
    </span>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className={SECTION_LABEL_CLASS}>{label}</dt>
      <dd className="mt-1 text-[13px]">{children}</dd>
    </div>
  );
}

function StatusChip({ status }: { status: string | null }) {
  return (
    <span className="inline-flex h-[22px] items-center gap-1.5 rounded-full bg-muted px-2 text-[11.5px] font-medium text-muted-foreground">
      {moderationStatusLabel(status)}
    </span>
  );
}

function NavButton({
  disabled,
  label,
  onClick,
  children,
}: {
  disabled: boolean;
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Hint label={label}>
      <button
        aria-label={label}
        aria-disabled={disabled}
        className="flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:bg-muted/70 aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:hover:bg-transparent aria-disabled:hover:text-muted-foreground"
        onClick={disabled ? undefined : onClick}
        type="button"
      >
        {children}
      </button>
    </Hint>
  );
}
