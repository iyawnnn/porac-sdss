import Link from "next/link";
import { ArrowRightIcon, MapPinnedIcon } from "lucide-react";
import { StatusPill } from "@/components/features/admin/shared/StatusPill";
import { EmptyState } from "@/components/features/admin/shared/EmptyState";
import { MergeCandidateButton } from "@/components/features/admin/tickets/grouping/MergeCandidateButton";
import type { RelatedTicketCandidates } from "@/lib/types/admin-related-tickets";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TABLE_HEAD_CLASS } from "@/components/features/admin/shared/tableHead";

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
  layout = "list",
}: {
  related: RelatedTicketCandidates | null;
  linkTo: "ticket" | "focal-intake";
  framed?: boolean;
  // "table": the compact queue table (Focal Intake's Grouping & Routing), inside its own frame.
  layout?: "list" | "table";
}) {
  const hrefFor = (candidate: RelatedTicketCandidates["candidates"][number]) =>
    linkTo === "ticket"
      ? `/admin/tickets/${candidate.ticketId}`
      : candidate.firstReportId !== null
        ? `/admin/focal/intake/${candidate.firstReportId}`
        : null;
  if (layout === "table") {
    return (
      <section aria-labelledby="related-tickets-heading" className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
        <header className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border px-4 py-1.5">
          <h2 className="text-sm font-medium" id="related-tickets-heading">Possibly related tickets</h2>
          <p className="text-xs text-muted-foreground">
            {related && <span className="tabular-nums">Within {related.radiusM} m · </span>}Suggested by distance and category only.
          </p>
        </header>
        {related === null ? (
          <p className="px-4 py-3 text-sm text-muted-foreground">Possibly related tickets couldn&apos;t load.</p>
        ) : related.candidates.length === 0 ? (
          <EmptyState className="px-4 py-6" icon={MapPinnedIcon} title={`No active tickets of the same category within ${related.radiusM} m.`} />
        ) : (
          <div className="max-h-96 overflow-auto">
            <Table className="min-w-[640px] table-fixed [&_td:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th:first-child]:pl-4 [&_th:last-child]:pr-4">
              <TableHeader className="bg-muted/50">
                <TableRow className="hover:bg-transparent">
                  <TableHead className={`${TABLE_HEAD_CLASS} w-[26%]`} scope="col">Ticket</TableHead>
                  <TableHead className={`${TABLE_HEAD_CLASS} w-[18%]`} scope="col">Status</TableHead>
                  <TableHead className={`${TABLE_HEAD_CLASS} w-[11%] text-center`} scope="col">Office</TableHead>
                  <TableHead className={`${TABLE_HEAD_CLASS} w-[11%] text-center`} scope="col">Reports</TableHead>
                  <TableHead className={`${TABLE_HEAD_CLASS} w-[16%]`} scope="col">Reported</TableHead>
                  <TableHead className={`${TABLE_HEAD_CLASS} w-[18%] text-right`} scope="col"><span className="sr-only">Actions</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {related.candidates.map((candidate) => {
                  const href = hrefFor(candidate);
                  return (
                    <TableRow data-testid={`related-ticket-${candidate.ticketId}`} key={candidate.ticketId}>
                      <TableCell className="py-2">
                        {href ? (
                          <Link className="text-[13px] font-medium hover:text-primary hover:underline" href={href}>Ticket #{candidate.ticketId}</Link>
                        ) : (
                          <span className="text-[13px] font-medium">Ticket #{candidate.ticketId}</span>
                        )}
                        <span className="block text-xs text-muted-foreground tabular-nums">{candidate.distanceM} m away</span>
                      </TableCell>
                      <TableCell className="py-2"><StatusPill status={candidate.status} /></TableCell>
                      <TableCell className="py-2 text-center font-mono text-xs text-muted-foreground">{candidate.assignedOffice}</TableCell>
                      <TableCell className="py-2 text-center text-[13px] tabular-nums">{candidate.memberCount}</TableCell>
                      <TableCell className="py-2 text-[13px] tabular-nums">{candidate.reportedAt ? new Date(candidate.reportedAt).toLocaleDateString(undefined, { dateStyle: "medium" }) : "—"}</TableCell>
                      <TableCell className="py-2 text-right">
                        {related.viewed.mergedIntoTicketId === null
                          ? <MergeCandidateButton candidate={candidate} viewed={related.viewed} />
                          : <span className="text-xs text-muted-foreground">Read-only</span>}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    );
  }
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
          const href = hrefFor(candidate);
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
