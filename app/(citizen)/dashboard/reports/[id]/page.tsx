import { notFound } from "next/navigation";
import Link from "next/link";
import { Activity, ArrowLeft, CircleCheck, CircleX, ExternalLink, FileText, History, ImageOff, Inbox, Layers, MapPin, MapPinned, Search, ShieldAlert, Wrench, type LucideIcon } from "lucide-react";
import { apiGetOptional } from "@/lib/api-client";
import type { MyReportDetailResponse } from "@/lib/types/citizens-reports";
import { duplicateCopy, formatSpan, officeLabel, quarantinedCopy, statusCopy, trackedTogetherCopy } from "@/lib/utils/citizen-report-copy";
import { PROGRESS_STAGES, reportProgress, type ProgressStage } from "@/lib/utils/report-progress";
import LocationPreviewMapLoader from "@/components/features/citizen/dashboard/LocationPreviewMapLoader";
import ReportTimeline, { buildReportTimeline } from "@/components/features/citizen/dashboard/ReportTimeline";
import ResolutionFeedback from "@/components/features/citizen/dashboard/ResolutionFeedback";
import CaseClosureSummary from "@/components/features/citizen/dashboard/CaseClosureSummary";
import { REPORT_STATUS_FALLBACK, REPORT_STATUS_STYLE } from "@/components/features/citizen/dashboard/reportStatusStyle";
import { ReportPhotos } from "@/components/features/citizen/dashboard/ReportPhotos";
import { ProgressTracker } from "@/components/features/citizen/reports/ProgressTracker";
import { CategoryIcon, StatusPill, reportDateFormat } from "@/components/features/citizen/reports/report-ui";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";

// The Hazard Urgency badge (header chip and "Urgency" tile) was removed in
// manuscript revision Phase 1, step 6c — citizens are shown no system score.

const shortDate = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "Asia/Manila" });

// The status's own icon; Resolved and Rejected have theirs too.
const STATUS_ICON: Record<string, LucideIcon> = { Reported: Inbox, "Under Review": Search, "In Progress": Wrench, Resolved: CircleCheck, Rejected: CircleX };

function Notice({ tone, icon: Icon, title, children }: { tone: "warning" | "info"; icon: LucideIcon; title: string; children: React.ReactNode }) {
  return (
    <Alert className={tone === "warning" ? "border-warning-edge bg-warning-tint text-warning-ink" : "border-border bg-card"}>
      <Icon aria-hidden="true" />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className={tone === "warning" ? "text-warning-ink" : undefined}>{children}</AlertDescription>
    </Alert>
  );
}

// A titled panel: icon and title in a header bar, optional meta on the right. Panels sharing a row
// stretch to the same height, so what is inside them absorbs the difference (the photo, the map).
function Panel({ id, icon: Icon, title, meta, className, children }: { id: string; icon: LucideIcon; title: string; meta?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className={cn("flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card", className)}>
      <div className="flex items-center justify-between gap-3 border-b border-border bg-muted/40 px-5 py-3">
        <h2 id={id} className="flex items-center gap-2 text-sm font-semibold">
          <Icon aria-hidden="true" className="size-4 text-muted-foreground" />
          {title}
        </h2>
        {meta && <span className="text-xs text-muted-foreground tabular-nums">{meta}</span>}
      </div>
      {children}
    </section>
  );
}

function Fact({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1 bg-card px-4 py-3.5", className)}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

export default async function MyReportDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // A 401 here (not logged in) and a 404 (report not found / not owned by
  // this citizen) are both "nothing to show" — proxy.ts already redirects
  // unauthenticated requests before this renders, so 401 is defense in
  // depth only, and 404 is the API's own ownership check.
  const data = await apiGetOptional<MyReportDetailResponse>(`/reports/mine/${id}`, [401, 404]);
  if (!data) notFound();

  const { report, history, referrals } = data;
  const resolved = report.status === "Resolved";
  const rejected = report.status === "Rejected";
  const corrected = report.corrected_lat !== null && report.corrected_lng !== null;
  const lat = report.corrected_lat ?? report.lat;
  const lng = report.corrected_lng ?? report.lng;

  // The tracker from the recorded history: which stages were entered, and when (the latest entry of
  // each, so a report sent back under review shows its newest review date). Reported is the submission.
  const reached = history.map((h) => h.status);
  const dates: Partial<Record<ProgressStage, string>> = { Reported: shortDate.format(new Date(report.created_at)) };
  for (const step of history) {
    if ((PROGRESS_STAGES as readonly string[]).includes(step.status)) dates[step.status as ProgressStage] = shortDate.format(new Date(step.changed_at));
  }
  // A rejection is dated on the stage the report left the workflow from.
  const rejectedAt = history.findLast((h) => h.status === "Rejected");
  const exit = reportProgress(report.status, reached).stages.find((stage) => stage.state === "rejected");
  if (rejectedAt && exit) dates[exit.label] = shortDate.format(new Date(rejectedAt.changed_at));

  const style = REPORT_STATUS_STYLE[report.status] ?? REPORT_STATUS_FALLBACK;
  const StatusIcon = STATUS_ICON[report.status] ?? Inbox;
  const since = history.at(-1)?.changed_at ?? report.created_at;
  const closedAt = resolved ? (report.resolved_at ?? report.ticket_updated_at) : rejected ? (rejectedAt?.changed_at ?? report.ticket_updated_at) : undefined;
  const showNotices = report.moderation_status === "quarantined" || report.moderation_status === "duplicate" || report.other_reports_count > 0;
  const eventCount = buildReportTimeline(report, history, referrals).length;

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <div className="flex flex-col gap-4">
        <Link
          href="/reports"
          className="-ms-1 inline-flex min-h-9 w-fit cursor-pointer items-center gap-1.5 rounded-md px-1 text-sm font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />My Reports
        </Link>

        <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
          <Text as="h1" variant="display" className="max-w-3xl text-balance [overflow-wrap:anywhere]">{report.title}</Text>
          <StatusPill status={report.status} className="w-fit px-3 py-1 text-sm sm:mt-1" />
        </header>

        {/* The report at a glance: every fact a citizen needs to quote or check, in one strip. */}
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-3 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1.9fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,1fr)]">
          <Fact label="Reference">
            <span className="font-mono text-xs">{report.tracking_reference}</span>
          </Fact>
          <Fact label="Category">
            <span className="flex items-center gap-2">
              <CategoryIcon category={report.category} size={20} />
              <span>{report.category}</span>
            </span>
          </Fact>
          <Fact label="Severity you chose">{report.citizen_severity}</Fact>
          <Fact label="Submitted">
            <time dateTime={report.created_at}>{reportDateFormat.format(new Date(report.created_at))}</time>
          </Fact>
          <Fact className="col-span-2 xl:col-span-1" label={resolved ? "Time to resolve" : rejected ? "Time to decision" : "Open for"}>{formatSpan(report.created_at, closedAt)}</Fact>
        </dl>
      </div>

      {showNotices && (
        <div className="flex flex-col gap-2">
          {report.moderation_status === "quarantined" && (
            <Notice tone="warning" icon={ShieldAlert} title={quarantinedCopy(report.title).title}>{quarantinedCopy(report.title).message}</Notice>
          )}
          {report.moderation_status === "duplicate" && (
            <Notice tone="info" icon={Layers} title={duplicateCopy(report.title).title}>{duplicateCopy(report.title).message}</Notice>
          )}
          {/* Manuscript revision Phase 6, step 6b: the merge comes from the
              staff merge that moved this report (is_merged), so the
              reporter whose ticket others were merged into is never told
              their own report was merged; only the count of the other
              reports, never their references. */}
          {report.moderation_status !== "duplicate" && report.other_reports_count > 0 && (
            <Notice tone="info" icon={Layers} title={report.is_merged ? "Merged with an existing issue" : "Other residents reported this issue too"}>
              {trackedTogetherCopy(report.other_reports_count)}
            </Notice>
          )}
        </div>
      )}

      {/* Two columns on large screens: the status and the report, beside the timeline and the location. The last
          panel of each stretches (the photo, the map) so both end level. Stacked, they read in that order. */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
        {/* Where the report stands: the status in words, the four-stage progress, then what the
            municipality has said. An active report shows its status's own update line (labelled as the
            current status, not as a message someone typed); a rejection shows the reason the citizen was
            already sent (their rejection notice), or the generic line when that is unavailable — a reason
            is never made up; a resolved report shows the Case Closure Summary and the citizen's answer. */}
        <Panel
          id="response-heading"
          icon={Activity}
          title={resolved || rejected ? "Municipal response" : "Current status"}
          meta={<>Updated <time dateTime={since}>{reportDateFormat.format(new Date(since))}</time></>}
        >
          <div className="flex flex-1 flex-col justify-between gap-8 p-6">
            <div className="flex gap-4">
              <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full" style={{ background: style.tint, color: style.ink }}>
                <StatusIcon className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xl/7 font-semibold tracking-tight text-foreground">{statusCopy(report.status).subtitle}</p>
                {!resolved && <p className="mt-1.5 max-w-prose text-base text-muted-foreground">{statusCopy(report.status).update}</p>}
              </div>
            </div>
            <ProgressTracker status={report.status} reached={reached} dates={dates} size="lg" />
          </div>
          {rejected && report.rejection_reason && (
            <div className="flex flex-col gap-2 border-t border-border px-5 py-5">
              <Text variant="caption" color="muted">Reason given</Text>
              <blockquote className="rounded-lg bg-status-rejected-tint px-3.5 py-3 text-base leading-relaxed whitespace-pre-line text-status-rejected-ink [overflow-wrap:anywhere]">
                {report.rejection_reason}
              </blockquote>
            </div>
          )}
          {resolved && <CaseClosureSummary report={report} />}
          {resolved && <ResolutionFeedback reportId={report.id} myFeedback={report.my_feedback} />}
        </Panel>

        {/* The photo is the evidence, so it gets a generous frame. */}
        <Panel id="reported-heading" icon={FileText} title="Your report" className="lg:flex-1">
          {/* Full-bleed frame: the whole photo, uncropped, with carousel arrows when there are several. */}
          <div className="relative min-h-56 flex-1 border-b border-border bg-muted sm:min-h-72">
            <div className="absolute inset-0">
              {report.image_url ? (
                <ReportPhotos report={report} />
              ) : (
                <div role="img" aria-label="No photo submitted" className="flex h-full flex-col items-center justify-center gap-1.5 text-muted-foreground">
                  <ImageOff aria-hidden="true" className="size-6" />
                  <span className="text-xs">No photo</span>
                </div>
              )}
            </div>
          </div>
          <div className="flex flex-col gap-3 p-5">
            <div className="flex flex-col gap-1">
              <Text variant="caption" color="muted">Description</Text>
              {report.description ? (
                <p className="text-base leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]">{report.description}</p>
              ) : (
                <p className="text-base text-muted-foreground">No description added.</p>
              )}
            </div>
            {/* The ticket's current category is in the strip above; staff may have corrected it (manuscript
                revision Phase 3, step 3e), so what the citizen picked stays visible here. */}
            {report.submitted_category !== report.category && (
              <p className="border-t border-border pt-3 text-sm text-muted-foreground">
                You reported it as <span className="font-medium text-foreground [overflow-wrap:anywhere]">{report.submitted_category}</span>
              </p>
            )}
          </div>
        </Panel>
        </div>
        <div className="flex flex-col gap-6">
        <Panel id="timeline-heading" icon={History} title="Timeline" meta={`${eventCount} event${eventCount === 1 ? "" : "s"}`}>
          <div className="flex flex-1 flex-col p-5">
            <ReportTimeline report={report} history={history} referrals={referrals} />
          </div>
        </Panel>

        <Panel id="location-heading" className="lg:flex-1" icon={MapPin} title="Location">
          {/* The map takes whatever height the column beside it needs, never less than a usable preview. */}
          <div className="relative min-h-44 flex-1">
            <div className="absolute inset-0">
              <LocationPreviewMapLoader lat={report.lat} lng={report.lng} category={report.category} />
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-px border-t border-border bg-border">
            <div className="flex min-w-0 flex-col gap-1 bg-card px-5 py-3">
              <dt className="text-xs text-muted-foreground">Barangay</dt>
              <dd className="text-sm font-medium [overflow-wrap:anywhere]">{report.barangay_name}</dd>
            </div>
            <div className="flex min-w-0 flex-col gap-1 bg-card px-5 py-3">
              <dt className="text-xs text-muted-foreground">Responsible office</dt>
              <dd className="text-sm font-medium">{officeLabel(report.assigned_office)}</dd>
            </div>
          </dl>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border px-5 py-3">
            <dl className="min-w-0">
              <dt className="text-xs text-muted-foreground">Coordinates</dt>
              <dd className="mt-1 flex flex-col gap-1">
                <span className="font-mono text-sm tabular-nums">{lat.toFixed(5)}, {lng.toFixed(5)}</span>
                {corrected && (
                  <span className="flex items-start gap-2 text-xs text-muted-foreground">
                    <MapPinned aria-hidden="true" className="mt-px size-3.5 shrink-0" />
                    Location corrected by municipal staff
                  </span>
                )}
              </dd>
            </dl>
            <Button asChild variant="outline" className="h-10 gap-2 active:not-aria-[haspopup]:translate-y-0">
              <a href={`https://www.google.com/maps?q=${report.lat},${report.lng}`} target="_blank" rel="noopener noreferrer">
                Open in Google Maps<ExternalLink aria-hidden="true" />
              </a>
            </Button>
          </div>
        </Panel>
        </div>
      </div>
    </main>
  );
}
