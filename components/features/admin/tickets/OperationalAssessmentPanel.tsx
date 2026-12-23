"use client";

import { useState } from "react";
import { ClipboardListIcon, UserRoundIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/features/admin/shared/EmptyState";
import { OPERATIONAL_CONSTRAINT_LABEL, type OperationalConstraint } from "@/lib/types/admin-ticket-constants";
import type { OperationalAssessment } from "@/lib/types/admin-tickets";
import { OperationalAssessmentDialog } from "@/components/features/admin/tickets/OperationalAssessmentDialog";

// Human decision-support layer on Ticket Detail (Batch 3).
// Anyone who can load this page already passed OperationalStaffGuard +
// assertOfficeAccess for this exact ticket (see TicketsController.detail),
// so Add/Edit is never gated further on the frontend — the backend
// re-checks current office ownership again at save time regardless (see
// operational-assessment.service.ts's upsert, §10's office-transfer case).
// Its header carries a "Human assessment" tag so it never reads as part of
// the system-generated panel.
export function OperationalAssessmentPanel({
  ticketId,
  assessment,
  readOnly = false,
}: {
  ticketId: number;
  assessment: OperationalAssessment | null;
  // A merged-away ticket (manuscript revision Phase 3, step 3d) or a
  // Rejected one (step 5b: the API refuses both).
  readOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <header className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-border px-4 py-2">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h2 className="text-sm font-medium">Operational Assessment</h2>
          {/* Kept apart from the system-generated and advisory information on Decision Support. */}
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <UserRoundIcon aria-hidden="true" className="size-3" />
            Human assessment
          </span>
        </div>
        {!readOnly && (
          <Button onClick={() => setOpen(true)} size="sm" variant={assessment ? "outline" : "default"}>
            {assessment ? "Edit Assessment" : "Add Assessment"}
          </Button>
        )}
      </header>

      <div className="px-4 py-3">
        {readOnly && <p className="mb-3 text-xs text-muted-foreground">The assessment is read-only for this ticket.</p>}
        {!assessment ? (
          <EmptyState
            className="px-4 py-5"
            description={readOnly ? undefined : "Record the field conditions and the recommended action."}
            icon={ClipboardListIcon}
            title="No assessment recorded yet."
          />
        ) : (
          <div className="flex flex-col gap-3">
            <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
              <AssessmentField label="Assessed Conditions" value={assessment.assessedConditions} wide />
              <AssessmentField label="Safety Implications" value={assessment.safetyImplications} />
              <AssessmentField label="Recommended Action" value={assessment.recommendedAction} />
              <AssessmentField label="Actual Action Taken" value={assessment.actualAction} />
              <AssessmentField label="Interim Mitigation" value={assessment.interimMitigation} />
              {assessment.operationalConstraints.length > 0 && (
                <div className="min-w-0 sm:col-span-2">
                  <dt className="text-xs text-muted-foreground">Operational Constraints</dt>
                  <dd className="mt-1">
                    <div className="flex flex-wrap gap-1.5">
                      {assessment.operationalConstraints.map((c) => (
                        <Badge key={c} variant="outline">
                          {OPERATIONAL_CONSTRAINT_LABEL[c as OperationalConstraint] ?? c}
                        </Badge>
                      ))}
                    </div>
                    {assessment.operationalConstraints.some((c) => assessment.operationalConstraintNotes[c]) && (
                      <ul className="mt-1.5 space-y-0.5 text-xs text-muted-foreground">
                        {assessment.operationalConstraints
                          .filter((c) => assessment.operationalConstraintNotes[c])
                          .map((c) => (
                            <li key={c}>
                              <span className="font-medium text-foreground">{OPERATIONAL_CONSTRAINT_LABEL[c as OperationalConstraint] ?? c}:</span>{" "}
                              {assessment.operationalConstraintNotes[c]}
                            </li>
                          ))}
                      </ul>
                    )}
                  </dd>
                </div>
              )}
              {assessment.supportingEvidenceUrl && (
                <div className="min-w-0 sm:col-span-2">
                  <dt className="text-xs text-muted-foreground">Supporting Evidence</dt>
                  <dd className="mt-0.5">
                    <a className="text-sm break-all text-primary underline-offset-4 hover:underline" href={assessment.supportingEvidenceUrl} rel="noopener noreferrer" target="_blank">
                      {assessment.supportingEvidenceUrl}
                    </a>
                  </dd>
                </div>
              )}
              <AssessmentField label="Deferment or Referral Reason" value={assessment.defermentOrReferralReason} />
              <AssessmentField label="Additional Remarks" value={assessment.remarks} />
            </dl>
            <p className="border-t border-border pt-2.5 text-xs text-muted-foreground">
              Assessed by {assessment.assessedByName ?? "—"} on {new Date(assessment.createdAt).toLocaleString()}
              {assessment.updatedAt !== assessment.createdAt && (
                <> · Last updated by {assessment.updatedByName ?? "—"} on {new Date(assessment.updatedAt).toLocaleString()}</>
              )}
            </p>
          </div>
        )}
      </div>

      <OperationalAssessmentDialog existing={assessment} onOpenChange={setOpen} open={open} ticketId={ticketId} />
    </>
  );
}

function AssessmentField({ label, value, wide = false }: { label: string; value: string | null; wide?: boolean }) {
  if (!value) return null;
  return (
    <div className={wide ? "min-w-0 sm:col-span-2" : "min-w-0"}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm whitespace-pre-wrap wrap-break-word">{value}</dd>
    </div>
  );
}
