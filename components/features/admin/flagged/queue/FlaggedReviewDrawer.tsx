"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { BanIcon, ChevronLeftIcon, ChevronRightIcon, CircleCheckIcon, CopyIcon, XIcon, type LucideIcon } from "lucide-react";
import type { ModerationAction, ModerationQueueRow } from "@/lib/types/admin-moderation";
import { apiErrorMessage } from "@/lib/utils/api-error-message";
import { CATEGORY_WEIGHT, computeRiskScore, getFlagCategory, REPEAT_SIGNAL_WEIGHT, riskBand, type FlagCategory } from "@/lib/utils/flag-risk";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetClose, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { Hint } from "@/components/ui/tooltip";
import { PhotoGallery } from "@/components/ui/PhotoGallery";
import { FlagBadge } from "../FlagBadge";
import { flagExplanations, flagLabel, moderationStatusLabel } from "../flagText";
import type { StaffReportAttachment } from "@/lib/types/admin-tickets";

// The score's band, as a soft chip. The band says how many signals fired, never that a report is false.
const RISK_TONE: Record<string, string> = {
  high: "border-danger-edge bg-danger-tint text-danger-ink",
  medium: "border-warning-edge bg-warning-tint text-warning-ink",
  low: "border-info-edge bg-info-tint text-info-ink",
};

const SECTION_TITLE = "text-sm font-semibold";

const dateTime = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });

// The report's flags grouped by the category computeRiskScore weighs, in first-seen order, so each
// row's contribution is that category's weight and the rows add up to the score.
function signalGroups(flags: string[]): { category: FlagCategory; flags: string[] }[] {
  const groups = new Map<string, { category: FlagCategory; flags: string[] }>();
  for (const flag of flags) {
    const category = getFlagCategory(flag);
    const group = groups.get(category.key) ?? { category, flags: [] };
    group.flags.push(flag);
    groups.set(category.key, group);
  }
  return [...groups.values()];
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
  const band = riskBand(score);
  const groups = signalGroups(report.flags);
  const repeated = report.flags.length > groups.length;
  const uncapped = groups.reduce((sum, group) => sum + CATEGORY_WEIGHT[group.category.key], 0) + (repeated ? REPEAT_SIGNAL_WEIGHT : 0);
  const photos = [...report.attachments].sort((a, b) => a.position - b.position);
  const [photoIndex, setPhotoIndex] = useState(0);
  const photo = photos[Math.min(photoIndex, photos.length - 1)];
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
      <div className="min-h-0 flex-1 divide-y divide-border overflow-y-auto overscroll-contain px-4 wrap-break-word [&>section]:py-4">
        <section aria-labelledby="review-report-title">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs text-muted-foreground tabular-nums">Report #{report.id}</span>
            <StatusChip status={report.moderation_status} />
          </div>
          <h3 aria-live="polite" className="mt-1.5 text-base/6 font-semibold text-pretty" id="review-report-title">
            {report.title}
          </h3>
          {report.description && <p className="mt-1 text-[13px]/5 text-muted-foreground">{report.description}</p>}
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5">
            <Fact label="Category">{report.category}</Fact>
            <Fact label="Barangay">{report.barangay_name}</Fact>
            <Fact label="Office">{report.assigned_office}</Fact>
            <Fact label="Ticket">
              <Link
                aria-label={`Open ticket #${report.ticket_id}`}
                className="font-medium text-primary underline-offset-2 hover:underline"
                href={`/admin/tickets/${report.ticket_id}`}
              >
                #{report.ticket_id}
              </Link>
            </Fact>
            <Fact label="Citizen severity">{report.citizen_severity}</Fact>
            <Fact label="Submitted">{dateTime.format(new Date(report.created_at))}</Fact>
          </dl>
        </section>

        <section aria-labelledby="photo-evidence-title">
          <h3 className={SECTION_TITLE} id="photo-evidence-title">Photo evidence</h3>
          {photo ? (
            <>
              <PhotoGallery
                className="mt-2 h-52 overflow-hidden rounded-lg bg-muted sm:h-56"
                label="Evidence photos"
                layout="carousel"
                mainClassName="h-full"
                onSelectedChange={setPhotoIndex}
                photos={photos.map((item) => ({
                  src: item.image_url,
                  alt: `Evidence photo ${item.position} of ${photos.length} for "${report.title}"`,
                }))}
              />
              <PhotoFacts count={photos.length} photo={photo} />
              {photos.length > 1 && report.max_location_mismatch_m !== null && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Largest photo distance from pin: {report.max_location_mismatch_m.toFixed(0)} m
                </p>
              )}
            </>
          ) : (
            <p className="mt-1.5 text-[13px] text-muted-foreground">No photos are attached to this report.</p>
          )}
        </section>

        <section aria-labelledby="evidence-review-title">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h3 className={SECTION_TITLE} id="evidence-review-title">Evidence review</h3>
              <p className="mt-0.5 text-xs/5 text-muted-foreground">
                Deterministic heuristic, not a model score. Fixed weights per signal type point to what needs a closer look; the score does not show that a report is false.
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <p className="leading-none">
                <span className="text-2xl font-semibold tabular-nums">{score}</span>
                <span className="text-xs text-muted-foreground">/100</span>
              </p>
              <span className={`inline-flex h-5 items-center rounded-full border px-2 text-[11px] font-medium capitalize ${RISK_TONE[band]}`}>
                {band}
              </span>
            </div>
          </div>
          {groups.length === 0 ? (
            <p className="mt-3 text-[13px] text-muted-foreground">No signals fired on this report.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border/70 border-y border-border/70">
              {groups.map(({ category, flags }) => (
                <li className="py-2.5" key={category.key}>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[13px] font-medium">{category.label}</span>
                    <span className="font-mono text-xs text-muted-foreground tabular-nums">+{CATEGORY_WEIGHT[category.key]}</span>
                  </div>
                  <dl className="mt-1 grid grid-cols-[4.25rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-[13px]/5">
                    {flags.map((flag) => {
                      const lines = flagExplanations(flag, report);
                      return lines.length > 0 ? (
                        lines.map(({ source, detail }) => (
                          <Fragment key={`${flag}-${source}`}>
                            <dt className="text-muted-foreground">{source}</dt>
                            <dd data-testid="evidence-signal" data-source={source}>{detail}</dd>
                          </Fragment>
                        ))
                      ) : (
                        <Fragment key={flag}>
                          <dt className="text-muted-foreground">Report</dt>
                          <dd>{flagLabel(flag)}</dd>
                        </Fragment>
                      );
                    })}
                  </dl>
                </li>
              ))}
              {repeated && (
                <li className="flex items-center justify-between gap-3 py-2.5 text-[13px]">
                  <span className="text-muted-foreground">More than one signal in a category</span>
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">+{REPEAT_SIGNAL_WEIGHT}</span>
                </li>
              )}
              {uncapped > score && (
                <li className="py-2.5 text-[13px] text-muted-foreground">The score is capped at 100.</li>
              )}
            </ul>
          )}
        </section>

        <section aria-labelledby="reporter-history-title">
          <h3 className={SECTION_TITLE} id="reporter-history-title">Reporter history</h3>
          <dl className="mt-2 grid grid-cols-3 gap-x-4">
            <Fact label="Reporter">{report.citizen_name}</Fact>
            <Fact label="Reports submitted">
              <span className="tabular-nums">{report.citizen_report_count}</span>
            </Fact>
            <Fact label="Flagged">
              <span className="tabular-nums">{report.citizen_flag_count}</span>
            </Fact>
          </dl>
          {report.citizen_report_count > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">{cleanRate}% of this reporter&rsquo;s reports were not flagged.</p>
          )}
        </section>

        {!isPending && (
          <section aria-labelledby="moderation-decision-title">
            <h3 className={SECTION_TITLE} id="moderation-decision-title">Moderation decision</h3>
            <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3">
              <Fact label="Decision">{moderationStatusLabel(report.moderation_status)}</Fact>
              <Fact label="By">{report.moderated_by ?? "—"}</Fact>
              {report.moderated_at && <Fact label="On">{dateTime.format(new Date(report.moderated_at))}</Fact>}
              {report.moderation_status === "duplicate" ? (
                <Fact label="Original report">#{report.moderation_note}</Fact>
              ) : (
                report.moderation_note && (
                  <Fact label="Note" wide>{report.moderation_note}</Fact>
                )
              )}
            </dl>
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

function Fact({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "col-span-full min-w-0" : "min-w-0"}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-[13px]/5 wrap-break-word">{children}</dd>
    </div>
  );
}

// The photo on screen: where and when it was taken, and the signals it raised. Its explanations
// and score live in Evidence review, so they are not repeated here.
function PhotoFacts({ photo, count }: { photo: StaffReportAttachment; count: number }) {
  const exif = photo.exif_data;
  const lat = typeof exif?.GPSLatitude === "number" ? exif.GPSLatitude : null;
  const lng = typeof exif?.GPSLongitude === "number" ? exif.GPSLongitude : null;
  const camera = [exif?.Make, exif?.Model].filter((part): part is string => typeof part === "string" && part !== "").join(" ");
  return (
    <div className="mt-3" data-photo-position={photo.position} data-testid="drawer-photo-details">
      {count > 1 && <p className="mb-2 text-xs font-medium">Photo {photo.position} of {count}</p>}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5">
        <Fact label="GPS location">
          {lat !== null && lng !== null ? <span className="tabular-nums">{lat.toFixed(5)}, {lng.toFixed(5)}</span> : "Not available"}
        </Fact>
        <Fact label="Capture time">{photo.exif_captured_at ? dateTime.format(new Date(photo.exif_captured_at)) : "Not recorded"}</Fact>
        {photo.location_mismatch_m !== null && <Fact label="Distance from pin">{photo.location_mismatch_m.toFixed(0)} m</Fact>}
        {camera && <Fact label="Camera">{camera}</Fact>}
        <Fact label={count > 1 ? "Signals on this photo" : "Signals"} wide>
            {photo.flags.length > 0 ? (
              <span className="mt-0.5 flex flex-wrap gap-1.5">
                {photo.flags.map((flag) => <FlagBadge flag={flag} key={flag} label={flagLabel(flag)} size="compact" />)}
              </span>
            ) : (
              <span className="text-muted-foreground">None</span>
            )}
        </Fact>
      </dl>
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
