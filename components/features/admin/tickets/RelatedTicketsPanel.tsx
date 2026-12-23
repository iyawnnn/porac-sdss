import Link from "next/link";
import { ArrowRightIcon, MapPinnedIcon } from "lucide-react";
import { StatusPill } from "@/components/features/admin/shared/StatusPill";
import { EmptyState } from "@/components/features/admin/shared/EmptyState";
import { MergeCandidateButton } from "@/components/features/admin/tickets/grouping/MergeCandidateButton";
import type { RelatedTicketCandidates } from "@/lib/types/admin-related-tickets";

// Possibly related tickets (manuscript revision Phase 3, step 3c): active
// tickets of the same category within the category's radius, suggested by
// distance and category only. Ticket Detail links each candidate to its
// ticket; Focal Intake Detail to the candidate's first report. Merge is
// offered on each candidate unless the viewed ticket was merged away.
// `framed` gives the panel its own header bar (Ticket Detail); Focal Intake
// places it inside its own card.
export function RelatedTicketsPanel({
  related,
  linkTo,
  framed = false,
}: {
  related: RelatedTicketCandidates | null;
  linkTo: "ticket" | "focal-intake";
  framed?: boolean;
}) {
  const intro = (
    <p className="text-xs text-muted-foreground">Suggested by distance and category only. Staff confirm whether reports are related.</p>
  );
  const body =
    related === null ? (
      <p className="mt-3 text-sm text-muted-foreground">Possibly related tickets couldn&apos;t load.</p>
    ) : related.candidates.length === 0 ? (
      framed ? (
        <p className="mt-2 text-sm text-muted-foreground">No active tickets of the same category within {related.radiusM} m.</p>
      ) : (
        <EmptyState className="mt-2 px-4 pt-5 pb-2" icon={MapPinnedIcon} title={`No active tickets of the same category within ${related.radiusM} m.`} />
      )
    ) : (
      // Framed (Ticket Detail): about five rows show; the rest scroll inside the panel.
      <ul className={`mt-3 divide-y divide-border ${framed ? "-mr-2 max-h-80 overflow-y-auto pr-2" : ""}`}>
        {related.candidates.map((candidate) => {
          const href =
            linkTo === "ticket"
              ? `/admin/tickets/${candidate.ticketId}`
              : candidate.firstReportId !== null
                ? `/admin/focal/intake/${candidate.firstReportId}`
                : null;
          const label = `Ticket #${candidate.ticketId} · ${candidate.distanceM} m away`;
          return (
            <li className="py-2.5 first:pt-0 last:pb-0" data-testid={`related-ticket-${candidate.ticketId}`} key={candidate.ticketId}>
              <div className="flex items-start justify-between gap-2">
                {href ? (
                  <Link className="group inline-flex min-h-6 items-center gap-1 text-sm font-medium hover:text-primary" href={href}>
                    {label}
                    <ArrowRightIcon aria-hidden="true" className="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                  </Link>
                ) : (
                  <span className="text-sm font-medium">{label}</span>
                )}
                {related.viewed.mergedIntoTicketId === null && <MergeCandidateButton candidate={candidate} viewed={related.viewed} />}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                <StatusPill status={candidate.status} />
                <span>{candidate.assignedOffice}</span>
                <span>
                  · {candidate.memberCount} report{candidate.memberCount === 1 ? "" : "s"}
                </span>
                {candidate.reportedAt && <span>· Reported {new Date(candidate.reportedAt).toLocaleDateString()}</span>}
              </div>
            </li>
          );
        })}
      </ul>
    );

  if (framed) {
    return (
      <section aria-labelledby="related-tickets-heading" className="min-w-0 rounded-xl border border-border bg-card">
        <header className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 border-b border-border px-4 py-1.5">
          <h2 className="text-sm font-medium" id="related-tickets-heading">Possibly related tickets</h2>
          {related && <span className="text-xs text-muted-foreground tabular-nums">Within {related.radiusM} m</span>}
        </header>
        <div className="px-4 py-3">
          {intro}
          {body}
        </div>
      </section>
    );
  }

  return (
    <div>
      <h3 className="text-sm font-medium">Possibly related tickets</h3>
      <div className="mt-1">{intro}</div>
      {body}
    </div>
  );
}
