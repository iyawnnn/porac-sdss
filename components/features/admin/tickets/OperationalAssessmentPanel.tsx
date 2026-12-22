"use client";

import { useState } from "react";
import { ClipboardListIcon } from "lucide-react";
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
      <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2">
        <div>
          <h2 className="text-sm font-medium">Operational Assessment</h2>
          <p className="text-xs text-muted-foreground">Human assessment</p>
        </div>
        {!readOnly && (
          <Button onClick={() => setOpen(true)} size="sm" variant="outline">
            {assessment ? "Edit Assessment" : "Add Assessment"}
          </Button>
        )}
      </div>

      <div className="px-4 py-3">
        {!readOnly && assessment && <p className="mb-3 text-xs text-muted-foreground">Update the assessment as field conditions or the planned action change.</p>}
        {readOnly && <p className="mb-3 text-xs text-muted-foreground">The assessment is read-only for this ticket.</p>}
        {!assessment ? (
          <EmptyState
            className="items-start p-0 text-left"
            description={readOnly ? undefined : "Record field conditions and the recommended action before creating work orders."}
            icon={ClipboardListIcon}
            title="No assessment recorded yet."
          />
        ) : (
          <div className="space-y-3 text-sm">
            <AssessmentField label="Assessed Conditions" value={assessment.assessedConditions} />
            <AssessmentField label="Safety Implications" value={assessment.safetyImplications} />
            {assessment.operationalConstraints.length > 0 && (
              <div>
                <p className="text-xs font-medium text-ink-500">Operational Constraints</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {assessment.operationalConstraints.map((c) => (
                    <Badge key={c} variant="outline">
                      {OPERATIONAL_CONSTRAINT_LABEL[c as OperationalConstraint] ?? c}
                    </Badge>
                  ))}
                </div>
                {assessment.operationalConstraints.some((c) => assessment.operationalConstraintNotes[c]) && (
                  <ul className="mt-1.5 space-y-0.5 text-xs text-ink-700">
                    {assessment.operationalConstraints
                      .filter((c) => assessment.operationalConstraintNotes[c])
                      .map((c) => (
                        <li key={c}>
                          <span className="font-medium">{OPERATIONAL_CONSTRAINT_LABEL[c as OperationalConstraint] ?? c}:</span>{" "}
                          {assessment.operationalConstraintNotes[c]}
                        </li>
                      ))}
                  </ul>
                )}
              </div>
            )}
            <AssessmentField label="Recommended Action" value={assessment.recommendedAction} />
            <AssessmentField label="Actual Action Taken" value={assessment.actualAction} />
            <AssessmentField label="Interim Mitigation" value={assessment.interimMitigation} />
            {assessment.supportingEvidenceUrl && (
              <div>
                <p className="text-xs font-medium text-ink-500">Supporting Evidence</p>
                <a
                  className="mt-0.5 block text-sm break-all text-primary underline"
                  href={assessment.supportingEvidenceUrl}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  {assessment.supportingEvidenceUrl}
                </a>
              </div>
            )}
            <AssessmentField label="Deferment or Referral Reason" value={assessment.defermentOrReferralReason} />
            <AssessmentField label="Additional Remarks" value={assessment.remarks} />
            <p className="text-xs text-ink-400">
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

function AssessmentField({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div>
      <p className="text-xs font-medium text-ink-500">{label}</p>
      <p className="mt-0.5 text-sm whitespace-pre-wrap text-ink-700">{value}</p>
    </div>
  );
}
