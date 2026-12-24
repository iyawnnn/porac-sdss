"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { FlagBadge } from "@/components/features/admin/flagged/FlagBadge";
import { flagLabel } from "@/components/features/admin/flagged/flagText";
import { isActiveTicketStatus, type FocalIntakeRow } from "@/lib/types/admin-focal-intake";
import { AckStatus, CategoryLabel, IntakeStatePill, priorityText } from "./intakeUi";

// What each intake check means, worded from the flag alone: the Focal intake API carries no photo
// rows, so per-photo measurements (distance, capture time) are not available here.
export function flagMeaning(flag: string): string {
  if (flag.startsWith("BOUNDARY_FALLBACK:")) {
    const [, barangay, distance] = flag.split(":");
    return `The pin fell outside every barangay polygon and was matched to ${barangay}${distance ? `, ${distance} m away` : ""}.`;
  }
  if (flag.startsWith("DUPLICATE_IMAGE:")) return `A photo looks like one in report #${flag.split(":")[1]}.`;
  switch (flag) {
    case "LOCATION_MISMATCH": return "A photo's location is more than 50 m from the citizen's pin.";
    case "STALE_EVIDENCE": return "A photo was captured well before submission for a time-sensitive category.";
    case "MISSING_METADATA": return "A photo has no capture time.";
    case "TIMESTAMP_ANOMALY": return "A photo's capture time is after the submission time.";
    default: return "Raised by the intake integrity checks.";
  }
}

// Read-only review of one report's integrity signals. Focal never sees moderation actions; those
// stay on the operational Flagged Reports page behind OperationalStaffGuard.
export function FocalFlagDrawer({ report, onOpenChange }: { report: FocalIntakeRow | null; onOpenChange: (open: boolean) => void }) {
  return (
    <Sheet onOpenChange={onOpenChange} open={report !== null}>
      <SheetContent className="w-full gap-0 bg-card p-0 sm:max-w-md">
        {report && (
          <>
            <SheetHeader className="border-b border-border px-5 py-4 pr-12">
              <SheetTitle className="text-base font-semibold">{report.reportReference}</SheetTitle>
              <SheetDescription className="text-xs">{report.ticketReference} · {report.barangayName}</SheetDescription>
            </SheetHeader>
            <div className="flex min-h-0 flex-1 flex-col divide-y divide-border overflow-y-auto px-5 [&>section]:py-4">
              <section aria-labelledby="flag-signals">
                <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase" id="flag-signals">Integrity signals</h3>
                <ul className="mt-3 flex flex-col gap-3">
                  {report.flags.map((flag) => (
                    <li className="flex flex-col items-start gap-1" key={flag}>
                      <FlagBadge flag={flag} label={flagLabel(flag)} size="compact" />
                      <p className="text-[13px] text-muted-foreground">{flagMeaning(flag)}</p>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-xs text-muted-foreground">Signals never block a report. Photos and their metadata are not part of the Focal intake view.</p>
              </section>
              <section>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
                  <div className="col-span-2"><dt className="text-xs text-muted-foreground">Category</dt><dd className="mt-1"><CategoryLabel category={report.category} /></dd></div>
                  <div><dt className="text-xs text-muted-foreground">Intake state</dt><dd className="mt-1"><IntakeStatePill state={report.intakeState} /></dd></div>
                  <div><dt className="text-xs text-muted-foreground">Acknowledgment</dt><dd className="mt-1"><AckStatus acknowledgedAt={report.acknowledgedAt} open={isActiveTicketStatus(report.ticketStatus) && report.mergedIntoTicketId === null} /></dd></div>
                  <div><dt className="text-xs text-muted-foreground">Routed office</dt><dd className="mt-0.5">{report.routedOffice}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Operational Priority</dt><dd className="mt-0.5 font-mono tabular-nums">{priorityText(report.operationalPriority)}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Citizen severity</dt><dd className="mt-0.5">{report.citizenSeverity}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Submitted</dt><dd className="mt-0.5 tabular-nums">{new Date(report.submittedAt).toLocaleString()}</dd></div>
                </dl>
              </section>
            </div>
            <div className="border-t border-border px-5 py-3">
              <Button asChild className="w-full max-md:h-10" size="sm"><Link href={`/admin/focal/intake/${report.reportId}`}>Open intake report</Link></Button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
