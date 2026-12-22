import { CircleCheck } from "lucide-react";
import type { MyReportDetail } from "@/lib/types/citizens-reports";
import { ReportImage } from "@/components/features/citizen/dashboard/ReportImage";
import { reportDateFormat } from "@/components/features/citizen/reports/report-ui";
import { Text } from "@/components/ui/text";
import { outcomeCopy, statusCopy } from "@/lib/utils/citizen-report-copy";

// Citizen-safe summary of how this report was closed — deliberately reads
// only fields already present on MyReportDetail (resolution_notes/
// resolution_image_url/resolved_at/ticket_updated_at/outcome), the same "no
// admin notes, no scoring internals" rule ReportTimeline follows. It sits in
// the report page's status card as the municipal response for a Resolved
// report; the citizen's own confirm/dispute answer is shown once, by
// ResolutionFeedback below it, not recapped here.
export default function CaseClosureSummary({
  report,
}: {
  report: Pick<MyReportDetail, "resolution_notes" | "resolution_image_url" | "resolved_at" | "ticket_updated_at" | "outcome">;
}) {
  // The latest resolution's own time (manuscript revision Phase 5, step 5c);
  // a legacy Resolved ticket has none, so it keeps the old fallback.
  const resolvedAt = report.resolved_at ?? report.ticket_updated_at;
  // The outcome in citizen words (manuscript revision Phase 6, step 6b);
  // none on a legacy Resolved ticket, which keeps only the neutral "Resolved".
  const outcome = outcomeCopy(report.outcome);

  return (
    <section aria-labelledby="closure-heading" className="flex flex-col gap-4 border-t border-border px-5 py-5 sm:px-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <Text as="h2" id="closure-heading" variant="label">Case Closure Summary</Text>
        <Text as="span" variant="caption" color="muted" tabular>
          Resolved <time dateTime={resolvedAt}>{reportDateFormat.format(new Date(resolvedAt))}</time>
        </Text>
      </div>

      {outcome && (
        <div data-testid="citizen-outcome" className="flex items-start gap-2.5 rounded-lg bg-status-resolved-tint px-3.5 py-3">
          <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-status-resolved-ink" />
          <div>
            <p className="text-sm font-medium text-status-resolved-ink">{outcome.label}</p>
            {outcome.note && <p className="mt-0.5 text-sm text-status-resolved-ink">{outcome.note}</p>}
          </div>
        </div>
      )}

      {/* A legacy Resolved ticket can have neither: keep the existing generic line, never an invented one. */}
      {!outcome && !report.resolution_notes && <p className="text-sm text-foreground">{statusCopy("Resolved").update}</p>}

      {report.resolution_notes && (
        <div className="flex flex-col gap-1">
          <Text variant="caption" color="muted">Resolution notes</Text>
          <p className="max-w-prose text-base leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]">{report.resolution_notes}</p>
        </div>
      )}

      {report.resolution_image_url && (
        <figure className="flex flex-col gap-1.5">
          <figcaption className="text-xs text-muted-foreground">Proof of resolution</figcaption>
          <div className="aspect-[16/10] w-full max-w-md overflow-hidden rounded-lg border border-border bg-muted">
            <ReportImage alt="Photo taken by staff confirming the resolution" className="h-full w-full object-cover" src={report.resolution_image_url} />
          </div>
        </figure>
      )}
    </section>
  );
}
